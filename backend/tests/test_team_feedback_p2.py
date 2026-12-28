"""Team feedback, December 2026, second round (ICGD-03, 04, 08, 14, 16, 17, 19, 20)."""
import datetime
import uuid

import pytest
import requests

from test_classifieds import API, FAKE, admin_h, needs_fake  # noqa: F401

PC = f"{API}/admin/page-content"
YEAR = datetime.date.today().year


def get(path, h=None, code=200):
    r = requests.get(f"{API}/{path}", headers=h)
    assert r.status_code == code, r.text
    return r.json()


def add(h, coll, **d):
    r = requests.post(f"{API}/admin/{coll}", headers=h, json=d)
    assert r.status_code == 200, r.text
    return r.json()


def put(h, path, d, code=200):
    r = requests.put(f"{API}/admin/{path}", headers=h, json=d)
    assert r.status_code == code, r.text
    return r.json()


# ---------------- ICGD-03, 04 ----------------
def test_highlights_and_years_of_service():
    stats = {s["label"]: s["value"] for s in get("site-stats")}
    assert stats["United Community"] == "One" and "Annual Events" not in stats
    assert stats["Founded"] == "1967" and stats["Member Families"] == "1000+"
    assert stats["Years of Service"] == str(YEAR - 1967)
    assert f"for {YEAR - 1967} years" in get("site-settings")["home_hero_subtitle"]


def test_serving_since(admin_h):  # noqa: F811
    m = add(admin_h, "exec-team", name="Test Person", role="Member", serving_since=2015)
    try:
        assert next(x for x in get("exec-team") if x["id"] == m["id"])["serving_since"] == 2015
        put(admin_h, f"exec-team/{m['id']}", {"serving_since": None})
        assert next(x for x in get("exec-team") if x["id"] == m["id"])["serving_since"] is None
        put(admin_h, f"exec-team/{m['id']}", {"serving_since": 1890}, 400)
    finally:
        requests.delete(f"{API}/admin/exec-team/{m['id']}", headers=admin_h)


# ---------------- ICGD-08 ----------------
def test_award_history_is_complete():
    rows = [a for a in get("awardees?type=community") if a["id"].startswith("honor-")]
    assert len(rows) == 157 and len({a["year"] for a in rows}) == 39
    assert [a["year"] for a in rows] == sorted((a["year"] for a in rows), reverse=True)
    assert {(a["year"], a["name"]) for a in rows if a["posthumous"]} == {(1998, "Sharda Chauhan"), (1998, "K. Nagaraja"), (1991, "Mohan Joshi")}
    # The same person in different years stays as separate recognitions
    assert [a["year"] for a in rows if a["name"] == "Kailash Mehta"] == [2007, 1990]
    assert not any("review_note" in a for a in rows)
    assert next(a for a in rows if a["name"] == "Ashesh Agarwal")["contribution"].endswith("President in 2017")
    assert "Suresh Gupta" not in str(rows)


def test_new_award_and_unpublish(admin_h):  # noqa: F811
    a = add(admin_h, "awardees", name="Quiet Helper", year=YEAR, type="community", posthumous=True, photo_url="https://example.com/a.jpg", published=False, review_note="check me")
    try:
        assert "Quiet Helper" not in str(get("awardees"))
        put(admin_h, f"awardees/{a['id']}", {"published": True})
        row = next(x for x in get("awardees?type=community") if x["id"] == a["id"])
        assert row["posthumous"] and row["photo_url"] and "review_note" not in row
    finally:
        requests.delete(f"{API}/admin/awardees/{a['id']}", headers=admin_h)


# ---------------- ICGD-14, 19 ----------------
@pytest.fixture
def page(admin_h):  # noqa: F811
    r = requests.post(f"{PC}/event", headers=admin_h, json={"name": f"Diwali {uuid.uuid4().hex[:6]}", "copy_from": "diwali"})
    assert r.status_code == 200, r.text
    d = r.json()
    yield d
    requests.delete(f"{API}/admin/event-categories/{d['id']}", headers=admin_h)


def save(h, d, code=200, **changes):
    r = requests.put(f"{PC}/{d['kind']}/{d['id']}", headers=h, json={"rev": d["rev"], "content": {**d["content"], **changes}})
    assert r.status_code == code, r.text
    return r.json()


def act(h, d, what, code=200, **body):
    r = requests.post(f"{PC}/{d['kind']}/{d['id']}/{what}", headers=h, json={"rev": d["rev"], **body})
    assert r.status_code == code, r.text
    return r.json()


