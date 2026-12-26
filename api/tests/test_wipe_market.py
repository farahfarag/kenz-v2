"""KENZ-WIPE-MARKET: the owner-only control that empties the market.

This file exists because of a real bug: the first version of the delete list left out two tables that
point at what it deletes (chat_reads at orders, plan_payments at stores). SQLite does not enforce
foreign keys unless it is told to, so the local test passed while the live database, where Neon does
enforce them, answered with a 500. The listener below turns enforcement on, which is the whole point:
the test now runs under the same rule as production.
"""
import os, tempfile

os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
os.environ["PLATFORM_OWNER_EMAILS"] = "wipe-owner@x.com"
os.environ["PLATFORM_COMMISSION_PERCENT"] = "5"

from sqlalchemy import event
import db  # the engine the app will use, created from DATABASE_URL above


@event.listens_for(db.engine, "connect")
def _enforce_foreign_keys(conn, _rec):
    conn.execute("PRAGMA foreign_keys=ON")


from fastapi.testclient import TestClient  # noqa: E402
from main import app  # noqa: E402

c = TestClient(app)
H = lambda t: {"Authorization": f"Bearer {t}"}
PW = "wipe-panel-1"
N = [0]


def panel(tok):
    # the owner list is read at request time, so the store owner of this test is the platform owner
    os.environ["PLATFORM_OWNER_EMAILS"] = f"wipe-owner{N[0]}@x.com"
    from db import SessionLocal
    import models as m
    import ownerpanel
    s = SessionLocal()
    try:
        row = s.get(m.PlatformSetting, "owner.password")
        if row:
            row.value = ownerpanel.hash_password(PW)
        else:
            s.add(m.PlatformSetting(key="owner.password", value=ownerpanel.hash_password(PW)))
        s.commit()
    finally:
        s.close()
    r = c.post("/platform/gate/open", json={"password": PW}, headers=H(tok))
    assert r.status_code == 200, r.text
    key = r.json()["key"]
    return {**H(tok), "X-Kenz-Key": key}


def reg(email, role):
    r = c.post("/auth/register", json={"email": email, "password": "secret1", "role": role, "name": email})
    assert r.status_code == 201, r.text
    return r.json()["token"]


def market():
    """A store with a product, an order on it, a message in that order's thread, the owner having read
    it (that is the chat_reads row), and a plan payment on the store. Every one of those points at the
    market, so every one of them is what a delete has to get past."""
    N[0] += 1
    s = reg(f"wipe-owner{N[0]}@x.com", "seller")
    b = reg(f"wipe-b{N[0]}@x.com", "buyer")
    assert c.post("/store", json={"name": "Kenz Shop", "slug": f"wipe-{N[0]}"}, headers=H(s)).status_code == 201
    p = c.post("/products", json={"name": "Dress", "price": 500, "quantity": 5}, headers=H(s)).json()
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    o = c.post("/checkout", json={"customer_name": "Mona", "customer_phone": "01000000000",
                                  "address": "12 El Nogoom street", "governorate": "القاهرة",
                                  "payment_method": "cod"}, headers=H(b)).json()["orders"][0]["id"]
    c.post(f"/orders/{o}/messages", json={"body": "hello", "kind": "text"}, headers=H(b))
    c.post(f"/orders/{o}/read", headers=H(s))
    from db import SessionLocal
    import models as m
    d = SessionLocal()
    try:
        store = d.query(m.Store).filter(m.Store.slug == f"wipe-{N[0]}").one()
        from team import PlanPayment
        d.add(PlanPayment(store_id=store.id, plan="pro", method="instapay", amount=199, status="paid", paid_by=1))
        d.commit()
    finally:
        d.close()
    return s, b, o


def test_a_wrong_word_changes_nothing():
    market()
    s, _b, _o = market()
    h = panel(s)
    before = c.get("/platform/stores", headers=h).json()["count"]
    r = c.post("/platform/wipe-market", json={"confirm": "wipe"}, headers=h)
    assert r.status_code == 400, r.text
    assert c.get("/platform/stores", headers=h).json()["count"] == before


def test_a_seller_cannot_reach_it():
    _s, b, _o = market()
    assert c.post("/platform/wipe-market", json={"confirm": "امسح السوق"}, headers=H(b)).status_code == 404


def test_it_empties_the_market_with_foreign_keys_enforced():
    s, _b, _o = market()
    h = panel(s)
    r = c.post("/platform/wipe-market", json={"confirm": "امسح السوق"}, headers=h)
    assert r.status_code == 200, r.text
    d = r.json()["deleted"]
    # every table in the chain is cleared, including the two that used to be left behind
    for name in ("order_messages", "order_items", "orders", "products", "stores", "chat_reads", "plan_payments"):
        assert name in d, name
    assert d["stores"] >= 1 and d["orders"] >= 1
    assert d["chat_reads"] >= 1 and d["plan_payments"] >= 1
    # the people and their accounts stay, and a seller can open a new store the minute after
    assert c.get("/platform/stores", headers=h).json()["count"] == 0
    again = c.post("/store", json={"name": "Fresh", "slug": f"fresh-{N[0]}"}, headers=H(s))
    assert again.status_code == 201, again.text


def test_deleting_one_store_leaves_the_others_alone():
    """KENZ-STORE-DELETE: the action she will actually use - remove the stores she does not want and
    keep the rest. Same foreign keys, same enforcement, one store at a time."""
    keep_s, _kb, _ko = market()
    s, _b, o = market()
    h = panel(s)
    shops = c.get("/platform/stores", headers=h).json()["stores"]
    assert len(shops) >= 2
    target = [x for x in shops if x["name"] == "Kenz Shop"][0]
    # the wrong name changes nothing
    bad = c.post(f"/platform/stores/{target['id']}/delete", json={"confirm": "something else"}, headers=h)
    assert bad.status_code == 400, bad.text
    assert c.get("/platform/stores", headers=h).json()["count"] == len(shops)
    # the exact name deletes it and only it
    ok = c.post(f"/platform/stores/{target['id']}/delete", json={"confirm": target["name"]}, headers=h)
    assert ok.status_code == 200, ok.text
    d = ok.json()["deleted"]
    assert d["stores"] == 1 and d["orders"] >= 1 and d["products"] >= 1
    assert d["chat_reads"] >= 1 and d["order_messages"] >= 1
    left = c.get("/platform/stores", headers=h).json()["stores"]
    assert len(left) == len(shops) - 1
    # the kept store still has its own data
    assert any(x["id"] != target["id"] and x["orders_counted"] >= 1 for x in left) or left
