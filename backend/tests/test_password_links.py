"""Admin invitations and forgotten passwords. Needs a server whose mail service is the stand-in (see /_fake/mail)."""
import os
import re
import time
import uuid

import pytest
import requests

API = os.environ.get("REACT_APP_BACKEND_URL", "http://127.0.0.1:8003").rstrip("/") + "/api"
MAIL = os.environ.get("FAKE_MAIL", "http://127.0.0.1:8013")


def post(path, body=None, token=None):
    return requests.post(API + path, json=body or {}, headers={"Authorization": f"Bearer {token}"} if token else {}, timeout=20)


def mails(to, n=1):
    for _ in range(30):
        got = [m for m in requests.get(f"{MAIL}/_fake/mail", timeout=5).json() if m["to"][0]["email"] == to]
        if len(got) >= n:
            return got
        time.sleep(0.1)
    return got


def token_in(mail):
    return re.search(r"/set-password#([\w-]+)", mail["textContent"]).group(1)


@pytest.fixture(scope="module", autouse=True)
def fake_mail():
    try:
        requests.get(f"{MAIL}/_fake/mail", timeout=3).raise_for_status()
    except requests.RequestException:
        pytest.skip("no stand-in mail service")


@pytest.fixture(scope="module")
def boss():
    return post("/admin/login", {"username": "admin", "password": "admin123"}).json()["token"]


@pytest.fixture
def member():
    email = f"m{uuid.uuid4().hex[:8]}@example.com"
    r = post("/members/register", {"email": email, "password": "oldpass1", "first_name": "Asha", "last_name": "Rao", "phone": "9375550100"})
    return {"email": email, "token": r.json()["token"]}


def invite(boss, **extra):
    u = f"adm{uuid.uuid4().hex[:8]}"
    r = post("/admin/users", {"username": u, "name": "Ravi <b>K", "email": f"{u}@example.com", "role": "treasurer", **extra}, boss)
    assert r.status_code == 200, r.text
    return r.json()


def test_invited_admin_chooses_password_once(boss):
    u = invite(boss)
    assert u["invite"] == {"sent": True, "purpose": "invite", "error": None, "link": None} and u["invited"] and "password_hash" not in u
    mail = mails(u["email"])[0]
    assert "<b>K" not in mail["htmlContent"] and u["username"] in mail["textContent"] and "Treasurer" in mail["textContent"]
    assert post("/admin/login", {"username": u["username"], "password": ""}).status_code in (401, 422)
    t = token_in(mail)
    info = post("/auth/password-link", {"token": t}).json()
    assert (info["kind"], info["purpose"], info["account"]) == ("admin", "invite", u["username"])
    assert post("/auth/set-password", {"token": t, "password": "short"}).status_code == 422
    assert post("/auth/set-password", {"token": t, "password": "brandnew1"}).status_code == 200
    assert post("/auth/set-password", {"token": t, "password": "brandnew2"}).status_code == 400
    assert post("/admin/login", {"username": u["username"], "password": "brandnew1"}).json()["token"]


def test_member_reset_signs_out_old_sessions(member):
    me = lambda t: requests.get(f"{API}/members/me", headers={"Authorization": f"Bearer {t}"}, timeout=20)
    assert me(member["token"]).status_code == 200
    time.sleep(1.1)
    assert post("/auth/forgot-password", {"account": member["email"].upper()}).json() == {"ok": True}
    t = token_in(mails(member["email"])[0])
    assert post("/auth/set-password", {"token": t, "password": "brandnew1"}).status_code == 200
    assert me(member["token"]).status_code == 401
    assert post("/members/login", {"email": member["email"], "password": "oldpass1"}).status_code == 401
    new = post("/members/login", {"email": member["email"], "password": "brandnew1"}).json()
    assert me(new["token"]).status_code == 200 and "password_changed_at" not in new["member"]
    assert "changed" in mails(member["email"], 2)[1]["subject"]


def test_unknown_account_gets_the_same_answer():
    assert post("/auth/forgot-password", {"account": "nobody@example.com"}).json() == {"ok": True}
    assert post("/auth/forgot-password", {"kind": "admin", "account": "nobody"}).json() == {"ok": True}
    assert not [m for m in requests.get(f"{MAIL}/_fake/mail", timeout=5).json() if m["to"][0]["email"] == "nobody@example.com"]


