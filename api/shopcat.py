"""KENZ-SHOPCAT: the cat can hear an order and look at a picture.

Two jobs, both for the marketplace:
  * voice  - the buyer says "عايزة فستان كتان وشيلة" and the items land in the cart. The sound goes to
             Gemini for the words only, then the words are matched against the products that are really
             in the catalogue today. A word that matches nothing is said out loud instead of being
             guessed at, because a wrong dress in the cart costs the buyer money.
  * photo  - the buyer sends a picture of something she liked. Gemini says what the thing is, and the
             same matcher looks for it in the catalogue. If nothing matches well, the answer is "it is
             not in the market", never the nearest shop that happens to share a word.

Nothing here invents a product, a price or a store: every name in an answer comes from a row in the
database, and every number comes from that row.
"""
import base64
import binascii
import json
import os
import re
import time
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, defer

import models as m
from db import get_db
import assistant as A

router = APIRouter()

MAX_AUDIO = 4_500_000      # about 20 seconds of opus, base64 included
MAX_IMAGE = 4_000_000

# ---------- words ----------
AR_DIACRITICS = re.compile(r"[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]")
AR_MAP = str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ى": "ي", "ئ": "ي", "ؤ": "و", "ة": "ه"})
# the words that carry no product: asking, wanting, politeness, and the connectives
STOP = {
    "عايز", "عايزه", "عاوز", "عاوزه", "محتاج", "محتاجه", "ممكن", "لو", "سمحت", "من", "في", "على", "عن",
    "مع", "و", "او", "ثم", "بس", "كام", "قد", "ايه", "اي", "هو", "هي", "ده", "دي", "دلوقتي", "النهارده",
    "انا", "عندكم", "عندك", "فيه", "فيها", "بحب", "حابب", "حابه", "نفسي", "اريد", "أريد", "اشتري",
    "want", "wanna", "need", "please", "the", "a", "an", "and", "or", "for", "me", "i", "would", "like",
    "looking", "some", "of", "with", "to", "buy", "do", "you", "have", "is", "it", "in", "store",
}
NUM_WORDS = {"واحد": 1, "واحده": 1, "اتنين": 2, "اثنين": 2, "تلاته": 3, "ثلاثه": 3, "تلات": 3, "اربعه": 4,
             "خمسه": 5, "سته": 6, "سبعه": 7, "تمانيه": 8, "تسعه": 9, "عشره": 10,
             "one": 1, "two": 2, "three": 3, "four": 4, "five": 5}
AR_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")


def norm(text: str) -> str:
    """Egyptian Arabic written any way at all, reduced to the same letters."""
    t = (text or "").translate(AR_MAP).translate(AR_DIGITS).lower()
    t = AR_DIACRITICS.sub("", t)
    t = re.sub(r"[^\w\s]", " ", t, flags=re.UNICODE)
    return " ".join(t.split())


def words(text: str) -> list:
    return [w for w in norm(text).split() if w and w not in STOP]


def meaningful(text: str) -> list:
    """The words of a sentence that carry a product, kept the way she wrote them, for quoting back."""
    out = []
    for w in re.split(r"\s+", (text or "").strip()):
        w = w.strip("،,.!?؛:")
        if w and norm(w) and norm(w) not in STOP:
            out.append(w)
    return out


def same_word(a: str, b: str) -> bool:
    """فستان / فساتين / فستاني are the same thing here; two different short words are not."""
    if a == b:
        return True
    if len(a) < 4 or len(b) < 4:
        return False
    return a.startswith(b) or b.startswith(a)


def quantity_of(text: str) -> int:
    t = norm(text)
    for tok in t.split():
        if tok.isdigit():
            n = int(tok)
            if 1 <= n <= 20:
                return n
    for k, v in NUM_WORDS.items():
        if k in t.split():
            return v
    return 1


# ---------- the catalogue ----------
def catalogue(db: Session, limit: int = 400) -> list:
    rows = db.execute(select(m.Product, m.Store).options(defer(m.Product.image_url)).join(m.Store, m.Store.id == m.Product.store_id)
                      .where(m.Product.active == 1).limit(limit)).all()
    out = []
    for p, s in rows:
        out.append({"product": p, "store": s, "name": norm(p.name), "category": norm(p.category or ""),
                    "price": float(p.price), "in_stock": (p.quantity or 0) > 0})
    return out


