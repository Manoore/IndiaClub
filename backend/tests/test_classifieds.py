"""Classifieds: who can post, review, contact privacy, extras paid by card, featured slots, reports, roles.

Runs against the live-server suites' backend. The card and date tests also need the fake Stripe
(FAKE_STRIPE_URL) and the local-only /_test/set helper, and are skipped without them.
"""
import io
import os
import uuid

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
FAKE = os.environ.get("FAKE_STRIPE_URL", "http://127.0.0.1:8013")
try:
    requests.get(f"{FAKE}/_fake/sessions", timeout=2).raise_for_status()
    HAVE_FAKE = True
except Exception:
    HAVE_FAKE = False
needs_fake = pytest.mark.skipif(not HAVE_FAKE, reason="fake Stripe not running")
BASE = {"title": "Dining table", "category": "for-sale", "location": "Dayton", "price": "$50", "contact": "seller@example.com",
        "rules_ok": True, "action": "submit"}


@pytest.fixture(scope="module")
def admin_h():
    r = requests.post(f"{API}/admin/login", json={"username": "admin", "password": "admin123"})
    return {"Authorization": f"Bearer {r.json()['token']}"}


def member(tier=None):
    r = requests.post(f"{API}/members/register", json={"first_name": "Cl", "last_name": "Tester", "password": "secret123", "phone": "9375550100",
                                                       "email": f"cl_{uuid.uuid4().hex[:10]}@example.com"})
    assert r.status_code == 200, r.text
    h, m = {"Authorization": f"Bearer {r.json()['token']}"}, r.json()["member"]
    if tier:
        s = requests.post(f"{API}/members/me/subscribe", headers=h, json={
            "plan": "regular", "tier": tier, "payment_method": "stripe", "school_name": "WSU", "degree_program": "CS"})
        assert s.status_code == 200, s.text
    return h, m


def post(h, **kw):
    return requests.post(f"{API}/members/me/classifieds", headers=h, json={**BASE, **kw})


def mine(h):
    return requests.get(f"{API}/members/me/classifieds", headers=h).json()


_viewer = {}


def viewer():
    """A free account, enough to browse."""
    if not _viewer:
        _viewer.update(member()[0])
    return _viewer


def public_ids():
    return [c["id"] for c in requests.get(f"{API}/classifieds", headers=viewer()).json()]


def approve(admin_h, cid):
    r = requests.post(f"{API}/admin/classifieds/{cid}/approve", headers=admin_h)
    assert r.status_code == 200, r.text


def live(admin_h, h, **kw):
    r = post(h, **kw)
    assert r.status_code == 200, r.text
    cid = r.json()["listing"]["id"]
    approve(admin_h, cid)
    return cid


def shift(coll, id, **fields):
    requests.post(f"{BASE_URL}/_test/set", json={"coll": coll, "id": id, "set": fields}).raise_for_status()


def test_samples_hidden_but_kept(admin_h):
    assert not [i for i in public_ids() if i.startswith("cls-")]
    rows = requests.get(f"{API}/admin/classifieds", headers=admin_h).json()["listings"]
    assert len([c for c in rows if c["id"].startswith("cls-") and c["status"] == "closed"]) == 6


def test_free_accounts_pay_to_post():
    assert requests.post(f"{API}/members/me/classifieds", json=BASE).status_code == 401
    assert requests.post(f"{API}/classifieds", json=BASE).status_code == 405
    h, _ = member()
    assert post(h).status_code == 400  # no free ad, so months must be chosen
    me = mine(h)
    assert me["can_post"] is True and me["allowance"]["total"] == 0 and me["prices"]["rich"] is None
    assert post(h, format="rich", description="x", extra_months=1).status_code == 403


def test_review_contact_and_allowance(admin_h):
    h, _ = member("individual")
    r = post(h)
    assert r.status_code == 200, r.text
    cid = r.json()["listing"]["id"]
    assert r.json()["order"] is None and cid not in public_ids()
    assert mine(h)["allowance"] == {"total": 1, "used": 1}
    assert post(h, title="Second").status_code == 400  # allowance used
    approve(admin_h, cid)
    c = next(x for x in requests.get(f"{API}/classifieds", headers=viewer()).json() if x["id"] == cid)
    detail = requests.get(f"{API}/classifieds/{cid}", headers=viewer()).json()
    assert "seller@example.com" not in str(c) + str(detail) and "member_id" not in c and c["verified"]
    assert requests.post(f"{API}/classifieds/{cid}/contact").status_code == 401
    free, _ = member()
    assert requests.post(f"{API}/classifieds/{cid}/contact", headers=free).json()["contact"] == "seller@example.com"
    assert mine(h)["listings"][0]["contact_clicks"] == 1
    # editing sends it back to review; closing frees the allowance
    r = requests.put(f"{API}/members/me/classifieds/{cid}", headers=h, json={**BASE, "title": "Table, edited"})
    assert r.status_code == 200 and cid not in public_ids()
    assert requests.post(f"{API}/members/me/classifieds/{cid}/close", headers=h).status_code == 200
    assert mine(h)["allowance"]["used"] == 0
    assert post(h, title="Second").status_code == 200


