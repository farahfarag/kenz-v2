import os, tempfile
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
from fastapi.testclient import TestClient
from main import app
import otp
import whatsapp

# these tests must never send a real WhatsApp message, even when api/.env has the real settings
for _k in ("WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID", "WHATSAPP_TEMPLATE", "WHATSAPP_LANG",
           "WHATSAPP_PROVIDER", "TWILIO_SID", "TWILIO_TOKEN", "TWILIO_FROM", "TWILIO_CONTENT_SID"):
    os.environ.pop(_k, None)

c = TestClient(app)


def _meta(monkeypatch):
    for k in ("TWILIO_SID", "TWILIO_TOKEN", "TWILIO_FROM", "TWILIO_CONTENT_SID", "WHATSAPP_PROVIDER"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("WHATSAPP_TOKEN", "EAAG-test-token")
    monkeypatch.setenv("WHATSAPP_PHONE_ID", "1234567890")


def _twilio(monkeypatch, csid=""):
    for k in ("WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID", "WHATSAPP_PROVIDER"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("TWILIO_SID", "AC-test-sid")
    monkeypatch.setenv("TWILIO_TOKEN", "test-auth-token")
    monkeypatch.setenv("TWILIO_FROM", "whatsapp:+14155238886")
    if csid:
        monkeypatch.setenv("TWILIO_CONTENT_SID", csid)


def test_provider_pick(monkeypatch):
    for k in ("WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID", "TWILIO_SID", "TWILIO_TOKEN", "TWILIO_FROM", "WHATSAPP_PROVIDER"):
        monkeypatch.delenv(k, raising=False)
    assert whatsapp.provider() == "" and whatsapp.whatsapp_ready() is False
    _twilio(monkeypatch)
    assert whatsapp.provider() == "twilio" and whatsapp.whatsapp_ready() is True
    _meta(monkeypatch)
    assert whatsapp.provider() == "meta"


def test_twilio_template_payload(monkeypatch):
    _twilio(monkeypatch, csid="HX1234567890abcdef")
    seen = []
    monkeypatch.setattr(whatsapp, "_twilio_request",
                        lambda sid, tok, data: seen.append(data) or {"sid": "SM1", "status": "queued"})
    whatsapp.send_whatsapp_code("201023173439", "424242")
    d = seen[0]
    assert d["To"] == "whatsapp:+201023173439"
    assert d["From"] == "whatsapp:+14155238886"
    assert d["ContentSid"] == "HX1234567890abcdef"
    assert d["ContentVariables"] == '{"1": "Kenz", "2": "424242"}'
    assert "Body" not in d


def test_twilio_freeform_payload(monkeypatch):
    _twilio(monkeypatch)
    seen = []
    monkeypatch.setattr(whatsapp, "_twilio_request",
                        lambda sid, tok, data: seen.append(data) or {"sid": "SM2"})
    whatsapp.send_whatsapp_code("201023173439", "424242")
    assert "424242" in seen[0]["Body"] and "ContentSid" not in seen[0]


def test_twilio_error_is_readable(monkeypatch):
    _twilio(monkeypatch)
    import io, json, urllib.error

    def boom(*a, **kw):
        body = json.dumps({"code": 63016, "message": "Failed to send freeform message because you are outside the allowed window.", "status": 400}).encode()
        raise urllib.error.HTTPError("https://api.twilio.com", 400, "Bad Request", {}, io.BytesIO(body))

    monkeypatch.setattr(urllib.request, "urlopen", boom)
    try:
        whatsapp.send_whatsapp_code("201023173439", "424242")
        assert False, "should have raised"
    except RuntimeError as x:
        assert "63016" in str(x) and "outside the allowed window" in str(x)


def test_meta_payload_carries_the_code_twice(monkeypatch):
    _meta(monkeypatch)
    seen = []
    monkeypatch.setattr(whatsapp, "_meta_request",
                        lambda pid, token, payload: seen.append(payload) or {"messages": [{"id": "wamid.TEST"}]})
    whatsapp.send_whatsapp_code("201023173439", "123456")
    p = seen[0]
    assert p["to"] == "201023173439"
    assert p["template"]["name"] == "kenz_code"
    assert p["template"]["language"]["code"] == "ar_EG"
    assert p["template"]["components"][0]["parameters"][0]["text"] == "123456"
    assert p["template"]["components"][1]["sub_type"] == "url"
    assert p["template"]["components"][1]["parameters"][0]["text"] == "123456"


def test_meta_retry_without_the_button(monkeypatch):
    _meta(monkeypatch)
    calls = []

    def fake(pid, token, payload):
        calls.append(len(payload["template"]["components"]))
        if len(payload["template"]["components"]) > 1:
            raise RuntimeError('HTTP 400: {"error":{"message":"button component is not part of the template"}}')
        return {"messages": [{"id": "wamid.OK"}]}

    monkeypatch.setattr(whatsapp, "_meta_request", fake)
    assert whatsapp.send_whatsapp_code("201023173439", "123456")["messages"][0]["id"] == "wamid.OK"
    assert calls == [2, 1]


def test_meta_real_error_is_not_retried(monkeypatch):
    _meta(monkeypatch)
    calls = []

    def fake(pid, token, payload):
        calls.append(1)
        raise RuntimeError('HTTP 400: {"error":{"code":131030,"message":"Recipient phone number not in allowed list"}}')

    monkeypatch.setattr(whatsapp, "_meta_request", fake)
    try:
        whatsapp.send_whatsapp_code("201023173439", "123456")
        assert False, "should have raised"
    except RuntimeError as x:
        assert "131030" in str(x)
    assert calls == [1]


def test_phone_otp_goes_out_on_whatsapp(monkeypatch):
    _twilio(monkeypatch, csid="HX1234567890abcdef")
    sent = {}
    monkeypatch.setattr(otp, "send_whatsapp_code",
                        lambda to, code: sent.update(to=to, code=code) or {"ok": True})
    r = c.post("/auth/otp/request", json={"identifier": "01099990001", "channel": "phone"}).json()
    assert r["demo"] is False and r.get("via") == "whatsapp"
    assert "demo_code" not in r
    assert sent["to"] == "201099990001" and len(sent["code"]) == 6


def test_phone_otp_falls_back_to_the_screen(monkeypatch):
    _twilio(monkeypatch, csid="HX1234567890abcdef")

    def boom(to, code):
        raise RuntimeError("HTTP 400 (Twilio 63015): not joined")

    monkeypatch.setattr(otp, "send_whatsapp_code", boom)
    r = c.post("/auth/otp/request", json={"identifier": "01099990002", "channel": "phone"}).json()
    assert r["demo"] is True and r["wa_failed"] is True and len(r["demo_code"]) == 6
    ok = c.post("/auth/otp/verify", json={"identifier": "01099990002", "code": r["demo_code"], "role": "buyer"})
    assert ok.status_code == 200


def test_email_otp_is_untouched(monkeypatch):
    _twilio(monkeypatch, csid="HX1234567890abcdef")
    r = c.post("/auth/otp/request", json={"identifier": "wa-check@test.com"}).json()
    assert r["channel"] == "email" and r["demo"] is True and "wa_failed" not in r