def test_pages_look_the_same_before_editing():
    p = get("pages/event/diwali")
    assert p["title"] == "Diwali" and [s["type"] for s in p["sections"]] == ["text", "list", "details", "buttons", "buttons"]
    get("pages/event/upcoming", code=404)
    get("pages/event/nothing-here", code=404)


def test_draft_preview_publish_unpublish(admin_h, page):  # noqa: F811
    slug, path = page["slug"], f"/events/{page['slug']}"
    get(f"pages/event/{slug}", code=404)
    get(f"event-categories/{slug}", code=404)
    assert path in get("site-settings")["hidden_pages"]
    sections = [{"id": "a", "type": "text", "title": "Hello", "html": "<p onclick='x()'>Bring <b>diyas</b><script>steal()</script></p>"},
                {"id": "b", "type": "text", "title": "Secret plan", "html": "<p>not yet</p>", "hidden": True},
                {"id": "c", "type": "video", "url": "https://youtu.be/dQw4w9WgXcQ"},
                {"id": "d", "type": "buttons", "items": [{"label": "Tickets", "link": "/events/upcoming"}]}]
    d = save(admin_h, page, subtitle="First words", sections=sections)
    assert d["has_draft"] and "First words" not in str(get("event-categories"))
    get(f"pages/event/{slug}", code=404)
    seen = get(f"admin/page-content/event/{d['id']}/preview", admin_h)
    assert "Secret plan" not in str(seen) and seen["subtitle"] == "First words"
    assert requests.get(f"{PC}/event/{d['id']}/preview").status_code in (401, 403)

    d = act(admin_h, d, "publish", label="Diwali test")
    p = get(f"pages/event/{slug}")
    assert p["sections"][0]["html"] == "<p>Bring <strong>diyas</strong></p>" and "Secret" not in str(p)
    assert p["sections"][1]["embed"].endswith("/dQw4w9WgXcQ")
    assert path not in get("site-settings")["hidden_pages"] and slug in [e["slug"] for e in get("site-settings")["event_pages"]]
    assert next(c for c in get("event-categories") if c["slug"] == slug)["description"] == "First words"

    # A new draft doesn't change the public page; an old version can come back
    d = save(admin_h, d, subtitle="Second words")
    assert get(f"pages/event/{slug}")["subtitle"] == "First words"
    act(admin_h, {**d, "rev": 0}, "publish", 409)
    d = act(admin_h, d, "publish")
    first = next(v for v in d["versions"] if v["label"] == "Diwali test")
    d = act(admin_h, d, f"versions/{first['id']}/restore")
    assert d["content"]["subtitle"] == "First words" and get(f"pages/event/{slug}")["subtitle"] == "Second words"
    d = act(admin_h, d, "discard")
    assert d["content"]["subtitle"] == "Second words"
    act(admin_h, d, "unpublish")
    get(f"pages/event/{slug}", code=404)


def test_bad_content_is_refused(admin_h, page):  # noqa: F811
    for s in ({"type": "buttons", "items": [{"label": "Go", "link": "javascript:alert(1)"}]}, {"type": "buttons", "items": [{"label": "Go"}]},
              {"type": "video", "url": "https://example.com/v"}, {"type": "packages"}, {"type": "text", "image_url": "javascript:x"}):
        save(admin_h, page, 400, sections=[s])
    save(admin_h, page, 422, title="")
    x = save(admin_h, page, sections=[{"type": "text", "html": '<a href="java\tscript:x">a</a><img src=x onerror=y><a href="/contact">c</a><iframe src=x>z</iframe>'}])
    assert x["content"]["sections"][0]["html"] == 'a<a href="/contact">c</a>'


def test_event_albums(admin_h, page):  # noqa: F811
    tag = uuid.uuid4().hex[:6]
    names = [f"Diwali_{tag} 2023", f"Diwali {tag} 2024", f"Hidden {tag} 2022"]
    photos = [add(admin_h, "gallery", title="p", image_url=f"https://example.com/{i}.jpg", album=n) for i, n in enumerate(names)]
    before = len(get("gallery"))
    try:
        put(admin_h, "gallery-albums", {"name": names[2], "title": "Hidden", "year": 2022, "published": False})
        put(admin_h, "gallery-albums", {"name": names[1], "title": "Diwali Night", "year": 2024, "cover_url": "https://example.com/c.jpg"})
        d = act(admin_h, save(admin_h, page, albums=[names[1], names[2], names[0]]), "publish")
        got = get(f"pages/event/{d['slug']}")["albums"]
        assert [(a["title"], a["year"], a["cover_url"]) for a in got] == [("Diwali Night", 2024, "https://example.com/c.jpg"), (f"Diwali {tag}", 2023, "https://example.com/0.jpg")]
        assert names[2] not in str(get("gallery")) and names[2] not in str(get("gallery/albums"))
        d = act(admin_h, save(admin_h, d, albums=[]), "publish")
        assert get(f"pages/event/{d['slug']}")["albums"] == []
        assert len(get("gallery")) == before - 1
    finally:
        put(admin_h, "gallery-albums", {"name": names[2], "title": "Hidden", "year": 2022, "published": True})
        for p in photos:
            requests.delete(f"{API}/admin/gallery/{p['id']}", headers=admin_h)


