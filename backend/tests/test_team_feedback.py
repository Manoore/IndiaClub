"""Team feedback, December 2026 (ICGD-01, 07, 09, 11, 12, 15, 18)."""
import copy
import os
import uuid

import pytest
import requests

from test_classifieds import API, BASE_URL, FAKE, admin_h, approve, live, member, mine, needs_fake, pay, post, public_ids, shift  # noqa: F401

PAGES = f"{API}/admin/site-settings/pages"


def publish(h, path, on):
    r = requests.put(PAGES, headers=h, json={"path": path, "published": on})
    assert r.status_code == 200, r.text


@pytest.fixture
def prices(admin_h):  # noqa: F811
    """Change ad prices inside a test; the original ones come back afterwards."""
    url = f"{API}/admin/classifieds/pricing"
    old = requests.get(url, headers=admin_h).json()

    def body(p):
        return {**{k: v for k, v in p.items() if k != "types"}, "types": {t["key"]: {k: v for k, v in t.items() if k not in ("key", "name")} for t in p["types"]}}

    def change(types=None, **top):
        b = body(copy.deepcopy(old))
        b.update(top)
        for k, v in (types or {}).items():
            b["types"][k].update(v)
        return requests.put(url, headers=admin_h, json=b)
    yield change
    assert requests.put(url, headers=admin_h, json=body(old)).status_code == 200


# ---------------- ICGD-01 ----------------
def test_listings_need_an_account(admin_h):  # noqa: F811
    h, _ = member("individual")
    cid = live(admin_h, h, title="Quiet oak shelf")
    for path in ("classifieds", f"classifieds/{cid}"):
        r = requests.get(f"{API}/{path}")
        assert r.status_code == 401 and "oak" not in r.text
        assert requests.get(f"{API}/{path}", headers={"Authorization": "Bearer nonsense"}).status_code == 401
    assert requests.post(f"{API}/classifieds/{cid}/contact").status_code == 401
    assert requests.post(f"{API}/classifieds/{cid}/track", json={"event": "view"}).status_code == 401
    assert "oak" not in requests.get(f"{API}/classifieds/options").text
    for viewer in (member()[0], h):
        assert cid in [c["id"] for c in requests.get(f"{API}/classifieds", headers=viewer).json()]
        assert requests.get(f"{API}/classifieds/{cid}", headers=viewer).json()["title"] == "Quiet oak shelf"


# ---------------- ICGD-07 / 11 / 15 ----------------
def test_pages_start_unpublished(admin_h):  # noqa: F811
    assert {"/programs", "/about/tax-returns", "/membership/honorary"} <= set(requests.get(f"{API}/site-settings").json()["hidden_pages"])
    for path in ("programs", "programs/scholarship", "tax-returns"):
        assert requests.get(f"{API}/{path}").status_code == 404, path
    assert len(requests.get(f"{API}/admin/programs", headers=admin_h).json()) >= 4  # content is kept
    assert not [s for s in requests.get(f"{API}/hero-slides").json() if (s.get("cta_link") or "").startswith("/programs")]
    assert requests.get(PAGES).status_code == 401
    assert requests.put(PAGES, headers=admin_h, json={"path": "/events", "published": False}).status_code == 400


def test_saving_site_content_keeps_pages_off(admin_h):  # noqa: F811
    s = requests.get(f"{API}/site-settings").json()
    assert requests.put(f"{API}/admin/site-settings", headers=admin_h, json=s).status_code == 200
    assert "/programs" in requests.get(f"{API}/site-settings").json()["hidden_pages"]


