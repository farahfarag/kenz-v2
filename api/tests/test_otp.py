from conftest import last_code
import os, tempfile
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
os.environ.pop("SMTP_USER", None); os.environ.pop("SMTP_PASS", None)
from fastapi.testclient import TestClient
from main import app

# tests must never send a real WhatsApp message, even when api/.env has the real settings
for _k in ("WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID", "WHATSAPP_TEMPLATE", "WHATSAPP_LANG", "WHATSAPP_PROVIDER", "TWILIO_SID", "TWILIO_TOKEN", "TWILIO_FROM", "TWILIO_CONTENT_SID"):
    os.environ.pop(_k, None)

c = TestClient(app)


def test_email_otp_flow_and_lock():
    r = c.post("/auth/otp/request", json={"identifier": "Nour@Test.com"}).json()
    assert r["is_new"] and len(last_code()) == 6
    # new user needs a role
    assert c.post("/auth/otp/verify", json={"identifier": "nour@test.com", "code": last_code()}).status_code == 422
    ok = c.post("/auth/otp/verify", json={"identifier": "nour@test.com", "code": last_code(), "role": "buyer", "name": "Nour"})
    assert ok.status_code == 200 and ok.json()["role"] == "buyer"
    # a used code can't be reused
    assert c.post("/auth/otp/verify", json={"identifier": "nour@test.com", "code": last_code()}).status_code == 400
    # existing user: no role needed; 5 wrong tries lock
    r2 = c.post("/auth/otp/request", json={"identifier": "nour@test.com"}).json()
    assert not r2["is_new"]
    wrong = "000000" if last_code() != "000000" else "111111"
    for i in range(4):
        assert c.post("/auth/otp/verify", json={"identifier": "nour@test.com", "code": wrong}).status_code == 400
    assert c.post("/auth/otp/verify", json={"identifier": "nour@test.com", "code": wrong}).status_code == 429
    assert c.post("/auth/otp/verify", json={"identifier": "nour@test.com", "code": last_code()}).status_code == 429
    assert c.post("/auth/otp/request", json={"identifier": "nour@test.com"}).status_code == 429


def test_phone_otp_and_rate_limit():
    r = c.post("/auth/otp/request", json={"identifier": "010 2317 3439"}).json()
    assert r["channel"] == "phone" and "demo" not in r  # KENZ-OTP-CLOSED: no code in the response
    ok = c.post("/auth/otp/verify", json={"identifier": "+201023173439", "code": last_code(), "role": "seller"})
    assert ok.status_code == 200
    r = c.post("/auth/otp/request", json={"identifier": "01023173439"}).json()
    assert not r["is_new"]
    assert c.post("/auth/otp/request", json={"identifier": "01023173439"}).status_code == 200
    assert c.post("/auth/otp/request", json={"identifier": "01023173439"}).status_code == 429
    assert c.post("/auth/otp/request", json={"identifier": "abc"}).status_code == 422


def test_password_login_lock():
    c.post("/auth/register", json={"email": "lk@x.com", "password": "secret1", "role": "buyer"})
    for _ in range(5):
        assert c.post("/auth/login", json={"email": "lk@x.com", "password": "bad-pass"}).status_code == 401
    assert c.post("/auth/login", json={"email": "lk@x.com", "password": "secret1"}).status_code == 429


def test_lock_responses_have_cors_and_arabic_wait():
    h = {"Origin": "http://localhost:5173"}
    r = c.post("/auth/otp/request", json={"identifier": "lockme@x.com"}, headers=h).json()
    wrong = "000000" if last_code() != "000000" else "111111"
    last = None
    for _ in range(5):
        last = c.post("/auth/otp/verify", json={"identifier": "lockme@x.com", "code": wrong}, headers=h)
    assert last.status_code == 429 and last.headers.get("access-control-allow-origin") == "*"
    again = c.post("/auth/otp/verify", json={"identifier": "lockme@x.com", "code": wrong}, headers=h)
    assert again.status_code == 429 and "دقيقة" in again.json()["detail"] and again.headers.get("access-control-allow-origin") == "*"
