import contextvars
import json
import logging
import sys
import threading
import time
import uuid
from datetime import datetime, timezone

from fastapi import FastAPI, Request
from fastapi.responses import PlainTextResponse
from starlette.middleware.base import BaseHTTPMiddleware

from .config import settings

trace_id_var: contextvars.ContextVar[str | None] = contextvars.ContextVar("trace_id", default=None)
request_id_var: contextvars.ContextVar[str | None] = contextvars.ContextVar("request_id", default=None)


def get_trace_id() -> str | None:
    return trace_id_var.get()


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
            "service": settings.otel_service_name,
        }
        tid = trace_id_var.get()
        rid = request_id_var.get()
        if tid:
            payload["trace_id"] = tid
        if rid:
            payload["request_id"] = rid
        extra_fields = getattr(record, "structured", None)
        if isinstance(extra_fields, dict):
            payload.update(extra_fields)
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, default=str)


def configure_logging(service_name: str | None = None) -> logging.Logger:
    root = logging.getLogger()
    root.setLevel(logging.INFO)
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    root.handlers = [handler]
    # Reduce noise from uvicorn access logs since middleware logs structured JSON
    logging.getLogger("uvicorn.access").setLevel(logging.WARNING)
    return logging.getLogger(service_name or settings.otel_service_name)


class _MetricsStore:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.request_total: dict[tuple[str, str, int], int] = {}
        self.duration_sum_ms: dict[tuple[str, str], float] = {}
        self.duration_count: dict[tuple[str, str], int] = {}
        self.orders_created_total = 0
        self.payments_total: dict[str, int] = {}

    def record_request(self, method: str, path: str, status: int, duration_ms: float) -> None:
        with self._lock:
            key = (method, path, status)
            self.request_total[key] = self.request_total.get(key, 0) + 1
            dkey = (method, path)
            self.duration_sum_ms[dkey] = self.duration_sum_ms.get(dkey, 0.0) + duration_ms
            self.duration_count[dkey] = self.duration_count.get(dkey, 0) + 1

    def inc_order_created(self) -> None:
        with self._lock:
            self.orders_created_total += 1

    def inc_payment(self, outcome: str) -> None:
        with self._lock:
            self.payments_total[outcome] = self.payments_total.get(outcome, 0) + 1

    def render_prometheus(self) -> str:
        lines = [
            "# HELP http_requests_total Total HTTP requests handled",
            "# TYPE http_requests_total counter",
        ]
        with self._lock:
            for (method, path, status), count in sorted(self.request_total.items()):
                lines.append(
                    f'http_requests_total{{method="{method}",path="{path}",status="{status}"}} {count}'
                )
            lines.extend([
                "# HELP http_request_duration_ms_sum Sum of HTTP request durations in ms",
                "# TYPE http_request_duration_ms_sum counter",
            ])
            for (method, path), total_ms in sorted(self.duration_sum_ms.items()):
                lines.append(
                    f'http_request_duration_ms_sum{{method="{method}",path="{path}"}} {total_ms:.2f}'
                )
            lines.extend([
                "# HELP http_request_duration_ms_count Count of timed HTTP requests",
                "# TYPE http_request_duration_ms_count counter",
            ])
            for (method, path), cnt in sorted(self.duration_count.items()):
                lines.append(
                    f'http_request_duration_ms_count{{method="{method}",path="{path}"}} {cnt}'
                )
            lines.extend([
                "# HELP store_orders_created_total Total orders created",
                "# TYPE store_orders_created_total counter",
                f"store_orders_created_total {self.orders_created_total}",
                "# HELP store_payments_total Sandbox payment outcomes",
                "# TYPE store_payments_total counter",
            ])
            for outcome, cnt in sorted(self.payments_total.items()):
                lines.append(f'store_payments_total{{outcome="{outcome}"}} {cnt}')
        return "\n".join(lines) + "\n"


metrics = _MetricsStore()
logger = logging.getLogger("staging_store.http")


def _extract_trace_id(request: Request) -> str:
    traceparent = request.headers.get("traceparent")
    if traceparent:
        parts = traceparent.split("-")
        if len(parts) == 4 and len(parts[1]) == 32:
            return parts[1]
    incoming = request.headers.get("x-trace-id")
    if incoming and 8 <= len(incoming) <= 64:
        return incoming
    return uuid.uuid4().hex


def _route_template(request: Request) -> str:
    route = request.scope.get("route")
    if route is not None and hasattr(route, "path"):
        return route.path
    return request.url.path


class RequestTracingMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        req_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:16]
        t_id = _extract_trace_id(request)
        t_token = trace_id_var.set(t_id)
        r_token = request_id_var.set(req_id)
        start = time.perf_counter()
        status_code = 500
        try:
            response = await call_next(request)
            status_code = response.status_code
            response.headers["X-Request-ID"] = req_id
            response.headers["X-Trace-ID"] = t_id
            return response
        finally:
            duration_ms = (time.perf_counter() - start) * 1000.0
            path_label = _route_template(request)
            metrics.record_request(request.method, path_label, status_code, duration_ms)
            if path_label not in {"/health", "/ready", "/metrics"}:
                logger.info(
                    "http_request",
                    extra={
                        "structured": {
                            "event": "http_request",
                            "method": request.method,
                            "path": request.url.path,
                            "route": path_label,
                            "status_code": status_code,
                            "duration_ms": round(duration_ms, 2),
                        }
                    },
                )
            trace_id_var.reset(t_token)
            request_id_var.reset(r_token)


def setup_opentelemetry(app: FastAPI, engine) -> None:
    """Attach OpenTelemetry instrumentation when an OTLP endpoint is configured."""
    if not settings.otel_exporter_otlp_endpoint:
        return
    try:
        from opentelemetry import trace
        from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
        from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
        from opentelemetry.instrumentation.sqlalchemy import SQLAlchemyInstrumentor
        from opentelemetry.sdk.resources import Resource
        from opentelemetry.sdk.trace import TracerProvider
        from opentelemetry.sdk.trace.export import BatchSpanProcessor

        resource = Resource.create({"service.name": settings.otel_service_name})
        provider = TracerProvider(resource=resource)
        exporter = OTLPSpanExporter(endpoint=settings.otel_exporter_otlp_endpoint)
        provider.add_span_processor(BatchSpanProcessor(exporter))
        trace.set_tracer_provider(provider)
        FastAPIInstrumentor.instrument_app(app)
        SQLAlchemyInstrumentor().instrument(engine=engine)
        logger.info(
            "otel_initialized",
            extra={"structured": {"endpoint": settings.otel_exporter_otlp_endpoint}},
        )
    except Exception as exc:
        logger.warning(
            "otel_init_failed",
            extra={"structured": {"error": str(exc)}},
        )


def register_metrics_route(app: FastAPI) -> None:
    @app.get("/metrics", include_in_schema=False)
    def prometheus_metrics():
        return PlainTextResponse(metrics.render_prometheus(), media_type="text/plain; version=0.0.4")
