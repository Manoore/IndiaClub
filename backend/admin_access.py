"""Role-based admin access: roles, path → area mapping, and admin user management."""
import re
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field

from auth import decode_token, hash_password, signed_out
from database import db
from models import gen_id

# Built-in roles as shipped. A Webmaster can rename, change or hide any of them except Webmaster
# (Admin Users > Roles); those changes live in db.role_overrides and are merged into ROLES.
BUILTIN_DEFAULTS = {
    "webmaster": {"label": "Webmaster", "areas": ["*"]},
    "treasurer": {"label": "Treasurer", "areas": ["dashboard", "members", "tickets", "sponsors", "finance", "reports"]},
    "membership_chair": {"label": "Membership Chair", "areas": ["dashboard", "members", "reports"]},
    "event_coordinator": {"label": "Event Coordinator", "areas": ["dashboard", "events", "tickets", "checkin", "reports"]},
    "sponsorship_coordinator": {"label": "Sponsorship Coordinator", "areas": ["dashboard", "sponsors", "reports"]},
    "communications_lead": {"label": "Communications Lead", "areas": ["dashboard", "content"]},
    "classifieds_reviewer": {"label": "Classifieds Reviewer", "areas": ["classifieds"]},
    "volunteer": {"label": "Volunteer (check-in only)", "areas": ["checkin"]},
}
ROLES = {k: {**v, "event_categories": [], "hidden": False, "edited": False} for k, v in BUILTIN_DEFAULTS.items()}

# First matching prefix wins (paths are relative to /api/admin)
AREA_PREFIXES = [
    ("/users", ["users"]),
    ("/old-site", ["users"]),
    ("/members", ["members"]),
    ("/family-members", ["members"]),
    ("/perks", ["members"]),
    ("/membership-plans", ["members"]),
    ("/membership-promotions", ["members"]),
    ("/membership-applications", ["members"]),
    ("/check-in", ["checkin"]),
    ("/ticket-orders", ["tickets"]),
    ("/event-registrations", ["events", "tickets"]),
    ("/event-categories", ["events"]),
    ("/page-content/become-sponsor", ["sponsors"]),
    ("/page-content", ["events"]),
    ("/events", ["events"]),
    ("/sponsorships", ["sponsors"]),
    ("/sponsorship-plans", ["sponsors"]),
    ("/sponsorship-inquiries", ["sponsors"]),
    ("/sponsors", ["sponsors"]),
    ("/donors", ["sponsors", "finance"]),
    ("/donations", ["finance"]),
    ("/exports", ["reports"]),
    ("/reports", ["reports"]),
    ("/audit-log", ["reports"]),
    ("/payments", ["finance", "tickets", "members", "sponsors"]),
    ("/stats", ["dashboard"]),
    ("/reminders", ["dashboard"]),
    ("/site-settings", ["content"]),
    ("/hero-slides", ["content"]),
    ("/feature-highlights", ["content"]),
    ("/testimonials", ["content"]),
    ("/site-stats", ["content"]),
    ("/difi-awards", ["content"]),
    ("/constitution", ["content"]),
    ("/news", ["content"]),
    ("/exec-team", ["content"]),
    ("/gallery", ["content"]),
    ("/gallery-albums", ["content"]),
    ("/programs", ["content"]),
    ("/past-presidents", ["content"]),
    ("/awardees", ["content"]),
    ("/tax-returns", ["content"]),
    ("/classifieds/categories", ["content"]),
    ("/classifieds/allowances", ["content"]),
    ("/classifieds/pricing", ["content"]),
    ("/classifieds", ["classifieds", "content"]),
    ("/businesses", ["content"]),
    ("/magazine-issues", ["content"]),
    ("/magazine-articles", ["content"]),
    ("/magazine-actions", ["content"]),
    ("/magazine-submissions", ["content"]),
    ("/contact-messages", ["content"]),
    # Images and PDFs for any screen an editor can manage
    ("/files", ["content", "events", "sponsors", "members"]),
    ("/subscribers", ["content"]),
]


def areas_for_path(path: str, method: str) -> list:
    rel = path.split("/api/admin", 1)[-1] or "/"
    # Check-in volunteers need the event picker and live attendance counter
    if method == "GET" and (rel == "/events" or (rel.startswith("/events/") and rel.endswith(("/attendance", "/attendees")))):
        return ["events", "checkin"]
    # Reviewers approve, reject, edit, feature and take down listings; posting for the club and deleting stay with editors
    if (method == "DELETE" and rel.startswith("/classifieds/")) or (method == "POST" and rel == "/classifieds"):
        return ["content"]
    for prefix, areas in AREA_PREFIXES:
        if rel == prefix or rel.startswith(prefix + "/"):
            return areas
    return ["webmaster-only"]


