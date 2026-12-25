"""KENZ-SETTLEMENT: the commission is collected at three settlement points a month, not every day.

Her shape, 2026-12-25: the 5% keeps being recorded on every order the moment that order's money is
confirmed. The merchant pays it three times a month. At each settlement point the payable total is
everything owed since their last settlement, so a point that was not paid rolls into the next one and
is collected together with the days after it.

Unpaid at a settlement point: the store stops accepting new orders until the money is confirmed, and
the amount stays owed. It is not a suspension - no data is touched, nothing is deleted, the shop is
back the moment the payment is confirmed.

The days are a setting, not code, because she has not picked them yet:
  settlement.mode = "global"      one set of days for every merchant (the default)
  settlement.mode = "per_store"   each merchant's own days
  settlement.days                 "10,20,last"  (last = the last day of the month)
  settlement.days.store.<id>      one merchant's days, when the mode is per_store
No days set means no settlement points at all: nothing is due, nothing is stopped, and the merchant
page says the days are not decided yet.
"""
import calendar
import os
from datetime import date, datetime, time, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

import models as m
from ownerpanel import get_setting, put_setting

CAIRO_OFFSET_HOURS = 2  # Africa/Cairo, no daylight saving since 2023
MODE_KEY = "settlement.mode"
DAYS_KEY = "settlement.days"
# KENZ-SETTLEMENT-DAYS: each merchant picks their own three days. Until they change them, the sensible
# default is the 10th, the 20th and the last day of the month.
DEFAULT_DAYS = [10, 20, 0]
UNPAID = ("due", "claimed")


# ---------- settings ----------
def mode(db: Session) -> str:
    """Each merchant's own days is the shape she chose; «global» is still there as a switch in the
    owner panel, for the day she wants one set of days for everybody."""
    return "global" if get_setting(db, MODE_KEY, "per_store") == "global" else "per_store"


def set_mode(db: Session, value: str) -> str:
    put_setting(db, MODE_KEY, "per_store" if value == "per_store" else "global")
    return mode(db)


def parse_days(text: str) -> list[int]:
    """'10,20,last' -> [10, 20, 0]. 0 means the last day of the month. Anything else is dropped."""
    out: list[int] = []
    for piece in (text or "").replace(";", ",").replace(" ", ",").split(","):
        p = piece.strip().lower()
        if not p:
            continue
        if p in ("last", "end", "اخر", "آخر"):
            out.append(0)
            continue
        if p.isdigit() and 1 <= int(p) <= 31:
            out.append(int(p))
    return sorted(set(out))


def days_text(days: list[int]) -> str:
    return ",".join("last" if d == 0 else str(d) for d in days)


def days_for(db: Session, store_id: int) -> list[int]:
    if mode(db) == "per_store":
        return parse_days(get_setting(db, f"{DAYS_KEY}.store.{store_id}")) or list(DEFAULT_DAYS)
    return parse_days(get_setting(db, DAYS_KEY)) or list(DEFAULT_DAYS)


def is_demo(store: m.Store) -> bool:
    """The demo shops are the owner's showcase, not merchants. They are never settled and never stopped,
    so a demo market always takes orders."""
    return (store.slug or "").startswith("kenz-demo-")


def set_days(db: Session, text: str, store_id: int | None = None) -> list[int]:
    key = f"{DAYS_KEY}.store.{store_id}" if store_id is not None else DAYS_KEY
    put_setting(db, key, days_text(parse_days(text)))
    return parse_days(text)


# ---------- the calendar ----------
def cairo_today() -> date:
    return (datetime.utcnow() + timedelta(hours=CAIRO_OFFSET_HOURS)).date()


def cairo_now() -> datetime:
    return datetime.utcnow() + timedelta(hours=CAIRO_OFFSET_HOURS)


def month_points(year: int, month: int, days: list[int]) -> list[date]:
    last = calendar.monthrange(year, month)[1]
    return sorted({date(year, month, last if d == 0 else min(d, last)) for d in days})


