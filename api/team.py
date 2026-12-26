"""Kenz team: more than one person on the same store (the BUSINESS plan).

Three roles:
  owner   - the store's owner. Everything, and the only one who adds, changes or removes people.
  manager - works the shop: products, orders, expenses, the store settings. No people management.
  orders  - orders only: sees the orders and moves them along. No money at all: no expenses,
            no profit, no analytics, and no product cost.

The rules are enforced here, on the server, for every request that reaches a store route, so a
hidden button is never the only thing standing between the orders person and the profit numbers.

Plan: a store has a plan (free | pro | business). Inviting and managing people needs business.
"""
import json
import os
import smtplib
import ssl
from datetime import datetime, timedelta
from email.message import EmailMessage
from typing import Literal, Optional

import jwt
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import DateTime, ForeignKey, Integer, String, func, inspect, select, text
from sqlalchemy.orm import Mapped, Session, mapped_column
from starlette.middleware.base import BaseHTTPMiddleware

from db import Base, SessionLocal, engine, get_db
import models as m

router = APIRouter()
_bearer = HTTPBearer(auto_error=False)

INVITE_DAYS = 7
PLANS = ("free", "pro", "business")


# ---------- the table that holds the people on a store ----------
class StoreMember(Base):
    __tablename__ = "store_members"
    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"), index=True)
    user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), nullable=True)  # filled when the person shows up
    email: Mapped[str] = mapped_column(String, index=True)
    role: Mapped[str] = mapped_column(String, default="orders")  # manager | orders
    invited_by: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)  # invite deadline, until accepted
    joined_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)


class PlanPayment(Base):
    """What she said she paid, and by which method. The gateway is still a demo: this records the
    choice and the amount, it does not charge anything."""
    __tablename__ = "plan_payments"
    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"), index=True)
    plan: Mapped[str] = mapped_column(String)
    method: Mapped[str] = mapped_column(String, default="")
    amount: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String, default="paid")
    paid_by: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


# 199 and 399 a month: the two numbers on her plan slide.
PLAN_CATALOG = [
    {"id": "free", "price": 0},
    {"id": "pro", "price": 199},
    {"id": "business", "price": 399},
]
PLAN_PRICES = {p["id"]: p["price"] for p in PLAN_CATALOG}
PAY_METHODS = ("online", "instapay", "wallet")


def _migrate():
    """Add the plan column to stores that do not have it yet. Safe to run every time."""
    insp = inspect(engine)
    if "stores" in insp.get_table_names():
        cols = [c["name"] for c in insp.get_columns("stores")]
        if "plan" not in cols:
            with engine.begin() as con:
                con.execute(text("ALTER TABLE stores ADD COLUMN plan VARCHAR DEFAULT 'free'"))


Base.metadata.create_all(engine)  # creates store_members only; every other table is left alone
_migrate()


# ---------- who is allowed to do what ----------
OWNER_CAPS = {"products", "orders", "expenses", "money", "settings", "people"}
ROLE_CAPS = {
    "manager": {"products", "orders", "expenses", "money", "settings"},
    "orders": {"orders"},
}
CAP_AR = {
    "products": "المنتجات",
    "orders": "الطلبات",
    "expenses": "المصاريف",
    "money": "الأرباح والتقارير",
    "settings": "إعدادات المتجر",
    "people": "الناس على المتجر",
}
BLOCKED_AR = {
    "products": "تعديل المنتجات مش من صلاحياتك. دي لصاحب المتجر أو المدير.",
    "expenses": "المصاريف دي لصاحب المتجر والمدير بس.",
    "money": "الأرباح والتقارير دي لصاحب المتجر والمدير بس.",
    "settings": "إعدادات المتجر دي لصاحب المتجر والمدير بس.",
    "orders": "الطلبات دي مش من صلاحياتك.",
}


def caps_for(role: str) -> set:
    return OWNER_CAPS if role == "owner" else ROLE_CAPS.get(role, set())


def can(role: str, cap: str) -> bool:
    return cap in caps_for(role)


