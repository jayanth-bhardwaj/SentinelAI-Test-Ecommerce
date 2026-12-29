import hashlib
import json
import uuid
from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .auth import audit, current_user
from .config import settings
from .db import get_db
from .models import Cart, CartItem, Job, Order, OrderItem, Payment, PaymentEvent, Product, User, now
from .observability import metrics

router = APIRouter(prefix="/orders", tags=["orders"])

PAID_FAMILY_STATES = {"paid", "shipped", "delivered"}


class CheckoutBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    retry_key: str | None = Field(default=None, min_length=4, max_length=128)
    shipping_name: str = Field(min_length=2, max_length=120)
    shipping_address: str = Field(min_length=4, max_length=255)
    shipping_city: str = Field(min_length=2, max_length=80)
    shipping_postal: str = Field(min_length=3, max_length=20)
    shipping_country: str = Field(default="India", min_length=2, max_length=80)


class PayOrderBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    outcome: Literal["success", "decline", "transient_error"] = "success"
    payment_method: str = Field(default="sandbox_card", max_length=64)
    card_last4: str = Field(default="4242", min_length=4, max_length=4)


def _request_hash(body: CheckoutBody, items: list[tuple[int, int]]) -> str:
    canonical = {
        "shipping_name": body.shipping_name.strip(),
        "shipping_address": body.shipping_address.strip(),
        "shipping_city": body.shipping_city.strip(),
        "shipping_postal": body.shipping_postal.strip(),
        "shipping_country": body.shipping_country.strip(),
        "items": sorted([[pid, qty] for pid, qty in items]),
    }
    return hashlib.sha256(json.dumps(canonical, sort_keys=True).encode()).hexdigest()


def release_order_stock(db: Session, order: Order) -> None:
    """Release reserved stock for a pending order back to available."""
    items = db.scalars(
        select(OrderItem).where(OrderItem.order_id == order.id).order_by(OrderItem.product_id.asc())
    ).all()
    for item in items:
        db.execute(
            update(Product)
            .where(Product.id == item.product_id, Product.reserved >= item.quantity)
            .values(
                reserved=Product.reserved - item.quantity,
                available=Product.available + item.quantity,
            )
        )


def serialize_order(db: Session, order: Order) -> dict:
    item_rows = db.execute(
        select(OrderItem, Product)
        .join(Product, Product.id == OrderItem.product_id)
        .where(OrderItem.order_id == order.id)
        .order_by(OrderItem.id.asc())
    ).all()
    payments = db.scalars(
        select(Payment).where(Payment.order_id == order.id).order_by(Payment.id.desc())
    ).all()
    latest_payment = payments[0] if payments else None
    is_expired = (
        order.state == "pending"
        and order.payment_expires_at is not None
        and order.payment_expires_at.replace(tzinfo=order.payment_expires_at.tzinfo or now().tzinfo)
        <= now()
    )

    return {
        "id": order.id,
        "user_id": order.user_id,
        "retry_key": order.retry_key,
        "state": order.state,
        "total_minor": order.total_minor,
        "currency": order.currency,
        "shipping_name": order.shipping_name,
        "shipping_address": order.shipping_address,
        "shipping_city": order.shipping_city,
        "shipping_postal": order.shipping_postal,
        "shipping_country": order.shipping_country,
        "tracking_number": order.tracking_number,
        "failure_reason": order.failure_reason,
        "payment_expires_at": order.payment_expires_at,
        "can_retry_payment": order.state == "pending" and not is_expired,
        "can_cancel": order.state == "pending",
        "latest_payment_state": latest_payment.state if latest_payment else None,
        "created_at": order.created_at,
        "updated_at": order.updated_at,
        "items": [
            {
                "product_id": oi.product_id,
                "sku": p.sku,
                "name": p.name,
                "category": p.category,
                "unit_price_minor": oi.unit_price_minor,
                "quantity": oi.quantity,
                "line_total_minor": oi.unit_price_minor * oi.quantity,
            }
            for oi, p in item_rows
        ],
        "payments": [
            {
                "id": p.id,
                "provider_ref": p.provider_ref,
                "state": p.state,
                "amount_minor": p.amount_minor,
                "method": p.method,
                "provider_message": p.provider_message,
                "created_at": p.created_at,
            }
            for p in payments
        ],
    }


