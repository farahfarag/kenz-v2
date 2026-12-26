"""KENZ-INTEL: the numbers turned into answers for the seller's Intelligence block.

One place computes it, so the dashboard block, the printable report and the cat all say the same thing.
Everything here comes from the store's own orders, items and expenses: nothing is invented.
"""
import calendar
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session, defer

import models as m


def local_now() -> datetime:
    """Egypt local time as a naive datetime (the database stores UTC)."""
    try:
        from zoneinfo import ZoneInfo
        return datetime.now(ZoneInfo("Africa/Cairo")).replace(tzinfo=None)
    except Exception:
        return datetime.utcnow() + timedelta(hours=2)


def _utc_offset() -> timedelta:
    off = local_now() - datetime.now(timezone.utc).replace(tzinfo=None)
    return timedelta(seconds=round(off.total_seconds() / 900) * 900)


def intelligence(db: Session, s: m.Store) -> dict:
    """This month against last month, the best and the worst product, and a simple forecast."""
    now_local = local_now()
    off = _utc_offset()
    month0 = date(now_local.year, now_local.month, 1)
    prev0 = date(month0.year - 1, 12, 1) if month0.month == 1 else date(month0.year, month0.month - 1, 1)
    days_in_month = calendar.monthrange(month0.year, month0.month)[1]

    rows = db.execute(select(m.OrderItem, m.Order).join(m.Order, m.Order.id == m.OrderItem.order_id).where(
        m.Order.store_id == s.id, m.Order.status != "canceled",
        m.Order.created_at >= datetime(prev0.year, prev0.month, 1) - off)).all()
    names = {p.id: p.name for p in db.scalars(select(m.Product).options(defer(m.Product.image_url)).where(m.Product.store_id == s.id)).all()}

    def this_month():
        start = datetime(month0.year, month0.month, 1) - off
        return [(i, o) for i, o in rows if o.created_at >= start]

    def last_month():
        a = datetime(prev0.year, prev0.month, 1) - off
        b = datetime(month0.year, month0.month, 1) - off
        return [(i, o) for i, o in rows if a <= o.created_at < b]

    def totals(r):
        sales = sum(float(i.unit_price) * i.quantity for i, _ in r)
        cost = sum(float(i.unit_cost) * i.quantity for i, _ in r)
        return round(sales, 2), round(cost, 2), len({o.id for _, o in r})

    cur = this_month()
    sales, cost, orders = totals(cur)
    exp_cur = float(db.scalar(select(func.coalesce(func.sum(m.Expense.amount), 0)).where(
        m.Expense.store_id == s.id, m.Expense.spent_at >= month0)))
    last_sales, _, last_orders = totals(last_month())
    exp_prev = float(db.scalar(select(func.coalesce(func.sum(m.Expense.amount), 0)).where(
        m.Expense.store_id == s.id, m.Expense.spent_at >= prev0, m.Expense.spent_at < month0)))

    # what each product really earns: price minus what it cost, times how many were sold
    per: dict = {}
    for i, _ in cur:
        a = per.setdefault(i.product_id, {"units": 0, "profit": 0.0, "sales": 0.0})
        a["units"] += i.quantity
        a["profit"] += (float(i.unit_price) - float(i.unit_cost)) * i.quantity
        a["sales"] += float(i.unit_price) * i.quantity
    products = [{"name": names.get(pid, "?"), "units": v["units"], "profit": round(v["profit"], 2),
                 "sales": round(v["sales"], 2)} for pid, v in per.items()]
    earner = max(products, key=lambda p: p["profit"]) if products else None
    loser = min(products, key=lambda p: p["profit"]) if products else None
    if loser and loser["profit"] >= 0:
        loser = None

    # a plain forecast: this month projected to its end, averaged with last month when there is one
    elapsed = max(1, now_local.day)
    projected = round(sales / elapsed * days_in_month)
    forecast = round((projected + last_sales) / 2) if last_sales else projected
    exp_change = round((exp_cur - exp_prev) / exp_prev * 100) if exp_prev else None

    return {"month": {"name": month0.isoformat()[:7], "sales": sales, "cost_of_goods": cost, "expenses": round(exp_cur, 2),
                      "net_profit": round(sales - cost - exp_cur, 2), "orders": orders},
            "last_month": {"name": prev0.isoformat()[:7], "sales": last_sales, "expenses": round(exp_prev, 2),
                           "orders": last_orders,
                           "net_profit": round(last_sales - (sum(float(i.unit_cost) * i.quantity for i, _ in last_month())) - exp_prev, 2)},
            "best_product": earner, "losing_product": loser,
            "expenses": {"this_month": round(exp_cur, 2), "last_month": round(exp_prev, 2), "change_percent": exp_change,
                         "went_up": None if exp_change is None else exp_change > 0},
            "forecast": {"next_month_sales": forecast, "this_month_projected": projected,
                         "basis": "this month projected to its end, averaged with last month" if last_sales
                                  else "this month projected to its end (no last month to compare)"},
            "days_elapsed": elapsed, "days_in_month": days_in_month,
            "note": "canceled orders are not counted"}
