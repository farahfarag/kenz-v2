import os, tempfile
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
from fastapi.testclient import TestClient
import db as _db
from sqlalchemy import event


# KENZ-DELETE-FK: the live database is Postgres, which enforces foreign keys. SQLite does not unless
# asked, so without this the suite would pass while the live delete failed with a foreign key error.
@event.listens_for(_db.engine, "connect")
def _fk_on(c, r):
    c.execute("PRAGMA foreign_keys=ON")


from main import app

c = TestClient(app)
H = lambda t: {"Authorization": f"Bearer {t}"}


def reg(email, role):
    return c.post("/auth/register", json={"email": email, "password": "secret1", "role": role, "name": email}).json()["token"]


def test_delete_order_end_to_end():
    s1 = reg("d1@x.com", "seller"); s2 = reg("d2@x.com", "seller"); b = reg("db@x.com", "buyer")
    c.post("/store", json={"name": "A", "slug": "da", "description": ""}, headers=H(s1))
    c.post("/store", json={"name": "B", "slug": "db", "description": ""}, headers=H(s2))
    p = c.post("/products", json={"name": "Shirt", "price": 100, "cost": 60, "quantity": 10, "min_quantity": 2}, headers=H(s1)).json()
    o = c.post("/orders/manual", json={"customer_name": "Mona", "source": "instagram",
                                      "items": [{"product_id": p["id"], "quantity": 3}]}, headers=H(s1)).json()
    oid = o["id"]
    assert c.get("/products", headers=H(s1)).json()[0]["quantity"] == 7
    before = c.get("/summary", headers=H(s1)).json()
    assert before["sales"] == 300 and before["orders"] == 1

    # a customer cannot delete it
    assert c.delete(f"/orders/{oid}", headers=H(b)).status_code == 403
    # another store cannot delete it
    assert c.delete(f"/orders/{oid}", headers=H(s2)).status_code == 404
    # no token at all
    assert c.delete(f"/orders/{oid}").status_code == 401

    r = c.delete(f"/orders/{oid}", headers=H(s1))
    assert r.status_code == 200 and r.json()["restocked"] == 3
    # gone everywhere
    assert c.get("/orders", headers=H(s1)).json() == []
    assert c.get(f"/orders/{oid}/invoice", headers=H(s1)).status_code == 404
    after = c.get("/summary", headers=H(s1)).json()
    assert after["sales"] == 0 and after["orders"] == 0 and after["net_profit"] == 0
    # stock came back
    assert c.get("/products", headers=H(s1)).json()[0]["quantity"] == 10
    # deleting twice is a 404, not a second restock
    assert c.delete(f"/orders/{oid}", headers=H(s1)).status_code == 404
    assert c.get("/products", headers=H(s1)).json()[0]["quantity"] == 10


def test_delete_canceled_order_does_not_restock_twice():
    s = reg("d3@x.com", "seller")
    c.post("/store", json={"name": "C", "slug": "dc", "description": ""}, headers=H(s))
    p = c.post("/products", json={"name": "Ring", "price": 50, "cost": 20, "quantity": 5}, headers=H(s)).json()
    o = c.post("/orders/manual", json={"customer_name": "Sara", "source": "other",
                                      "items": [{"product_id": p["id"], "quantity": 2}]}, headers=H(s)).json()
    assert c.get("/products", headers=H(s)).json()[0]["quantity"] == 3
    assert c.patch(f"/orders/{o['id']}/status", json={"status": "canceled"}, headers=H(s)).status_code == 200
    assert c.get("/products", headers=H(s)).json()[0]["quantity"] == 5
    r = c.delete(f"/orders/{o['id']}", headers=H(s))
    assert r.status_code == 200 and r.json()["restocked"] == 0
    assert c.get("/products", headers=H(s)).json()[0]["quantity"] == 5


def test_buyer_order_disappears_from_their_own_list():
    s = reg("d4@x.com", "seller"); b = reg("db2@x.com", "buyer")
    c.post("/store", json={"name": "D", "slug": "dd", "description": ""}, headers=H(s))
    p = c.post("/products", json={"name": "Bag", "price": 200, "cost": 90, "quantity": 4}, headers=H(s)).json()
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    co = c.post("/checkout", json={"customer_name": "Nour", "customer_phone": "01000000000", "address": "Cairo 12 Nile St", "governorate": "القاهرة"}, headers=H(b))
    oid = co.json()["orders"][0]["id"]
    assert len(c.get("/my-orders", headers=H(b)).json()) == 1
    assert c.delete(f"/orders/{oid}", headers=H(s)).status_code == 200
    assert c.get("/my-orders", headers=H(b)).json() == []
    assert c.get("/products", headers=H(s)).json()[0]["quantity"] == 4