# ---------- resolving the store of the person asking ----------
def _member_row(db: Session, user: m.User):
    """The membership row for this user: bound to their id, or still waiting for their email."""
    row = db.scalar(select(StoreMember).where(StoreMember.user_id == user.id).order_by(StoreMember.id))
    if row:
        return row
    email = (user.email or "").lower()
    if not email:
        return None
    row = db.scalar(select(StoreMember).where(func.lower(StoreMember.email) == email,
                                              StoreMember.user_id.is_(None)).order_by(StoreMember.id))
    if not row:
        return None
    if row.expires_at and row.expires_at < datetime.utcnow():
        return None  # the invite ran out; nothing joins on its own after that
    return row


def store_for_member(db: Session, user: m.User):
    """The store this user is a member of (not the owner of), or None."""
    row = _member_row(db, user)
    if not row:
        return None
    store = db.get(m.Store, row.store_id)
    if not store:
        return None
    if row.user_id is None:  # first time they show up: bind the invite to this account
        row.user_id = user.id
        row.joined_at = datetime.utcnow()
        row.expires_at = None
        db.commit()
    return store


def store_and_role(db: Session, user: m.User):
    """(store, role, member row). role is 'owner' or the member role, None when neither."""
    store = db.scalar(select(m.Store).where(m.Store.owner_id == user.id))
    if store:
        return store, "owner", None
    row = _member_row(db, user)
    if not row:
        return None, None, None
    store = db.get(m.Store, row.store_id)
    if not store:
        return None, None, None
    if row.user_id is None:
        row.user_id = user.id
        row.joined_at = datetime.utcnow()
        row.expires_at = None
        db.commit()
    return store, row.role, row


def promote(db: Session, user: m.User) -> m.User:
    """An invited person logs in like anybody else; this is what puts them on the store.

    Called from current_user() in main.py, so it covers password login, sign-up and login by code.
    """
    if user.role == "seller":
        return user
    row = _member_row(db, user)
    if not row:
        return user
    row.user_id = user.id
    row.joined_at = row.joined_at or datetime.utcnow()
    row.expires_at = None
    user.role = "seller"
    db.commit()
    db.refresh(user)
    return user


def _current(cred: HTTPAuthorizationCredentials = Depends(_bearer), db: Session = Depends(get_db)) -> m.User:
    """Same token check as main.current_user, without importing main at module level."""
    from main import SECRET  # noqa: E402  (main is fully loaded by the time a request arrives)
    if not cred:
        raise HTTPException(401, "Login required")
    try:
        uid = int(jwt.decode(cred.credentials, SECRET, ["HS256"])["sub"])
    except Exception:
        raise HTTPException(401, "Invalid token")
    user = db.get(m.User, uid)
    if not user:
        raise HTTPException(401, "Invalid token")
    return user


# ---------- the guard: every store route goes through the roles ----------
def required_cap(method: str, path: str):
    """The capability a request needs, or None when the route is not a store route."""
    p = path.rstrip("/") or "/"
    if p == "/store":
        if method in ("GET", "HEAD"):
            return "store_read"
        return "settings" if method == "PUT" else "owner_only"
    for prefix, cap in (("/products", "products"), ("/inventory", "products"),
                        ("/orders", "orders"), ("/expenses", "expenses"), ("/summary", "money")):
        if p == prefix or p.startswith(prefix + "/"):
            if prefix in ("/products", "/inventory") and method in ("GET", "HEAD"):
                return "products_read"
            if prefix == "/orders" and p.endswith("/manual"):
                return "products"  # taking an order by hand means picking from the product list
            return cap
    return None


CORS = {"access-control-allow-origin": "*"}


def _err(status: int, msg: str):
    return JSONResponse({"detail": msg}, status_code=status, headers=CORS)


def _who(request):
    """(user id, store, role) from the bearer token, or None when there is no store user behind it."""
    auth = request.headers.get("authorization") or ""
    if not auth.lower().startswith("bearer "):
        return None
    token = auth[7:].strip()
    try:
        from main import SECRET
        uid = int(jwt.decode(token, SECRET, ["HS256"])["sub"])
    except Exception:
        return None
    db = SessionLocal()
    try:
        user = db.get(m.User, uid)
        if not user:
            return None
        store, role, _row = store_and_role(db, user)
        if not store:
            return None
        return user.id, store, role
    except Exception:
        return None
    finally:
        db.close()


