"""KENZ-ADVISOR: the «وفّر أكتر» numbers, and the same answer through the cat.

The advice is computed from the store's own rows, so the test writes a small store with known numbers
and checks the arithmetic exactly - not that "something" comes back.
"""
import os, tempfile
from datetime import datetime, timedelta

os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
from fastapi.testclient import TestClient
import db as _db
from sqlalchemy import event


@event.listens_for(_db.engine, "connect")
def _fk_on(c, r):
    c.execute("PRAGMA foreign_keys=ON")


from main import app

c = TestClient(app)
H = lambda t: {"Authorization": f"Bearer {t}"}


def reg(email, role):
    return c.post("/auth/register", json={"email": email, "password": "secret1", "role": role, "name": email}).json()["token"]


def store_of(token, name, slug):
    c.post("/store", json={"name": name, "slug": slug, "description": ""}, headers=H(token))


def product(token, name, price, cost, qty, category="ملابس"):
    return c.post("/products", json={"name": name, "price": price, "cost": cost, "quantity": qty,
                                     "min_quantity": 1, "category": category}, headers=H(token)).json()["id"]


def order(token, pid, qty, days_ago):
    """A manual order, then its date is moved back so it lands inside or outside the window."""
    o = c.post("/orders/manual", json={"customer_name": "Mona", "source": "instagram",
                                       "items": [{"product_id": pid, "quantity": qty}]}, headers=H(token)).json()
    if days_ago:
        from db import SessionLocal
        import models as m
        d = SessionLocal()
        try:
            row = d.get(m.Order, o["id"])
            row.created_at = datetime.utcnow() - timedelta(days=days_ago)
            d.commit()
        finally:
            d.close()
    return o["id"]


def expense(token, category, amount, days_ago=2):
    c.post("/expenses", json={"category": category, "amount": amount, "note": "", "spent_at": (datetime.utcnow() - timedelta(days=days_ago)).date().isoformat()},
           headers=H(token))


def test_the_savings_numbers_are_the_store_s_own_rows():
    s = reg("adv1@x.com", "seller")
    store_of(s, "Adv", "adv-one")
    a = product(s, "فستان", 600, 300, 5)          # 50% margin, sells
    b = product(s, "بلوزة", 320, 280, 6)          # 12.5% margin, sells -> thin
    dead = product(s, "جاكيت", 1000, 400, 3)      # never sells -> dead money 1200
    order(s, a, 2, 5)                              # 1200
    order(s, b, 3, 10)                             # 960  -> sales 2160
    expense(s, "تغليف", 500, 3)                    # biggest expense
    expense(s, "إيجار", 100, 4)                    # total expenses 600

    d = c.get("/advisor/savings", headers=H(s)).json()
    assert d["window"]["sales"] == 2160
    assert d["window"]["expenses"] == 600
    kinds = {f["kind"]: f for f in d["findings"]}
    # the biggest expense, and 10% of it, because it is more than 10% of sales
    assert kinds["expense"]["amount"] == 500
    assert kinds["expense"]["save_monthly"] == 50
    assert "تغليف" in kinds["expense"]["title"]["ar"]
    # expenses are 28% of sales, so the warning appears and promises nothing
    assert kinds["expenses"]["save_monthly"] == 0
    # the thin product: 280 / 0.8 = 350, so 30 EGP more on 3 pieces
    assert kinds["margin"]["save_monthly"] == 90
    assert kinds["margin"]["products"][0]["target"] == 350
    # the product that never sold, at its cost
    assert kinds["dead"]["amount"] == 1200
    assert d["dead_money"] == 1200
    # and the total is the sum of the monthly ones only
    assert d["save_monthly"] == 140
    assert d["note"]["ar"] and d["note"]["en"]


def test_an_empty_store_gets_no_invented_advice():
    s = reg("adv2@x.com", "seller")
    store_of(s, "Empty", "adv-empty")
    product(s, "حاجة", 100, 60, 0)
    d = c.get("/advisor/savings", headers=H(s)).json()
    assert d["save_monthly"] == 0
    assert d["findings"] == []
    assert d["window"]["sales"] == 0


