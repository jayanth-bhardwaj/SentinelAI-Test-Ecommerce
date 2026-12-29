import hashlib
import hmac
import json
import os
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

os.environ.setdefault("EMAIL_MODE", "log")

from app.auth import reset_rate_limiter
from app.config import settings
from app.db import Base, get_db
from app.main import app
from app.models import Job, Order, Product, User, now
from app.worker import process_once

CREDS = {"email": "buyer@example.com", "password": "test-pass-123"}
ADMIN_CREDS = {"email": "admin@example.com", "password": "admin-pass-123"}
SHIPPING = {
    "shipping_name": "Aarav Sharma",
    "shipping_address": "42 Residency Road",
    "shipping_city": "Bengaluru",
    "shipping_postal": "560025",
    "shipping_country": "India",
}


@pytest.fixture
def env():
    reset_rate_limiter()
    prev_email_mode = settings.email_mode
    prev_limit = settings.login_rate_limit_max
    object.__setattr__(settings, "email_mode", "log")
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Local = sessionmaker(engine, expire_on_commit=False)

    def override():
        with Local() as db:
            yield db

    app.dependency_overrides[get_db] = override
    # https so the client returns the cookie even when it is marked Secure
    yield TestClient(app, base_url="https://testserver"), Local
    app.dependency_overrides.clear()
    object.__setattr__(settings, "email_mode", prev_email_mode)
    object.__setattr__(settings, "login_rate_limit_max", prev_limit)


def _create_admin(client: TestClient, Local):
    assert client.post("/auth/register", json=ADMIN_CREDS).status_code == 201
    with Local() as db:
        u = db.scalar(select(User).where(User.email == ADMIN_CREDS["email"]))
        u.role = "admin"
        db.commit()
    assert client.post("/auth/login", json=ADMIN_CREDS).status_code == 200


def test_register_login_logout_and_tracing(env):
    client, _ = env
    assert client.post("/auth/register", json=CREDS).status_code == 201
    assert client.post("/auth/register", json=CREDS).status_code == 409
    assert client.post("/auth/login", json=CREDS | {"password": "wrong-pass-1"}).status_code == 401
    resp = client.post("/auth/login", json=CREDS)
    assert resp.status_code == 200
    assert "x-trace-id" in resp.headers
    assert "x-request-id" in resp.headers
    me = client.get("/auth/me")
    assert me.status_code == 200
    assert me.json()["email"] == CREDS["email"]
    token = client.cookies["session"]
    assert client.get("/admin/orders").status_code == 403
    assert client.post("/auth/logout").status_code == 204
    client.cookies.set("session", token)  # an old token must stay dead
    assert client.get("/admin/orders").status_code == 401


def test_login_rate_limit(env):
    client, _ = env
    object.__setattr__(settings, "login_rate_limit_max", 3)
    client.post("/auth/register", json=CREDS)
    for _ in range(3):
        assert client.post("/auth/login", json=CREDS | {"password": "wrong-pass-1"}).status_code == 401
    assert client.post("/auth/login", json=CREDS).status_code == 429


def test_catalog_cart_checkout_idempotency_and_payment_retry(env):
    client, Local = env
    with Local() as db:
        p = Product(sku="LMP-1", name="Arc Lamp", description="Brass desk lamp", category="Lighting", price_minor=250000, available=5, reserved=0)
        db.add(p)
        db.commit()
        pid = p.id

    # Catalog search & detail
    listing = client.get("/products", params={"q": "Lamp"}).json()
    assert listing["total"] == 1
    assert listing["items"][0]["sku"] == "LMP-1"
    assert client.get(f"/products/{pid}").status_code == 200

    # Register & login customer
    client.post("/auth/register", json=CREDS)
    client.post("/auth/login", json=CREDS)

    # Cart operations
    assert client.post("/cart/items", json={"product_id": pid, "quantity": 10}).status_code == 409
    cart = client.post("/cart/items", json={"product_id": pid, "quantity": 2}).json()
    assert cart["total_minor"] == 500000
    assert cart["item_count"] == 2

    # Checkout reserves stock atomically
    order_resp = client.post(
        "/orders/checkout",
        json=SHIPPING,
        headers={"Idempotency-Key": "chk-key-001"},
    )
    assert order_resp.status_code == 201
    order = order_resp.json()
    assert order["state"] == "pending"
    assert order["total_minor"] == 500000

    # Idempotent replay returns same order without double-reserving
    replay = client.post(
        "/orders/checkout",
        json=SHIPPING,
        headers={"Idempotency-Key": "chk-key-001"},
    )
    assert replay.status_code == 200
    assert replay.json()["id"] == order["id"]

    with Local() as db:
        prod = db.get(Product, pid)
        assert prod.available == 3
        assert prod.reserved == 2

    # Different payload with same idempotency key -> 409
    bad_replay = client.post(
        "/orders/checkout",
        json=SHIPPING | {"shipping_city": "Mumbai"},
        headers={"Idempotency-Key": "chk-key-001"},
    )
    assert bad_replay.status_code == 409

    # Transient payment error keeps reservation intact for retry
    err = client.post(f"/orders/{order['id']}/pay", json={"outcome": "transient_error"})
    assert err.status_code == 502
    assert err.json()["retryable"] is True

    # Declined card keeps order pending & retryable
    dec = client.post(f"/orders/{order['id']}/pay", json={"outcome": "decline"})
    assert dec.status_code == 402
    assert dec.json()["retryable"] is True

    # Retry with success succeeds and clears reserved stock
    paid = client.post(f"/orders/{order['id']}/pay", json={"outcome": "success"})
    assert paid.status_code == 200
    paid_data = paid.json()
    assert paid_data["state"] == "paid"
    assert len(paid_data["payments"]) == 3

    with Local() as db:
        prod = db.get(Product, pid)
        assert prod.available == 3
        assert prod.reserved == 0
        job = db.scalar(select(Job).where(Job.order_id == order["id"], Job.type == "receipt"))
        assert job is not None and job.state == "queued"

    # Worker processes receipt email job
    assert process_once(Local) == 1
    with Local() as db:
        job = db.scalar(select(Job).where(Job.order_id == order["id"], Job.type == "receipt"))
        assert job.state == "completed"

    # Signed payment webhook accepted and deduplicated
    provider_ref = paid_data["payments"][0]["provider_ref"]
    wh_body = json.dumps({"event_ref": "wh-evt-1", "provider_ref": provider_ref, "event_type": "payment.settled"}).encode()
    sig = hmac.new(settings.webhook_secret.encode(), wh_body, hashlib.sha256).hexdigest()
    assert client.post("/webhooks/payments", content=wh_body, headers={"X-Webhook-Signature": "bad"}).status_code == 401
    assert client.post("/webhooks/payments", content=wh_body, headers={"X-Webhook-Signature": sig}).json()["status"] == "accepted"
    assert client.post("/webhooks/payments", content=wh_body, headers={"X-Webhook-Signature": sig}).json()["status"] == "duplicate_ignored"


