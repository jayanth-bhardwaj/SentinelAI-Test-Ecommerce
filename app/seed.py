from sqlalchemy import select
from sqlalchemy.orm import Session

from .auth import hasher
from .models import Product, User

SEED_PRODUCTS = [
    {
        "sku": "LGT-ARC-01",
        "name": "Solstice Arc Desk Lamp",
        "description": "Matte anodized aluminum task lamp with warm 3000K dimmable LED diffuser and weighted basalt base for calm evening focus.",
        "category": "Lighting",
        "price_minor": 489900,
        "currency": "INR",
        "available": 18,
    },
    {
        "sku": "LGT-GLB-02",
        "name": "Opal Glass Table Globe",
        "description": "Hand-blown frosted opal sphere resting on a brushed brass collar. Emits soft ambient light without harsh glare.",
        "category": "Lighting",
        "price_minor": 329900,
        "currency": "INR",
        "available": 12,
    },
    {
        "sku": "DSK-MAT-03",
        "name": "Merino Felt Desk Mat",
        "description": "Full-width charcoal wool-felt desk mat protecting surfaces while dampening keyboard acoustics. Water-repellent finish.",
        "category": "Workspace",
        "price_minor": 189900,
        "currency": "INR",
        "available": 34,
    },
    {
        "sku": "DSK-STD-04",
        "name": "Walnut Laptop Riser",
        "description": "Ergonomic solid walnut stand with integrated cork grip strips and concealed rear cable channel.",
        "category": "Workspace",
        "price_minor": 279900,
        "currency": "INR",
        "available": 16,
    },
    {
        "sku": "AUD-HDP-05",
        "name": "Monolith Studio Headphones",
        "description": "Closed-back reference headphones with memory-foam lambskin pads, 45mm neodymium drivers, and detachable braided cable.",
        "category": "Audio",
        "price_minor": 1249900,
        "currency": "INR",
        "available": 9,
    },
    {
        "sku": "AUD-SPK-06",
        "name": "Atelier Wireless Speaker",
        "description": "Compact bookshelf speaker wrapped in woven acoustic fabric with Bluetooth 5.3, AUX input, and 18-hour battery life.",
        "category": "Audio",
        "price_minor": 899900,
        "currency": "INR",
        "available": 11,
    },
    {
        "sku": "HOM-MUG-07",
        "name": "Stoneware Pour-Over Set",
        "description": "Wheel-thrown matte ceramic dripper and 600ml server crafted in small batches for balanced morning extraction.",
        "category": "Kitchen",
        "price_minor": 249900,
        "currency": "INR",
        "available": 25,
    },
    {
        "sku": "HOM-KTL-08",
        "name": "Precision Gooseneck Kettle",
        "description": "Electric temperature-controlled kettle (60–100°C) with balanced counter-weight handle and built-in brew stopwatch.",
        "category": "Kitchen",
        "price_minor": 649900,
        "currency": "INR",
        "available": 4,
    },
    {
        "sku": "TRV-PCK-09",
        "name": "Commuter Weatherproof Pack 22L",
        "description": "Recycled ballistic nylon daypack featuring a suspended 16-inch laptop vault, quick-access sunglasses pocket, and luggage pass-through.",
        "category": "Carry",
        "price_minor": 729900,
        "currency": "INR",
        "available": 15,
    },
    {
        "sku": "TRV-TCH-10",
        "name": "Modular Tech Organizer",
        "description": "Clamshell pouch with elastic loops and mesh bays to keep chargers, SSDs, adapters, and cables tangle-free.",
        "category": "Carry",
        "price_minor": 159900,
        "currency": "INR",
        "available": 42,
    },
    {
        "sku": "KBD-MEC-11",
        "name": "Tactile 75% Mechanical Keyboard",
        "description": "CNC-machined aluminum wireless keyboard with hot-swappable tactile switches, PBT keycaps, and multi-host switching.",
        "category": "Workspace",
        "price_minor": 989900,
        "currency": "INR",
        "available": 3,
    },
    {
        "sku": "HOM-CLK-12",
        "name": "Minimalist Analog Desk Clock",
        "description": "Silent sweep-movement bedside and desk clock with high-contrast matte dial and brushed steel frame.",
        "category": "Lighting",
        "price_minor": 219900,
        "currency": "INR",
        "available": 0,
    },
]


def seed_products(db: Session) -> int:
    created = 0
    for item in SEED_PRODUCTS:
        existing = db.scalar(select(Product).where(Product.sku == item["sku"]))
        if not existing:
            db.add(Product(**item, reserved=0, is_active=True))
            created += 1
    db.commit()
    return created


def seed_demo_users(db: Session) -> int:
    demos = [
        ("admin@staging.local", "Staging Admin", "admin-pass-1234", "admin"),
        ("customer@staging.local", "Aarav Sharma", "customer-pass-1234", "customer"),
    ]
    created = 0
    for email, full_name, password, role in demos:
        existing = db.scalar(select(User).where(User.email == email))
        if not existing:
            db.add(
                User(
                    email=email,
                    full_name=full_name,
                    password_hash=hasher.hash(password),
                    role=role,
                    is_active=True,
                )
            )
            created += 1
    db.commit()
    return created