# ---------------- ICGD-16 ----------------
def test_sponsor_page_and_packages(admin_h):  # noqa: F811
    first = get("admin/page-content/become-sponsor/become-sponsor", admin_h)
    plans = get("sponsorship-plans")
    try:
        assert [p["slug"] for p in first["content"]["packages"] if p["active"]] == [p["slug"] for p in plans]
        packages = [dict(p) for p in first["content"]["packages"]]
        gold = next(p for p in packages if p["slug"] == "gold")
        gold.update(price=1234, benefits=["New for next year"])
        packages.append({"name": "Community Friend", "price": 99, "benefits": ["Thanks"], "active": True})
        d = save(admin_h, first, title="Partner with us", packages=packages)
        assert get("sponsorship-plans") == plans and get("pages/become-sponsor")["title"] == first["content"]["title"]
        assert next(p for p in get("admin/page-content/become-sponsor/become-sponsor/preview", admin_h)["packages"] if p["slug"] == "gold")["price"] == 1234
        d = act(admin_h, d, "publish", label="Next year")
        now = {p["slug"]: p for p in get("sponsorship-plans")}
        assert now["gold"]["price"] == 1234 and now["community-friend"]["price"] == 99
        assert now["gold"].get("perk_kind") == next(p for p in plans if p["slug"] == "gold").get("perk_kind")
        assert get("pages/become-sponsor")["title"] == "Partner with us"
        act(admin_h, d, "unpublish")
        get("pages/become-sponsor", code=404)
        assert "/sponsorship/become-sponsor" in get("site-settings")["hidden_pages"]
    finally:
        d = get("admin/page-content/become-sponsor/become-sponsor", admin_h)
        act(admin_h, save(admin_h, d, **first["content"]), "publish")
    back = {p["slug"]: p["price"] for p in get("sponsorship-plans")}
    assert back == {p["slug"]: p["price"] for p in plans}


# ---------------- ICGD-17 ----------------
def test_sponsor_dates_and_order(admin_h):  # noqa: F811
    day = lambda n: (datetime.date.today() + datetime.timedelta(days=n)).isoformat()  # noqa: E731
    tag = uuid.uuid4().hex[:6]
    made = {k: add(admin_h, "sponsors", name=f"{k} {tag}", tier="Gold", **d) for k, d in {
        "today": {"expires_at": day(0), "website": "example.com", "category": "Food", "description": "Hi", "email": "a@example.com", "phone": "1", "order": 7001},
        "past": {"expires_at": day(-3)}, "kept": {"expires_at": day(-3), "auto_hide": False, "order": 7002}, "later": {"start_date": day(4)}, "off": {"active": False}}.items()}
    try:
        got = [s for s in get("sponsors") if tag in s["name"]]
        assert [s["name"].split()[0] for s in got] == ["today", "kept"]
        assert got[0]["website"] == "https://example.com" and got[0]["category"] == "Food" and "sponsorship_id" not in got[0]
        states = {s["name"].split()[0]: s["_state"] for s in get("admin/sponsors", admin_h) if tag in s["name"]}
        assert states == {"today": "live", "past": "expired", "kept": "live", "later": "scheduled", "off": "hidden"}
        put(admin_h, f"sponsors/{made['past']['id']}", {"expires_at": day(30)})
        put(admin_h, f"sponsors/{made['today']['id']}", {"active": False})
        assert {s["name"].split()[0] for s in get("sponsors") if tag in s["name"]} == {"past", "kept"}
        put(admin_h, f"sponsors/{made['past']['id']}", {"start_date": day(40)}, 400)
        put(admin_h, f"sponsors/{made['past']['id']}", {"website": "javascript:alert(1)"}, 400)
    finally:
        for s in made.values():
            requests.delete(f"{API}/admin/sponsors/{s['id']}", headers=admin_h)


# ---------------- ICGD-20 ----------------
FORMS = {"advertise": {"business": "Spice Shop", "details": "Half page"},
         "youth": {"nominee": "Asha", "achievement": "Won the science fair", "parent_aware": "Yes"},
         "volunteer": {"nominee": "Ravi", "service": "Runs the food drive"}}


