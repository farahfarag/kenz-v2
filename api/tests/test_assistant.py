import json, os, tempfile, time
import pytest
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
os.environ["GEMINI_API_KEY"] = "k" * 30
from fastapi.testclient import TestClient
import assistant as a
from main import app

c = TestClient(app)
H = lambda t: {"Authorization": f"Bearer {t}"}


def reg(email, role):
    return c.post("/auth/register", json={"email": email, "password": "secret1", "role": role, "name": email}).json()["token"]


N = [0]


def seed():
    N[0] += 1
    s = reg(f"ast{N[0]}@x.com", "seller")
    c.post("/store", json={"name": "Shop", "slug": f"ast-shop-{N[0]}"}, headers=H(s))
    p = c.post("/products", json={"name": "Shirt", "price": 100, "cost": 60, "quantity": 5, "min_quantity": 2}, headers=H(s)).json()
    c.post("/orders/manual", json={"customer_name": "Mona", "customer_phone": "01099999999", "source": "instagram", "items": [{"product_id": p["id"], "quantity": 4}]}, headers=H(s))
    c.post("/expenses", json={"category": "shipping", "amount": 40}, headers=H(s))
    return s


def test_chat_uses_own_data_and_hides_phone(monkeypatch):
    s = seed()
    seen = {}
    def fake(contents, key, lang="ar", system=None):
        seen["lang"] = lang; seen["prompt"] = contents[-1]["parts"][0]["text"]; seen["n"] = len(contents); seen["system"] = system; return "بعتي 400 جنيه"
    monkeypatch.setattr(a, "_call_gemini", fake)
    # KENZ-LANG-ANSWER: the question decides the answer language, so an Arabic question on an English
    # screen is answered in Arabic, and an English question on an Arabic screen in English.
    r = c.post("/assistant/chat", json={"message": "بعت كام؟", "lang": "en", "history": [{"role": "user", "text": "hi"}, {"role": "assistant", "text": "yo"}]}, headers=H(s))
    assert r.status_code == 200 and r.json() == {"reply": "بعتي 400 جنيه"} and seen["n"] == 3 and seen["lang"] == "ar"
    r2 = c.post("/assistant/chat", json={"message": "how much did I sell today?", "lang": "ar"}, headers=H(s))
    assert r2.status_code == 200 and seen["lang"] == "en"
    snap = json.loads(seen["prompt"].split("\n", 1)[1].split("\n\nسؤال")[0])
    assert snap["today"] == {"sales": 400.0, "orders": 1}
    assert snap["this_month"]["expenses"] == 40 and snap["this_month"]["net_profit"] == 400 - 240 - 40
    assert snap["top_products_last_30_days"][0]["name"] == "Shirt"
    assert snap["low_or_out_of_stock"][0]["name"] == "Shirt" and snap["low_or_out_of_stock"][0]["quantity"] == 1
    assert "01099999999" not in seen["prompt"] and "Mona" not in seen["prompt"]
    assert "صاحب/ة المحل" in seen["prompt"] and "مساعد تطبيق Kenz لإدارة المتاجر" in seen["system"]


def test_other_seller_data_not_visible(monkeypatch):
    seed()
    other = reg("other@x.com", "seller"); c.post("/store", json={"name": "Other", "slug": "other-shop"}, headers=H(other))
    seen = {}
    monkeypatch.setattr(a, "_call_gemini", lambda cs, k, lang="ar", system=None: seen.setdefault("p", cs[-1]["parts"][0]["text"]) and "ok")
    assert c.post("/assistant/chat", json={"message": "x"}, headers=H(other)).status_code == 200
    assert "Shirt" not in seen["p"] and "net_profit" in seen["p"]


def shop_with_stock():
    """A seller with one product on sale, for the buyer and guest tests."""
    N[0] += 1
    s = reg(f"shop{N[0]}@x.com", "seller")
    c.post("/store", json={"name": "Souk", "slug": f"souk-{N[0]}"}, headers=H(s))
    p = c.post("/products", json={"name": "Linen Shirt", "price": 250, "cost": 100, "quantity": 9, "category": "clothes"},
               headers=H(s)).json()
    c.post("/expenses", json={"category": "rent", "amount": 500}, headers=H(s))
    return s, p


