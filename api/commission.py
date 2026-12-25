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
from datetime import date, datetime, timedelta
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

CAIRO_OFFSET_HOURS = 2  # Africa/Cairo, no daylight saving since 2023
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


# KENZ-OWNER-GATE: who the owner is, and the panel's password, live in ownerpanel.py. They are
# imported here so the rest of the code (and team.py) keeps asking the same two names.
from ownerpanel import is_owner, owner_emails, require_owner  # noqa: E402
import settlement as settle  # noqa: E402  KENZ-SETTLEMENT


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
                                                m.Order.commission_percent == 0,
                                                m.Order.payment_status == "paid")).all()
        if not rows:
            return
        pct = commission_percent()
        for o in rows:
            total = sum(float(i.unit_price) * i.quantity
                        for i in db.scalars(select(m.OrderItem).where(m.OrderItem.order_id == o.id)).all())
            o.commission_percent = pct
            o.commission_amount = commission_for(total, pct)
            # KENZ-SETTLEMENT: money already confirmed is owed from that moment, so the settlement has
            # a date to count it from instead of leaving it out of every period.
            if (o.payment_status or "") == "paid":
                o.commission_at = o.status_updated_at or o.created_at
        db.commit()
    finally:
        db.close()


_migrate()


# ---------- the page's API ----------


@router.get("/platform/rate")
def public_rate():
    """The rate itself, public: the landing page and the plans show it, so the one number the site
    talks about is the one the orders are priced at. Nothing else about the platform is here."""
    return {"percent": commission_percent(), "currency": "EGP"}


# KENZ-SUBSCRIBE: the accounts a merchant transfers a plan price to, and the WhatsApp number the message
# goes to. They are the platform's own numbers and they are NOT in this file: they are the same settings
# the owner enters in her panel (settlement.pay_accounts). Empty means the page says the account is not
# set yet instead of showing a number that belongs to nobody.
PLAN_PRICES = {"pro": 199, "business": 399}


@router.get("/platform/subscribe")
def subscribe_info(db: Session = Depends(get_db)):
    """Public: what a merchant needs to pay for a plan. No email, no name, nothing about anyone."""
    acc = settle.pay_accounts(db)
    return {"currency": "ج", "prices": PLAN_PRICES,
            "whatsapp": acc["whatsapp"], "instapay": acc["instapay"], "vodafone": acc["vodafone"]}


@router.get("/platform/stores")
def stores(user: m.User = Depends(require_owner), db: Session = Depends(get_db)):
    """KENZ-OWNER-PANEL: every store on Kenz, with what it sold and what it owes. The owner's page only:
    the same answer to anyone else is "not found"."""
    settle.sync_all(db)
    out = []
    for s in db.scalars(select(m.Store).order_by(m.Store.id)).all():
        owner = db.get(m.User, s.owner_id)
        orders = db.scalars(select(m.Order).where(m.Order.store_id == s.id)).all()
        sales = 0.0
        commission = 0.0
        due = 0.0
        counted = 0
        last = None
        for o in orders:
            items = db.scalars(select(m.OrderItem).where(m.OrderItem.order_id == o.id)).all()
            goods = sum(float(i.unit_price) * i.quantity for i in items)
            if o.status != "canceled":
                sales += goods
                if o.commission_at:                       # owed the moment its money was confirmed
                    commission += float(o.commission_amount or 0)
                    due += float(o.commission_amount or 0)
                counted += 1
            if last is None or o.created_at > last:
                last = o.created_at
        out.append({"id": s.id, "name": s.name, "slug": s.slug, "plan": s.plan or "free",
                    "owner_email": (owner.email if owner else ""), "demo": s.slug.startswith("kenz-demo-"),
                    "orders": len(orders), "orders_counted": counted, "sales": round(sales, 2),
                    "commission": round(commission, 2), "due": round(due, 2),
                    # KENZ-SETTLEMENT: what this merchant still owes, what they have paid, and whether
                    # their shop is stopped right now because a settlement point went unpaid
                    "owed": settle.owed_total(db, s.id), "paid": settle.paid_total(db, s.id),
                    "blocked": settle.blocked(db, s.id),
                    "days": settle.days_text(settle.days_for(db, s.id)),
                    "next_due_at": (settle.next_point(db, s.id) or date.min).isoformat() if settle.days_for(db, s.id) else "",
                    "last_order_at": last.isoformat() if last else ""})
    return {"count": len(out), "stores": out}


