"""KENZ-ADVISOR: where the money goes, and what a realistic trim would bring back.

One place computes the advice, so the «وفّر أكتر» card, the cat's answer in the chat and anything else
that asks say the same thing. Every number here is a real row from the store: sales and costs from the
order lines, spending from the expense book, stock from the products. Nothing is invented and nothing is
a promise - a finding says "this is where your money went, and this is what a 10% trim of it is worth",
never "you will save X".

Every sentence is written here in both languages, so the card and the cat say the same words in the
language of the screen or of the question.

The only inputs are the ones the app already has. The one number a seller types is the product cost, and
the cost of the last purchase of a product is the cost on the product today.
"""
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session, defer

import models as m

# the two lines the advice will not cross: a 20% target margin (below that a shop is working for free
# once delivery and returns are counted) and a 10% trim of the biggest expense (a cut you can really make)
TARGET_MARGIN = 0.20
TRIM = 0.10
DEAD_DAYS = 60


def _r(n) -> int:
    return int(round(float(n or 0)))


def _t(ar: str, en: str) -> dict:
    return {"ar": ar, "en": en}


def savings(db: Session, s: m.Store, days: int = 30) -> dict:
    days = max(7, min(365, int(days or 30)))
    since = datetime.utcnow() - timedelta(days=days)
    since_date = (datetime.utcnow() - timedelta(days=days)).date()

    rows = db.execute(select(m.OrderItem, m.Order).join(m.Order, m.Order.id == m.OrderItem.order_id).where(
        m.Order.store_id == s.id, m.Order.status != "canceled", m.Order.created_at >= since)).all()
    sales = sum(float(i.unit_price) * i.quantity for i, _ in rows)
    cogs = sum(float(i.unit_cost) * i.quantity for i, _ in rows)
    units: dict[int, int] = {}
    price: dict[int, float] = {}
    for i, _o in rows:
        units[i.product_id] = units.get(i.product_id, 0) + int(i.quantity)
        price[i.product_id] = float(i.unit_price)

    expenses = float(db.scalar(select(func.coalesce(func.sum(m.Expense.amount), 0)).where(
        m.Expense.store_id == s.id, m.Expense.spent_at >= since_date)) or 0)
    by_cat = [(c or "تانية", float(a or 0)) for c, a in db.execute(
        select(m.Expense.category, func.sum(m.Expense.amount)).where(
            m.Expense.store_id == s.id, m.Expense.spent_at >= since_date).group_by(m.Expense.category)).all()]

    prods = db.scalars(select(m.Product).options(defer(m.Product.image_url)).where(
        m.Product.store_id == s.id, m.Product.active == 1)).all()
    names = {p.id: p.name for p in prods}

    # the last time each product really sold, over the whole history, not only this window
    last_sale: dict[int, datetime] = {}
    for pid, when in db.execute(select(m.OrderItem.product_id, func.max(m.Order.created_at)).join(
            m.Order, m.Order.id == m.OrderItem.order_id).where(
            m.Order.store_id == s.id, m.Order.status != "canceled").group_by(m.OrderItem.product_id)).all():
        if when is not None:
            last_sale[pid] = when

    findings: list[dict] = []

    # 1. the biggest expense, and what a 10% trim of it is worth
    if by_cat:
        cat, amount = max(by_cat, key=lambda x: x[1])
        share = amount / sales if sales > 0 else 0
        trim = _r(amount * TRIM) if share >= 0.10 else 0
        findings.append({
            "kind": "expense",
            "title": _t(f"أكبر مصروف عندك: {cat}", f"Your biggest expense: {cat}"),
            "detail": _t(
                f"{_r(amount)} ج في آخر {days} يوم" + (f"، وده {_r(share * 100)}% من مبيعاتك." if sales > 0 else ".")
                + (f" لو نزّلته 10% بس، يفضل في جيبك {trim} ج في الشهر." if trim else ""),
                f"{_r(amount)} EGP in the last {days} days" + (f", which is {_r(share * 100)}% of your sales." if sales > 0 else ".")
                + (f" Trimming it by 10% keeps {trim} EGP a month with you." if trim else "")),
            "amount": _r(amount), "save_monthly": trim,
        })

    # 2. everything spent against everything sold
    if sales > 0 and expenses > 0:
        share = expenses / sales
        if share >= 0.25:
            findings.append({
                "kind": "expenses",
                "title": _t("المصاريف واخدة جزء كبير من المبيعات", "Spending is taking a big slice of sales"),
                "detail": _t(f"مصاريفك {_r(expenses)} ج من مبيعات {_r(sales)} ج، يعني {_r(share * 100)}% في آخر {days} يوم.",
                             f"You spent {_r(expenses)} EGP against {_r(sales)} EGP of sales, {_r(share * 100)}% in the last {days} days."),
                "amount": _r(expenses), "save_monthly": 0,
            })

    # 3. products selling under a 20% margin: what the same sales would earn at 20%
    thin = []
    for pid, n in units.items():
        p = next((x for x in prods if x.id == pid), None)
        if not p or float(p.cost or 0) <= 0 or n <= 0:
            continue
        cost = float(p.cost)
        sold_at = price.get(pid, float(p.price or 0))
        margin = (sold_at - cost) / sold_at if sold_at > 0 else 0
        if margin >= TARGET_MARGIN:
            continue
        target = cost / (1 - TARGET_MARGIN)
        gain = _r((target - sold_at) * n)
        if gain > 0:
            thin.append({"name": names.get(pid, ""), "gain": gain, "margin": _r(margin * 100),
                         "units": n, "price": _r(sold_at), "target": _r(target)})
    thin.sort(key=lambda x: -x["gain"])
    if thin:
        top = thin[:3]
        total_gain = _r(sum(x["gain"] for x in thin))
        findings.append({
            "kind": "margin",
            "title": _t("منتجات هامشها أقل من ٢٠٪", "Products selling under a 20% margin"),
            "detail": _t("، ".join(f"{x['name']} (هامش {x['margin']}%)" for x in top)
                         + f". لو وصلت هامشها ٢٠٪ على نفس المبيعات، يزيد دخلك {total_gain} ج في الشهر.",
                         ", ".join(f"{x['name']} ({x['margin']}% margin)" for x in top)
                         + f". At a 20% margin on the same sales, you keep {total_gain} EGP more a month."),
            "amount": total_gain, "save_monthly": total_gain,
            "products": [{"name": x["name"], "price": x["price"], "target": x["target"], "margin": x["margin"]} for x in top],
        })

    # 4. money standing still on a shelf: nothing sold in 60 days
    dead_cut = datetime.utcnow() - timedelta(days=DEAD_DAYS)
    dead = [p for p in prods if int(p.quantity or 0) > 0 and (p.id not in last_sale or last_sale[p.id] < dead_cut)]
    if dead:
        cash = _r(sum(float(p.cost or 0) * int(p.quantity or 0) for p in dead))
        findings.append({
            "kind": "dead",
            "title": _t("بضاعة واقفة على الرف", "Stock standing still"),
            "detail": _t(f"{len(dead)} {'منتج' if len(dead) == 1 else 'منتجات'} ماباعتش من {DEAD_DAYS} يوم، وفيهم {cash} ج مدفوعين في المخزون."
                         + (" لو صفّيتهم بخصم، الفلوس دي ترجع تشتغل." if cash else ""),
                         f"{len(dead)} {'product has' if len(dead) == 1 else 'products have'} not sold in {DEAD_DAYS} days, with {cash} EGP paid into stock."
                         + (" Clearing them at a discount puts that money back to work." if cash else "")),
            "amount": cash, "save_monthly": 0,
            "products": [{"name": p.name, "quantity": int(p.quantity),
                          "money": _r(float(p.cost or 0) * int(p.quantity))} for p in dead[:5]],
        })

    save_monthly = sum(f["save_monthly"] for f in findings)
    return {
        "days": days,
        "window": {"sales": _r(sales), "cost_of_goods": _r(cogs), "expenses": _r(expenses),
                   "net_profit": _r(sales - cogs - expenses), "orders": len({o.id for _, o in rows})},
        "findings": findings,
        "save_monthly": save_monthly,
        "dead_money": next((f["amount"] for f in findings if f["kind"] == "dead"), 0),
        "note": _t(f"الأرقام من آخر {days} يوم في متجرك. التوفير ده اللي هيحصلك لو نفّذت اللي مكتوب، مش وعد.",
                   f"These are your last {days} days. The saving is what a 10% trim would keep, not a promise."),
    }