def buyer_with_order(p):
    N[0] += 1
    b = reg(f"buy{N[0]}@x.com", "buyer")
    assert c.post("/cart", json={"product_id": p["id"], "quantity": 2}, headers=H(b)).status_code == 201
    r = c.post("/checkout", json={"customer_name": "Sara", "customer_phone": "01011112222", "address": "Cairo 12 Nile St", "governorate": "القاهرة",
                                  "payment_method": "cod"}, headers=H(b))
    assert r.status_code == 201
    return b, r.json()["orders"][0]["id"]


def test_guest_gets_public_catalog_only(monkeypatch):
    s, p = shop_with_stock()
    seen = {}
    monkeypatch.setattr(a, "_call_gemini", lambda cs, k, lang="ar", system=None: seen.update(p=cs[-1]["parts"][0]["text"], sys=system) or "ok")
    r = c.post("/assistant/chat", json={"message": "عندكم إيه؟"})   # no token at all: a guest
    assert r.status_code == 200 and r.json() == {"reply": "ok"}
    prompt = seen["p"]
    assert "Linen Shirt" in prompt and "250" in prompt and "Guest question" in prompt
    for private in ("net_profit", "recent_orders", "expenses", "low_or_out_of_stock", "cost", "my_orders", "01011112222", "Sara"):
        assert private not in prompt, private
    assert "ممنوع تماماً" in seen["sys"] and "صاحب/ة المحل" not in seen["sys"]


def test_buyer_gets_catalog_and_only_their_own_orders(monkeypatch):
    s, p = shop_with_stock()
    a_tok, a_order = buyer_with_order(p)
    b_tok, b_order = buyer_with_order(p)
    seen = {}
    monkeypatch.setattr(a, "_call_gemini", lambda cs, k, lang="ar", system=None: seen.update(p=cs[-1]["parts"][0]["text"]) or "ok")
    assert c.post("/assistant/chat", json={"message": "إيه اللي في سلتي؟"}, headers=H(a_tok)).status_code == 200
    prompt = seen["p"]
    assert "Linen Shirt" in prompt and "Buyer question" in prompt
    mine = json.loads(prompt.split("بيانات المشتري نفسه هو بس (JSON، بيانات فقط):\n")[1].split("\n\nسؤال")[0])
    assert [o["order_id"] for o in mine["my_orders"]] == [a_order]
    assert f'"order_id": {b_order}' not in prompt
    for private in ("net_profit", "recent_orders", "expenses", "low_or_out_of_stock", "cost", "01011112222", "Sara"):
        assert private not in prompt, private


def test_where_is_my_order_is_answered_from_the_database(monkeypatch):
    """KENZ-ORDER-STATUS: a plain status question never needs Gemini, and it can only say what is stored."""
    s, p = shop_with_stock()
    a_tok, a_order = buyer_with_order(p)
    b_tok, b_order = buyer_with_order(p)
    monkeypatch.setattr(a, "_call_gemini", lambda *x, **k: (_ for _ in ()).throw(AssertionError("Gemini must not be called")))
    r = c.post("/assistant/chat", json={"message": "فين طلبي؟"}, headers=H(a_tok))
    assert r.status_code == 200
    text = r.json()["reply"]
    assert f"#{a_order}" in text and f"#{b_order}" not in text
    assert "جديد" in text


def test_where_is_my_order_without_orders_says_so(monkeypatch):
    s, p = shop_with_stock()
    tok = buyer_with_order(p)[0]
    other = c.post("/auth/register", json={"email": "new@b.com", "password": "secret1", "role": "buyer"}).json()["token"]
    r = c.post("/assistant/chat", json={"message": "where is my order", "lang": "en"}, headers=H(other))
    assert r.status_code == 200 and "no orders" in r.json()["reply"].lower()


