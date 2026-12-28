"""Emailed links for choosing a password: admin invitations and "forgot password" for members and admins.

A link holds a random secret; only its hash is stored. It works once, a newer link cancels older ones, and
it expires (1 hour for a reset, 7 days for an invitation). Using a reset link signs out existing sessions.
Two-step sign-in still applies to admins afterwards.
"""
import hashlib
import os
import secrets
from datetime import datetime, timedelta
from typing import Literal, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field

from admin_access import router as admin_router, role_label
from audit import audit
from auth import hash_password
from database import db
from emailer import email_ready, email_status, message, send_email
from models import gen_id
from spam import clear_login_failures, spam_guard

RESET_HOURS, INVITE_DAYS = 1, 7
SHARED_HOURS = 24  # a member link the Webmaster passes on by hand
MAX_LINKS_PER_HOUR = 3  # per account, for requests from the public form
MIN_PASSWORD = 8

router = APIRouter(prefix="/api/auth")


def _site() -> str:
    # Never the request's Origin header: whoever asks for a reset must not choose where its link points
    return (os.environ.get("SITE_URL") or "https://india-club-self.vercel.app").rstrip("/")


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _users(kind: str):
    return db.admin_users if kind == "admin" else db.members


async def cancel_links(kind: str, user_id: str):
    await db.password_links.update_many({"kind": kind, "user_id": user_id, "used_at": None}, {"$set": {"used_at": datetime.utcnow()}})


async def make_link(kind: str, user: dict, purpose: str, hours: int = RESET_HOURS) -> str:
    await cancel_links(kind, user["id"])
    token, now = secrets.token_urlsafe(32), datetime.utcnow()
    await db.password_links.delete_many({"expires_at": {"$lt": now - timedelta(days=1)}})
    await db.password_links.insert_one({
        "id": gen_id(), "token_hash": _hash(token), "kind": kind, "user_id": user["id"], "purpose": purpose,
        "created_at": now, "used_at": None,
        "expires_at": now + (timedelta(days=INVITE_DAYS) if purpose == "invite" else timedelta(hours=hours)),
    })
    # After the # so the secret never reaches server logs or analytics
    return f"{_site()}/set-password#{token}"


async def _send_link(kind: str, user: dict, purpose: str, link: str) -> Optional[str]:
    name = (user.get("name") if kind == "admin" else user.get("first_name")) or ""
    hello = f"Hello {name}," if name else "Hello,"
    if purpose == "invite":
        subject = "Your India Club admin account"
        html, text = message("You've been added as an admin", [
            hello, f"You now have an admin account on the India Club website. Your role is {role_label(user.get('role'))}.",
            f"Your username is {user['username']}. Choose a password to get started."],
            ("Choose my password", link), f"This link works once and expires in {INVITE_DAYS} days. If you weren't expecting it, ignore this email.")
    else:
        subject = "Reset your India Club password"
        lines = [hello, f"We got a request to reset the password for your India Club {'admin' if kind == 'admin' else 'member'} account."]
        if kind == "admin":
            lines.append(f"Your username is {user['username']}.")
        html, text = message("Reset your password", lines, ("Choose a new password", link),
                             "This link works once and expires in 1 hour. If you didn't ask for it, ignore this email and your password stays the same.")
    return await send_email(user["email"], name, subject, html, text)


# ===================== Public =====================
class ForgotIn(BaseModel):
    kind: Literal["member", "admin"] = "member"
    account: str = Field(min_length=3, max_length=200)  # email, or an admin's username


async def _forgot(kind: str, account: str):
    a = account.strip().lower()
    user = await _users(kind).find_one({"$or": [{"email": a}, {"username": a}]} if kind == "admin" else {"email": a})
    if not user or not user.get("email") or user.get("disabled"):
        return
    recent = await db.password_links.count_documents({"kind": kind, "user_id": user["id"], "purpose": "reset",
                                                      "created_at": {"$gt": datetime.utcnow() - timedelta(hours=1)}})
    if recent < MAX_LINKS_PER_HOUR:
        await _send_link(kind, user, "reset", await make_link(kind, user, "reset"))


@router.post("/forgot-password", dependencies=[Depends(spam_guard)])
async def forgot_password(body: ForgotIn, tasks: BackgroundTasks):
    """Same answer, at the same speed, whether or not the account exists."""
    if not email_ready():
        raise HTTPException(503, "Password emails aren't switched on yet. " + (
            "Ask another Webmaster to send you a new password link." if body.kind == "admin"
            else "Please write to contact@indiaclubdayton.org and we'll help you sign in."))
    tasks.add_task(_forgot, body.kind, body.account)
    return {"ok": True}