def test_republish_programs_and_hide_one(admin_h):  # noqa: F811
    publish(admin_h, "/programs", True)
    try:
        rows = requests.get(f"{API}/admin/programs", headers=admin_h).json()
        p = next(x for x in rows if x["slug"] == "scholarship")
        assert requests.get(f"{API}/programs/scholarship").status_code == 200
        requests.put(f"{API}/admin/programs/{p['id']}", headers=admin_h, json={**p, "published": False}).raise_for_status()
        assert requests.get(f"{API}/programs/scholarship").status_code == 404
        assert requests.get(f"{API}/programs/charity").status_code == 200
        assert "scholarship" not in [x["slug"] for x in requests.get(f"{API}/programs").json()]
        assert "/programs/scholarship" in requests.get(f"{API}/site-settings").json()["hidden_pages"]
        requests.put(f"{API}/admin/programs/{p['id']}", headers=admin_h, json={**p, "published": True}).raise_for_status()
    finally:
        publish(admin_h, "/programs", False)


def test_tax_documents_blocked_until_republished(admin_h):  # noqa: F811
    up = requests.post(f"{API}/admin/files/upload", headers=admin_h, files={"file": ("990.pdf", b"%PDF-1.4 test", "application/pdf")}).json()
    t = requests.post(f"{API}/admin/tax-returns", headers=admin_h, json={"year": 2098, "file_id": up["id"], "file_url": up["url"]}).json()
    link = f"{BASE_URL}/api/files/{up['id']}"
    try:
        assert requests.get(link).status_code == 404
        publish(admin_h, "/about/tax-returns", True)
        assert requests.get(link).status_code == 200
        assert 2098 in [x["year"] for x in requests.get(f"{API}/tax-returns").json()]
    finally:
        publish(admin_h, "/about/tax-returns", False)
        requests.delete(f"{API}/admin/tax-returns/{t['id']}", headers=admin_h)


def test_honorary_cannot_be_chosen(admin_h):  # noqa: F811
    assert "honorary" not in [p["slug"] for p in requests.get(f"{API}/membership-plans").json()]
    h, _ = member()
    r = requests.post(f"{API}/members/me/subscribe", headers=h, json={"plan": "honorary", "payment_method": "check"})
    assert r.status_code == 400
    assert "honorary" in [p["slug"] for p in requests.get(f"{API}/admin/membership-plans", headers=admin_h).json()]


# ---------------- ICGD-12 ----------------
def test_one_magazine_benefit():
    plans = requests.get(f"{API}/membership-plans").json()
    assert "samachar" not in str(plans).lower() and "namask" not in str(plans).lower()
    ext = next(p for p in plans if p["slug"] == "extended")
    for t in ext["tiers"]:
        assert t["benefits"].count("Free Vibrant Dayton Community Magazine") == 1, t["benefits"]
    for path in ("perks", "sponsorship-plans"):
        text = requests.get(f"{API}/{path}").text.lower()
        assert "samachar" not in text and "namask" not in text


# ---------------- ICGD-09 ----------------
MSG = {"name": "Asha", "email": "asha@example.com", "subject": "Hall hire", "message": "Is the hall free in May?"}


def test_contact_rejects_bad_input():
    for bad in ({"name": "  "}, {"message": " \n "}, {"email": "not-an-email"}, {"message": "x" * 5001}):
        assert requests.post(f"{API}/contact", json={**MSG, **bad}).status_code in (400, 422), bad


@needs_fake
def test_contact_reaches_the_club(admin_h):  # noqa: F811
    subject = f"Hall {uuid.uuid4().hex[:6]}"
    r = requests.post(f"{API}/contact", json={**MSG, "subject": subject})
    assert r.status_code == 200, r.text
    mail = [m for m in requests.get(f"{FAKE}/_fake/mail").json() if subject in str(m)]
    assert len(mail) == 1 and "asha@example.com" in str(mail[0].get("replyTo") or mail[0].get("reply_to")), mail
    to = requests.get(f"{API}/site-settings").json()["contact_email"]
    assert to in str(mail[0]["to"])
    row = next(x for x in requests.get(f"{API}/admin/contact-messages", headers=admin_h).json() if x["subject"] == subject)
    assert row["emailed"] is True


