"""Kenz coupons: a discount code a store makes for itself.

Until now the cart had a code box and one demo code in the code itself, so a customer could find a
field that no seller could fill. This is the seller's side of it: a code, a percent, on or off.

Rules:
- The code is unique across Kenz, so a buyer typing it needs nothing else. It belongs to one store.
- The discount comes off that store's items only, never off another store in the same cart.
- It comes off the goods, not the delivery.
- The percent is read from the row at checkout, so changing a code changes future orders only.
"""
from datetime import datetime
from typing import Optional

import jwt
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from db import get_db
import models as m

router = APIRouter()
_bearer = HTTPBearer(auto_error=False)

CODE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_"


def clean_code(raw: str) -> str:
    """What the buyer and the seller both end up with: upper case, no spaces, letters and digits only."""
    code = "".join(ch for ch in (raw or "").upper().strip() if ch in CODE_CHARS)
    return code[:20]


def find(db: Session, code: str) -> Optional[m.Coupon]:
    code = clean_code(code)
    if not code:
        return None
    return db.scalar(select(m.Coupon).where(m.Coupon.code == code))


def usable(db: Session, code: str) -> Optional[m.Coupon]:
    """A code that is on and belongs to a store that still exists. Anything else is no code at all."""
    cp = find(db, code)
    if not cp or not cp.active:
        return None
    if not db.get(m.Store, cp.store_id):
        return None
    return cp


def _owner(cred: HTTPAuthorizationCredentials = Depends(_bearer), db: Session = Depends(get_db)) -> m.Store:
    """The store of the signed-in seller. Only the store's owner makes and changes codes."""
    if not cred or not cred.credentials:
        raise HTTPException(401, "Invalid token")
    try:
        from main import SECRET  # noqa: E402  (main is fully loaded by the time a request arrives)
        uid = int(jwt.decode(cred.credentials, SECRET, ["HS256"])["sub"])
    except Exception:
        raise HTTPException(401, "Invalid token")
    u = db.get(m.User, uid)
    if not u or u.role != "seller":
        raise HTTPException(403, "Sellers only")
    s = db.scalar(select(m.Store).where(m.Store.owner_id == u.id))
    if not s:
        raise HTTPException(404, "مفيش متجر على الحساب ده")
    return s


def out(cp: m.Coupon) -> dict:
    return {"id": cp.id, "code": cp.code, "percent": cp.percent, "active": bool(cp.active),
            "uses": cp.uses or 0, "created_at": (cp.created_at or datetime.utcnow()).isoformat()}


class CouponIn(BaseModel):
    code: str = Field(min_length=2, max_length=24)
    percent: int = Field(ge=1, le=90)


class CouponEdit(BaseModel):
    active: bool
    percent: Optional[int] = Field(default=None, ge=1, le=90)


# ---------- the seller's own codes ----------
@router.get("/coupons")
def list_coupons(s: m.Store = Depends(_owner), db: Session = Depends(get_db)):
    rows = db.scalars(select(m.Coupon).where(m.Coupon.store_id == s.id).order_by(m.Coupon.id.desc())).all()
    return [out(c) for c in rows]


@router.post("/coupons", status_code=201)
def make_coupon(body: CouponIn, s: m.Store = Depends(_owner), db: Session = Depends(get_db)):
    code = clean_code(body.code)
    if len(code) < 2:
        raise HTTPException(422, "اكتب كود بحروف أو أرقام، 2 حرف على الأقل")
    if find(db, code):
        raise HTTPException(409, "الكود ده مستعمل، جرّب كود تاني")
    cp = m.Coupon(store_id=s.id, code=code, percent=body.percent, active=1, uses=0)
    db.add(cp); db.commit(); db.refresh(cp)
    return out(cp)


@router.patch("/coupons/{cid}")
def edit_coupon(cid: int, body: CouponEdit, s: m.Store = Depends(_owner), db: Session = Depends(get_db)):
    cp = db.get(m.Coupon, cid)
    if not cp or cp.store_id != s.id:
        raise HTTPException(404, "الكوبون مش موجود")
    cp.active = 1 if body.active else 0
    if body.percent is not None:
        cp.percent = body.percent
    db.commit()
    return out(cp)


@router.delete("/coupons/{cid}")
def drop_coupon(cid: int, s: m.Store = Depends(_owner), db: Session = Depends(get_db)):
    cp = db.get(m.Coupon, cid)
    if not cp or cp.store_id != s.id:
        raise HTTPException(404, "الكوبون مش موجود")
    db.delete(cp); db.commit()
    return {"ok": True}


# ---------- what the cart asks ----------
@router.get("/coupon/{code}")
def check_coupon(code: str, db: Session = Depends(get_db)):
    """The buyer's side: does this code work, what is it worth, and which store is it for."""
    cp = usable(db, code)
    if not cp:
        raise HTTPException(404, "الكوبون ده مش شغال")
    st = db.get(m.Store, cp.store_id)
    return {"code": cp.code, "percent": cp.percent, "store_id": cp.store_id,
            "store_name": st.name if st else "", "store_slug": st.slug if st else ""}