def points_between(days: list[int], start: date, end: date) -> list[date]:
    """Every settlement day after `start` and up to and including `end`."""
    if not days or end < start:
        return []
    out: list[date] = []
    y, mo = start.year, start.month
    while (y, mo) <= (end.year, end.month):
        out += [d for d in month_points(y, mo, days) if start < d <= end]
        mo += 1
        if mo > 12:
            y, mo = y + 1, 1
    return out


def next_point(db: Session, store_id: int) -> date | None:
    """The next settlement day, or None while the days are not set."""
    days = days_for(db, store_id)
    if not days:
        return None
    today = cairo_today()
    for d in points_between(days, today, today + timedelta(days=70)):
        return d
    return None


def _utc_bounds(d1: date, d2: date) -> tuple[datetime, datetime]:
    """[d1 00:00 Cairo, d2 00:00 Cairo) as the naive UTC the orders are stored in."""
    return (datetime.combine(d1, time.min) - timedelta(hours=CAIRO_OFFSET_HOURS),
            datetime.combine(d2, time.min) - timedelta(hours=CAIRO_OFFSET_HOURS))


def period_amount(db: Session, store_id: int, d1: date, d2: date) -> tuple[float, int]:
    """What the orders that became owed inside (d1, d2] add up to."""
    lo, hi = _utc_bounds(d1, d2)
    rows = db.scalars(select(m.Order).where(
        m.Order.store_id == store_id, m.Order.commission_at.isnot(None),
        m.Order.commission_at >= lo, m.Order.commission_at < hi,
        m.Order.status != "canceled")).all()
    return round(sum(float(o.commission_amount or 0) for o in rows), 2), len(rows)


# ---------- the settlement points themselves ----------
def sync_store(db: Session, store: m.Store) -> list[m.Settlement]:
    """Make the settlement points that have arrived since the last one. Nothing is ever rewritten: a
    point is priced once, from the orders inside its own days."""
    if is_demo(store):
        return []
    days = days_for(db, store.id)
    if not days:
        return []
    today = cairo_today()
    last = db.scalar(select(m.Settlement).where(m.Settlement.store_id == store.id)
                     .order_by(m.Settlement.period_end.desc()).limit(1))
    if last:
        cursor = last.period_end + timedelta(hours=CAIRO_OFFSET_HOURS)
        cursor = cursor.date()
    else:
        first = db.scalar(select(func.min(m.Order.commission_at)).where(
            m.Order.store_id == store.id, m.Order.commission_at.isnot(None), m.Order.status != "canceled"))
        if not first:
            return []          # nothing was ever owed, so there is nothing to settle
        cursor = (first + timedelta(hours=CAIRO_OFFSET_HOURS)).date() - timedelta(days=1)
    made: list[m.Settlement] = []
    for d in points_between(days, cursor, today):
        amount, count = period_amount(db, store.id, cursor, d)
        lo, hi = _utc_bounds(cursor, d)
        s = m.Settlement(store_id=store.id, period_start=lo, period_end=hi, due_at=d,
                         amount=amount, orders_count=count, status="due")
        db.add(s)
        made.append(s)
        cursor = d
    if made:
        db.commit()
    return made


def sync_all(db: Session) -> int:
    n = 0
    for store in db.scalars(select(m.Store)).all():
        n += len(sync_store(db, store))
    return n


def unpaid(db: Session, store_id: int) -> list[m.Settlement]:
    return db.scalars(select(m.Settlement).where(m.Settlement.store_id == store_id,
                                                 m.Settlement.status.in_(UNPAID))
                      .order_by(m.Settlement.due_at)).all()


def owed_total(db: Session, store_id: int) -> float:
    return round(sum(float(s.amount or 0) for s in unpaid(db, store_id)), 2)


def paid_total(db: Session, store_id: int) -> float:
    rows = db.scalars(select(m.Settlement).where(m.Settlement.store_id == store_id,
                                                 m.Settlement.status == "paid")).all()
    return round(sum(float(s.amount or 0) for s in rows), 2)


def blocked(db: Session, store_id: int) -> bool:
    """True when a settlement point has passed and its money is not confirmed yet. That is what stops
    a store taking new orders - nothing else does."""
    store = db.get(m.Store, store_id)
    if store and is_demo(store):
        return False
    # a point that came to nothing (no orders in its days) is not a reason to stop a shop
    return round(sum(float(s.amount or 0) for s in unpaid(db, store_id)), 2) > 0