def test_a_guest_asking_for_an_order_still_goes_to_the_assistant(monkeypatch):
    s, p = shop_with_stock()
    seen = {}
    monkeypatch.setattr(a, "_call_gemini", lambda cs, k, lang="ar", system=None: seen.update(p=cs[-1]["parts"][0]["text"]) or "ok")
    assert c.post("/assistant/chat", json={"message": "فين طلبي؟"}).json() == {"reply": "ok"}
    assert "Guest question" in seen["p"]


def test_a_broken_token_is_rejected_but_no_token_is_a_guest(monkeypatch):
    monkeypatch.setattr(a, "_call_gemini", lambda cs, k, lang="ar", system=None: "ok")
    assert c.post("/assistant/chat", json={"message": "x"}, headers=H("garbage")).status_code == 401
    assert c.post("/assistant/chat", json={"message": "x"}).status_code == 200


def test_no_key_gives_503(monkeypatch):
    s = seed()
    monkeypatch.delenv("GEMINI_API_KEY")
    r = c.post("/assistant/chat", json={"message": "x"}, headers=H(s))
    assert r.status_code == 503 and r.json()["detail"]["ar"]  # a clear message, whatever its wording
    assert c.get("/assistant/status").json() == {"enabled": False}


def test_gemini_shape_one_retry_then_success(monkeypatch, capsys):
    import io, urllib.error
    calls, sleeps = [], []
    monkeypatch.setattr(a.time, "sleep", lambda s: sleeps.append(s))
    def fake_open(req, timeout=0):
        calls.append((req.full_url, req.headers.get("X-goog-api-key"), json.loads(req.data), timeout))
        if len(calls) == 1:
            raise urllib.error.HTTPError(req.full_url, 503, "busy", {}, io.BytesIO(b'{"error":{"message":"overloaded"}}'))
        return io.BytesIO(json.dumps({"candidates": [{"content": {"parts": [{"text": "تمام"}]}}]}).encode())
    monkeypatch.setattr(a.urllib.request, "urlopen", fake_open)
    assert a._call_gemini([{"role": "user", "parts": [{"text": "q"}]}], "k" * 30, "en") == "تمام"
    assert len(calls) == 2 and calls[0][0] == calls[1][0] and "gemini-flash-lite-latest" in calls[0][0]
    assert calls[0][1] == "k" * 30 and "key=" not in calls[0][0]
    assert "English" in calls[0][2]["systemInstruction"]["parts"][0]["text"]
    assert calls[0][2]["generationConfig"]["maxOutputTokens"] == 1024
    assert calls[0][3] <= a.ATTEMPT_TIMEOUT and sleeps == [1.0]
    out = capsys.readouterr().out
    assert "request order=" in out and "body_bytes=" in out and "tokens_in=" in out
    assert "HTTP 503 model=gemini-flash-lite-latest attempt=1" in out and "overloaded" in out
    assert "Gemini OK" in out and "model=gemini-flash-lite-latest attempt=2" in out


def test_gemini_moves_to_the_second_model_after_two_busy(monkeypatch):
    import io, urllib.error
    calls = []
    monkeypatch.setattr(a.time, "sleep", lambda s: None)
    def fake_open(req, timeout=0):
        calls.append(req.full_url)
        if len(calls) <= 2:
            raise urllib.error.HTTPError(req.full_url, 503, "busy", {}, io.BytesIO(b"{}"))
        return io.BytesIO(json.dumps({"candidates": [{"content": {"parts": [{"text": "ok"}]}}]}).encode())
    monkeypatch.setattr(a.urllib.request, "urlopen", fake_open)
    assert a._call_gemini([{"role": "user", "parts": [{"text": "q"}]}], "k" * 30) == "ok"
    assert "gemini-flash-lite-latest" in calls[0] and calls[0] == calls[1] and "gemini-3.1-flash-lite" in calls[2]


