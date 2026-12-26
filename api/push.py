"""KENZ-PUSH: a notification on the phone or the browser when something happens in the store.

Web push with VAPID: the push services are the browsers' own, and the key pair that proves our server
is our server is generated here, once, and kept in the platform settings table. Nothing goes in an
environment variable and nothing has to be pasted anywhere.

Two events, and only these two for now:
  - a new message in an order thread, to the other side of that thread,
  - a new order, to the store's owner and its managers.
The notification never carries the customer's words: a lock screen is not a place for a private
message. It says «رسالة جديدة على طلب #4» and nothing else.
"""
import base64
import json
import logging
import os
import time
from typing import Optional
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from db import get_db
import models as m

router = APIRouter()

# KENZ-PUSH-LOG: silence must never look like success again. Every attempt and every failure writes
# one line to the function log, with the person, how many devices, and what the push service said.
# The endpoint itself is never logged: it is a capability, and only its host is useful here.
log = logging.getLogger("kenz.push")
if not log.handlers:
    _h = logging.StreamHandler()
    _h.setFormatter(logging.Formatter("%(asctime)s kenz.push %(levelname)s %(message)s"))
    log.addHandler(_h)
    log.setLevel(logging.INFO)
    log.propagate = False


def _host(endpoint: str) -> str:
    try:
        return urlparse(endpoint).netloc or "?"
    except Exception:
        return "?"
_bearer = HTTPBearer(auto_error=False)
CONTACT = os.getenv("PUSH_CONTACT") or "mailto:kenz.eg.app@gmail.com"
# KENZ-WNS: Microsoft's push service (the one behind Edge on Windows) rejects a push whose TTL and
# X-WNS-Cache-Policy disagree, with a bare 400 and no body. pywebpush sends TTL 0 and no policy at all,
# which is exactly that conflict - it is why a push to a Windows laptop failed while the same code
# worked everywhere else. A positive TTL says "keep it an hour if the machine is asleep", and the
# policy header has to say the same thing. Other push services ignore the header.
TTL_SECONDS = 3600
CACHE_POLICY = "cache" if TTL_SECONDS else "no-cache"
PRIVATE_KEY = "push.vapid.private"
PUBLIC_KEY = "push.vapid.public"


def _current(cred: HTTPAuthorizationCredentials = Depends(_bearer), db: Session = Depends(get_db)) -> m.User:
    from main import SECRET  # imported here so this module never imports main at load time
    if not cred or not cred.credentials:
        raise HTTPException(401, "Login required")
    import jwt as _jwt
    try:
        uid = int(_jwt.decode(cred.credentials, SECRET, ["HS256"])["sub"])
    except Exception:
        raise HTTPException(401, "Invalid token")
    user = db.get(m.User, uid)
    if not user:
        raise HTTPException(401, "Invalid token")
    return user


def _keys(db: Session):
    """The key pair, made once and kept. Regenerating it would break every device that already
    subscribed, so it is only ever created when there is none."""
    from ownerpanel import get_setting, put_setting
    priv = get_setting(db, PRIVATE_KEY)
    pub = get_setting(db, PUBLIC_KEY)
    if priv and pub:
        return priv, pub
    from py_vapid import Vapid01
    from cryptography.hazmat.primitives import serialization
    v = Vapid01()
    v.generate_keys()
    raw = v.private_key.private_numbers().private_value.to_bytes(32, "big")
    priv = base64.urlsafe_b64encode(raw).decode().rstrip("=")
    pub = base64.urlsafe_b64encode(v.public_key.public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)).decode().rstrip("=")
    put_setting(db, PRIVATE_KEY, priv)
    put_setting(db, PUBLIC_KEY, pub)
    return priv, pub


def public_key(db: Session) -> str:
    return _keys(db)[1]


class SubIn(BaseModel):
    endpoint: str = ""
    p256dh: str = ""
    auth: str = ""


@router.get("/push/key")
def push_key(user: m.User = Depends(_current), db: Session = Depends(get_db)):
    """The application server key the browser needs to subscribe. Signed in only."""
    return {"key": public_key(db)}


@router.post("/push/subscribe", status_code=201)
def subscribe(body: SubIn, user: m.User = Depends(_current), db: Session = Depends(get_db)):
    """One device says yes. The same device subscribing twice updates its row instead of adding one."""
    if not body.endpoint.startswith("https://") or not body.p256dh or not body.auth:
        raise HTTPException(422, "الاشتراك مش مكتمل")
    row = db.scalar(select(m.PushSub).where(m.PushSub.user_id == user.id,
                                             m.PushSub.endpoint == body.endpoint))
    if row:
        row.p256dh = body.p256dh
        row.auth = body.auth
    else:
        db.add(m.PushSub(user_id=user.id, endpoint=body.endpoint, p256dh=body.p256dh, auth=body.auth))
    db.commit()
    return {"ok": True, "devices": len(db.scalars(select(m.PushSub).where(m.PushSub.user_id == user.id)).all())}