# Roles a Webmaster creates (Admin Users > Roles), e.g. "Golden Jewels Lead": chosen sections, and
# optionally only events in chosen categories. Kept in memory; reloaded at startup and after every change.
CUSTOM_ROLES: dict = {}
ASSIGNABLE_AREAS = ["dashboard", "members", "events", "tickets", "checkin", "sponsors", "finance", "reports", "content", "classifieds"]


async def load_custom_roles():
    overrides = {o["key"]: o async for o in db.role_overrides.find({})}
    for k, d in BUILTIN_DEFAULTS.items():
        o = overrides.get(k) if k != "webmaster" else None
        ROLES[k] = {"label": (o or {}).get("label") or d["label"],
                    "areas": (o or {}).get("areas") or d["areas"],
                    "event_categories": (o or {}).get("event_categories") or [],
                    "hidden": bool((o or {}).get("hidden")), "edited": bool(o)}
    CUSTOM_ROLES.clear()
    async for r in db.admin_roles.find({}):
        CUSTOM_ROLES[r["key"]] = {"label": r["label"], "areas": r.get("areas") or [],
                                  "event_categories": r.get("event_categories") or [], "id": r["id"]}


def _role(role: Optional[str]) -> dict:
    if not role:
        return ROLES["webmaster"]  # accounts created before roles existed
    return ROLES.get(role) or CUSTOM_ROLES.get(role) or {"label": role, "areas": []}


def role_exists(role: Optional[str]) -> bool:
    return bool(role) and (role in ROLES or role in CUSTOM_ROLES)


def role_label(role: Optional[str]) -> str:
    return _role(role)["label"]


def role_areas(role: Optional[str]) -> list:
    return _role(role)["areas"]


def role_categories(role: Optional[str]) -> Optional[list]:
    """Event categories this role is limited to, or None for all events."""
    cats = _role(role).get("event_categories") or []
    return cats or None


def category_allowed(category: Optional[str], cats: Optional[list]) -> bool:
    return cats is None or (category or "").strip().lower() in {c.strip().lower() for c in cats}


async def allowed_event_ids(user: dict) -> Optional[set]:
    """Ids of the events this admin may see, or None when the role isn't limited to categories."""
    cats = role_categories(user.get("role"))
    if cats is None:
        return None
    return {e["id"] async for e in db.events.find({}, {"id": 1, "category": 1}) if category_allowed(e.get("category"), cats)}


async def _check_event_scope(rel: str, cats: list, method: str = "GET"):
    if rel.startswith(("/event-categories", "/page-content/event")) and method != "GET":
        raise HTTPException(403, "Your role can't change the club's event pages")
    m = re.match(r"^/events/([^/]+)", rel)
    if m and m.group(1) not in ("pricing-preview",):
        e = await db.events.find_one({"id": m.group(1)}, {"category": 1})
        if e and not category_allowed(e.get("category"), cats):
            raise HTTPException(403, "Your role can only manage events in: " + ", ".join(cats))
    m = re.match(r"^/ticket-orders/([^/]+)", rel)
    if m:
        o = await db.ticket_orders.find_one({"id": m.group(1)}, {"event_id": 1})
        e = await db.events.find_one({"id": (o or {}).get("event_id")}, {"category": 1}) if o else None
        if o and not (e and category_allowed(e.get("category"), cats)):
            raise HTTPException(403, "Your role can only manage orders for events in: " + ", ".join(cats))


def can(role: Optional[str], *areas: str) -> bool:
    mine = role_areas(role)
    return "*" in mine or any(a in mine for a in areas)


async def current_admin(authorization: Optional[str] = Header(None)) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Missing token")
    token = authorization.split(" ", 1)[1].strip()
    username = decode_token(token, expected_typ="admin")
    if not username:
        raise HTTPException(401, "Invalid or expired token")
    user = await db.admin_users.find_one({"username": username})
    if not user or user.get("disabled"):
        raise HTTPException(401, "Account not found or disabled")
    if signed_out(token, user):
        raise HTTPException(401, "Your password was changed. Please sign in again.")
    user.setdefault("role", "webmaster")  # accounts created before roles existed
    return user


async def admin_guard(request: Request, user: dict = Depends(current_admin)) -> str:
    """Router-level dependency: authenticates and checks the role may use this area."""
    if not user.get("totp_enabled"):
        s = await db.admin_security.find_one({"id": "main"}) or {}
        if s.get("require_2fa"):
            raise HTTPException(403, "Two-step sign-in is required. Set it up under Settings first.")
    if not can(user["role"], *areas_for_path(request.url.path, request.method)):
        raise HTTPException(403, f"Your role ({role_label(user['role'])}) can't access this section")
    cats = role_categories(user["role"])
    if cats:
        await _check_event_scope(request.url.path.split("/api/admin", 1)[-1] or "/", cats, request.method)
    request.state.admin_user = user
    return user["username"]