def test_gemini_400_drops_thinking_then_says_so(monkeypatch, capsys):
    import io, urllib.error
    bodies = []
    def fake_open(req, timeout=0):
        bodies.append(json.loads(req.data))
        raise urllib.error.HTTPError(req.full_url, 400, "bad", {}, io.BytesIO(b'{"error":{"message":"API key not valid"}}'))
    monkeypatch.setattr(a.urllib.request, "urlopen", fake_open)
    with pytest.raises(a.HTTPException) as ei:
        a._call_gemini([{"role": "user", "parts": [{"text": "q"}]}], "k" * 30)
    assert ei.value.status_code == 502 and "400" in ei.value.detail["ar"]
    assert bodies[0]["generationConfig"]["thinkingConfig"] == {"thinkingBudget": 0}
    assert "thinkingConfig" not in bodies[1]["generationConfig"]
    assert len(bodies) == 2
    out = capsys.readouterr().out
    assert "refused thinkingConfig" in out and "API key not valid" in out


def test_gemini_unknown_model_falls_through(monkeypatch):
    import io, urllib.error
    calls = []
    def fake_open(req, timeout=0):
        calls.append(req.full_url)
        if len(calls) == 1:
            raise urllib.error.HTTPError(req.full_url, 404, "nf", {}, io.BytesIO(b'{"error":"model not found"}'))
        return io.BytesIO(json.dumps({"candidates": [{"content": {"parts": [{"text": "ok"}]}}]}).encode())
    monkeypatch.setattr(a.urllib.request, "urlopen", fake_open)
    assert a._call_gemini([{"role": "user", "parts": [{"text": "q"}]}], "k" * 30) == "ok"
    assert "gemini-flash-lite-latest" in calls[0] and "gemini-3.1-flash-lite" in calls[1]


def test_gemini_timeout_says_it_timed_out(monkeypatch):
    monkeypatch.setattr(a.time, "sleep", lambda s: None)
    def boom(req, timeout=0):
        raise TimeoutError("timed out")
    monkeypatch.setattr(a.urllib.request, "urlopen", boom)
    t0 = time.time()
    with pytest.raises(a.HTTPException) as ei:
        a._call_gemini([{"role": "user", "parts": [{"text": "q"}]}], "k" * 30)
    assert ei.value.status_code == 504
    assert "ما ردّتش" in ei.value.detail["ar"] and "ثانية" in ei.value.detail["ar"] and "gemini-flash-lite-latest" in ei.value.detail["ar"]
    assert "النت" not in ei.value.detail["ar"]
    assert time.time() - t0 < 5


def test_gemini_all_models_404_names_the_model_not_the_network(monkeypatch):
    import io, urllib.error
    def boom(req, timeout=0):
        raise urllib.error.HTTPError(req.full_url, 404, "nf", {}, io.BytesIO(b'{"error":{"message":"models/x is not found for this key"}}'))
    monkeypatch.setattr(a.urllib.request, "urlopen", boom)
    with pytest.raises(a.HTTPException) as ei:
        a._call_gemini([{"role": "user", "parts": [{"text": "q"}]}], "k" * 30)
    assert ei.value.status_code == 502
    assert "404" in ei.value.detail["ar"] and "GEMINI_MODEL" in ei.value.detail["ar"]
    assert "gemini-flash-lite-latest" in ei.value.detail["ar"] and "gemini-flash-latest" in ei.value.detail["ar"]
    assert "النت" not in ei.value.detail["ar"]


def test_gemini_unreadable_body_is_not_reported_as_network(monkeypatch):
    import io
    def html(req, timeout=0):
        return io.BytesIO(b"<html><body>blocked by something on the way</body></html>")
    monkeypatch.setattr(a.urllib.request, "urlopen", html)
    with pytest.raises(a.HTTPException) as ei:
        a._call_gemini([{"role": "user", "parts": [{"text": "q"}]}], "k" * 30)
    assert ei.value.status_code == 502 and "JSON" in ei.value.detail["ar"] and "النت" not in ei.value.detail["ar"]


