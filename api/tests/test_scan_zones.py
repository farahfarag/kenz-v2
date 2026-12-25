"""KENZ-SHIPPING-ZONES + KENZ-SCAN: a price per governorate, and a product form filled from a link."""
import os, tempfile
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
from fastapi.testclient import TestClient
from main import app
import scan

c = TestClient(app)
H = lambda t: {"Authorization": f"Bearer {t}"}
_n = [0]


def reg(role):
    _n[0] += 1
    return c.post("/auth/register", json={"email": f"z{_n[0]}@x.com", "password": "secret1", "role": role,
                                          "name": "x"}).json()["token"]


def shop(fee=50, free_over=0, zones=None, slug=None):
    s = reg("seller")
    c.post("/store", json={"name": "Nour", "slug": slug or f"z-{_n[0]}"}, headers=H(s))
    body = {"name": "Nour", "payment_methods": ["cod"], "shipping_fee": fee, "free_shipping_over": free_over}
    if zones is not None:
        body["shipping_zones"] = zones
    c.put("/store", json=body, headers=H(s))
    p = c.post("/products", json={"name": "Blouse", "price": 200, "cost": 80, "quantity": 10}, headers=H(s)).json()
    return s, p


INFO = {"customer_name": "Mona", "customer_phone": "01000000000", "address": "دمياط شارع البحر 12"}


def test_a_governorate_can_have_its_own_price():
    s, p = shop(fee=50, zones={"القاهرة": 75, "أسوان": 120, "غير معروف": 999})
    saved = c.get("/store", headers=H(s)).json()["shipping_zones"]
    assert saved == {"القاهرة": 75, "أسوان": 120}          # a governorate that is not on the list is dropped
    b = reg("buyer")
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    assert c.get("/cart", headers=H(b)).json()["shipping"] == 50                 # no governorate: the flat fee
    assert c.get("/cart?governorate=القاهرة", headers=H(b)).json()["shipping"] == 75
    assert c.get("/cart?governorate=أسوان", headers=H(b)).json()["shipping"] == 120
    assert c.get("/cart?governorate=دمياط", headers=H(b)).json()["shipping"] == 50   # not priced: the flat fee
    o = c.post("/checkout", json={**INFO, "governorate": "أسوان"}, headers=H(b)).json()["orders"][0]
    assert o["shipping_fee"] == 120 and o["total"] == 320 and o["governorate"] == "أسوان"


def test_free_over_still_wins_over_a_zone_price():
    s, p = shop(fee=50, free_over=500, zones={"القاهرة": 75})
    b = reg("buyer")
    c.post("/cart", json={"product_id": p["id"], "quantity": 3}, headers=H(b))   # 600 of goods
    assert c.get("/cart?governorate=القاهرة", headers=H(b)).json()["shipping"] == 0


def test_a_link_fills_the_form_and_saves_nothing(monkeypatch):
    s, _ = shop()
    page = b'''<html><head><title>Linen Shirt - Nour</title>
      <meta property="og:title" content="Linen Shirt">
      <meta property="og:image" content="https://shop.example/img/shirt.jpg">
      <script type="application/ld+json">{"@type":"Product","offers":{"price":"425.00","priceCurrency":"EGP"}}</script>
      </head><body>product</body></html>'''
    def fake_get(url, cap, timeout=8.0):
        if "shirt.jpg" in url:
            return b"\xff\xd8\xff\xe0fakejpeg", "image/jpeg"
        return page, "text/html"
    monkeypatch.setattr(scan, "_get", fake_get)
    before = c.get("/products", headers=H(s)).json()
    r = c.post("/products/scan-link", json={"url": "https://shop.example/p/linen-shirt"}, headers=H(s))
    assert r.status_code == 200
    d = r.json()
    assert d["name"] == "Linen Shirt" and d["price"] == 425.0 and d["category"] == "ملابس"
    assert d["image_url"].startswith("data:image/jpeg;base64,")
    assert c.get("/products", headers=H(s)).json() == before      # nothing was saved


def test_a_page_with_no_price_comes_back_with_no_price(monkeypatch):
    s, _ = shop()
    page = b'<html><head><meta property="og:title" content="Silk Scarf"></head><body></body></html>'
    monkeypatch.setattr(scan, "_get", lambda url, cap, timeout=8.0: (page, "text/html"))
    d = c.post("/products/scan-link", json={"url": "https://shop.example/scarf"}, headers=H(s)).json()
    assert d["price"] is None and d["found"]["price"] is False and d["name"] == "Silk Scarf"


def test_a_bad_link_is_refused_and_a_buyer_cannot_scan():
    s, _ = shop()
    b = reg("buyer")
    assert c.post("/products/scan-link", json={"url": "ftp://x/y"}, headers=H(s)).status_code == 422
    assert c.post("/products/scan-link", json={"url": "https://shop.example/x"}, headers=H(b)).status_code == 403
