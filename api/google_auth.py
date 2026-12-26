"""Sign in with Google for Kenz. Added by install-kenz-assistant-28; api/main.py includes its router.

GET  /auth/google/config  answers {"enabled": true, "client_id": "..."} when GOOGLE_CLIENT_ID is set
                          in api/.env, and {"enabled": false, "client_id": ""} when it is not, so the
                          login screen can hide the Google button instead of showing a dead one.
POST /auth/google         takes {"credential": "<google id token>", "role": "seller"|"buyer", "name": ""},
                          checks the token with Google, finds or creates the account, and answers with
                          the same shape as /auth/login: {"token", "role", "name"}.
                          A new account with no role chosen yet gets {"needs_role": true, "name": ...}.

Only the standard library is used, so nothing new has to be installed.
"""
import json, time
import os
import urllib.parse
import urllib.request
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from db import get_db
import models as m

router = APIRouter()
TOKENINFO = "https://oauth2.googleapis.com/tokeninfo?id_token="


class GoogleIn(BaseModel):
    credential: str = Field(min_length=10, max_length=8000)
    role: Optional[str] = None
    name: str = ""


def client_id() -> str:
    return (os.getenv("GOOGLE_CLIENT_ID") or "").strip()


@router.get("/auth/google/config")
def google_config():
    cid = client_id()
    return {"enabled": bool(cid), "client_id": cid}


def verify(id_token: str) -> dict:
    """Ask Google whose token this is, then check it was issued for this app."""
    cid = client_id()
    if not cid:
        raise HTTPException(400, "الدخول بجوجل مش متظبط لسه")
    url = TOKENINFO + urllib.parse.quote(id_token, safe="")
    try:
        with urllib.request.urlopen(url, timeout=10) as r:
            info = json.loads(r.read().decode("utf-8", "replace"))
    except Exception:
        raise HTTPException(401, "ما قدرناش نتأكد من حساب جوجل. جرّب تاني")
    if str(info.get("aud") or "") != cid:
        raise HTTPException(401, "كود جوجل مش بتاع التطبيق ده")
    if str(info.get("email_verified", "")).lower() not in ("true", "1"):
        raise HTTPException(401, "الإيميل بتاع حساب جوجل مش متأكد")
    # KENZ-GOOGLE-CHECKS: the token must come from Google itself and must not have expired. Without
    # these two, an old token or one minted elsewhere would be accepted as long as the audience matched.
    if str(info.get("iss") or "") not in ("https://accounts.google.com", "accounts.google.com"):
        raise HTTPException(401, "كود جوجل مش من جوجل")
    try:
        _exp = int(float(info.get("exp") or 0))
    except Exception:
        _exp = 0
    if _exp and _exp < time.time():
        raise HTTPException(401, "كود جوجل انتهى، جرّب تدخل تاني")
    email = (info.get("email") or "").strip().lower()
    if not email:
        raise HTTPException(401, "حساب جوجل مافيهوش إيميل")
    return {"email": email, "name": (info.get("name") or "").strip()[:80]}


@router.post("/auth/google")
def google_login(body: GoogleIn, db: Session = Depends(get_db)):
    who = verify(body.credential)
    u = db.scalar(select(m.User).where(m.User.email == who["email"]))
    if not u:
        role = (body.role or "").strip().lower()
        if role not in ("seller", "buyer"):
            return {"needs_role": True, "name": who["name"] or body.name.strip(), "email": who["email"]}
        u = m.User(
            email=who["email"],
            name=(body.name.strip() or who["name"] or who["email"].split("@")[0])[:80],
            password_hash="google-only$x",
            role=role,
            phone="",
        )
        db.add(u)
        db.commit()
        db.refresh(u)
    from main import make_token
    return {"token": make_token(u), "role": u.role, "name": u.name}