class TeamGuard(BaseHTTPMiddleware):
    """Stops a member from reaching what their role does not allow, whatever the screen shows."""

    async def dispatch(self, request, call_next):
        cap = required_cap(request.method.upper(), request.url.path)
        if not cap:
            return await call_next(request)
        info = _who(request)
        if not info:
            return await call_next(request)  # no store yet: main.py's own checks answer
        _uid, store, role = info
        if role == "owner":
            return await call_next(request)
        if cap == "owner_only":
            return _err(403, "دي حاجة صاحب المتجر بس.")
        if cap in ("store_read", "products_read"):
            pass
        elif not can(role, cap):
            return _err(403, BLOCKED_AR.get(cap, "مش من صلاحياتك."))
        response = await call_next(request)
        if cap == "products_read" and role == "orders" and response.status_code == 200:
            # the orders person needs product names to read an order, never the buying cost
            body = b"".join([chunk async for chunk in response.body_iterator])
            try:
                data = json.loads(body)
            except ValueError:
                return Response(content=body, status_code=response.status_code,
                                headers=dict(response.headers), media_type=response.media_type)
            if isinstance(data, list):
                for row in data:
                    if isinstance(row, dict):
                        row.pop("cost", None)
            return JSONResponse(data, status_code=response.status_code, headers=CORS)
        return response


def install(app):
    app.add_middleware(TeamGuard)


# ---------- the team screen's API ----------
class InviteIn(BaseModel):
    email: EmailStr
    role: Literal["manager", "orders"]


class RoleIn(BaseModel):
    role: Literal["manager", "orders"]


class PlanChooseIn(BaseModel):
    plan: Literal["free", "pro", "business"]
    method: Optional[Literal["online", "instapay", "wallet"]] = None


def _plan(store: m.Store) -> str:
    return (getattr(store, "plan", None) or "free").lower()


def _need_business(store: m.Store):
    if _plan(store) != "business":
        raise HTTPException(402, "الناس على المتجر دي في باقة BUSINESS. بدّل الباقة الأول.")


def _people(db: Session, store: m.Store, me_id: int) -> list:
    owner = db.get(m.User, store.owner_id)
    out = [{"id": 0, "name": (owner.name if owner else "") or "صاحب المتجر",
            "email": owner.email if owner else "", "role": "owner", "status": "active",
            "you": bool(owner and owner.id == me_id)}]
    rows = db.scalars(select(StoreMember).where(StoreMember.store_id == store.id)).all()
    rows = sorted(rows, key=lambda r: (0 if r.user_id else 1, r.id))
    for r in rows:
        u = db.get(m.User, r.user_id) if r.user_id else None
        out.append({"id": r.id, "name": (u.name if u else "") or "", "email": r.email, "role": r.role,
                    "status": "active" if r.user_id else "invited",
                    "you": bool(u and u.id == me_id),
                    "joined_at": r.joined_at.isoformat() if r.joined_at else ""})
    return out


@router.get("/team")
def get_team(user: m.User = Depends(_current), db: Session = Depends(get_db)):
    store, role, _row = store_and_role(db, user)
    if not store:
        raise HTTPException(409, "Create your store first")
    plan = _plan(store)
    return {"plan": plan, "role": role, "is_owner": role == "owner",
            "can_manage": role == "owner" and plan == "business",
            "people": _people(db, store, user.id),
            "caps": sorted(caps_for(role)), "caps_ar": CAP_AR}


@router.get("/team/whoami")
def whoami(user: m.User = Depends(_current), db: Session = Depends(get_db)):
    store, role, _row = store_and_role(db, user)
    if not store:
        raise HTTPException(409, "Create your store first")
    from commission import is_owner  # KENZ-COMMISSION: the platform page is for the owner's own accounts
    return {"plan": _plan(store), "role": role, "is_owner": role == "owner",
            "caps": sorted(caps_for(role)), "platform_owner": is_owner(user)}