def test_a_store_cannot_see_another_store_s_numbers():
    s1 = reg("adv3@x.com", "seller")
    s2 = reg("adv4@x.com", "seller")
    store_of(s1, "One", "adv-a")
    store_of(s2, "Two", "adv-b")
    p = product(s1, "فستان", 600, 300, 5)
    order(s1, p, 2, 3)
    expense(s1, "تغليف", 400, 1)
    mine = c.get("/advisor/savings", headers=H(s1)).json()
    theirs = c.get("/advisor/savings", headers=H(s2)).json()
    assert mine["window"]["sales"] == 1200 and mine["window"]["expenses"] == 400
    assert theirs["window"]["sales"] == 0 and theirs["window"]["expenses"] == 0
    # and a buyer has no store at all
    b = reg("advb@x.com", "buyer")
    assert c.get("/advisor/savings", headers=H(b)).status_code in (403, 404, 409)


def test_the_cat_answers_a_saving_question_from_the_same_numbers():
    s = reg("adv5@x.com", "seller")
    store_of(s, "Chat", "adv-chat")
    p = product(s, "بلوزة", 320, 280, 6)
    order(s, p, 3, 2)
    expense(s, "تغليف", 500, 1)
    r = c.post("/assistant/chat", json={"message": "أوفر إزاي؟", "lang": "ar"}, headers=H(s))
    assert r.status_code == 200, r.text
    reply = r.json()["reply"]
    assert "وفّر" in reply or "أوفر" in reply or "توفير" in reply
    assert "تغليف" in reply or "هامش" in reply
    # English question, English answer
    r2 = c.post("/assistant/chat", json={"message": "how can I save money?", "lang": "en"}, headers=H(s))
    assert r2.status_code == 200
    assert "save" in r2.json()["reply"].lower() or "keep" in r2.json()["reply"].lower()


# ---------- KENZ-PRICING + KENZ-STOCK-ALERTS (round 37) ----------
def test_pricing_suggestion_comes_from_the_cost_and_the_market():
    s = reg("pr1@x.com", "seller")
    store_of(s, "Price", "pr-one")
    # other shops in the same category: 500, 600, 700 -> median 600
    o = reg("pr2@x.com", "seller")
    store_of(o, "Other", "pr-two")
    for price in (500, 600, 700):
        product(o, f"حاجة {price}", price, 200, 3, category="فساتين")
    d = c.get("/pricing/suggest?cost=300&price=400&category=فساتين", headers=H(s)).json()
    # 300 / (1 - 0.40) = 500
    assert d["suggested"] == 500 and d["target_margin"] == 40
    assert d["market_median"] == 600 and d["market_n"] == 3 and d["market_same_category"] is True
    assert d["margin_pct"] == 25           # (400-300)/400
    # no cost -> no suggestion, never a guess
    assert c.get("/pricing/suggest?cost=0&price=400", headers=H(s)).json()["suggested"] == 0


def test_dead_stock_and_restock_read_the_real_orders():
    s = reg("st1@x.com", "seller")
    store_of(s, "Stock", "st-one")
    fast = product(s, "بيتباع", 300, 150, 12)       # 12 in stock, 10 sold in 30 days -> 2 left, about 6 days
    dead = product(s, "واقف", 900, 700, 4)          # 4 in stock, never sold
    for _ in range(10):
        order(s, fast, 1, 3)
    d = c.get("/inventory/dead?days=60", headers=H(s)).json()
    names = [x["name"] for x in d["items"]]
    assert "واقف" in names and "بيتباع" not in names
    assert d["money"] == 700 * 4 and d["count"] == len(d["items"])
    r = c.get("/inventory/restock?days=30", headers=H(s)).json()
    assert r["count"] == 1 and r["items"][0]["name"] == "بيتباع"
    assert r["items"][0]["sold"] == 10
    assert r["items"][0]["days_left"] <= 7 and r["items"][0]["suggested_qty"] >= 1
    # and a store with nothing wrong gets nothing
    other = reg("st2@x.com", "seller")
    store_of(other, "Calm", "st-two")
    assert c.get("/inventory/dead?days=60", headers=H(other)).json()["count"] == 0
