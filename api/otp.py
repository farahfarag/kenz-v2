"""Login with a one-time code (email or phone).
Rules: 6 digits, valid 2 minutes, 5 wrong tries lock the identifier for 10 minutes,
max 3 code requests per 10 minutes. Codes are stored hashed.
Email: sent through Gmail SMTP if SMTP_USER/SMTP_PASS are set in api/.env, otherwise DEMO mode.
Phone: DEMO mode only (no paid SMS): the code is returned to the screen and printed in the backend window."""
import hashlib, hmac, os, re, secrets, smtplib, ssl
from datetime import datetime, timedelta
from email.message import EmailMessage
from typing import Literal, Optional
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from db import get_db
import models as m
from whatsapp import send_whatsapp_code, whatsapp_ready  # KENZ-WHATSAPP

router = APIRouter()
TTL = timedelta(minutes=2)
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


def smtp_cfg() -> tuple[str, int, bool]:
    """Where the code email goes out. Defaults to Gmail; SMTP_HOST/PORT/SECURE let you
    point it at another provider (or a local test server)."""
    host = (os.getenv("SMTP_HOST") or "smtp.gmail.com").strip()
    try:
        port = int(os.getenv("SMTP_PORT") or 465)
    except ValueError:
        port = 465
    secure = (os.getenv("SMTP_SECURE") or "1").strip().lower() not in ("0", "false", "no")
    return host, port, secure


def _mail_body(code: str) -> str:
    return ("كود الدخول بتاعك في Kenz: " + code + "\n"
            "الكود صالح دقيقتين. لو مش أنت اللي طلبه، تجاهل الرسالة.\n\n"
            "Your Kenz login code: " + code + " (valid for 2 minutes).")


def _mail_html(code: str) -> str:
    return (
        '<div dir="rtl" style="font-family:Segoe UI,Tahoma,Arial,sans-serif;background:#faf5ff;padding:28px">'
        '<div style="max-width:420px;margin:0 auto;background:#fff;border-radius:18px;padding:28px;'
        'box-shadow:0 10px 30px rgba(124,58,237,.14);text-align:center">'
        '<div style="font-weight:800;font-size:20px;color:#7c3aed;margin-bottom:6px">Kenz</div>'
        '<div style="color:#6b7280;font-size:14px;margin-bottom:18px">كود الدخول بتاعك</div>'
        '<div style="font-size:34px;font-weight:800;letter-spacing:8px;color:#0f1b3d;'
        'background:#f7f1ff;border-radius:14px;padding:14px 0;direction:ltr">' + code + '</div>'
        '<div style="color:#6b7280;font-size:13px;margin-top:18px;line-height:1.7">'
        'الكود صالح دقيقتين.<br>لو مش أنت اللي طلبه، تجاهل الرسالة.</div>'
        '</div></div>')


# KENZ-MAIL: no picture at all - the card is text only, so there is nothing to load, nothing to break and no empty box.
from email.mime.multipart import MIMEMultipart  # KENZ-MAIL
from email.mime.text import MIMEText  # KENZ-MAIL
# KENZ-OTP-LINK: the site the code email links to. MAIL_LINK_BASE overrides it if the site ever moves.
LINK_BASE = (os.getenv("MAIL_LINK_BASE") or "https://kenz-pink.vercel.app").rstrip("/")

def origin_base(request) -> str:
    """The scheme://host the browser called us from, or '' when the caller did not say.
    MAIL_LINK_BASE, when set, still wins: that is the explicit override for production."""
    if os.getenv("MAIL_LINK_BASE"):
        return ""
    try:
        raw = (request.headers.get("origin") or request.headers.get("referer") or "").strip()
        u = urlsplit(raw)
        if u.scheme in ("http", "https") and u.netloc:
            return u.scheme + "://" + u.netloc
    except Exception:
        pass
    return ""

def _code_link(identifier: str, code: str, base: str = "") -> str:
    """A link that opens Kenz with the code already in the address bar, so it fills itself in."""
    from urllib.parse import quote
    b = (base or LINK_BASE).rstrip("/")
    return b + "/#otp=" + code + "&id=" + quote(identifier, safe="")

