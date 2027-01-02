from datetime import datetime, date
from sqlalchemy import String, Integer, Numeric, ForeignKey, DateTime, Date, Text
from sqlalchemy.orm import Mapped, mapped_column
from db import Base


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String, unique=True)
    name: Mapped[str] = mapped_column(String, default="")
    password_hash: Mapped[str] = mapped_column(String)
    role: Mapped[str] = mapped_column(String)  # seller | buyer
    avatar_url: Mapped[str] = mapped_column(Text, default="")
    phone: Mapped[str] = mapped_column(String, default="")
    appearance: Mapped[str] = mapped_column(String, default="")  # JSON: {"theme":"kenz|ocean|warm","mode":"system|light|dark"}
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class Store(Base):
    __tablename__ = "stores"
    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True)
    name: Mapped[str] = mapped_column(String)
    slug: Mapped[str] = mapped_column(String, unique=True)
    description: Mapped[str] = mapped_column(Text, default="")
    logo_url: Mapped[str] = mapped_column(String, default="")
    payment_methods: Mapped[str] = mapped_column(String, default="cod")  # comma list of cod,deposit,online
    deposit_info: Mapped[str] = mapped_column(Text, default="")  # where/how the buyer sends the deposit
    deposit_percent: Mapped[int] = mapped_column(Integer, default=30)
    plan: Mapped[str] = mapped_column(String, default="free")  # KENZ-TEAM: free | pro | business
    contacts: Mapped[str] = mapped_column(Text, default="")  # KENZ-ADDITIONS: JSON [{"p":"whatsapp","v":"010..."}]
    # KENZ-SHIPPING: what delivery costs the buyer, set by the seller; free_shipping_over 0 = never free
    shipping_fee: Mapped[float] = mapped_column(Numeric(10, 2), default=0)
    free_shipping_over: Mapped[float] = mapped_column(Numeric(10, 2), default=0)
    # KENZ-SHIPPING-ZONES: per-governorate delivery prices, JSON {"دمياط": 30}. A governorate that is
    # not in here costs the flat shipping_fee above.
    shipping_zones: Mapped[str] = mapped_column(Text, default="")
    # KENZ-TRANSFER: where the buyer sends the money when the method is InstaPay or Vodafone Cash.
    # The merchant's own address and number, shown to the buyer in the cart with the exact amount.
    instapay: Mapped[str] = mapped_column(String, default="")
    vodafone_cash: Mapped[str] = mapped_column(String, default="")


class Product(Base):
    __tablename__ = "products"
    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"))
    name: Mapped[str] = mapped_column(String)
    category: Mapped[str] = mapped_column(String, default="")
    price: Mapped[float] = mapped_column(Numeric(10, 2))
    cost: Mapped[float] = mapped_column(Numeric(10, 2), default=0)
    quantity: Mapped[int] = mapped_column(Integer, default=0)
    min_quantity: Mapped[int] = mapped_column(Integer, default=0)
    image_url: Mapped[str] = mapped_column(String, default="")
    colors: Mapped[str] = mapped_column(String, default="[]")  # JSON: [{name, hex, image_url}]
    # KENZ-FIX-50: what the product is, and the sizes it comes in (JSON: ["S","M","L"])
    description: Mapped[str] = mapped_column(String, default="")
    sizes: Mapped[str] = mapped_column(String, default="[]")
    active: Mapped[int] = mapped_column(Integer, default=1)


class StockMovement(Base):
    __tablename__ = "stock_movements"
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    change: Mapped[int] = mapped_column(Integer)
    reason: Mapped[str] = mapped_column(String, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class Order(Base):
    __tablename__ = "orders"
    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"))
    customer_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    customer_name: Mapped[str] = mapped_column(String, default="")
    customer_phone: Mapped[str] = mapped_column(String, default="")
    address: Mapped[str] = mapped_column(String, default="")
    status: Mapped[str] = mapped_column(String, default="new")  # new|shipped|delivered|canceled
    source: Mapped[str] = mapped_column(String, default="website")  # website|instagram|whatsapp|other
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    payment_method: Mapped[str] = mapped_column(String, default="cod")  # cod|deposit|online
    payment_status: Mapped[str] = mapped_column(String, default="unpaid")  # unpaid|deposit_pending|deposit_received|paid
    # KENZ-PROOF: the transfer receipt the buyer uploads with a deposit order (small JPEG data URL)
    payment_proof: Mapped[str] = mapped_column(Text, default="")
    # KENZ-ORDER-STATUS: when the status last changed, so the customer's cat can say when
    status_updated_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    # KENZ-NOTE: what the customer wrote in the optional notes box at checkout
    note: Mapped[str] = mapped_column(Text, default="")
    # KENZ-COMMISSION: the platform's share of a marketplace sale, frozen at the rate in force when the
    # order was placed (see commission.py). A seller never sees these two fields.
    commission_percent: Mapped[float] = mapped_column(Numeric(5, 2), default=0)
    commission_amount: Mapped[float] = mapped_column(Numeric(10, 2), default=0)
    # KENZ-COMMISSION-DUE: when the money was confirmed and the 5% became owed (null = not yet)
    commission_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    # KENZ-SHIPPING: where it goes and what delivery cost, kept on the order the way it was that day
    governorate: Mapped[str] = mapped_column(String, default="")
    shipping_fee: Mapped[float] = mapped_column(Numeric(10, 2), default=0)


class OrderMessage(Base):
    """KENZ-ORDER-CHAT: one thread per order, between the buyer who placed it and the store's owner.
    Nothing else can read it: not another seller, not another buyer, not a guest."""
    __tablename__ = "order_messages"
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    role: Mapped[str] = mapped_column(String, default="buyer")  # buyer | seller
    body: Mapped[str] = mapped_column(Text, default="")
    # KENZ-CHAT-FILES: text, or a picture / a voice note / a short video. The bytes are a data URL in
    # this row, exactly like a product photo, so nothing here is reachable without passing the thread's
    # own check. kind stays "text" for every message that came before this.
    kind: Mapped[str] = mapped_column(String, default="text")  # text | image | voice | video
    file: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class ChatRead(Base):
    """KENZ-CHATS: the last message this person has read in one order's thread. One row per person
    per order, so the owner, a manager and an orders-only member each carry their own unread count,
    and it survives a reload because it lives here and not in the page."""
    __tablename__ = "chat_reads"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True)
    last_id: Mapped[int] = mapped_column(Integer, default=0)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class OrderItem(Base):
    __tablename__ = "order_items"
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"))
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    quantity: Mapped[int] = mapped_column(Integer)
    unit_price: Mapped[float] = mapped_column(Numeric(10, 2))
    unit_cost: Mapped[float] = mapped_column(Numeric(10, 2), default=0)
    color: Mapped[str] = mapped_column(String, default="")
    size: Mapped[str] = mapped_column(String, default="")  # KENZ-FIX-52: what was ordered, in the size picked


