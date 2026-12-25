"""KENZ-WEEKLY and KENZ-INVOICE: the weekly summary the cat writes, and the printable invoice."""
import os, tempfile
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
from fastapi.testclient import TestClient
from main import app
import assistant as a

c = TestClient(app)
H = lambda t: {"Authorization": f"Bearer {t}"}
_n = [0]


def reg(email, role):
    return c.post("/auth/register", json={"email": email, "password": "secret1", "role": role, "name": email}).json()["token"]


def shop():
    _n[0] += 1
    t = f"w{_n[0]}"
    s = reg(f"weekly-s-{t}@x.com", "seller")
    c.post("/store", json={"name": f"Shop {t}", "slug": f"weekly-{t}"}, headers=H(s))
    p = c.post("/products", json={"name": "Linen Shirt", "price": 400, "cost": 250, "quantity": 5}, headers=H(s)).json()
    b = reg(f"weekly-b-{t}@x.com", "buyer")
    c.post("/cart", json={"product_id": p["id"], "quantity": 2}, headers=H(b))
    o = c.post("/checkout", json={"customer_name": "Mai", "customer_phone": "01000000", "address": "Cairo 12 Nile St", "governorate": "القاهرة"},
               headers=H(b)).json()["orders"][0]
    return s, b, p, o


def test_the_weekly_summary_is_written_from_the_real_numbers(monkeypatch):
    s, b, p, o = shop()
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    r = c.get("/assistant/weekly?refresh=1", headers=H(s))
    assert r.status_code == 200
    d = r.json()
    assert d["source"] == "data"                       # no key: plain sentences, never an empty card
    assert "800" in d["text"] and "Linen Shirt" in d["text"]
    assert d["stats"]["week"]["sales"] == 800 and d["stats"]["week"]["orders"] == 1
    assert d["stats"]["week"]["best_product"]["units"] == 2


def test_gemini_writes_it_when_it_can(monkeypatch):
    s, b, p, o = shop()
    monkeypatch.setenv("GEMINI_API_KEY", "x" * 30)
    monkeypatch.setattr(a, "_call_gemini", lambda cs, k, lang="ar", system=None: "مبيعاتك 800 ج\nأحسن منتج قميص\nنصيحة: كملي مخزون")
    d = c.get("/assistant/weekly?refresh=1", headers=H(s)).json()
    assert d["source"] == "ai" and "مبيعاتك" in d["text"]
    # and the second call inside half an hour does not spend the free key again
    again = c.get("/assistant/weekly", headers=H(s)).json()
    assert again["cached"] is True and again["text"] == d["text"]


def test_a_failing_gemini_still_gives_a_summary(monkeypatch):
    s, b, p, o = shop()
    monkeypatch.setenv("GEMINI_API_KEY", "x" * 30)

    def boom(*x, **k):
        raise a._fail(502, "جوجل مش جاهزة", "Google is not ready")

    monkeypatch.setattr(a, "_call_gemini", boom)
    d = c.get("/assistant/weekly?refresh=1", headers=H(s)).json()
    assert d["source"] == "data" and "Linen Shirt" in d["text"]


def test_only_the_seller_gets_a_weekly_summary():
    s, b, p, o = shop()
    assert c.get("/assistant/weekly", headers=H(b)).status_code == 403


def test_the_invoice_has_the_store_the_items_and_the_total():
    s, b, p, o = shop()
    d = c.get(f"/orders/{o['id']}/invoice", headers=H(s)).json()
    assert d["store"]["name"].startswith("Shop")
    assert d["items"][0]["name"] == "Linen Shirt" and d["items"][0]["quantity"] == 2
    assert d["items"][0]["line_total"] == 800 and d["total"] == 800
    assert d["order"]["customer_name"] == "Mai" and d["order"]["id"] == o["id"]
    # another seller cannot print someone else's invoice
    other = reg("weekly-other@x.com", "seller")
    c.post("/store", json={"name": "Other", "slug": "weekly-other"}, headers=H(other))
    assert c.get(f"/orders/{o['id']}/invoice", headers=H(other)).status_code == 404
    # a buyer has no invoice endpoint
    assert c.get(f"/orders/{o['id']}/invoice", headers=H(b)).status_code == 403


