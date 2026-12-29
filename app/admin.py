from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .auth import admin_user, audit
from .db import get_db
from .models import AuditEvent, Job, Order, OrderItem, Payment, PaymentEvent, Product, User, now
from .orders import PAID_FAMILY_STATES, release_order_stock

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(admin_user)])

OrderState = Literal["pending", "paid", "shipped", "delivered", "failed", "cancelled"]


def summary(o: Order):
    return {
        "id": o.id,
        "user_id": o.user_id,
        "state": o.state,
        "total_minor": o.total_minor,
        "currency": o.currency,
        "tracking_number": o.tracking_number,
        "failure_reason": o.failure_reason,
        "shipping_name": o.shipping_name,
        "shipping_city": o.shipping_city,
        "created_at": o.created_at,
        "updated_at": o.updated_at,
    }


def product_admin_dto(p: Product) -> dict:
    return {
        "id": p.id,
        "sku": p.sku,
        "name": p.name,
        "description": p.description,
        "category": p.category,
        "image_url": p.image_url,
        "price_minor": p.price_minor,
        "currency": p.currency,
        "available": p.available,
        "reserved": p.reserved,
        "total_stock": p.available + p.reserved,
        "is_active": p.is_active,
        "created_at": p.created_at,
        "updated_at": p.updated_at,
    }


class ProductCreateBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sku: str = Field(min_length=2, max_length=64)
    name: str = Field(min_length=2, max_length=160)
    description: str = Field(default="", max_length=2000)
    category: str = Field(default="General", min_length=2, max_length=64)
    image_url: str | None = Field(default=None, max_length=500)
    price_minor: int = Field(ge=0)
    currency: str = Field(default="INR", min_length=3, max_length=3)
    available: int = Field(default=0, ge=0)
    is_active: bool = True


class ProductUpdateBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str | None = Field(default=None, min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=2000)
    category: str | None = Field(default=None, min_length=2, max_length=64)
    image_url: str | None = Field(default=None, max_length=500)
    price_minor: int | None = Field(default=None, ge=0)
    is_active: bool | None = None


class InventoryAdjustBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    delta: int = Field(ge=-10000, le=10000)
    reason: str = Field(min_length=3, max_length=200)

    @field_validator("delta")
    @classmethod
    def delta_non_zero(cls, v: int) -> int:
        if v == 0:
            raise ValueError("Adjustment delta must not be zero")
        return v


class OrderStatusUpdateBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    state: Literal["shipped", "delivered", "cancelled"]
    tracking_number: str | None = Field(default=None, max_length=80)


class UserUpdateBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["customer", "admin"] | None = None
    is_active: bool | None = None


@router.get("/dashboard")
def dashboard(db: Session = Depends(get_db)):
    revenue_minor = (
        db.scalar(
            select(func.coalesce(func.sum(Order.total_minor), 0)).where(
                Order.state.in_(list(PAID_FAMILY_STATES))
            )
        )
        or 0
    )
    total_orders = db.scalar(select(func.count(Order.id))) or 0
    by_state_rows = db.execute(select(Order.state, func.count(Order.id)).group_by(Order.state)).all()
    orders_by_state = {state: count for state, count in by_state_rows}

    total_users = db.scalar(select(func.count(User.id))) or 0
    total_products = db.scalar(select(func.count(Product.id))) or 0
    low_stock_products = (
        db.scalar(
            select(func.count(Product.id)).where(Product.is_active.is_(True), Product.available <= 5)
        )
        or 0
    )
    queued_jobs = db.scalar(select(func.count(Job.id)).where(Job.state == "queued")) or 0
    failed_jobs = db.scalar(select(func.count(Job.id)).where(Job.state == "failed")) or 0
    completed_jobs = db.scalar(select(func.count(Job.id)).where(Job.state == "completed")) or 0
    reserved_units = db.scalar(select(func.coalesce(func.sum(Product.reserved), 0))) or 0

    recent_audit = db.scalars(
        select(AuditEvent).order_by(AuditEvent.id.desc()).limit(8)
    ).all()

    return {
        "revenue_minor": revenue_minor,
        "total_orders": total_orders,
        "orders_by_state": orders_by_state,
        "total_users": total_users,
        "total_products": total_products,
        "low_stock_products": low_stock_products,
        "reserved_units": reserved_units,
        "jobs": {
            "queued": queued_jobs,
            "failed": failed_jobs,
            "completed": completed_jobs,
        },
        "recent_activity": [
            {
                "id": e.id,
                "actor_alias": e.actor_alias,
                "action": e.action,
                "outcome": e.outcome,
                "entity_type": e.entity_type,
                "entity_id": e.entity_id,
                "at": e.at,
            }
            for e in recent_audit
        ],
    }


