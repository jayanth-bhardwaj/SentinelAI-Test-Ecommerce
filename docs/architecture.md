# Staging Store Architecture & Operations

## System Overview

```mermaid
flowchart TD
    A[Customer] --> B[React + TypeScript Storefront]
    C[Administrator] --> B
    B -->|/api proxy via Nginx| D[FastAPI REST API]
    D --> E[Session Auth & Rate Limiting]
    D --> F[Catalog & Atomic Inventory]
    D --> G[Idempotent Order Management]
    D --> H[Payment Sandbox & Webhook]
    D --> I[(PostgreSQL 16)]
    I --> J[Python Background Worker]
    J --> K[Email Service / Mailpit SMTP]
    D --> L[Structured JSON Logs & /metrics / OTel]
    J --> L
    L --> M[OpenTelemetry Collector]
```

## Stock Reservation & Order Invariants

1. **Checkout (`POST /orders/checkout`)**
   - Requires `Idempotency-Key` header (or `retry_key`). Replaying the same key with the same shipping details returns the existing order without re-reserving stock.
   - Reserves stock atomically in ascending `product_id` order to prevent deadlocks:
     `UPDATE products SET available = available - qty, reserved = reserved + qty WHERE id = :id AND available >= :qty`.
   - Sets `payment_expires_at = now() + 15m`.
2. **Payment (`POST /orders/{id}/pay`)**
   - `success`: atomically moves `pending -> paid`, subtracts `qty` from `reserved`, inserts `Payment` + `PaymentEvent`, and enqueues an idempotent `receipt` job.
   - `decline` / `transient_error`: records failed `Payment` + `PaymentEvent` and leaves the order `pending` so the customer can retry safely.
3. **Cancellation & Expiration**
   - Customer cancellation, admin cancellation, or the worker's expiration sweep atomically returns `reserved` stock back to `available`.
4. **Reconciliation (`GET /admin/reconciliation`)**
   - Read-only check validating:
     - `product.reserved == sum(pending order_items.quantity)`
     - `order.total_minor == sum(order_items.quantity * unit_price_minor)`
     - Every `paid`/`shipped`/`delivered` order has a succeeded `Payment` matching `total_minor` and a `receipt` `Job`.

## Monitoring & Telemetry

- Every HTTP response includes `X-Request-ID` and `X-Trace-ID`.
- Active `trace_id` is attached to every structured JSON log line and persisted on `audit_events.trace_id`.
- Prometheus metrics are exposed at `GET /metrics` (`http_requests_total`, `http_request_duration_ms_*`, `store_orders_created_total`, `store_payments_total`).
- Set `OTEL_EXPORTER_OTLP_ENDPOINT` to enable distributed trace export via OpenTelemetry OTLP/HTTP.
