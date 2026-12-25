"""KENZ-COUPON: a code a store makes for itself, and what it does to an order."""
import os, tempfile
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
from fastapi.testclient import TestClient
from main import app

c = TestClient(app)
H = lambda t: {"Authorization": f"Bearer {t}"}
_n = [0]


def reg(role):
    _n[0] += 1
    return c.post("/auth/register", json={"email": f"cp{_n[0]}@x.com", "password": "secret1", "role": role,
                                          "name": "x"}).json()["token"]


def shop(price=100, slug=None):
    s = reg("seller")
    slug = slug or f"cp-shop-{_n[0]}"
    c.post("/store", json={"name": "Nour", "slug": slug}, headers=H(s))
    p = c.post("/products", json={"name": "Blouse", "price": price, "cost": 40, "quantity": 10}, headers=H(s)).json()
    return s, p


def buyer():
    return reg("buyer")


def add(b, p, n=1):
    c.post("/cart", json={"product_id": p["id"], "quantity": n}, headers=H(b))


INFO = {"customer_name": "Mona", "customer_phone": "01000000000", "address": "دمياط شارع البحر 12", "governorate": "دمياط"}


def test_a_store_makes_a_code_and_a_buyer_uses_it():
    s, p = shop(price=200)
    made = c.post("/coupons", json={"code": "kenz 10", "percent": 10}, headers=H(s))
    assert made.status_code == 201
    cp = made.json()
    assert cp["code"] == "KENZ10" and cp["percent"] == 10 and cp["active"] is True   # cleaned, not stored as typed

    b = buyer()
    add(b, p)
    look = c.get("/coupon/kenz10")
    assert look.status_code == 200 and look.json()["percent"] == 10
    o = c.post("/checkout", json={**INFO, "coupon": "KENZ10"}, headers=H(b)).json()["orders"][0]
    assert o["subtotal"] == 180 and o["total"] == 180      # 10% off the goods
    assert c.get("/coupons", headers=H(s)).json()[0]["uses"] == 1


def test_an_off_code_and_an_unknown_code_both_stop_the_order():
    s, p = shop()
    cp = c.post("/coupons", json={"code": "OFF20", "percent": 20}, headers=H(s)).json()
    c.patch(f"/coupons/{cp['id']}", json={"active": False}, headers=H(s))
    assert c.get("/coupon/OFF20").status_code == 404
    b = buyer(); add(b, p)
    assert c.post("/checkout", json={**INFO, "coupon": "OFF20"}, headers=H(b)).status_code == 400
    assert c.post("/checkout", json={**INFO, "coupon": "NOPE"}, headers=H(b)).status_code == 400


def test_a_code_only_discounts_its_own_store():
    s1, p1 = shop(price=100, slug="cp-one")
    s2, p2 = shop(price=100, slug="cp-two")
    c.post("/coupons", json={"code": "MINE15", "percent": 15}, headers=H(s1))
    b = buyer(); add(b, p1); add(b, p2)
    orders = c.post("/checkout", json={**INFO, "coupon": "MINE15"}, headers=H(b)).json()["orders"]
    by_store = {o["store_id"]: o for o in orders}
    assert by_store[p1["store_id"]]["subtotal"] == 85
    assert by_store[p2["store_id"]]["subtotal"] == 100     # the other store is untouched


def test_a_store_cannot_make_or_touch_another_stores_code():
    s1, _ = shop(slug="cp-own-a")
    s2, _ = shop(slug="cp-own-b")
    cp = c.post("/coupons", json={"code": "TAKEN", "percent": 10}, headers=H(s1)).json()
    assert c.post("/coupons", json={"code": "TAKEN", "percent": 50}, headers=H(s2)).status_code == 409
    assert c.patch(f"/coupons/{cp['id']}", json={"active": False}, headers=H(s2)).status_code == 404
    assert c.delete(f"/coupons/{cp['id']}", headers=H(s2)).status_code == 404
    assert c.get("/coupons", headers=H(s2)).json() == []