@router.post("/checkout", status_code=201)
def checkout(
    body: CheckoutBody,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    retry_key = (idempotency_key or body.retry_key or "").strip()
    if len(retry_key) < 4 or len(retry_key) > 128:
        raise HTTPException(
            400, "Provide an Idempotency-Key header or retry_key (4-128 chars) to prevent duplicate orders."
        )

    # Fast-path idempotency check before touching cart
    existing = db.scalar(
        select(Order).where(Order.user_id == user.id, Order.retry_key == retry_key)
    )
    if existing:
        # Verify shipping details still match if re-sent
        same_shipping = (
            (existing.shipping_name or "") == body.shipping_name.strip()
            and (existing.shipping_address or "") == body.shipping_address.strip()
            and (existing.shipping_city or "") == body.shipping_city.strip()
            and (existing.shipping_postal or "") == body.shipping_postal.strip()
            and (existing.shipping_country or "") == body.shipping_country.strip()
        )
        if not same_shipping:
            raise HTTPException(409, "Idempotency key already used with different checkout details.")
        return JSONResponse(
            status_code=200,
            content=json.loads(json.dumps(serialize_order(db, existing), default=str)),
        )

    cart = db.scalar(select(Cart).where(Cart.user_id == user.id))
    if not cart:
        raise HTTPException(400, "Your cart is empty.")

    cart_items = db.scalars(
        select(CartItem).where(CartItem.cart_id == cart.id).order_by(CartItem.product_id.asc())
    ).all()
    if not cart_items:
        raise HTTPException(400, "Your cart is empty.")

    req_hash = _request_hash(body, [(ci.product_id, ci.quantity) for ci in cart_items])

    total_minor = 0
    currency = settings.default_currency
    order_lines: list[tuple[Product, int]] = []

    try:
        # Reserve stock atomically in deterministic product_id order (deadlock-safe)
        for ci in cart_items:
            product = db.get(Product, ci.product_id)
            if not product or not product.is_active:
                raise HTTPException(409, f"Product #{ci.product_id} is no longer available.")
            result = db.execute(
                update(Product)
                .where(
                    Product.id == ci.product_id,
                    Product.is_active.is_(True),
                    Product.available >= ci.quantity,
                )
                .values(
                    available=Product.available - ci.quantity,
                    reserved=Product.reserved + ci.quantity,
                )
            )
            if result.rowcount != 1:
                raise HTTPException(
                    409,
                    f"Insufficient stock for '{product.name}' (requested {ci.quantity}, available {product.available}).",
                )
            currency = product.currency
            total_minor += product.price_minor * ci.quantity
            order_lines.append((product, ci.quantity))

        order = Order(
            user_id=user.id,
            retry_key=retry_key,
            request_hash=req_hash,
            state="pending",
            total_minor=total_minor,
            currency=currency,
            shipping_name=body.shipping_name.strip(),
            shipping_address=body.shipping_address.strip(),
            shipping_city=body.shipping_city.strip(),
            shipping_postal=body.shipping_postal.strip(),
            shipping_country=body.shipping_country.strip(),
            payment_expires_at=now() + timedelta(minutes=settings.reservation_ttl_minutes),
        )
        db.add(order)
        db.flush()

        for product, qty in order_lines:
            db.add(
                OrderItem(
                    order_id=order.id,
                    product_id=product.id,
                    unit_price_minor=product.price_minor,
                    quantity=qty,
                )
            )

        db.execute(delete(CartItem).where(CartItem.cart_id == cart.id))
        audit(
            db,
            user.id,
            "order_created",
            "success",
            entity_type="order",
            entity_id=order.id,
            details=f"total_minor={total_minor} items={len(order_lines)}",
        )
        db.commit()
        metrics.inc_order_created()
    except IntegrityError:
        db.rollback()
        existing = db.scalar(
            select(Order).where(Order.user_id == user.id, Order.retry_key == retry_key)
        )
        if existing:
            return JSONResponse(
                status_code=200,
                content=json.loads(json.dumps(serialize_order(db, existing), default=str)),
            )
        raise HTTPException(409, "Order could not be created due to a concurrent conflict. Please retry.")
    except HTTPException:
        db.rollback()
        raise

    return serialize_order(db, order)


@router.post("/{order_id}/pay")
def pay_order(
    order_id: int,
    body: PayOrderBody,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    order = db.scalar(select(Order).where(Order.id == order_id, Order.user_id == user.id))
    if not order:
        raise HTTPException(404, "Order not found")

    if order.state in PAID_FAMILY_STATES:
        return serialize_order(db, order)

    if order.state != "pending":
        raise HTTPException(409, f"Order is '{order.state}' and cannot be paid.")

    if order.payment_expires_at is not None:
        exp = order.payment_expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=now().tzinfo)
        if exp <= now():
            release_order_stock(db, order)
            order.state = "failed"
            order.failure_reason = "Reservation expired before payment completed."
            audit(
                db,
                user.id,
                "order_expired",
                "failure",
                entity_type="order",
                entity_id=order.id,
            )
            db.commit()
            raise HTTPException(
                409,
                "Stock reservation expired. Your items were released — please place a new order.",
            )

    event_ref = (idempotency_key or f"evt_{uuid.uuid4().hex}").strip()
    existing_event = db.scalar(select(PaymentEvent).where(PaymentEvent.event_ref == event_ref))
    if existing_event:
        return serialize_order(db, order)

    provider_ref = f"sbx_{uuid.uuid4().hex[:18]}"
    method_label = f"{body.payment_method} (•••• {body.card_last4})"

    if body.outcome == "decline":
        payment = Payment(
            order_id=order.id,
            provider_ref=provider_ref,
            state="failed",
            amount_minor=order.total_minor,
            method=method_label,
            provider_message="Sandbox issuer declined the card. Try another payment scenario.",
        )
        db.add(payment)
        db.flush()
        db.add(
            PaymentEvent(
                event_ref=event_ref,
                payment_id=payment.id,
                event_type="payment.declined",
                payload_json=json.dumps({"outcome": "decline", "provider_ref": provider_ref}),
            )
        )
        order.failure_reason = payment.provider_message
        audit(
            db,
            user.id,
            "payment",
            "declined",
            entity_type="order",
            entity_id=order.id,
            details=provider_ref,
        )
        db.commit()
        metrics.inc_payment("declined")
        return JSONResponse(
            status_code=402,
            content={
                "detail": payment.provider_message,
                "retryable": True,
                "provider_ref": provider_ref,
                "order_id": order.id,
            },
        )

    if body.outcome == "transient_error":
        payment = Payment(
            order_id=order.id,
            provider_ref=provider_ref,
            state="failed",
            amount_minor=order.total_minor,
            method=method_label,
            provider_message="Temporary payment gateway timeout. Safe to retry — no duplicate charge.",
        )
        db.add(payment)
        db.flush()
        db.add(
            PaymentEvent(
                event_ref=event_ref,
                payment_id=payment.id,
                event_type="payment.timeout",
                payload_json=json.dumps({"outcome": "transient_error", "provider_ref": provider_ref}),
            )
        )
        order.failure_reason = payment.provider_message
        audit(
            db,
            user.id,
            "payment",
            "error",
            entity_type="order",
            entity_id=order.id,
            details=provider_ref,
        )
        db.commit()
        metrics.inc_payment("transient_error")
        return JSONResponse(
            status_code=502,
            content={
                "detail": payment.provider_message,
                "retryable": True,
                "provider_ref": provider_ref,
                "order_id": order.id,
            },
        )

    # Atomic state transition pending -> paid
    updated = db.execute(
        update(Order)
        .where(Order.id == order.id, Order.state == "pending")
        .values(state="paid", failure_reason=None, updated_at=now())
    )
    if updated.rowcount != 1:
        db.rollback()
        refreshed = db.get(Order, order.id)
        if refreshed and refreshed.state in PAID_FAMILY_STATES:
            return serialize_order(db, refreshed)
        raise HTTPException(409, "Order state changed concurrently. Please refresh.")

    order_items = db.scalars(
        select(OrderItem).where(OrderItem.order_id == order.id).order_by(OrderItem.product_id.asc())
    ).all()
    for oi in order_items:
        db.execute(
            update(Product)
            .where(Product.id == oi.product_id, Product.reserved >= oi.quantity)
            .values(reserved=Product.reserved - oi.quantity)
        )

    payment = Payment(
        order_id=order.id,
        provider_ref=provider_ref,
        state="succeeded",
        amount_minor=order.total_minor,
        method=method_label,
        provider_message="Sandbox payment captured successfully.",
    )
    db.add(payment)
    db.flush()
    db.add(
        PaymentEvent(
            event_ref=event_ref,
            payment_id=payment.id,
            event_type="payment.succeeded",
            payload_json=json.dumps({"outcome": "success", "provider_ref": provider_ref}),
        )
    )

    # Queue idempotent receipt email job
    existing_job = db.scalar(
        select(Job).where(Job.order_id == order.id, Job.type == "receipt")
    )
    if not existing_job:
        db.add(Job(order_id=order.id, type="receipt", state="queued", due_at=now()))

    audit(
        db,
        user.id,
        "payment",
        "success",
        entity_type="order",
        entity_id=order.id,
        details=f"provider_ref={provider_ref} amount_minor={order.total_minor}",
    )
    db.commit()
    metrics.inc_payment("succeeded")
    db.refresh(order)
    return serialize_order(db, order)


@router.post("/{order_id}/cancel")
def cancel_order(order_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    order = db.scalar(select(Order).where(Order.id == order_id, Order.user_id == user.id))
    if not order:
        raise HTTPException(404, "Order not found")
    if order.state == "cancelled":
        return serialize_order(db, order)
    if order.state != "pending":
        raise HTTPException(409, f"Only pending orders can be cancelled (current state: {order.state}).")

    updated = db.execute(
        update(Order)
        .where(Order.id == order.id, Order.state == "pending")
        .values(state="cancelled", failure_reason="Cancelled by customer.", updated_at=now())
    )
    if updated.rowcount != 1:
        raise HTTPException(409, "Order could not be cancelled because its state changed.")

    release_order_stock(db, order)
    audit(
        db,
        user.id,
        "order_cancelled",
        "success",
        entity_type="order",
        entity_id=order.id,
    )
    db.commit()
    db.refresh(order)
    return serialize_order(db, order)


@router.get("")
def list_my_orders(user: User = Depends(current_user), db: Session = Depends(get_db)):
    orders = db.scalars(
        select(Order).where(Order.user_id == user.id).order_by(Order.id.desc())
    ).all()
    return [serialize_order(db, o) for o in orders]


@router.get("/{order_id}")
def get_my_order(order_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    order = db.scalar(select(Order).where(Order.id == order_id, Order.user_id == user.id))
    if not order:
        raise HTTPException(404, "Order not found")
    return serialize_order(db, order)