def test_validation():
    h, _ = member("family")
    assert post(h, rules_ok=False).status_code == 400
    assert post(h, title="x" * 81).status_code in (400, 422)
    assert post(h, contact="call me").status_code == 400
    assert post(h, category="nope").status_code == 400
    assert post(h, location="Paris").status_code == 400
    assert post(h, format="rich", description="hi").status_code == 403  # Business only
    assert post(h, action="draft", title="Only a title", category="", location="", contact="", rules_ok=False).status_code == 200


def test_business_rich_listing(admin_h):
    from PIL import Image
    h, _ = member("business")
    assert post(h, format="rich", description="see https://spam.example").status_code == 400
    assert post(h, format="rich", description="ok", website="javascript:alert(1)").status_code == 400
    assert post(h, format="rich", description="ok", image_url="https://evil.example/x.jpg").status_code == 400
    buf = io.BytesIO()
    Image.new("RGB", (1200, 900), "orange").save(buf, "PNG")
    up = requests.post(f"{API}/members/me/classifieds/upload", headers=h, files={"file": ("a.png", buf.getvalue(), "image/png")})
    assert up.status_code == 200, up.text
    bad = requests.post(f"{API}/members/me/classifieds/upload", headers=h, files={"file": ("a.png", b"<svg/>", "image/png")})
    assert bad.status_code == 400
    other, _ = member("business")
    assert post(other, format="rich", description="ok", image_url=up.json()["url"]).status_code == 400  # someone else's photo
    cid = live(admin_h, h, format="rich", description="Line 1\nLine 2", image_url=up.json()["url"], website="www.example.com", member_offer="10% off")
    c = requests.get(f"{API}/classifieds/{cid}", headers=viewer()).json()
    assert c["poster"] == "business" and c["description"] == "Line 1\nLine 2" and c["website"].startswith("https://") and c["thumb_url"]
    assert requests.get(f"{BASE_URL}{c['thumb_url']}").headers["content-type"] == "image/jpeg"


def test_reject_and_resubmit(admin_h):
    h, _ = member("student")
    cid = post(h).json()["listing"]["id"]
    assert requests.post(f"{API}/admin/classifieds/{cid}/reject", headers=admin_h, json={"reason": "because"}).status_code == 400
    assert requests.post(f"{API}/admin/classifieds/{cid}/reject", headers=admin_h, json={"reason": "Wrong category", "note": "Try Free"}).status_code == 200
    it = mine(h)["listings"][0]
    assert it["state"] == "rejected" and it["reject_reason"] == "Wrong category" and it["reject_note"] == "Try Free"
    assert requests.put(f"{API}/members/me/classifieds/{cid}", headers=h, json={**BASE, "category": "free"}).status_code == 200
    assert mine(h)["listings"][0]["state"] == "pending"


def test_other_members_cannot_touch():
    a, _ = member("individual")
    b, _ = member("individual")
    cid = post(a).json()["listing"]["id"]
    assert requests.put(f"{API}/members/me/classifieds/{cid}", headers=b, json=BASE).status_code == 404
    assert requests.post(f"{API}/members/me/classifieds/{cid}/close", headers=b).status_code == 404


def test_three_reports_hide(admin_h):
    h, _ = member("individual")
    cid = live(admin_h, h)
    first, _ = member()
    for _i in range(3):  # one account counts once
        requests.post(f"{API}/classifieds/{cid}/report", headers=first, json={"reason": "Other"})
    assert cid in public_ids()
    for _i in range(2):
        requests.post(f"{API}/classifieds/{cid}/report", headers=member()[0], json={"reason": "Other", "note": "bad"})
    assert cid not in public_ids()
    assert requests.post(f"{API}/admin/classifieds/{cid}/clear-reports", headers=admin_h).status_code == 200
    assert cid in public_ids()


