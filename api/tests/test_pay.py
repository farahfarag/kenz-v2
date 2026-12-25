import os, tempfile
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
from fastapi.testclient import TestClient
from main import app

c = TestClient(app)
H = lambda t: {"Authorization": f"Bearer {t}"}


def reg(email, role):
    return c.post("/auth/register", json={"email": email, "password": "secret1", "role": role, "name": email}).json()["token"]


def test_payment_options_flow():
    s = reg("pay-s@x.com", "seller"); b = reg("pay-b@x.com", "buyer")
    c.post("/store", json={"name": "A", "slug": "pay-a"}, headers=H(s))
    p = c.post("/products", json={"name": "Shirt", "price": 100, "cost": 60, "quantity": 10}, headers=H(s)).json()
    st = c.get("/store", headers=H(s)).json()
    assert st["payment_methods"] == ["cod"]
    # deposit needs instructions
    bad = c.put("/store", json={"name": "A", "payment_methods": ["cod", "deposit"]}, headers=H(s))
    assert bad.status_code == 422
    ok = c.put("/store", json={"name": "A", "payment_methods": ["cod", "deposit", "online"], "deposit_info": "InstaPay 0100000000", "deposit_percent": 25}, headers=H(s))
    assert ok.status_code == 200 and ok.json()["payment_methods"] == ["cod", "deposit", "online"]
    cart = c.post("/cart", json={"product_id": p["id"], "quantity": 2}, headers=H(b)).json()
    assert cart["payment"]["options"] == ["cod", "deposit", "online"]
    info = {"customer_name": "Sara", "customer_phone": "01000000", "address": "Cairo 12 Nile St", "governorate": "القاهرة"}
    r = c.post("/checkout", json={**info, "payment_method": "deposit"}, headers=H(b)).json()["orders"][0]
    assert r["payment_status"] == "deposit_pending" and r["deposit_due"] == 50 and "InstaPay" in r["deposit_info"]
    paid = c.patch(f"/orders/{r['id']}/payment", json={"status": "deposit_received"}, headers=H(s))
    assert paid.status_code == 200 and paid.json()["payment_status"] == "deposit_received"
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    o2 = c.post("/checkout", json={**info, "payment_method": "online"}, headers=H(b)).json()["orders"][0]
    assert o2["payment_status"] == "paid"
    # only cod now: other methods rejected at checkout
    c.put("/store", json={"name": "A", "payment_methods": ["cod"]}, headers=H(s))
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    assert c.post("/checkout", json={**info, "payment_method": "online"}, headers=H(b)).status_code == 400
    assert c.post("/checkout", json={**info}, headers=H(b)).json()["orders"][0]["payment_status"] == "unpaid"
    # another seller can't change someone else's order
    s2 = reg("pay-s2@x.com", "seller"); c.post("/store", json={"name": "B", "slug": "pay-b2"}, headers=H(s2))
    assert c.patch(f"/orders/{r['id']}/payment", json={"status": "paid"}, headers=H(s2)).status_code == 404
