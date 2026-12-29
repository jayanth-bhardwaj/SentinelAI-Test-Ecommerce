from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .auth import current_user
from .config import settings
from .db import get_db
from .models import Cart, CartItem, Product, User

router = APIRouter(prefix="/cart", tags=["cart"])


class AddCartItemBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    product_id: int = Field(gt=0)
    quantity: int = Field(default=1, ge=1, le=99)


class UpdateCartItemBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    quantity: int = Field(ge=0, le=99)


def _get_or_create_cart(db: Session, user_id: int) -> Cart:
    cart = db.scalar(select(Cart).where(Cart.user_id == user_id))
    if not cart:
        cart = Cart(user_id=user_id)
        db.add(cart)
        db.flush()
    return cart


def serialize_cart(db: Session, user_id: int) -> dict:
    cart = db.scalar(select(Cart).where(Cart.user_id == user_id))
    if not cart:
        return {
            "items": [],
            "item_count": 0,
            "total_minor": 0,
            "currency": settings.default_currency,
            "has_stock_issue": False,
        }

    rows = db.execute(
        select(CartItem, Product)
        .join(Product, Product.id == CartItem.product_id)
        .where(CartItem.cart_id == cart.id)
        .order_by(CartItem.id.asc())
    ).all()

    items = []
    total_minor = 0
    item_count = 0
    has_stock_issue = False
    currency = settings.default_currency

    for ci, p in rows:
        currency = p.currency
        line_total = p.price_minor * ci.quantity
        total_minor += line_total
        item_count += ci.quantity
        stock_ok = p.is_active and p.available >= ci.quantity
        if not stock_ok:
            has_stock_issue = True
        items.append({
            "product_id": p.id,
            "sku": p.sku,
            "name": p.name,
            "category": p.category,
            "image_url": p.image_url,
            "unit_price_minor": p.price_minor,
            "currency": p.currency,
            "quantity": ci.quantity,
            "line_total_minor": line_total,
            "available": p.available,
            "is_active": p.is_active,
            "stock_ok": stock_ok,
        })

    return {
        "items": items,
        "item_count": item_count,
        "total_minor": total_minor,
        "currency": currency,
        "has_stock_issue": has_stock_issue,
    }


@router.get("")
def get_cart(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return serialize_cart(db, user.id)


@router.post("/items")
def add_item(body: AddCartItemBody, user: User = Depends(current_user), db: Session = Depends(get_db)):
    product = db.get(Product, body.product_id)
    if not product or not product.is_active:
        raise HTTPException(404, "Product not found")

    cart = _get_or_create_cart(db, user.id)
    existing = db.scalar(
        select(CartItem).where(CartItem.cart_id == cart.id, CartItem.product_id == product.id)
    )
    new_qty = (existing.quantity if existing else 0) + body.quantity
    if new_qty > product.available:
        raise HTTPException(
            409,
            f"Only {product.available} unit(s) of '{product.name}' currently available.",
        )

    if existing:
        existing.quantity = new_qty
    else:
        db.add(CartItem(cart_id=cart.id, product_id=product.id, quantity=new_qty))
    db.commit()
    return serialize_cart(db, user.id)


@router.patch("/items/{product_id}")
def update_item(
    product_id: int,
    body: UpdateCartItemBody,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    cart = _get_or_create_cart(db, user.id)
    existing = db.scalar(
        select(CartItem).where(CartItem.cart_id == cart.id, CartItem.product_id == product_id)
    )
    if not existing:
        raise HTTPException(404, "Item not found in cart")

    if body.quantity == 0:
        db.delete(existing)
    else:
        product = db.get(Product, product_id)
        if not product or not product.is_active:
            raise HTTPException(404, "Product no longer available")
        if body.quantity > product.available:
            raise HTTPException(
                409,
                f"Only {product.available} unit(s) of '{product.name}' currently available.",
            )
        existing.quantity = body.quantity
    db.commit()
    return serialize_cart(db, user.id)


@router.delete("/items/{product_id}")
def remove_item(product_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    cart = db.scalar(select(Cart).where(Cart.user_id == user.id))
    if cart:
        db.execute(
            delete(CartItem).where(CartItem.cart_id == cart.id, CartItem.product_id == product_id)
        )
        db.commit()
    return serialize_cart(db, user.id)


@router.delete("")
def clear_cart(user: User = Depends(current_user), db: Session = Depends(get_db)):
    cart = db.scalar(select(Cart).where(Cart.user_id == user.id))
    if cart:
        db.execute(delete(CartItem).where(CartItem.cart_id == cart.id))
        db.commit()
    return serialize_cart(db, user.id)