@pytest.mark.skipif(os.environ.get("NO_MAIL") != "1", reason="needs a backend without an email service")
def test_contact_reports_a_failed_delivery(admin_h):  # noqa: F811
    subject = f"Lost {uuid.uuid4().hex[:6]}"
    r = requests.post(f"{API}/contact", json={**MSG, "subject": subject})
    assert r.status_code == 502 and "couldn't deliver" in r.json()["detail"]
    row = next(x for x in requests.get(f"{API}/admin/contact-messages", headers=admin_h).json() if x["subject"] == subject)
    assert row["emailed"] is False  # still readable by the board


# ---------------- ICGD-18 ----------------
def test_entitlements_per_plan():
    for tier, regular, enhanced in (("student", 1, 0), ("individual", 1, 0), ("family", 1, 0), ("business", 1, 1), (None, 0, 0)):
        me = mine(member(tier)[0])
        assert (me["free_left"]["single"], me["free_left"]["rich"]) == (regular, enhanced), tier
        assert me["account_type"] == (tier or "free")


def test_pricing_is_admin_only_and_checked(prices, admin_h):  # noqa: F811
    url = f"{API}/admin/classifieds/pricing"
    assert requests.get(url).status_code == 401
    assert prices({"free": {"regular_price": 0}}).status_code == 422
    assert prices({"family": {"free_regular": 2}}).status_code == 200
    h, _ = member("family")
    assert mine(h)["allowance"]["total"] == 2
    assert post(h).status_code == 200 and post(h, title="B").status_code == 200 and post(h, title="C").status_code == 400
    log = requests.get(f"{API}/admin/audit-log", headers=admin_h, params={"entity": "classified_pricing"}).text
    assert "Family free_regular" in log


def test_yearly_allowance_keeps_sold_ads_counted(prices):
    h, _ = member("individual")
    cid = post(h).json()["listing"]["id"]
    assert requests.post(f"{API}/members/me/classifieds/{cid}/close", headers=h).status_code == 200
    assert mine(h)["allowance"]["used"] == 0
    assert prices(allowance_period="year").status_code == 200
    assert mine(h)["allowance"]["used"] == 1 and mine(h)["free_left"]["single"] == 0


@needs_fake
def test_free_account_buys_and_renews(admin_h, prices):  # noqa: F811
    assert prices({"free": {"regular_price": 12, "regular_renewal": 8}}).status_code == 200
    h, _ = member()
    r = post(h, extra_months=3).json()
    assert r["order"]["amount"] == 36
    # A price change doesn't touch the order already made
    assert prices({"free": {"regular_price": 99, "regular_renewal": 8}}).status_code == 200
    cid = r["listing"]["id"]
    assert pay(r["order"], h)["amount"] == 36
    approve(admin_h, cid)
    assert cid in public_ids()
    until = mine(h)["listings"][0]["paid_until"]
    x = requests.post(f"{API}/members/me/classifieds/{cid}/extras", headers=h, json={"months": 1}).json()
    assert x["order"]["amount"] == 8
    pay(x["order"], h)
    assert mine(h)["listings"][0]["paid_until"] > until
    assert post(h, title="Next", extra_months=1).json()["order"]["amount"] == 99  # later purchases use the new price


@needs_fake
def test_price_period(prices):
    assert prices({"free": {"regular_price": 30}}, period_months=3).status_code == 200
    h, _ = member()
    assert requests.get(f"{API}/classifieds/options").json()["months"] == [3, 6, 12]
    assert post(h, extra_months=1).status_code == 400
    assert post(h, extra_months=6).json()["order"]["amount"] == 60


@needs_fake
def test_lapsed_member_can_pay_to_bring_an_ad_back(admin_h):  # noqa: F811
    h, m = member("individual")
    cid = live(admin_h, h)
    shift("members", m["id"], **{"membership.end_date": {"days": -1}})
    assert cid not in public_ids()
    r = requests.put(f"{API}/members/me/classifieds/{cid}", headers=h, json={"title": "Dining table", "category": "for-sale", "location": "Dayton", "price": "$50",
                     "contact": "seller@example.com", "rules_ok": True, "action": "submit", "extra_months": 1})
    assert r.status_code == 200 and r.json()["order"]["amount"] == 10