# ===================== Admin users (webmaster only) =====================
router = APIRouter(prefix="/api/admin", dependencies=[Depends(admin_guard)])


class AdminUserIn(BaseModel):
    username: str = Field(min_length=3, max_length=60)
    password: Optional[str] = Field(default=None, min_length=8)
    role: str = "volunteer"
    name: Optional[str] = ""
    email: Optional[EmailStr] = None  # for the invitation and password links
    disabled: bool = False


_PRIVATE = ("_id", "password_hash", "totp_secret", "totp_pending", "backup_codes")


def _public(u: dict) -> dict:
    return {k: v for k, v in u.items() if k not in _PRIVATE} | {"role": u.get("role") or "webmaster",
                                                                  "two_factor": bool(u.get("totp_enabled")),
                                                                  "email": u.get("email") or "", "invited": not u.get("password_hash")}


async def _email(body: AdminUserIn, uid: Optional[str] = None) -> str:
    email = str(body.email or "").strip().lower()
    if email and await db.admin_users.find_one({"email": email, "id": {"$ne": uid}}):
        raise HTTPException(409, "Another admin already uses that email")
    return email


async def _webmaster_count(exclude_username: Optional[str] = None) -> int:
    users = await db.admin_users.find({"disabled": {"$ne": True}}).to_list(500)
    return sum(1 for u in users if (u.get("role") or "webmaster") == "webmaster" and u["username"] != exclude_username)


@router.get("/users/roles")
async def list_roles():
    built_in = [{"value": k, "label": v["label"], "areas": v["areas"], "event_categories": v.get("event_categories") or [],
                 "custom": False, "hidden": v.get("hidden", False), "edited": v.get("edited", False),
                 "locked": k == "webmaster", "default_label": BUILTIN_DEFAULTS[k]["label"]} for k, v in ROLES.items()]
    custom = [{"value": k, "label": v["label"], "areas": v["areas"], "event_categories": v["event_categories"], "custom": True, "id": v["id"]}
              for k, v in sorted(CUSTOM_ROLES.items(), key=lambda kv: kv[1]["label"].lower())]
    return built_in + custom


class RoleIn(BaseModel):
    label: str = Field(min_length=2, max_length=60)
    areas: List[str] = Field(min_length=1)
    event_categories: List[str] = []


def _clean_role(body: RoleIn) -> dict:
    areas = [a for a in dict.fromkeys(body.areas) if a in ASSIGNABLE_AREAS]
    if not areas:
        raise HTTPException(400, "Pick at least one section")
    cats = [c.strip() for c in dict.fromkeys(body.event_categories) if c and c.strip()]
    return {"label": body.label.strip(), "areas": areas, "event_categories": cats}


@router.get("/users/role-options")
async def role_options():
    """Sections and event categories to choose from when making a role."""
    cats = {c["name"] async for c in db.event_categories.find({}, {"name": 1}) if c.get("name")}
    cats |= {e["category"] async for e in db.events.find({}, {"category": 1}) if e.get("category")}
    return {"areas": ASSIGNABLE_AREAS, "event_categories": sorted(cats, key=str.lower)}


@router.post("/users/custom-roles")
async def create_role(body: RoleIn):
    d = _clean_role(body)
    base = "custom:" + (re.sub(r"[^a-z0-9]+", "-", d["label"].lower()).strip("-") or "role")
    key, n = base, 2
    while key in ROLES or await db.admin_roles.find_one({"key": key}):
        key, n = f"{base}-{n}", n + 1
    doc = {"id": gen_id(), "key": key, **d, "created_at": datetime.utcnow()}
    await db.admin_roles.insert_one(doc)
    await load_custom_roles()
    return {k: v for k, v in doc.items() if k != "_id"}


@router.put("/users/custom-roles/{rid}")
async def update_role(rid: str, body: RoleIn):
    r = await db.admin_roles.find_one({"id": rid})
    if not r:
        raise HTTPException(404, "Not found")
    await db.admin_roles.update_one({"id": rid}, {"$set": _clean_role(body)})
    await load_custom_roles()
    return {k: v for k, v in (await db.admin_roles.find_one({"id": rid})).items() if k != "_id"}


