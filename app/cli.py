import sys

from sqlalchemy import select

from . import models  # registers the tables
from .db import Base, SessionLocal, engine
from .seed import seed_demo_users, seed_products
from .worker import run_forever


def main():
    command = sys.argv[1] if len(sys.argv) > 1 else ""
    if command == "init-db":
        Base.metadata.create_all(engine)
        print("Database tables ensured.")
    elif command == "seed":
        with_demos = "--with-demo-users" in sys.argv[2:]
        with SessionLocal() as db:
            p_count = seed_products(db)
            u_count = seed_demo_users(db) if with_demos else 0
        print(f"Seeded {p_count} product(s) and {u_count} demo user(s).")
    elif command == "make-admin" and len(sys.argv) == 3:
        with SessionLocal() as db:
            user = db.scalar(select(models.User).where(models.User.email == sys.argv[2].lower()))
            if not user:
                sys.exit("Register that email first")
            user.role = "admin"
            db.commit()
            print(f"{user.email} is now an admin.")
    elif command == "run-worker":
        run_forever()
    else:
        sys.exit("usage: python -m app.cli init-db | seed [--with-demo-users] | make-admin EMAIL | run-worker")


if __name__ == "__main__":
    main()
