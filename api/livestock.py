"""Live stock for the Kenz market.

The number on a card answers one question: how many can this shopper still add right now?
That is the quantity in the shop, minus the units sitting in other buyers' carts, minus the units
already in this buyer's own cart. So the last piece shows sold out the moment someone else takes
it, and the number also moves when the shopper adds or removes something herself.
The market UI asks /public/stock every few seconds and paints the answer on the cards.
"""
import os

import jwt
from fastapi import APIRouter, Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func, select
from sqlalchemy.orm import Session, defer

import models as m
from db import get_db

SECRET = os.getenv("SECRET_KEY") or "dev-secret-change-me"
bearer = HTTPBearer(auto_error=False)
router = APIRouter()


def _buyer_id(cred) -> int | None:
    """Who is asking, if they are signed in. Nobody's own cart blocks them."""
    if not cred:
        return None
    try:
        return int(jwt.decode(cred.credentials, SECRET, ["HS256"])["sub"])
    except Exception:
        return None


def held_by_others(db: Session, buyer_id: int | None = None) -> dict:
    """product id -> units sitting in carts other than this buyer's."""
    q = select(m.CartItem.product_id, func.sum(m.CartItem.quantity)).group_by(m.CartItem.product_id)
    if buyer_id:
        q = q.where(m.CartItem.buyer_id != buyer_id)
    return {pid: int(n or 0) for pid, n in db.execute(q).all()}


def own_holds(db: Session, buyer_id: int | None = None) -> dict:
    """product id -> units this buyer already has in her own cart."""
    if not buyer_id:
        return {}
    q = (select(m.CartItem.product_id, func.sum(m.CartItem.quantity))
         .where(m.CartItem.buyer_id == buyer_id).group_by(m.CartItem.product_id))
    return {pid: int(n or 0) for pid, n in db.execute(q).all()}


@router.get("/public/stock")
def public_stock(cred: HTTPAuthorizationCredentials = Depends(bearer), db: Session = Depends(get_db)):
    me = _buyer_id(cred)
    held = held_by_others(db, me)
    mine = own_holds(db, me)
    rows = db.scalars(select(m.Product).options(defer(m.Product.image_url)).where(m.Product.active == 1))
    return [{"id": p.id, "quantity": max(0, int(p.quantity) - held.get(p.id, 0) - mine.get(p.id, 0))} for p in rows]
