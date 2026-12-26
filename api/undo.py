"""KENZ-UNDO: a copy of what a destructive button is about to delete, and the way back.

Two buttons in the owner panel can remove a shop or a whole market: the per-store delete and the full
wipe. Both take a snapshot first, inside the same transaction, so a snapshot exists only if the delete
actually happened - if the delete raises, the rollback takes the copy with it.

Nothing in the app changes shape: there is no soft-delete flag, no query is filtered, and a deleted
row is really gone from its table. The copy sits in its own table with the rows, their original ids and
their files, and «رجّع آخر مسح» writes them back.

Restoring is all-or-nothing. It checks first - a store whose slug is now used by a different store, or
an id that already exists in one of the tables - and refuses before writing anything, naming what
blocked it, because half a restore is worse than none.
"""
import json
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import func, inspect, select, text
from sqlalchemy.orm import Session

import models as m

KEEP = 3                       # how many snapshots stay
MAX_BYTES = 40 * 1024 * 1024   # past this the copy is refused and the button says so


def tables():
    """Parents first. A restore walks this order; a delete walks it backwards."""
    from team import StoreMember, PlanPayment
    return [
        ("stores", m.Store),
        ("team", StoreMember),
        ("plan_payments", PlanPayment),
        ("settlements", m.Settlement),
        ("coupons", m.Coupon),
        ("expenses", m.Expense),
        ("products", m.Product),
        ("stock_movements", m.StockMovement),
        ("cart_items", m.CartItem),
        ("orders", m.Order),
        ("chat_reads", m.ChatRead),
        ("order_items", m.OrderItem),
        ("order_messages", m.OrderMessage),
    ]


def _dump(row):
    out = {}
    for c in row.__table__.columns:
        v = getattr(row, c.name)
        if isinstance(v, datetime):
            out[c.name] = {"__dt__": v.isoformat()}
        elif isinstance(v, date):
            out[c.name] = {"__d__": v.isoformat()}
        elif isinstance(v, Decimal):
            out[c.name] = {"__dec__": str(v)}
        else:
            out[c.name] = v
    return out


def _load(v):
    if isinstance(v, dict):
        if "__dt__" in v:
            return datetime.fromisoformat(v["__dt__"])
        if "__d__" in v:
            return date.fromisoformat(v["__d__"])
        if "__dec__" in v:
            return Decimal(v["__dec__"])
    return v


def collect(db: Session, store_id: int | None = None) -> dict:
    """The rows a delete is about to remove: the whole market, or one store and everything on it."""
    out = {}
    stores = (db.scalars(select(m.Store).where(m.Store.id == store_id)).all() if store_id
              else db.scalars(select(m.Store)).all())
    store_ids = [s.id for s in stores]
    out["stores"] = stores
    if not store_ids:
        for name, _ in tables():
            out.setdefault(name, [])
        return out
    from team import StoreMember, PlanPayment
    out["team"] = db.scalars(select(StoreMember).where(StoreMember.store_id.in_(store_ids))).all()
    out["plan_payments"] = db.scalars(select(PlanPayment).where(PlanPayment.store_id.in_(store_ids))).all()
    out["settlements"] = db.scalars(select(m.Settlement).where(m.Settlement.store_id.in_(store_ids))).all()
    out["coupons"] = db.scalars(select(m.Coupon).where(m.Coupon.store_id.in_(store_ids))).all()
    out["expenses"] = db.scalars(select(m.Expense).where(m.Expense.store_id.in_(store_ids))).all()
    products = db.scalars(select(m.Product).where(m.Product.store_id.in_(store_ids))).all()
    out["products"] = products
    pids = [p.id for p in products]
    out["stock_movements"] = (db.scalars(select(m.StockMovement).where(m.StockMovement.product_id.in_(pids))).all()
                              if pids else [])
    out["cart_items"] = (db.scalars(select(m.CartItem).where(m.CartItem.product_id.in_(pids))).all()
                         if pids else [])
    orders = db.scalars(select(m.Order).where(m.Order.store_id.in_(store_ids))).all()
    out["orders"] = orders
    oids = [o.id for o in orders]
    out["chat_reads"] = (db.scalars(select(m.ChatRead).where(m.ChatRead.order_id.in_(oids))).all()
                         if oids else [])
    out["order_items"] = (db.scalars(select(m.OrderItem).where(m.OrderItem.order_id.in_(oids))).all()
                          if oids else [])
    out["order_messages"] = (db.scalars(select(m.OrderMessage).where(m.OrderMessage.order_id.in_(oids))).all()
                             if oids else [])
    return out


