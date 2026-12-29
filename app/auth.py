import hashlib
import secrets
import threading
import time
from collections import defaultdict, deque
from datetime import timedelta

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import AuditEvent, User, UserSession, now
from .observability import get_trace_id

router = APIRouter(prefix="/auth", tags=["auth"])
hasher = PasswordHasher()
DUMMY_HASH = hasher.hash("timing-placeholder")
COOKIE_SECURE = settings.cookie_secure
TTL = timedelta(hours=settings.session_ttl_hours)

_rate_lock = threading.Lock()
_login_attempts: dict[str, deque[float]] = defaultdict(deque)


def reset_rate_limiter() -> None:
    with _rate_lock:
        _login_attempts.clear()


def _check_login_rate_limit(key: str) -> bool:
    """Returns True if allowed, False if rate limited."""
    cutoff = time.monotonic() - settings.login_rate_limit_window_seconds
    with _rate_lock:
        q = _login_attempts[key]
        while q and q[0] < cutoff:
            q.popleft()
        if len(q) >= settings.login_rate_limit_max:
            return False
        q.append(time.monotonic())
        return True


def _clear_login_rate_limit(key: str) -> None:
    with _rate_lock:
        _login_attempts.pop(key, None)


class RegisterBody(BaseModel):
    model_config = ConfigDict(extra="forbid")  # nobody can send "role"
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str | None = Field(default=None, max_length=120)


class Credentials(BaseModel):
    model_config = ConfigDict(extra="forbid")  # nobody can send "role"
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def audit(
    db: Session,
    user_id: int | None,
    action: str,
    outcome: str,
    *,
    entity_type: str | None = None,
    entity_id: str | int | None = None,
    details: str | None = None,
) -> None:
    alias = f"user-{user_id}" if user_id else "anonymous"
    db.add(
        AuditEvent(
            actor_alias=alias,
            action=action,
            outcome=outcome,
            entity_type=entity_type,
            entity_id=str(entity_id) if entity_id is not None else None,
            details=details,
            trace_id=get_trace_id(),
        )
    )


def _user_dto(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "is_active": user.is_active,
        "created_at": user.created_at,
    }


def current_user(session: str | None = Cookie(None), db: Session = Depends(get_db)) -> User:
    user = None
    if session:
        user = db.scalar(
            select(User)
            .join(UserSession, UserSession.user_id == User.id)
            .where(
                UserSession.token_hash == digest(session),
                UserSession.expires_at > now(),
            )
        )
    if not user or not user.is_active:
        raise HTTPException(401, "Sign in required")
    return user


def admin_user(user: User = Depends(current_user), db: Session = Depends(get_db)) -> User:
    if user.role != "admin":
        audit(db, user.id, "admin_access", "denied")
        db.commit()
        raise HTTPException(403, "Administrator role required")
    return user


@router.post("/register", status_code=201)
def register(body: RegisterBody, db: Session = Depends(get_db)):
    user = User(
        email=body.email.lower(),
        full_name=body.full_name.strip() if body.full_name else None,
        password_hash=hasher.hash(body.password),
    )
    db.add(user)
    try:
        db.flush()
        audit(db, user.id, "register", "success", entity_type="user", entity_id=user.id)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Email already registered")
    return {"id": user.id, "email": user.email, "role": user.role, "full_name": user.full_name}


@router.post("/login")
def login(body: Credentials, request: Request, response: Response, db: Session = Depends(get_db)):
    email = body.email.lower()
    client_host = request.client.host if request.client else "unknown"
    rate_key = f"{client_host}:{email}"
    if not _check_login_rate_limit(rate_key):
        audit(db, None, "login", "rate_limited", details=f"ip={client_host}")
        db.commit()
        raise HTTPException(429, "Too many sign-in attempts. Please wait a few minutes and try again.")

    user = db.scalar(select(User).where(User.email == email))
    try:
        hasher.verify(user.password_hash if user else DUMMY_HASH, body.password)
    except VerificationError:
        user = None

    if user and not user.is_active:
        audit(db, user.id, "login", "denied", details="account_disabled")
        db.commit()
        raise HTTPException(403, "Account is disabled. Contact an administrator.")

    audit(db, user and user.id, "login", "success" if user else "failure")
    if not user:
        db.commit()
        raise HTTPException(401, "Invalid email or password")

    _clear_login_rate_limit(rate_key)
    token = secrets.token_urlsafe(32)
    db.add(UserSession(user_id=user.id, token_hash=digest(token), expires_at=now() + TTL))
    db.commit()
    response.set_cookie(
        settings.cookie_name,
        token,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="lax",
        max_age=int(TTL.total_seconds()),
        path="/",
    )
    return _user_dto(user)


@router.get("/me")
def me(user: User = Depends(current_user)):
    return _user_dto(user)


@router.post("/logout", status_code=204)
def logout(response: Response, session: str | None = Cookie(None), db: Session = Depends(get_db)):
    if session:
        db.execute(delete(UserSession).where(UserSession.token_hash == digest(session)))
        db.commit()
    response.delete_cookie(settings.cookie_name, path="/")