def carried(db: Session, s: m.Settlement) -> float:
    """What was still owed from the points before this one, so the merchant sees one number to pay."""
    rows = db.scalars(select(m.Settlement).where(
        m.Settlement.store_id == s.store_id, m.Settlement.status.in_(UNPAID),
        m.Settlement.due_at < s.due_at)).all()
    return round(sum(float(x.amount or 0) for x in rows), 2)


def as_dict(db: Session, s: m.Settlement) -> dict:
    store = db.get(m.Store, s.store_id)
    return {"id": s.id, "store_id": s.store_id, "store_name": store.name if store else "",
            "due_at": s.due_at.isoformat(), "amount": round(float(s.amount or 0), 2),
            "carried": carried(db, s) if s.status in UNPAID else 0.0,
            "total": round(float(s.amount or 0) + (carried(db, s) if s.status in UNPAID else 0.0), 2),
            "orders_count": s.orders_count or 0, "status": s.status,
            "claimed_at": s.claimed_at.isoformat() if s.claimed_at else "",
            "paid_at": s.paid_at.isoformat() if s.paid_at else ""}


# ---------- where the merchant sends the money ----------
# KENZ-SETTLE-ACCOUNT: the Vodafone Cash / InstaPay number the commission goes to is a setting the owner
# enters in her own panel and saves on the server. It is never written in the code, and it is shown in
# one place only: the merchant's settlement screen, where they need it to pay. Empty means the merchant
# is told it has not been set yet, not shown a blank or a number that belongs to nobody.
PAY_INSTAPAY = "settle.instapay"
PAY_VODAFONE = "settle.vodafone"
PAY_WHATSAPP = "settle.whatsapp"   # the number the plan box opens WhatsApp to


def pay_accounts(db: Session) -> dict:
    """Nothing here is in the code: every number comes from the owner panel (or the host's environment
    if she set one there). Empty means empty, and the screen says it is not set yet."""
    insta = (get_setting(db, PAY_INSTAPAY) or os.getenv("PLATFORM_INSTAPAY") or "").strip()
    voda = (get_setting(db, PAY_VODAFONE) or os.getenv("PLATFORM_VODAFONE") or "").strip()
    wa = (get_setting(db, PAY_WHATSAPP) or os.getenv("PLATFORM_WHATSAPP") or "").strip()
    return {"instapay": insta, "vodafone": voda, "whatsapp": wa, "set": bool(insta or voda)}


def set_pay_accounts(db: Session, instapay: str, vodafone: str, whatsapp: str = "") -> dict:
    put_setting(db, PAY_INSTAPAY, (instapay or "").strip()[:60])
    put_setting(db, PAY_VODAFONE, (vodafone or "").strip()[:60])
    put_setting(db, PAY_WHATSAPP, (whatsapp or "").strip()[:60])
    return pay_accounts(db)


# ---------- what the merchant's own screen shows ----------
def commission_between(db: Session, store_id: int, d1: date, d2: date) -> float:
    amount, _ = period_amount(db, store_id, d1, d2)
    return amount


def merchant_view(db: Session, store: m.Store) -> dict:
    """Today, this week, everything owed, and every settlement point with its own amount and state."""
    sync_store(db, store)
    today = cairo_today()
    week_start = today - timedelta(days=(today.weekday() - 5) % 7)   # the week starts on Saturday
    rows = db.scalars(select(m.Settlement).where(m.Settlement.store_id == store.id)
                      .order_by(m.Settlement.due_at.desc())).all()
    days = days_for(db, store.id)
    return {"mode": mode(db), "days": days_text(days), "days_set": bool(days),
            "today": commission_between(db, store.id, today, today + timedelta(days=1)),
            "week": commission_between(db, store.id, week_start, today + timedelta(days=1)),
            "owed": owed_total(db, store.id), "paid": paid_total(db, store.id),
            "blocked": blocked(db, store.id),
            "next_due_at": (next_point(db, store.id) or date.min).isoformat() if days else "",
            "pay": pay_accounts(db),
            "points": [as_dict(db, s) for s in rows]}
