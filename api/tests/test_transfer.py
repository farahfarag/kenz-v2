"""KENZ-TRANSFER: the buyer sends the money to the merchant on InstaPay or Vodafone Cash, uploads the
receipt, and the order waits until the merchant says the money arrived. Also: the commission is stored
on every order and the owner page has today's number as well as the all-time one."""
import os, tempfile
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
from fastapi.testclient import TestClient
from main import app

c = TestClient(app)
H = lambda t: {"Authorization": f"Bearer {t}"}
SHOT = "data:image/jpeg;base64,/9j/4AAQSkZJRg=="


def reg(email, role):
    return c.post("/auth/register", json={"email": email, "password": "secret1", "role": role, "name": email}).json()["token"]


def shop(slug):
    s = reg(f"{slug}-s@x.com", "seller"); b = reg(f"{slug}-b@x.com", "buyer")
    c.post("/store", json={"name": slug, "slug": slug}, headers=H(s))
    p = c.post("/products", json={"name": "Shirt", "price": 200, "cost": 90, "quantity": 10}, headers=H(s)).json()
    return s, b, p


INFO = {"customer_name": "Sara", "customer_phone": "01000000", "address": "Cairo 12 Nile St", "governorate": "القاهرة"}


def test_a_transfer_method_needs_a_number_to_send_to():
    s, b, p = shop("tr-a")
    r = c.put("/store", json={"name": "tr-a", "payment_methods": ["cod", "instapay"]}, headers=H(s))
    assert r.status_code == 422                                   # no address to transfer to
    r = c.put("/store", json={"name": "tr-a", "payment_methods": ["cod", "vodafone"], "vodafone_cash": "012"}, headers=H(s))
    assert r.status_code == 422                                   # not a number
    ok = c.put("/store", json={"name": "tr-a", "payment_methods": ["cod", "instapay", "vodafone"],
                               "instapay": "sara@instapay", "vodafone_cash": "01012345678"}, headers=H(s))
    assert ok.status_code == 200
    st = c.get("/store", headers=H(s)).json()
    assert st["instapay"] == "sara@instapay" and st["vodafone_cash"] == "01012345678"


def test_the_cart_shows_the_number_and_the_exact_amount_per_store():
    s, b, p = shop("tr-b")
    c.put("/store", json={"name": "tr-b", "payment_methods": ["cod", "instapay"], "instapay": "sara@instapay",
                          "shipping_fee": 30}, headers=H(s))
    cart = c.post("/cart", json={"product_id": p["id"], "quantity": 2}, headers=H(b)).json()
    assert "instapay" in cart["payment"]["options"]
    row = cart["payment"]["stores"][0]
    assert row["instapay"] == "sara@instapay"
    assert row["total"] == 430.0                                   # 2 x 200 + 30 delivery


def test_a_transfer_order_waits_for_the_merchant_and_the_receipt_is_optional():
    """KENZ-TRANSFER-OPTIONAL: no picture is a normal order now; the money still waits for her word."""
    s, b, p = shop("tr-c")
    c.put("/store", json={"name": "tr-c", "payment_methods": ["cod", "instapay"], "instapay": "sara@instapay"}, headers=H(s))
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    # no receipt: the order goes through, and waits
    o = c.post("/checkout", json={**INFO, "payment_method": "instapay"}, headers=H(b)).json()["orders"][0]
    assert o["payment_status"] == "transfer_pending" and o["has_proof"] is False
    mine = c.get("/orders", headers=H(s)).json()[0]
    assert mine["payment_status"] == "transfer_pending" and mine["payment_proof"] == ""
    done = c.patch(f"/orders/{o['id']}/payment", json={"status": "paid"}, headers=H(s))
    assert done.status_code == 200 and done.json()["payment_status"] == "paid"
    back = c.patch(f"/orders/{o['id']}/payment", json={"status": "transfer_pending"}, headers=H(s))
    assert back.status_code == 200 and back.json()["payment_status"] == "transfer_pending"
    # and with a picture it still works, and she still sees it
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    o2 = c.post("/checkout", json={**INFO, "payment_method": "instapay", "proof_image": SHOT}, headers=H(b)).json()["orders"][0]
    assert o2["has_proof"] is True
    assert c.get("/orders", headers=H(s)).json()[0]["payment_proof"] == SHOT


def test_a_vodafone_order_is_the_same_flow_and_a_cod_order_is_untouched():
    s, b, p = shop("tr-d")
    c.put("/store", json={"name": "tr-d", "payment_methods": ["cod", "vodafone"], "vodafone_cash": "01012345678"}, headers=H(s))
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    o = c.post("/checkout", json={**INFO, "payment_method": "vodafone", "proof_image": SHOT}, headers=H(b)).json()["orders"][0]
    assert o["payment_status"] == "transfer_pending" and o["payment_method"] == "vodafone"
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    cod = c.post("/checkout", json={**INFO}, headers=H(b)).json()["orders"][0]
    assert cod["payment_status"] == "unpaid"


