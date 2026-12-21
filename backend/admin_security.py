"""Admin two-step sign-in (authenticator app codes + backup codes) and the club-wide security settings.

Sign-in with two-step turned on:
  POST /api/admin/login            -> {"needs_2fa": true, "challenge": <5-minute ticket>}
  POST /api/admin/login/2fa        -> {"token": ...} after a 6-digit code (or a backup code)

Two-step is optional per admin. A Webmaster can require it for everyone (Admin Users > Security);
admins without it can then only reach the setup screens until they turn it on.
WhatsApp codes can be added later as a second way to receive the code.
"""
import base64
import io
import secrets
from datetime import datetime, timedelta
from typing import Optional

import jwt
import pyotp
import qrcode
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from admin_access import current_admin, router as users_router
from audit import audit
from auth import _secret, create_token, hash_password, verify_password
from database import db
from spam import check_login_allowed, clear_login_failures, record_login_failure

ISSUER = "India Club Admin"
CHALLENGE_MINUTES = 5
BACKUP_CODES = 10

router = APIRouter(prefix="/api/admin")


# ---------- settings ----------
async def two_factor_required() -> bool:
    s = await db.admin_security.find_one({"id": "main"}) or {}
    return bool(s.get("require_2fa"))


# ---------- helpers ----------
def _challenge(username: str) -> str:
    now = datetime.utcnow()
    return jwt.encode({"sub": username, "typ": "admin_2fa", "iat": now, "exp": now + timedelta(minutes=CHALLENGE_MINUTES)},
                      _secret(), algorithm="HS256")


def _challenge_user(token: str) -> Optional[str]:
    try:
        p = jwt.decode(token, _secret(), algorithms=["HS256"])
    except Exception:
        return None
    return p.get("sub") if p.get("typ") == "admin_2fa" else None


def _new_backup_codes() -> list:
    # 10 codes like "k7qd-2mfx": easy to read out, used once each
    alphabet = "abcdefghjkmnpqrstuvwxyz23456789"
    return ["".join(secrets.choice(alphabet) for _ in range(4)) + "-" + "".join(secrets.choice(alphabet) for _ in range(4))
            for _ in range(BACKUP_CODES)]


def _clean_code(code: str) -> str:
    return "".join((code or "").split()).lower()


def _totp_ok(secret: Optional[str], code: str) -> bool:
    code = _clean_code(code)
    return bool(secret and code.isdigit() and len(code) == 6 and pyotp.TOTP(secret).verify(code, valid_window=1))


async def _use_code(user: dict, code: str) -> Optional[str]:
    """Checks an app code or an unused backup code. Returns how it was accepted, or None."""
    if _totp_ok(user.get("totp_secret"), code):
        return "app"
    c = _clean_code(code)
    if "-" not in c and len(c) == 8:
        c = c[:4] + "-" + c[4:]
    hashes = user.get("backup_codes") or []
    for i, h in enumerate(hashes):
        if verify_password(c, h):
            await db.admin_users.update_one({"id": user["id"]}, {"$set": {"backup_codes": hashes[:i] + hashes[i + 1:]}})
            return "backup"
    return None


def _qr_data_uri(text: str) -> str:
    img = qrcode.make(text, box_size=6, border=2)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def status_for(user: dict, required: bool) -> dict:
    return {"enabled": bool(user.get("totp_enabled")), "required": required,
            "backup_codes_left": len(user.get("backup_codes") or []),
            "must_set_up": required and not user.get("totp_enabled")}


# ---------- sign-in, step two ----------
class SecondStep(BaseModel):
    challenge: str
    code: str = Field(min_length=6, max_length=20)


@router.post("/login/2fa")
async def login_second_step(body: SecondStep, request: Request):
    username = _challenge_user(body.challenge)
    if not username:
        raise HTTPException(401, "That sign-in took too long. Please start again.")
    check_login_allowed(request, username)
    user = await db.admin_users.find_one({"username": username})
    if not user or user.get("disabled") or not user.get("totp_enabled"):
        raise HTTPException(401, "Please start again.")
    how = await _use_code(user, body.code)
    if not how:
        record_login_failure(request, username)
        raise HTTPException(401, "That code didn't work. Check the 6-digit code in your authenticator app.")
    clear_login_failures(request, username)
    if how == "backup":
        await audit(username, "admin_user", user["id"], "update", note="Signed in with a backup code")
    return {"token": create_token(username), "username": username, "used_backup_code": how == "backup"}


# ---------- an admin's own two-step settings ----------
@router.get("/2fa/status")
async def my_status(user: dict = Depends(current_admin)):
    return status_for(user, await two_factor_required())


