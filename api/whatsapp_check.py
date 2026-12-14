"""Test the WhatsApp OTP settings without opening the site.

Run from the api folder:
  .venv\\Scripts\\python.exe whatsapp_check.py
  .venv\\Scripts\\python.exe whatsapp_check.py 2010xxxxxxxx

It prints which provider is configured (the secrets are hidden) and tries to send a
test code. Nothing is saved in the database, so the test code cannot be used to log in.
"""
import sys

import envload  # noqa: F401  (reads api/.env)
from whatsapp import (meta_cfg, provider, send_whatsapp_code, twilio_cfg,
                      whatsapp_ready)


def mask(s: str) -> str:
    if not s:
        return "empty"
    return s[:6] + "..." + s[-4:] if len(s) > 12 else "set"


def main() -> int:
    p = provider() or "none"
    print("provider        :", p)
    if p == "twilio":
        sid, tok, frm, csid = twilio_cfg()
        print("account sid     :", mask(sid))
        print("auth token      :", mask(tok))
        print("from            :", frm or "empty")
        print("template sid    :", csid or "empty (free-form text, only inside the 24h window)")
    else:
        tok, pid, tpl, lang = meta_cfg()
        print("token           :", mask(tok))
        print("phone number id :", pid or "empty")
        print("template        :", tpl)
        print("language        :", lang)
    print("ready           :", whatsapp_ready())
    to = "".join(ch for ch in (sys.argv[1] if len(sys.argv) > 1 else "201023173439") if ch.isdigit())
    if not whatsapp_ready():
        print()
        print("Not configured yet: run set-whatsapp-env.ps1 from the project folder.")
        return 1
    print()
    print("sending a test code to", to, "...")
    try:
        out = send_whatsapp_code(to, "123456")
    except Exception as x:
        print("FAILED:", x)
        print()
        print("Common reasons:")
        print("  Twilio 63015 -> that number has not joined the sandbox (send 'join <code>' to the sandbox number)")
        print("  Twilio 63016 -> free-form text outside the 24h window; add a ContentSid or re-join")
        print("  Twilio 21608 / 21211 -> the number is not verified in the trial, or it is in the wrong format")
        print("  Twilio 20003 -> wrong Account SID or Auth Token")
        print("  Meta 131030 -> number not in the test recipient list")
        print("  Meta 190    -> token wrong or expired (the temporary one lasts about 24 hours)")
        print("  Meta 132001 -> template name or language is not the one you created")
        return 2
    print("SENT:", out)
    print()
    print("Check WhatsApp on the phone. If the message arrived, the site sends real codes too.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())