@router.get("/products")
def list_products(db: Session = Depends(get_db)):
    products = db.scalars(select(Product).order_by(Product.id.desc())).all()
    return [product_admin_dto(p) for p in products]


@router.post("/products", status_code=201)
def create_product(
    body: ProductCreateBody,
    actor: User = Depends(admin_user),
    db: Session = Depends(get_db),
):
    product = Product(
        sku=body.sku.strip().upper(),
        name=body.name.strip(),
        description=body.description.strip(),
        category=body.category.strip(),
        image_url=body.image_url.strip() if body.image_url else None,
        price_minor=body.price_minor,
        currency=body.currency.upper(),
        available=body.available,
        reserved=0,
        is_active=body.is_active,
    )
    db.add(product)
    try:
        db.flush()
        audit(
            db,
            actor.id,
            "product_created",
            "success",
            entity_type="product",
            entity_id=product.id,
            details=f"sku={product.sku} available={product.available}",
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, f"SKU '{product.sku}' already exists.")
    return product_admin_dto(product)


@router.patch("/products/{product_id}")
def update_product(
    product_id: int,
    body: ProductUpdateBody,
    actor: User = Depends(admin_user),
    db: Session = Depends(get_db),
):
    product = db.get(Product, product_id)
    if not product:
        raise HTTPException(404, "Product not found")
    changed = []
    for field in ("name", "description", "category", "image_url", "price_minor", "is_active"):
        val = getattr(body, field)
        if val is not None:
            setattr(product, field, val.strip() if isinstance(val, str) else val)
            changed.append(field)
    product.updated_at = now()
    audit(
        db,
        actor.id,
        "product_updated",
        "success",
        entity_type="product",
        entity_id=product.id,
        details=f"fields={','.join(changed)}",
    )
    db.commit()
    return product_admin_dto(product)


@router.post("/products/{product_id}/inventory")
def adjust_inventory(
    product_id: int,
    body: InventoryAdjustBody,
    actor: User = Depends(admin_user),
    db: Session = Depends(get_db),
):
    product = db.get(Product, product_id)
    if not product:
        raise HTTPException(404, "Product not found")
    if body.delta < 0:
        res = db.execute(
            update(Product)
            .where(Product.id == product_id, Product.available >= abs(body.delta))
            .values(available=Product.available + body.delta, updated_at=now())
        )
        if res.rowcount != 1:
            raise HTTPException(
                409,
                f"Cannot subtract {abs(body.delta)} from available stock ({product.available}).",
            )
    else:
        db.execute(
            update(Product)
            .where(Product.id == product_id)
            .values(available=Product.available + body.delta, updated_at=now())
        )
    audit(
        db,
        actor.id,
        "inventory_adjusted",
        "success",
        entity_type="product",
        entity_id=product_id,
        details=f"delta={body.delta:+d} reason={body.reason.strip()}",
    )
    db.commit()
    db.refresh(product)
    return product_admin_dto(product)


