"""KENZ-OWNER-GATE: the owner panel sits behind a password of the owner's own choosing.

Her words, 2026-12-25: a button inside her own account opens a password screen and then the panel.
The password is set by her inside the app and kept on the server. Nothing about the panel is
reachable without it - every /platform answer that shows money asks for the unlock key first, and
everyone who is not one of her accounts gets the same "not found" a page that does not exist gets.

How the password is kept: PBKDF2-SHA256, 200k rounds, a random salt per password, and only the hash
is stored (platform_settings row "owner.password"). It is never written in the code, never printed,
never sent to a page, and it cannot be read back out of the database. Changing it makes every key
that was handed out before stop working.

The unlock key: "<user id>.<expiry>.<signature>", signed with the server's SECRET_KEY together with
the stored password hash, valid for 8 hours. It lives in the browser's session storage, so closing
the tab locks the panel again.
"""
import hashlib
import hmac
import os
import secrets
import time
from typing import Optional

import jwt
from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from db import get_db
import models as m

router = APIRouter()
_bearer = HTTPBearer(auto_error=False)

PW_KEY = "owner.password"
ITERATIONS = 200_000
TOKEN_HOURS = 8
MAX_TRIES = 5           # wrong passwords before the screen waits a minute
LOCK_SECONDS = 60

_FAILS: dict[int, list[float]] = {}   # user id -> moments of the recent wrong tries


# ---------- who the owner is ----------
def owner_emails() -> set:
    """PLATFORM_OWNER_EMAILS in api/.env, comma separated. Empty means nobody."""
    raw = os.getenv("PLATFORM_OWNER_EMAILS") or ""
    return {e.strip().lower() for e in raw.replace(";", ",").split(",") if e.strip()}


def is_owner(user: Optional[m.User]) -> bool:
    if not user:
        return False
    return (user.email or "").strip().lower() in owner_emails()


# ---------- settings, one row each ----------
def get_setting(db: Session, key: str, default: str = "") -> str:
    row = db.get(m.PlatformSetting, key)
    return (row.value if row and row.value is not None else default)


def put_setting(db: Session, key: str, value: str) -> None:
    row = db.get(m.PlatformSetting, key)
    if row:
        row.value = value
        row.updated_at = m.datetime.utcnow()
    else:
        db.add(m.PlatformSetting(key=key, value=value))
    db.commit()


# ---------- the password ----------
def hash_password(pw: str) -> str:
    salt = secrets.token_hex(16)
    h = hashlib.pbkdf2_hmac("sha256", pw.encode("utf-8"), bytes.fromhex(salt), ITERATIONS).hex()
    return f"pbkdf2${ITERATIONS}${salt}${h}"


def check_password(pw: str, stored: str) -> bool:
    try:
        _, rounds, salt, want = (stored or "").split("$")
        got = hashlib.pbkdf2_hmac("sha256", pw.encode("utf-8"), bytes.fromhex(salt), int(rounds)).hex()
        return hmac.compare_digest(got, want)
    except Exception:
        return False


def has_password(db: Session) -> bool:
    return bool(get_setting(db, PW_KEY))


# ---------- the unlock key ----------
def _secret() -> str:
    from main import SECRET  # noqa: E402  (main is loaded by the time a request arrives)
    return SECRET


def issue_key(db: Session, user_id: int) -> str:
    """A key that proves this browser unlocked the panel, and dies when the password changes."""
    exp = int(time.time()) + TOKEN_HOURS * 3600
    body = f"{user_id}.{exp}"
    sig = hmac.new((_secret() + get_setting(db, PW_KEY)).encode(), body.encode(), hashlib.sha256).hexdigest()[:40]
    return f"{body}.{sig}"


def key_ok(db: Session, key: str, user_id: int) -> bool:
    try:
        uid, exp, sig = (key or "").split(".")
        if int(uid) != int(user_id) or int(exp) < int(time.time()):
            return False
        body = f"{uid}.{exp}"
        want = hmac.new((_secret() + get_setting(db, PW_KEY)).encode(), body.encode(), hashlib.sha256).hexdigest()[:40]
        return hmac.compare_digest(sig, want)
    except Exception:
        return False


# ---------- the two dependencies ----------
def owner_account(cred: HTTPAuthorizationCredentials = Depends(_bearer), db: Session = Depends(get_db)) -> m.User:
    """The signed-in user, and only if they are on the owner list. Everyone else: "not found"."""
    if not cred or not cred.credentials:
        raise HTTPException(404, "Not found")
    try:
        uid = int(jwt.decode(cred.credentials, _secret(), ["HS256"])["sub"])
    except Exception:
        raise HTTPException(404, "Not found")
    user = db.get(m.User, uid)
    if not is_owner(user):
        raise HTTPException(404, "Not found")
    return user


def require_owner(user: m.User = Depends(owner_account),
                  key: str = Header(default="", alias="X-Kenz-Key"),
                  db: Session = Depends(get_db)) -> m.User:
    """An owner account AND an unlocked panel. Without both, the answer is the same "not found"."""
    if not has_password(db) or not key_ok(db, key, user.id):
        raise HTTPException(404, "Not found")
    return user


# ---------- the gate itself ----------
class PwIn(BaseModel):
    password: str = Field(min_length=6, max_length=200)
    current: str = ""


class OpenIn(BaseModel):
    password: str = Field(min_length=1, max_length=200)


@router.get("/platform/gate")
def gate_state(user: m.User = Depends(owner_account), db: Session = Depends(get_db)):
    """Whether a password has been set yet. It says nothing about what the password is."""
    return {"set": has_password(db)}


@router.post("/platform/gate/set")
def gate_set(body: PwIn, user: m.User = Depends(owner_account), db: Session = Depends(get_db)):
    """Set the panel password the first time, or change it (then the current one is required)."""
    if has_password(db):
        if not check_password(body.current, get_setting(db, PW_KEY)):
            raise HTTPException(403, "كلمة السر الحالية غلط")
    if len(body.password.strip()) < 6:
        raise HTTPException(422, "كلمة السر 6 حروف على الأقل")
    put_setting(db, PW_KEY, hash_password(body.password))
    _FAILS.pop(user.id, None)
    return {"ok": True, "key": issue_key(db, user.id)}


@router.post("/platform/gate/open")
def gate_open(body: OpenIn, user: m.User = Depends(owner_account), db: Session = Depends(get_db)):
    """The password screen. Five wrong tries and it waits a minute, so nobody guesses their way in."""
    now = time.time()
    tries = [t for t in _FAILS.get(user.id, []) if now - t < LOCK_SECONDS]
    if len(tries) >= MAX_TRIES:
        raise HTTPException(429, f"حاولت كتير. استنى {LOCK_SECONDS} ثانية وجرّب تاني")
    if not has_password(db) or not check_password(body.password, get_setting(db, PW_KEY)):
        tries.append(now)
        _FAILS[user.id] = tries
        raise HTTPException(403, "كلمة السر غلط")
    _FAILS.pop(user.id, None)
    return {"ok": True, "key": issue_key(db, user.id)}