# The code email. Text only, no images, nothing to load; the code can be selected in one tap and the
# button opens the site with the code in place, so it never has to be copied by hand.
_CODE_HTML = """
<div dir="rtl" style="margin:0;padding:26px 12px;background:#f6f4ff;font-family:'Segoe UI',Tahoma,Arial,sans-serif">
  <div style="max-width:440px;margin:0 auto;background:#ffffff;border:1px solid #e9e2ff;border-radius:22px;padding:28px 22px 24px">
    <div style="text-align:center;font-size:21px;font-weight:800;color:#7c3aed;letter-spacing:.5px">Kenz</div>
    <div style="text-align:center;font-size:17px;font-weight:700;color:#33285c;margin-top:16px">تم طلب الرمز</div>
    <table role="presentation" align="center" dir="ltr" cellpadding="0" cellspacing="6" border="0" style="margin:18px auto 0;border-collapse:separate;border-spacing:6px;direction:ltr">
      <tr>@@BOXES@@</tr>
    </table>
    <div style="text-align:center;margin:16px 0 0;font-size:14px;color:#4b3f72">
      الرمز: <span dir="ltr" style="direction:ltr;unicode-bidi:isolate;-webkit-user-select:all;user-select:all;letter-spacing:1px">@@CODE@@</span>
    </div>
    <div style="text-align:center;margin:22px 0 0">
      <a href="@@LINK@@" style="display:inline-block;background:#7c3aed;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:15px 34px;border-radius:999px">ادخل على كنز بالكود</a>
    </div>
    <div style="text-align:center;font-size:13px;color:#6b6285;line-height:1.9;margin-top:22px">الزرار بيفتح الموقع ويحط الرمز لوحده، مش محتاج تنسخه.<br>الرمز صالح دقيقتين. لو مش أنت اللي طلبه، تجاهل الرسالة.</div>
    <div style="margin-top:22px;padding-top:16px;border-top:1px solid #f0ebff;text-align:center;font-size:11px;color:#a29bb8;direction:ltr">Your Kenz login code, valid for 2 minutes</div>
  </div>
</div>
"""

# one digit per box. The digits are written with no space between the cells, so a mail app that
# reads the text still sees one six-digit code, and the line under the boxes carries it as one string.
_CODE_CELL = '<td width="40" height="54" align="center" valign="middle" style="width:40px;height:54px;background:#f7f1ff;border:1px solid #e4d9ff;border-radius:13px;font-family:Consolas,\'Courier New\',monospace;font-size:26px;font-weight:800;color:#5b21b6;text-align:center;line-height:52px">{d}</td>'

def code_email_html(code: str, link: str) -> str:
    cells = "".join(_CODE_CELL.format(d=d) for d in code)
    return (_CODE_HTML.replace("@@BOXES@@", cells)
            .replace("@@CODE@@", code)
            .replace("@@LINK@@", link))


def _smtp_send(msg) -> None:  # KENZ-SMTP-FIRST
    """Send the message as the account itself. Gmail SMTP with an app password by default."""
    host, port, secure = "smtp.gmail.com", 465, True
    try:
        host, port, secure = smtp_cfg()  # KENZ-MAIL: SMTP_HOST/PORT/SECURE still work if they are set
    except Exception:
        pass
    if secure:
        conn = smtplib.SMTP_SSL(host, port, context=ssl.create_default_context(), timeout=20)
    else:
        conn = smtplib.SMTP(host, port, timeout=20)
        conn.starttls(context=ssl.create_default_context())
    with conn as s:
        if os.environ.get("SMTP_USER") and os.environ.get("SMTP_PASS"):
            s.login(os.environ["SMTP_USER"], os.environ["SMTP_PASS"].replace(" ", ""))
        s.send_message(msg)


