from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from .db import get_db
from .models import Product

router = APIRouter(prefix="/products", tags=["catalog"])


def product_public_dto(p: Product) -> dict:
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
        "in_stock": p.available > 0,
        "is_active": p.is_active,
        "created_at": p.created_at,
    }


@router.get("/categories")
def list_categories(db: Session = Depends(get_db)):
    rows = db.execute(
        select(Product.category, func.count(Product.id))
        .where(Product.is_active.is_(True))
        .group_by(Product.category)
        .order_by(Product.category.asc())
    ).all()
    return [{"name": name, "count": count} for name, count in rows]


@router.get("")
def list_products(
    q: str | None = Query(None, max_length=120),
    category: str | None = Query(None, max_length=64),
    in_stock: bool = False,
    sort: Literal["newest", "price_asc", "price_desc", "name"] = "newest",
    limit: int = Query(24, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    filters = [Product.is_active.is_(True)]
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        filters.append(
            or_(
                Product.name.ilike(pattern),
                Product.description.ilike(pattern),
                Product.sku.ilike(pattern),
                Product.category.ilike(pattern),
            )
        )
    if category and category.strip():
        filters.append(Product.category == category.strip())
    if in_stock:
        filters.append(Product.available > 0)

    total = db.scalar(select(func.count(Product.id)).where(*filters)) or 0

    order_col = {
        "newest": Product.id.desc(),
        "price_asc": Product.price_minor.asc(),
        "price_desc": Product.price_minor.desc(),
        "name": Product.name.asc(),
    }[sort]

    items = db.scalars(
        select(Product).where(*filters).order_by(order_col).limit(limit).offset(offset)
    ).all()

    categories = [
        name
        for (name,) in db.execute(
            select(Product.category)
            .where(Product.is_active.is_(True))
            .distinct()
            .order_by(Product.category.asc())
        ).all()
    ]

    return {
        "items": [product_public_dto(p) for p in items],
        "total": total,
        "limit": limit,
        "offset": offset,
        "categories": categories,
    }


@router.get("/{product_id}")
def get_product(product_id: int, db: Session = Depends(get_db)):
    product = db.get(Product, product_id)
    if not product or not product.is_active:
        raise HTTPException(404, "Product not found")
    return product_public_dto(product)
