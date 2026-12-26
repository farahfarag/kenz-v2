"""KENZ-UNDO: a copy of what a delete is about to remove, and the way back.

Foreign keys are enforced here, the way Neon enforces them, because the restore writes rows back in
the same chain the delete took them out of. The rules this file pins down:
  - a snapshot exists only if the delete happened,
  - the way back puts the rows in with the ids they had,
  - a restore that cannot be complete writes nothing at all,
  - the last three copies are kept, and a copy too big to keep is refused before anything is deleted.
"""
import os, tempfile

os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
os.environ["PLATFORM_OWNER_EMAILS"] = "undo-owner@x.com"
os.environ["PLATFORM_COMMISSION_PERCENT"] = "5"

from sqlalchemy import event
import db


@event.listens_for(db.engine, "connect")
def _fk(conn, _rec):
    conn.execute("PRAGMA foreign_keys=ON")


from fastapi.testclient import TestClient  # noqa: E402
from main import app  # noqa: E402
import undo  # noqa: E402

c = TestClient(app)
H = lambda t: {"Authorization": f"Bearer {t}"}
PW = "undo-panel-1"
N = [0]


def panel(tok):
    os.environ["PLATFORM_OWNER_EMAILS"] = f"undo-owner{N[0]}@x.com"
    from db import SessionLocal
    import models as m
    import ownerpanel
    s = SessionLocal()
    try:
        row = s.get(m.PlatformSetting, "owner.password")
        if row:
            row.value = ownerpanel.hash_password(PW)
        else:
            s.add(m.PlatformSetting(key="owner.password", value=ownerpanel.hash_password(PW)))
        s.commit()
    finally:
        s.close()
    key = c.post("/platform/gate/open", json={"password": PW}, headers=H(tok)).json()["key"]
    return {**H(tok), "X-Kenz-Key": key}


def reg(email, role):
    r = c.post("/auth/register", json={"email": email, "password": "secret1", "role": role, "name": email})
    assert r.status_code == 201, r.text
    return r.json()["token"]


def shop():
    """A store with a product, an order, a message on it, a read marker and a plan payment."""
    N[0] += 1
    s = reg(f"undo-owner{N[0]}@x.com", "seller")
    b = reg(f"undo-buyer{N[0]}@x.com", "buyer")
    assert c.post("/store", json={"name": f"Store {N[0]}", "slug": f"undo-{N[0]}"}, headers=H(s)).status_code == 201
    p = c.post("/products", json={"name": "Dress", "price": 500, "quantity": 5}, headers=H(s)).json()
    c.post("/cart", json={"product_id": p["id"], "quantity": 1}, headers=H(b))
    o = c.post("/checkout", json={"customer_name": "Mona", "customer_phone": "01000000000",
                                  "address": "12 El Nogoom street", "governorate": "القاهرة",
                                  "payment_method": "cod"}, headers=H(b)).json()["orders"][0]["id"]
    c.post(f"/orders/{o}/messages", json={"body": "hello", "kind": "text"}, headers=H(b))
    c.post(f"/orders/{o}/read", headers=H(s))
    from db import SessionLocal
    import models as m
    from team import PlanPayment
    d = SessionLocal()
    try:
        st = d.query(m.Store).filter(m.Store.slug == f"undo-{N[0]}").one()
        d.add(PlanPayment(store_id=st.id, plan="pro", method="instapay", amount=199, status="paid", paid_by=1))
        d.commit()
        sid = st.id
    finally:
        d.close()
    return s, b, sid, o, p["id"]


def count(table):
    from sqlalchemy import func, select
    from db import SessionLocal
    import models as m
    d = SessionLocal()
    try:
        return d.scalar(select(func.count()).select_from(m.Base.metadata.tables[table]))
    finally:
        d.close()