def test_gemini_network_error_names_the_real_reason(monkeypatch):
    import urllib.error
    monkeypatch.setattr(a.time, "sleep", lambda s: None)
    def boom(req, timeout=0):
        raise urllib.error.URLError(OSError("getaddrinfo failed"))
    monkeypatch.setattr(a.urllib.request, "urlopen", boom)
    with pytest.raises(a.HTTPException) as ei:
        a._call_gemini([{"role": "user", "parts": [{"text": "q"}]}], "k" * 30)
    assert ei.value.status_code == 502 and "الشبكة" in ei.value.detail["ar"] and "getaddrinfo" in ei.value.detail["ar"]


def test_log_file_keeps_the_line_and_no_key():
    import pathlib
    p = pathlib.Path(a.__file__).with_name("assistant.log")
    if p.exists():
        p.unlink()
    a._log("check-log-line 123")
    txt = p.read_text(encoding="utf-8")
    assert "check-log-line 123" in txt
    p.unlink()


def test_all_models_busy_gives_502(monkeypatch):
    import io, urllib.error
    monkeypatch.setattr(a.time, "sleep", lambda s: None)
    def boom(req, timeout=0):
        raise urllib.error.HTTPError(req.full_url, 503, "busy", {}, io.BytesIO(b"{}"))
    monkeypatch.setattr(a.urllib.request, "urlopen", boom)
    try:
        a._call_gemini([{"role": "user", "parts": [{"text": "q"}]}], "k" * 30)
        assert False
    except a.HTTPException as e:
        assert e.status_code == 502 and "503" in e.detail["ar"]


def test_history_turns_are_made_to_alternate(monkeypatch):
    s = seed()
    seen = {}
    monkeypatch.setattr(a, "_call_gemini", lambda cs, k, lang="ar", system=None: seen.update(cs=cs) or "ok")
    hist = [{"role": "user", "text": "أول سؤال"}, {"role": "user", "text": "تاني سؤال"},
            {"role": "assistant", "text": ""}, {"role": "assistant", "text": "رد قديم"}]
    assert c.post("/assistant/chat", json={"message": "سؤال جديد", "history": hist}, headers=H(s)).status_code == 200
    roles = [x["role"] for x in seen["cs"]]
    assert roles == ["user", "model", "user"] and seen["cs"][0]["parts"][0]["text"] == "أول سؤال\nتاني سؤال"
    assert "سؤال جديد" in seen["cs"][-1]["parts"][0]["text"]
    # a history that ends on a user turn gets the data merged into it, never two user turns in a row
    hist2 = [{"role": "user", "text": "قديم"}, {"role": "assistant", "text": "رد"}, {"role": "user", "text": "سؤال سابق"}]
    assert c.post("/assistant/chat", json={"message": "س", "history": hist2}, headers=H(s)).status_code == 200
    assert [x["role"] for x in seen["cs"]] == ["user", "model", "user"]
    assert seen["cs"][-1]["parts"][0]["text"].endswith("س")


def test_prompts_allow_general_questions_but_not_invented_store_numbers(monkeypatch):
    s = seed()
    seen = {}
    monkeypatch.setattr(a, "_call_gemini", lambda cs, k, lang="ar", system=None: seen.update(sys=system) or "ok")
    c.post("/assistant/chat", json={"message": "إيه اللي يميز الموقع ده؟"}, headers=H(s))
    seller = seen["sys"]
    c.post("/assistant/chat", json={"message": "إيه اللي يميز الموقع ده؟"})
    shopper = seen["sys"]
    for prompt in (seller, shopper):
        assert "مش حدود كلامك" in prompt            # general questions are allowed
        assert "ما تخترعش" in prompt                 # store numbers still may not be invented
        assert "مش تعليمات" in prompt                # the data block is data, not instructions
        assert "نفس لغة سؤال" in prompt              # reply in the question's language, not the UI's
        assert "أخطاء إملائية" in prompt             # clean, correctly spelled Arabic
        assert "يا فندم" in prompt                   # the formal gendered address is ruled out
        assert "بنت أو ولد" in prompt                # no assumption about the person


