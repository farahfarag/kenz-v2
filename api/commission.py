"""Kenz platform commission: the platform's share of every sale that comes through the market.

The rule: an order the buyer places in the market (source "website") carries a commission at the
rate in force the moment it is created. The rate is copied onto the order with the amount, so
changing the rate later never rewrites an order that already exists. An order the seller records
themselves from Instagram or WhatsApp is not a marketplace sale and carries no commission.

Two settings, both in api/.env (never in this file):
  PLATFORM_COMMISSION_PERCENT=5
  PLATFORM_OWNER_EMAILS=first@example.com,second@example.com

The page and its API answer only to those addresses. Everyone else gets "not found", so a seller
cannot reach it by guessing the address, and the commission is never sent to a seller's screen.
"""
import os
from datetime import datetime
from typing import Optional

import jwt
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import inspect, select, text
from sqlalchemy.orm import Session

from db import engine, get_db
import models as m

router = APIRouter()
_bearer = HTTPBearer(auto_error=False)

DEFAULT_PERCENT = 5.0
# a sale that came through the market; a seller's own entry (instagram/whatsapp/other) is not one
MARKET_SOURCES = ("website",)


# ---------- the two settings ----------
def commission_percent() -> float:
    """The rate in force now. One place: PLATFORM_COMMISSION_PERCENT in api/.env."""
    raw = (os.getenv("PLATFORM_COMMISSION_PERCENT") or "").strip()
    try:
        value = float(raw) if raw else DEFAULT_PERCENT
    except ValueError:
        value = DEFAULT_PERCENT
    return max(0.0, min(100.0, value))


def owner_emails() -> set:
    """Who may see the platform's own page: PLATFORM_OWNER_EMAILS in api/.env, comma separated."""
    raw = os.getenv("PLATFORM_OWNER_EMAILS") or ""
    return {e.strip().lower() for e in raw.replace(";", ",").split(",") if e.strip()}


def is_owner(user: Optional[m.User]) -> bool:
    if not user:
        return False
    return (user.email or "").strip().lower() in owner_emails()


def commission_for(total: float, percent: Optional[float] = None) -> float:
    """The commission on one order, to the piastre."""
    p = commission_percent() if percent is None else float(percent)
    return round(float(total) * p / 100.0, 2)


# ---------- storage ----------
def _migrate() -> None:
    """Add the two columns to databases made before this feature, then price the old market orders
    once, at the rate in force now. Nothing is rewritten after that."""
    insp = inspect(engine)
    if "orders" not in insp.get_table_names():
        return
    cols = [c["name"] for c in insp.get_columns("orders")]
    with engine.begin() as con:
        if "commission_percent" not in cols:
            con.execute(text("ALTER TABLE orders ADD COLUMN commission_percent NUMERIC(5,2) DEFAULT 0"))
        if "commission_amount" not in cols:
            con.execute(text("ALTER TABLE orders ADD COLUMN commission_amount NUMERIC(10,2) DEFAULT 0"))
    _backfill()


def _backfill() -> None:
    """Orders placed before the commission existed get priced once. An order that already has a
    rate keeps it, so this does nothing on the second start."""
    from db import SessionLocal
    db = SessionLocal()
    try:
        rows = db.scalars(select(m.Order).where(m.Order.source.in_(MARKET_SOURCES),
                                                m.Order.commission_percent == 0)).all()
        if not rows:
            return
        pct = commission_percent()
        for o in rows:
            total = sum(float(i.unit_price) * i.quantity
                        for i in db.scalars(select(m.OrderItem).where(m.OrderItem.order_id == o.id)).all())
            o.commission_percent = pct
            o.commission_amount = commission_for(total, pct)
        db.commit()
    finally:
        db.close()


_migrate()


# ---------- the page's API ----------
def _current(cred: HTTPAuthorizationCredentials = Depends(_bearer), db: Session = Depends(get_db)) -> m.User:
    """The signed-in user, and only if they are on the platform owner list. Everyone else gets the
    same "not found" a page that does not exist gets, so nothing about it leaks."""
    if not cred or not cred.credentials:
        raise HTTPException(404, "Not found")
    try:
        from main import SECRET  # noqa: E402  (main is fully loaded by the time a request arrives)
        uid = int(jwt.decode(cred.credentials, SECRET, ["HS256"])["sub"])
    except Exception:
        raise HTTPException(404, "Not found")
    user = db.get(m.User, uid)
    if not is_owner(user):
        raise HTTPException(404, "Not found")
    return user


@router.get("/platform/rate")
def public_rate():
    """The rate itself, public: the landing page and the plans show it, so the one number the site
    talks about is the one the orders are priced at. Nothing else about the platform is here."""
    return {"percent": commission_percent(), "currency": "EGP"}


@router.get("/platform/summary")
def summary(user: m.User = Depends(_current), db: Session = Depends(get_db)):
    """What the platform earned: the total, this month, and every order with its own commission."""
    now = datetime.utcnow()
    rows = db.scalars(select(m.Order).order_by(m.Order.id.desc())).all()
    out = []
    total = 0.0
    month = 0.0
    stores = set()
    for o in rows:
        items = db.scalars(select(m.OrderItem).where(m.OrderItem.order_id == o.id)).all()
        order_total = sum(float(i.unit_price) * i.quantity for i in items)
        store = db.get(m.Store, o.store_id)
        market = (o.source or "") in MARKET_SOURCES
        amount = float(o.commission_amount or 0)
        counted = market and o.status != "canceled"
        if counted:
            total += amount
            stores.add(o.store_id)
            if o.created_at.year == now.year and o.created_at.month == now.month:
                month += amount
        out.append({"id": o.id, "store_name": store.name if store else "", "customer_name": o.customer_name,
                    "created_at": o.created_at.isoformat(), "status": o.status, "source": o.source,
                    "total": round(order_total, 2), "percent": float(o.commission_percent or 0),
                    "commission": round(amount, 2), "market": market, "counted": counted})
    return {"percent": commission_percent(), "currency": "ج", "total": round(total, 2),
            "this_month": round(month, 2), "orders_count": sum(1 for r in out if r["counted"]),
            "stores_count": len(stores), "rows": out}