def _send_invite(to: str, store_name: str, role_ar: str) -> bool:
    try:
        import otp as _otp
        if not _otp.smtp_ready():
            return False
        msg = EmailMessage()
        msg["Subject"] = f"دعوة للانضمام لمتجر {store_name} على Kenz"
        msg["From"] = os.environ["SMTP_USER"]
        msg["To"] = to
        msg.set_content(
            f"صاحب متجر {store_name} على Kenz ضافك معاه بدور: {role_ar}.\n\n"
            "ادخل على Kenz بنفس الإيميل ده، وهتلاقي المتجر بتاعه جاهز عندك.\n"
            f"الدعوة صالحة {INVITE_TTL_DAYS} أيام.\n\n"
            f"You were invited to the {store_name} store on Kenz as {role_ar}. "
            f"Sign in with this email address and the store opens for you. The invite is valid for {INVITE_TTL_DAYS} days."
        )
        with smtplib.SMTP_SSL("smtp.gmail.com", 465, context=ssl.create_default_context(), timeout=20) as s:
            s.login(os.environ["SMTP_USER"], os.environ["SMTP_PASS"].replace(" ", ""))
            s.send_message(msg)
        return True
    except Exception as x:  # no internet, wrong app password: the invite still works, only the email is missing
        print("Invite email failed:", type(x).__name__, x)
        return False


INVITE_TTL_DAYS = INVITE_DAYS


@router.post("/team/invite", status_code=201)
def invite(body: InviteIn, user: m.User = Depends(_current), db: Session = Depends(get_db)):
    store, role, _row = store_and_role(db, user)
    if not store:
        raise HTTPException(409, "Create your store first")
    if role != "owner":
        raise HTTPException(403, "الإضافة والتغيير لصاحب المتجر بس.")
    _need_business(store)
    email = body.email.lower()
    if email == (user.email or "").lower():
        raise HTTPException(422, "ده إيميلك أنت، أنت أصلاً صاحب المتجر.")
    if db.scalar(select(StoreMember).where(StoreMember.store_id == store.id, func.lower(StoreMember.email) == email)):
        raise HTTPException(409, "الإيميل ده معانا على المتجر بالفعل.")
    other = db.scalar(select(m.User).where(func.lower(m.User.email) == email))
    if other and db.scalar(select(m.Store).where(m.Store.owner_id == other.id)):
        raise HTTPException(409, "الإيميل ده عنده متجر لوحده، مش ينفع يبقى على متجر تاني.")
    row = StoreMember(store_id=store.id, email=email, role=body.role, invited_by=user.id,
                      expires_at=datetime.utcnow() + timedelta(days=INVITE_DAYS),
                      user_id=other.id if other else None, joined_at=datetime.utcnow() if other else None)
    db.add(row)
    if other and other.role != "seller":
        other.role = "seller"
    db.commit()
    emailed = _send_invite(email, store.name, "مدير" if body.role == "manager" else "طلبات بس")
    return {"ok": True, "emailed": emailed, "people": _people(db, store, user.id)}


@router.patch("/team/people/{mid}")
def set_role(mid: int, body: RoleIn, user: m.User = Depends(_current), db: Session = Depends(get_db)):
    store, role, _row = store_and_role(db, user)
    if not store:
        raise HTTPException(409, "Create your store first")
    if role != "owner":
        raise HTTPException(403, "تغيير الأدوار لصاحب المتجر بس.")
    _need_business(store)
    row = db.get(StoreMember, mid)
    if not row or row.store_id != store.id:
        raise HTTPException(404, "الشخص ده مش على المتجر.")
    row.role = body.role
    db.commit()
    return {"ok": True, "people": _people(db, store, user.id)}


@router.delete("/team/people/{mid}")
def remove_person(mid: int, user: m.User = Depends(_current), db: Session = Depends(get_db)):
    store, role, _row = store_and_role(db, user)
    if not store:
        raise HTTPException(409, "Create your store first")
    if role != "owner":
        raise HTTPException(403, "الشيل لصاحب المتجر بس.")
    _need_business(store)
    row = db.get(StoreMember, mid)
    if not row or row.store_id != store.id:
        raise HTTPException(404, "الشخص ده مش على المتجر.")
    db.delete(row)
    if row.user_id:
        u = db.get(m.User, row.user_id)
        owns = db.scalar(select(m.Store).where(m.Store.owner_id == row.user_id))
        if u and not owns:
            u.role = "buyer"  # back to the market, the store is gone from under them
    db.commit()
    return {"ok": True, "people": _people(db, store, user.id)}