def take(db: Session, kind: str, label: str, store_id: int | None = None):
    """Write the copy. Raises SnapshotTooBig when the copy would be more than MAX_BYTES, before
    anything is written, so the caller can refuse the delete and tell the person why."""
    rows = collect(db, store_id)
    payload = {name: [_dump(r) for r in rows.get(name, [])] for name, _ in tables()}
    body = json.dumps(payload, ensure_ascii=False, default=str)
    size = len(body.encode("utf-8"))
    if size > MAX_BYTES:
        raise SnapshotTooBig(size)
    total = sum(len(v) for v in payload.values())
    snap = m.MarketSnapshot(kind=kind, label=label or "", rows_count=total, bytes=size, payload=body)
    db.add(snap)
    db.flush()          # same transaction as the delete: if the delete fails, this goes with it
    _trim(db)
    return snap


class SnapshotTooBig(Exception):
    def __init__(self, size: int):
        self.size = size
        super().__init__(size)


def _trim(db: Session):
    keep = [s.id for s in db.scalars(select(m.MarketSnapshot)
                                     .order_by(m.MarketSnapshot.id.desc()).limit(KEEP)).all()]
    for old in db.scalars(select(m.MarketSnapshot)).all():
        if old.id not in keep:
            db.delete(old)


def list_snapshots(db: Session):
    return [{"id": s.id, "kind": s.kind, "label": s.label, "created_at": s.created_at.isoformat(),
             "rows": s.rows_count, "bytes": s.bytes}
            for s in db.scalars(select(m.MarketSnapshot).order_by(m.MarketSnapshot.id.desc())).all()]


def restore(db: Session, snapshot: m.MarketSnapshot):
    """Put it back exactly as it was, or refuse and change nothing. Returns the rows restored."""
    data = json.loads(snapshot.payload or "{}")
    order = tables()
    # 1. refuse before writing: a slug that now belongs to a different store, or an id already in use
    for row in data.get("stores", []):
        other = db.scalar(select(m.Store).where(m.Store.slug == row.get("slug")))
        if other and other.id != row.get("id"):
            raise Conflict(f"في متجر تاني واخد الرابط «{row.get('slug')}» دلوقتي")
    for name, model in order:
        rows = data.get(name, [])
        ids = [r.get("id") for r in rows if r.get("id") is not None]
        if not ids:
            continue
        used = db.scalar(select(func.count()).select_from(model).where(model.id.in_(ids))) or 0
        if used:
            raise Conflict(f"فيه {used} صف في «{name}» بنفس الأرقام، فمش هينفع الرجوع من غير ما يحصل لبس")
    # 2. write it back, parents first, with the ids they had
    restored = {}
    for name, model in order:
        rows = data.get(name, [])
        if not rows:
            continue
        db.execute(model.__table__.insert(), [{k: _load(v) for k, v in r.items()} for r in rows])
        restored[name] = len(rows)
    # 3. the counters: writing an id back does not move Postgres's sequence, so without this the next
    #    new product could collide with a restored one
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        for name, _ in order:
            if name in restored:
                try:
                    db.execute(text(
                        f"SELECT setval(pg_get_serial_sequence('{name}', 'id'), "
                        f"COALESCE((SELECT MAX(id) FROM {name}), 1))"))
                except Exception:
                    pass
    db.delete(snapshot)
    db.flush()
    return restored


class Conflict(Exception):
    pass