class UnsubIn(BaseModel):
    endpoint: str = ""


@router.post("/push/unsubscribe")
def unsubscribe(body: UnsubIn, user: m.User = Depends(_current), db: Session = Depends(get_db)):
    for row in db.scalars(select(m.PushSub).where(m.PushSub.user_id == user.id,
                                                  m.PushSub.endpoint == body.endpoint)).all():
        db.delete(row)
    db.commit()
    return {"ok": True}


@router.get("/push/state")
def state(user: m.User = Depends(_current), db: Session = Depends(get_db)):
    return {"devices": len(db.scalars(select(m.PushSub).where(m.PushSub.user_id == user.id)).all())}


def notify_users(user_ids, title: str, body: str, url: str = "/", budget: float = 4.0):
    """Send one notification to every device of these people, and be quick about it.

    KENZ-PUSH-SYNC: this now runs inside the request, before the answer goes out, because on a
    serverless platform the instance can be frozen the moment the response is sent and work queued
    after it is simply lost. To keep the endpoint fast there is a budget: when it is spent, the
    remaining devices are skipped and said so in the log, rather than the request hanging.

    KENZ-PUSH-LOG: one line per attempt, one per failure, one per device the push service says is
    gone. A 404 or 410 removes the subscription; anything else is logged and left alone.
    """
    ids = [i for i in dict.fromkeys(user_ids or []) if i]
    if not ids:
        log.info("skip: nobody to tell")
        return 0
    started = time.monotonic()
    from db import SessionLocal
    s = SessionLocal()
    sent = 0
    total = 0
    try:
        rows = s.scalars(select(m.PushSub).where(m.PushSub.user_id.in_(ids))).all()
        if not rows:
            log.info("none: users=%s devices=0", ids)
            return 0
        total = len(rows)
        log.info("send: users=%s devices=%d title=%s", ids, total, title)
        try:
            from pywebpush import webpush, WebPushException
        except Exception as e:  # the library is missing on this deployment
            log.error("cannot send: pywebpush is not importable (%s)", e)
            return 0
        try:
            priv, _pub = _keys(s)
        except Exception as e:
            log.error("cannot send: no VAPID key (%s)", e)
            return 0
        payload = json.dumps({"title": title, "body": body, "url": url}, ensure_ascii=False)
        for r in rows:
            if time.monotonic() - started > budget:
                log.warning("skip: user=%s host=%s (out of time)", r.user_id, _host(r.endpoint))
                continue
            try:
                webpush(subscription_info={"endpoint": r.endpoint,
                                           "keys": {"p256dh": r.p256dh, "auth": r.auth}},
                        data=payload, vapid_private_key=priv,
                        vapid_claims={"sub": CONTACT}, timeout=3,
                        ttl=TTL_SECONDS, headers={"x-wns-cache-policy": CACHE_POLICY})
                sent += 1
                log.info("ok: user=%s host=%s", r.user_id, _host(r.endpoint))
            except WebPushException as e:
                resp = getattr(e, "response", None)
                code = getattr(resp, "status_code", None)
                hdrs = {k.lower(): v for k, v in (getattr(resp, "headers", None) or {}).items()}
                # WNS explains itself in a header and leaves the body empty; other services put it in
                # the body. Whichever it is, it goes in the log line so nobody has to guess again.
                detail = (hdrs.get("x-wns-error-description") or hdrs.get("x-wns-notificationstatus")
                          or (getattr(resp, "text", "") or ""))[:200]
                if code in (404, 410):
                    log.warning("gone: user=%s host=%s status=%s -> subscription removed",
                                r.user_id, _host(r.endpoint), code)
                    s.delete(r)
                else:
                    log.warning("failed: user=%s host=%s status=%s %s",
                                r.user_id, _host(r.endpoint), code, detail)
            except Exception as e:
                log.exception("error: user=%s host=%s %s", r.user_id, _host(r.endpoint), e)
        s.commit()
    finally:
        s.close()
    log.info("done: sent=%d of %d devices in %.2fs", sent, total, time.monotonic() - started)
    return sent


def store_people(db: Session, store_id: int):
    """The owner and the managers of one store: the people a new order is for. An orders-only member
    is not included - they are told about messages on orders they handle, not about every sale."""
    st = db.get(m.Store, store_id)
    out = [st.owner_id] if st else []
    try:
        from team import StoreMember
        out += [r.user_id for r in db.scalars(select(StoreMember).where(
            StoreMember.store_id == store_id, StoreMember.role == "manager",
            StoreMember.user_id.is_not(None))).all()]
    except Exception:
        pass
    return [i for i in out if i]
