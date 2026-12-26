"""The team feature: roles, invites, and the rules holding on the server.

Every check here talks to the API directly, the way a browser would, so the answers do not depend on
any button being hidden on the screen.
"""
import os, tempfile
os.environ["DATABASE_URL"] = "sqlite:///" + tempfile.mktemp(suffix=".db")
from fastapi.testclient import TestClient
from conftest import last_code  # KENZ-OTP-CLOSED: the code comes from the sender, not the response
from main import app
import team as team_mod

c = TestClient(app)
H = lambda t: {"Authorization": f"Bearer {t}"}
_seq = 0
P = ""


def begin():
    """Every test gets its own store and its own people, all in one throwaway database."""
    global _seq, P
    _seq += 1
    P = f"t{_seq}"


def em(x):
    return f"{P}-{x}"


def reg(email, role="seller", name=""):
    email = em(email)
    r = c.post("/auth/register", json={"email": email, "password": "secret1", "role": role, "name": name or email})
    assert r.status_code == 201, r.text
    return r.json()["token"]


def setup_owner():
    tok = reg("owner@x.com")
    assert c.post("/store", json={"name": "Kenz Shop", "slug": f"kenz-{P}"}, headers=H(tok)).status_code == 201
    return tok


def pick(tok, plan="business", method="instapay"):
    """KENZ-PLAN-PAID: a paid plan goes through the payment step - start it, then complete it."""
    if plan == "free":
        return c.post("/plan", json={"plan": "free", "method": None}, headers=H(tok))
    started = c.post("/plan/pay", json={"plan": plan, "method": method}, headers=H(tok))
    if started.status_code != 200:
        return started
    return c.post(f"/plan/pay/{started.json()['payment_id']}/complete", headers=H(tok))


def test_plan_gates_the_team():
    begin()
    tok = setup_owner()
    t = c.get("/team", headers=H(tok)).json()
    assert t["plan"] == "free" and t["is_owner"] is True and len(t["people"]) == 1
    r = c.post("/team/invite", json={"email": em("a@x.com"), "role": "manager"}, headers=H(tok))
    assert r.status_code == 402, r.text  # no business plan, no people
    assert pick(tok).json()["plan"] == "business"
    assert c.get("/team", headers=H(tok)).json()["can_manage"] is True


def test_invite_then_join_by_logging_in():
    begin()
    tok = setup_owner()
    pick(tok)
    r = c.post("/team/invite", json={"email": em("mona@x.com"), "role": "manager"}, headers=H(tok))
    assert r.status_code == 201, r.text
    assert [p["status"] for p in r.json()["people"]] == ["active", "invited"]

    mona = reg("mona@x.com", role="buyer")
    assert c.get("/me", headers=H(mona)).json()["role"] == "seller"  # promoted, not an empty account
    store = c.get("/store", headers=H(mona))
    assert store.status_code == 200 and store.json()["name"] == "Kenz Shop"
    assert c.get("/team", headers=H(mona)).json()["role"] == "manager"


def test_join_by_login_code():
    begin()
    tok = setup_owner()
    pick(tok)
    c.post("/team/invite", json={"email": em("sara@x.com"), "role": "orders"}, headers=H(tok))
    c.post("/auth/otp/request", json={"identifier": em("sara@x.com")})
    code = last_code()  # KENZ-OTP-CLOSED: the code comes from the sender, never the response
    tok2 = c.post("/auth/otp/verify", json={"identifier": em("sara@x.com"), "code": code, "role": "buyer"}).json()["token"]
    assert c.get("/me", headers=H(tok2)).json()["role"] == "seller"
    assert c.get("/store", headers=H(tok2)).status_code == 200


def test_orders_person_cannot_reach_money():
    begin()
    tok = setup_owner()
    pick(tok)
    c.post("/products", json={"name": "Shirt", "price": 100, "cost": 60, "quantity": 5}, headers=H(tok))
    c.post("/team/invite", json={"email": em("rania@x.com"), "role": "orders"}, headers=H(tok))
    o = reg("rania@x.com", role="buyer")

    # orders: yes
    assert c.get("/orders", headers=H(o)).status_code == 200
    # money and expenses: no, even calling the API straight
    for path in ("/summary", "/summary/daily?days=7", "/expenses"):
        r = c.get(path, headers=H(o))
        assert r.status_code == 403, (path, r.status_code)
        assert "الأرباح" in r.json()["detail"] or "المصاريف" in r.json()["detail"]
    assert c.post("/expenses", json={"category": "شحن", "amount": 50}, headers=H(o)).status_code == 403
    # products: can read the list (to read an order) but never the buying cost, and cannot change anything
    prods = c.get("/products", headers=H(o)).json()
    assert prods and "cost" not in prods[0] and prods[0]["name"] == "Shirt"
    assert c.post("/products", json={"name": "X", "price": 1, "quantity": 1}, headers=H(o)).status_code == 403
    assert c.put("/store", json={"name": "Hack", "payment_methods": ["cod"]}, headers=H(o)).status_code == 403
    assert c.post("/store", json={"name": "Mine", "slug": "mine"}, headers=H(o)).status_code == 403
    assert c.post("/orders/manual", json={"customer_name": "x", "items": [{"product_id": prods[0]["id"], "quantity": 1}]},
                  headers=H(o)).status_code == 403
    # people management is the owner's alone
    assert c.post("/team/invite", json={"email": em("z@x.com"), "role": "manager"}, headers=H(o)).status_code == 403
    assert c.patch("/team/people/1", json={"role": "manager"}, headers=H(o)).status_code == 403
    assert c.delete("/team/people/1", headers=H(o)).status_code == 403
    assert pick(o, "free").status_code == 403