def _gmail_api_send(msg) -> None:  # KENZ-GMAILAPI
    """Send through the Gmail API as the account that owns the refresh token.
    Any refusal comes back with the step and Google's own answer, never a bare 401."""
    _step = "start"
    try:
        import base64 as _b64g, json as _jsong, urllib.request as _urg
        from urllib.parse import urlencode as _urlenc
        _step = "token"
        _tok = _urg.Request(
            "https://oauth2.googleapis.com/token",
            data=_urlenc({
                "client_id": (os.environ.get("GMAIL_CLIENT_ID") or os.environ.get("GOOGLE_CLIENT_ID") or "").strip(),
                "client_secret": (os.environ.get("GMAIL_CLIENT_SECRET") or os.environ.get("GOOGLE_CLIENT_SECRET") or "").strip(),
                "refresh_token": (os.environ.get("GOOGLE_REFRESH_TOKEN") or "").strip(),
                "grant_type": "refresh_token",
            }).encode("utf-8"),
            headers={"Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json"},
        )
        _access = _jsong.loads(_urg.urlopen(_tok, timeout=20).read().decode("utf-8"))["access_token"]
        _sender = (os.environ.get("MAIL_FROM") or os.environ.get("SMTP_USER") or "").strip()
        if msg["From"] is not None:
            del msg["From"]  # Message.__setitem__ appends, so drop the old From before setting the new one
        if _sender:
            msg["From"] = "Kenz <" + _sender + ">"
        # with no address set the From header stays off and Gmail uses the account that owns the token
        _step = "send"
        _raw = _b64g.urlsafe_b64encode(msg.as_bytes().replace(b"\n", b"\r\n")).decode("ascii")
        _send = _urg.Request(
            "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
            data=_jsong.dumps({"raw": _raw}).encode("utf-8"),
            headers={"Authorization": "Bearer " + _access, "Content-Type": "application/json", "Accept": "application/json"},
        )
        _urg.urlopen(_send, timeout=20).read()
    except Exception as _gx:
        _det = "step=" + _step + " " + type(_gx).__name__ + ": " + str(_gx)
        if getattr(_gx, "code", None):
            _det += " | HTTP " + str(_gx.code)
            try:
                _body = " ".join(_gx.read().decode("utf-8", "replace").split())[:300]
            except Exception:
                _body = ""
            if _body:
                _det += " | " + _body
        raise RuntimeError(_det) from _gx


