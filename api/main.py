import json, hashlib, hmac, os, re, secrets
from datetime import datetime, date, timedelta
from typing import Literal, Optional

import base64

import jwt
from fastapi import Depends, FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import inspect, select, func, delete, text, case
from sqlalchemy.exc import IntegrityError  # KENZ-STORE-DELETE: a key still pointing at the store
from sqlalchemy.orm import Session

from db import Base, engine, get_db
import models as m

import envload  # noqa: E402,F401  (reads api/.env if it exists)
import settlement as settle  # noqa: E402  KENZ-SETTLEMENT
from ownerpanel import router as owner_router  # noqa: E402  KENZ-OWNER-GATE
SECRET = os.getenv("SECRET_KEY") or "dev-secret-change-me"
Base.metadata.create_all(engine)


def _migrate_chat_files():
    """KENZ-CHAT-FILES: add the two attachment columns to a table that already exists. create_all only
    makes missing tables, so an older database needs these two lines. Safe to run on every start."""
    try:
        insp = inspect(engine)
        if "order_messages" not in insp.get_table_names():
            return
        have = [c["name"] for c in insp.get_columns("order_messages")]
        with engine.begin() as con:
            if "kind" not in have:
                con.execute(text("ALTER TABLE order_messages ADD COLUMN kind VARCHAR DEFAULT 'text'"))
            if "file" not in have:
                con.execute(text("ALTER TABLE order_messages ADD COLUMN file TEXT DEFAULT ''"))
    except Exception:  # a database we cannot inspect must not stop the app from starting
        pass


_migrate_chat_files()


def _migrate():
    """Add columns that older local databases do not have yet (keeps the user's data)."""
    from sqlalchemy import inspect, text
    insp = inspect(engine)
    want = {"products": ("colors", "VARCHAR DEFAULT '[]'"), "cart_items": ("color", "VARCHAR DEFAULT ''"),
            "order_items": ("color", "VARCHAR DEFAULT ''")}
    want_more = [("users", "avatar_url", "TEXT DEFAULT ''"), ("users", "phone", "VARCHAR DEFAULT ''"), ("users", "appearance", "VARCHAR DEFAULT ''"),
                 ("stores", "payment_methods", "VARCHAR DEFAULT 'cod'"), ("stores", "deposit_info", "TEXT DEFAULT ''"),
                 ("stores", "deposit_percent", "INTEGER DEFAULT 30"), ("stores", "contacts", "TEXT DEFAULT ''"),
                 ("orders", "payment_method", "VARCHAR DEFAULT 'cod'"), ("orders", "payment_status", "VARCHAR DEFAULT 'unpaid'"),
                 ("orders", "payment_proof", "TEXT DEFAULT ''"), ("orders", "status_updated_at", "TIMESTAMP"),
                 ("orders", "note", "TEXT DEFAULT ''"),
                 ("orders", "commission_percent", "NUMERIC(5,2) DEFAULT 0"),
                 ("orders", "commission_amount", "NUMERIC(10,2) DEFAULT 0"),
                 # KENZ-SHIPPING: delivery is priced by the store and kept on the order
                 ("stores", "shipping_fee", "NUMERIC(10,2) DEFAULT 0"),
                 ("stores", "free_shipping_over", "NUMERIC(10,2) DEFAULT 0"),
                 ("stores", "shipping_zones", "TEXT DEFAULT ''"),
                 ("orders", "governorate", "VARCHAR DEFAULT ''"),
                 ("orders", "shipping_fee", "NUMERIC(10,2) DEFAULT 0"),
                 # KENZ-TRANSFER: the merchant's InstaPay address and Vodafone Cash number
                 ("stores", "instapay", "VARCHAR DEFAULT ''"),
                 ("stores", "vodafone_cash", "VARCHAR DEFAULT ''"),
                 # KENZ-COMMISSION-DUE: the moment the money was confirmed on an order
                 ("orders", "commission_at", "TIMESTAMP"),
                 # KENZ-FIX-50: the product's own description, and the sizes it comes in
                 ("products", "description", "TEXT DEFAULT ''"),
                 ("products", "sizes", "VARCHAR DEFAULT '[]'"),
                 # KENZ-FIX-52: the size the buyer picked, on the cart line and on the order line
                 ("cart_items", "size", "VARCHAR DEFAULT ''"),
                 ("order_items", "size", "VARCHAR DEFAULT ''")]
    with engine.begin() as con:
        for table, (col, ddl) in want.items():
            if col not in [c["name"] for c in insp.get_columns(table)]:
                con.execute(text(f"ALTER TABLE {table} ADD COLUMN {col} {ddl}"))
        for table, col, ddl in want_more:
            if col not in [c["name"] for c in insp.get_columns(table)]:
                con.execute(text(f"ALTER TABLE {table} ADD COLUMN {col} {ddl}"))


_migrate()

app = FastAPI(title="ShopPilot API", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
bearer = HTTPBearer(auto_error=False)


@app.exception_handler(Exception)
async def _any_error(request, exc):  # keep CORS headers on crashes so the browser shows the real answer
    from fastapi.responses import JSONResponse
    print("SERVER ERROR:", type(exc).__name__, exc)
    return JSONResponse({"detail": "server error"}, status_code=500, headers={"access-control-allow-origin": "*"})
import otp as _otp  # noqa: E402  (login by one-time code, see otp.py)
app.include_router(_otp.router)
import google_auth as _g  # KENZ-GOOGLE
app.include_router(_g.router)  # KENZ-GOOGLE


# ---------- helpers ----------
def hash_pw(pw: str) -> str:
    salt = secrets.token_hex(8)
    return salt + "$" + hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), 100_000).hex()


def check_pw(pw: str, stored: str) -> bool:
    salt, h = stored.split("$")
    return hmac.compare_digest(h, hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), 100_000).hex())


def make_token(user: m.User) -> str:
    return jwt.encode({"sub": str(user.id), "role": user.role, "exp": datetime.utcnow() + timedelta(days=7)}, SECRET, "HS256")


def current_user(cred: HTTPAuthorizationCredentials = Depends(bearer), db: Session = Depends(get_db)) -> m.User:
    if not cred:
        raise HTTPException(401, "Login required")
    try:
        uid = int(jwt.decode(cred.credentials, SECRET, ["HS256"])["sub"])
    except Exception:
        raise HTTPException(401, "Invalid token")
    user = db.get(m.User, uid)
    if not user:
        raise HTTPException(401, "Invalid token")
    # KENZ-TEAM: an invited person joins the store the moment they log in, whatever way they logged in
    if user.role != "seller":
        try:
            user = _team.promote(db, user)
        except Exception as _x:
            print("TEAM promote failed:", type(_x).__name__, _x)
    return user


def seller_store(user: m.User = Depends(current_user), db: Session = Depends(get_db)) -> m.Store:
    # KENZ-TEAM: the owner first, then anybody invited onto this store (see team.py)
    store = db.scalar(select(m.Store).where(m.Store.owner_id == user.id))
    if store:
        return store
    try:
        import team as _team
        store = _team.store_for_member(db, user)
    except Exception as _x:
        print("TEAM store lookup failed:", type(_x).__name__, _x)
        store = None
    if store:
        return store
    if user.role != "seller":
        raise HTTPException(403, "Sellers only")
    raise HTTPException(409, "Create your store first")


def buyer(user: m.User = Depends(current_user)) -> m.User:
    if user.role not in ("buyer", "seller"):
        raise HTTPException(403, "Buyers only")
    return user


def colors_of(p: m.Product) -> list:
    try:
        return json.loads(p.colors or "[]")
    except ValueError:
        return []


IMG_PATH = "/public/img"


def is_data_image(u: str) -> bool:
    return bool(u) and u.startswith("data:image/")


def img_ref(u: str, path: str) -> str:
    """A picture kept inside the row (a data URL) becomes a short, cacheable link, so a list of products
    is a few kilobytes instead of a few megabytes. Anything else (an outside URL) passes through."""
    if not u:
        return ""
    if not is_data_image(u):
        return u
    return f"{IMG_PATH}/{path}?v={hashlib.md5(u.encode()).hexdigest()[:10]}"


def colors_out(p: m.Product) -> list:
    return _colors_json(p.colors, p.id)


# ---------- KENZ-EGRESS: a listing must not drag the pictures out of the database ----------
# A product photo is stored inside its row as a data URL, so a plain select of the row pulled the whole
# picture out of Postgres on every listing - megabytes of transfer to build a few kilobytes of JSON, and
# on a database with a monthly transfer allowance that allowance runs out and the site stops. These
# helpers ask the database for a short signature of the picture instead (its length and its first few
# bytes), which is all the cache-busting version in the link needs. The bytes move only when a browser
# actually asks for the image.
def _img_sig():
    """The picture's link version, computed by the database: its length and a short fingerprint of it.
    Nothing about the picture itself comes back over the wire."""
    img = m.Product.image_url
    return (case((img.like("data:image/%"), None), else_=img).label("img_url"),
            func.length(img).label("img_len"),
            func.substr(func.md5(img), 1, 10).label("img_ver"))


LIGHT_COLS = (m.Product.id, m.Product.store_id, m.Product.name, m.Product.category, m.Product.price,
              m.Product.cost, m.Product.quantity, m.Product.min_quantity, m.Product.colors,
              m.Product.description, m.Product.sizes) + _img_sig()


def _img_from_sig(url, n, ver, path) -> str:
    if url:
        return url
    if not n:
        return ""
    return f"{IMG_PATH}/{path}?v={ver or '0'}"


def _sizes_json(raw) -> list:
    """KENZ-FIX-50: the sizes a product comes in, as a plain list of words."""
    try:
        got = json.loads(raw or "[]")
    except ValueError:
        return []
    return [str(x)[:12] for x in got if str(x).strip()][:12]


def _colors_json(raw, pid) -> list:
    try:
        cols = json.loads(raw or "[]")
    except ValueError:
        return []
    return [{**c, "image_url": img_ref(c.get("image_url", ""), f"c/{pid}/{i}")} for i, c in enumerate(cols)]