def test_the_invoice_shows_the_deposit_and_the_note():
    _n[0] += 1
    t = f"inv{_n[0]}"
    s = reg(f"inv-s-{t}@x.com", "seller")
    c.post("/store", json={"name": "Nour", "slug": f"inv-{t}"}, headers=H(s))
    c.put("/store", json={"name": "Nour", "payment_methods": ["deposit"], "deposit_info": "InstaPay 010", "deposit_percent": 30}, headers=H(s))
    p = c.post("/products", json={"name": "Bag", "price": 1000, "quantity": 3}, headers=H(s)).json()
    b = reg(f"inv-b-{t}@x.com", "buyer")
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    o = c.post("/checkout", json={"customer_name": "Mai", "customer_phone": "01000000", "address": "Cairo 12 Nile St", "governorate": "القاهرة",
                                  "payment_method": "deposit", "note": "كلميني قبل الشحن"}, headers=H(b)).json()["orders"][0]
    d = c.get(f"/orders/{o['id']}/invoice", headers=H(s)).json()
    assert d["deposit_due"] == 300 and d["order"]["payment_method"] == "deposit"
    assert d["order"]["note"] == "كلميني قبل الشحن"
    assert d["store"]["deposit_info"] == "InstaPay 010"


def test_the_intelligence_block_answers_from_the_real_numbers():
    _n[0] += 1
    t = f"intel{_n[0]}"
    s = reg(f"intel-s-{t}@x.com", "seller")
    c.post("/store", json={"name": "Intel", "slug": f"intel-{t}"}, headers=H(s))
    good = c.post("/products", json={"name": "Shirt", "price": 400, "cost": 250, "quantity": 9}, headers=H(s)).json()
    bad = c.post("/products", json={"name": "Loss Bag", "price": 100, "cost": 180, "quantity": 9}, headers=H(s)).json()
    b = reg(f"intel-b-{t}@x.com", "buyer")
    for pid in (good["id"], bad["id"]):
        c.post("/cart", json={"product_id": pid, "quantity": 2}, headers=H(b))
    c.post("/checkout", json={"customer_name": "Mai", "customer_phone": "01000000", "address": "Cairo 12 Nile St", "governorate": "القاهرة"}, headers=H(b))
    c.post("/expenses", json={"category": "Ads", "amount": 100}, headers=H(s))
    d = c.get("/summary/intelligence", headers=H(s)).json()
    assert d["month"]["sales"] == 1000 and d["month"]["expenses"] == 100
    assert d["month"]["net_profit"] == 1000 - (250 * 2 + 180 * 2) - 100
    assert d["best_product"]["name"] == "Shirt" and d["best_product"]["profit"] == 300
    assert d["losing_product"]["name"] == "Loss Bag" and d["losing_product"]["profit"] < 0
    assert d["forecast"]["next_month_sales"] >= d["month"]["sales"] * 0.5


def test_the_cat_is_given_the_intelligence_block(monkeypatch):
    s, b, p, o = shop()
    monkeypatch.setenv("GEMINI_API_KEY", "x" * 30)
    seen = {}
    monkeypatch.setattr(a, "_call_gemini", lambda cs, k, lang="ar", system=None: seen.update(p=cs[-1]["parts"][0]["text"]) or "ok")
    assert c.post("/assistant/chat", json={"message": "اشرحي لي بلوك الأرقام"}, headers=H(s)).status_code == 200
    assert '"intelligence"' in seen["p"] and '"forecast"' in seen["p"]
    assert "Kenz Intelligence" in a.SYSTEM