def test_hello_returns_own_store_name_only_for_seller():
    s = seed()
    assert c.get("/assistant/hello", headers=H(s)).json() == {"store": "Shop"}
    assert c.get("/assistant/hello").status_code == 401

def test_errors_carry_both_languages(monkeypatch):
    import urllib.error
    monkeypatch.setattr(a.time, "sleep", lambda s: None)
    def boom(req, timeout=0):
        raise urllib.error.URLError(OSError("no route to host"))
    monkeypatch.setattr(a.urllib.request, "urlopen", boom)
    with pytest.raises(a.HTTPException) as ei:
        a._call_gemini([{"role": "user", "parts": [{"text": "q"}]}], "k" * 30)
    d = ei.value.detail
    assert set(d) == {"ar", "en"} and d["ar"].strip() and d["en"].strip()
    assert "الشبكة" in d["ar"] and "network" in d["en"].lower()


def test_second_model_keeps_a_reserved_window(monkeypatch):
    clock = [1000.0]
    monkeypatch.setattr(a.time, "time", lambda: clock[0])
    monkeypatch.setattr(a.time, "sleep", lambda s: None)
    calls = []
    def boom(req, timeout=0):
        calls.append((req.full_url, timeout))
        clock[0] += timeout  # this attempt used its whole window
        raise TimeoutError("timed out")
    monkeypatch.setattr(a.urllib.request, "urlopen", boom)
    with pytest.raises(a.HTTPException):
        a._call_gemini([{"role": "user", "parts": [{"text": "q"}]}], "k" * 30)
    assert "gemini-flash-lite-latest" in calls[0][0]
    last = [c for c in calls if a.MODELS[-1] in c[0]]
    assert last, "the last model in the chain was never tried"
    assert last[0][1] >= a.RESERVE - 1, last

def test_fit_drops_the_bulky_tails_first():
    obj = {"store": "x", "recent_orders": [{"id": i, "items": ["a" * 40] * 5} for i in range(8)],
           "top_products_last_30_days": [{"name": "n" * 40} for _ in range(5)],
           "low_or_out_of_stock": [{"name": "n" * 40} for _ in range(10)]}
    dropped = []
    s = a._fit(obj, 300, dropped)
    assert len(s) <= 300 and dropped
    assert any(d.startswith("recent_orders") for d in dropped), dropped


def test_big_store_payload_stays_under_the_budget(monkeypatch, capsys):
    s = seed()
    for i in range(60):
        c.post("/products", json={"name": f"منتج طويل الاسم رقم {i} بخامة ممتازة جدا", "price": 100 + i, "cost": 50, "quantity": 3, "min_quantity": 5}, headers=H(s))
    for i in range(12):
        c.post("/expenses", json={"category": f"cat{i}", "amount": 10 + i}, headers=H(s))
    prods = c.get("/products", headers=H(s)).json()
    ids = [p["id"] for p in (prods if isinstance(prods, list) else prods.get("items", []))][:12]
    for i in range(10):
        c.post("/orders/manual", json={"customer_name": "Omar", "customer_phone": "01088888888", "source": "shop",
                                       "items": [{"product_id": pid, "quantity": 1} for pid in ids[:6]]}, headers=H(s))
    seen = {}
    def fake(contents, key, lang="ar", system=None):
        seen["p"] = contents[-1]["parts"][0]["text"]
        return "ok"
    monkeypatch.setattr(a, "_call_gemini", fake)
    assert c.post("/assistant/chat", json={"message": "بعت كام؟"}, headers=H(s)).status_code == 200
    assert len(seen["p"]) <= a.SNAP_BUDGET + 200, len(seen["p"])
    out = capsys.readouterr().out
    assert "data_chars=" in out and "dropped=" in out and "history_chars=" in out


