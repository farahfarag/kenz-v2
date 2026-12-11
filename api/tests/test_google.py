import io, json, os, tempfile, time
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
os.environ["GOOGLE_CLIENT_ID"] = "123-abc.apps.googleusercontent.com"
from fastapi import HTTPException
from fastapi.testclient import TestClient
import google_auth as g
from main import app

c = TestClient(app)
TOK = "x" * 30


def fake_google(email="sara@gmail.com", name="Sara"):
    return lambda cred: {"email": email, "name": name}


def test_config_enabled_and_disabled(monkeypatch):
    assert c.get("/auth/google/config").json() == {"enabled": True, "client_id": "123-abc.apps.googleusercontent.com"}
    monkeypatch.delenv("GOOGLE_CLIENT_ID")
    assert c.get("/auth/google/config").json()["enabled"] is False
    assert c.post("/auth/google", json={"credential": TOK}).status_code == 503


def test_new_account_needs_role_then_signs_in_again(monkeypatch):
    monkeypatch.setattr(g, "verify_google_token", fake_google())
    r = c.post("/auth/google", json={"credential": TOK}).json()
    assert r == {"needs_role": True, "email": "sara@gmail.com", "name": "Sara"}
    ok = c.post("/auth/google", json={"credential": TOK, "role": "buyer"}).json()
    assert ok["role"] == "buyer" and ok["name"] == "Sara" and ok["token"]
    # same account later: no role needed, role not changed, token works on a protected route
    again = c.post("/auth/google", json={"credential": TOK, "role": "seller"}).json()
    assert again["role"] == "buyer"
    assert c.get("/me", headers={"Authorization": "Bearer " + again["token"]}).status_code == 200


def test_existing_code_account_signs_in(monkeypatch):
    r = c.post("/auth/otp/request", json={"identifier": "Old@Test.com"}).json()
    c.post("/auth/otp/verify", json={"identifier": "old@test.com", "code": r["demo_code"], "role": "seller", "name": "Old"})
    monkeypatch.setattr(g, "verify_google_token", fake_google("old@test.com", "Whatever"))
    d = c.post("/auth/google", json={"credential": TOK}).json()
    assert d["role"] == "seller" and d["name"] == "Old"


def _tokeninfo(monkeypatch, data):
    monkeypatch.setattr(g.urllib.request, "urlopen", lambda url, timeout=0: io.BytesIO(json.dumps(data).encode()))


def test_verifier_checks(monkeypatch):
    good = {"aud": "123-abc.apps.googleusercontent.com", "iss": "https://accounts.google.com", "exp": str(int(time.time()) + 600),
            "email": "A@B.com", "email_verified": "true", "name": "A"}
    _tokeninfo(monkeypatch, good)
    assert g.verify_google_token(TOK) == {"email": "a@b.com", "name": "A"}
    for bad in ({"aud": "other"}, {"iss": "evil.com"}, {"exp": "1"}, {"email_verified": "false"}):
        _tokeninfo(monkeypatch, {**good, **bad})
        try:
            g.verify_google_token(TOK); assert False, bad
        except HTTPException as e:
            assert e.status_code == 401
