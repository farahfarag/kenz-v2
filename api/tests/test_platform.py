"""KENZ-COMMISSION: the platform's 5% of a marketplace sale, and the owner-only page that shows it.

What is checked here:
  - a sale through the market records the commission with the rate in force at that moment
  - an order the seller recorded themselves carries no commission
  - changing the rate later leaves the orders that already exist exactly as they were
  - a canceled order is shown but not counted in the totals
  - a seller cannot reach the page at all, even with a valid login
"""
import os, tempfile

os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
os.environ["PLATFORM_OWNER_EMAILS"] = "platform-owner@x.com, platform-second@x.com"
os.environ["PLATFORM_COMMISSION_PERCENT"] = "5"

from fastapi.testclient import TestClient
from main import app

c = TestClient(app)
H = lambda t: {"Authorization": f"Bearer {t}"}
N = [0]


def reg(email, role):
    return c.post("/auth/register", json={"email": email, "password": "secret1", "role": role, "name": email}).json()["token"]


def shop():
    """A seller with one product at 200, and a buyer with two of them in the cart: a 400 sale."""
    N[0] += 1
    s = reg(f"cms-s{N[0]}@x.com", "seller")
    b = reg(f"cms-b{N[0]}@x.com", "buyer")
    c.post("/store", json={"name": f"Shop {N[0]}", "slug": f"cms-{N[0]}"}, headers=H(s))
    p = c.post("/products", json={"name": "Shirt", "price": 200, "cost": 90, "quantity": 10}, headers=H(s)).json()
    c.post("/cart", json={"product_id": p["id"], "quantity": 2}, headers=H(b))
    info = {"customer_name": "Sara", "customer_phone": "01000000", "address": "Cairo 12 Nile St", "governorate": "القاهرة"}
    return s, b, info


def buy(b, info, method="cod"):
    r = c.post("/checkout", json={**info, "payment_method": method}, headers=H(b))
    assert r.status_code == 201, r.text
    return r.json()["orders"][0]


_owner = {}


def owner_token():
    """The platform owner's own login, made once and reused."""
    if not _owner:
        r = c.post("/auth/register", json={"email": "platform-owner@x.com", "password": "secret1",
                                           "role": "seller", "name": "owner"})
        _owner["t"] = r.json()["token"] if r.status_code == 201 else c.post(
            "/auth/login", json={"email": "platform-owner@x.com", "password": "secret1"}).json()["token"]
    return _owner["t"]


def row(summary, oid):
    return next(r for r in summary["rows"] if r["id"] == oid)


def test_a_market_sale_records_the_commission_with_the_rate_of_that_day():
    s, b, info = shop()
    o = buy(b, info)
    assert o["total"] == 400
    tok = owner_token()
    body = c.get("/platform/summary", headers=H(tok)).json()
    r = row(body, o["id"])
    assert r["market"] is True and r["counted"] is True
    assert r["percent"] == 5 and r["commission"] == 20.0  # 5% of 400
    assert body["percent"] == 5


def test_an_order_the_seller_recorded_has_no_commission():
    s, b, info = shop()
    p = c.get("/products", headers=H(s)).json()[0]
    o = c.post("/orders/manual", json={"customer_name": "Mona", "customer_phone": "0100", "address": "Cairo 12 Nile St", "governorate": "القاهرة",
                                      "source": "instagram", "items": [{"product_id": p["id"], "quantity": 1}]},
               headers=H(s)).json()
    body = c.get("/platform/summary", headers=H(owner_token())).json()
    r = row(body, o["id"])
    assert r["market"] is False and r["counted"] is False
    assert r["commission"] == 0 and r["percent"] == 0


def test_a_seller_cannot_reach_the_page_even_with_a_real_login():
    s, b, info = shop()
    assert c.get("/platform/summary", headers=H(s)).status_code == 404
    assert c.get("/platform/summary", headers=H(b)).status_code == 404
    assert c.get("/platform/summary").status_code == 404
    assert c.get("/platform/summary", headers={"Authorization": "Bearer nonsense"}).status_code == 404


def test_changing_the_rate_does_not_rewrite_an_order_that_already_exists():
    s, b, info = shop()
    old = buy(b, info)
    os.environ["PLATFORM_COMMISSION_PERCENT"] = "10"
    try:
        s2, b2, info2 = shop()
        new = buy(b2, info2)
        body = c.get("/platform/summary", headers=H(owner_token())).json()
        assert body["percent"] == 10                       # the rate in force now
        assert row(body, old["id"])["percent"] == 5        # the old order keeps its own rate
        assert row(body, old["id"])["commission"] == 20.0
        assert row(body, new["id"])["percent"] == 10
        assert row(body, new["id"])["commission"] == 40.0  # 10% of 400
    finally:
        os.environ["PLATFORM_COMMISSION_PERCENT"] = "5"


def test_a_canceled_order_is_listed_but_not_counted():
    s, b, info = shop()
    o = buy(b, info)
    tok = owner_token()
    before = c.get("/platform/summary", headers=H(tok)).json()
    c.patch(f"/orders/{o['id']}/status", json={"status": "canceled"}, headers=H(s))
    after = c.get("/platform/summary", headers=H(tok)).json()
    r = row(after, o["id"])
    assert r["counted"] is False and r["status"] == "canceled"
    assert r["commission"] == 20.0                     # still visible on its own row
    assert after["total"] == round(before["total"] - 20.0, 2)   # but not in the platform's total


def test_the_demo_market_is_made_and_removed_by_the_owner_only(monkeypatch):
    """KENZ-DEMO-MARKET: four shops in one call, and one call takes them away again."""
    monkeypatch.setenv("PLATFORM_OWNER_EMAILS", "owner@x.com")
    o = reg("owner@x.com", "seller")
    c.post("/store", json={"name": "Kenz", "slug": "demo-owner"}, headers=H(o))
    made = c.post("/platform/demo-market", headers=H(o))
    assert made.status_code == 200
    body = made.json()
    assert body["stores"] >= 4 and body["products"] >= 12
    shops = [s for s in c.get("/public/stores").json() if s["slug"].startswith("kenz-demo-")]
    assert len(shops) >= 4 and all("تجريبي" in s["description"] for s in shops)
    again = c.post("/platform/demo-market", headers=H(o)).json()
    assert again["stores"] == 0 and again["products"] == 0     # running it twice adds nothing
    gone = c.delete("/platform/demo-market", headers=H(o)).json()
    assert gone["stores"] >= 4
    assert [s for s in c.get("/public/stores").json() if s["slug"].startswith("kenz-demo-")] == []
    # a seller who is not the owner cannot touch it
    s2 = reg("someone@x.com", "seller")
    c.post("/store", json={"name": "Other", "slug": "demo-other"}, headers=H(s2))
    assert c.post("/platform/demo-market", headers=H(s2)).status_code == 404