def test_manager_runs_the_shop_but_not_the_people():
    begin()
    tok = setup_owner()
    pick(tok)
    c.post("/team/invite", json={"email": em("dina@x.com"), "role": "manager"}, headers=H(tok))
    d = reg("dina@x.com", role="buyer")
    assert c.post("/products", json={"name": "Ring", "price": 50, "cost": 20, "quantity": 3}, headers=H(d)).status_code == 201
    assert c.get("/summary", headers=H(d)).status_code == 200
    assert c.post("/expenses", json={"category": "شحن", "amount": 10}, headers=H(d)).status_code == 201
    assert c.put("/store", json={"name": "Kenz Shop 2", "payment_methods": ["cod"]}, headers=H(d)).status_code == 200
    assert c.get("/products", headers=H(d)).json()[0].get("cost") == 20.0  # a manager sees the cost
    assert c.post("/team/invite", json={"email": em("z@x.com"), "role": "manager"}, headers=H(d)).status_code == 403
    assert c.delete("/team/people/1", headers=H(d)).status_code == 403


def test_owner_changes_a_role_and_removes_someone():
    begin()
    tok = setup_owner()
    pick(tok)
    r = c.post("/team/invite", json={"email": em("nour@x.com"), "role": "orders"}, headers=H(tok)).json()
    mid = [p for p in r["people"] if p["email"] == em("nour@x.com")][0]["id"]
    n = reg("nour@x.com", role="buyer")
    assert c.get("/expenses", headers=H(n)).status_code == 403
    assert c.patch(f"/team/people/{mid}", json={"role": "manager"}, headers=H(tok)).status_code == 200
    assert c.get("/expenses", headers=H(n)).status_code == 200  # the new role applies at once
    assert c.delete(f"/team/people/{mid}", headers=H(tok)).status_code == 200
    assert c.get("/store", headers=H(n)).status_code in (403, 409)  # the store is gone from under them
    assert c.get("/me", headers=H(n)).json()["role"] == "buyer"


def test_guards_on_the_invite_itself():
    begin()
    tok = setup_owner()
    pick(tok)
    assert c.post("/team/invite", json={"email": em("owner@x.com"), "role": "manager"}, headers=H(tok)).status_code == 422
    assert c.post("/team/invite", json={"email": "not-an-email", "role": "manager"}, headers=H(tok)).status_code == 422
    c.post("/team/invite", json={"email": em("dup@x.com"), "role": "manager"}, headers=H(tok))
    assert c.post("/team/invite", json={"email": em("dup@x.com"), "role": "orders"}, headers=H(tok)).status_code == 409
    other = reg("boss@x.com")  # somebody who already runs their own store
    c.post("/store", json={"name": "Other", "slug": f"other-{P}"}, headers=H(other))
    assert c.post("/team/invite", json={"email": em("boss@x.com"), "role": "manager"}, headers=H(tok)).status_code == 409


def test_an_expired_invite_does_not_join():
    begin()
    tok = setup_owner()
    pick(tok)
    c.post("/team/invite", json={"email": em("late@x.com"), "role": "manager"}, headers=H(tok))
    from datetime import datetime, timedelta
    from db import SessionLocal
    db = SessionLocal()
    row = db.query(team_mod.StoreMember).filter(team_mod.StoreMember.email == em("late@x.com")).one()
    row.expires_at = datetime.utcnow() - timedelta(days=1)
    db.commit(); db.close()
    late = reg("late@x.com", role="buyer")
    assert c.get("/store", headers=H(late)).status_code in (403, 409)
    assert c.get("/me", headers=H(late)).json()["role"] == "buyer"