class Expense(Base):
    __tablename__ = "expenses"
    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"))
    category: Mapped[str] = mapped_column(String)
    amount: Mapped[float] = mapped_column(Numeric(10, 2))
    note: Mapped[str] = mapped_column(String, default="")
    spent_at: Mapped[date] = mapped_column(Date, default=date.today)


class CartItem(Base):
    __tablename__ = "cart_items"
    id: Mapped[int] = mapped_column(primary_key=True)
    buyer_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    color: Mapped[str] = mapped_column(String, default="")
    size: Mapped[str] = mapped_column(String, default="")  # KENZ-FIX-52: the size the buyer picked


class OtpCode(Base):
    __tablename__ = "otp_codes"
    id: Mapped[int] = mapped_column(primary_key=True)
    identifier: Mapped[str] = mapped_column(String, index=True)  # lowercase email or digits-only phone
    code_hash: Mapped[str] = mapped_column(String)
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    tries: Mapped[int] = mapped_column(Integer, default=0)
    used: Mapped[int] = mapped_column(Integer, default=0)
    locked_until: Mapped[datetime] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class Coupon(Base):
    """KENZ-COUPON: a discount code a store makes for itself. The code is unique across Kenz, so a
    buyer typing it needs nothing else, and the store it belongs to is the store that pays for it."""
    __tablename__ = "coupons"
    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"))
    code: Mapped[str] = mapped_column(String, unique=True)
    percent: Mapped[int] = mapped_column(Integer, default=10)
    active: Mapped[int] = mapped_column(Integer, default=1)
    uses: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class PlatformSetting(Base):
    """KENZ-SETTING: the platform's own settings, one row per key - the owner panel's password and the
    settlement days. Nothing here belongs to a store, and nothing here is ever sent to a page."""
    __tablename__ = "platform_settings"
    key: Mapped[str] = mapped_column(String, primary_key=True)
    value: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class Settlement(Base):
    """KENZ-SETTLEMENT: one settlement point for one store - the days it covers, what those days owed,
    and whether it has been paid. An unpaid point never touches a store's data: it only stops new
    orders until the money is confirmed, and the amount stays owed and rolls into the next point."""
    __tablename__ = "settlements"
    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"))
    period_start: Mapped[datetime] = mapped_column(DateTime)   # first moment it covers (inclusive, UTC)
    period_end: Mapped[datetime] = mapped_column(DateTime)     # the settlement moment (exclusive, UTC)
    due_at: Mapped[date] = mapped_column(Date)                 # the settlement day, in Cairo
    amount: Mapped[float] = mapped_column(Numeric(10, 2), default=0)  # what this period's own orders owed
    orders_count: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String, default="due")  # due | claimed | paid
    claimed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class MarketSnapshot(Base):
    """KENZ-UNDO: a copy of exactly what a destructive button is about to delete, taken in the same
    transaction as the delete so it exists only if the delete happened. It lives here rather than in
    the page, so it survives a reload, a redeploy and a different device.

    payload is JSON: one key per table, each a list of rows with their original ids. The bytes are in
    there too - a product photo and a chat attachment are data URLs in their row, so the copy carries
    them without a second storage of any kind."""
    __tablename__ = "market_snapshots"
    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String, default="wipe")      # wipe | store
    label: Mapped[str] = mapped_column(String, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    rows_count: Mapped[int] = mapped_column(Integer, default=0)
    bytes: Mapped[int] = mapped_column(Integer, default=0)
    payload: Mapped[str] = mapped_column(Text, default="{}")


class PushSub(Base):
    """KENZ-PUSH: one browser or phone that said yes to notifications. The endpoint and the two keys
    are what the browser handed us; nothing else about the device is kept. A subscription that the
    push service says is gone is deleted on the next send."""
    __tablename__ = "push_subs"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    endpoint: Mapped[str] = mapped_column(Text, default="")
    p256dh: Mapped[str] = mapped_column(String, default="")
    auth: Mapped[str] = mapped_column(String, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
