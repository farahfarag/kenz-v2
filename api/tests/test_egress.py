"""KENZ-EGRESS: a product photo is a data URL inside its row, so a listing that selects the row pulls
the whole picture out of the database - megabytes of transfer to build a few kilobytes of JSON. On a
database with a monthly transfer allowance that is what made the site stop. These tests pin the rule:
a listing asks the database for the picture's signature, never for the picture."""
import os, tempfile
os.environ.setdefault("DATABASE_URL", "sqlite:///" + tempfile.mktemp(suffix=".db"))
from fastapi.testclient import TestClient
from sqlalchemy import select
import main
from main import app

c = TestClient(app)
H = lambda t: {"Authorization": f"Bearer {t}"}
BIG = "data:image/jpeg;base64," + "QUJD" * 30000        # ~120 KB of base64 in the row


def reg(email, role):
    return c.post("/auth/register", json={"email": email, "password": "secret1", "role": role,
                                          "name": email}).json()["token"]


def test_a_listing_asks_for_the_picture_signature_not_the_picture():
    cols = list(select(*main.LIGHT_COLS).selected_columns)
    assert main.m.Product.image_url not in cols, "the picture column is selected again"
    text = " ".join(str(x).lower() for x in cols)
    assert "length(" in text and "substr(" in text, "no cheap signature for the picture"


def test_a_product_with_a_big_photo_lists_as_a_link_and_the_link_serves_the_photo():
    s = reg("egress-seller@x.com", "seller")
    assert c.post("/store", json={"name": "صور", "slug": "egress-shop"}, headers=H(s)).status_code == 201
    p = c.post("/products", json={"name": "بوكس", "price": 100, "quantity": 3, "image_url": BIG},
               headers=H(s)).json()

    body = c.get("/products", headers=H(s))
    row = [x for x in body.json() if x["id"] == p["id"]][0]
    assert row["image_url"].startswith("/public/img/p/"), row["image_url"]
    assert len(body.content) < 4000, "the listing carried the photo"

    market = [x for x in c.get("/public/products").json() if x["id"] == p["id"]][0]
    assert market["image_url"].startswith("/public/img/p/")
    assert "cost" not in market and "low_stock" not in market and "min_quantity" not in market

    got = c.get(row["image_url"])
    assert got.status_code == 200 and got.headers["content-type"].startswith("image/")
    assert len(got.content) == 90000 and "immutable" in got.headers.get("cache-control", "")

    b = reg("egress-buyer@x.com", "buyer")
    cart = c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b)).json()
    assert cart["items"][0]["image_url"] == row["image_url"]


def test_the_photo_link_changes_when_the_photo_changes():
    s = reg("egress-seller2@x.com", "seller")
    c.post("/store", json={"name": "تاني", "slug": "egress-shop-2"}, headers=H(s))
    p = c.post("/products", json={"name": "كرسي", "price": 10, "quantity": 1, "image_url": BIG},
               headers=H(s)).json()
    first = [x for x in c.get("/products", headers=H(s)).json() if x["id"] == p["id"]][0]["image_url"]
    other = "data:image/png;base64," + "QUJD" * 30000 + "RA=="
    c.put(f"/products/{p['id']}", json={"name": "كرسي", "price": 10, "quantity": 1, "image_url": other},
          headers=H(s))
    second = [x for x in c.get("/products", headers=H(s)).json() if x["id"] == p["id"]][0]["image_url"]
    assert first != second, "a new photo must get a new link, or the browser keeps the old one"
    assert second.split("?v=")[1] and len(second.split("?v=")[1]) == 10
    assert len(c.get(second).content) == 90001, "the new link must serve the new photo"
