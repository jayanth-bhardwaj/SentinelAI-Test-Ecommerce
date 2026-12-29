import logging
import signal
import time
from datetime import timedelta

from sqlalchemy import and_, or_, select, update
from sqlalchemy.orm import Session, sessionmaker

from .auth import audit
from .config import settings
from .db import SessionLocal
from .email_service import send_order_receipt, send_order_status_update
from .models import Job, Order, OrderItem, Payment, Product, User, now
from .observability import configure_logging
from .orders import release_order_stock

logger = logging.getLogger("staging_store.worker")
_running = True


def _handle_signal(_sig, _frame):
    global _running
    _running = False


def expire_stale_reservations(session_factory: sessionmaker = SessionLocal) -> int:
    """Release reserved stock for pending orders whose payment window has expired."""
    expired_count = 0
    with session_factory() as db:
        current = now()
        stale_orders = db.scalars(
            select(Order).where(
                Order.state == "pending",
                Order.payment_expires_at.is_not(None),
                Order.payment_expires_at <= current,
            )
        ).all()
        for order in stale_orders:
            res = db.execute(
                update(Order)
                .where(Order.id == order.id, Order.state == "pending")
                .values(
                    state="failed",
                    failure_reason="Payment reservation expired; stock released.",
                    updated_at=current,
                )
            )
            if res.rowcount == 1:
                release_order_stock(db, order)
                audit(
                    db,
                    None,
                    "reservation_expired",
                    "released",
                    entity_type="order",
                    entity_id=order.id,
                )
                expired_count += 1
        if expired_count:
            db.commit()
            logger.info(
                "reservations_expired",
                extra={"structured": {"event": "reservations_expired", "count": expired_count}},
            )
    return expired_count


def _claim_next_job(db: Session) -> Job | None:
    current = now()
    candidate = db.scalar(
        select(Job)
        .where(
            or_(
                and_(Job.state == "queued", Job.due_at <= current),
                and_(Job.state == "leased", Job.lease_until.is_not(None), Job.lease_until <= current),
            )
        )
        .order_by(Job.due_at.asc(), Job.id.asc())
        .limit(1)
    )
    if not candidate:
        return None
    lease_end = current + timedelta(seconds=settings.worker_lease_seconds)
    res = db.execute(
        update(Job)
        .where(
            Job.id == candidate.id,
            or_(
                Job.state == "queued",
                and_(Job.state == "leased", Job.lease_until.is_not(None), Job.lease_until <= current),
            ),
        )
        .values(
            state="leased",
            lease_until=lease_end,
            attempts=Job.attempts + 1,
        )
    )
    if res.rowcount != 1:
        db.rollback()
        return None
    db.commit()
    return db.get(Job, candidate.id)


def _execute_job(db: Session, job: Job) -> None:
    order = db.get(Order, job.order_id)
    if not order:
        raise ValueError(f"Order {job.order_id} not found")
    user = db.get(User, order.user_id)
    if not user:
        raise ValueError(f"User {order.user_id} not found")

    if job.type == "receipt":
        item_rows = db.execute(
            select(OrderItem, Product)
            .join(Product, Product.id == OrderItem.product_id)
            .where(OrderItem.order_id == order.id)
        ).all()
        payment = db.scalar(
            select(Payment)
            .where(Payment.order_id == order.id, Payment.state == "succeeded")
            .order_by(Payment.id.desc())
        )
        send_order_receipt(
            to_email=user.email,
            order_id=order.id,
            currency=order.currency,
            total_minor=order.total_minor,
            items=[
                {
                    "name": p.name,
                    "unit_price_minor": oi.unit_price_minor,
                    "quantity": oi.quantity,
                }
                for oi, p in item_rows
            ],
            provider_ref=payment.provider_ref if payment else None,
        )
    elif job.type.startswith("status_"):
        state = job.type.removeprefix("status_")
        send_order_status_update(
            to_email=user.email,
            order_id=order.id,
            state=state,
            tracking_number=order.tracking_number,
        )
    else:
        raise ValueError(f"Unknown job type: {job.type}")


def process_once(session_factory: sessionmaker = SessionLocal) -> int:
    """Expire stale reservations and process due jobs once. Returns number of jobs completed/failed."""
    expire_stale_reservations(session_factory)
    handled = 0
    while True:
        with session_factory() as db:
            job = _claim_next_job(db)
            if not job:
                break
            job_id = job.id
            job_type = job.type
            order_id = job.order_id
            attempts = job.attempts
            try:
                _execute_job(db, job)
                job.state = "completed"
                job.completed_at = now()
                job.lease_until = None
                job.last_error = None
                audit(
                    db,
                    None,
                    f"job_{job_type}",
                    "completed",
                    entity_type="job",
                    entity_id=job_id,
                    details=f"order_id={order_id} attempts={attempts}",
                )
                db.commit()
                logger.info(
                    "job_completed",
                    extra={
                        "structured": {
                            "event": "job_completed",
                            "job_id": job_id,
                            "type": job_type,
                            "order_id": order_id,
                            "attempts": attempts,
                        }
                    },
                )
            except Exception as exc:
                db.rollback()
                job = db.get(Job, job_id)
                if job:
                    job.last_error = str(exc)[:500]
                    job.lease_until = None
                    if job.attempts >= settings.worker_max_attempts:
                        job.state = "failed"
                        outcome = "failed"
                    else:
                        backoff = min(300, 2 ** job.attempts)
                        job.state = "queued"
                        job.due_at = now() + timedelta(seconds=backoff)
                        outcome = "requeued"
                    audit(
                        db,
                        None,
                        f"job_{job_type}",
                        outcome,
                        entity_type="job",
                        entity_id=job_id,
                        details=f"order_id={order_id} error={str(exc)[:180]}",
                    )
                    db.commit()
                    logger.error(
                        "job_error",
                        extra={
                            "structured": {
                                "event": "job_error",
                                "job_id": job_id,
                                "type": job_type,
                                "order_id": order_id,
                                "attempts": job.attempts,
                                "outcome": outcome,
                                "error": str(exc),
                            }
                        },
                    )
            handled += 1
    return handled


def run_forever() -> None:
    configure_logging("staging-store-worker")
    signal.signal(signal.SIGINT, _handle_signal)
    signal.signal(signal.SIGTERM, _handle_signal)
    logger.info(
        "worker_started",
        extra={
            "structured": {
                "event": "worker_started",
                "poll_seconds": settings.worker_poll_seconds,
                "email_mode": settings.email_mode,
            }
        },
    )
    while _running:
        try:
            process_once()
        except Exception as exc:
            logger.exception(
                "worker_loop_error",
                extra={"structured": {"error": str(exc)}},
            )
        time.sleep(settings.worker_poll_seconds)
    logger.info("worker_stopped")


if __name__ == "__main__":
    run_forever()
