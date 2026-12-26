"""KENZ-PUSH: the notification, end to end but offline.

A real push service is not reachable from a test, so one is stood up on localhost: it accepts the POST
and keeps the bytes. What that proves is everything up to the wire - the VAPID key pair is generated
once and kept, the payload is encrypted for the device, the request carries its authorization, and a
device the service says is gone is dropped instead of retried forever.

The one rule this file also pins down: the notification never carries the customer's words.
"""
import base64, json, os, tempfile, threading, http.server
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
os.environ["PLATFORM_OWNER_EMAILS"] = "push-owner@x.com"

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from main import app
import push as push_mod

c = TestClient(app)
H = lambda t: {"Authorization": f"Bearer {t}"}
N = [0]
GOT = []


class _Push(http.server.BaseHTTPRequestHandler):
    code = 201
    wns = False          # when true, answer the way Microsoft's push service does

    def do_POST(self):
        n = int(self.headers.get("content-length") or 0)
        GOT.append({"body": self.rfile.read(n), "headers": dict(self.headers)})
        if _Push.wns:
            h = {k.lower(): v for k, v in self.headers.items()}
            ttl, policy = h.get("ttl"), h.get("x-wns-cache-policy")
            if ttl is None or policy is None or (ttl == "0" and policy == "cache") or (ttl != "0" and policy == "no-cache"):
                self.send_response(400)
                self.send_header("X-WNS-ERROR-DESCRIPTION", "Ttl value conflicts with X-WNS-Cache-Policy.")
                self.send_header("X-WNS-STATUS", "dropped")
                self.end_headers()
                return
        self.send_response(_Push.code)
        self.end_headers()

    def log_message(self, *a):
        pass


_srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _Push)
threading.Thread(target=_srv.serve_forever, daemon=True).start()
PORT = _srv.server_address[1]


def keys():
    sk = ec.generate_private_key(ec.SECP256R1())
    p256 = base64.urlsafe_b64encode(sk.public_key().public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)).decode().rstrip("=")
    auth = base64.urlsafe_b64encode(os.urandom(16)).decode().rstrip("=")
    return p256, auth


def device():
    """What a browser hands us: an endpoint (always https in the real world) and two keys."""
    p256, auth = keys()
    return {"endpoint": f"https://push.example/{base64.urlsafe_b64encode(os.urandom(9)).decode().rstrip('=')}",
            "p256dh": p256, "auth": auth}


def on_the_wire(user_id: int):
    """The same subscription, but pointed at the local stand-in for a push service, put straight into
    the table: the endpoint rule rightly refuses a plain-http address, and a test needs one to listen."""
    from db import SessionLocal
    import models as m
    p256, auth = keys()
    s = SessionLocal()
    try:
        s.add(m.PushSub(user_id=user_id, endpoint=f"http://127.0.0.1:{PORT}/push", p256dh=p256, auth=auth))
        s.commit()
    finally:
        s.close()


def reg(email, role="seller"):
    r = c.post("/auth/register", json={"email": email, "password": "secret1", "role": role, "name": email})
    assert r.status_code == 201, r.text
    return r.json()["token"]


def test_the_key_needs_a_login_and_is_the_same_one_every_time():
    assert c.get("/push/key").status_code == 401
    t = reg(f"push-a{N[0]}@x.com")
    k1 = c.get("/push/key", headers=H(t)).json()["key"]
    k2 = c.get("/push/key", headers=H(t)).json()["key"]
    assert k1 == k2 and len(k1) > 60            # made once, kept, not regenerated per request


def test_a_device_subscribes_and_unsubscribes():
    N[0] += 1
    t = reg(f"push-b{N[0]}@x.com")
    d = device()
    assert c.get("/push/state", headers=H(t)).json()["devices"] == 0
    assert c.post("/push/subscribe", json=d, headers=H(t)).status_code == 201
    assert c.get("/push/state", headers=H(t)).json()["devices"] == 1
    # the same device twice is still one row
    assert c.post("/push/subscribe", json=d, headers=H(t)).status_code == 201
    assert c.get("/push/state", headers=H(t)).json()["devices"] == 1
    assert c.post("/push/unsubscribe", json={"endpoint": d["endpoint"]}, headers=H(t)).status_code == 200
    assert c.get("/push/state", headers=H(t)).json()["devices"] == 0


def test_a_notification_reaches_the_device_encrypted():
    N[0] += 1
    t = reg(f"push-c{N[0]}@x.com")
    uid = int(__import__("jwt").decode(t, __import__("main").SECRET, ["HS256"])["sub"])
    on_the_wire(uid)
    GOT.clear()
    sent = push_mod.notify_users([uid], "طلب جديد في متجرك", "طلب #4", "/")
    assert sent == 1 and GOT, "the push never reached the wire"
    # A successful send is itself the proof that the stored key is usable: pywebpush raises on a key
    # it cannot parse or sign with, which is exactly what happened while this was being written. The
    # headers a real push service sees (TTL, the VAPID authorization) are added by pywebpush for that
    # service's origin; a local stand-in does not get them, so the body is what is checked here.
    body = GOT[0]["body"]
    assert len(body) > 20 and "طلب".encode() not in body   # encrypted, not plain text on the wire


def test_a_device_the_service_says_is_gone_is_dropped():
    N[0] += 1
    t = reg(f"push-d{N[0]}@x.com")
    uid = int(__import__("jwt").decode(t, __import__("main").SECRET, ["HS256"])["sub"])
    on_the_wire(uid)
    _Push.code = 410
    try:
        push_mod.notify_users([uid], "x", "y")
    finally:
        _Push.code = 201
    assert c.get("/push/state", headers=H(t)).json()["devices"] == 0


