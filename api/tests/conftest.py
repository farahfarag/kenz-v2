"""KENZ-OTP-CLOSED: the login code never comes back in the API response any more, so the tests take it
from the sender itself. These fixtures stand in for the mail and WhatsApp senders and keep the code the
server handed them; nothing about production changes."""
import pytest

CODES: dict = {}


def last_code() -> str:
    """The code the server just tried to send, newest last."""
    if not CODES:
        raise AssertionError("no code was sent")
    return list(CODES.values())[-1]


@pytest.fixture(autouse=True)
def _otp_senders(monkeypatch):
    import otp  # imported here, after the test has pointed the database at its own file
    CODES.clear()
    monkeypatch.setattr(otp, "smtp_ready", lambda: True, raising=False)
    monkeypatch.setattr(otp, "whatsapp_ready", lambda: True, raising=False)

    def fake_email(to, code, base=""):
        CODES[to] = code

    def fake_wa(to, code):
        CODES[to] = code

    monkeypatch.setattr(otp, "send_email", fake_email, raising=False)
    monkeypatch.setattr(otp, "send_whatsapp_code", fake_wa, raising=False)
    yield
    CODES.clear()