def test_cancel_and_reservation_expiry_release_stock(env):
    client, Local = env
    with Local() as db:
        p = Product(sku="MUG-1", name="Ceramic Mug", category="Kitchen", price_minor=120000, available=4, reserved=0)
        db.add(p)
        db.commit()
        pid = p.id

    client.post("/auth/register", json=CREDS)
    client.post("/auth/login", json=CREDS)

    # Cancel releases stock
    client.post("/cart/items", json={"product_id": pid, "quantity": 2})
    o1 = client.post("/orders/checkout", json=SHIPPING, headers={"Idempotency-Key": "cancel-key"}).json()
    cancelled = client.post(f"/orders/{o1['id']}/cancel")
    assert cancelled.status_code == 200
    assert cancelled.json()["state"] == "cancelled"
    with Local() as db:
        prod = db.get(Product, pid)
        assert prod.available == 4
        assert prod.reserved == 0

    # Expired reservation gets swept by background worker
    client.post("/cart/items", json={"product_id": pid, "quantity": 3})
    o2 = client.post("/orders/checkout", json=SHIPPING, headers={"Idempotency-Key": "expire-key"}).json()
    with Local() as db:
        ord_row = db.get(Order, o2["id"])
        ord_row.payment_expires_at = now() - timedelta(minutes=1)
        db.commit()
    process_once(Local)
    with Local() as db:
        ord_row = db.get(Order, o2["id"])
        prod = db.get(Product, pid)
        assert ord_row.state == "failed"
        assert prod.available == 4
        assert prod.reserved == 0


def test_admin_suite_and_reconciliation(env):
    client, Local = env
    _create_admin(client, Local)

    # Create product & adjust inventory
    created = client.post(
        "/admin/products",
        json={
            "sku": "KBD-1",
            "name": "Mechanical Board",
            "category": "Workspace",
            "price_minor": 850000,
            "available": 5,
        },
    )
    assert created.status_code == 201
    pid = created.json()["id"]

    adj = client.post(f"/admin/products/{pid}/inventory", json={"delta": 3, "reason": "Restock batch #1"})
    assert adj.status_code == 200
    assert adj.json()["available"] == 8

    # Over-subtract rejected
    assert client.post(f"/admin/products/{pid}/inventory", json={"delta": -20, "reason": "Bad"}).status_code == 409

    # Place and pay an order as admin, then ship & deliver
    client.post("/cart/items", json={"product_id": pid, "quantity": 1})
    order = client.post("/orders/checkout", json=SHIPPING, headers={"Idempotency-Key": "adm-ord-1"}).json()
    client.post(f"/orders/{order['id']}/pay", json={"outcome": "success"})

    shipped = client.patch(
        f"/admin/orders/{order['id']}/status",
        json={"state": "shipped", "tracking_number": "TRK-9901"},
    )
    assert shipped.status_code == 200
    assert shipped.json()["state"] == "shipped"
    assert shipped.json()["tracking_number"] == "TRK-9901"

    delivered = client.patch(f"/admin/orders/{order['id']}/status", json={"state": "delivered"})
    assert delivered.status_code == 200
    assert delivered.json()["state"] == "delivered"

    # Dashboard, reconciliation, users, payments, audit, jobs, metrics
    dash = client.get("/admin/dashboard").json()
    assert dash["revenue_minor"] == 850000
    assert dash["total_orders"] == 1
    assert client.get("/admin/reconciliation").json()["ok"] is True
    assert len(client.get("/admin/payments").json()) == 1
    assert len(client.get("/admin/users").json()) == 1
    assert len(client.get("/admin/audit").json()) > 0
    assert len(client.get("/admin/jobs").json()) >= 2
    assert "http_requests_total" in client.get("/metrics").text


def test_admin_reconciliation_finds_bad_reservation(env):
    client, Local = env
    client.post("/auth/register", json=CREDS)
    with Local() as db:
        db.scalar(select(User)).role = "admin"
        db.add(Product(sku="A1", name="Lamp", price_minor=500, available=0, reserved=1))
        db.commit()
    client.post("/auth/login", json=CREDS)
    report = client.get("/admin/reconciliation").json()
    assert report["ok"] is False
    assert report["issues"][0]["type"] == "reserved_mismatch"