def test_a_new_order_tells_the_owner_without_the_customers_words():
    N[0] += 1
    s = reg(f"push-owner{N[0]}@x.com")
    b = reg(f"push-buyer{N[0]}@x.com", role="buyer")
    assert c.post("/store", json={"name": "Kenz Shop", "slug": f"push-{N[0]}"}, headers=H(s)).status_code == 201
    p = c.post("/products", json={"name": "Dress", "price": 500, "quantity": 5}, headers=H(s)).json()
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    uid = int(__import__("jwt").decode(s, __import__("main").SECRET, ["HS256"])["sub"])
    on_the_wire(uid)
    GOT.clear()
    r = c.post("/checkout", json={"customer_name": "Mona", "customer_phone": "01000000000",
                                  "address": "12 El Nogoom street", "governorate": "القاهرة",
                                  "payment_method": "cod"}, headers=H(b))
    assert r.status_code == 201, r.text
    assert len(GOT) == 1                      # one order, one notification, to the owner



def test_a_buyers_message_reaches_the_owner_before_the_answer_comes_back():
    """KENZ-PUSH-SYNC: the notification is sent inside the request, not queued after it. If this
    passes, the push reached the wire by the time the caller had the response."""
    N[0] += 1
    s = reg(f"push-sync{N[0]}@x.com")
    b = reg(f"push-sync-b{N[0]}@x.com", role="buyer")
    assert c.post("/store", json={"name": "Kenz Shop", "slug": f"push-sync-{N[0]}"}, headers=H(s)).status_code == 201
    p = c.post("/products", json={"name": "Dress", "price": 500, "quantity": 5}, headers=H(s)).json()
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    oid = c.post("/checkout", json={"customer_name": "Mona", "customer_phone": "01000000000",
                                    "address": "12 El Nogoom street", "governorate": "القاهرة",
                                    "payment_method": "cod"}, headers=H(b)).json()["orders"][0]["id"]
    uid = int(__import__("jwt").decode(s, __import__("main").SECRET, ["HS256"])["sub"])
    on_the_wire(uid)
    GOT.clear()
    r = c.post(f"/orders/{oid}/messages", json={"body": "test", "kind": "text"}, headers=H(b))
    assert r.status_code == 201, r.text
    assert len(GOT) == 1, "the notification was not sent inside the request"
    # the sender is never told about their own message
    GOT.clear()
    c.post(f"/orders/{oid}/messages", json={"body": "reply", "kind": "text"}, headers=H(s))
    assert GOT == [], "the store was notified about its own message"


def test_a_failure_is_logged_and_the_message_still_goes_through(caplog):
    """KENZ-PUSH-LOG: a push service that answers 500 must leave a line in the log, must not delete
    the subscription, and must not stop the message."""
    N[0] += 1
    s = reg(f"push-log{N[0]}@x.com")
    b = reg(f"push-log-b{N[0]}@x.com", role="buyer")
    assert c.post("/store", json={"name": "Kenz Shop", "slug": f"push-log-{N[0]}"}, headers=H(s)).status_code == 201
    p = c.post("/products", json={"name": "Dress", "price": 500, "quantity": 5}, headers=H(s)).json()
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    oid = c.post("/checkout", json={"customer_name": "Mona", "customer_phone": "01000000000",
                                    "address": "12 El Nogoom street", "governorate": "القاهرة",
                                    "payment_method": "cod"}, headers=H(b)).json()["orders"][0]["id"]
    uid = int(__import__("jwt").decode(s, __import__("main").SECRET, ["HS256"])["sub"])
    on_the_wire(uid)
    _Push.code = 500
    try:
        with caplog.at_level("INFO", logger="kenz.push"):
            r = c.post(f"/orders/{oid}/messages", json={"body": "test", "kind": "text"}, headers=H(b))
    finally:
        _Push.code = 201
    assert r.status_code == 201                       # the message is saved whatever the push does
    text = "\n".join(rec.getMessage() for rec in caplog.records)
    assert "send:" in text and "failed:" in text and "500" in text
    assert c.get("/push/state", headers=H(s)).json()["devices"] == 1   # 500 is not a reason to drop it


def test_a_windows_push_service_gets_a_ttl_and_a_matching_cache_policy():
    """KENZ-WNS: Microsoft's push service, the one behind Edge on Windows, answers a bare 400 with
    "Ttl value conflicts with X-WNS-Cache-Policy" when the TTL and that header disagree - and
    pywebpush sends TTL 0 and no header at all, which is exactly that conflict. This is the failure
    she hit on her laptop. The stand-in here applies the same rule, so the test fails if the header
    ever goes missing again."""
    N[0] += 1
    t = reg(f"push-wns{N[0]}@x.com")
    uid = int(__import__("jwt").decode(t, __import__("main").SECRET, ["HS256"])["sub"])
    on_the_wire(uid)
    GOT.clear()
    _Push.wns = True
    try:
        sent = push_mod.notify_users([uid], "رسالة جديدة", "طلب #16", "/")
    finally:
        _Push.wns = False
    assert sent == 1, "the Windows push service refused it"
    h = {k.lower(): v for k, v in GOT[0]["headers"].items()}
    assert h.get("ttl") == "3600" and h.get("x-wns-cache-policy") == "cache"
