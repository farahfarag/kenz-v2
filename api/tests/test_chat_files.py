"""KENZ-CHAT-FILES: a picture, a voice note or a short video in an order thread.

Every check talks to the API directly, so nothing here depends on a button being on screen. The rule
being protected is the same one the text thread already has: only the buyer on that order and the
store's own people may send or read, the bytes are only reachable through that check, and the server
decides what is too big rather than trusting the page.
"""
import os, tempfile
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
from fastapi.testclient import TestClient
from main import app

c = TestClient(app)
H = lambda t: {"Authorization": f"Bearer {t}"}
_seq = 0
P = ""

IMG = "data:image/jpeg;base64," + "A" * 2000
VOICE = "data:audio/webm;base64," + "A" * 2000
VIDEO = "data:video/webm;base64," + "A" * 2000
BIG = "data:image/jpeg;base64," + "A" * 1_300_000


def begin():
    global _seq, P
    _seq += 1
    P = f"cf{_seq}"


def em(x):
    return f"{P}-{x}"


def reg(email, role="seller"):
    r = c.post("/auth/register", json={"email": em(email), "password": "secret1", "role": role, "name": em(email)})
    assert r.status_code == 201, r.text
    return r.json()["token"]


def shop():
    """A store with one product, and a buyer who orders it. Returns (seller, buyer, order_id)."""
    s = reg("s@x.com")
    assert c.post("/store", json={"name": "Kenz Shop", "slug": f"kenz-{P}"}, headers=H(s)).status_code == 201
    p = c.post("/products", json={"name": "Dress", "price": 500, "quantity": 5, "category": "dresses"}, headers=H(s))
    assert p.status_code == 201, p.text
    b = reg("b@x.com", role="buyer")
    assert c.post("/cart", json={"product_id": p.json()["id"], "quantity": 1}, headers=H(b)).status_code == 201
    r = c.post("/checkout", json={"customer_name": "Mona", "customer_phone": "01000000000",
                                  "address": "12 El Nogoom street", "governorate": "القاهرة",
                                  "payment_method": "cod"}, headers=H(b))
    assert r.status_code == 201, r.text
    return s, b, r.json()["orders"][0]["id"]


def test_a_photo_and_a_voice_note_go_through_and_come_back():
    begin()
    s, b, oid = shop()
    r = c.post(f"/orders/{oid}/messages", json={"kind": "image", "file": IMG}, headers=H(b))
    assert r.status_code == 201, r.text
    assert r.json()["kind"] == "image" and r.json()["has_file"] is True
    mid = r.json()["id"]
    assert c.post(f"/orders/{oid}/messages", json={"kind": "voice", "file": VOICE}, headers=H(s)).status_code == 201

    th = c.get(f"/orders/{oid}/messages", headers=H(s)).json()
    assert [m["kind"] for m in th["messages"]] == ["image", "voice"]
    assert all(m["has_file"] for m in th["messages"])
    # the bytes are not in the list; they come out of the guarded route
    got = c.get(f"/orders/{oid}/messages/{mid}/file", headers=H(s))
    assert got.status_code == 200 and got.json()["file"] == IMG
    assert c.get(f"/orders/{oid}/messages/{mid}/file", headers=H(b)).status_code == 200


def test_a_stranger_cannot_read_the_bytes():
    begin()
    s, b, oid = shop()
    mid = c.post(f"/orders/{oid}/messages", json={"kind": "image", "file": IMG}, headers=H(b)).json()["id"]
    stranger = reg("n@x.com", role="buyer")
    assert c.get(f"/orders/{oid}/messages", headers=H(stranger)).status_code == 404
    assert c.get(f"/orders/{oid}/messages/{mid}/file", headers=H(stranger)).status_code == 404
    assert c.get(f"/orders/{oid}/messages/{mid}/file").status_code == 401


def test_the_wrong_kind_or_a_huge_file_is_refused():
    begin()
    s, b, oid = shop()
    # a picture that claims to be a voice note
    assert c.post(f"/orders/{oid}/messages", json={"kind": "voice", "file": IMG}, headers=H(b)).status_code == 422
    # an unknown kind
    assert c.post(f"/orders/{oid}/messages", json={"kind": "pdf", "file": IMG}, headers=H(b)).status_code == 422
    # bigger than the photo cap
    assert c.post(f"/orders/{oid}/messages", json={"kind": "image", "file": BIG}, headers=H(b)).status_code == 413
    # a text message still needs words
    assert c.post(f"/orders/{oid}/messages", json={"kind": "text", "body": "   "}, headers=H(b)).status_code == 422


def test_the_inbox_row_says_what_the_file_is():
    begin()
    s, b, oid = shop()
    c.post(f"/orders/{oid}/messages", json={"kind": "text", "body": "hello"}, headers=H(b))
    c.post(f"/orders/{oid}/messages", json={"kind": "video", "file": VIDEO}, headers=H(b))
    rows = c.get("/chats", headers=H(s)).json()
    assert len(rows) == 1 and rows[0]["order_id"] == oid
    assert rows[0]["last_kind"] == "video"
    assert rows[0]["unread"] == 2          # both are from the buyer and neither has been read
    c.post(f"/orders/{oid}/read", headers=H(s))
    assert c.get("/chats", headers=H(s)).json()[0]["unread"] == 0