def test_club_notice_and_categories(admin_h):
    r = requests.post(f"{API}/admin/classifieds", headers=admin_h, json={
        "format": "rich", "title": "Volunteers needed", "category": "services", "location": "Dayton", "description": "Help at Diwali",
        "website": "https://example.com", "cta_label": "Sign up to help"})
    assert r.status_code == 200, r.text
    c = requests.get(f"{API}/classifieds/{r.json()['id']}", headers=viewer()).json()
    assert c["poster"] == "club" and c["cta_label"] == "Sign up to help"
    assert requests.delete(f"{API}/admin/classifieds/{c['id']}", headers=admin_h).status_code == 200
    k = requests.post(f"{API}/admin/classifieds/categories", headers=admin_h, json={"name": "Pets", "icon": "PawPrint"}).json()
    assert k["key"] == "pets" and "pets" in [x["key"] for x in requests.get(f"{API}/classifieds/options").json()["categories"]]
    requests.put(f"{API}/admin/classifieds/categories/{k['id']}", headers=admin_h, json={"name": "Pets", "icon": "PawPrint", "hidden": True})
    assert "pets" not in [x["key"] for x in requests.get(f"{API}/classifieds/options").json()["categories"]]


def test_allowance_override(admin_h):
    h, m = member("individual")
    assert requests.post(f"{API}/admin/classifieds/allowances", headers=admin_h, json={"email": m["email"], "extra": 1}).status_code == 200
    assert post(h).status_code == 200 and post(h, title="Two").status_code == 200 and post(h, title="Three").status_code == 400


def test_reviewer_role(admin_h):
    name = f"rev_{uuid.uuid4().hex[:6]}"
    r = requests.post(f"{API}/admin/users", headers=admin_h, json={"username": name, "name": "Rev", "role": "classifieds_reviewer", "password": "reviewer-pass-1"})
    assert r.status_code == 200, r.text
    t = requests.post(f"{API}/admin/login", json={"username": name, "password": "reviewer-pass-1"}).json()
    if "token" not in t:
        pytest.skip("two-step sign-in is on")
    rh = {"Authorization": f"Bearer {t['token']}"}
    h, _ = member("individual")
    cid = post(h).json()["listing"]["id"]
    assert requests.get(f"{API}/admin/classifieds", headers=rh).status_code == 200
    approve(rh, cid)
    assert requests.post(f"{API}/admin/classifieds/{cid}/feature", headers=rh, json={"on": True}).status_code == 200
    assert requests.post(f"{API}/admin/classifieds/{cid}/feature", headers=rh, json={"on": False}).status_code == 200
    assert requests.delete(f"{API}/admin/classifieds/{cid}", headers=rh).status_code == 403
    for path in ("members", "news", "stats", "classifieds/allowances", "donations"):
        assert requests.get(f"{API}/admin/{path}", headers=rh).status_code == 403, path
    log = requests.get(f"{API}/admin/audit-log", headers=admin_h, params={"entity": "classified"}).json()
    assert {"approve", "feature", "unfeature"} <= {x["action"] for x in (log if isinstance(log, list) else log.get("items") or log.get("rows"))}


# ---------------- card payments and dates ----------------
def pay(order, h):
    r = requests.post(f"{API}/payments/stripe/checkout", headers=h, json={"kind": "classified", "ref": order["id"]})
    assert r.status_code == 200, r.text
    sid = r.json()["session_id"]
    requests.post(f"{FAKE}/_fake/complete/{sid}")
    for _i in range(2):  # returning twice must not grant twice
        c = requests.get(f"{API}/payments/stripe/confirm", params={"session_id": sid}).json()
    assert c["status"] == "paid"
    return c


@needs_fake
def test_extra_listing_paid(admin_h):
    h, _ = member("family")
    live(admin_h, h)
    r = post(h, title="Extra one", extra_months=3)
    assert r.status_code == 200, r.text
    o, cid = r.json()["order"], r.json()["listing"]["id"]
    assert o["amount"] == 30 and r.json()["listing"]["state"] == "awaiting_payment"
    assert requests.post(f"{API}/admin/classifieds/{cid}/approve", headers=admin_h).status_code == 400  # unpaid
    assert requests.post(f"{API}/payments/stripe/checkout", headers=member()[0], json={"kind": "classified", "ref": o["id"]}).status_code == 401
    assert pay(o, h)["amount"] == 30
    it = next(x for x in mine(h)["listings"] if x["id"] == cid)
    assert it["state"] == "pending" and it["months_credit"] == 3
    approve(admin_h, cid)
    it = next(x for x in mine(h)["listings"] if x["id"] == cid)
    assert it["months_credit"] == 0 and it["paid_until"] and cid in public_ids()
    shift("classifieds", cid, paid_until={"days": -1})
    assert cid not in public_ids() and next(x for x in mine(h)["listings"] if x["id"] == cid)["state"] == "expired"
    r = requests.post(f"{API}/members/me/classifieds/{cid}/extras", headers=h, json={"months": 1})
    pay(r.json()["order"], h)
    assert cid in public_ids()