@router.get("/orders")
def list_orders(
    state: OrderState | None = None,
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    query = select(Order).order_by(Order.id.desc()).limit(limit).offset(offset)
    if state:
        query = query.where(Order.state == state)
    orders = db.scalars(query).all()
    results = []
    for o in orders:
        user = db.get(User, o.user_id)
        latest_payment = db.scalar(
            select(Payment).where(Payment.order_id == o.id).order_by(Payment.id.desc())
        )
        item_count = (
            db.scalar(select(func.coalesce(func.sum(OrderItem.quantity), 0)).where(OrderItem.order_id == o.id))
            or 0
        )
        results.append(
            summary(o)
            | {
                "customer_email": user.email if user else None,
                "item_count": item_count,
                "latest_payment_state": latest_payment.state if latest_payment else None,
            }
        )
    return results


@router.get("/orders/{order_id}")
def order_detail(order_id: int, db: Session = Depends(get_db)):
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(404, "Order not found")
    user = db.get(User, order.user_id)
    items = db.execute(
        select(OrderItem, Product)
        .join(Product, Product.id == OrderItem.product_id)
        .where(OrderItem.order_id == order_id)
    ).all()
    payments = db.scalars(
        select(Payment).where(Payment.order_id == order_id).order_by(Payment.id.desc())
    ).all()
    jobs = db.scalars(select(Job).where(Job.order_id == order_id)).all()
    return summary(order) | {
        "customer_email": user.email if user else None,
        "shipping_address": order.shipping_address,
        "shipping_postal": order.shipping_postal,
        "shipping_country": order.shipping_country,
        "items": [
            {
                "product_id": oi.product_id,
                "name": p.name,
                "sku": p.sku,
                "quantity": oi.quantity,
                "unit_price_minor": oi.unit_price_minor,
            }
            for oi, p in items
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
        "jobs": [
            {
                "id": j.id,
                "type": j.type,
                "state": j.state,
                "attempts": j.attempts,
                "last_error": j.last_error,
            }
            for j in jobs
        ],
    }


@router.patch("/orders/{order_id}/status")
def update_order_status(
    order_id: int,
    body: OrderStatusUpdateBody,
    actor: User = Depends(admin_user),
    db: Session = Depends(get_db),
):
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(404, "Order not found")

    allowed = {
        "pending": {"cancelled"},
        "paid": {"shipped"},
        "shipped": {"delivered"},
    }
    if body.state not in allowed.get(order.state, set()):
        raise HTTPException(
            409, f"Cannot transition order from '{order.state}' to '{body.state}'."
        )

    if body.state == "cancelled":
        release_order_stock(db, order)
        order.failure_reason = "Cancelled by administrator."
    if body.tracking_number is not None:
        order.tracking_number = body.tracking_number.strip() or None
    order.state = body.state
    order.updated_at = now()

    # Queue status update email (upsert-safe per order/type)
    job_type = f"status_{body.state}"
    existing_job = db.scalar(select(Job).where(Job.order_id == order.id, Job.type == job_type))
    if not existing_job:
        db.add(Job(order_id=order.id, type=job_type, state="queued", due_at=now()))

    audit(
        db,
        actor.id,
        "order_status_updated",
        "success",
        entity_type="order",
        entity_id=order.id,
        details=f"state={body.state} tracking={order.tracking_number or ''}",
    )
    db.commit()
    return order_detail(order_id, db)


@router.get("/payments")
def list_payments(limit: int = Query(50, ge=1, le=200), db: Session = Depends(get_db)):
    payments = db.scalars(select(Payment).order_by(Payment.id.desc()).limit(limit)).all()
    results = []
    for p in payments:
        event_count = (
            db.scalar(select(func.count(PaymentEvent.id)).where(PaymentEvent.payment_id == p.id)) or 0
        )
        order = db.get(Order, p.order_id)
        results.append({
            "id": p.id,
            "order_id": p.order_id,
            "order_state": order.state if order else None,
            "provider_ref": p.provider_ref,
            "state": p.state,
            "amount_minor": p.amount_minor,
            "currency": order.currency if order else "INR",
            "method": p.method,
            "provider_message": p.provider_message,
            "event_count": event_count,
            "created_at": p.created_at,
        })
    return results


@router.get("/users")
def list_users(db: Session = Depends(get_db)):
    users = db.scalars(select(User).order_by(User.id.asc())).all()
    out = []
    for u in users:
        order_count = db.scalar(select(func.count(Order.id)).where(Order.user_id == u.id)) or 0
        out.append({
            "id": u.id,
            "email": u.email,
            "full_name": u.full_name,
            "role": u.role,
            "is_active": u.is_active,
            "order_count": order_count,
            "created_at": u.created_at,
        })
    return out


@router.patch("/users/{user_id}")
def update_user(
    user_id: int,
    body: UserUpdateBody,
    actor: User = Depends(admin_user),
    db: Session = Depends(get_db),
):
    target = db.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    if target.id == actor.id:
        if body.is_active is False:
            raise HTTPException(400, "You cannot deactivate your own account.")
        if body.role == "customer":
            raise HTTPException(400, "You cannot remove your own administrator role.")
    changes = []
    if body.role is not None:
        target.role = body.role
        changes.append(f"role={body.role}")
    if body.is_active is not None:
        target.is_active = body.is_active
        changes.append(f"is_active={body.is_active}")
    audit(
        db,
        actor.id,
        "user_updated",
        "success",
        entity_type="user",
        entity_id=target.id,
        details=" ".join(changes),
    )
    db.commit()
    return {
        "id": target.id,
        "email": target.email,
        "full_name": target.full_name,
        "role": target.role,
        "is_active": target.is_active,
    }


@router.get("/audit")
def list_audit_events(
    action: str | None = None,
    outcome: str | None = None,
    limit: int = Query(100, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    query = select(AuditEvent).order_by(AuditEvent.id.desc()).limit(limit).offset(offset)
    if action:
        query = query.where(AuditEvent.action == action)
    if outcome:
        query = query.where(AuditEvent.outcome == outcome)
    events = db.scalars(query).all()
    return [
        {
            "id": e.id,
            "actor_alias": e.actor_alias,
            "action": e.action,
            "outcome": e.outcome,
            "entity_type": e.entity_type,
            "entity_id": e.entity_id,
            "details": e.details,
            "trace_id": e.trace_id,
            "at": e.at,
        }
        for e in events
    ]


@router.get("/jobs")
def list_jobs(limit: int = Query(50, ge=1, le=200), db: Session = Depends(get_db)):
    jobs = db.scalars(select(Job).order_by(Job.id.desc()).limit(limit)).all()
    return [
        {
            "id": j.id,
            "order_id": j.order_id,
            "type": j.type,
            "state": j.state,
            "attempts": j.attempts,
            "due_at": j.due_at,
            "lease_until": j.lease_until,
            "last_error": j.last_error,
            "completed_at": j.completed_at,
        }
        for j in jobs
    ]


@router.post("/jobs/{job_id}/retry")
def retry_job(job_id: int, actor: User = Depends(admin_user), db: Session = Depends(get_db)):
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(404, "Job not found")
    if job.state != "failed":
        raise HTTPException(409, "Only failed jobs can be retried.")
    job.state = "queued"
    job.due_at = now()
    job.lease_until = None
    audit(
        db,
        actor.id,
        "job_retried",
        "success",
        entity_type="job",
        entity_id=job.id,
    )
    db.commit()
    return {"id": job.id, "state": job.state}


@router.get("/reconciliation")
def reconciliation(db: Session = Depends(get_db)):
    """Read-only: reports mismatches and changes nothing."""
    issues = []
    held = dict(
        db.execute(
            select(OrderItem.product_id, func.sum(OrderItem.quantity))
            .join(Order, Order.id == OrderItem.order_id)
            .where(Order.state == "pending")
            .group_by(OrderItem.product_id)
        ).all()
    )
    for p in db.scalars(select(Product)):
        if p.reserved != held.get(p.id, 0):
            issues.append(
                {
                    "type": "reserved_mismatch",
                    "product_id": p.id,
                    "reserved": p.reserved,
                    "expected": held.get(p.id, 0),
                }
            )
    for o in db.scalars(select(Order)):  # fine at staging size
        total = (
            db.scalar(
                select(func.sum(OrderItem.quantity * OrderItem.unit_price_minor)).where(
                    OrderItem.order_id == o.id
                )
            )
            or 0
        )
        if total != o.total_minor:
            issues.append({"type": "total_mismatch", "order_id": o.id})
        if o.state in PAID_FAMILY_STATES:
            if not db.scalar(
                select(Payment.id).where(
                    Payment.order_id == o.id,
                    Payment.state == "succeeded",
                    Payment.amount_minor == o.total_minor,
                )
            ):
                issues.append({"type": "paid_without_payment", "order_id": o.id})
            if not db.scalar(select(Job.id).where(Job.order_id == o.id, Job.type == "receipt")):
                issues.append({"type": "paid_without_receipt_job", "order_id": o.id})
    return {"ok": not issues, "issues": issues}