@pytest.mark.parametrize("kind", FORMS)
def test_magazine_forms(admin_h, kind):  # noqa: F811
    assert [a["label"] for a in get("magazine/actions")] == ["Advertise", "Nominate a Youth for Achievement", "Nominate a Volunteer"]
    body = {"kind": kind, "name": f"Sender {uuid.uuid4().hex[:6]}", "email": "sender@example.com", "answers": FORMS[kind]}
    r = requests.post(f"{API}/magazine/submissions", json=body)
    assert r.status_code == 200, r.text
    row = next(x for x in get("admin/magazine-submissions", admin_h) if x["id"] == r.json()["id"])
    assert row["name"] == body["name"] and row["about"] in FORMS[kind].values()
    for k in FORMS[kind]:
        assert requests.post(f"{API}/magazine/submissions", json={**body, "answers": {**FORMS[kind], k: " "}}).status_code == 400
    assert requests.post(f"{API}/magazine/submissions", json={**body, "website_hp": "bot"}).status_code == 400


@needs_fake
def test_magazine_mail_goes_to_the_editors(admin_h):  # noqa: F811
    old = get("admin/magazine-actions", admin_h)
    try:
        acts = [{**a, "label": "Advertise with us", "text": "New"} if a["key"] == "advertise" else {**a, "visible": a["key"] != "youth"} for a in old["actions"]]
        put(admin_h, "magazine-actions", {"editorial_email": "editors@example.com", "actions": acts})
        shown = get("magazine/actions")
        assert [a["label"] for a in shown] == ["Advertise with us", "Nominate a Volunteer"] and "editors@" not in str(shown)
        name = f"Sender {uuid.uuid4().hex[:6]}"
        send = lambda kind: requests.post(f"{API}/magazine/submissions", json={"kind": kind, "name": name, "email": "s@example.com", "answers": FORMS[kind]})  # noqa: E731
        assert send("youth").status_code == 404
        assert send("volunteer").status_code == 200
        mail = next(m for m in reversed(requests.get(f"{FAKE}/_fake/mail").json()) if name in str(m))
        assert "editors@example.com" in str(mail) and "s@example.com" in str(mail) and "food drive" in str(mail)
        assert next(x for x in get("admin/magazine-submissions", admin_h) if x["name"] == name)["emailed"]
        put(admin_h, "magazine-actions", {"actions": [{**acts[0], "link": "javascript:x"}]}, 400)
    finally:
        put(admin_h, "magazine-actions", {"editorial_email": old["editorial_email"] or None, "actions": old["actions"]})


def test_sponsor_order_within_tier(admin_h):  # noqa: F811
    """Moving a sponsor in its tier shows the same way in the admin list and on the public site."""
    made = [add(admin_h, "sponsors", name=f"Order {n}", tier="Gold", active=True) for n in "AB"]
    ids = [m["id"] for m in made]
    try:
        r = requests.post(f"{API}/admin/sponsors/order", json={"ids": ids[::-1]}, headers=admin_h, timeout=20)
        assert r.status_code == 200
        for path, h in (("sponsors", None), ("admin/sponsors", admin_h)):
            rows = get(path, h)
            assert [s["id"] for s in rows if s["id"] in ids] == ids[::-1]
            known = ["Platinum", "Gold", "Silver", "Bronze"]
            ranks = [known.index(s["tier"]) if s["tier"] in known else 9 for s in rows]
            assert ranks == sorted(ranks)
        assert requests.post(f"{API}/admin/sponsors/order", json={"ids": ids}, timeout=20).status_code in (401, 403)
    finally:
        for i in ids:
            requests.delete(f"{API}/admin/sponsors/{i}", headers=admin_h, timeout=20)


def test_dashboard_counts_ticket_orders(admin_h):  # noqa: F811
    s, orders = get("admin/stats", admin_h), get("admin/ticket-orders", admin_h)
    assert s["tickets_sold"] == sum(len(o["tickets"]) for o in orders if o["payment_status"] == "paid")
    assert s["ticket_orders"] >= len(orders)


def test_old_site_records_are_for_webmasters(admin_h):  # noqa: F811
    d = get("admin/old-site", admin_h)
    assert all(k["kept"] == k["current"] == sum(o["count"] for o in k["outcomes"]) for k in d["kinds"])
    assert all(k["now"] == k["kept"] - k["not_counted"] + k["added"] for k in d["kinds"] if k["now"] is not None and k["kind"] != "tickets")
    get("admin/old-site/tickets", admin_h)
    get("admin/old-site/passwords", admin_h, 404)
    for path in ("admin/old-site", "admin/old-site/users"):
        get(path, None, 401)