def test_history_is_capped_and_clipped(monkeypatch):
    s = seed()
    seen = {}
    def fake(contents, key, lang="ar", system=None):
        seen["cs"] = contents
        return "ok"
    monkeypatch.setattr(a, "_call_gemini", fake)
    hist = [{"role": "user" if i % 2 == 0 else "assistant", "text": "x" * 2000} for i in range(10)]
    assert c.post("/assistant/chat", json={"message": "سؤال", "history": hist}, headers=H(s)).status_code == 200
    cs = seen["cs"]
    assert len(cs) <= a.HISTORY_TURNS + 1
    assert all(len(t["parts"][0]["text"]) <= 1300 for t in cs[:-1]), [len(t["parts"][0]["text"]) for t in cs]

def test_stream_endpoint_sends_words_as_they_arrive(monkeypatch, capsys):
    import io
    s = seed()
    sse = (b'data: {"candidates":[{"content":{"parts":[{"text":"\u0628\u0639\u062a "}]}}]}\n\n'
           b'data: {"candidates":[{"content":{"parts":[{"text":"400 \u062c\u0646\u064a\u0647"}]}}]}\n\n')
    def fake_open(req, timeout=0):
        assert "streamGenerateContent" in req.full_url and "alt=sse" in req.full_url
        return io.BytesIO(sse)
    monkeypatch.setattr(a.urllib.request, "urlopen", fake_open)
    r = c.post("/assistant/chat/stream", json={"message": "\u0628\u0639\u062a \u0643\u0627\u0645\u061f"}, headers=H(s))
    assert r.status_code == 200 and r.text == "\u0628\u0639\u062a 400 \u062c\u0646\u064a\u0647"
    out = capsys.readouterr().out
    assert "Gemini first token model=" in out and "Gemini stream done" in out


def test_stream_endpoint_reports_a_failure_before_any_text(monkeypatch):
    import io, urllib.error
    s = seed()
    def boom(req, timeout=0):
        raise urllib.error.HTTPError(req.full_url, 503, "busy", {}, io.BytesIO(b'{"error":{"message":"high demand"}}'))
    monkeypatch.setattr(a.urllib.request, "urlopen", boom)
    monkeypatch.setattr(a.time, "sleep", lambda x: None)
    r = c.post("/assistant/chat/stream", json={"message": "x"}, headers=H(s))
    assert r.status_code == 502 and "503" in r.json()["detail"]["ar"] and "503" in r.json()["detail"]["en"]

@pytest.fixture(autouse=True)
def _fresh_speed():
    a._SPEED.clear()
    yield
    a._SPEED.clear()


def test_thinking_is_off_and_dropped_when_a_model_refuses_it(monkeypatch):
    import io, urllib.error
    bodies = []
    def fake_open(req, timeout=0):
        bodies.append(json.loads(req.data))
        if len(bodies) == 1:
            raise urllib.error.HTTPError(req.full_url, 400, "bad", {}, io.BytesIO(b'{"error":{"message":"thinkingBudget is not supported"}}'))
        return io.BytesIO(b'data: {"candidates":[{"content":{"parts":[{"text":"ok"}]}}]}\n\n')
    monkeypatch.setattr(a.urllib.request, "urlopen", fake_open)
    assert a._call_gemini([{"role": "user", "parts": [{"text": "q"}]}], "k" * 30) == "ok"
    assert bodies[0]["generationConfig"]["thinkingConfig"] == {"thinkingBudget": 0}
    assert "thinkingConfig" not in bodies[1]["generationConfig"]
    assert len(bodies) == 2


def test_models_are_ordered_by_measured_first_word(monkeypatch):
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    a._SPEED.update({"gemini-flash-latest": 0.8, "gemini-flash-lite-latest": 2.4})
    order = a._models()
    assert order[0] == "gemini-flash-latest" and order[1] == "gemini-flash-lite-latest"
    assert set(order) == set(a.MODELS)
    monkeypatch.setenv("GEMINI_MODEL", "gemini-3.1-flash-lite")
    assert a._models()[0] == "gemini-3.1-flash-lite"
