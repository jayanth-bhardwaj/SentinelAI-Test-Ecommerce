# Staging Store

Full-stack e-commerce platform built with **FastAPI**, **SQLAlchemy 2.0**, **PostgreSQL 16**, **Alembic**, **React + TypeScript (Vite)**, **Mailpit**, **OpenTelemetry**, **Docker Compose**, and **GitHub Actions**.

## Quick Start (Docker Compose)

```bash
cp .env.example .env          # set a strong POSTGRES_PASSWORD
docker compose up --build
```

Seed the catalog and optional local demo accounts:

```bash
docker compose exec api python -m app.cli seed --with-demo-users
```

| Service | URL |
|---|---|
| Storefront & Admin UI | http://localhost:8080 |
| FastAPI Docs (OpenAPI) | http://localhost:8000/docs |
| Prometheus Metrics | http://localhost:8000/metrics |
| Mailpit Test Inbox | http://localhost:8025 |

Demo accounts created by `seed --with-demo-users`:
- **Admin:** `admin@staging.local` / `admin-pass-1234`
- **Customer:** `customer@staging.local` / `customer-pass-1234`

To enable the optional OpenTelemetry collector profile:

```bash
OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318/v1/traces \
  docker compose --profile monitoring up --build
```

## Local Development & Tests

### Backend
```bash
python -m venv .venv
source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements.txt
EMAIL_MODE=log pytest -v
```

### Frontend
```bash
cd frontend
npm install
npm run dev                   # http://localhost:5173 (proxies /api -> :8000)
npm run build
```

## Key Features Implemented

**Customer Application**
- Registration, sign-in, sign-out (Argon2 + HTTP-only DB-backed sessions + login rate limiting)
- Product listing with search, category filter, in-stock filter, and sorting
- Product detail pages with live availability
- Database-backed shopping cart with stock validation
- Idempotent checkout (`Idempotency-Key`) preventing duplicate orders and double reservations
- Sandbox payment flow supporting `success`, `decline` (402), and `transient_error` (502) with retry options
- Order history, status tracking stepper (`pending -> paid -> shipped -> delivered`), and self-service cancellation

**Administrator Console (`/admin`)**
- Dashboard KPIs, orders-by-status distribution, recent audit events, and live reconciliation check
- Product management (create, edit, hide/activate) and audit-logged inventory adjustments
- Order management with state transitions (`shipped` with tracking, `delivered`, `cancelled` releasing stock)
- Payments ledger with webhook event counts
- User management (role toggle, enable/disable with self-lockout protection)
- Activity history (immutable audit log with request trace IDs) and background worker job monitor with retry

**Backend Infrastructure**
- Atomic conditional SQL stock reservation (`UPDATE ... WHERE available >= qty`)
- Background worker (`app/worker.py`) with row leases, exponential retry backoff, receipt & status emails, and automatic expiration of stale pending reservations
- HMAC-SHA256 verified, deduplicated payment webhook (`POST /webhooks/payments`)
- Alembic database migrations (`alembic/versions/0001_initial_schema.py`)
- Structured JSON logs, `X-Request-ID` / `X-Trace-ID` propagation, `/health`, `/ready`, `/metrics`, and optional OTel OTLP export

## CLI Commands

```bash
python -m app.cli init-db
python -m app.cli seed [--with-demo-users]
python -m app.cli make-admin you@example.com
python -m app.cli run-worker
```
