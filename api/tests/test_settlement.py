"""KENZ-SETTLEMENT + KENZ-OWNER-GATE: three settlement points a month, a merchant stopped only until
the money is confirmed, and a panel nobody reaches without the owner's password."""
import os, tempfile
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
os.environ["PLATFORM_OWNER_EMAILS"] = "owner@kenzpanel.com,owner2@kenzpanel.com"
from datetime import date, datetime, timedelta
from fastapi.testclient import TestClient
from main import app
from db import SessionLocal
import models as m
import settlement as settle
import ownerpanel

c = TestClient(app)
H = lambda t, k=None: {"Authorization": f"Bearer {t}", **({"X-Kenz-Key": k} if k else {})}
INFO = {"customer_name": "Sara", "customer_phone": "01000000", "address": "Cairo 12 Nile St", "governorate": "القاهرة"}


def reg(email, role):
    return c.post("/auth/register", json={"email": email, "password": "secret1", "role": role, "name": email}).json()["token"]


def shop(slug):
    s = reg(f"{slug}-s@x.com", "seller"); b = reg(f"{slug}-b@x.com", "buyer")
    c.post("/store", json={"name": f"متجر {slug}", "slug": slug}, headers=H(s))
    p = c.post("/products", json={"name": f"منتج {slug}", "price": 1000, "cost": 400, "quantity": 10}, headers=H(s)).json()
    return s, b, p


def paid_order(s, b, p):
    c.put("/store", json={"name": "x", "payment_methods": ["cod"], "instapay": ""}, headers=H(s))
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    o = c.post("/checkout", json={**INFO, "payment_method": "cod"}, headers=H(b)).json()["orders"][0]
    c.patch(f"/orders/{o['id']}/payment", json={"status": "paid"}, headers=H(s))
    return o


def owner_token():
    r = c.post("/auth/register", json={"email": "owner@kenzpanel.com", "password": "secret1",
                                      "role": "seller", "name": "owner"}).json()
    if "token" not in r:                       # the panel tests share one database
        r = c.post("/auth/login", json={"email": "owner@kenzpanel.com", "password": "secret1"}).json()
    return r["token"]


PANEL_PW = "kenz-panel-1"


def force_password(pw: str = PANEL_PW):
    """The panel password is one setting for the whole platform, so a test puts it where it needs it."""
    db = SessionLocal()
    try:
        row = db.get(m.PlatformSetting, "owner.password")
        if row:
            row.value = ownerpanel.hash_password(pw)
        else:
            db.add(m.PlatformSetting(key="owner.password", value=ownerpanel.hash_password(pw)))
        db.commit()
    finally:
        db.close()


def unlocked():
    os.environ["PLATFORM_OWNER_EMAILS"] = "owner@kenzpanel.com,owner2@kenzpanel.com"  # read per request
    t = owner_token()
    c.post("/store", json={"name": "متجر المالكة", "slug": "owner-shop"}, headers=H(t))  # 409 after the first time
    force_password()
    r = c.post("/platform/gate/open", json={"password": PANEL_PW}, headers=H(t))
    assert r.status_code == 200, r.text
    return t, r.json()["key"]


def test_the_panel_is_closed_until_the_password_is_set_and_entered():
    os.environ["PLATFORM_OWNER_EMAILS"] = "owner@kenzpanel.com,owner2@kenzpanel.com"
    t = reg("owner2@kenzpanel.com", "seller")
    c.post("/store", json={"name": "متجر ٢", "slug": "owner-shop-2"}, headers=H(t))
    db = SessionLocal()
    try:
        row = db.get(m.PlatformSetting, "owner.password")
        if row:
            db.delete(row); db.commit()
    finally:
        db.close()
    assert c.get("/platform/stores", headers=H(t)).status_code == 404      # no password set yet
    assert c.get("/platform/gate", headers=H(t)).json() == {"set": False}
    key = c.post("/platform/gate/set", json={"password": "kenz-panel-2"}, headers=H(t)).json()["key"]
    assert c.get("/platform/stores", headers=H(t)).status_code == 404      # set, but not entered
    assert c.get("/platform/stores", headers=H(t, key)).status_code == 200
    assert c.post("/platform/gate/open", json={"password": "wrong-one"}, headers=H(t)).status_code == 403
    assert c.post("/platform/gate/open", json={"password": "kenz-panel-2"}, headers=H(t)).status_code == 200


def test_a_seller_never_reaches_the_panel():
    os.environ["PLATFORM_OWNER_EMAILS"] = "owner@kenzpanel.com,owner2@kenzpanel.com"
    s, _, _ = shop("gate-a")
    assert c.get("/platform/stores", headers=H(s)).status_code == 404
    assert c.get("/platform/summary", headers=H(s, "1.9999999999.x")).status_code == 404
    assert c.get("/platform/settlements", headers=H(s)).status_code == 404
    assert c.post("/platform/gate/set", json={"password": "let-me-in"}, headers=H(s)).status_code == 404


def test_changing_the_password_kills_the_old_key():
    t, key = unlocked()
    r = c.post("/platform/gate/set", json={"password": "kenz-panel-3", "current": PANEL_PW}, headers=H(t))
    assert r.status_code == 200
    assert c.get("/platform/stores", headers=H(t, key)).status_code == 404     # the old key is dead
    assert c.get("/platform/stores", headers=H(t, r.json()["key"])).status_code == 200
    force_password()                                                          # back to the shared one