@needs_fake
def test_business_extra_price_and_refund(admin_h):
    h, _ = member("business")
    live(admin_h, h, format="rich", description="one")
    r = post(h, format="rich", description="two", extra_months=6, feature=True).json()
    assert r["order"]["amount"] == 200  # 6 x 25 + 50
    pay(r["order"], h)
    cid = r["listing"]["id"]
    approve(admin_h, cid)
    assert next(c for c in requests.get(f"{API}/classifieds", headers=viewer()).json() if c["id"] == cid)["featured"]
    x = requests.post(f"{API}/admin/payments/refund", headers=admin_h, json={"kind": "classified", "ref": r["order"]["id"], "reason": "test refund"})
    assert x.status_code == 200, x.text
    assert cid not in public_ids()


@needs_fake
def test_featured_places_are_limited(admin_h):
    for c in requests.get(f"{API}/admin/classifieds", headers=admin_h).json()["listings"]:
        requests.post(f"{API}/admin/classifieds/{c['id']}/feature", headers=admin_h, json={"on": False})
    ids = []
    for _i in range(6):
        ids.append(live(admin_h, member("individual")[0]))
        assert requests.post(f"{API}/admin/classifieds/{ids[-1]}/feature", headers=admin_h, json={"on": True}).status_code == 200
    h, _ = member("individual")
    cid = live(admin_h, h)
    assert requests.post(f"{API}/admin/classifieds/{cid}/feature", headers=admin_h, json={"on": True}).status_code == 400
    assert requests.get(f"{API}/classifieds/options").json()["next_feature_start"]
    pay(requests.post(f"{API}/members/me/classifieds/{cid}/extras", headers=h, json={"feature": True}).json()["order"], h)
    it = mine(h)["listings"][0]
    assert it["featured_from"] > it["posted_at"] and it["state"] == "live"  # booked for the next free start
    for i in ids:
        requests.post(f"{API}/admin/classifieds/{i}/feature", headers=admin_h, json={"on": False})


@needs_fake
def test_membership_expiry_hides_and_renewal_restores(admin_h):
    h, m = member("individual")
    cid = live(admin_h, h)
    shift("members", m["id"], **{"membership.end_date": {"days": -1}})
    assert cid not in public_ids()
    assert requests.post(f"{API}/members/me/renew", headers=h).status_code == 200
    assert cid in public_ids()


@needs_fake
def test_card_only_memberships_and_business_check(admin_h):
    h, _ = member()
    sub = {"plan": "regular", "tier": "family", "payment_method": "check"}
    assert requests.post(f"{API}/members/me/subscribe", headers=h, json=sub).status_code == 400
    r = requests.post(f"{API}/members/me/subscribe", headers=h, json={**sub, "tier": "business"})
    assert r.status_code == 200 and r.json()["membership"]["status"] == "pending"
    mid = r.json()["id"]
    r = requests.post(f"{API}/admin/members/{mid}/mark-paid", headers=admin_h, params={"status": "paid"})
    assert r.status_code == 200, r.text
    assert requests.get(f"{API}/members/me", headers=h).json()["membership"]["status"] == "active"


def test_business_guests_get_member_price(admin_h):
    from datetime import datetime, timedelta
    ev = requests.post(f"{API}/admin/events", headers=admin_h, json={
        "title": "Guest Price", "slug": f"gp-{uuid.uuid4().hex[:8]}", "category": "Diwali", "date": "Soon", "registration_open": True,
        "start_date": (datetime.utcnow() + timedelta(days=30)).isoformat(),
        "ticket_types": [{"id": "g", "name": "General", "price": 25, "non_member_price": 25, "member_price": 10, "quantity_total": 100, "quantity_sold": 0}]}).json()

    def quote(h, n, path="quote"):
        return requests.post(f"{API}/events/{ev['id']}/{path}", headers=h, json={
            "buyer_name": "B", "buyer_email": "b@example.com", "payment_method": "cash",
            "attendees": [{"ticket_type_id": "g", "kind": "guest", "name": f"G{i}"} for i in range(n)]}).json()
    b, _ = member("business")
    prices = [l["price"] for l in quote(b, 5)["lines"]]
    assert prices[4] > prices[0] and len(set(prices[:4])) == 1, prices
    quote(b, 3, "purchase-tickets")
    q = quote(b, 2)
    assert q["member_tickets"]["guests_used"] == 3 and q["lines"][0]["price"] < q["lines"][1]["price"]
    f, _ = member("family")
    assert quote(f, 1)["lines"][0]["category"] == "non_member"
