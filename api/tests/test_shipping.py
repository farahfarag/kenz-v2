"""KENZ-SHIPPING: the governorate, the address and the delivery fee, from the cart to the invoice."""
import os, tempfile
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
from fastapi.testclient import TestClient
from main import app

c = TestClient(app)
H = lambda t: {"Authorization": f"Bearer {t}"}
_n = [0]


def reg(role):
    _n[0] += 1
    return c.post("/auth/register", json={"email": f"sh{_n[0]}@x.com", "password": "secret1", "role": role,
                                          "name": "x"}).json()["token"]


def shop(price=200, fee=50, free_over=0, slug=None):
    s = reg("seller")
    c.post("/store", json={"name": "Nour", "slug": slug or f"sh-{_n[0]}"}, headers=H(s))
    c.put("/store", json={"name": "Nour", "payment_methods": ["cod"], "shipping_fee": fee, "free_shipping_over": free_over}, headers=H(s))
    p = c.post("/products", json={"name": "Blouse", "price": price, "cost": 80, "quantity": 10}, headers=H(s)).json()
    return s, p


INFO = {"customer_name": "Mona", "customer_phone": "01000000000", "address": "دمياط شارع البحر 12", "governorate": "دمياط"}


def test_the_fee_is_in_the_cart_and_on_the_order():
    s, p = shop(price=200, fee=50)
    b = reg("buyer")
    c.post("/cart", json={"product_id": p["id"], "quantity": 2}, headers=H(b))
    cart = c.get("/cart", headers=H(b)).json()
    assert cart["subtotal"] == 400 and cart["shipping"] == 50 and cart["grand_total"] == 450
    assert cart["payment"]["stores"][0]["shipping"] == 50
    o = c.post("/checkout", json=INFO, headers=H(b)).json()["orders"][0]
    assert o["shipping_fee"] == 50 and o["subtotal"] == 400 and o["total"] == 450 and o["governorate"] == "دمياط"


def test_a_big_order_ships_free_when_the_store_says_so():
    s, p = shop(price=200, fee=50, free_over=500)
    b = reg("buyer")
    c.post("/cart", json={"product_id": p["id"], "quantity": 3}, headers=H(b))
    assert c.get("/cart", headers=H(b)).json()["shipping"] == 0
    o = c.post("/checkout", json=INFO, headers=H(b)).json()["orders"][0]
    assert o["total"] == 600 and o["shipping_fee"] == 0


def test_no_governorate_and_a_thin_address_are_refused():
    s, p = shop()
    b = reg("buyer")
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    bad = {k: v for k, v in INFO.items() if k != "governorate"}
    assert c.post("/checkout", json=bad, headers=H(b)).status_code == 422
    assert c.post("/checkout", json={**INFO, "governorate": "مرسى مطروح"}, headers=H(b)).status_code == 422
    assert c.post("/checkout", json={**INFO, "address": "بيت"}, headers=H(b)).status_code == 422


def test_the_commission_is_on_the_goods_and_not_on_the_delivery(monkeypatch):
    monkeypatch.setenv("PLATFORM_COMMISSION_PERCENT", "5")
    s, p = shop(price=200, fee=50)
    b = reg("buyer")
    c.post("/cart", json={"product_id": p["id"], "quantity": 2}, headers=H(b))
    o = c.post("/checkout", json=INFO, headers=H(b)).json()["orders"][0]
    assert o["total"] == 450 and o["subtotal"] == 400
    inv = c.get(f"/orders/{o['id']}/invoice", headers=H(s)).json()
    assert inv["subtotal"] == 400 and inv["shipping"] == 50 and inv["total"] == 450 and inv["order"]["governorate"] == "دمياط"