def score(row: dict, want: list) -> float:
    """How much of what she said is in this product's name or its category. The name counts double."""
    if not want:
        return 0.0
    name_words = row["name"].split()
    cat_words = row["category"].split()
    hit_name = sum(1 for w in want if any(same_word(w, n) for n in name_words))
    hit_cat = sum(1 for w in want if any(same_word(w, c) for c in cat_words))
    s = 3.0 * hit_name + 1.0 * hit_cat
    # the whole name said as one phrase is the strongest sign there is
    if len(want) > 1 and row["name"] and row["name"] in " ".join(want):
        s += 2.0
    return s


def best_match(db: Session, phrase: str, rows: Optional[list] = None) -> dict:
    """The one product a phrase means, or nothing.

    Two stores selling the same thing is not a tie: that is one product in two shops, and the answer
    picks the cheapest one that is actually in stock (the others come back in «others» so the reply can
    mention them). Two *different* products scoring the same is a question for her, not a guess."""
    rows = rows if rows is not None else catalogue(db)
    want = words(phrase)
    if not want:
        return {"ok": False, "reason": "empty", "want": want}
    scored = sorted(((score(r, want) for r in rows)), key=lambda x: -x[0]) if False else \
        sorted(((score(r, want), r) for r in rows), key=lambda x: -x[0])
    if not scored or scored[0][0] < 3.0:   # KENZ-SHOPCAT-THRESHOLD: one name word, at least
        return {"ok": False, "reason": "none", "want": want}
    top = scored[0][0]
    same = [r for s, r in scored if s >= top - 0.001]
    if len({r["name"] for r in same}) > 1:
        return {"ok": False, "reason": "tie", "want": want,
                "candidates": [r["product"].name for r in same[:3]]}
    same.sort(key=lambda r: (not r["in_stock"], r["price"]))
    return {"ok": True, "row": same[0], "score": top, "want": want, "others": same[1:]}


def split_items(text: str) -> list:
    """«فستان كتان وشيلة» is two things; «فستان وشيلة» is two as well; a sentence stays one phrase."""
    parts = re.split(r"\s+و\s+|\s*،\s*|\s*,\s*|\s+و(?=\S)", text or "")
    return [p.strip() for p in parts if p.strip()]


# ---------- the model ----------
def key() -> str:
    k = os.getenv("GEMINI_API_KEY", "").strip()
    if not k:
        raise HTTPException(503, {"ar": "الصوت والصور محتاجين مفتاح Gemini، وهو مش متظبط على السيرفر",
                                  "en": "Voice and photos need the Gemini key, and it is not set on the server"})
    return k


def _data_url(raw: str, kind: str) -> tuple:
    """('audio/webm', '<base64>') from a data URL, or a clear refusal. Nothing else is accepted."""
    raw = (raw or "").strip()
    if not raw.startswith("data:"):
        raise HTTPException(422, {"ar": "الملف مش مقروء", "en": "That file could not be read"})
    head, _, body = raw.partition(",")
    mime = head[5:].split(";")[0].strip().lower()
    if kind == "audio" and not mime.startswith("audio/"):
        raise HTTPException(422, {"ar": "ده مش تسجيل صوتي", "en": "That is not a voice recording"})
    if kind == "image" and not mime.startswith("image/"):
        raise HTTPException(422, {"ar": "ده مش صورة", "en": "That is not a picture"})
    limit = MAX_AUDIO if kind == "audio" else MAX_IMAGE
    if len(body) > limit:
        raise HTTPException(413, {"ar": "الملف كبير أوي، جرّب حاجة أقصر", "en": "That file is too big, try a shorter one"})
    try:
        base64.b64decode(body[:64] + "==", validate=False)
    except (binascii.Error, ValueError):
        raise HTTPException(422, {"ar": "الملف مش مقروء", "en": "That file could not be read"})
    return mime, body


TRANSCRIBE_SYSTEM = ("You transcribe Egyptian Arabic speech for a shop assistant. Reply with the words "
                     "the speaker said, exactly, and nothing else: no translation, no punctuation of your "
                     "own, no commentary. If the clip has no speech, reply with the single word SILENCE.")