def light_product(row) -> dict:
    """One product as the API shows it, from a row that never carried the picture's bytes."""
    d = row._mapping if hasattr(row, "_mapping") else row
    return {"id": d["id"], "store_id": d["store_id"], "name": d["name"], "category": d["category"],
            "price": float(d["price"]), "cost": float(d["cost"]), "quantity": d["quantity"],
            "min_quantity": d["min_quantity"],
            "image_url": _img_from_sig(d["img_url"], d["img_len"], d["img_ver"], f"p/{d['id']}"),
            "colors": _colors_json(d["colors"], d["id"]),
            "description": d.get("description") or "",
            "sizes": _sizes_json(d.get("sizes")),
            "low_stock": d["quantity"] <= d["min_quantity"]}


def light_products(db: Session, *where, order=None) -> list:
    stmt = select(*LIGHT_COLS)
    if where:
        stmt = stmt.where(*where)
    if order is not None:
        stmt = stmt.order_by(*order) if isinstance(order, (list, tuple)) else stmt.order_by(order)
    return [light_product(r) for r in db.execute(stmt).all()]


def pick_size(p: m.Product, size: str) -> str:
    """KENZ-FIX-52: the size the buyer picked. A product with no sizes stays exactly as it was - an
    empty size, no question asked. A product with sizes only takes one of them."""
    sizes = _sizes_json(p.sizes)
    if not sizes:
        return ""
    want = (size or "").strip()
    if not want:
        return sizes[0]
    if want not in sizes:
        raise HTTPException(400, f"المقاس ده مش متاح لـ {p.name}")
    return want


def pick_color(p: m.Product, color: str) -> str:
    """Product with colors: the color must be one of them (first one if none given)."""
    names = [c["name"] for c in colors_of(p)]
    if not names:
        return ""
    if not color:
        return names[0]
    if color not in names:
        raise HTTPException(400, f"اللون غير متاح لـ {p.name}")
    return color


def product_out(p: m.Product):
    return {"id": p.id, "store_id": p.store_id, "name": p.name, "category": p.category, "price": float(p.price),
            "cost": float(p.cost), "quantity": p.quantity, "min_quantity": p.min_quantity,
            "image_url": img_ref(p.image_url, f"p/{p.id}"), "colors": colors_out(p),
            "description": p.description or "", "sizes": _sizes_json(p.sizes),
            "low_stock": p.quantity <= p.min_quantity}


def methods_of(s: m.Store) -> list:
    got = [x for x in (s.payment_methods or "cod").split(",") if x in PAY]
    return got or ["cod"]


# ---------- KENZ-ADDITIONS: seller accounts, stars on the cards, coupon in the cart ----------
CONTACT_PLATFORMS = ("whatsapp", "instagram", "facebook", "telegram", "tiktok")


def contacts_of(s: m.Store) -> list:
    """The accounts a store shows to buyers: known platform, short value, nothing empty."""
    try:
        rows = json.loads(s.contacts or "[]")
    except ValueError:
        return []
    out = []
    for r in rows if isinstance(rows, list) else []:
        p = str((r or {}).get("p", "")).strip().lower()
        v = str((r or {}).get("v", "")).strip()[:120]
        if p in CONTACT_PLATFORMS and v:
            out.append({"p": p, "v": v})
    return out


def _seed(pid: int, salt: str) -> int:
    return int(hashlib.sha256(f"{salt}:{pid}".encode()).hexdigest()[:8], 16)


def market_stats(pid: int) -> dict:
    """Stars and review count for the market card. The rating is a seeded demo value: v1 collects no
    reviews, so it is made once per product and stays the same on every reload. How many a shop sold
    is the seller's own number, so it is not part of this and never reaches the buyer."""
    stars = 4.2 + (_seed(pid, "stars") % 8) / 10
    return {"rating": round(min(5.0, stars), 1), "reviews": 3 + _seed(pid, "reviews") % 25}


# KENZ-COUPON: the codes are made by the stores themselves now, in the coupons table (see coupons.py).
# The one hardcoded demo code is gone with them.

# KENZ-SHIPPING: the governorates a buyer picks from, and what the store charges to each one.
GOVERNORATES = ("القاهرة", "الجيزة", "الإسكندرية", "القليوبية", "الشرقية", "الدقهلية", "الغربية", "المنوفية",
                "البحيرة", "كفر الشيخ", "دمياط", "بورسعيد", "الإسماعيلية", "السويس", "شمال سيناء", "جنوب سيناء",
                "بني سويف", "الفيوم", "المنيا", "أسيوط", "سوهاج", "قنا", "الأقصر", "أسوان", "البحر الأحمر",
                "الوادي الجديد", "مطروح")


def zones_of(store: "m.Store") -> dict:
    """The per-governorate prices a store set: {"دمياط": 30}. Anything else falls back to the flat fee."""
    try:
        raw = json.loads(store.shipping_zones or "{}")
    except ValueError:
        return {}
    if not isinstance(raw, dict):
        return {}
    out = {}
    for k, v in raw.items():
        name = str(k).strip()
        if name in GOVERNORATES:
            try:
                price = float(v)
            except (TypeError, ValueError):
                continue
            if price >= 0:
                out[name] = round(min(price, 2000.0), 2)
    return out


def shipping_of(store: "m.Store", subtotal: float, governorate: str = "") -> float:
    """What one store charges to deliver one order to one governorate: the price the store set for
    that governorate, or its flat fee, and nothing once the order is big enough. A store that set no
    fee ships free, and free_shipping_over 0 means "never free"."""
    zones = zones_of(store)
    fee = float(zones.get((governorate or "").strip(), store.shipping_fee or 0))
    over = float(store.free_shipping_over or 0)
    if fee <= 0:
        return 0.0
    if over > 0 and subtotal >= over:
        return 0.0
    return round(fee, 2)


def order_out(db: Session, o: m.Order, proof: bool = False, money: bool = False):
    """One order as the API shows it. proof=True adds the receipt image itself (the seller's own list);
    everywhere else only has_proof is sent, so a list of orders stays small.
    KENZ-COMMISSION-VISIBLE: money=True adds the store's own commission on this order. Only the store
    that owns the order is ever answered with it; a buyer's copy never carries it."""
    items = db.scalars(select(m.OrderItem).where(m.OrderItem.order_id == o.id)).all()
    # KENZ-ITEM-NAME: each line carries the product's name as it is now. Deleting a product only marks
    # it inactive, so its row - and its name - is still there, and an old order reads "حقيبة جلد" instead
    # of "منتج 19". One extra read per order, and nothing is invented when the row is really gone.
    names = {r[0]: r[1] for r in db.execute(
        select(m.Product.id, m.Product.name).where(
            m.Product.id.in_([i.product_id for i in items]))).all()} if items else {}
    subtotal = sum(float(i.unit_price) * i.quantity for i in items)
    ship = float(o.shipping_fee or 0)
    total = round(subtotal + ship, 2)
    st = db.get(m.Store, o.store_id)
    pm = o.payment_method or "cod"
    out = {"payment_method": pm, "payment_status": o.payment_status or "unpaid",
           "subtotal": round(subtotal, 2), "shipping_fee": ship, "governorate": o.governorate or "",
           "deposit_due": round(total * (st.deposit_percent or 30) / 100) if pm == "deposit" and st else 0,
           "deposit_info": (st.deposit_info or "") if pm == "deposit" and st else "",
           "id": o.id, "store_id": o.store_id, "store_name": st.name if st else "",
           "customer_name": o.customer_name, "customer_phone": o.customer_phone,
           "address": o.address, "status": o.status, "source": o.source, "created_at": o.created_at.isoformat(),
           "status_updated_at": (o.status_updated_at or o.created_at).isoformat(),
           "note": o.note or "",
           "has_proof": bool(o.payment_proof),
           "items": [{"product_id": i.product_id, "name": names.get(i.product_id, ""), "quantity": i.quantity,
                      "unit_price": float(i.unit_price), "color": i.color or "", "size": i.size or ""} for i in items],
           "total": total}
    if proof:
        out["payment_proof"] = o.payment_proof or ""
    if money:
        out["commission_percent"] = float(o.commission_percent or 0)
        out["commission_amount"] = round(float(o.commission_amount or 0), 2)
        out["commission_at"] = o.commission_at.isoformat() if o.commission_at else ""
    return out


def move_stock(db: Session, product: m.Product, change: int, reason: str):
    product.quantity += change
    db.add(m.StockMovement(product_id=product.id, change=change, reason=reason))


# ---------- schemas ----------
class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    name: str = ""
    role: Literal["seller", "buyer"]


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class StoreIn(BaseModel):
    name: str = Field(min_length=1)
    slug: str = Field(min_length=2, pattern=r"^[a-z0-9-]+$")
    description: str = ""
    logo_url: str = ""


