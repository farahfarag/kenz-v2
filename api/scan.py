"""KENZ-SCAN: filling the product form instead of typing it.

Two ways in, both of them end on the same form the seller already knows, and nothing is saved until
she presses save:

  POST /products/scan-link  {url}    reads a product page (its title, its price, its picture) and
                                     hands the form back filled. The picture is downloaded and kept
                                     with the product, so the shop does not depend on someone else's
                                     server staying up.
  POST /products/scan-image {image}  reads a photo of the product with the same Gemini key the cat
                                     uses, and guesses the name, a price and a category. A guess is a
                                     guess: it fills the form, it never saves anything.

Nothing here invents a price when the page does not say one: the field comes back empty instead.
"""
import base64
import json
import re
import urllib.error
import urllib.request

import jwt
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from db import get_db
import models as m

router = APIRouter()
_bearer = HTTPBearer(auto_error=False)

PAGE_MAX = 600_000      # bytes of a product page we are willing to read
IMG_MAX = 400_000       # bytes of a product picture we keep
UA = "Mozilla/5.0 (compatible; KenzBot/1.0; +https://kenz-pink.vercel.app)"
CATEGORIES = ("ملابس", "إكسسوارات", "شنط", "أحذية", "عام")


def _owner(cred: HTTPAuthorizationCredentials = Depends(_bearer), db: Session = Depends(get_db)) -> m.Store:
    """Only the store's own seller fills a product form."""
    if not cred or not cred.credentials:
        raise HTTPException(401, "Invalid token")
    try:
        from main import SECRET  # noqa: E402
        uid = int(jwt.decode(cred.credentials, SECRET, ["HS256"])["sub"])
    except Exception:
        raise HTTPException(401, "Invalid token")
    u = db.get(m.User, uid)
    if not u or u.role != "seller":
        raise HTTPException(403, "Sellers only")
    s = db.scalar(select(m.Store).where(m.Store.owner_id == u.id))
    if not s:
        raise HTTPException(404, "مفيش متجر على الحساب ده")
    return s


class LinkIn(BaseModel):
    url: str = Field(min_length=8, max_length=2000)


class ImageIn(BaseModel):
    image: str = Field(min_length=64, max_length=2_500_000)


def _get(url: str, cap: int, timeout: float = 8.0) -> tuple[bytes, str]:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw = r.read(cap + 1)
        ctype = (r.headers.get("Content-Type") or "").split(";")[0].strip().lower()
    if len(raw) > cap:
        raise HTTPException(413, "الصفحة كبيرة أوي، جرّب لينك منتج واحد")
    return raw, ctype