def transcribe(raw: str) -> str:
    mime, body = _data_url(raw, "audio")
    contents = [{"parts": [{"text": "اكتب اللي اتقال في التسجيل ده بالحرف."},
                           {"inline_data": {"mime_type": mime, "data": body}}]}]
    t0 = time.time()
    heard = A._call_gemini(contents, key(), "ar", TRANSCRIBE_SYSTEM).strip()
    A._note_speed("transcribe", time.time() - t0)
    if heard.upper().strip(". ") == "SILENCE":
        return ""
    return heard.strip().strip('"')


DESCRIBE_SYSTEM = ("You look at a product photo for a marketplace. Reply with one JSON object and nothing "
                   'else: {"name": "the thing in Arabic, as a shopper would say it", "category": "one or two '
                   'words", "keywords": ["three to six Arabic words for it"]}. If the photo has no product in '
                   'it, reply {"name": "", "category": "", "keywords": []}.')


def describe_image(raw: str) -> dict:
    mime, body = _data_url(raw, "image")
    contents = [{"parts": [{"text": "قولي ده إيه بالظبط كمنتج."},
                           {"inline_data": {"mime_type": mime, "data": body}}]}]
    t0 = time.time()
    out = A._call_gemini(contents, key(), "ar", DESCRIBE_SYSTEM).strip()
    A._note_speed("describe", time.time() - t0)
    start, end = out.find("{"), out.rfind("}")
    if start < 0 or end <= start:
        return {"name": "", "category": "", "keywords": []}
    try:
        d = json.loads(out[start:end + 1])
    except ValueError:
        return {"name": "", "category": "", "keywords": []}
    return {"name": str(d.get("name") or "")[:60], "category": str(d.get("category") or "")[:30],
            "keywords": [str(k)[:30] for k in (d.get("keywords") or []) if str(k).strip()][:6]}


# ---------- the two endpoints ----------
class VoiceIn(BaseModel):
    audio: str = Field(max_length=MAX_AUDIO + 200)
    lang: str = Field(default="ar", pattern=r"^(ar|en)$")


class PhotoIn(BaseModel):
    image: str = Field(max_length=MAX_IMAGE + 200)
    lang: str = Field(default="ar", pattern=r"^(ar|en)$")


def _who(cred, db: Session):
    """The same bearer the assistant uses: a buyer here, because a cart belongs to a buyer."""
    if not cred:
        return None
    try:
        kind, user, store = A._who(cred, db)
    except HTTPException:
        return None
    return user if kind == "buyer" else None


def _egp(n) -> str:
    return f"{n:,.0f}".replace(",", "٬") + " ج.م"


def _reply_voice(added: list, missing: list, lang: str) -> str:
    ar = lang != "en"
    bits = []
    for a in added:
        line = f"{a['name']} ×{a['qty']} من {a['store']}" if ar else f"{a['name']} ×{a['qty']} from {a['store']}"
        if a.get("also_at"):
            line += (" (وفيه كمان عند " if ar else " (also at ") + "، ".join(a["also_at"]) + ")"
        bits.append(line)
    out = []
    if bits:
        out.append(("حطيت في السلة: " if ar else "In your cart: ") + "، ".join(bits) + ("." if ar else "."))
    if missing:
        out.append(("مش لاقي في السوق: " if ar else "Not in the market: ") + "، ".join(f"«{x}»" for x in missing) + ".")
    if not bits and not missing:
        out.append("ماسمعتش حاجة أقدر أحطها في السلة. جرّب تقول اسم المنتج." if ar
                   else "I did not hear anything I can put in the cart. Try saying the product name.")
    if missing and bits:
        out.append("لو تقصد حاجة تانية قول اسمها زي ما هو مكتوب في المتجر." if ar
                   else "If you meant something else, say its name the way the store writes it.")
    return " ".join(out)


def _add_to_cart(db: Session, buyer, pid: int, qty: int):
    """The cart is the cart: the same endpoint the buyer's own button uses, stock checks and all."""
    from main import ItemIn, add_cart  # main imports this module at the bottom, so late is right
    add_cart(ItemIn(product_id=pid, quantity=qty), buyer, db)