def test_the_commission_is_recorded_on_the_order_and_settles_at_the_merchants_days():
    s, b, p = shop("settle-a")
    o = paid_order(s, b, p)
    mine = c.get("/settlements/mine", headers=H(s)).json()
    assert mine["days"] == "10,20,last"           # the sensible default until the merchant changes it
    assert mine["today"] == 50 and mine["owed"] == 0 and mine["blocked"] is False
    assert mine["next_due_at"] and mine["points"] == []   # nothing is due before the first point
    r = c.post("/settlements/days", json={"days": "5,15,25"}, headers=H(s)).json()
    assert r["days"] == "5,15,25"


def test_a_point_that_went_unpaid_stops_new_orders_until_the_money_is_confirmed():
    s, b, p = shop("settle-b")
    paid_order(s, b, p)
    db = SessionLocal()
    try:
        store = db.query(m.Store).filter(m.Store.slug == "settle-b").one()
        db.add(m.Settlement(store_id=store.id, period_start=datetime.utcnow() - timedelta(days=3),
                            period_end=datetime.utcnow() - timedelta(days=1),
                            due_at=date.today() - timedelta(days=1), amount=50, orders_count=1, status="due"))
        db.commit()
    finally:
        db.close()
    mine = c.get("/settlements/mine", headers=H(s)).json()
    assert mine["blocked"] is True and mine["owed"] == 50 and mine["points"][0]["status"] == "due"
    assert c.get("/public/stores/settle-b").json()["orders_paused"] is True
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    assert c.post("/checkout", json={**INFO, "payment_method": "cod"}, headers=H(b)).status_code == 422
    sid = mine["points"][0]["id"]
    assert c.post(f"/settlements/{sid}/claim", headers=H(s)).json()["settlement"]["status"] == "claimed"
    assert c.get("/settlements/mine", headers=H(s)).json()["blocked"] is True     # still, until she confirms
    t, key = unlocked()
    rp = c.post(f"/platform/settlements/{sid}/paid", headers=H(t, key))
    assert rp.status_code == 200 and rp.json()["store"]["blocked"] is False
    assert c.get("/public/stores/settle-b").json()["orders_paused"] is False
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    assert c.post("/checkout", json={**INFO, "payment_method": "cod"}, headers=H(b)).status_code == 201


def test_the_owner_sees_every_merchant_owed_and_paid_and_the_receipt():
    s, b, p = shop("settle-c")
    o = paid_order(s, b, p)
    t, key = unlocked()
    stores = c.get("/platform/stores", headers=H(t, key)).json()["stores"]
    row = [x for x in stores if x["slug"] == "settle-c"][0]
    assert row["owed"] == 0 and row["paid"] == 0 and row["days"] == "10,20,last"
    rows = c.get("/platform/summary", headers=H(t, key)).json()["rows"]
    mine = [x for x in rows if x["id"] == o["id"]][0]
    assert mine["goods"] == 1000 and mine["commission"] == 50 and mine["has_proof"] is False
    assert c.get(f"/platform/orders/{o['id']}/proof", headers=H(t, key)).status_code == 200


def test_a_receipt_on_the_order_is_readable_by_the_owner_one_order_at_a_time():
    s, b, p = shop("settle-d")
    c.put("/store", json={"name": "x", "payment_methods": ["instapay"], "instapay": "s@instapay"}, headers=H(s))
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    shot = "data:image/jpeg;base64,/9j/4AAQSkZJRg=="
    o = c.post("/checkout", json={**INFO, "payment_method": "instapay", "proof_image": shot}, headers=H(b)).json()["orders"][0]
    t, key = unlocked()
    got = c.get(f"/platform/orders/{o['id']}/proof", headers=H(t, key)).json()
    assert got["image"] == shot


def test_the_demo_shops_are_never_settled_and_never_stopped():
    s, b, p = shop("settle-e")
    paid_order(s, b, p)
    db = SessionLocal()
    try:
        store = db.query(m.Store).filter(m.Store.slug == "settle-e").one()
        store.slug = "kenz-demo-settle-e"
        db.commit()
        db.add(m.Settlement(store_id=store.id, period_start=datetime.utcnow(), period_end=datetime.utcnow(),
                            due_at=date.today(), amount=10, status="due"))
        db.commit()
        assert settle.blocked(db, store.id) is False
        assert settle.sync_store(db, store) == []
    finally:
        db.close()


def test_an_unconfirmed_order_is_recorded_but_not_counted_or_settled():
    """The 5% becomes owed when the money on the order is confirmed, not when the order is placed."""
    s, b, p = shop("settle-f")
    c.put("/store", json={"name": "x", "payment_methods": ["instapay"], "instapay": "0100"}, headers=H(s))
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    o = c.post("/checkout", json={**INFO, "payment_method": "instapay"}, headers=H(b)).json()["orders"][0]
    mine = c.get("/settlements/mine", headers=H(s)).json()
    assert mine["today"] == 0 and mine["owed"] == 0 and mine["blocked"] is False
    t, key = unlocked()
    row = [r for r in c.get("/platform/summary", headers=H(t, key)).json()["rows"] if r["id"] == o["id"]][0]
    assert row["commission"] == 50 and row["confirmed"] is False and row["counted"] is True
    c.patch(f"/orders/{o['id']}/payment", json={"status": "paid"}, headers=H(s))
    mine = c.get("/settlements/mine", headers=H(s)).json()
    assert mine["today"] == 50 and mine["owed"] == 0     # owed from now, collected at the next point