def _meta(html: str) -> dict:
    """The handful of tags shops put on a product page, read without a parser library."""
    out = {}
    for key, prop in (("title", "og:title"), ("image", "og:image"), ("price", "product:price:amount"),
                      ("price", "og:price:amount"), ("price", "product:sale_price:amount")):
        m1 = re.search(r'<meta[^>]+(?:property|name)=["\']%s["\'][^>]+content=["\']([^"\']+)["\']' % re.escape(prop), html, re.I)
        if not m1:
            m1 = re.search(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\']%s["\']' % re.escape(prop), html, re.I)
        if m1 and key not in out:
            out[key] = m1.group(1).strip()
    if "title" not in out:
        t = re.search(r"<title[^>]*>(.*?)</title>", html, re.I | re.S)
        if t:
            out["title"] = re.sub(r"\s+", " ", t.group(1)).strip()[:200]
    if "price" not in out:
        # JSON-LD, the way most shops describe a product
        for blob in re.findall(r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>', html, re.I | re.S):
            try:
                data = json.loads(blob)
            except ValueError:
                continue
            for node in (data if isinstance(data, list) else [data]):
                if not isinstance(node, dict):
                    continue
                offers = node.get("offers")
                if isinstance(offers, list) and offers:
                    offers = offers[0]
                if isinstance(offers, dict) and offers.get("price"):
                    out["price"] = str(offers["price"])
                    break
                if node.get("price"):
                    out["price"] = str(node["price"])
                    break
            if "price" in out:
                break
    return out


def _number(raw: str) -> float | None:
    """'1,250.00 EGP' -> 1250.0. Anything that is not a number comes back as nothing at all."""
    if not raw:
        return None
    m1 = re.search(r"\d[\d,.\s]*", raw.replace("\u066b", ".").replace("\u066c", ""))
    if not m1:
        return None
    digits = m1.group(0).replace(",", "").replace(" ", "")
    try:
        value = float(digits)
    except ValueError:
        return None
    return round(value, 2) if 0 <= value <= 10_000_000 else None


def _guess_category(name: str) -> str:
    n = (name or "").lower()
    for word, cat in (("حذاء", "أحذية"), ("شوز", "أحذية"), ("shoes", "أحذية"), ("sneaker", "أحذية"),
                      ("شنطة", "شنط"), ("حقيبة", "شنط"), ("bag", "شنط"), ("tote", "شنط"),
                      ("خاتم", "إكسسوارات"), ("سلسلة", "إكسسوارات"), ("إسورة", "إكسسوارات"), ("ring", "إكسسوارات"),
                      ("necklace", "إكسسوارات"), ("bracelet", "إكسسوارات"),
                      ("قميص", "ملابس"), ("فستان", "ملابس"), ("بلوزة", "ملابس"), ("بنطلون", "ملابس"),
                      ("تيشيرت", "ملابس"), ("jacket", "ملابس"), ("dress", "ملابس"), ("shirt", "ملابس"),
                      ("pants", "ملابس"), ("blouse", "ملابس")):
        if word in n:
            return cat
    return "عام"


@router.post("/products/scan-link")
def scan_link(body: LinkIn, s: m.Store = Depends(_owner)):
    """Read a product page and hand the form back filled. Nothing is saved here."""
    url = body.url.strip()
    if not re.match(r"^https?://", url, re.I):
        raise HTTPException(422, "اللينك لازم يبدأ بـ http أو https")
    try:
        raw, ctype = _get(url, PAGE_MAX)
    except HTTPException:
        raise
    except urllib.error.HTTPError as e:
        raise HTTPException(422, f"الصفحة دي مش بتفتح ({e.code})")
    except Exception:
        raise HTTPException(422, "مش قادر أفتح اللينك ده، جرّب لينك تاني أو صوّر المنتج")
    html = raw.decode("utf-8", "ignore")
    meta = _meta(html)
    name = (meta.get("title") or "").strip()[:120]
    if not name:
        raise HTTPException(422, "الصفحة دي مفيهاش اسم منتج، جرّب لينك المنتج نفسه مش الصفحة الرئيسية")
    image_url = ""
    pic = (meta.get("image") or "").strip()
    if pic:
        if pic.startswith("//"):
            pic = "https:" + pic
        elif pic.startswith("/"):
            from urllib.parse import urljoin
            pic = urljoin(url, pic)
        try:
            img, itype = _get(pic, IMG_MAX)
            if itype in ("image/jpeg", "image/png", "image/webp") and img:
                image_url = f"data:{itype};base64,{base64.b64encode(img).decode()}"
        except Exception:
            image_url = ""   # a picture that will not load is not a reason to fail the whole thing
    price = _number(meta.get("price", ""))
    return {"name": name, "price": price, "image_url": image_url, "category": _guess_category(name),
            "found": {"title": bool(meta.get("title")), "price": price is not None, "image": bool(image_url)},
            "source": url}


@router.post("/products/scan-image")
def scan_image(body: ImageIn, s: m.Store = Depends(_owner)):
    """Read a photo of the product and guess the name, a price and a category. A guess, never a save."""
    import assistant as a  # the same key, the same model chain the cat uses
    key = a.api_key()
    if not key:
        raise HTTPException(503, "القراءة من صورة محتاجة مفتاح Gemini في إعدادات السيرفر. اكتب المنتج بإيدك أو استورد من لينك.")
    head, _, b64 = body.image.partition(",")
    mime = "image/jpeg"
    if head.startswith("data:"):
        mime = (head[5:].split(";")[0] or "image/jpeg").strip()
    if mime not in ("image/jpeg", "image/png", "image/webp"):
        raise HTTPException(422, "الصورة لازم تكون JPG أو PNG")
    try:
        raw = base64.b64decode(b64 or body.image)
    except Exception:
        raise HTTPException(422, "الصورة مش مقروءة")
    if len(raw) > 1_800_000:
        raise HTTPException(413, "الصورة كبيرة، صوّرها تاني بجودة أقل")
    ask = ("اقرأ صورة المنتج دي وارجع JSON بس، من غير أي كلام تاني، بالشكل ده: "
           '{"name": "اسم المنتج بالعربي لو ينفع", "price": رقم أو 0, "category": "ملابس" أو "إكسسوارات" أو "شنط" أو "أحذية" أو "عام"}'
           ". لو مش واضح إنها منتج، رجّع name فاضي.")
    contents = [{"role": "user", "parts": [{"text": ask},
                                           {"inline_data": {"mime_type": mime, "data": base64.b64encode(raw).decode()}}]}]
    try:
        text = a._call_gemini(contents, key, "ar", "أنت تساعد صاحب متجر يضيف منتج من صورة. ردك JSON بس.")
    except HTTPException as e:
        raise HTTPException(e.status_code, e.detail if isinstance(e.detail, str) else "مش قادر أقرا الصورة دلوقتي")
    found = re.search(r"\{.*\}", text or "", re.S)
    data = {}
    if found:
        try:
            data = json.loads(found.group(0))
        except ValueError:
            data = {}
    name = str(data.get("name") or "").strip()[:120]
    if not name:
        raise HTTPException(422, "مش واضح في الصورة منتج، صوّر المنتج لوحده على خلفية سادة")
    try:
        price = round(float(data.get("price") or 0), 2)
    except (TypeError, ValueError):
        price = 0.0
    cat = str(data.get("category") or "").strip()
    return {"name": name, "price": price if price > 0 else None,
            "category": cat if cat in CATEGORIES else _guess_category(name),
            "image_url": f"data:{mime};base64,{base64.b64encode(raw).decode()}",
            "found": {"title": True, "price": price > 0, "image": True}, "source": "photo"}