# ---------- KENZ-PRICING: what to charge, from the cost and what the market charges ----------
PRICE_MARGIN = 0.40      # the margin a suggested price aims at
LOW_DAYS = 7             # a product with less than a week of stock left is "running out"


def _round5(x: float) -> int:
    return int(round(float(x) / 5.0)) * 5


def pricing(db: Session, s: m.Store, cost: float = 0, price: float = 0, category: str = "") -> dict:
    """A price to aim at, from the cost and what shops charge for the same kind of thing.

    The suggestion is cost / (1 - 40%), rounded to the nearest 5 EGP - the smallest margin at which a
    small shop still keeps something after delivery and returns. The market line is the median of the
    active products in the same category (other stores first, the whole market when the category is too
    thin to say anything). Nothing is applied on its own: it is a number next to the price box.
    """
    cost = float(cost or 0)
    price = float(price or 0)
    suggested = _round5(cost / (1 - PRICE_MARGIN)) if cost > 0 else 0
    key = (category or "").strip().lower()
    rows = db.execute(select(m.Product.price, m.Product.store_id, m.Product.category).where(
        m.Product.active == 1)).all()
    same = sorted(float(p) for p, _sid, cat in rows if key and (cat or "").strip().lower() == key and _sid != s.id)
    everything = sorted(float(p) for p, _sid, _cat in rows if _sid != s.id)
    market = same if len(same) >= 3 else everything
    median = market[len(market) // 2] if market else 0
    return {
        "cost": _r(cost), "price": _r(price),
        "margin_pct": _r((price - cost) / price * 100) if price > 0 else 0,
        "target_margin": int(PRICE_MARGIN * 100),
        "suggested": suggested,
        "suggested_margin_pct": _r((suggested - cost) / suggested * 100) if suggested > 0 else 0,
        "market_median": _r(median), "market_n": len(market),
        "market_same_category": len(same) >= 3,
        "category": (category or "").strip(),
    }


# ---------- KENZ-STOCK-ALERTS: what is not moving, and what is about to run out ----------
def dead_stock(db: Session, s: m.Store, days: int = 60) -> dict:
    """Products with stock on the shelf that have not sold in `days`, and the money paid for them."""
    days = max(7, min(365, int(days or 60)))
    cut = datetime.utcnow() - timedelta(days=days)
    last_sale: dict[int, datetime] = {}
    for pid, when in db.execute(select(m.OrderItem.product_id, func.max(m.Order.created_at)).join(
            m.Order, m.Order.id == m.OrderItem.order_id).where(
            m.Order.store_id == s.id, m.Order.status != "canceled").group_by(m.OrderItem.product_id)).all():
        if when is not None:
            last_sale[pid] = when
    items = []
    for p in db.scalars(select(m.Product).options(defer(m.Product.image_url)).where(
            m.Product.store_id == s.id, m.Product.active == 1)).all():
        qty = int(p.quantity or 0)
        if qty <= 0:
            continue
        last = last_sale.get(p.id)
        if last is not None and last >= cut:
            continue
        items.append({
            "product_id": p.id, "name": p.name, "quantity": qty,
            "cost": _r(p.cost), "price": _r(p.price),
            "money": _r(float(p.cost or 0) * qty),
            "last_sold_days": None if last is None else (datetime.utcnow() - last).days,
        })
    items.sort(key=lambda x: -x["money"])
    return {"days": days, "items": items, "count": len(items), "money": sum(i["money"] for i in items),
            "note": _t(f"بضاعة موجودة في المخزن وماباعتش من {days} يوم. الفلوس دي مدفوعة في المخزون ومش بتشتغل.",
                       f"Stock on the shelf that has not sold in {days} days. That money is paid into stock and is not working.")}


def restock(db: Session, s: m.Store, days: int = 30) -> dict:
    """What is about to run out, from how fast it is really selling."""
    days = max(7, min(180, int(days or 30)))
    since = datetime.utcnow() - timedelta(days=days)
    sold: dict[int, int] = {}
    for pid, qty in db.execute(select(m.OrderItem.product_id, func.sum(m.OrderItem.quantity)).join(
            m.Order, m.Order.id == m.OrderItem.order_id).where(
            m.Order.store_id == s.id, m.Order.status != "canceled",
            m.Order.created_at >= since).group_by(m.OrderItem.product_id)).all():
        sold[pid] = int(qty or 0)
    items = []
    for p in db.scalars(select(m.Product).options(defer(m.Product.image_url)).where(
            m.Product.store_id == s.id, m.Product.active == 1)).all():
        n = sold.get(p.id, 0)
        if n <= 0:
            continue
        per_day = n / days
        qty = int(p.quantity or 0)
        left = qty / per_day if per_day > 0 else None
        low = qty <= int(p.min_quantity or 0) or (left is not None and left <= LOW_DAYS)
        if not low:
            continue
        items.append({
            "product_id": p.id, "name": p.name, "quantity": qty, "min_quantity": int(p.min_quantity or 0),
            "sold": n, "per_day": round(per_day, 2),
            "days_left": None if left is None else round(left, 1),
            "suggested_qty": max(1, int(round(per_day * 30))),
            "out": qty <= 0,
        })
    items.sort(key=lambda x: (x["days_left"] if x["days_left"] is not None else 999))
    return {"days": days, "items": items, "count": len(items),
            "note": _t(f"الكمية اللي معاك مقسومة على اللي بيتباع في اليوم، من أوردرات آخر {days} يوم.",
                       f"Your stock divided by what sells per day, from the last {days} days of orders.")}