class ColorIn(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    hex: str = "#999999"
    image_url: str = ""


class ProductIn(BaseModel):
    name: str = Field(min_length=1)
    category: str = ""
    price: float = Field(ge=0)
    cost: float = Field(default=0, ge=0)
    quantity: int = Field(default=0, ge=0)
    min_quantity: int = Field(default=0, ge=0)
    image_url: str = ""
    colors: list[ColorIn] = []
    description: str = ""
    sizes: list[str] = []


class StockIn(BaseModel):
    change: int
    reason: str = "manual"


class ItemIn(BaseModel):
    product_id: int
    quantity: int = Field(ge=1)
    color: str = ""
    size: str = ""


class ManualOrderIn(BaseModel):
    customer_name: str = Field(min_length=1)
    customer_phone: str = ""
    address: str = ""
    source: Literal["instagram", "whatsapp", "other"] = "other"
    items: list[ItemIn] = Field(min_length=1)
    # KENZ-MANUAL-SHIP: a manual order carries the store's real delivery price instead of zero; the
    # caller may send its own number and it wins.
    shipping: Optional[float] = None


class StatusIn(BaseModel):
    status: Literal["new", "shipped", "delivered", "canceled"]


class ExpenseIn(BaseModel):
    category: str = Field(min_length=1)
    amount: float = Field(gt=0)
    note: str = ""
    spent_at: Optional[date] = None


class CheckoutIn(BaseModel):
    payment_method: Literal["cod", "deposit", "instapay", "vodafone"] = "cod"
    customer_name: str = Field(min_length=1)
    customer_phone: str = Field(min_length=5)
    address: str = Field(min_length=6)
    governorate: str = Field(default="", max_length=40)  # KENZ-SHIPPING: which governorate it goes to
    coupon: str = ""  # KENZ-COUPON: a code the store itself made (see coupons.py)
    proof_image: str = Field(default="", max_length=1_200_000)  # KENZ-PROOF: transfer receipt (deposit only)
    note: str = Field(default="", max_length=500)  # KENZ-NOTE: optional note from the customer


# ---------- basics + auth ----------
@app.get("/health")
def health():
    # KENZ-HEALTH: the app's own name. It read ShopPilot long after the site, the tab and the emails
    # were Kenz, and it is the one page anybody can open to see what is running.
    return {"status": "ok", "app": "Kenz", "version": "1.0.0"}


@app.post("/auth/register", status_code=201)
def register(body: RegisterIn, db: Session = Depends(get_db)):
    if db.scalar(select(m.User).where(m.User.email == body.email.lower())):
        raise HTTPException(409, "Email already used")
    u = m.User(email=body.email.lower(), name=body.name, password_hash=hash_pw(body.password), role=body.role)
    db.add(u); db.commit()
    return {"token": make_token(u), "role": u.role, "name": u.name}


_FAILS: dict = {}  # email -> recent failed login times (login lock)


@app.post("/auth/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    key = body.email.lower()
    now = datetime.utcnow()
    fails = [t for t in _FAILS.get(key, []) if t > now - timedelta(minutes=10)]
    if len(fails) >= 5:
        raise HTTPException(429, "محاولات كتير. جرّب بعد 10 دقايق أو ادخل بكود")
    u = db.scalar(select(m.User).where(m.User.email == key))
    if not u or not check_pw(body.password, u.password_hash):
        _FAILS[key] = fails + [now]
        raise HTTPException(401, "Wrong email or password")
    _FAILS.pop(key, None)
    return {"token": make_token(u), "role": u.role, "name": u.name}


THEMES = ("kenz", "ocean", "warm")
MODES = ("system", "light", "dark")


def _appearance(u: m.User) -> dict:
    try:
        d = json.loads(u.appearance or "{}")
    except ValueError:
        d = {}
    theme = d.get("theme") if d.get("theme") in THEMES else "kenz"
    mode = d.get("mode") if d.get("mode") in MODES else "system"
    return {"theme": theme, "mode": mode}


def _me(u: m.User):
    return {"appearance": _appearance(u), "id": u.id, "email": u.email, "name": u.name, "role": u.role, "avatar_url": u.avatar_url or "",
            "created_at": u.created_at.isoformat() if u.created_at else ""}


class ProfileIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    avatar_url: str = Field(default="", max_length=400_000)


class EmailIn(BaseModel):
    email: EmailStr
    current_password: str


class PasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=6, max_length=100)


@app.get("/me")
def me(user: m.User = Depends(current_user)):
    return _me(user)


class AppearanceIn(BaseModel):
    theme: Literal["kenz", "ocean", "warm"] = "kenz"
    mode: Literal["system", "light", "dark"] = "system"


@app.get("/me/appearance")
def get_appearance(user: m.User = Depends(current_user)):
    return _appearance(user)


@app.put("/me/appearance")
def set_appearance(body: AppearanceIn, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    user.appearance = json.dumps({"theme": body.theme, "mode": body.mode})
    db.commit()
    return _appearance(user)


@app.put("/me")
def update_me(body: ProfileIn, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    if body.avatar_url and not body.avatar_url.startswith("data:image/"):
        raise HTTPException(422, "Bad image")
    user.name = body.name.strip(); user.avatar_url = body.avatar_url
    db.commit()
    return _me(user)


@app.post("/me/email")
def change_email(body: EmailIn, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    if not check_pw(body.current_password, user.password_hash):
        raise HTTPException(403, "Wrong password")
    new = body.email.lower()
    other = db.scalar(select(m.User).where(m.User.email == new))
    if other and other.id != user.id:
        raise HTTPException(409, "Email already used")
    user.email = new; db.commit()
    return _me(user)


@app.post("/me/password")
def change_password(body: PasswordIn, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    if not check_pw(body.current_password, user.password_hash):
        raise HTTPException(403, "Wrong password")
    user.password_hash = hash_pw(body.new_password); db.commit()
    return {"ok": True}


# ---------- seller: store ----------
@app.post("/store", status_code=201)
def create_store(body: StoreIn, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    if user.role != "seller":
        raise HTTPException(403, "Sellers only")
    if db.scalar(select(m.Store).where(m.Store.owner_id == user.id)):
        raise HTTPException(409, "You already have a store")
    if db.scalar(select(m.Store).where(m.Store.slug == body.slug)):
        raise HTTPException(409, "Slug already used")
    s = m.Store(owner_id=user.id, **body.model_dump())
    db.add(s); db.commit()
    return {"id": s.id, **body.model_dump()}


@app.get("/store")
def get_store(s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    return {"id": s.id, "name": s.name, "slug": s.slug, "description": s.description, "logo_url": s.logo_url,
            "payment_methods": methods_of(s), "deposit_info": s.deposit_info or "", "deposit_percent": s.deposit_percent or 30,
            "shipping_fee": float(s.shipping_fee or 0), "free_shipping_over": float(s.free_shipping_over or 0),
            "shipping_zones": zones_of(s),
            "instapay": s.instapay or "", "vodafone_cash": s.vodafone_cash or "",
            "settlement_blocked": settle.blocked(db, s.id), "settlement_owed": settle.owed_total(db, s.id),
            "contacts": contacts_of(s)}


# KENZ-TRANSFER: cod and the deposit, plus the two ways a buyer really sends money to the merchant
PAY = ("cod", "deposit", "instapay", "vodafone")
TRANSFER = ("instapay", "vodafone")


class ContactIn(BaseModel):
    p: str = ""
    v: str = Field(default="", max_length=120)


class StoreEditIn(BaseModel):
    name: str = Field(min_length=1)
    description: str = ""
    logo_url: str = ""
    payment_methods: list[Literal["cod", "deposit", "instapay", "vodafone"]] = Field(default=["cod"], min_length=1)
    deposit_info: str = Field(default="", max_length=300)
    deposit_percent: int = Field(default=30, ge=5, le=90)
    contacts: Optional[list[ContactIn]] = None  # KENZ-ADDITIONS: WhatsApp / Instagram / Facebook / Telegram / TikTok
    # KENZ-SHIPPING: what delivery costs and when it is free. None keeps what the store already has.
    shipping_fee: Optional[float] = Field(default=None, ge=0, le=2000)
    free_shipping_over: Optional[float] = Field(default=None, ge=0, le=1_000_000)
    shipping_zones: Optional[dict[str, float]] = None  # KENZ-SHIPPING-ZONES: per-governorate prices
    # KENZ-TRANSFER: where a buyer sends an InstaPay or Vodafone Cash transfer
    instapay: str = Field(default="", max_length=120)
    vodafone_cash: str = Field(default="", max_length=40)


@app.put("/store")
def edit_store(body: StoreEditIn, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    s.name, s.description, s.logo_url = body.name, body.description, body.logo_url
    pm = [x for x in PAY if x in body.payment_methods]
    if "deposit" in pm and not body.deposit_info.strip():
        raise HTTPException(422, "اكتب بيانات استلام العربون (رقم أو حساب)")
    # KENZ-TRANSFER: a transfer method without a number to transfer to would leave the buyer stuck
    if "instapay" in pm and len(body.instapay.strip()) < 3:
        raise HTTPException(422, "اكتب حساب إنستاباي اللي العميل يحوّل عليه")
    if "vodafone" in pm and len(re.sub(r"\D", "", body.vodafone_cash)) < 9:
        raise HTTPException(422, "اكتب رقم فودافون كاش اللي العميل يحوّل عليه")
    s.instapay = body.instapay.strip()[:120]
    s.vodafone_cash = body.vodafone_cash.strip()[:40]
    s.payment_methods = ",".join(pm); s.deposit_info = body.deposit_info.strip(); s.deposit_percent = body.deposit_percent
    # KENZ-SHIPPING: a screen that does not send them leaves the saved delivery settings alone
    if body.shipping_fee is not None:
        s.shipping_fee = round(body.shipping_fee, 2)
    if body.free_shipping_over is not None:
        s.free_shipping_over = round(body.free_shipping_over, 2)
    if body.shipping_zones is not None:
        keep = {}
        for k, v in body.shipping_zones.items():
            name = str(k).strip()
            if name not in GOVERNORATES:
                continue
            try:
                price = float(v)
            except (TypeError, ValueError):
                continue
            if price >= 0:
                keep[name] = round(min(price, 2000.0), 2)
        s.shipping_zones = json.dumps(keep, ensure_ascii=False) if keep else ""
    # KENZ-ADDITIONS: keep only known platforms with a value, so a stray row cannot show up on the store page.
    # None means the screen did not send this field, and the saved accounts stay as they are.
    if body.contacts is not None:
        s.contacts = json.dumps([{"p": c.p.strip().lower(), "v": c.v.strip()} for c in body.contacts
                                 if c.p.strip().lower() in CONTACT_PLATFORMS and c.v.strip()], ensure_ascii=False)
    db.commit()
    return get_store(s, db)


class StoreDeleteIn(BaseModel):
    """KENZ-STORE-DELETE: the confirmation is the store's own name, typed exactly."""
    confirm: str = ""


@app.delete("/store")
def delete_store(body: StoreDeleteIn, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    """KENZ-STORE-DELETE: the owner removes her own store, from the store page in her settings.

    Until now only the owner panel could do this, so a merchant who wanted to start over had to ask.
    Everything that hangs off the store goes with it, children first, because Neon enforces the keys:
    chat messages and read marks, the order lines, the orders, the cart lines and stock moves, the
    products, then expenses, coupons, settlements, plan payments, the team, and the store itself.
    A copy is taken first, in the same transaction (KENZ-UNDO), so the owner panel can put it back.
    The account, its plan and the person's login stay exactly as they are."""
    st = db.scalar(select(m.Store).where(m.Store.owner_id == user.id))
    if not st:
        raise HTTPException(404, "المتجر مش موجود")
    if (body.confirm or "").strip() != (st.name or "").strip():
        raise HTTPException(400, "اسم المتجر مش مطابق. اكتبه بالظبط عشان يتمسح.")
    from team import StoreMember, PlanPayment
    import undo as _undo
    sid, name = st.id, st.name
    try:
        _undo.take(db, "store", name, sid)
    except _undo.SnapshotTooBig as big:
        raise HTTPException(413, f"المتجر ده كبير على النسخة الاحتياطية ({round(big.size / 1048576)} ميجا).")
    deleted = {}
    order_ids = [o.id for o in db.scalars(select(m.Order).where(m.Order.store_id == sid)).all()]
    product_ids = [p.id for p in db.scalars(select(m.Product).where(m.Product.store_id == sid)).all()]
    try:
        if order_ids:
            deleted["order_messages"] = int(db.execute(delete(m.OrderMessage)
                .where(m.OrderMessage.order_id.in_(order_ids))).rowcount or 0)
            deleted["chat_reads"] = int(db.execute(delete(m.ChatRead)
                .where(m.ChatRead.order_id.in_(order_ids))).rowcount or 0)
            deleted["order_items"] = int(db.execute(delete(m.OrderItem)
                .where(m.OrderItem.order_id.in_(order_ids))).rowcount or 0)
            deleted["orders"] = int(db.execute(delete(m.Order)
                .where(m.Order.id.in_(order_ids))).rowcount or 0)
        if product_ids:
            deleted["cart_items"] = int(db.execute(delete(m.CartItem)
                .where(m.CartItem.product_id.in_(product_ids))).rowcount or 0)
            deleted["stock_movements"] = int(db.execute(delete(m.StockMovement)
                .where(m.StockMovement.product_id.in_(product_ids))).rowcount or 0)
            deleted["products"] = int(db.execute(delete(m.Product)
                .where(m.Product.id.in_(product_ids))).rowcount or 0)
        deleted["expenses"] = int(db.execute(delete(m.Expense).where(m.Expense.store_id == sid)).rowcount or 0)
        deleted["coupons"] = int(db.execute(delete(m.Coupon).where(m.Coupon.store_id == sid)).rowcount or 0)
        deleted["settlements"] = int(db.execute(delete(m.Settlement).where(m.Settlement.store_id == sid)).rowcount or 0)
        deleted["plan_payments"] = int(db.execute(delete(PlanPayment).where(PlanPayment.store_id == sid)).rowcount or 0)
        deleted["team"] = int(db.execute(delete(StoreMember).where(StoreMember.store_id == sid)).rowcount or 0)
        deleted["stores"] = int(db.execute(delete(m.Store).where(m.Store.id == sid)).rowcount or 0)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "المتجر ما اتمسحش. في حاجة لسه مربوطة بيه، ومحتاجة تتشال الأول.")
    return {"ok": True, "store": name, "deleted": deleted}


def product_data(body: ProductIn) -> dict:
    d = body.model_dump()
    d["colors"] = json.dumps(d["colors"], ensure_ascii=False)
    d["sizes"] = json.dumps(d.get("sizes") or [], ensure_ascii=False)
    return d


# ---------- seller: products + stock ----------
@app.post("/products", status_code=201)
def add_product(body: ProductIn, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    p = m.Product(store_id=s.id, **product_data(body))
    db.add(p); db.flush()
    if p.quantity:
        db.add(m.StockMovement(product_id=p.id, change=p.quantity, reason="initial"))
    db.commit()
    return product_out(p)


@app.get("/products")
def my_products(s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    # KENZ-EGRESS: the list carries the picture's link, never the picture
    return light_products(db, m.Product.store_id == s.id, m.Product.active == 1)


def own_product(db: Session, s: m.Store, pid: int) -> m.Product:
    p = db.get(m.Product, pid)
    if not p or p.store_id != s.id or not p.active:
        raise HTTPException(404, "Product not found")
    return p


@app.put("/products/{pid}")
def edit_product(pid: int, body: ProductIn, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    p = own_product(db, s, pid)
    diff = body.quantity - p.quantity
    # a picture that comes back as one of our own short links means "keep the one already stored"
    keep_img = p.image_url if body.image_url.startswith(IMG_PATH) else ""
    kept_cols = {c.get("name"): c.get("image_url", "") for c in colors_of(p)}
    for k, v in product_data(body).items():
        setattr(p, k, v)
    if keep_img:
        p.image_url = keep_img
    if any(c.image_url.startswith(IMG_PATH) for c in body.colors):
        cols = colors_of(p)
        for c in cols:
            if str(c.get("image_url", "")).startswith(IMG_PATH):
                c["image_url"] = kept_cols.get(c.get("name"), "")
        p.colors = json.dumps(cols, ensure_ascii=False)
    if diff:
        db.add(m.StockMovement(product_id=p.id, change=diff, reason="edit"))
    db.commit()
    return product_out(p)


@app.delete("/products/{pid}", status_code=204)
def delete_product(pid: int, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    own_product(db, s, pid).active = 0  # soft delete keeps order history intact
    db.commit()


@app.post("/products/{pid}/stock")
def change_stock(pid: int, body: StockIn, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    p = own_product(db, s, pid)
    if p.quantity + body.change < 0:
        raise HTTPException(400, "Stock cannot go below zero")
    move_stock(db, p, body.change, body.reason)
    db.commit()
    return product_out(p)


# ---------- KENZ-STOCK-ALERTS + KENZ-PRICING (see advisor.py) ----------
@app.get("/inventory/dead")
def inventory_dead(days: int = 60, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    """Stock that has not sold in `days`, with the money paid for it."""
    import advisor
    return advisor.dead_stock(db, s, days)


@app.get("/inventory/restock")
def inventory_restock(days: int = 30, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    """What is about to run out, from how fast it really sells."""
    import advisor
    return advisor.restock(db, s, days)


@app.get("/pricing/suggest")
def pricing_suggest(cost: float = 0, price: float = 0, category: str = "",
                    s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    """A price to aim at, from the cost and what the market charges for the same thing."""
    import advisor
    return advisor.pricing(db, s, cost, price, category)


@app.get("/inventory/low")
def low_stock(s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    # KENZ-EGRESS: links, not pictures
    return light_products(db, m.Product.store_id == s.id, m.Product.active == 1,
                          m.Product.quantity <= m.Product.min_quantity)


# ---------- seller: orders ----------
def create_order(db: Session, store_id: int, items: list[ItemIn], discount: int = 0, **fields) -> m.Order:
    o = m.Order(store_id=store_id, **fields)
    db.add(o); db.flush()
    order_total = 0.0
    for it in items:
        p = db.get(m.Product, it.product_id)
        if not p or p.store_id != store_id or not p.active:
            raise HTTPException(404, f"Product {it.product_id} not found")
        if p.quantity < it.quantity:
            raise HTTPException(400, f"Not enough stock for {p.name}")
        price = round(float(p.price) * (100 - discount) / 100, 2) if discount else p.price  # KENZ-ADDITIONS: coupon
        db.add(m.OrderItem(order_id=o.id, product_id=p.id, quantity=it.quantity, unit_price=price, unit_cost=p.cost,
                           color=pick_color(p, it.color), size=pick_size(p, it.size)))
        move_stock(db, p, -it.quantity, f"order {o.id}")
        order_total += float(price) * it.quantity
    # KENZ-COMMISSION: every order carries the platform's share, frozen at the rate in force right now
    # and stored on the order itself, so the number on the owner's page never has to be recalculated
    # from a rate that has since changed.
    o.commission_percent = commission_percent()
    o.commission_amount = commission_for(order_total, o.commission_percent)
    return o


@app.post("/orders/manual", status_code=201)
def manual_order(body: ManualOrderIn, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    try:
        fee = float(body.shipping) if body.shipping is not None else float(s.shipping_fee or 0)
        o = create_order(db, s.id, body.items, customer_name=body.customer_name, customer_phone=body.customer_phone,
                         address=body.address, source=body.source, shipping_fee=fee)
        db.commit()
    except HTTPException:
        db.rollback(); raise
    return order_out(db, o)


@app.get("/orders")
def seller_orders(status: Optional[str] = None, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    q = select(m.Order).where(m.Order.store_id == s.id).order_by(m.Order.id.desc())
    if status:
        q = q.where(m.Order.status == status)
    return [order_out(db, o, proof=True, money=True) for o in db.scalars(q)]


# KENZ-BULK-CONFIRM: she is not going to confirm every transfer one by one. Today's transfers can be
# confirmed in one press, and the button says how many and how much before she presses it.
def _transfers_today(db: Session, s: m.Store):
    from commission import CAIRO_OFFSET_HOURS
    from datetime import datetime as _dt, timedelta as _td
    today = (_dt.utcnow() + _td(hours=CAIRO_OFFSET_HOURS)).date()
    out = []
    for o in db.scalars(select(m.Order).where(m.Order.store_id == s.id,
                                              m.Order.payment_status == "transfer_pending")).all():
        if (o.created_at + _td(hours=CAIRO_OFFSET_HOURS)).date() != today:
            continue
        items = db.scalars(select(m.OrderItem).where(m.OrderItem.order_id == o.id)).all()
        out.append((o, sum(float(i.unit_price) * i.quantity for i in items) + float(o.shipping_fee or 0)))
    return out


@app.get("/orders/transfers/today")
def transfers_today(s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    rows = _transfers_today(db, s)
    return {"count": len(rows), "total": round(sum(t for _, t in rows), 2)}


@app.post("/orders/transfers/today/confirm")
def confirm_transfers_today(s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    """Every order of hers waiting on a transfer today becomes paid. The receipt stays on each order;
    the one-by-one confirm is still there for the odd one that came in after this press."""
    rows = _transfers_today(db, s)
    for o, _ in rows:
        o.payment_status = "paid"
        _stamp_commission(db, o)
    db.commit()
    return {"confirmed": len(rows), "total": round(sum(t for _, t in rows), 2)}


def _stamp_commission(db: Session, o: m.Order) -> None:
    """KENZ-COMMISSION-DUE: the moment an order is marked paid, the platform's 5% of the goods becomes
    owed. Stamped once, at the rate in force then, so a later change of rate never rewrites an old order."""
    if (o.payment_status or "") != "paid" or o.commission_at is not None:
        return
    items = db.scalars(select(m.OrderItem).where(m.OrderItem.order_id == o.id)).all()
    goods = sum(float(i.unit_price) * i.quantity for i in items)
    if goods <= 0:
        return
    o.commission_percent = commission_percent()
    o.commission_amount = commission_for(goods, o.commission_percent)
    o.commission_at = datetime.utcnow()


class PayStatusIn(BaseModel):
    status: Literal["unpaid", "deposit_pending", "deposit_received", "transfer_pending", "paid"]


@app.patch("/orders/{oid}/payment")
def set_payment(oid: int, body: PayStatusIn, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    o = db.get(m.Order, oid)
    if not o or o.store_id != s.id:
        raise HTTPException(404, "Order not found")
    o.payment_status = body.status
    _stamp_commission(db, o)
    db.commit()
    return order_out(db, o, money=True)


@app.patch("/orders/{oid}/status")
def set_status(oid: int, body: StatusIn, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    o = db.get(m.Order, oid)
    if not o or o.store_id != s.id:
        raise HTTPException(404, "Order not found")
    if o.status == "canceled":
        raise HTTPException(400, "Order already canceled")
    if body.status == "canceled":  # put stock back
        for it in db.scalars(select(m.OrderItem).where(m.OrderItem.order_id == o.id)):
            move_stock(db, db.get(m.Product, it.product_id), it.quantity, f"cancel order {o.id}")
    if o.status != body.status:
        o.status_updated_at = datetime.utcnow()   # KENZ-ORDER-STATUS: the moment the customer's cat announces
    o.status = body.status
    db.commit()
    return order_out(db, o)


# ---------- KENZ-DELETE-ORDER: the seller removes an order for good ----------
@app.delete("/orders/{oid}")
def delete_order(oid: int, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    """Delete the order itself - not a status flag - so it leaves the orders list, the customer's
    orders, the dashboard and the profit numbers. Its items go back to stock, except when the order
    was already canceled (canceling returned them then). Seller-only: the store must own the order."""
    o = db.get(m.Order, oid)
    if not o or o.store_id != s.id:
        raise HTTPException(404, "Order not found")
    restocked = 0
    for it in db.scalars(select(m.OrderItem).where(m.OrderItem.order_id == o.id)).all():
        p = db.get(m.Product, it.product_id)
        if p and o.status != "canceled":
            move_stock(db, p, it.quantity, f"delete order {o.id}")
            restocked += it.quantity
    # KENZ-DELETE-FK: the items go first, in one statement, then the order. Without relationships
    # SQLAlchemy does not know which table depends on which, and on a database that enforces the
    # foreign key (Neon/Postgres) deleting the order first fails with a foreign key error - that is
    # the 500 she saw on the live site. SQLite only hid it because it does not enforce keys by default.
    db.execute(delete(m.OrderItem).where(m.OrderItem.order_id == o.id))
    db.flush()
    db.delete(o)
    db.commit()
    return {"ok": True, "id": oid, "restocked": restocked}


# ---------- KENZ-INVOICE: one order as a printable invoice ----------
def invoice_payload(db: Session, o: m.Order, s: m.Store) -> dict:
    """KENZ-FIX-52: one invoice, built once. The seller's page and the buyer's tracking page print the
    same sheet from this, so the two can never drift apart."""
    rows = []
    total = 0.0
    for it in db.scalars(select(m.OrderItem).where(m.OrderItem.order_id == o.id)).all():
        p = db.get(m.Product, it.product_id)
        line = float(it.unit_price) * it.quantity
        total += line
        rows.append({"name": p.name if p else f"#{it.product_id}", "color": it.color or "", "size": it.size or "",
                     "quantity": it.quantity, "unit_price": float(it.unit_price), "line_total": round(line, 2)})
    pm = o.payment_method or "cod"
    return {"store": {"name": s.name, "slug": s.slug, "logo_url": s.logo_url or "", "description": s.description or "",
                      "contacts": contacts_of(s), "deposit_info": s.deposit_info or "",
                      "deposit_percent": s.deposit_percent or 30},
            "order": {"id": o.id, "date": o.created_at.isoformat(), "customer_name": o.customer_name,
                      "customer_phone": o.customer_phone, "address": o.address, "status": o.status,
                      "governorate": o.governorate or "",
                      "source": o.source, "payment_method": pm, "payment_status": o.payment_status or "unpaid",
                      "note": o.note or "", "has_proof": bool(o.payment_proof)},
            "items": rows, "subtotal": round(total, 2), "shipping": float(o.shipping_fee or 0),
            "total": round(total + float(o.shipping_fee or 0), 2),
            "deposit_due": round((total + float(o.shipping_fee or 0)) * (s.deposit_percent or 30) / 100) if pm == "deposit" else 0}


@app.get("/orders/{oid}/invoice")
def order_invoice(oid: int, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    """Everything the invoice page prints: the store, the order, and the item names."""
    o = db.get(m.Order, oid)
    if not o or o.store_id != s.id:
        raise HTTPException(404, "Order not found")
    return invoice_payload(db, o, s)


@app.get("/public/invoice")
def public_invoice(order: str = "", phone: str = "", db: Session = Depends(get_db)):
    """KENZ-FIX-52: the buyer's own invoice, from the tracking page. Order number and the phone it was
    placed with, exactly like /public/track, and nothing else."""
    want = _digits(order)
    if not want or not _digits(phone):
        raise HTTPException(400, "اكتب رقم الطلب ورقم الموبايل")
    o = db.get(m.Order, int(want)) if want.isdigit() else None
    if not o or _digits(o.customer_phone)[-9:] != _digits(phone)[-9:]:
        raise HTTPException(404, "مفيش طلب بالرقم والموبايل دول")
    st = db.get(m.Store, o.store_id)
    if not st:
        raise HTTPException(404, "Order not found")
    return invoice_payload(db, o, st)


# ---------- seller: expenses + profit ----------
@app.post("/expenses", status_code=201)
def add_expense(body: ExpenseIn, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    e = m.Expense(store_id=s.id, category=body.category, amount=body.amount, note=body.note,
                  spent_at=body.spent_at or date.today())
    db.add(e); db.commit()
    return {"id": e.id, "category": e.category, "amount": float(e.amount), "note": e.note, "spent_at": e.spent_at.isoformat()}


@app.patch("/expenses/{eid}")
def edit_expense(eid: int, body: ExpenseIn, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    """KENZ-EXP-EDIT: a wrong expense can be corrected instead of staying in the profit for ever."""
    e = db.get(m.Expense, eid)
    if not e or e.store_id != s.id:
        raise HTTPException(404, "المصروف مش موجود")
    e.category = body.category; e.amount = body.amount; e.note = body.note
    e.spent_at = body.spent_at or e.spent_at
    db.commit()
    return {"id": e.id, "category": e.category, "amount": float(e.amount), "note": e.note, "spent_at": e.spent_at.isoformat()}


@app.delete("/expenses/{eid}")
def delete_expense(eid: int, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    """KENZ-EXP-EDIT: and a wrong one can be removed."""
    e = db.get(m.Expense, eid)
    if not e or e.store_id != s.id:
        raise HTTPException(404, "المصروف مش موجود")
    db.delete(e); db.commit()
    return {"ok": True, "id": eid}


@app.get("/expenses")
def list_expenses(category: Optional[str] = None, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    q = select(m.Expense).where(m.Expense.store_id == s.id).order_by(m.Expense.spent_at.desc())
    if category:
        q = q.where(m.Expense.category == category)
    return [{"id": e.id, "category": e.category, "amount": float(e.amount), "note": e.note, "spent_at": e.spent_at.isoformat()}
            for e in db.scalars(q)]


@app.get("/summary")
def summary(days: int = 30, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    since = datetime.utcnow() - timedelta(days=days)
    rows = db.execute(select(m.OrderItem, m.Order).join(m.Order, m.Order.id == m.OrderItem.order_id).where(
        m.Order.store_id == s.id, m.Order.status != "canceled", m.Order.created_at >= since)).all()
    sales = sum(float(i.unit_price) * i.quantity for i, _ in rows)
    cost = sum(float(i.unit_cost) * i.quantity for i, _ in rows)
    spent = float(db.scalar(select(func.coalesce(func.sum(m.Expense.amount), 0)).where(
        m.Expense.store_id == s.id, m.Expense.spent_at >= since.date())))
    best: dict[int, int] = {}
    for i, _ in rows:
        best[i.product_id] = best.get(i.product_id, 0) + i.quantity
    # KENZ-EGRESS: the name only, so the summary never reads a picture column
    names = {r[0]: r[1] for r in db.execute(
        select(m.Product.id, m.Product.name).where(m.Product.id.in_(list(best)))).all()} if best else {}
    top = [{"product_id": pid, "name": names.get(pid, ""), "sold": q}
           for pid, q in sorted(best.items(), key=lambda x: -x[1])[:5]]
    return {"days": days, "sales": sales, "cost_of_goods": cost, "expenses": spent,
            "net_profit": sales - cost - spent, "orders": len({o.id for _, o in rows}), "top_products": top}


# ---------- KENZ-INTEL: the numbers as answers (the dashboard's Intelligence block) ----------
@app.get("/summary/intelligence")
def summary_intelligence(s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    import insight
    return insight.intelligence(db, s)


# ---------- KENZ-ADVISOR: where the money goes, and what a trim would bring back ----------
@app.get("/advisor/savings")
def advisor_savings(days: int = 30, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    """The same numbers the «وفّر أكتر» card shows and the cat answers with (see advisor.py)."""
    import advisor
    return advisor.savings(db, s, days)


# ---------- public marketplace ----------
def _img_response(src: str):
    head, _, b64 = src.partition(",")
    ctype = (head[5:].split(";")[0] or "image/jpeg").strip()
    try:
        raw = base64.b64decode(b64)
    except Exception:
        raise HTTPException(404, "Not found")
    return Response(raw, media_type=ctype,
                    headers={"Cache-Control": "public, max-age=31536000, immutable"})


@app.get(IMG_PATH + "/p/{pid}")
def img_product(pid: int, db: Session = Depends(get_db)):
    """The product picture as a real image request, so the browser caches it instead of
    downloading it again inside every list of products. KENZ-EGRESS: only the picture column is read."""
    raw = db.scalar(select(m.Product.image_url).where(m.Product.id == pid))
    if not is_data_image(raw):
        raise HTTPException(404, "Not found")
    return _img_response(raw)


@app.get(IMG_PATH + "/c/{pid}/{idx}")
def img_color(pid: int, idx: int, db: Session = Depends(get_db)):
    # KENZ-EGRESS: the colours column only - the product's own picture is not read for a colour's picture
    raw = db.scalar(select(m.Product.colors).where(m.Product.id == pid))
    try:
        cols = json.loads(raw or "[]")
    except ValueError:
        cols = []
    src = cols[idx].get("image_url", "") if 0 <= idx < len(cols) else ""
    if not is_data_image(src):
        raise HTTPException(404, "Not found")
    return _img_response(src)


@app.get("/public/products")
def public_products(q: str = "", category: str = "", store: str = "", db: Session = Depends(get_db)):
    # KENZ-EGRESS: the market is the busiest listing there is, so it asks for the picture's signature,
    # not the picture. Before this, one page of the market pulled every product photo out of the database.
    stmt = select(*LIGHT_COLS, m.Store.name.label("store_name"),
                  m.Store.slug.label("store_slug")).join(
        m.Store, m.Store.id == m.Product.store_id).where(
        m.Product.active == 1)  # out-of-stock products stay visible, the card shows a "sold out" badge
    if q:
        stmt = stmt.where(m.Product.name.ilike(f"%{q}%"))
    if category:
        stmt = stmt.where(m.Product.category == category)
    if store:
        stmt = stmt.where(m.Store.slug == store)
    out = []
    # KENZ-ADDITIONS: stars and the review count on the card (no sales count: that is the seller's)
    for row in db.execute(stmt.order_by((m.Product.quantity > 0).desc(), m.Product.id.desc())).all():
        d = light_product(row)
        d.pop("cost", None); d.pop("min_quantity", None); d.pop("low_stock", None)
        out.append({**d, "store_name": row._mapping["store_name"],
                    "store_slug": row._mapping["store_slug"], **market_stats(d["id"])})
    return out


@app.get("/public/stores")
def public_stores(q: str = "", db: Session = Depends(get_db)):
    """Stores by name, for the market search."""
    stmt = select(m.Store)
    if q:
        stmt = stmt.where(m.Store.name.ilike(f"%{q}%"))
    out = []
    for s in db.scalars(stmt.order_by(m.Store.name)).all():
        n = db.scalar(select(func.count()).select_from(m.Product).where(
            m.Product.store_id == s.id, m.Product.active == 1, m.Product.quantity > 0))
        out.append({"name": s.name, "slug": s.slug, "description": s.description,
                    "logo_url": s.logo_url, "product_count": n})
    return out

# KENZ-FIX-50: the customer's own tracking page. The order number and the phone it was placed with are
# both required, so nobody can walk the numbers and read other people's orders. Nothing private comes
# back: no address, no phone, no money beyond what the buyer already knows, and the store's name.
def _digits(x: str) -> str:
    return "".join(ch for ch in (x or "") if ch.isdigit())


@app.get("/public/track")
def public_track(order: str = "", phone: str = "", db: Session = Depends(get_db)):
    want = _digits(order)
    if not want or not _digits(phone):
        raise HTTPException(400, "اكتب رقم الطلب ورقم الموبايل")
    o = db.get(m.Order, int(want)) if want.isdigit() else None
    if not o or _digits(o.customer_phone)[-9:] != _digits(phone)[-9:]:
        raise HTTPException(404, "مفيش طلب بالرقم والموبايل دول")
    store = db.get(m.Store, o.store_id)
    rows = db.execute(
        select(m.OrderItem.quantity, m.OrderItem.unit_price, m.OrderItem.color, m.Product.name, m.OrderItem.size)
        .join(m.Product, m.Product.id == m.OrderItem.product_id, isouter=True)
        .where(m.OrderItem.order_id == o.id)).all()
    return {"id": o.id, "status": o.status, "created_at": o.created_at.isoformat() if o.created_at else "",
            "status_updated_at": o.status_updated_at.isoformat() if o.status_updated_at else "",
            "store_name": store.name if store else "", "store_slug": store.slug if store else "",
            "governorate": o.governorate or "", "shipping_fee": float(o.shipping_fee or 0),
            "payment_method": o.payment_method, "payment_status": o.payment_status,
            "items": [{"name": (r[3] or ""), "quantity": r[0], "price": float(r[1] or 0), "color": r[2] or "", "size": r[4] or ""} for r in rows]}


@app.get("/public/stores/{slug}")
def public_store(slug: str, db: Session = Depends(get_db)):
    s = db.scalar(select(m.Store).where(m.Store.slug == slug))
    if not s:
        raise HTTPException(404, "Store not found")
    n = db.scalar(select(func.count()).select_from(m.Product).where(m.Product.store_id == s.id, m.Product.active == 1, m.Product.quantity > 0))
    return {"name": s.name, "slug": s.slug, "description": s.description, "logo_url": s.logo_url, "product_count": n,
            "orders_paused": settle.blocked(db, s.id),   # KENZ-SETTLEMENT: a shop stopped until its 5% is paid
            "contacts": contacts_of(s)}


# ---------- buyer: cart, checkout ----------
@app.post("/cart", status_code=201)
def add_cart(body: ItemIn, b: m.User = Depends(buyer), db: Session = Depends(get_db)):
    p = db.get(m.Product, body.product_id)
    if not p or not p.active:
        raise HTTPException(404, "Product not found")
    if p.quantity <= 0:
        raise HTTPException(400, "Out of stock")
    # KENZ-LIVE-STOCK: a unit held in another buyer's cart is not available to anyone else,
    # so the last piece shows sold out the moment it is taken, not when the order is placed.
    try:
        import livestock as _live
        _others = _live.held_by_others(db, b.id).get(p.id, 0)
    except Exception:
        _others = 0
    _own = db.scalar(select(func.sum(m.CartItem.quantity)).select_from(m.CartItem).where(
        m.CartItem.product_id == p.id, m.CartItem.buyer_id == b.id)) or 0
    if p.quantity - _others - _own < body.quantity:
        raise HTTPException(400, "Out of stock")
    color = pick_color(p, body.color)
    size = pick_size(p, body.size)
    row = db.scalar(select(m.CartItem).where(m.CartItem.buyer_id == b.id, m.CartItem.product_id == p.id,
                                             m.CartItem.color == color, m.CartItem.size == size))
    if row:
        row.quantity += body.quantity
    else:
        db.add(m.CartItem(buyer_id=b.id, product_id=p.id, quantity=body.quantity, color=color, size=size))
    db.commit()
    return get_cart(b, db=db)


@app.get("/cart")
def get_cart(b: m.User = Depends(buyer), governorate: str = "", db: Session = Depends(get_db)):
    items = []
    for c in db.scalars(select(m.CartItem).where(m.CartItem.buyer_id == b.id)):
        # KENZ-EGRESS: the cart shows pictures by link too, so opening it does not pull every photo out
        row = db.execute(select(*LIGHT_COLS).where(m.Product.id == c.product_id)).first()
        if row is None:
            continue
        d = row._mapping
        cols = _colors_json(d["colors"], d["id"])
        idx = next((i for i, x in enumerate(cols) if x["name"] == c.color and x.get("image_url")), -1)
        img = cols[idx]["image_url"] if idx >= 0 else _img_from_sig(d["img_url"], d["img_len"], d["img_ver"], f"p/{d['id']}")
        items.append({"id": c.id, "product_id": d["id"], "name": d["name"], "store_id": d["store_id"], "color": c.color or "", "size": c.size or "", "image_url": img,
                      "price": float(d["price"]), "quantity": c.quantity, "line_total": float(d["price"]) * c.quantity})
    stores = [db.get(m.Store, sid) for sid in sorted({i["store_id"] for i in items})]
    opts = [x for x in PAY if all(x in methods_of(s) for s in stores)] if stores else ["cod"]
    # KENZ-SHIPPING: each store in the cart prices its own delivery, and the buyer sees it before paying
    rows = []
    for s in stores:
        sub = sum(i["line_total"] for i in items if i["store_id"] == s.id)
        ship = shipping_of(s, sub, governorate)
        rows.append({"store_id": s.id, "name": s.name, "methods": methods_of(s), "deposit_info": s.deposit_info or "",
                     "deposit_percent": s.deposit_percent or 30, "subtotal": sub,
                     "shipping_fee": float(zones_of(s).get(governorate, s.shipping_fee or 0)),
                     "free_shipping_over": float(s.free_shipping_over or 0),
                     "shipping": ship, "zoned": governorate in zones_of(s),
                     # KENZ-TRANSFER: what to transfer and where, per store
                     "instapay": s.instapay or "", "vodafone_cash": s.vodafone_cash or "",
                     "total": round(sub + ship, 2)})
    pay = {"options": opts, "stores": rows}
    sub_total = sum(i["line_total"] for i in items)
    ship_total = sum(r["shipping"] for r in rows)
    return {"items": items, "total": sub_total, "subtotal": sub_total, "shipping": ship_total,
            "grand_total": round(sub_total + ship_total, 2), "governorate": governorate, "payment": pay}


@app.delete("/cart/{cid}")
def remove_cart(cid: int, b: m.User = Depends(buyer), db: Session = Depends(get_db)):
    c = db.get(m.CartItem, cid)
    if not c or c.buyer_id != b.id:
        raise HTTPException(404, "Cart item not found")
    db.delete(c); db.commit()
    return get_cart(b, db=db)


@app.post("/checkout", status_code=201)
def checkout(body: CheckoutIn, b: m.User = Depends(buyer), db: Session = Depends(get_db)):
    """Cash on delivery. One order per store, stock goes down automatically."""
    cart = db.scalars(select(m.CartItem).where(m.CartItem.buyer_id == b.id)).all()
    if not cart:
        raise HTTPException(400, "Cart is empty")
    # KENZ-SHIPPING: a delivery address with a governorate is required, because the market promises delivery
    gov = (body.governorate or "").strip()
    if gov not in GOVERNORATES:
        raise HTTPException(422, "اختار المحافظة اللي الطلب يروحها")
    if len((body.address or "").strip()) < 6:
        raise HTTPException(422, "اكتب العنوان بالتفصيل: الشارع ورقم العمارة وأقرب علامة")
    by_store: dict[int, list[ItemIn]] = {}
    for c in cart:
        p = db.get(m.Product, c.product_id)
        by_store.setdefault(p.store_id, []).append(ItemIn(product_id=p.id, quantity=c.quantity, color=c.color or "", size=c.size or ""))
    for sid in by_store:
        if body.payment_method not in methods_of(db.get(m.Store, sid)):
            raise HTTPException(400, "طريقة الدفع دي مش متاحة عند أحد المتاجر في السلة")
    # KENZ-SETTLEMENT: a merchant who has not paid a settlement point does not take new orders until
    # the money is confirmed. Nothing of theirs is touched; the shop opens again on confirmation.
    for sid in by_store:
        if settle.blocked(db, sid):
            st = db.get(m.Store, sid)
            raise HTTPException(422, f"متجر {st.name if st else ''} مش بيستقبل طلبات جديدة دلوقتي. جرّب تاني بعد شوية.")
    # KENZ-TRANSFER: a transfer the buyer says they made is not paid money until the merchant sees it
    status = {"cod": "unpaid", "deposit": "deposit_pending",
              "instapay": "transfer_pending", "vodafone": "transfer_pending"}[body.payment_method]
    # KENZ-COUPON: a code that is off, unknown, or for a store that is not in this cart stops the order
    # instead of quietly charging full price.
    cp = usable_coupon(db, body.coupon) if (body.coupon or "").strip() else None
    if (body.coupon or "").strip() and (not cp or cp.store_id not in by_store):
        raise HTTPException(400, "الكوبون ده مش شغال")
    # KENZ-PROOF: the transfer receipt the buyer attached. It belongs to a deposit (a transfer of money),
    # so it is kept only for that method; cash on delivery has nothing to transfer.
    proof = (body.proof_image or "").strip()
    if proof and not proof.startswith("data:image/"):
        raise HTTPException(422, "الصورة مش مقروءة. ارفعيها تاني")
    # KENZ-TRANSFER-OPTIONAL: the receipt is a help, not a toll gate. A transfer order goes through
    # without a picture; the merchant still confirms the money before it counts as paid.
    if body.payment_method not in ("deposit",) + TRANSFER:
        proof = ""
    try:
        orders = []
        for sid, items in by_store.items():
            st = db.get(m.Store, sid)
            pct = cp.percent if (cp and cp.store_id == sid) else 0
            # the delivery price is worked out here, from the goods after any discount, never from the page
            sub = 0.0
            for it in items:
                p = db.get(m.Product, it.product_id)
                price = round(float(p.price) * (100 - pct) / 100, 2) if pct else float(p.price)
                sub += price * it.quantity
            orders.append(create_order(db, sid, items, discount=pct, customer_id=b.id, customer_name=body.customer_name,
                                       customer_phone=body.customer_phone, address=body.address, governorate=gov,
                                       shipping_fee=shipping_of(st, sub, gov), source="website",
                                       payment_method=body.payment_method, payment_status=status, payment_proof=proof,
                                       note=(body.note or "").strip()[:500]))
        if cp:
            cp.uses = (cp.uses or 0) + 1
        for c in cart:
            db.delete(c)
        db.commit()
    except HTTPException:
        db.rollback(); raise
    # KENZ-FIX-52: the buyer's invoice goes out once, to their own email, and never holds up the order.
    # A buyer who signed up with a phone number has no address to write to; they still have the download
    # on the tracking page, and nothing about the order changes for them.
    try:
        import invoice_mail
        _base = (os.getenv("PUBLIC_SITE_URL") or "https://kenz-pink.vercel.app").strip()
        for o in orders:
            invoice_mail.send_order_invoice(db, o, b.email, _base)
    except Exception as e:  # noqa: BLE001 - an email must never break a checkout
        print("invoice mail error:", e, flush=True)
    # KENZ-PUSH: a new order is the one thing a merchant wants to hear about at once
    for o in orders:
        people = _push.store_people(db, o.store_id)
        if people:
            try:
                _push.notify_users(people, "طلب جديد في متجرك", f"طلب #{o.id}", "/")
            except Exception as e:  # noqa: BLE001 - a notification must never break a checkout
                print(f"kenz.push error on order: {e}", flush=True)
    return {"orders": [order_out(db, o) for o in orders]}


# ---------- KENZ-ORDER-CHAT: the buyer and the store's owner, about one order ----------
# KENZ-CHAT-FILES: what one message may carry. The caps are on the stored data URL, and the server
# checks them itself; the page cannot talk it into something bigger.
CHAT_KINDS = ("text", "image", "voice", "video")
CHAT_PREFIX = {"image": "data:image/", "voice": "data:audio/", "video": "data:video/"}
CHAT_MAX = {"image": 1_200_000, "voice": 2_000_000, "video": 2_600_000}
# one store's whole attachment shelf: past this the send is refused with a plain message instead of
# letting the database run out of room
STORE_ATTACHMENT_CAP = 150 * 1024 * 1024


class MsgIn(BaseModel):
    body: str = Field(default="", max_length=1000)
    kind: str = "text"
    file: str = ""


def _thread_for(db: Session, oid: int, user: m.User):
    """The order and which side of it this person is on. Anyone else gets "not found": a stranger cannot
    learn that an order exists, let alone read it.

    KENZ-CHATS: the store's own people are on the store's side of the thread too. The owner always,
    and a team member whose role carries the orders capability (a manager, or someone on orders only)
    - they are answering customers about orders, which is the whole job. Anyone outside the store, and
    any member whose role has no orders capability, still gets "not found"."""
    o = db.get(m.Order, oid)
    if not o:
        raise HTTPException(404, "Order not found")
    st = db.get(m.Store, o.store_id)
    if st and st.owner_id == user.id:
        return o, "seller"
    if st:
        from team import store_and_role, can
        mine, role, _row = store_and_role(db, user)
        if mine and mine.id == st.id and can(role, "orders"):
            return o, "seller"
    if o.customer_id == user.id:
        return o, "buyer"
    raise HTTPException(404, "Order not found")


@app.get("/orders/{oid}/messages")
def order_messages(oid: int, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    o, role = _thread_for(db, oid, user)
    rows = db.scalars(select(m.OrderMessage).where(m.OrderMessage.order_id == o.id)
                      .order_by(m.OrderMessage.id)).all()
    return {"order_id": o.id, "me": role, "store_name": (db.get(m.Store, o.store_id).name if db.get(m.Store, o.store_id) else ""),
            "messages": [{"id": x.id, "role": x.role, "body": x.body,
                          "kind": x.kind or "text", "has_file": bool(x.file),
                          "created_at": x.created_at.isoformat(), "mine": x.role == role} for x in rows]}


# ---------- KENZ-CHATS: the store's inbox over the same threads ----------
@app.get("/chats")
def chats_inbox(user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    """Every order on this store that has a thread, newest activity first, with the unread count of
    the person asking. The orders capability is the gate, so the owner, a manager and an orders-only
    member all get the threads on orders. A row carries the order number, the customer, the last
    message and the count - no money of any kind, so nothing here can leak a profit."""
    from team import store_and_role, can
    store, role, _row = store_and_role(db, user)
    if not store or not can(role, "orders"):
        raise HTTPException(404, "Not found")
    grouped = db.execute(
        select(m.OrderMessage.order_id, func.max(m.OrderMessage.id).label("last_id"),
               func.count(m.OrderMessage.id).label("n"))
        .join(m.Order, m.Order.id == m.OrderMessage.order_id)
        .where(m.Order.store_id == store.id)
        .group_by(m.OrderMessage.order_id)).all()
    if not grouped:
        return []
    reads = {r.order_id: (r.last_id or 0) for r in
             db.scalars(select(m.ChatRead).where(m.ChatRead.user_id == user.id)).all()}
    out = []
    for order_id, last_id, n in grouped:
        o = db.get(m.Order, order_id)
        if not o:
            continue
        last = db.get(m.OrderMessage, last_id)
        seen = reads.get(order_id, 0)
        # unread is what the buyer wrote since this person last looked
        unread = db.scalar(select(func.count(m.OrderMessage.id)).where(
            m.OrderMessage.order_id == order_id, m.OrderMessage.id > seen,
            m.OrderMessage.role == "buyer")) or 0
        out.append({"order_id": order_id, "customer_name": o.customer_name or "",
                    "last_body": (last.body if last else "")[:160],
                    "last_at": last.created_at.isoformat() if last else "",
                    "last_role": last.role if last else "", "last_kind": (last.kind if last else "text") or "text",
                    "count": int(n),
                    "unread": int(unread)})
    out.sort(key=lambda r: r["last_at"], reverse=True)
    return out


@app.post("/orders/{oid}/read")
def order_read(oid: int, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    """This person has seen the thread up to its newest message. One row per person per order."""
    o, _side = _thread_for(db, oid, user)
    last_id = db.scalar(select(func.max(m.OrderMessage.id)).where(m.OrderMessage.order_id == o.id)) or 0
    row = db.scalar(select(m.ChatRead).where(m.ChatRead.user_id == user.id, m.ChatRead.order_id == o.id))
    if row:
        if (row.last_id or 0) != last_id:
            row.last_id = int(last_id); row.updated_at = datetime.utcnow()
    else:
        db.add(m.ChatRead(user_id=user.id, order_id=o.id, last_id=int(last_id)))
    db.commit()
    return {"order_id": o.id, "last_id": int(last_id)}


@app.post("/orders/{oid}/messages", status_code=201)
def send_order_message(oid: int, body: MsgIn, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    """A message in the thread: text, a picture, a voice note or a short video.

    KENZ-CHAT-FILES: the bytes ride in the same row as a data URL, the way every other picture in this
    app already does, so they are only ever served through this thread's own check. The type and the
    size are checked here, not taken from the page."""
    o, role = _thread_for(db, oid, user)
    kind = (body.kind or "text").strip()
    if kind not in CHAT_KINDS:
        raise HTTPException(422, "نوع المرفق مش معروف")
    text = " ".join((body.body or "").split())
    data = (body.file or "").strip()
    if kind == "text":
        if not text:
            raise HTTPException(422, "اكتب رسالة الأول")
    else:
        prefix = CHAT_PREFIX[kind]
        if not data.startswith(prefix):
            raise HTTPException(422, "الملف مش مقروء. جرّب تبعته تاني")
        if len(data) > CHAT_MAX[kind]:
            limit = {"image": "صورة", "voice": "تسجيل", "video": "فيديو"}[kind]
            raise HTTPException(413, f"ال{limit} أكبر من المسموح. جرّب واحد أصغر")
        used = db.scalar(select(func.coalesce(func.sum(func.length(m.OrderMessage.file)), 0))
                         .join(m.Order, m.Order.id == m.OrderMessage.order_id)
                         .where(m.Order.store_id == o.store_id)) or 0
        if int(used) + len(data) > STORE_ATTACHMENT_CAP:
            raise HTTPException(409, "مساحة المرفقات خلصت. امسح شوية رسايل قديمة وجرّب تاني")
    msg = m.OrderMessage(order_id=o.id, user_id=user.id, role=role, body=text,
                         kind=kind, file=(data if kind != "text" else ""))
    db.add(msg); db.commit()
    # KENZ-PUSH: the other side of this thread hears about it, without the words: a lock screen is not
    # the place for a customer's message. The sender is never notified about their own message.
    if role == "buyer":
        targets = _push.store_people(db, o.store_id)
    else:
        targets = [o.customer_id] if o.customer_id else []
    # KENZ-PUSH-SYNC: sent here and now, before the answer goes out. Queued after the response, a
    # serverless instance can be frozen and the notification is simply lost. A push that fails never
    # fails the message: the message is already saved.
    if targets:
        try:
            _push.notify_users(targets, "رسالة جديدة" if role == "buyer" else "رسالة جديدة على طلب",
                               f"طلب #{o.id}", f"/?chat={o.id}")
        except Exception as e:  # noqa: BLE001 - a notification must never break a message
            print(f"kenz.push error on message: {e}", flush=True)
    return {"id": msg.id, "role": role, "body": msg.body, "kind": msg.kind,
            "has_file": bool(msg.file), "created_at": msg.created_at.isoformat(), "mine": True}


@app.get("/orders/{oid}/messages/{mid}/file")
def order_message_file(oid: int, mid: int, user: m.User = Depends(current_user), db: Session = Depends(get_db)):
    """The bytes of one attachment, and only for someone who may read that thread. There is no public
    address for a customer's picture: it comes out of here or not at all."""
    o, _side = _thread_for(db, oid, user)
    msg = db.get(m.OrderMessage, mid)
    if not msg or msg.order_id != o.id or not msg.file:
        raise HTTPException(404, "Not found")
    return {"id": msg.id, "kind": msg.kind, "file": msg.file}


@app.get("/my-orders")
def my_orders(b: m.User = Depends(buyer), db: Session = Depends(get_db)):
    return [order_out(db, o) for o in db.scalars(select(m.Order).where(m.Order.customer_id == b.id).order_by(m.Order.id.desc()))]


@app.get("/commission/mine")
def my_commission(s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    """KENZ-COMMISSION-VISIBLE: this store's own 5%, order by order, and its total. It answers only for
    the store the token belongs to, so no seller can see another store's numbers."""
    rows = []
    total = 0.0
    due = 0.0
    pending = 0.0
    for o in db.scalars(select(m.Order).where(m.Order.store_id == s.id).order_by(m.Order.id.desc())).all():
        amount = float(o.commission_amount or 0)
        items = db.scalars(select(m.OrderItem).where(m.OrderItem.order_id == o.id)).all()
        goods = sum(float(i.unit_price) * i.quantity for i in items)
        counted = o.status != "canceled"
        if counted and o.commission_at:      # owed only once the money on that order was confirmed
            total += amount
            due += amount
        elif counted:
            pending += amount
        rows.append({"order_id": o.id, "date": o.created_at.isoformat(), "goods": round(goods, 2),
                     "shipping": round(float(o.shipping_fee or 0), 2),
                     "percent": float(o.commission_percent or 0), "commission": round(amount, 2),
                     "confirmed": bool(o.commission_at), "status": o.status, "counted": counted})
    return {"percent": commission_percent(), "total": round(total, 2), "due": round(due, 2),
            "pending": round(pending, 2), "orders_count": len(rows), "rows": rows}


# ---------- KENZ-SETTLEMENT: what this merchant owes, and when ----------
@app.get("/settlements/mine")
def my_settlements(s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    """Today, this week, everything owed, and every settlement point with its own amount and state.
    Only the store the token belongs to, so no merchant sees another merchant's money."""
    return settle.merchant_view(db, s)


class SettlementDaysIn(BaseModel):
    days: str = ""


@app.post("/settlements/days")
def set_my_settlement_days(body: SettlementDaysIn, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    """KENZ-SETTLEMENT-DAYS: each merchant picks their own three days. «10,20,last» means the 10th, the
    20th and the last day of the month; an empty box brings the default back."""
    settle.set_days(db, body.days, s.id)
    settle.sync_store(db, s)
    return settle.merchant_view(db, s)


@app.post("/settlements/{sid}/claim")
def claim_settlement(sid: int, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    """The merchant says they have sent the money. It is logged against them at once, and the owner
    confirms it in her own panel - the money itself never moves through the site."""
    row = db.get(m.Settlement, sid)
    if not row or row.store_id != s.id:
        raise HTTPException(404, "Not found")
    if row.status != "paid":
        row.status = "claimed"
        row.claimed_at = datetime.utcnow()
        db.commit()
    return {"ok": True, "settlement": settle.as_dict(db, row), "blocked": settle.blocked(db, s.id)}


@app.get("/summary/daily")
def summary_daily(days: int = 14, s: m.Store = Depends(seller_store), db: Session = Depends(get_db)):
    """Per-day sales, cost of goods, expenses and profit for charts (canceled orders excluded)."""
    start = date.today() - timedelta(days=days - 1)
    rows = db.execute(select(m.OrderItem, m.Order).join(m.Order, m.Order.id == m.OrderItem.order_id).where(
        m.Order.store_id == s.id, m.Order.status != "canceled", m.Order.created_at >= datetime.combine(start, datetime.min.time()))).all()
    sales: dict[str, float] = {}
    cost: dict[str, float] = {}
    for i, o in rows:
        k = o.created_at.date().isoformat()
        sales[k] = sales.get(k, 0) + float(i.unit_price) * i.quantity
        cost[k] = cost.get(k, 0) + float(i.unit_cost) * i.quantity
    exp: dict[str, float] = {}
    for e in db.scalars(select(m.Expense).where(m.Expense.store_id == s.id, m.Expense.spent_at >= start)):
        exp[e.spent_at.isoformat()] = exp.get(e.spent_at.isoformat(), 0) + float(e.amount)
    out = []
    for n in range(days):
        k = (start + timedelta(days=n)).isoformat()
        out.append({"date": k, "sales": sales.get(k, 0), "expenses": exp.get(k, 0),
                    "profit": sales.get(k, 0) - cost.get(k, 0) - exp.get(k, 0)})
    return out

import assistant as _asst  # KENZ-ASSISTANT
app.include_router(_asst.router)  # KENZ-ASSISTANT
# KENZ-LIVE-STOCK: what is really buyable right now (see livestock.py)
from livestock import router as _live_stock_router  # noqa: E402
app.include_router(_live_stock_router)

# KENZ-TEAM: more than one person on a store (see team.py)
# KENZ-COMMISSION: the platform's share of marketplace sales, and the owner-only page that shows it
from commission import router as _commission_router, MARKET_SOURCES, commission_percent, commission_for  # noqa: E402
app.include_router(_commission_router)
app.include_router(owner_router)  # KENZ-OWNER-GATE: the password in front of the panel


def _fill_commission():
    """KENZ-COMMISSION-BACKFILL: orders placed before the commission was recorded on the order carry
    zero. Fill them once, at the rate in force now, so the owner's page does not open on a row of zeros.
    Only orders with nothing recorded are touched, so a restart after the first one changes nothing, and
    an order whose commission was recorded stays exactly as it was recorded."""
    from sqlalchemy import select as _select
    from db import SessionLocal
    pct = commission_percent()
    filled = 0
    with SessionLocal() as db:
        for o in db.scalars(_select(m.Order)).all():
            if float(o.commission_percent or 0) or float(o.commission_amount or 0):
                continue
            items = db.scalars(_select(m.OrderItem).where(m.OrderItem.order_id == o.id)).all()
            goods = sum(float(i.unit_price) * i.quantity for i in items)
            if goods <= 0:
                continue
            o.commission_percent = pct
            o.commission_amount = commission_for(goods, pct)
            filled += 1
        if filled:
            db.commit()
    if filled:
        print(f"commission filled on {filled} older order(s) at {pct}%")


_fill_commission()
# KENZ-SHOPCAT: the cat hears an order and looks at a picture (voice and photo in the marketplace)
from shopcat import router as _shopcat_router  # noqa: E402
app.include_router(_shopcat_router)
# KENZ-COUPON: the discount codes the stores make themselves
from coupons import router as _coupon_router, usable as usable_coupon  # noqa: E402
app.include_router(_coupon_router)
# KENZ-SCAN: filling the product form from a link or a photo
from scan import router as _scan_router  # noqa: E402
app.include_router(_scan_router)
import team as _team  # noqa: E402
app.include_router(_team.router)
import push as _push  # KENZ-PUSH
app.include_router(_push.router)
_team.install(app)
