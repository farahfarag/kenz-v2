"""Send the Kenz login code on WhatsApp.

Two providers, chosen by what is filled in api/.env (WHATSAPP_PROVIDER can force one):

  Twilio, no card needed:   TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM,
                            optional TWILIO_CONTENT_SID (a template; without it the text is free-form)
  Meta Cloud API:           WHATSAPP_TOKEN, WHATSAPP_PHONE_ID,
                            WHATSAPP_TEMPLATE (default kenz_code), WHATSAPP_LANG (default ar_EG),
                            optional WHATSAPP_API_VERSION (default v26.0)

If nothing is configured, or the provider refuses the message, the caller shows the
code on screen instead, so signup and login always keep working.
Secrets live in api/.env only, never in this file or the repo.
"""
import base64
import json
import os
import urllib.error
import urllib.parse
import urllib.request

# free-form text (Twilio without a template: only allowed inside the 24h session window)
CODE_TEXT = "Your Kenz login code: {code}\nValid for 2 minutes. If you did not ask for it, ignore this message."


def twilio_cfg() -> tuple[str, str, str, str]:
    sid = (os.getenv("TWILIO_SID") or "").strip()
    tok = (os.getenv("TWILIO_TOKEN") or "").strip()
    frm = (os.getenv("TWILIO_FROM") or "").strip()
    csid = (os.getenv("TWILIO_CONTENT_SID") or "").strip()
    return sid, tok, frm, csid


def meta_cfg() -> tuple[str, str, str, str]:
    tok = (os.getenv("WHATSAPP_TOKEN") or "").strip()
    pid = (os.getenv("WHATSAPP_PHONE_ID") or "").strip()
    tpl = (os.getenv("WHATSAPP_TEMPLATE") or "kenz_code").strip() or "kenz_code"
    lang = (os.getenv("WHATSAPP_LANG") or "ar_EG").strip() or "ar_EG"
    return tok, pid, tpl, lang


def provider() -> str:
    """'twilio', 'meta', or '' when nothing is set up."""
    want = (os.getenv("WHATSAPP_PROVIDER") or "").strip().lower()
    sid, tok, frm, _ = twilio_cfg()
    tok2, pid, _, _ = meta_cfg()
    if want == "twilio" and sid and tok and frm:
        return "twilio"
    if want == "meta" and tok2 and pid:
        return "meta"
    if sid and tok and frm:
        return "twilio"
    if tok2 and pid:
        return "meta"
    return ""


def whatsapp_ready() -> bool:
    p = provider()
    if p == "twilio":
        return "your-" not in "".join(twilio_cfg())
    if p == "meta":
        tok, pid, _, _ = meta_cfg()
        return bool(tok and pid) and "your-" not in tok and "your-" not in pid
    return False


# ---------------- Twilio ----------------
def _twilio_data(to: str, code: str, frm: str, csid: str) -> dict:
    number = "whatsapp:+" + to.lstrip("+")
    data = {"To": number, "From": frm if frm.startswith("whatsapp:") else "whatsapp:" + frm}
    if csid:
        # Twilio's trial template "Your {{1}} code is {{2}}" -> "Your Kenz code is 123456"
        data["ContentSid"] = csid
        data["ContentVariables"] = json.dumps({"1": "Kenz", "2": code})
    else:
        data["Body"] = CODE_TEXT.format(code=code)
    return data


def _twilio_request(sid: str, tok: str, data: dict) -> dict:
    req = urllib.request.Request(
        f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json",
        data=urllib.parse.urlencode(data).encode("utf-8"),
        headers={"Authorization": "Basic " + base64.b64encode((sid + ":" + tok).encode()).decode(),
                 "Content-Type": "application/x-www-form-urlencoded"},
        method="POST")
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
        try:
            err = json.loads(raw)
            raise RuntimeError(f"HTTP {e.code} (Twilio {err.get('code')}): {err.get('message')}") from None
        except ValueError:
            raise RuntimeError(f"HTTP {e.code}: {raw[:400]}") from None
    except Exception as e:  # no internet, DNS, timeout
        raise RuntimeError(f"{type(e).__name__}: {e}") from None


def _twilio_send(to: str, code: str) -> dict:
    sid, tok, frm, csid = twilio_cfg()
    if not (sid and tok and frm):
        raise RuntimeError("TWILIO_SID, TWILIO_TOKEN or TWILIO_FROM is empty in api/.env")
    return _twilio_request(sid, tok, _twilio_data(to, code, frm, csid))


# ---------------- Meta Cloud API ----------------
def _meta_url(pid: str) -> str:
    ver = (os.getenv("WHATSAPP_API_VERSION") or "v26.0").strip() or "v26.0"
    return f"https://graph.facebook.com/{ver}/{pid}/messages"


def _meta_payload(to: str, code: str, tpl: str, lang: str, with_button: bool) -> dict:
    parts = [{"type": "body", "parameters": [{"type": "text", "text": code}]}]
    if with_button:  # a copy-code template takes the code twice: in the text and in the button
        parts.append({"type": "button", "sub_type": "url", "index": "0",
                      "parameters": [{"type": "text", "text": code}]})
    return {"messaging_product": "whatsapp", "recipient_type": "individual", "to": to,
            "type": "template",
            "template": {"name": tpl, "language": {"code": lang}, "components": parts}}


def _meta_request(pid: str, token: str, payload: dict) -> dict:
    req = urllib.request.Request(
        _meta_url(pid),
        data=json.dumps(payload).encode("utf-8"),
        headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"},
        method="POST")
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"HTTP {e.code}: {e.read().decode('utf-8', 'replace')[:600]}") from None
    except Exception as e:
        raise RuntimeError(f"{type(e).__name__}: {e}") from None


def _meta_send(to: str, code: str) -> dict:
    tok, pid, tpl, lang = meta_cfg()
    if not (tok and pid):
        raise RuntimeError("WHATSAPP_TOKEN or WHATSAPP_PHONE_ID is empty in api/.env")
    try:
        return _meta_request(pid, tok, _meta_payload(to, code, tpl, lang, True))
    except RuntimeError as first:
        text = str(first).lower()
        if "button" not in text and "component" not in text:
            raise
        try:  # the template may have been created without the copy-code button
            return _meta_request(pid, tok, _meta_payload(to, code, tpl, lang, False))
        except RuntimeError:
            raise first


def send_whatsapp_code(to: str, code: str) -> dict:
    """Send the code on WhatsApp. Raises RuntimeError if it cannot."""
    p = provider()
    if p == "twilio":
        return _twilio_send(to, code)
    if p == "meta":
        return _meta_send(to, code)
    raise RuntimeError("WhatsApp is not set up: fill the Twilio or the Meta keys in api/.env")