@router.delete("/users/custom-roles/{rid}")
async def delete_role(rid: str):
    r = await db.admin_roles.find_one({"id": rid})
    if not r:
        raise HTTPException(404, "Not found")
    n = await db.admin_users.count_documents({"role": r["key"]})
    if n:
        raise HTTPException(400, f"{n} admin user{'s' if n != 1 else ''} still {'have' if n != 1 else 'has'} this role. Give them another role first.")
    await db.admin_roles.delete_one({"id": rid})
    await load_custom_roles()
    return {"ok": True}


class BuiltinRoleIn(RoleIn):
    hidden: bool = False


def _builtin_key(key: str) -> str:
    if key not in BUILTIN_DEFAULTS:
        raise HTTPException(404, "Not a built-in role")
    if key == "webmaster":
        raise HTTPException(400, "The Webmaster role can't be changed, so someone can always manage the site")
    return key


@router.put("/users/builtin-roles/{key}")
async def update_builtin_role(key: str, body: BuiltinRoleIn):
    _builtin_key(key)
    d = _clean_role(body)
    await db.role_overrides.update_one({"key": key}, {"$set": {"key": key, **d, "hidden": body.hidden,
                                                               "updated_at": datetime.utcnow()}}, upsert=True)
    await load_custom_roles()
    return {"ok": True, "role": ROLES[key]}


@router.post("/users/builtin-roles/{key}/reset")
async def reset_builtin_role(key: str):
    _builtin_key(key)
    await db.role_overrides.delete_one({"key": key})
    await load_custom_roles()
    return {"ok": True, "role": ROLES[key]}


@router.get("/users")
async def list_users():
    return [_public(u) for u in await db.admin_users.find().sort("created_at", 1).to_list(500)]


@router.post("/users")
async def create_user(body: AdminUserIn, request: Request):
    """Without a password, the new admin is invited to choose their own (by email, or a link to pass on)."""
    if not role_exists(body.role):
        raise HTTPException(400, "Unknown role")
    if ROLES.get(body.role, {}).get("hidden"):
        raise HTTPException(400, "That role is hidden. Show it again under Roles to give it to someone.")
    username = body.username.strip().lower()
    if await db.admin_users.find_one({"username": username}):
        raise HTTPException(409, "Username already exists")
    email = await _email(body)
    doc = {
        "id": gen_id(), "username": username, "password_hash": hash_password(body.password) if body.password else "",
        "email": email, "role": body.role, "name": body.name or "", "disabled": body.disabled, "created_at": datetime.utcnow(),
    }
    await db.admin_users.insert_one(doc)
    out = _public(doc)
    if not body.password and not body.disabled:
        from password_links import send_admin_link  # imported here: that module adds routes to this router
        out["invite"] = await send_admin_link(doc, request.state.admin_user["username"])
    return out


@router.put("/users/{uid}")
async def update_user(uid: str, body: AdminUserIn, request: Request):
    u = await db.admin_users.find_one({"id": uid})
    if not u:
        raise HTTPException(404, "Not found")
    if not role_exists(body.role):
        raise HTTPException(400, "Unknown role")
    if body.role != u.get("role") and ROLES.get(body.role, {}).get("hidden"):
        raise HTTPException(400, "That role is hidden. Show it again under Roles to give it to someone.")
    was_webmaster = (u.get("role") or "webmaster") == "webmaster"
    if was_webmaster and (body.role != "webmaster" or body.disabled) and await _webmaster_count(u["username"]) == 0:
        raise HTTPException(400, "Keep at least one active Webmaster")
    update = {"role": body.role, "name": body.name or "", "disabled": body.disabled}
    if "email" in body.model_fields_set:
        update["email"] = await _email(body, uid)
    if body.password or body.disabled or update.get("email", u.get("email") or "") != (u.get("email") or ""):
        from password_links import cancel_links
        await cancel_links("admin", uid)  # links sent to an old address, or before this password, stop working
    if body.password:
        update["password_hash"] = hash_password(body.password)
    await db.admin_users.update_one({"id": uid}, {"$set": update})
    return _public(await db.admin_users.find_one({"id": uid}))


@router.delete("/users/{uid}")
async def delete_user(uid: str, request: Request):
    u = await db.admin_users.find_one({"id": uid})
    if not u:
        raise HTTPException(404, "Not found")
    if u["username"] == request.state.admin_user["username"]:
        raise HTTPException(400, "You can't delete your own account")
    if (u.get("role") or "webmaster") == "webmaster" and await _webmaster_count(u["username"]) == 0:
        raise HTTPException(400, "Keep at least one active Webmaster")
    await db.admin_users.delete_one({"id": uid})
    await db.password_links.delete_many({"kind": "admin", "user_id": uid})
    return {"ok": True}
