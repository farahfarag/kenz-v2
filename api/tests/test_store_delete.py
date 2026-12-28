"""KENZ-STORE-DELETE / KENZ-ITEM-NAME / KENZ-HEALTH: the three server-side fixes of round 34.

A seller can now remove her own store from her settings, an order line still reads as its product
after that product is deleted, and the API's health page says Kenz.
"""
import os, tempfile
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
from fastapi.testclient import TestClient
import db as _db
from sqlalchemy import event


# the live database is Postgres, which enforces foreign keys; SQLite needs asking, or a delete that
# fails live would pass here
@event.listens_for(_db.engine, "connect")
def _fk_on(c, r):
    c.execute("PRAGMA foreign_keys=ON")


from main import app
import pytest

c = TestClient(app)


# KENZ-UNDO: deleting a store writes a copy first. This file is not about the copies, and the suite
# shares one database, so the snapshots it makes are cleared on the way out - test_undo counts them.
@pytest.fixture(autouse=True, scope="module")
def _leave_no_snapshots():
    yield
    from db import SessionLocal
    import models as m
    d = SessionLocal()
    try:
        for row in d.query(m.MarketSnapshot).all():
            d.delete(row)
        d.commit()
    finally:
        d.close()
H = lambda t: {"Authorization": f"Bearer {t}"}


def reg(email, role):
    return c.post("/auth/register", json={"email": email, "password": "secret1", "role": role, "name": email}).json()["token"]


def test_health_says_kenz():
    body = c.get("/health").json()
    assert body["status"] == "ok"
    assert body["app"] == "Kenz"


def test_order_line_keeps_the_product_name_after_the_product_is_deleted():
    s = reg("n1@x.com", "seller")
    c.post("/store", json={"name": "Nour", "slug": "nour-name", "description": ""}, headers=H(s))
    p = c.post("/products", json={"name": "حقيبة جلد", "price": 300, "cost": 180, "quantity": 4, "min_quantity": 1},
               headers=H(s)).json()
    o = c.post("/orders/manual", json={"customer_name": "Mona", "source": "instagram",
                                      "items": [{"product_id": p["id"], "quantity": 1}]}, headers=H(s)).json()
    # the name is on the line from the start
    line = c.get("/orders", headers=H(s)).json()[0]["items"][0]
    assert line["name"] == "حقيبة جلد"
    # deleting the product only marks it inactive, and the old order still reads its name
    assert c.delete(f"/products/{p['id']}", headers=H(s)).status_code == 204
    again = c.get("/orders", headers=H(s)).json()
    assert again[0]["id"] == o["id"]
    assert again[0]["items"][0]["name"] == "حقيبة جلد"


def test_a_seller_deletes_her_own_store_and_keeps_her_account():
    s = reg("sd1@x.com", "seller")
    b = reg("sdb@x.com", "buyer")
    c.post("/store", json={"name": "Roma", "slug": "roma-del", "description": ""}, headers=H(s))
    p = c.post("/products", json={"name": "Dress", "price": 500, "cost": 300, "quantity": 5, "min_quantity": 1},
               headers=H(s)).json()
    c.post("/orders/manual", json={"customer_name": "Sara", "source": "whatsapp",
                                   "items": [{"product_id": p["id"], "quantity": 2}]}, headers=H(s))
    c.post("/coupons", json={"code": "KENZ10", "percent": 10}, headers=H(s))

    # the word has to be the store's own name
    assert c.request("DELETE", "/store", json={"confirm": "Romaa"}, headers=H(s)).status_code == 400
    assert c.request("DELETE", "/store", json={"confirm": ""}, headers=H(s)).status_code == 400
    # a buyer owns no store, so there is nothing to delete; no token at all is refused
    assert c.request("DELETE", "/store", json={"confirm": "Roma"}, headers=H(b)).status_code in (403, 404)
    assert c.request("DELETE", "/store", json={"confirm": "Roma"}).status_code == 401

    r = c.request("DELETE", "/store", json={"confirm": "Roma"}, headers=H(s))
    assert r.status_code == 200, r.text
    assert r.json()["deleted"]["stores"] == 1
    # everything that hung off the store is gone: with no store, the seller's own screens say so
    assert c.get("/products", headers=H(s)).status_code in (404, 409)
    assert c.get("/orders", headers=H(s)).status_code in (404, 409)
    assert c.get("/coupons", headers=H(s)).status_code in (404, 409)
    # the account is still there and still a seller, so she can open a new store
    me = c.get("/me", headers=H(s))
    assert me.status_code == 200 and me.json()["role"] == "seller"
    new = c.post("/store", json={"name": "Roma 2", "slug": "roma-again", "description": ""}, headers=H(s))
    assert new.status_code == 201
    # and it is gone from the market
    assert c.get("/public/stores/roma-del").status_code == 404


def test_a_second_seller_store_is_untouched():
    s1 = reg("sd2@x.com", "seller")
    s2 = reg("sd3@x.com", "seller")
    c.post("/store", json={"name": "Keep", "slug": "keep-me", "description": ""}, headers=H(s2))
    c.post("/store", json={"name": "Drop", "slug": "drop-me", "description": ""}, headers=H(s1))
    c.post("/products", json={"name": "Bag", "price": 100, "cost": 50, "quantity": 3, "min_quantity": 1}, headers=H(s2))
    assert c.request("DELETE", "/store", json={"confirm": "Drop"}, headers=H(s1)).status_code == 200
    assert len(c.get("/products", headers=H(s2)).json()) == 1
    assert c.get("/public/stores/keep-me").status_code == 200