def test_deleting_a_store_keeps_a_copy_and_the_way_back_restores_it():
    s, b, sid, oid, pid = shop()
    h = panel(s)
    before = {t: count(t) for t in ("stores", "products", "orders", "order_messages", "chat_reads", "plan_payments")}
    r = c.post(f"/platform/stores/{sid}/delete", json={"confirm": f"Store {N[0]}"}, headers=h)
    assert r.status_code == 200, r.text
    snaps = c.get("/platform/snapshots", headers=h).json()
    assert len(snaps) == 1 and snaps[0]["kind"] == "store" and snaps[0]["label"] == f"Store {N[0]}"
    assert snaps[0]["rows"] >= 6 and snaps[0]["bytes"] > 0

    back = c.post(f"/platform/snapshots/{snaps[0]['id']}/restore", headers=h)
    assert back.status_code == 200, back.text
    assert count("stores") == before["stores"] and count("products") == before["products"]
    assert count("orders") == before["orders"] and count("order_messages") == before["order_messages"]
    assert count("chat_reads") == before["chat_reads"] and count("plan_payments") == before["plan_payments"]
    # the ids are the ones it had, so the order still belongs to the store and the message to the order
    from db import SessionLocal
    import models as m
    d = SessionLocal()
    try:
        o = d.get(m.Order, oid)
        assert o and o.store_id == sid
        assert d.query(m.Product).filter(m.Product.id == pid).one().store_id == sid
    finally:
        d.close()
    # the copy is used up: restoring twice cannot double anything
    assert c.get("/platform/snapshots", headers=h).json() == []
    assert c.post(f"/platform/snapshots/{snaps[0]['id']}/restore", headers=h).status_code == 404


def test_the_full_wipe_can_be_put_back():
    s, b, sid, oid, pid = shop()
    h = panel(s)
    before = {t: count(t) for t in ("stores", "products", "orders", "order_items", "order_messages")}
    assert c.post("/platform/wipe-market", json={"confirm": "امسح السوق"}, headers=h).status_code == 200
    assert count("stores") == 0
    snaps = c.get("/platform/snapshots", headers=h).json()
    assert snaps[0]["kind"] == "wipe"
    back = c.post(f"/platform/snapshots/{snaps[0]['id']}/restore", headers=h)
    assert back.status_code == 200, back.text
    for t in ("stores", "products", "orders", "order_items", "order_messages"):
        assert count(t) == before[t], t


def test_it_refuses_cleanly_when_the_slug_was_taken_meanwhile():
    s, b, sid, oid, pid = shop()
    h = panel(s)
    name = f"Store {N[0]}"
    assert c.post(f"/platform/stores/{sid}/delete", json={"confirm": name}, headers=h).status_code == 200
    snap = c.get("/platform/snapshots", headers=h).json()[0]
    stores_before = count("stores")
    snaps_before = len(c.get("/platform/snapshots", headers=h).json())
    # someone opens a new store with the same link in the meantime
    other = reg(f"undo-other{N[0]}@x.com", "seller")
    assert c.post("/store", json={"name": "New one", "slug": f"undo-{N[0]}"}, headers=H(other)).status_code == 201
    r = c.post(f"/platform/snapshots/{snap['id']}/restore", headers=h)
    assert r.status_code == 409, r.text
    # whichever check fires first - the slug or an id that was reused - the answer is a refusal that
    # names what blocked it, and nothing moves
    assert "الرابط" in r.json()["detail"] or "بنفس الأرقام" in r.json()["detail"]
    # nothing moved: the new store is still there and the copy is still there
    assert count("stores") == stores_before + 1
    assert len(c.get("/platform/snapshots", headers=h).json()) == snaps_before


def test_only_the_last_three_copies_are_kept():
    s, b, sid, oid, pid = shop()
    h = panel(s)
    for i in range(4):
        N[0] += 1
        other = reg(f"undo-x{N[0]}@x.com", "seller")
        c.post("/store", json={"name": f"X {N[0]}", "slug": f"undo-x-{N[0]}"}, headers=H(other))
        from db import SessionLocal
        import models as m
        d = SessionLocal()
        try:
            xid = d.query(m.Store).filter(m.Store.slug == f"undo-x-{N[0]}").one().id
        finally:
            d.close()
        assert c.post(f"/platform/stores/{xid}/delete", json={"confirm": f"X {N[0]}"}, headers=h).status_code == 200
    assert len(c.get("/platform/snapshots", headers=h).json()) == undo.KEEP == 3


def test_a_copy_too_big_is_refused_before_anything_is_deleted(monkeypatch):
    s, b, sid, oid, pid = shop()
    h = panel(s)
    monkeypatch.setattr(undo, "MAX_BYTES", 10)
    stores_before = count("stores")
    snaps_before = len(c.get("/platform/snapshots", headers=h).json())
    r = c.post(f"/platform/stores/{sid}/delete", json={"confirm": f"Store {N[0]}"}, headers=h)
    assert r.status_code == 413, r.text
    assert count("stores") == stores_before          # nothing was deleted
    assert len(c.get("/platform/snapshots", headers=h).json()) == snaps_before   # and no half-made copy
