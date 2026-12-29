from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    CheckConstraint as Check,
    DateTime,
    ForeignKey as FK,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint as Unique,
)
from sqlalchemy.orm import Mapped, mapped_column as col

from .db import Base


def now() -> datetime:
    return datetime.now(timezone.utc)


TS = DateTime(timezone=True)


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = col(primary_key=True)
    email: Mapped[str] = col(String(254), unique=True, index=True)
    full_name: Mapped[str | None] = col(String(120), nullable=True)
    password_hash: Mapped[str] = col(String(255))
    role: Mapped[str] = col(String(32), default="customer")
    is_active: Mapped[bool] = col(Boolean, default=True)
    created_at: Mapped[datetime] = col(TS, default=now)


class UserSession(Base):
    __tablename__ = "sessions"
    id: Mapped[int] = col(primary_key=True)
    user_id: Mapped[int] = col(FK("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = col(String(64), unique=True)
    expires_at: Mapped[datetime] = col(TS)


class Product(Base):
    __tablename__ = "products"
    __table_args__ = (
        Check("price_minor >= 0", name="ck_products_price_non_negative"),
        Check("available >= 0", name="ck_products_available_non_negative"),
        Check("reserved >= 0", name="ck_products_reserved_non_negative"),
    )
    id: Mapped[int] = col(primary_key=True)
    sku: Mapped[str] = col(String(64), unique=True)
    name: Mapped[str] = col(String(160))
    description: Mapped[str] = col(Text, default="")
    category: Mapped[str] = col(String(64), default="General", index=True)
    image_url: Mapped[str | None] = col(String(500), nullable=True)
    price_minor: Mapped[int] = col(Integer)
    currency: Mapped[str] = col(String(3), default="INR")
    available: Mapped[int] = col(Integer, default=0)
    reserved: Mapped[int] = col(Integer, default=0)
    is_active: Mapped[bool] = col(Boolean, default=True)
    created_at: Mapped[datetime] = col(TS, default=now)
    updated_at: Mapped[datetime] = col(TS, default=now, onupdate=now)


class Cart(Base):
    __tablename__ = "carts"
    id: Mapped[int] = col(primary_key=True)
    user_id: Mapped[int] = col(FK("users.id", ondelete="CASCADE"), unique=True)


class CartItem(Base):
    __tablename__ = "cart_items"
    __table_args__ = (
        Unique("cart_id", "product_id", name="uq_cart_items_cart_product"),
        Check("quantity > 0", name="ck_cart_items_quantity_positive"),
    )
    id: Mapped[int] = col(primary_key=True)
    cart_id: Mapped[int] = col(FK("carts.id", ondelete="CASCADE"))
    product_id: Mapped[int] = col(FK("products.id"))
    quantity: Mapped[int] = col(Integer)


class Order(Base):
    __tablename__ = "orders"
    __table_args__ = (
        Unique("user_id", "retry_key", name="uq_orders_user_retry_key"),
        Index("ix_orders_user_created", "user_id", "created_at"),
    )
    id: Mapped[int] = col(primary_key=True)
    user_id: Mapped[int] = col(FK("users.id"))
    retry_key: Mapped[str] = col(String(128))
    request_hash: Mapped[str] = col(String(64))
    state: Mapped[str] = col(String(32), default="pending", index=True)
    # Valid states: pending | paid | shipped | delivered | failed | cancelled
    total_minor: Mapped[int] = col(Integer)
    currency: Mapped[str] = col(String(3), default="INR")
    shipping_name: Mapped[str | None] = col(String(120), nullable=True)
    shipping_address: Mapped[str | None] = col(String(255), nullable=True)
    shipping_city: Mapped[str | None] = col(String(80), nullable=True)
    shipping_postal: Mapped[str | None] = col(String(20), nullable=True)
    shipping_country: Mapped[str | None] = col(String(80), nullable=True)
    tracking_number: Mapped[str | None] = col(String(80), nullable=True)
    failure_reason: Mapped[str | None] = col(String(255), nullable=True)
    payment_expires_at: Mapped[datetime | None] = col(TS, nullable=True)
    created_at: Mapped[datetime] = col(TS, default=now)
    updated_at: Mapped[datetime] = col(TS, default=now, onupdate=now)


class OrderItem(Base):
    __tablename__ = "order_items"
    __table_args__ = (Check("quantity > 0", name="ck_order_items_quantity_positive"),)
    id: Mapped[int] = col(primary_key=True)
    order_id: Mapped[int] = col(FK("orders.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[int] = col(FK("products.id"))
    unit_price_minor: Mapped[int] = col(Integer)
    quantity: Mapped[int] = col(Integer)


class Payment(Base):
    __tablename__ = "payments"
    id: Mapped[int] = col(primary_key=True)
    order_id: Mapped[int] = col(FK("orders.id"), index=True)
    provider_ref: Mapped[str] = col(String(128), unique=True)
    state: Mapped[str] = col(String(32))  # pending | succeeded | failed
    amount_minor: Mapped[int] = col(Integer)
    method: Mapped[str] = col(String(64), default="sandbox_card")
    provider_message: Mapped[str | None] = col(String(255), nullable=True)
    created_at: Mapped[datetime] = col(TS, default=now)


class PaymentEvent(Base):
    __tablename__ = "payment_events"
    id: Mapped[int] = col(primary_key=True)
    event_ref: Mapped[str] = col(String(128), unique=True)
    payment_id: Mapped[int] = col(FK("payments.id"), index=True)
    event_type: Mapped[str] = col(String(64), default="payment.updated")
    payload_json: Mapped[str | None] = col(Text, nullable=True)
    received_at: Mapped[datetime] = col(TS, default=now)


class Job(Base):
    __tablename__ = "jobs"
    __table_args__ = (
        Unique("order_id", "type", name="uq_jobs_order_type"),
        Index("ix_jobs_state_due", "state", "due_at"),
    )
    id: Mapped[int] = col(primary_key=True)
    order_id: Mapped[int] = col(FK("orders.id"))
    type: Mapped[str] = col(String(64))  # receipt | status_email
    state: Mapped[str] = col(String(32), default="queued")  # queued | leased | completed | failed
    due_at: Mapped[datetime] = col(TS, default=now)
    attempts: Mapped[int] = col(Integer, default=0)
    lease_until: Mapped[datetime | None] = col(TS, nullable=True)
    last_error: Mapped[str | None] = col(Text, nullable=True)
    completed_at: Mapped[datetime | None] = col(TS, nullable=True)


class AuditEvent(Base):
    __tablename__ = "audit_events"
    id: Mapped[int] = col(primary_key=True)
    actor_alias: Mapped[str] = col(String(128), index=True)
    action: Mapped[str] = col(String(80), index=True)
    outcome: Mapped[str] = col(String(32), index=True)
    entity_type: Mapped[str | None] = col(String(64), nullable=True)
    entity_id: Mapped[str | None] = col(String(64), nullable=True)
    details: Mapped[str | None] = col(Text, nullable=True)
    at: Mapped[datetime] = col(TS, default=now, index=True)
    trace_id: Mapped[str | None] = col(String(64), nullable=True, index=True)
