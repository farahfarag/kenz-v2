"""KENZ-ORDER-CHAT: one thread per order between the buyer and the store's owner, nobody else.
KENZ-COMMISSION-DUE: confirming the money is the moment the 5% becomes owed, and each store sees its
own commission and no other store's."""
import os, tempfile
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
from fastapi.testclient import TestClient
from main import app

c = TestClient(app)
H = lambda t: {"Authorization": f"Bearer {t}"}
SHOT = "data:image/jpeg;base64,/9j/4AAQSkZJRg=="
INFO = {"customer_name": "Sara", "customer_phone": "01000000", "address": "Cairo 12 Nile St", "governorate": "القاهرة"}


def reg(email, role):
    return c.post("/auth/register", json={"email": email, "password": "secret1", "role": role, "name": email}).json()["token"]


def shop(slug):
    s = reg(f"{slug}-s@x.com", "seller"); b = reg(f"{slug}-b@x.com", "buyer")
    c.post("/store", json={"name": f"متجر {slug}", "slug": slug}, headers=H(s))
    p = c.post("/products", json={"name": f"منتج {slug}", "price": 200, "cost": 90, "quantity": 10}, headers=H(s)).json()
    return s, b, p


def order(s, b, p, method="instapay", proof=SHOT):
    c.put("/store", json={"name": "x", "payment_methods": ["cod", "instapay"], "instapay": "s@instapay"}, headers=H(s))
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    body = {**INFO, "payment_method": method}
    if proof:
        body["proof_image"] = proof
    return c.post("/checkout", json=body, headers=H(b)).json()["orders"][0]


def test_the_buyer_and_the_store_talk_on_the_order():
    s, b, p = shop("chat-a")
    o = order(s, b, p)
    r = c.post(f"/orders/{o['id']}/messages", json={"body": "اللون متاح؟"}, headers=H(b))
    assert r.status_code == 201 and r.json()["role"] == "buyer"
    r = c.post(f"/orders/{o['id']}/messages", json={"body": "أيوه، متاح"}, headers=H(s))
    assert r.status_code == 201 and r.json()["role"] == "seller"
    seen_by_buyer = c.get(f"/orders/{o['id']}/messages", headers=H(b)).json()
    assert [m["body"] for m in seen_by_buyer["messages"]] == ["اللون متاح؟", "أيوه، متاح"]
    assert [m["mine"] for m in seen_by_buyer["messages"]] == [True, False]
    seen_by_seller = c.get(f"/orders/{o['id']}/messages", headers=H(s)).json()
    assert [m["mine"] for m in seen_by_seller["messages"]] == [False, True]


def test_nobody_else_can_read_or_write_the_thread():
    s, b, p = shop("chat-b")
    o = order(s, b, p)
    other_s = reg("chat-b-other-s@x.com", "seller"); other_b = reg("chat-b-other-b@x.com", "buyer")
    c.post("/store", json={"name": "متجر تاني", "slug": "chat-b-other"}, headers=H(other_s))
    for tok in (other_s, other_b):
        assert c.get(f"/orders/{o['id']}/messages", headers=H(tok)).status_code == 404
        assert c.post(f"/orders/{o['id']}/messages", json={"body": "hi"}, headers=H(tok)).status_code == 404
    assert c.get(f"/orders/{o['id']}/messages").status_code in (401, 403)


def test_an_empty_message_is_refused():
    s, b, p = shop("chat-c")
    o = order(s, b, p)
    assert c.post(f"/orders/{o['id']}/messages", json={"body": "   "}, headers=H(b)).status_code == 422


def test_confirming_the_money_is_when_the_five_percent_is_owed():
    s, b, p = shop("chat-d")
    o = order(s, b, p, proof="")
    assert o["payment_status"] == "transfer_pending"
    mine = c.get("/commission/mine", headers=H(s)).json()
    row = next(r for r in mine["rows"] if r["order_id"] == o["id"])
    assert row["confirmed"] is False and mine["due"] == 0.0        # recorded, not owed yet
    c.patch(f"/orders/{o['id']}/payment", json={"status": "paid"}, headers=H(s))
    mine = c.get("/commission/mine", headers=H(s)).json()
    row = next(r for r in mine["rows"] if r["order_id"] == o["id"])
    assert row["confirmed"] is True and row["commission"] == 10.0 and mine["due"] == 10.0   # 5% of 200
    one = next(x for x in c.get("/orders", headers=H(s)).json() if x["id"] == o["id"])
    assert one["commission_amount"] == 10.0 and one["commission_at"] != ""


def test_a_store_sees_only_its_own_commission():
    s1, b1, p1 = shop("chat-e1")
    s2, b2, p2 = shop("chat-e2")
    o1 = order(s1, b1, p1, proof="")
    order(s2, b2, p2, proof="")
    c.patch(f"/orders/{o1['id']}/payment", json={"status": "paid"}, headers=H(s1))
    mine = c.get("/commission/mine", headers=H(s1)).json()
    assert [r["order_id"] for r in mine["rows"]] == [o1["id"]]
    assert mine["total"] == 10.0 and mine["due"] == 10.0
    assert all(r["order_id"] != o1["id"] for r in c.get("/commission/mine", headers=H(s2)).json()["rows"])