@router.post("/2fa/setup")
async def start_setup(user: dict = Depends(current_admin)):
    """New secret, shown once as a QR code. Nothing changes until it's confirmed with a code."""
    if user.get("totp_enabled"):
        raise HTTPException(400, "Two-step sign-in is already on. Turn it off first to set up a new phone.")
    secret = pyotp.random_base32()
    await db.admin_users.update_one({"id": user["id"]}, {"$set": {"totp_pending": secret}})
    uri = pyotp.TOTP(secret).provisioning_uri(name=user["username"], issuer_name=ISSUER)
    return {"secret": secret, "qr": _qr_data_uri(uri), "uri": uri}


class CodeIn(BaseModel):
    code: str = Field(min_length=6, max_length=20)


@router.post("/2fa/enable")
async def finish_setup(body: CodeIn, user: dict = Depends(current_admin)):
    pending = user.get("totp_pending")
    if not pending:
        raise HTTPException(400, "Start the setup again.")
    if not _totp_ok(pending, body.code):
        raise HTTPException(400, "That code didn't match. Make sure your phone's time is set automatically, then try the newest code.")
    codes = _new_backup_codes()
    await db.admin_users.update_one({"id": user["id"]}, {
        "$set": {"totp_secret": pending, "totp_enabled": True, "totp_enabled_at": datetime.utcnow(),
                 "backup_codes": [hash_password(c) for c in codes]},
        "$unset": {"totp_pending": ""}})
    await audit(user["username"], "admin_user", user["id"], "update", note="Turned on two-step sign-in")
    return {"enabled": True, "backup_codes": codes}


@router.post("/2fa/backup-codes")
async def new_backup_codes(body: CodeIn, user: dict = Depends(current_admin)):
    if not user.get("totp_enabled"):
        raise HTTPException(400, "Turn on two-step sign-in first.")
    if not _totp_ok(user.get("totp_secret"), body.code):
        raise HTTPException(400, "Enter the current 6-digit code from your app.")
    codes = _new_backup_codes()
    await db.admin_users.update_one({"id": user["id"]}, {"$set": {"backup_codes": [hash_password(c) for c in codes]}})
    await audit(user["username"], "admin_user", user["id"], "update", note="Made new backup codes")
    return {"backup_codes": codes}


class DisableIn(BaseModel):
    password: str
    code: str = Field(min_length=6, max_length=20)


@router.post("/2fa/disable")
async def turn_off(body: DisableIn, user: dict = Depends(current_admin)):
    if await two_factor_required():
        raise HTTPException(400, "Two-step sign-in is required for all admins, so it can't be turned off.")
    if not user.get("totp_enabled"):
        return {"enabled": False}
    if not verify_password(body.password, user["password_hash"]) or not await _use_code(user, body.code):
        raise HTTPException(400, "Your password or code is wrong.")
    await db.admin_users.update_one({"id": user["id"]}, {"$set": {"totp_enabled": False},
                                                          "$unset": {"totp_secret": "", "backup_codes": "", "totp_pending": ""}})
    await audit(user["username"], "admin_user", user["id"], "update", note="Turned off two-step sign-in")
    return {"enabled": False}


# ---------- Webmaster: club-wide setting and resets (Admin Users area) ----------
class SecurityIn(BaseModel):
    require_2fa: bool


@users_router.get("/security")
async def get_security():
    return {"require_2fa": await two_factor_required()}


@users_router.put("/security")
async def set_security(body: SecurityIn, request: Request):
    actor = request.state.admin_user
    if body.require_2fa and not actor.get("totp_enabled"):
        raise HTTPException(400, "Turn on two-step sign-in for your own account first (Settings), so you aren't locked out.")
    await db.admin_security.update_one({"id": "main"}, {"$set": {"id": "main", "require_2fa": body.require_2fa,
                                                                  "updated_at": datetime.utcnow(), "updated_by": actor["username"]}},
                                       upsert=True)
    await audit(actor["username"], "admin_security", "main", "update",
                note=("Required" if body.require_2fa else "Stopped requiring") + " two-step sign-in for all admins")
    return {"require_2fa": body.require_2fa}


@users_router.post("/users/{uid}/reset-2fa")
async def reset_two_factor(uid: str, request: Request):
    """For an admin who lost their phone and their backup codes. They set it up again at next sign-in."""
    u = await db.admin_users.find_one({"id": uid})
    if not u:
        raise HTTPException(404, "Not found")
    await db.admin_users.update_one({"id": uid}, {"$set": {"totp_enabled": False},
                                                  "$unset": {"totp_secret": "", "backup_codes": "", "totp_pending": ""}})
    await audit(request.state.admin_user["username"], "admin_user", uid, "update", note=f"Reset two-step sign-in for {u['username']}")
    return {"ok": True}
