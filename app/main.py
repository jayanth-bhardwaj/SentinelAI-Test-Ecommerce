from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from . import admin, auth, cart, catalog, orders, payments_webhook
from .config import settings
from .db import engine, get_db
from .observability import (
    RequestTracingMiddleware,
    configure_logging,
    register_metrics_route,
    setup_opentelemetry,
)

configure_logging(settings.otel_service_name)

app = FastAPI(title="Staging Store", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Request-ID", "X-Trace-ID"],
)
app.add_middleware(RequestTracingMiddleware)

app.include_router(auth.router)
app.include_router(catalog.router)
app.include_router(cart.router)
app.include_router(orders.router)
app.include_router(payments_webhook.router)
app.include_router(admin.router)
register_metrics_route(app)
setup_opentelemetry(app, engine)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/ready")
def ready(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        raise HTTPException(503, "Not ready")
    return {"status": "ready"}
