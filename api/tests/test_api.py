import os, tempfile
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
from fastapi.testclient import TestClient
from main import app

c = TestClient(app)
H = lambda t: {"Authorization": f"Bearer {t}"}


def reg(email, role):
    return c.post("/auth/register", json={"email": email, "password": "secret1", "role": role, "name": email}).json()["token"]


def test_full_flow():
    s1 = reg("s1@x.com", "seller"); s2 = reg("s2@x.com", "seller"); b = reg("b@x.com", "buyer")
    assert c.post("/store", json={"name": "A", "slug": "aa", "description": ""}, headers=H(s1)).status_code == 201
    assert c.post("/store", json={"name": "B", "slug": "bb"}, headers=H(s2)).status_code == 201
    p1 = c.post("/products", json={"name": "Shirt", "price": 100, "cost": 60, "quantity": 10, "min_quantity": 2}, headers=H(s1)).json()
    p2 = c.post("/products", json={"name": "Ring", "price": 50, "cost": 20, "quantity": 5}, headers=H(s2)).json()
    # manual order from Instagram
    o = c.post("/orders/manual", json={"customer_name": "Mona", "source": "instagram", "items": [{"product_id": p1["id"], "quantity": 3}]}, headers=H(s1))
    assert o.status_code == 201 and o.json()["total"] == 300
    assert c.get("/products", headers=H(s1)).json()[0]["quantity"] == 7
    # buyer cart from two stores -> two orders
    c.post("/cart", json={"product_id": p1["id"], "quantity": 2}, headers=H(b))
    cart = c.post("/cart", json={"product_id": p2["id"], "quantity": 1}, headers=H(b)).json()
    assert cart["total"] == 250
    co = c.post("/checkout", json={"customer_name": "Sara", "customer_phone": "01000000", "address": "Cairo 12 Nile St", "governorate": "القاهرة"}, headers=H(b))
    assert co.status_code == 201 and len(co.json()["orders"]) == 2
    assert len(c.get("/orders", headers=H(s1)).json()) == 2 and len(c.get("/orders", headers=H(s2)).json()) == 1
    assert len(c.get("/my-orders", headers=H(b)).json()) == 2
    # stock: 10-3-2 = 5, low stock none; sell more to trigger
    assert c.get("/products", headers=H(s1)).json()[0]["quantity"] == 5
    c.post(f"/products/{p1['id']}/stock", json={"change": -3}, headers=H(s1))
    assert len(c.get("/inventory/low", headers=H(s1)).json()) == 1
    # overselling blocked
    bad = c.post("/orders/manual", json={"customer_name": "X", "items": [{"product_id": p1["id"], "quantity": 99}]}, headers=H(s1))
    assert bad.status_code == 400
    # expenses + profit: sales 500, cost 300, expense 40 -> 160
    c.post("/expenses", json={"category": "shipping", "amount": 40}, headers=H(s1))
    sm = c.get("/summary", headers=H(s1)).json()
    assert (sm["sales"], sm["cost_of_goods"], sm["expenses"], sm["net_profit"]) == (500, 300, 40, 160)
    # cancel restores stock and drops from profit
    oid = o.json()["id"]
    c.patch(f"/orders/{oid}/status", json={"status": "canceled"}, headers=H(s1))
    assert c.get("/summary", headers=H(s1)).json()["sales"] == 200


def test_security():
    s = reg("s3@x.com", "seller"); b = reg("b3@x.com", "buyer")
    assert c.get("/products").status_code == 401
    assert c.get("/orders", headers=H(b)).status_code == 403
    assert c.post("/cart", json={"product_id": 1, "quantity": 1}, headers=H(s)).status_code == 201  # sellers can shop too
    assert c.post("/auth/login", json={"email": "s3@x.com", "password": "nope12"}).status_code == 401
    assert c.get("/public/products?q=Shirt").status_code == 200


def test_colors():
    s = reg("col-seller@x.com", "seller")
    c.post("/store", json={"name": "ألوان", "slug": "colors-shop"}, headers=H(s))
    p = c.post("/products", headers=H(s), json={"name": "تيشيرت", "price": 100, "quantity": 5, "colors": [
        {"name": "أحمر", "hex": "#ff0000", "image_url": "r"}, {"name": "أزرق", "hex": "#0000ff", "image_url": "b"}]}).json()
    assert [x["name"] for x in p["colors"]] == ["أحمر", "أزرق"]
    pub = [x for x in c.get("/public/products").json() if x["id"] == p["id"]][0]
    assert pub["colors"][1]["image_url"] == "b"
    assert c.post("/cart", json={"product_id": p["id"], "quantity": 1, "color": "أخضر"}, headers=H(s)).status_code == 400
    c.post("/cart", json={"product_id": p["id"], "quantity": 1, "color": "أزرق"}, headers=H(s))
    r = c.post("/cart", json={"product_id": p["id"], "quantity": 1, "color": "أحمر"}, headers=H(s)).json()
    assert sorted(i["color"] for i in r["items"]) == ["أحمر", "أزرق"]
    o = c.post("/checkout", json={"customer_name": "فرح محمد", "customer_phone": "01001234567", "address": "دمياط شارع البحر", "governorate": "دمياط"}, headers=H(s)).json()
    assert sorted(i["color"] for i in o["orders"][0]["items"]) == ["أحمر", "أزرق"]


def test_store_profile():
    s = reg("prof@x.com", "seller")
    c.post("/store", json={"name": "قديم", "slug": "prof-shop"}, headers=H(s))
    assert c.put("/store", json={"name": "جديد", "description": "وصف", "logo_url": "L"}, headers=H(s)).json()["name"] == "جديد"
    c.post("/products", json={"name": "x", "price": 1, "quantity": 2}, headers=H(s))
    pub = c.get("/public/stores/prof-shop").json()
    assert pub["description"] == "وصف" and pub["logo_url"] == "L" and pub["product_count"] == 1


def test_profile():
    from fastapi.testclient import TestClient
    import main
    c = TestClient(main.app)
    r = c.post("/auth/register", json={"name": "P", "email": "prof@t.com", "password": "secret12", "role": "seller"})
    h = {"Authorization": "Bearer " + r.json()["token"]}
    assert c.get("/me", headers=h).json()["email"] == "prof@t.com"
    assert c.put("/me", headers=h, json={"name": "New", "avatar_url": "data:image/jpeg;base64,AAAA"}).json()["name"] == "New"
    assert c.put("/me", headers=h, json={"name": "New", "avatar_url": "http://x"}).status_code == 422
    assert c.post("/me/email", headers=h, json={"email": "p2@t.com", "current_password": "bad"}).status_code == 403
    assert c.post("/me/email", headers=h, json={"email": "p2@t.com", "current_password": "secret12"}).json()["email"] == "p2@t.com"
    assert c.post("/me/password", headers=h, json={"current_password": "secret12", "new_password": "newpass1"}).status_code == 200
    assert c.post("/auth/login", json={"email": "p2@t.com", "password": "newpass1"}).status_code == 200
    assert c.post("/auth/login", json={"email": "p2@t.com", "password": "secret12"}).status_code == 401