def test_the_commission_is_stored_on_every_order_and_the_page_has_today():
    s, b, p = shop("tr-e")
    c.put("/store", json={"name": "tr-e", "payment_methods": ["cod", "instapay"], "instapay": "sara@instapay"}, headers=H(s))
    c.post("/cart", json={"product_id": p["id"], "quantity": 2}, headers=H(b))
    o = c.post("/checkout", json={**INFO, "payment_method": "instapay", "proof_image": SHOT}, headers=H(b)).json()["orders"][0]
    # KENZ-COMMISSION-VISIBLE: she sees her own 5% on her own order...
    mine = c.get("/orders", headers=H(s)).json()[0]
    assert mine["commission_amount"] == 20.0 and mine["commission_percent"] == 5.0
    # ...and the buyer's copy of the same order carries none of it
    theirs = c.get("/my-orders", headers=H(b)).json()[0]
    assert "commission" not in theirs and "commission_amount" not in theirs
    # what is stored is what the owner's page adds up
    from models import Order
    from db import SessionLocal
    row = SessionLocal().get(Order, o["id"])
    assert float(row.commission_amount) == 20.0 and float(row.commission_percent) == 5.0   # 5% of 400


def test_orders_from_before_the_update_are_counted_retroactively():
    """KENZ-COMMISSION-BACKFILL: an order with nothing recorded gets the 5% once, and only once."""
    s, b, p = shop("tr-f")
    c.put("/store", json={"name": "tr-f", "payment_methods": ["cod"]}, headers=H(s))
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    o = c.post("/checkout", json={**INFO}, headers=H(b)).json()["orders"][0]
    from db import SessionLocal
    from models import Order
    import main as _main
    db = SessionLocal()
    row = db.get(Order, o["id"])
    row.commission_percent = 0; row.commission_amount = 0      # as if it was placed before the update
    db.commit(); db.close()
    _main._fill_commission()
    db = SessionLocal(); row = db.get(Order, o["id"])
    assert float(row.commission_amount) == 10.0 and float(row.commission_percent) == 5.0   # 5% of 200
    first = float(row.commission_amount)
    db.close()
    _main._fill_commission()                                    # a second start changes nothing
    db = SessionLocal(); row = db.get(Order, o["id"])
    assert float(row.commission_amount) == first
    db.close()


def test_all_of_todays_transfers_are_confirmed_in_one_press():
    """KENZ-BULK-CONFIRM: the count and the money come back before she presses, and the press pays them."""
    s, b, p = shop("tr-g")
    c.put("/store", json={"name": "tr-g", "payment_methods": ["cod", "instapay"], "instapay": "sara@instapay",
                          "shipping_fee": 30}, headers=H(s))
    for _ in range(2):
        c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
        c.post("/checkout", json={**INFO, "payment_method": "instapay", "proof_image": SHOT}, headers=H(b))
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    cod = c.post("/checkout", json={**INFO}, headers=H(b)).json()["orders"][0]
    before = c.get("/orders/transfers/today", headers=H(s)).json()
    assert before["count"] == 2 and before["total"] == 460.0        # (200 + 30) twice
    done = c.post("/orders/transfers/today/confirm", headers=H(s)).json()
    assert done["confirmed"] == 2 and done["total"] == 460.0
    assert c.get("/orders/transfers/today", headers=H(s)).json()["count"] == 0
    statuses = {o["id"]: o["payment_status"] for o in c.get("/orders", headers=H(s)).json()}
    assert statuses[cod["id"]] == "unpaid"                          # cash on delivery is not touched
    assert sorted(x for x in statuses.values() if x == "paid") == ["paid", "paid"]
    # the receipt is still on the orders it paid
    assert all(o["has_proof"] for o in c.get("/orders", headers=H(s)).json() if o["payment_status"] == "paid")


def test_the_subscription_accounts_come_from_the_server_not_the_page(monkeypatch):
    """KENZ-SUBSCRIBE: what a merchant transfers to is the platform's own account, and an unset one says
    so instead of showing a number that belongs to nobody. KENZ-SETTLE-ACCOUNT: those numbers live in the
    owner panel now, not in the code."""
    import settlement as settle
    from db import SessionLocal
    import models as m
    for k in ("PLATFORM_WHATSAPP", "PLATFORM_INSTAPAY", "PLATFORM_VODAFONE"):
        monkeypatch.delenv(k, raising=False)
    db = SessionLocal()
    try:
        for key in (settle.PAY_INSTAPAY, settle.PAY_VODAFONE, settle.PAY_WHATSAPP):
            row = db.get(m.PlatformSetting, key)
            if row:
                db.delete(row)
        db.commit()
    finally:
        db.close()
    d = c.get("/platform/subscribe").json()
    assert d["prices"] == {"pro": 199, "business": 399}
    # nothing is set yet: the page is told so, and no number comes out of the code
    assert d["whatsapp"] == "" and d["instapay"] == "" and d["vodafone"] == ""
    db = SessionLocal()
    try:
        settle.set_pay_accounts(db, "kenz@instapay", "01011112222", "201000000000")
    finally:
        db.close()
    d = c.get("/platform/subscribe").json()
    assert d["whatsapp"] == "201000000000" and d["instapay"] == "kenz@instapay" and d["vodafone"] == "01011112222"
    assert "email" not in d and "owner" not in d      # nothing about anyone leaks out of it
