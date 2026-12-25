"""KENZ-SHOPCAT: a spoken order lands in the cart as the products that are really there, and a picture
either names the product and the store that has it, or says plainly that the market does not have it.
The model is stubbed here: what is being tested is the matching and the honesty, not Gemini."""
import os, tempfile
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
from fastapi.testclient import TestClient
from main import app
import shopcat

c = TestClient(app)
H = lambda t: {"Authorization": f"Bearer {t}"}
SHOT = "data:image/jpeg;base64,/9j/4AAQSkZJRg=="
SOUND = "data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYEC"


def reg(email, role):
    return c.post("/auth/register", json={"email": email, "password": "secret1", "role": role, "name": email}).json()["token"]


def shop(slug):
    s = reg(f"{slug}-s@x.com", "seller"); b = reg(f"{slug}-b@x.com", "buyer")
    c.post("/store", json={"name": f"متجر {slug}", "slug": slug}, headers=H(s))
    a = c.post("/products", json={"name": "فستان كتان", "price": 850, "cost": 400, "quantity": 5, "category": "ملابس"}, headers=H(s)).json()
    d = c.post("/products", json={"name": "شنطة كروشيه", "price": 420, "cost": 160, "quantity": 3, "category": "شنط"}, headers=H(s)).json()
    return s, b, a, d


def test_a_spoken_order_lands_in_the_cart(monkeypatch):
    s, b, dress, bag = shop("cat-a")
    monkeypatch.setattr(shopcat, "transcribe", lambda raw: "عايزة فستان كتان وشنطة كروشيه")
    r = c.post("/assistant/voice", json={"audio": SOUND}, headers=H(b)).json()
    assert r["heard"] == "عايزة فستان كتان وشنطة كروشيه"
    assert {x["product_id"] for x in r["added"]} == {dress["id"], bag["id"]}
    assert r["missing"] == []
    cart = c.get("/cart", headers=H(b)).json()["items"]
    assert {i["product_id"] for i in cart} == {dress["id"], bag["id"]}
    assert "متجر cat-" in r["reply"] and "850" not in r["reply"]   # the reply names the store, not a price


def test_a_quantity_is_heard_and_the_word_that_matches_nothing_is_said_out_loud(monkeypatch):
    s, b, dress, bag = shop("cat-b")
    monkeypatch.setattr(shopcat, "transcribe", lambda raw: "عايزة اتنين فستان كتان وشيلة")
    r = c.post("/assistant/voice", json={"audio": SOUND}, headers=H(b)).json()
    assert [x["qty"] for x in r["added"]] == [2]
    assert r["missing"] == ["شيلة"]
    assert "شيلة" in r["reply"]
    cart = c.get("/cart", headers=H(b)).json()["items"]
    assert cart[0]["quantity"] == 2


def test_a_word_with_no_product_adds_nothing(monkeypatch):
    s, b, dress, bag = shop("cat-c")
    monkeypatch.setattr(shopcat, "transcribe", lambda raw: "عايزة تليفزيون")
    r = c.post("/assistant/voice", json={"audio": SOUND}, headers=H(b)).json()
    assert r["added"] == [] and r["missing"] == ["تليفزيون"]
    assert c.get("/cart", headers=H(b)).json()["items"] == []


def test_a_guest_is_told_to_log_in_and_nothing_is_added(monkeypatch):
    s, b, dress, bag = shop("cat-d")
    monkeypatch.setattr(shopcat, "transcribe", lambda raw: "فستان كتان")
    r = c.post("/assistant/voice", json={"audio": SOUND}).json()
    assert r["needs_login"] is True and r["added"] == []
    assert "دخول" in r["reply"]


def test_a_picture_of_something_in_the_market_names_it_and_the_store(monkeypatch):
    s, b, dress, bag = shop("cat-e")
    monkeypatch.setattr(shopcat, "describe_image", lambda raw: {"name": "فستان كتان", "category": "ملابس", "keywords": ["فستان"]})
    r = c.post("/assistant/photo", json={"image": SHOT}, headers=H(b)).json()
    assert r["found"]["name"] == "فستان كتان" and r["found"]["store"].startswith("متجر cat-")
    assert r["found"]["price"] == 850 and r["weak"] is False


def test_a_picture_of_something_missing_says_so_and_names_no_shop(monkeypatch):
    s, b, dress, bag = shop("cat-f")
    monkeypatch.setattr(shopcat, "describe_image", lambda raw: {"name": "تليفزيون سامسونج", "category": "إلكترونيات", "keywords": ["تليفزيون"]})
    r = c.post("/assistant/photo", json={"image": SHOT}, headers=H(b)).json()
    assert r["found"] is None and r["weak"] is True
    assert "متجر cat-" not in r["reply"] and "مش موجود" in r["reply"]


def test_without_the_key_both_say_so_plainly(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    s, b, dress, bag = shop("cat-g")
    assert c.post("/assistant/voice", json={"audio": SOUND}, headers=H(b)).status_code == 503
    assert c.post("/assistant/photo", json={"image": SHOT}, headers=H(b)).status_code == 503


def test_the_matching_itself():
    """The words that make a match and the words that must not."""
    rows = [
        {"name": shopcat.norm("فستان كتان"), "category": shopcat.norm("ملابس"), "price": 850, "in_stock": True},
        {"name": shopcat.norm("شنطة كروشيه"), "category": shopcat.norm("شنط"), "price": 420, "in_stock": True},
    ]
    class P:
        id = 1
    class S:
        name = "x"
    for r in rows:
        r["product"], r["store"] = P(), S()
    import types
    db = types.SimpleNamespace()          # best_match takes rows, so no database is needed here
    got = shopcat.best_match(db, "فستان كتان", rows)
    assert got["ok"] and got["row"]["price"] == 850
    got = shopcat.best_match(db, "فستان", rows)
    assert got["ok"] and got["row"]["price"] == 850        # one name word is enough
    assert shopcat.best_match(db, "جزمة رياضة", rows)["ok"] is False
    assert shopcat.best_match(db, "", rows)["reason"] == "empty"
    assert shopcat.quantity_of("عايزة ٣ شنطة") == 3
    assert shopcat.quantity_of("فستان") == 1
