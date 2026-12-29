import hashlib
import hmac
import json

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from .auth import audit
from .config import settings
from .db import get_db
from .models import Payment, PaymentEvent

router = APIRouter(prefix="/webhooks", tags=["webhooks"])


def _verify_signature(body_bytes: bytes, signature: str | None) -> bool:
    if not signature:
        return False
    expected = hmac.new(
        settings.webhook_secret.encode(), body_bytes, hashlib.sha256
    ).hexdigest()
    return hmac.compare_digest(expected, signature.strip())


@router.post("/payments")
async def payment_webhook(
    request: Request,
    x_webhook_signature: str | None = Header(default=None, alias="X-Webhook-Signature"),
    db: Session = Depends(get_db),
):
    raw_body = await request.body()
    if not _verify_signature(raw_body, x_webhook_signature):
        raise HTTPException(401, "Invalid webhook signature")

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except Exception:
        raise HTTPException(400, "Invalid JSON payload")

    event_ref = str(payload.get("event_ref", "")).strip()
    provider_ref = str(payload.get("provider_ref", "")).strip()
    event_type = str(payload.get("event_type", "payment.updated")).strip()
    if not event_ref or not provider_ref:
        raise HTTPException(400, "Missing event_ref or provider_ref")

    existing = db.scalar(select(PaymentEvent).where(PaymentEvent.event_ref == event_ref))
    if existing:
        return {"status": "duplicate_ignored", "event_ref": event_ref}

    payment = db.scalar(select(Payment).where(Payment.provider_ref == provider_ref))
    if not payment:
        raise HTTPException(404, "Payment reference not found")

    db.add(
        PaymentEvent(
            event_ref=event_ref,
            payment_id=payment.id,
            event_type=event_type,
            payload_json=json.dumps(payload),
        )
    )
    audit(
        db,
        None,
        "payment_webhook",
        "accepted",
        entity_type="payment",
        entity_id=payment.id,
        details=f"{event_type} ref={event_ref}",
    )
    db.commit()
    return {"status": "accepted", "event_ref": event_ref}