def test_the_owner_is_untouched():
    begin()
    """A store that never uses the team behaves exactly as before."""
    tok = setup_owner()
    assert c.get("/store", headers=H(tok)).json()["name"] == "Kenz Shop"
    assert c.get("/summary", headers=H(tok)).status_code == 200
    assert c.post("/products", json={"name": "Bag", "price": 90, "cost": 40, "quantity": 2}, headers=H(tok)).status_code == 201


def test_inviting_someone_who_already_has_an_account():
    """Her friend signed up before the invite: the store is there the next time she opens the app."""
    begin()
    tok = setup_owner()
    pick(tok)
    friend = reg("friend@x.com", role="buyer")  # already has an account, as a buyer
    assert c.get("/store", headers=H(friend)).status_code in (403, 409)
    r = c.post("/team/invite", json={"email": em("friend@x.com"), "role": "orders"}, headers=H(tok))
    assert r.status_code == 201, r.text
    assert [p["status"] for p in r.json()["people"]] == ["active", "active"]  # no pending invite to accept
    assert c.get("/store", headers=H(friend)).status_code == 200  # straight in, same session
    assert c.get("/me", headers=H(friend)).json()["role"] == "seller"


# ---------- the subscription: choosing it at sign-up, changing it later in settings ----------
def test_the_price_list_needs_no_store():
    begin()
    r = c.get("/plans")
    assert r.status_code == 200, r.text
    assert [(p["id"], p["price"]) for p in r.json()["plans"]] == [("free", 0), ("pro", 199), ("business", 399)]


def test_free_signup_lands_on_free_with_nothing_to_pay():
    begin()
    tok = setup_owner()  # signs up, makes the store, picks free: no payment step at all
    p = c.get("/plan", headers=H(tok)).json()
    assert p["plan"] == "free" and p["last_payment"] is None
    assert c.get("/team", headers=H(tok)).json()["plan"] == "free"
    # and free really is the free plan: the team is not on it
    assert c.post("/team/invite", json={"email": em("a@x.com"), "role": "manager"}, headers=H(tok)).status_code == 402


def test_business_signup_ends_on_business_with_the_payment_recorded():
    begin()
    tok = setup_owner()
    r = pick(tok, "business", "wallet")
    assert r.status_code == 200, r.text
    assert r.json()["plan"] == "business" and r.json()["amount"] == 399  # KENZ-PLAN-PAID: through the payment step
    p = c.get("/plan", headers=H(tok)).json()
    assert p["plan"] == "business" and p["is_owner"] is True
    assert p["last_payment"]["method"] == "wallet" and p["last_payment"]["amount"] == 399
    # the store she just made is on business, and the team works on it
    t = c.get("/team", headers=H(tok)).json()
    assert t["plan"] == "business" and t["can_manage"] is True
    assert c.post("/team/invite", json={"email": em("z@x.com"), "role": "orders"}, headers=H(tok)).status_code == 201


def test_a_paid_plan_will_not_go_through_without_a_payment_method():
    begin()
    tok = setup_owner()
    # KENZ-PLAN-PAID: a direct upgrade call is refused outright now
    assert c.post("/plan", json={"plan": "pro"}, headers=H(tok)).status_code == 409
    assert c.post("/plan", json={"plan": "pro", "method": "instapay"}, headers=H(tok)).status_code == 409
    assert c.get("/plan", headers=H(tok)).json()["plan"] == "free"  # nothing changed


def test_the_plan_can_still_be_changed_later_and_free_costs_nothing():
    begin()
    tok = setup_owner()
    pick(tok, "business", "online")
    assert c.get("/plan", headers=H(tok)).json()["plan"] == "business"
    assert pick(tok, "pro", "online").json()["amount"] == 199
    assert c.get("/plan", headers=H(tok)).json()["plan"] == "pro"
    r = pick(tok, "free")
    assert r.status_code == 200 and r.json()["amount"] == 0
    p = c.get("/plan", headers=H(tok)).json()
    assert p["plan"] == "free"
    assert p["last_payment"]["plan"] == "pro"  # going down to free does not pretend she paid again


def test_a_member_sees_the_plan_but_only_the_owner_changes_it():
    begin()
    tok = setup_owner()
    pick(tok)
    c.post("/team/invite", json={"email": em("mona@x.com"), "role": "manager"}, headers=H(tok))
    mona = reg("mona@x.com", role="buyer")
    p = c.get("/plan", headers=H(mona)).json()
    assert p["plan"] == "business" and p["is_owner"] is False
    assert c.post("/plan", json={"plan": "free"}, headers=H(mona)).status_code == 403
    assert c.post("/plan", json={"plan": "pro", "method": "online"}, headers=H(mona)).status_code == 403
    assert c.get("/plan", headers=H(tok)).json()["plan"] == "business"