@router.get("/platform/summary")
def summary(user: m.User = Depends(require_owner), db: Session = Depends(get_db)):
    """What the platform earned. Every order carries its own commission, stored when it was placed, so
    the numbers here are a sum of what was recorded and never a recalculation at today's rate. «today»
    is today in Cairo, the day the owner is living in, not the server's UTC day."""
    now_local = datetime.utcnow() + timedelta(hours=CAIRO_OFFSET_HOURS)
    today = now_local.date()
    rows = db.scalars(select(m.Order).order_by(m.Order.id.desc())).all()
    out = []
    total = 0.0
    month = 0.0
    today_total = 0.0
    stores = set()
    for o in rows:
        items = db.scalars(select(m.OrderItem).where(m.OrderItem.order_id == o.id)).all()
        order_total = sum(float(i.unit_price) * i.quantity for i in items)
        store = db.get(m.Store, o.store_id)
        market = (o.source or "") in MARKET_SOURCES
        amount = float(o.commission_amount or 0)
        counted = o.status != "canceled"
        made = o.created_at + timedelta(hours=CAIRO_OFFSET_HOURS)
        if counted and o.commission_at:
            total += amount
            stores.add(o.store_id)
            if made.year == now_local.year and made.month == now_local.month:
                month += amount
            if made.date() == today:
                today_total += amount
        out.append({"id": o.id, "store_id": o.store_id, "store_name": store.name if store else "", "customer_name": o.customer_name,
                    "created_at": o.created_at.isoformat(), "status": o.status, "source": o.source,
                    "goods": round(order_total, 2), "shipping": round(float(o.shipping_fee or 0), 2),
                    "total": round(order_total + float(o.shipping_fee or 0), 2), "percent": float(o.commission_percent or 0),
                    "commission": round(amount, 2), "market": market, "counted": counted,
                    "confirmed": bool(o.commission_at),
                    "has_proof": bool(o.payment_proof), "payment_method": o.payment_method or "cod"})
    return {"percent": commission_percent(), "currency": "ج", "total": round(total, 2),
            "today": round(today_total, 2), "this_month": round(month, 2),
            "orders_count": sum(1 for r in out if r["counted"]),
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
def make_demo_market(user: m.User = Depends(require_owner), db: Session = Depends(get_db)):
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
def drop_demo_market(user: m.User = Depends(require_owner), db: Session = Depends(get_db)):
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

# ---------- KENZ-SETTLEMENT: the money record, per merchant ----------
# The merchant pays the 5% outside the site, to the owner's Vodafone Cash or InstaPay number. Money
# never moves through Kenz: this panel is the record of who owes what, who has paid, and what is still
# outstanding, so every pound can be traced to a merchant and a date.
from pydantic import BaseModel  # noqa: E402


class DaysIn(BaseModel):
    days: str = ""
    mode: str = ""
    store_id: int | None = None


@router.get("/platform/settlement-settings")
def settlement_settings(user: m.User = Depends(require_owner), db: Session = Depends(get_db)):
    """The three days, and whether they are the same for everyone or each merchant's own."""
    from ownerpanel import get_setting
    return {"mode": settle.mode(db), "days": settle.days_text(settle.parse_days(get_setting(db, settle.DAYS_KEY))),
            "per_store": {str(s.id): settle.days_text(settle.days_for(db, s.id))
                          for s in db.scalars(select(m.Store)).all()}}


@router.post("/platform/settlement-settings")
def save_settlement_settings(body: DaysIn, user: m.User = Depends(require_owner), db: Session = Depends(get_db)):
    """One place to set the days. «10,20,last» is the shape; an empty box means no settlement points
    at all, which is where this starts until the days are chosen."""
    if body.mode:
        settle.set_mode(db, body.mode)
    if body.store_id is not None:
        settle.set_days(db, body.days, body.store_id)
    elif body.days is not None:
        settle.set_days(db, body.days)
    settle.sync_all(db)
    return settlement_settings(user, db)


@router.get("/platform/settlements")
def settlements(user: m.User = Depends(require_owner), db: Session = Depends(get_db)):
    """Every settlement point of every merchant: what it covered, what it came to, what was carried
    into it, and whether the money has been confirmed."""
    settle.sync_all(db)
    rows = db.scalars(select(m.Settlement).order_by(m.Settlement.due_at.desc(), m.Settlement.store_id)).all()
    out = [settle.as_dict(db, s) for s in rows]
    return {"count": len(out), "owed": round(sum(r["total"] for r in out if r["status"] in ("due", "claimed")), 2),
            "paid": round(sum(r["amount"] for r in out if r["status"] == "paid"), 2), "rows": out}


class PayIn(BaseModel):
    note: str = ""


@router.post("/platform/settlements/{sid}/paid")
def settle_paid(sid: int, body: PayIn | None = None, user: m.User = Depends(require_owner),
                db: Session = Depends(get_db)):
    """She has seen the money arrive. The point is logged as paid against that merchant, and if nothing
    else is owed their shop takes orders again straight away."""
    s = db.get(m.Settlement, sid)
    if not s:
        raise HTTPException(404, "Not found")
    s.status = "paid"
    s.paid_at = datetime.utcnow()
    db.commit()
    store = db.get(m.Store, s.store_id)
    return {"ok": True, "settlement": settle.as_dict(db, s),
            "store": {"id": s.store_id, "name": store.name if store else "",
                      "owed": settle.owed_total(db, s.store_id), "blocked": settle.blocked(db, s.store_id)}}


@router.post("/platform/settlements/{sid}/undo")
def settle_undo(sid: int, user: m.User = Depends(require_owner), db: Session = Depends(get_db)):
    """A press made by mistake: the point goes back to due, and the shop stops again until it is paid."""
    s = db.get(m.Settlement, sid)
    if not s:
        raise HTTPException(404, "Not found")
    s.status = "due"
    s.paid_at = None
    db.commit()
    return {"ok": True, "settlement": settle.as_dict(db, s)}


@router.get("/platform/orders/{oid}/proof")
def order_proof(oid: int, user: m.User = Depends(require_owner), db: Session = Depends(get_db)):
    """The transfer receipt the buyer attached, for the owner's own eyes. One order at a time, so a
    list of orders stays small and no picture is loaded until it is asked for."""
    o = db.get(m.Order, oid)
    if not o:
        raise HTTPException(404, "Not found")
    return {"id": o.id, "store_id": o.store_id, "image": o.payment_proof or ""}

class PayAccountsIn(BaseModel):
    instapay: str = ""
    vodafone: str = ""
    whatsapp: str = ""


@router.get("/platform/pay-accounts")
def pay_accounts(user: m.User = Depends(require_owner), db: Session = Depends(get_db)):
    """KENZ-SETTLE-ACCOUNT: where the merchants send the commission - the owner's own number, set here
    and nowhere else. It is never in the code, and it is only ever shown on the merchant's payment."""
    return settle.pay_accounts(db)


@router.post("/platform/pay-accounts")
def save_pay_accounts(body: PayAccountsIn, user: m.User = Depends(require_owner), db: Session = Depends(get_db)):
    """Change it whenever she likes: the merchant's screen reads this on every visit, so it always shows
    the number that is saved now."""
    return settle.set_pay_accounts(db, body.instapay, body.vodafone, body.whatsapp)