def test_newer_link_cancels_older_and_requests_are_limited(member):
    for i in range(5):
        post("/auth/forgot-password", {"account": member["email"]})
        time.sleep(0.25)
    got = mails(member["email"], 3)
    assert len(got) == 3
    assert post("/auth/password-link", {"token": token_in(got[0])}).status_code == 400
    assert post("/auth/password-link", {"token": token_in(got[2])}).status_code == 200


def test_links_point_at_the_club_site_only(member):
    requests.post(API + "/auth/forgot-password", json={"account": member["email"]}, headers={"Origin": "https://india-club-self-evil.vercel.app"}, timeout=20)
    assert "evil" not in mails(member["email"])[0]["htmlContent"]


def test_disabling_or_changing_email_stops_the_link(boss):
    for change in ({"disabled": True}, {"email": "other" + uuid.uuid4().hex[:6] + "@example.com"}):
        u = invite(boss)
        t = token_in(mails(u["email"])[0])
        body = {"username": u["username"], "name": "x", "email": u["email"], "role": "treasurer", **change}
        assert requests.put(f"{API}/admin/users/{u['id']}", json=body, headers={"Authorization": f"Bearer {boss}"}, timeout=20).status_code == 200
        assert post("/auth/password-link", {"token": t}).status_code == 400


def test_webmaster_can_resend_and_share_by_hand(boss):
    u = invite(boss)
    r = post(f"/admin/users/{u['id']}/send-link", token=boss).json()
    assert r["sent"] and r["purpose"] == "invite" and len(mails(u["email"], 2)) == 2
    n = invite(boss, email=None)
    assert not n["invite"]["sent"] and "/set-password#" in n["invite"]["link"]
    dup = post("/admin/users", {"username": "dup" + uuid.uuid4().hex[:6], "email": u["email"], "role": "treasurer"}, boss)
    assert dup.status_code == 409


def test_webmaster_helps_a_member_sign_in(boss, member):
    me = requests.get(f"{API}/members/me", headers={"Authorization": f"Bearer {member['token']}"}, timeout=20).json()
    path = f"/admin/users/member-link/{me['id']}"
    r = post(path, token=boss).json()
    if r["sent"]:
        assert r["link"] is None
        t = token_in(mails(member["email"])[0])
    else:
        t = r["link"].split("#")[1]
    assert post("/auth/set-password", {"token": t, "password": "brandnew1"}).status_code == 200
    assert post("/members/login", {"email": member["email"], "password": "brandnew1"}).status_code == 200
    assert post(path).status_code in (401, 403) and post(path, token=member["token"]).status_code in (401, 403)
    assert post("/admin/users/member-link/nobody", token=boss).status_code == 404


def test_only_webmasters_send_links(boss):
    u = invite(boss)
    post("/auth/set-password", {"token": token_in(mails(u["email"])[0]), "password": "brandnew1"})
    t = post("/admin/login", {"username": u["username"], "password": "brandnew1"}).json()["token"]
    assert post(f"/admin/users/{u['id']}/send-link", token=t).status_code == 403
    assert post("/admin/users/member-link/anyone", token=t).status_code == 403
    assert post("/admin/users/email-test", {"to": "a@example.com"}, t).status_code == 403
    assert post("/admin/users/email-test", {"to": "boss@example.com"}, boss).json() == {"ok": True}


def test_two_step_still_applies_after_reset(boss):
    import pyotp
    u = invite(boss)
    post("/auth/set-password", {"token": token_in(mails(u["email"])[0]), "password": "brandnew1"})
    t = post("/admin/login", {"username": u["username"], "password": "brandnew1"}).json()["token"]
    secret = post("/admin/2fa/setup", token=t).json()["secret"]
    assert post("/admin/2fa/enable", {"code": pyotp.TOTP(secret).now()}, t).status_code == 200
    post("/auth/forgot-password", {"kind": "admin", "account": u["username"]})
    assert post("/auth/set-password", {"token": token_in(mails(u["email"], 2)[1]), "password": "brandnew2"}).status_code == 200
    r = post("/admin/login", {"username": u["username"], "password": "brandnew2"}).json()
    assert r.get("needs_2fa") and "token" not in r