@router.post("/assistant/voice")
def assistant_voice(body: VoiceIn, cred=Depends(A._bearer), db: Session = Depends(get_db)):
    """A spoken order becomes cart rows. The words are the model's; the products are the database's."""
    heard = transcribe(body.audio)
    ar = body.lang != "en"
    if not heard:
        return {"heard": "", "added": [], "missing": [], "needs_login": False,
                "reply": "ماسمعتش حاجة في التسجيل. جرّب تاني وأنا سامعك." if ar
                         else "I could not hear anything in that recording. Try again."}
    buyer = _who(cred, db)
    if not buyer:
        return {"heard": heard, "added": [], "missing": [], "needs_login": True,
                "reply": ("سمعت: «" + heard + "». بس محتاج تسجّل دخولك عشان أقدر أحط الحاجة في سلتك.") if ar
                         else ("I heard: \"" + heard + "\". Log in first so I can put it in your cart.")}
    rows = catalogue(db)
    added, missing = [], []
    for phrase in split_items(heard):
        got = best_match(db, phrase, rows)
        if not got["ok"]:
            if got["reason"] != "empty":
                missing.append(" ".join(meaningful(phrase)) or phrase)
            continue
        row = got["row"]
        qty = quantity_of(phrase)
        if not row["in_stock"]:
            missing.append(" ".join(meaningful(phrase)) or phrase)
            continue
        try:
            _add_to_cart(db, buyer, row["product"].id, qty)
        except HTTPException:
            missing.append(" ".join(meaningful(phrase)) or phrase)
            continue
        added.append({"product_id": row["product"].id, "name": row["product"].name, "qty": qty,
                      "store": row["store"].name, "price": row["price"],
                      "also_at": [o["store"].name for o in got.get("others", [])][:2]})
    return {"heard": heard, "added": added, "missing": missing, "needs_login": False,
            "reply": _reply_voice(added, missing, body.lang)}


@router.post("/assistant/photo")
def assistant_photo(body: PhotoIn, cred=Depends(A._bearer), db: Session = Depends(get_db)):
    """A picture of something she liked: what it is, and whether the market has it."""
    ar = body.lang != "en"
    what = describe_image(body.image)
    said = (what["name"] or "").strip()
    if not said and not what["keywords"]:
        return {"found": None, "weak": True, "what": "",
                "reply": "مش شايف منتج في الصورة دي. صوّر الحاجة نفسها وأنا أدور عليها." if ar
                         else "I can't see a product in that picture. Photograph the thing itself."}
    rows = catalogue(db)
    # the name first, then the keywords: a keyword alone is not enough to name a store
    got = best_match(db, said, rows) if said else {"ok": False, "reason": "none"}
    if not got["ok"] and what["keywords"]:
        got = best_match(db, " ".join([said] + what["keywords"]), rows)
    if not got["ok"]:
        if ar:
            head = f"ده «{said}»، " if said else ""
            reply = head + "ومش موجود في السوق دلوقتي. مش هقولك متجر غلط — لو عايزة، قوليلي الاسم اللي مكتوب عند المتجر وأنا أدور تاني."
        else:
            head = f'That is "{said}", and ' if said else "That "
            reply = head + "is not in the market right now. I won't name a shop that isn't right — tell me the name the store uses and I'll look again."
        return {"found": None, "weak": True, "what": said, "reply": reply}
    row = got["row"]
    price = _egp(row["price"]) if ar else f"{row['price']:,.0f} EGP"
    others = [o for o in got.get("others", [])][:2]
    if ar:
        reply = f"أيوه، ده «{row['product'].name}» عند {row['store'].name} بـ{price}."
        if others:
            reply += " وفيه كمان عند " + "، ".join(o["store"].name for o in others) + "."
        reply += " موجود دلوقتي." if row["in_stock"] else " بس ناقص من المخزون دلوقتي."
    else:
        reply = f"Yes: {row['product'].name} at {row['store'].name}, {price}."
        reply += " In stock now." if row["in_stock"] else " Out of stock right now."
    return {"found": {"product_id": row["product"].id, "name": row["product"].name,
                      "store": row["store"].name, "price": row["price"], "in_stock": row["in_stock"]},
            "weak": False, "what": said, "reply": reply}