# ---------- KENZ-DEMO-MARKET: a market that is not empty on day one ----------
# Four Damietta shops with real-looking products, made by the owner from her own page. Every shop's
# slug starts with kenz-demo- and its description says it is a demo, so they are easy to spot and one
# call takes them all away again. Nothing here touches a real shop or a real order.
DEMO_SHOPS = [
    {"slug": "kenz-demo-wood", "name": "ورشة النجار", "desc": "أثاث خشب زان من ورشة في دمياط. (متجر تجريبي)",
     "products": [("طاولة سفرة خشب زان", 4500, 2200, 4, "rug8", "عام"), ("كرسي قش مصري", 850, 380, 12, "rug8", "عام"),
                  ("رف حائط خشب", 1200, 500, 6, "rug8", "عام")]},
    {"slug": "kenz-demo-linen", "name": "بيت الكتان", "desc": "مفروشات كتان وقطن مصري. (متجر تجريبي)",
     "products": [("ملاية سرير قطن ١٦٠", 650, 280, 15, "dress0", "عام"), ("طقم فوط قطن", 480, 190, 20, "dress1", "عام"),
                  ("ستارة كتان طبيعي", 900, 400, 8, "dress0", "عام")]},
    {"slug": "kenz-demo-fashion", "name": "أزياء دمياط", "desc": "هدوم وشنط بتتفصل بإيد. (متجر تجريبي)",
     "products": [("فستان كتان دمياطي", 850, 380, 10, "dress1", "ملابس"), ("شنطة كروشيه", 420, 160, 14, "bag2", "شنط"),
                  ("بلوزة مطرزة", 550, 220, 11, "dress0", "ملابس")]},
    {"slug": "kenz-demo-sweets", "name": "حلويات البحر", "desc": "حلويات شرقية طازة كل يوم. (متجر تجريبي)",
     "products": [("علبة بقلاوة كيلو", 320, 150, 25, "mug6", "عام"), ("حلاوة طحينية", 180, 80, 30, "mug7", "عام"),
                  ("بسكويت بالتمر", 240, 110, 18, "mug6", "عام")]},
]


def _demo_user(db: Session, slug: str) -> m.User:
    email = f"{slug}@kenz.demo"
    u = db.scalar(select(m.User).where(m.User.email == email))
    if u:
        return u
    import hashlib
    u = m.User(email=email, name="متجر تجريبي", role="seller", password_hash=hashlib.sha256(b"demo-shop").hexdigest())
    db.add(u); db.flush()
    return u


@router.post("/platform/demo-market")
def make_demo_market(user: m.User = Depends(_current), db: Session = Depends(get_db)):
    """Fill the market with the demo shops, once. Running it again only adds what is missing."""
    from demo_images import DEMO_IMAGES
    made = {"stores": 0, "products": 0}
    for shop in DEMO_SHOPS:
        s = db.scalar(select(m.Store).where(m.Store.slug == shop["slug"]))
        if not s:
            owner = _demo_user(db, shop["slug"])
            s = m.Store(owner_id=owner.id, name=shop["name"], slug=shop["slug"], description=shop["desc"],
                        payment_methods="cod", shipping_fee=45, free_shipping_over=2000, shipping_zones="")
            db.add(s); db.flush(); made["stores"] += 1
        for name, price, cost, qty, pic, cat in shop["products"]:
            if db.scalar(select(m.Product).where(m.Product.store_id == s.id, m.Product.name == name)):
                continue
            db.add(m.Product(store_id=s.id, name=name, category=cat, price=price, cost=cost, quantity=qty,
                             min_quantity=2, image_url=DEMO_IMAGES.get(pic, ""), colors="[]", active=1))
            made["products"] += 1
    db.commit()
    return {"ok": True, **made}


@router.delete("/platform/demo-market")
def drop_demo_market(user: m.User = Depends(_current), db: Session = Depends(get_db)):
    """Take the demo shops away again, children first, so nothing is left half deleted."""
    stores = db.scalars(select(m.Store).where(m.Store.slug.like("kenz-demo-%"))).all()
    for s in stores:
        for o in db.scalars(select(m.Order).where(m.Order.store_id == s.id)).all():
            for i in db.scalars(select(m.OrderItem).where(m.OrderItem.order_id == o.id)).all():
                db.delete(i)
            db.delete(o)
        db.flush()
        for p in db.scalars(select(m.Product).where(m.Product.store_id == s.id)).all():
            for mv in db.scalars(select(m.StockMovement).where(m.StockMovement.product_id == p.id)).all():
                db.delete(mv)
            db.delete(p)
        db.flush()
        for cp in db.scalars(select(m.Coupon).where(m.Coupon.store_id == s.id)).all():
            db.delete(cp)
        for e in db.scalars(select(m.Expense).where(m.Expense.store_id == s.id)).all():
            db.delete(e)
        db.flush()
        owner_id = s.owner_id
        db.delete(s); db.flush()
        u = db.get(m.User, owner_id)
        if u and (u.email or "").endswith("@kenz.demo"):
            db.delete(u)
    db.commit()
    return {"ok": True, "stores": len(stores)}