def send_email(to: str, code: str, link_base: str = "") -> None:  # KENZ-MAIL
    """Login code by email, text and HTML only. No picture, no attachment, nothing to load."""
    user = (os.environ.get("SMTP_USER") or "").strip()
    msg = MIMEMultipart("related")  # KENZ-MAIL
    msg["Subject"] = "كود الدخول إلى Kenz: " + code
    msg["From"] = "Kenz <" + user + ">"
    msg["To"] = to
    alt = MIMEMultipart("alternative")
    msg.attach(alt)
    link = _code_link(to, code, link_base)  # KENZ-OTP-LINK
    # the code is the first thing in the text part: that is what a mail app reads when it looks
    # for a one-time code to offer a copy button for
    plain = (code + "\n\n"
             "كود الدخول بتاعك في Kenz. الرمز صالح دقيقتين.\n"
             "لو مش أنت اللي طلبه، تجاهل الرسالة.\n"
             "للدخول على طول: " + link + "\n\n"
             "Your Kenz login code: " + code + " (valid for 2 minutes).")
    alt.attach(MIMEText(plain, "plain", "utf-8"))
    html = code_email_html(code, link)
    alt.attach(MIMEText(html, "html", "utf-8"))
    # KENZ-SMTP-FIRST: Google only trusts a gmail.com From when Google itself sends it, so the
    # account's own SMTP (an app password) goes first. If it refuses, the chain below still runs,
    # so a wrong password can never stop the code from being delivered.
    try:
        _smtp_send(msg)
        return
    except Exception as _sx:  # wrong app password, blocked port, no internet...
        print("SMTP failed, trying the next transport:", type(_sx).__name__ + ":", _sx)
    # KENZ-GMAILAPI: send through the Gmail API when the account's refresh token is set
    g_refresh = (os.environ.get("GOOGLE_REFRESH_TOKEN") or "").strip()
    g_client = (os.environ.get("GMAIL_CLIENT_ID") or os.environ.get("GOOGLE_CLIENT_ID") or "").strip()
    g_secret = (os.environ.get("GMAIL_CLIENT_SECRET") or os.environ.get("GOOGLE_CLIENT_SECRET") or "").strip()
    if g_refresh and g_client and g_secret:
        try:
            _gmail_api_send(msg)
            return
        except Exception as _gx:  # KENZ-GMAILAPI: this branch must never break the login code email
            print("GMAILAPI failed, falling back:", _gx)
    # KENZ-GMAILAPI: end
    # KENZ-MAILJET: send through Mailjet's HTTPS API when both keys are set
    mj_pub = (os.environ.get("MJ_APIKEY_PUBLIC") or "").strip()
    mj_priv = (os.environ.get("MJ_APIKEY_PRIVATE") or "").strip()
    if mj_pub and mj_priv:
        import base64 as _b64, json as _json, urllib.request as _ur
        _from = (os.environ.get("MAIL_FROM") or user or "").strip()
        _payload = {"Messages": [{
            "From": {"Email": _from, "Name": "Kenz"},
            "To": [{"Email": to}],
            "Subject": msg["Subject"],
            "TextPart": plain,
            "HTMLPart": html,
        }]}
        _req = _ur.Request(
            "https://api.mailjet.com/v3.1/send",
            data=_json.dumps(_payload).encode("utf-8"),
            headers={
                "Authorization": "Basic " + _b64.b64encode((mj_pub + ":" + mj_priv).encode("utf-8")).decode("ascii"),
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
        )
        _ur.urlopen(_req, timeout=20).read()
        return
    # KENZ-MAILJET: end
    if os.environ.get("RESEND_API_KEY"): __import__("urllib.request").request.urlopen(__import__("urllib.request").request.Request("https://api.resend.com/emails", data=__import__("json").dumps({"from": "Kenz <onboarding@resend.dev>", "to": [to], "subject": msg["Subject"], "html": html}).encode(), headers={"Authorization": "Bearer " + os.environ["RESEND_API_KEY"], "Content-Type": "application/json"}), timeout=20).read(); return
    _smtp_send(msg)  # KENZ-SMTP-FIRST: last resort, if every transport above refused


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
def otp_request(body: RequestIn, request: Request, db: Session = Depends(get_db)):
    kind, ident = norm(body.identifier)
    if body.channel and body.channel != kind:
        raise HTTPException(422, "الإيميل غلط" if body.channel == "email" else "رقم الموبايل غلط")
    now = datetime.utcnow()
    lk = _locked(db, ident, now)
    if lk:
        raise HTTPException(429, f"محاولات كتير. جرّب بعد {int((lk - now).total_seconds() // 60) + 1} دقيقة")
    recent = db.scalars(select(m.OtpCode).where(m.OtpCode.identifier == ident, m.OtpCode.created_at > now - LOCK)).all()
    if len(recent) >= MAX_REQ:
        raise HTTPException(429, "طلبت كود كتير. استني شوية وجرّب تاني")
    code = f"{secrets.randbelow(1_000_000):06d}"
    for old in db.scalars(select(m.OtpCode).where(m.OtpCode.identifier == ident, m.OtpCode.used == 0)).all():
        old.used = 1  # only the newest code works
    db.add(m.OtpCode(identifier=ident, code_hash=_hash(ident, code), expires_at=now + TTL))
    db.commit()
    out = {"sent": True, "channel": kind, "expires_in": int(TTL.total_seconds()), "is_new": _find_user(db, kind, ident) is None}
    # KENZ-OTP-CLOSED: the code leaves the server by one road only - the message itself. It is never in
    # this response and never printed on screen. If no sender is configured the request fails with a
    # clear error, so a missing setting can never turn into a way in.
    if kind == "email":
        if not smtp_ready():
            raise HTTPException(503, "الإيميل مش متظبط على السيرفر لسه. جرّب الدخول برقم الموبايل، أو كلّمنا.")
        try:
            send_email(ident, code, origin_base(request))
        except Exception as x:  # wrong app password, no internet, ...
            print("OTP email failed:", type(x).__name__, x)
            raise HTTPException(502, "ما قدرناش نبعت الإيميل. راجع SMTP_USER و SMTP_PASS في ملف api/.env (لازم App password من جوجل)")
    else:
        if not whatsapp_ready():
            raise HTTPException(503, "الواتساب مش متظبط على السيرفر لسه. جرّب الدخول بالإيميل، أو كلّمنا.")
        try:
            send_whatsapp_code(ident, code)
            out["via"] = "whatsapp"
            print(f"[WHATSAPP OTP] sent to {ident}")
        except Exception as x:  # no internet, expired token, number not allowed, ...
            print("OTP whatsapp failed:", type(x).__name__, x)
            raise HTTPException(502, "ما قدرناش نبعت الكود على واتساب. جرّب الدخول بالإيميل.")
    return out


@router.post("/auth/otp/verify")
def otp_verify(body: VerifyIn, db: Session = Depends(get_db)):
    kind, ident = norm(body.identifier)
    now = datetime.utcnow()
    lk = _locked(db, ident, now)
    if lk:
        raise HTTPException(429, f"الحساب مقفول مؤقتاً. جرّب بعد {int((lk - now).total_seconds() // 60) + 1} دقيقة")
    row = db.scalar(select(m.OtpCode).where(m.OtpCode.identifier == ident, m.OtpCode.used == 0).order_by(m.OtpCode.id.desc()))
    if not row or row.expires_at < now:
        raise HTTPException(400, "الكود انتهى. اطلب كود جديد")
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