@router.post("/team/leave")
def leave(user: m.User = Depends(_current), db: Session = Depends(get_db)):
    store, role, row = store_and_role(db, user)
    if not store or not row:
        raise HTTPException(404, "أنت مش على متجر.")
    db.delete(row)
    if not db.scalar(select(m.Store).where(m.Store.owner_id == user.id)):
        user.role = "buyer"
    db.commit()
    return {"ok": True}


# ---------- the subscription: which plan the store is on, and what she paid ----------
@router.get("/plans")
def plan_catalog():
    """The price list. No store needed: the sign-up screen asks for it before a store exists."""
    return {"plans": PLAN_CATALOG, "currency": "ج", "period": "شهر"}


@router.get("/plan")
def get_plan(user: m.User = Depends(_current), db: Session = Depends(get_db)):
    store, role, _row = store_and_role(db, user)
    if not store:
        raise HTTPException(409, "Create your store first")
    last = db.scalar(select(PlanPayment).where(PlanPayment.store_id == store.id).order_by(PlanPayment.id.desc()))
    return {"plan": _plan(store), "is_owner": role == "owner", "prices": PLAN_PRICES,
            "methods": list(PAY_METHODS),
            "last_payment": None if not last else {"plan": last.plan, "method": last.method,
                                                    "amount": last.amount, "at": last.created_at.isoformat()}}


# KENZ-PLAN-PAID: a paid plan is never set by the upgrade call itself. The payment step opens a
# pending record, completing that record is what marks it paid, and only a completed record for this
# store and this plan can move the store. A direct POST /plan for a paid plan is refused.
@router.post("/plan/pay")
def start_plan_payment(body: PlanChooseIn, user: m.User = Depends(_current), db: Session = Depends(get_db)):
    store, role, _row = store_and_role(db, user)
    if not store:
        raise HTTPException(409, "Create your store first")
    if role != "owner":
        raise HTTPException(403, "الباقة دي حاجة صاحب المتجر.")
    if body.plan not in PLAN_PRICES or body.plan == "free":
        raise HTTPException(422, "الباقة دي مش مدفوعة.")
    if not body.method:
        raise HTTPException(422, "اختر طريقة الدفع الأول.")
    row = PlanPayment(store_id=store.id, plan=body.plan, method=body.method,
                      amount=PLAN_PRICES.get(body.plan, 0), status="pending", paid_by=user.id)
    db.add(row); db.commit(); db.refresh(row)
    return {"payment_id": row.id, "plan": row.plan, "amount": row.amount, "status": row.status}


@router.post("/plan/pay/{pid}/complete")
def complete_plan_payment(pid: int, user: m.User = Depends(_current), db: Session = Depends(get_db)):
    store, role, _row = store_and_role(db, user)
    if not store:
        raise HTTPException(409, "Create your store first")
    if role != "owner":
        raise HTTPException(403, "الباقة دي حاجة صاحب المتجر.")
    row = db.get(PlanPayment, pid)
    if not row or row.store_id != store.id:
        raise HTTPException(404, "الدفعة مش موجودة.")
    if row.status != "paid":
        row.status = "paid"
        store.plan = row.plan
        db.commit()
    return {"ok": True, "plan": store.plan, "amount": row.amount, "payment_id": row.id}


@router.post("/plan")
def choose_plan(body: PlanChooseIn, user: m.User = Depends(_current), db: Session = Depends(get_db)):
    store, role, _row = store_and_role(db, user)
    if not store:
        raise HTTPException(409, "Create your store first")
    if role != "owner":
        raise HTTPException(403, "الباقة دي حاجة صاحب المتجر.")
    if body.plan == "free":
        store.plan = "free"
        db.commit()
        return {"ok": True, "plan": "free", "amount": 0}
    paid = db.scalar(select(PlanPayment).where(PlanPayment.store_id == store.id, PlanPayment.plan == body.plan,
                                               PlanPayment.status == "paid").order_by(PlanPayment.id.desc()))
    if not paid:
        raise HTTPException(409, "الباقة المدفوعة بتتفتح بعد ما الدفع يتم. ابدأ الدفع الأول.")
    store.plan = body.plan
    db.commit()
    return {"ok": True, "plan": body.plan, "amount": paid.amount}
