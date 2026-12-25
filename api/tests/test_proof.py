"""KENZ-PROOF + KENZ-ORDER-STATUS: the transfer receipt on a deposit order, and the moment a status changed."""
import os, tempfile
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
from fastapi.testclient import TestClient
from main import app

c = TestClient(app)
H = lambda t: {"Authorization": f"Bearer {t}"}
IMG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwcJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPDs0NDP/wAALCAABAAEBAREA/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AJQA/9k="
INFO = {"customer_name": "Mai", "customer_phone": "01011112222", "address": "Cairo 12 Nile St", "governorate": "القاهرة"}
_n = [0]


def reg(email, role):
    return c.post("/auth/register", json={"email": email, "password": "secret1", "role": role, "name": email}).json()["token"]


def shop():
    """A fresh seller with one product, and a deposit account the buyer can transfer to."""
    _n[0] += 1
    tag = f"t{_n[0]}"
    s = reg(f"proof-s-{tag}@x.com", "seller")
    c.post("/store", json={"name": "Nour", "slug": f"proof-{tag}"}, headers=H(s))
    c.put("/store", json={"name": "Nour", "payment_methods": ["cod", "deposit"], "deposit_info": "InstaPay 0100000000"}, headers=H(s))
    p = c.post("/products", json={"name": "Jacket", "price": 1000, "quantity": 5}, headers=H(s)).json()
    return s, p


def buyer():
    _n[0] += 1
    return reg(f"proof-b-{_n[0]}@x.com", "buyer")


def test_the_receipt_reaches_the_seller_and_not_the_whole_world():
    s, p = shop()
    b = buyer()
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    o = c.post("/checkout", json={**INFO, "payment_method": "deposit", "proof_image": IMG}, headers=H(b)).json()["orders"][0]
    assert o["has_proof"] is True and "payment_proof" not in o   # the buyer's own reply carries the flag only
    mine = c.get("/my-orders", headers=H(b)).json()[0]
    assert mine["has_proof"] is True and "payment_proof" not in mine
    row = c.get("/orders", headers=H(s)).json()[0]
    assert row["payment_proof"] == IMG and row["store_name"] == "Nour"


def test_a_receipt_belongs_to_a_transfer_only():
    s, p = shop()
    b = buyer()
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    o = c.post("/checkout", json={**INFO, "payment_method": "cod", "proof_image": IMG}, headers=H(b)).json()["orders"][0]
    assert o["has_proof"] is False
    assert c.get("/orders", headers=H(s)).json()[0]["payment_proof"] == ""


def test_a_file_that_is_not_an_image_is_refused():
    s, p = shop()
    b = buyer()
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    r = c.post("/checkout", json={**INFO, "payment_method": "deposit", "proof_image": "not-an-image"}, headers=H(b))
    assert r.status_code == 422
    assert c.get("/orders", headers=H(s)).json() == []   # nothing was created


def test_a_status_change_is_stamped_for_the_customer():
    s, p = shop()
    b = buyer()
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    o = c.post("/checkout", json={**INFO, "payment_method": "cod"}, headers=H(b)).json()["orders"][0]
    before = o["status_updated_at"]
    shipped = c.patch(f"/orders/{o['id']}/status", json={"status": "shipped"}, headers=H(s)).json()
    assert shipped["status"] == "shipped" and shipped["status_updated_at"] >= before
    # the same status twice does not move the stamp: the customer hears about a real change only
    same = c.patch(f"/orders/{o['id']}/status", json={"status": "shipped"}, headers=H(s)).json()
    assert same["status_updated_at"] == shipped["status_updated_at"]


def test_the_optional_note_is_saved_and_shown():
    s, p = shop()
    b = buyer()
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    o = c.post("/checkout", json={**INFO, "payment_method": "cod", "note": "  مقاس L لو سمحتي  "}, headers=H(b)).json()["orders"][0]
    assert o["note"] == "مقاس L لو سمحتي"          # trimmed, and the buyer sees their own note back
    assert c.get("/my-orders", headers=H(b)).json()[0]["note"] == "مقاس L لو سمحتي"
    assert c.get("/orders", headers=H(s)).json()[0]["note"] == "مقاس L لو سمحتي"
    # it is optional: an order with no note is fine, and nothing breaks
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    plain = c.post("/checkout", json={**INFO, "payment_method": "cod"}, headers=H(b)).json()["orders"][0]
    assert plain["note"] == ""