async def _open_link(token: str) -> tuple:
    row = await db.password_links.find_one({"token_hash": _hash(token.strip()), "used_at": None, "expires_at": {"$gt": datetime.utcnow()}})
    user = await _users(row["kind"]).find_one({"id": row["user_id"]}) if row else None
    if not user or user.get("disabled"):
        raise HTTPException(400, "This link has expired or was already used. Please ask for a new one.")
    return row, user


class LinkIn(BaseModel):
    token: str = Field(min_length=20, max_length=200)


@router.post("/password-link", dependencies=[Depends(spam_guard)])
async def check_link(body: LinkIn):
    row, user = await _open_link(body.token)
    return {"kind": row["kind"], "purpose": row["purpose"], "account": user["username"] if row["kind"] == "admin" else user["email"],
            "min_length": MIN_PASSWORD}


class SetPasswordIn(LinkIn):
    password: str = Field(min_length=MIN_PASSWORD, max_length=200)


@router.post("/set-password", dependencies=[Depends(spam_guard)])
async def set_password(body: SetPasswordIn, request: Request, tasks: BackgroundTasks):
    row, user = await _open_link(body.token)
    now = datetime.utcnow().replace(microsecond=0)
    # Claim the link first, so two quick submits can't both use it
    claimed = await db.password_links.update_one({"id": row["id"], "used_at": None}, {"$set": {"used_at": now}})
    if not claimed.modified_count:
        raise HTTPException(400, "This link has expired or was already used. Please ask for a new one.")
    await _users(row["kind"]).update_one({"id": user["id"]}, {"$set": {"password_hash": hash_password(body.password), "password_changed_at": now}})
    account = user["username"] if row["kind"] == "admin" else user["email"]
    clear_login_failures(request, account)
    if row["kind"] == "admin":
        await audit(account, "admin_user", user["id"], "update", note="Chose a password from an emailed link")
    if row["purpose"] == "reset" and user.get("email"):
        html, text = message("Your password was changed", ["The password for your India Club account was just changed.",
                             "If this wasn't you, write to contact@indiaclubdayton.org right away."])
        tasks.add_task(send_email, user["email"], "", "Your India Club password was changed", html, text)
    return {"ok": True, "kind": row["kind"], "account": account}


# ===================== Webmaster (Admin Users) =====================
async def send_admin_link(user: dict, actor: str) -> dict:
    """Emails an invitation (or a reset, once they have a password). If it can't be sent, the link comes back to share by hand."""
    purpose = "reset" if user.get("password_hash") else "invite"
    link = await make_link("admin", user, purpose)
    error = await _send_link("admin", user, purpose, link) if user.get("email") else "No email address for this admin"
    await audit(actor, "admin_user", user["id"], "update",
                note=("Invited " if purpose == "invite" else "Sent a password link to ") + user["username"] + (" (link shared by hand)" if error else ""))
    return {"sent": not error, "purpose": purpose, "error": error, "link": link if error else None}


@admin_router.post("/users/{uid}/send-link")
async def send_user_link(uid: str, request: Request):
    u = await db.admin_users.find_one({"id": uid})
    if not u:
        raise HTTPException(404, "Not found")
    if u.get("disabled"):
        raise HTTPException(400, "This login is disabled. Turn it on first.")
    return await send_admin_link(u, request.state.admin_user["username"])


@admin_router.post("/users/member-link/{mid}")
async def send_member_link(mid: str, request: Request):
    """Helps a member who can't sign in. Emails the link, or gives it to the Webmaster to pass on."""
    m = await db.members.find_one({"id": mid})
    if not m:
        raise HTTPException(404, "Not found")
    by_hand = not email_ready() or not m.get("email")
    link = await make_link("member", m, "reset", SHARED_HOURS if by_hand else RESET_HOURS)
    error = "email isn't set up yet" if by_hand else await _send_link("member", m, "reset", link)
    await audit(request.state.admin_user["username"], "member", mid, "update",
                note="Sent the member a password link" + (" (link shared by hand)" if error else ""))
    return {"sent": not error, "purpose": "reset", "error": error, "link": link if error else None,
            "expires": f"{SHARED_HOURS} hours" if by_hand else "1 hour"}


@admin_router.get("/users/email-status")
async def get_email_status():
    return email_status()


class TestIn(BaseModel):
    to: EmailStr


@admin_router.post("/users/email-test")
async def send_test(body: TestIn):
    html, text = message("Email is working", ["This is a test from the India Club website. Password links and admin invitations will arrive like this one."])
    error = await send_email(str(body.to), "", "India Club test email", html, text)
    if error:
        raise HTTPException(400, f"Not sent: {error}")
    return {"ok": True}
