"""Login with a one-time code (email or phone).
Rules: 6 digits, valid 5 minutes, 5 wrong tries lock the identifier for 10 minutes,
max 3 code requests per 10 minutes. Codes are stored hashed.
Email: sent through Gmail SMTP if SMTP_USER/SMTP_PASS are set in api/.env, otherwise DEMO mode.
Phone: DEMO mode only (no paid SMS): the code is returned to the screen and printed in the backend window."""
import hashlib, hmac, os, re, secrets, smtplib, ssl
from datetime import datetime, timedelta
from email.message import EmailMessage
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from db import get_db
import models as m

router = APIRouter()
TTL = timedelta(minutes=5)
LOCK = timedelta(minutes=10)
MAX_TRIES = 5
MAX_REQ = 3
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def norm(identifier: str) -> tuple[str, str]:
    """Return (kind, normalized). kind is 'email' or 'phone'."""
    s = identifier.strip()
    if "@" in s:
        if not EMAIL_RE.match(s) or len(s) > 120:
            raise HTTPException(422, "الإيميل غلط")
        return "email", s.lower()
    d = re.sub(r"[\s\-\(\)]", "", s)
    if d.startswith("+"):
        d = d[1:]
    if d.startswith("00"):
        d = d[2:]
    if not d.isdigit() or not 8 <= len(d) <= 15:
        raise HTTPException(422, "رقم الموبايل غلط")
    if d.startswith("01") and len(d) == 11:  # Egyptian local format -> international
        d = "2" + d
    return "phone", d


def _hash(identifier: str, code: str) -> str:
    key = os.getenv("SECRET_KEY") or "dev-secret-change-me"
    return hmac.new(key.encode(), f"{identifier}:{code}".encode(), hashlib.sha256).hexdigest()


def smtp_ready() -> bool:
    u, p = os.getenv("SMTP_USER", ""), os.getenv("SMTP_PASS", "")
    return bool(u and p) and "your-" not in u and "your-" not in p


def send_email(to: str, code: str) -> None:
    msg = EmailMessage()
    msg["Subject"] = f"كود الدخول إلى ShopPilot: {code}"
    msg["From"] = os.environ["SMTP_USER"]
    msg["To"] = to
    msg.set_content(f"كود الدخول بتاعك: {code}\nالكود صالح 5 دقائق. لو مش إنتِ اللي طلبتيه تجاهلي الرسالة.\n\nYour ShopPilot login code: {code} (valid 5 minutes).")
    with smtplib.SMTP_SSL("smtp.gmail.com", 465, context=ssl.create_default_context(), timeout=20) as s:
        s.login(os.environ["SMTP_USER"], os.environ["SMTP_PASS"].replace(" ", ""))
        s.send_message(msg)


class RequestIn(BaseModel):
    identifier: str = Field(min_length=3, max_length=120)
    channel: Optional[Literal["email", "phone"]] = None  # the tab the user picked


class VerifyIn(BaseModel):
    identifier: str = Field(min_length=3, max_length=120)
    code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")
    role: Optional[Literal["seller", "buyer"]] = None
    name: str = Field(default="", max_length=80)


def _find_user(db: Session, kind: str, ident: str):
    if kind == "email":
        return db.scalar(select(m.User).where(m.User.email == ident))
    return db.scalar(select(m.User).where(m.User.phone == ident))


def _locked(db: Session, ident: str, now: datetime):
    row = db.scalar(select(m.OtpCode).where(m.OtpCode.identifier == ident, m.OtpCode.locked_until > now)
                    .order_by(m.OtpCode.id.desc()))
    return row.locked_until if row else None


@router.post("/auth/otp/request")
def otp_request(body: RequestIn, db: Session = Depends(get_db)):
    kind, ident = norm(body.identifier)
    if body.channel and body.channel != kind:
        raise HTTPException(422, "الإيميل غلط" if body.channel == "email" else "رقم الموبايل غلط")
    now = datetime.utcnow()
    lk = _locked(db, ident, now)
    if lk:
        raise HTTPException(429, f"محاولات كتير. جربي بعد {int((lk - now).total_seconds() // 60) + 1} دقيقة")
    recent = db.scalars(select(m.OtpCode).where(m.OtpCode.identifier == ident, m.OtpCode.created_at > now - LOCK)).all()
    if len(recent) >= MAX_REQ:
        raise HTTPException(429, "طلبتي كود كتير. استني شوية وجربي تاني")
    code = f"{secrets.randbelow(1_000_000):06d}"
    for old in db.scalars(select(m.OtpCode).where(m.OtpCode.identifier == ident, m.OtpCode.used == 0)).all():
        old.used = 1  # only the newest code works
    db.add(m.OtpCode(identifier=ident, code_hash=_hash(ident, code), expires_at=now + TTL))
    db.commit()
    out = {"sent": True, "channel": kind, "expires_in": int(TTL.total_seconds()), "is_new": _find_user(db, kind, ident) is None}
    if kind == "email" and smtp_ready():
        try:
            send_email(ident, code)
        except Exception as x:  # wrong app password, no internet, ...
            print("OTP email failed:", type(x).__name__, x)
            raise HTTPException(502, "ما قدرناش نبعت الإيميل. راجعي إعدادات Gmail في ملف .env")
        out["demo"] = False
    else:
        out["demo"] = True
        out["demo_code"] = code
        print(f"[DEMO OTP] {ident}: {code}")
    return out


@router.post("/auth/otp/verify")
def otp_verify(body: VerifyIn, db: Session = Depends(get_db)):
    kind, ident = norm(body.identifier)
    now = datetime.utcnow()
    lk = _locked(db, ident, now)
    if lk:
        raise HTTPException(429, f"الحساب مقفول مؤقتاً. جربي بعد {int((lk - now).total_seconds() // 60) + 1} دقيقة")
    row = db.scalar(select(m.OtpCode).where(m.OtpCode.identifier == ident, m.OtpCode.used == 0).order_by(m.OtpCode.id.desc()))
    if not row or row.expires_at < now:
        raise HTTPException(400, "الكود انتهى. اطلبي كود جديد")
    if not hmac.compare_digest(row.code_hash, _hash(ident, body.code)):
        row.tries += 1
        left = MAX_TRIES - row.tries
        if left <= 0:
            row.locked_until = now + LOCK; row.used = 1
            db.commit()
            raise HTTPException(429, "الكود غلط 5 مرات. اتقفل 10 دقايق")
        db.commit()
        raise HTTPException(400, f"الكود غلط. فاضل {left} محاولات")
    u = _find_user(db, kind, ident)
    if not u:
        if not body.role:
            raise HTTPException(422, "role_required")
        email = ident if kind == "email" else f"{ident}@phone.shoppilot"
        u = m.User(email=email, name=body.name.strip() or ("" if kind == "email" else ident), password_hash="otp-only$x",
                   role=body.role, phone=ident if kind == "phone" else "")
        db.add(u)
    row.used = 1
    db.commit()
    from main import make_token
    return {"token": make_token(u), "role": u.role, "name": u.name}
