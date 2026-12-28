from fastapi import FastAPI, APIRouter, HTTPException, Depends, UploadFile, File, Response, Header, Request
from fastapi.responses import JSONResponse
from starlette.middleware.cors import CORSMiddleware
from dotenv import load_dotenv
from pathlib import Path
from typing import List, Optional
from datetime import date, datetime, time
from zoneinfo import ZoneInfo
import asyncio
import base64
import logging
import os
import re

load_dotenv(Path(__file__).parent / ".env")
if not os.environ.get("JWT_SECRET"):
    # Never fall back to a fixed, public value. A random per-process secret keeps the site up and safe,
    # but every restart signs everyone out, so set JWT_SECRET in the hosting environment.
    import secrets
    os.environ["JWT_SECRET"] = secrets.token_urlsafe(48)
    logging.getLogger(__name__).error(
        "JWT_SECRET is not set: using a temporary random secret. Everyone is signed out whenever the "
        "server restarts. Add JWT_SECRET (a long random value) in the hosting environment.")

from database import db
from auth import verify_password, hash_password, is_legacy_hash, create_token, require_admin, require_member
from models import (
    MagazineIssue, MagazineArticle,
    LoginRequest, ChangePasswordRequest, Event, News, ExecMember, GalleryImage, Sponsor, Donor,
    Subscriber, ContactMessage, Donation, MembershipApplication, SponsorshipInquiry,
    EventRegistration, PastPresident, Awardee, TaxReturn, Program, MembershipPlan, gen_id,
    Member, MemberRegisterRequest, MemberLoginRequest, MemberProfileUpdate,
    MemberSubscribeRequest, MemberPasswordChange, MemberRejectRequest, MemberPerk,
    GoogleSignInRequest, SiteSettings, SiteSettingsUpdate, TicketPurchaseRequest, TicketOrder,
    HeroSlide, FeatureHighlight, Testimonial, SiteStat,
    EventCategory, DIFIAward, ConstitutionSection, SponsorshipPlan, Business,
)
from seed import seed_if_empty
from collections import Counter
from family_tickets import (
    member_router as family_member_router, public_router as tickets_public_router,
    admin_router as family_admin_router, age_on, age_band, new_ticket_code,
)
from admin_access import (admin_guard, current_admin, ROLES, role_areas, role_label, role_categories, category_allowed,
                          allowed_event_ids, load_custom_roles, router as admin_users_router)
from admin_security import router as admin_security_router, two_factor_required, status_for, _challenge
from membership_rules import (LIFETIME_PLAN, FREE_PLAN, add_months, compute_term, family_enabled, paid_member,
                              default_settings, load_plan_rules, card_only, CARD_ONLY_MESSAGE, family_size, member_ticket_limit)
from membership_service import (
    public_router as membership_public_router, admin_router as membership_admin_router,
    plan_purchase, record_promotion_use, apply_payment_status, log_history, migrate_settings_promotion,
    promo_snapshot, parse_dt,
)
from legacy_samples import seed_legacy_samples
from sponsorships import (
    sponsor_rank, public_router as sponsorships_public_router, admin_router as sponsorships_admin_router,
    seed_sponsorship_plans, valid_sponsor, expire_sponsorships, live_sponsors, sponsor_state,
)
from reports import router as reports_router
from community import public_router as community_public_router, admin_router as community_admin_router, ensure_slugs
from magazine import public_router as magazine_router, ensure_magazine_slugs
from emailer import email_ready, message, send_email
from site_pages import (PROGRAMS, TAX_RETURNS, apply_december_feedback, apply_december_highlights, file_is_restricted, hidden_paths, require_published,
                        router as site_pages_router, without_hidden_links)
from page_content import public_router as pages_router, admin_router as page_admin_router, event_menu
from old_site import admin_router as old_site_router
from gallery_albums import public_router as gallery_router, admin_router as gallery_admin_router
from hall_of_honor import router as awards_router, ensure_hall_of_honor
from magazine_actions import public_router as magazine_actions_router, admin_router as magazine_actions_admin_router
from rich_text import safe_link
from password_links import router as password_links_router
from classifieds import public_router as classifieds_router, admin_router as classifieds_admin_router, ensure_classifieds
from spam import spam_guard, check_login_allowed, record_login_failure, clear_login_failures
from checkout import (public_router as checkout_public_router, admin_router as checkout_admin_router,
                      apply_order_payment, validate_event_pricing)
from audit import audit
from payments import (public_router as payments_public_router, admin_router as payments_admin_router,
                      reconcile_loop, configured as card_payments_on)


from pydantic import ValidationError

app = FastAPI(title="India Club of Greater Dayton API")


def _friendly_validation(exc) -> str:
    """'Event capacity: enter a whole number' style message from a pydantic error."""
    msgs = []
    for err in exc.errors()[:3]:
        field = " → ".join(str(p) for p in err.get("loc", ()) if p not in ("body",)).replace("_", " ") or "A field"
        kind = err.get("type", "")
        if kind.startswith("int"):
            hint = "enter a whole number"
        elif kind.startswith(("float", "decimal")):
            hint = "enter a number"
        elif kind.startswith(("datetime", "date")):
            hint = "enter a valid date and time"
        elif kind == "missing":
            hint = "this is required"
        else:
            hint = err.get("msg", "invalid value")
        msgs.append(f"{field[:1].upper()}{field[1:]}: {hint}")
    return "; ".join(msgs) or "Some values are invalid"


@app.exception_handler(ValidationError)
async def _validation_error(request: Request, exc: ValidationError):
    return JSONResponse(status_code=400, content={"detail": _friendly_validation(exc)})
api = APIRouter(prefix="/api")
admin = APIRouter(prefix="/api/admin", dependencies=[Depends(admin_guard)])


# ===================== Auth =====================
@api.get("/")
async def root():
    return {"message": "ICGD API is running", "version": "1.0"}


@api.get("/health")
async def health():
    """Liveness + database check. Use /api/ (no database) as Render's health check path."""
    try:
        await asyncio.wait_for(db.command("ping"), timeout=5)
        return {"api": "ok", "database": "ok"}
    except Exception as e:
        return JSONResponse(status_code=503, content={"api": "ok", "database": f"unreachable: {type(e).__name__}"})


@api.post("/admin/login")
async def login(body: LoginRequest, request: Request):
    check_login_allowed(request, body.username)
    user = await db.admin_users.find_one({"username": body.username})
    if not user or user.get("disabled") or not verify_password(body.password, user["password_hash"]):
        record_login_failure(request, body.username)
        raise HTTPException(401, "Invalid credentials")
    if user.get("totp_enabled"):
        # Password was right; the 6-digit code comes next (POST /admin/login/2fa)
        return {"needs_2fa": True, "challenge": _challenge(user["username"]), "username": user["username"]}
    clear_login_failures(request, body.username)
    return {"token": create_token(user["username"]), "username": user["username"]}


@api.get("/admin/me")
async def me(user: dict = Depends(current_admin)):
    role = user.get("role") or "webmaster"
    return {"username": user["username"], "name": user.get("name") or "", "role": role,
            "role_label": role_label(role), "areas": role_areas(role), "event_categories": role_categories(role),
            "two_factor": status_for(user, await two_factor_required())}


@api.post("/admin/change-password")
async def change_password(body: ChangePasswordRequest, admin_user: dict = Depends(current_admin)):
    username = admin_user["username"]
    user = await db.admin_users.find_one({"username": username})
    if not user or not verify_password(body.current_password, user["password_hash"]):
        raise HTTPException(401, "Current password incorrect")
    if len(body.new_password or "") < 8:
        raise HTTPException(400, "New password must be at least 8 characters")
    await db.admin_users.update_one({"username": username}, {"$set": {"password_hash": hash_password(body.new_password)}})
    return {"ok": True}


# ===================== Members =====================
def _public_member(m: dict) -> dict:
    d = dict(m)
    d.pop("_id", None)
    d.pop("password_hash", None)
    d.pop("password_changed_at", None)
    d["family_enabled"] = family_enabled(d.get("membership"))
    d["family_size"] = family_size(d.get("membership"))  # people covered, member included
    d["member_tickets_per_event"] = member_ticket_limit(d.get("membership"))
    return d


async def _settings() -> dict:
    return await db.site_settings.find_one({"id": "main"}) or {}


@api.post("/members/register", dependencies=[Depends(spam_guard)])
async def member_register(body: MemberRegisterRequest):
    email = body.email.lower()
    existing = await db.members.find_one({"email": email})
    if existing:
        raise HTTPException(409, "Email already registered")
    m = Member(
        email=email,
        password_hash=hash_password(body.password),
        first_name=body.first_name.strip(),
        last_name=body.last_name.strip(),
        phone=body.phone,
    )
    d = m.model_dump()
    await db.members.insert_one(d)
    return {"token": create_token(m.id, typ="member"), "member": _public_member(d)}


@api.post("/members/login")
async def member_login(body: MemberLoginRequest, request: Request):
    email = body.email.lower()
    check_login_allowed(request, email)
    m = await db.members.find_one({"email": email})
    if not m or not verify_password(body.password, m["password_hash"]):
        record_login_failure(request, email)
        raise HTTPException(401, "Invalid email or password")
    clear_login_failures(request, email)
    if is_legacy_hash(m["password_hash"]):  # old-site password: store it in the current format
        await db.members.update_one({"id": m["id"]}, {"$set": {"password_hash": hash_password(body.password)}})
    return {"token": create_token(m["id"], typ="member"), "member": _public_member(m)}


@api.post("/members/google-signin")
async def member_google_signin(body: GoogleSignInRequest):
    """Verify a Google ID token and either log in an existing member or create a new one."""
    try:
        from google.oauth2 import id_token
        from google.auth.transport import requests as g_requests
        client_id = os.environ.get("GOOGLE_CLIENT_ID")
        if not client_id:
            raise HTTPException(500, "Google sign-in is not configured on the server")
        info = id_token.verify_oauth2_token(body.credential, g_requests.Request(), client_id)
    except ValueError:
        raise HTTPException(401, "Invalid Google credential")

    email = (info.get("email") or "").lower()
    if not email:
        raise HTTPException(400, "Google account did not return an email")
    # Accounts are matched by email, so only trust addresses Google has verified
    if info.get("email_verified") is not True:
        raise HTTPException(401, "Your Google account's email isn't verified. Verify it with Google or sign up with email and password.")

    m = await db.members.find_one({"email": email})
    if not m:
        first_name = info.get("given_name") or (info.get("name") or "Friend").split(" ")[0]
        last_name = info.get("family_name") or ""
        new_member = Member(
            email=email,
            password_hash="",  # Google-only — no local password yet
            first_name=first_name,
            last_name=last_name,
        )
        doc = new_member.model_dump()
        doc["google_id"] = info.get("sub")
        doc["picture"] = info.get("picture")
        await db.members.insert_one(doc)
        m = doc
    else:
        # Link Google to existing account
        await db.members.update_one(
            {"id": m["id"]},
            {"$set": {
                "google_id": info.get("sub"),
                "picture": info.get("picture"),
                "updated_at": datetime.utcnow(),
            }},
        )
        m = await db.members.find_one({"id": m["id"]})

    return {"token": create_token(m["id"], typ="member"), "member": _public_member(m)}


@api.get("/members/me")
async def member_me(member_id: str = Depends(require_member)):
    m = await db.members.find_one({"id": member_id})
    if not m:
        raise HTTPException(404, "Member not found")
    return _public_member(m)


@api.put("/members/me")
async def update_member(body: MemberProfileUpdate, member_id: str = Depends(require_member)):
    update = {k: v for k, v in body.model_dump().items() if v is not None}
    update["updated_at"] = datetime.utcnow()
    await db.members.update_one({"id": member_id}, {"$set": update})
    m = await db.members.find_one({"id": member_id})
    return _public_member(m)


@api.post("/members/me/change-password")
async def member_change_password(body: MemberPasswordChange, member_id: str = Depends(require_member)):
    m = await db.members.find_one({"id": member_id})
    if not m or not verify_password(body.current_password, m["password_hash"]):
        raise HTTPException(401, "Current password incorrect")
    await db.members.update_one(
        {"id": member_id},
        {"$set": {"password_hash": hash_password(body.new_password), "updated_at": datetime.utcnow()}},
    )
    return {"ok": True}


@api.post("/members/me/subscribe")
async def member_subscribe(body: MemberSubscribeRequest, member_id: str = Depends(require_member)):
    m = await db.members.find_one({"id": member_id})
    if not m:
        raise HTTPException(404, "Member not found")

    # Validate plan exists
    plan_doc = await db.membership_plans.find_one({"slug": body.plan})
    if not plan_doc:
        raise HTTPException(400, f"Unknown plan: {body.plan}")
    if plan_doc.get("hidden") or body.plan == LIFETIME_PLAN:
        raise HTTPException(400, "This membership type is no longer available")
    cur = m.get("membership") or {}
    if cur.get("status") == "active" and cur.get("plan") == body.plan and not cur.get("lifetime"):
        raise HTTPException(400, "You already have this membership. To switch type (e.g. Individual to Family), use Change membership type on your dashboard.")

    # Validate tier (if plan has tiers, tier must be one of them)
    plan_tiers = plan_doc.get("tiers") or []
    if plan_tiers:
        if not body.tier:
            raise HTTPException(400, "Tier is required for this plan")
        valid_tier_slugs = [t.get("slug") for t in plan_tiers]
        if body.tier not in valid_tier_slugs:
            raise HTTPException(400, f"Invalid tier '{body.tier}' for plan '{body.plan}'")

    # Student tier requires school info
    if body.tier == "student" and (not body.school_name or not body.degree_program):
        raise HTTPException(400, "School name and degree program are required for student tier")

    # Validate payment method
    is_free = body.plan == FREE_PLAN
    if is_free:
        body.payment_method = "none"
    elif body.payment_method not in ("stripe", "paypal", "check", "other"):
        raise HTTPException(400, "Invalid payment method")
    elif body.payment_method != "stripe" and card_only(body.plan, body.tier) and card_payments_on():
        raise HTTPException(400, CARD_ONLY_MESSAGE)

    profile_update = {}
    for field in ("address", "address2", "city", "state", "zip", "country", "phone", "gender"):
        v = getattr(body, field, None)
        if v is not None and v != "":
            profile_update[field] = v

    now = datetime.utcnow()
    prev_mem = m.get("membership") or {}
    purchase = await plan_purchase(prev_mem, body.plan, body.tier, now)
    term = purchase["term"]
    # A Business membership paid by check starts when the check arrives (unless the member is already active)
    waits_for_check = (body.payment_method == "check" and "business" in (body.plan, body.tier) and not paid_member(prev_mem))
    membership = {
        "plan": body.plan,
        "tier": body.tier,
        "status": "pending" if waits_for_check else "active",  # otherwise auto-approved on subscription
        "school_name": body.school_name,
        "degree_program": body.degree_program,
        "donation_amount": body.donation_amount or 0,
        "payment_method": body.payment_method,
        "family_count": body.family_count or 1,
        "submitted_at": now,
        "start_date": now,
        "end_date": term["end_date"],
        "lifetime": False,
        "term_kind": purchase["kind"],
        "term_rule": term["rule"],
        "promotion": term["promotion"],
        "eligible_promotion": promo_snapshot(purchase["promotion"]),
        "purchase_base_end": purchase["base_end"],
        "paid_at": None,
        "approved_at": now,
        "approved_by": "auto",
        "payment_received": is_free,  # admin marks True once they confirm payment (nothing to pay on the free plan)
        "payment_status": None if is_free else ("awaiting_check" if body.payment_method == "check" else "pending"),
        "rejection_reason": None,
    }

    update = {**profile_update, "membership": membership, "updated_at": now}
    if not m.get("joined_at"):
        update["joined_at"] = now  # original join date is kept forever
    await db.members.update_one({"id": member_id}, {"$set": update})
    await record_promotion_use(term)
    await log_history(member_id, "join" if purchase["kind"] == "new" else "change_plan", "member",
                      previous_end=parse_dt(prev_mem.get("end_date")), new_end=term["end_date"],
                      plan=body.plan, tier=body.tier, rule=term["rule"], promotion=term["promotion"])
    m = await db.members.find_one({"id": member_id})
    return _public_member(m)


@api.post("/members/me/renew")
async def member_renew(member_id: str = Depends(require_member)):
    """Renew: 12 months from payment (or an active promotion's fixed date) — never shortening
    the current expiration. The date is recalculated when the payment is confirmed."""
    m = await db.members.find_one({"id": member_id})
    if not m:
        raise HTTPException(404, "Member not found")
    mem = m.get("membership") or {}
    if not mem.get("plan"):
        raise HTTPException(400, "No membership to renew — subscribe to a plan first")
    if mem.get("lifetime"):
        raise HTTPException(400, "Lifetime memberships never need renewal")
    if mem.get("plan") == FREE_PLAN:
        raise HTTPException(400, "Free memberships don't expire — choose a paid plan to upgrade")
    now = datetime.utcnow()
    # A downgrade the member scheduled earlier takes effect at this renewal
    tier = mem.get("scheduled_tier") or mem.get("tier")
    method = mem.get("payment_method")
    if method != "stripe" and card_only(mem.get("plan"), tier) and card_payments_on():
        method = "stripe"
    purchase = await plan_purchase(mem, mem.get("plan"), tier, now)
    term = purchase["term"]
    await db.members.update_one({"id": member_id}, {"$set": {
        "membership.payment_method": method,
        "membership.status": "active",
        "membership.end_date": term["end_date"],
        "membership.term_kind": "renewal",
        "membership.tier": tier,
        "membership.scheduled_tier": None,
        "membership.term_rule": term["rule"],
        "membership.promotion": term["promotion"],
        "membership.eligible_promotion": promo_snapshot(purchase["promotion"]),
        "membership.purchase_base_end": purchase["base_end"],
        "membership.paid_at": None,
        "membership.renewed_at": now,
        "membership.payment_received": False,  # admin marks True once payment received
        "membership.payment_status": "awaiting_check" if method == "check" else "pending",
        "updated_at": now,
        **({} if m.get("joined_at") else {"joined_at": parse_dt(mem.get("start_date")) or m.get("created_at") or now}),
    }})
    await record_promotion_use(term)
    await log_history(member_id, "renew", "member", previous_end=parse_dt(mem.get("end_date")),
                      new_end=term["end_date"], rule=term["rule"], promotion=term["promotion"])
    m = await db.members.find_one({"id": member_id})
    return _public_member(m)


@api.post("/events/{event_id}/validate-promo")
async def validate_promo_code(event_id: str, body: dict):
    """Return the discount info for a promo code so the UI can preview before purchase."""
    code = (body.get("code") or "").strip().upper()
    if not code:
        raise HTTPException(400, "Promo code required")
    event = await db.events.find_one({"id": event_id})
    if not event:
        raise HTTPException(404, "Event not found")
    for p in (event.get("promo_codes") or []):
        if (p.get("code") or "").strip().upper() != code:
            continue
        max_uses = int(p.get("max_uses") or 0)
        used = int(p.get("used") or 0)
        if max_uses and used >= max_uses:
            raise HTTPException(400, "Promo code usage limit reached")
        return {
            "code": code,
            "kind": (p.get("kind") or "percent").lower(),
            "value": float(p.get("value") or 0),
            "remaining": (max_uses - used) if max_uses else None,
        }
    raise HTTPException(404, f"Promo code '{body.get('code')}' not found for this event")


# ===================== Files =====================
@api.post("/files/upload")
async def upload_file(file: UploadFile = File(...), user: dict = Depends(current_admin)):
    if not user.get("totp_enabled") and await two_factor_required():
        raise HTTPException(403, "Two-step sign-in is required. Set it up under Settings first.")
    return await _store_upload(file)


@admin.post("/files/upload")
async def admin_upload_file(file: UploadFile = File(...)):
    """Upload used by the admin screens (sent with the admin sign-in like every /admin request)."""
    return await _store_upload(file)


async def _store_upload(file: UploadFile) -> dict:
    ctype = (file.content_type or "").lower()
    if not (ctype in ("image/png", "image/jpeg", "image/webp", "image/gif") or ctype == "application/pdf"):
        raise HTTPException(400, "Upload a PNG, JPG, WebP or GIF image, or a PDF")
    raw = await file.read()
    # A magazine PDF can be bigger than a photo; 10 MB keeps it inside one database record
    limit_mb = 10 if ctype == "application/pdf" else 5
    if len(raw) > limit_mb * 1024 * 1024:
        raise HTTPException(400, f"File too large ({limit_mb} MB max)" + (". Compress the PDF, or paste a link to it instead." if limit_mb == 10 else ""))
    fid = gen_id()
    await db.files.insert_one({
        "id": fid, "filename": file.filename or "file",
        "mime_type": file.content_type or "application/octet-stream",
        "data_base64": base64.b64encode(raw).decode("utf-8"),
    })
    return {"id": fid, "url": f"/api/files/{fid}"}


@api.get("/files/{fid}")
async def get_file(fid: str):
    doc = await db.files.find_one({"id": fid})
    if not doc or await file_is_restricted(fid):
        raise HTTPException(404, "Not found")
    mime = doc.get("mime_type") or "application/octet-stream"
    headers = {
        "X-Content-Type-Options": "nosniff",
        # Uploaded files are shown as images/PDFs only; nothing inside them may run scripts
        "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
        "Cache-Control": "public, max-age=86400",
    }
    if not (mime.startswith("image/") or mime == "application/pdf"):
        headers["Content-Disposition"] = "attachment"
    return Response(content=base64.b64decode(doc["data_base64"]), media_type=mime, headers=headers)


# Helper for stripping mongo _id
def _strip(d):
    if d is None:
        return None
    if isinstance(d, list):
        return [_strip(x) for x in d]
    if "_id" in d:
        d.pop("_id", None)
    return d


# ===================== Public CRUD-like reads =====================
async def _list(coll, sort_field="created_at", asc=False, filter_=None):
    cursor = db[coll].find(filter_ or {}).sort(sort_field, 1 if asc else -1)
    items = await cursor.to_list(1000)
    return _strip(items)


@api.get("/events")
async def list_events(featured: Optional[bool] = None, limit: Optional[int] = None):
    f = {}
    if featured is not None:
        f["featured"] = bool(featured)
    cursor = db.events.find(f).sort("created_at", -1)
    if limit and limit > 0:
        cursor = cursor.limit(int(limit))
    return _strip(await cursor.to_list(2000))


@api.get("/events/{id}")
async def get_event(id: str):
    """One event by id, or by its web address name (slug) for the event page."""
    e = await db.events.find_one({"id": id}) or await db.events.find_one({"slug": id})
    if not e:
        raise HTTPException(404, "Not found")
    return _strip(e)


@api.post("/events/{id}/register", dependencies=[Depends(spam_guard)])
async def register_event(id: str, body: EventRegistration, member_id: str = Depends(require_member)):
    e = await db.events.find_one({"id": id})
    if not e:
        raise HTTPException(404, "Event not found")
    body.event_id = id
    body.member_id = member_id
    await db.event_registrations.insert_one(body.model_dump())
    return {"ok": True, "id": body.id}


@api.get("/news")
async def list_news():
    return _strip(await db.news.find({"published": True}).sort("published_at", -1).to_list(200))


@api.get("/exec-team")
async def list_exec():
    return _strip(await db.exec_team.find({"active": True}).sort("order", 1).to_list(100))


@api.get("/sponsors")
async def list_sponsors():
    return await live_sponsors()


@api.get("/donors")
async def list_donors():
    return _strip(await db.donors.find().sort("year", -1).to_list(200))


@api.post("/subscribers", dependencies=[Depends(spam_guard)])
async def subscribe(body: Subscriber):
    existing = await db.subscribers.find_one({"email": body.email})
    if existing:
        return {"ok": True, "already": True}
    await db.subscribers.insert_one(body.model_dump())
    return {"ok": True, "id": body.id}


@api.post("/contact", dependencies=[Depends(spam_guard)])
async def contact(body: ContactMessage):
    """Kept in Admin > Contact Messages and emailed to the club once an email service is set up.
    Until then Admin is where the club reads it, so being saved there counts as received."""
    name, subject = " ".join(body.name.split())[:100], " ".join((body.subject or "").split())
    text = body.message.strip()
    if not name or not text:
        raise HTTPException(400, "Please add your " + ("name" if not name else "message"))
    d = {**body.model_dump(), "id": gen_id(), "name": name, "subject": subject, "message": text, "read": False,
         "emailed": False, "created_at": datetime.utcnow()}
    await db.contact_messages.insert_one(dict(d))
    if not email_ready():
        return {"ok": True, "id": d["id"]}
    s = await db.site_settings.find_one({"id": "main"}) or {}
    to = (s.get("contact_email") or "contact@indiaclubdayton.org").strip()
    html, plain = message("New message from the website", [f"From: {name} ({body.email})", f"Subject: {subject or 'none'}",
                                                            *[p for p in text.splitlines() if p.strip()]],
                          footer="Reply to this email to answer them directly.")
    error = await send_email(to, "India Club", f"Website message: {subject or name}", html, plain, reply_to=str(body.email))
    if error:
        raise HTTPException(502, f"We couldn't deliver your message just now. Please email us at {to} instead, or try again later.")
    await db.contact_messages.update_one({"id": d["id"]}, {"$set": {"emailed": True}})
    return {"ok": True, "id": d["id"]}


@api.post("/donations", dependencies=[Depends(spam_guard)])
async def donate(body: Donation):
    if body.payment_method not in ("stripe", "check", "other"):
        raise HTTPException(400, "Invalid payment method")
    d = body.model_dump()
    # Never trust a status or id from the browser; card donations are confirmed by Stripe
    d.update(id=gen_id(), created_at=datetime.utcnow(),
             payment_status="awaiting_check" if body.payment_method == "check" else "pending")
    await db.donations.insert_one(d)
    return {"ok": True, "id": d["id"]}


@api.post("/membership-applications", dependencies=[Depends(spam_guard)])
async def membership_apply(body: MembershipApplication):
    await db.membership_applications.insert_one(body.model_dump())
    return {"ok": True, "id": body.id}


@api.post("/sponsorship-inquiries", dependencies=[Depends(spam_guard)])
async def sponsor_inquiry(body: SponsorshipInquiry):
    await db.sponsorship_inquiries.insert_one(body.model_dump())
    return {"ok": True, "id": body.id}


@api.get("/past-presidents")
async def list_pp():
    return _strip(await db.past_presidents.find().sort("order", 1).to_list(100))


@api.get("/tax-returns")
async def list_tax():
    await require_published(TAX_RETURNS)
    return _strip(await db.tax_returns.find().sort("year", -1).to_list(100))


@api.get("/programs")
async def list_programs():
    await require_published(PROGRAMS)
    return _strip(await db.programs.find({"published": {"$ne": False}}).sort("order", 1).to_list(100))


@api.get("/programs/{slug}")
async def get_program(slug: str):
    await require_published(f"{PROGRAMS}/{slug}")
    p = await db.programs.find_one({"slug": slug})
    if not p:
        raise HTTPException(404, "Not found")
    return _strip(p)


@api.get("/membership-plans")
async def list_plans():
    return _strip(await db.membership_plans.find({"hidden": {"$ne": True}}).sort("order", 1).to_list(100))


@api.get("/perks")
async def list_perks():
    return await without_hidden_links(_strip(await db.perks.find({"active": True}).sort("order", 1).to_list(200)), "link")


@api.get("/hero-slides")
async def list_hero_slides():
    return await without_hidden_links(_strip(await db.hero_slides.find({"active": True}).sort("order", 1).to_list(50)), "cta_link")


@api.get("/feature-highlights")
async def list_feature_highlights():
    return await without_hidden_links(_strip(await db.feature_highlights.find({"active": True}).sort("order", 1).to_list(50)), "link")


@api.get("/testimonials")
async def list_testimonials():
    return _strip(await db.testimonials.find({"active": True}).sort("order", 1).to_list(100))


@api.get("/site-stats")
async def list_site_stats():
    rows = _strip(await db.site_stats.find({"active": True}).sort("order", 1).to_list(20))
    for r in rows:
        if r.get("years_since"):
            r["value"] = str(_club_year() - r["years_since"])
    return rows


def _club_year() -> int:
    return datetime.now(ZoneInfo("America/New_York")).year


@api.get("/event-categories")
async def list_event_categories():
    return _strip(await db.event_categories.find({"active": True}).sort("order", 1).to_list(50))


@api.get("/event-categories/{slug}")
async def get_event_category(slug: str):
    d = await db.event_categories.find_one({"slug": slug, "active": {"$ne": False}})
    if not d:
        raise HTTPException(404, "Not found")
    return _strip(d)


@api.get("/difi-awards")
async def list_difi_awards():
    return _strip(await db.difi_awards.find({"active": True}).sort("year", -1).to_list(100))


@api.get("/constitution")
async def list_constitution():
    return _strip(await db.constitution_sections.find({"active": True}).sort("order", 1).to_list(50))


@api.get("/site-settings")
async def get_site_settings():
    s = await db.site_settings.find_one({"id": "main"})
    if not s:
        default = SiteSettings().model_dump()
        await db.site_settings.insert_one(default)
        s = default
    s.pop("_id", None)
    founded = str(s.get("home_stat_1_value") or "")
    years = _club_year() - int(founded) if re.fullmatch(r"(19|20)\d\d", founded) else _club_year() - 1967
    s["home_hero_subtitle"] = (s.get("home_hero_subtitle") or "").replace("{years}", str(years))
    s["hidden_pages"] = await hidden_paths()
    s["event_pages"] = await event_menu()
    return s


# -------- Event Ticket Purchase (public, optionally as member) --------
def _parse_dt(d):
    if not d:
        return None
    if isinstance(d, datetime):
        return d
    try:
        return datetime.fromisoformat(str(d).replace("Z", "+00:00")).replace(tzinfo=None)
    except Exception:
        return None


# ===================== Admin CRUD =====================
COLLECTIONS = {
    "events": Event,
    "news": News,
    "exec-team": ExecMember,
    "gallery": GalleryImage,
    "sponsors": Sponsor,
    "donors": Donor,
    "past-presidents": PastPresident,
    "awardees": Awardee,
    "tax-returns": TaxReturn,
    "programs": Program,
    "membership-plans": MembershipPlan,
    "perks": MemberPerk,
    "hero-slides": HeroSlide,
    "feature-highlights": FeatureHighlight,
    "testimonials": Testimonial,
    "site-stats": SiteStat,
    "event-categories": EventCategory,
    "difi-awards": DIFIAward,
    "constitution": ConstitutionSection,
    "sponsorship-plans": SponsorshipPlan,
    "businesses": Business,
    "magazine-issues": MagazineIssue,
    "magazine-articles": MagazineArticle,
}
COLL_NAMES = {
    "events": "events", "news": "news", "exec-team": "exec_team", "gallery": "gallery",
    "sponsors": "sponsors", "donors": "donors",
    "past-presidents": "past_presidents", "awardees": "awardees", "tax-returns": "tax_returns",
    "programs": "programs", "membership-plans": "membership_plans", "perks": "perks",
    "hero-slides": "hero_slides", "feature-highlights": "feature_highlights",
    "testimonials": "testimonials", "site-stats": "site_stats",
    "event-categories": "event_categories", "difi-awards": "difi_awards",
    "constitution": "constitution_sections",
    "sponsorship-plans": "sponsorship_plans", "businesses": "businesses",
    "magazine-issues": "magazine_issues", "magazine-articles": "magazine_articles",
}

# Generic admin CRUD endpoints
def register_admin_crud(name: str, model_cls, coll: str):
    @admin.get(f"/{name}", name=f"admin_list_{name}")
    async def list_all(request: Request):
        items = await db[coll].find().sort([("year", -1), ("order", 1)] if name == "awardees" else [("created_at", -1)]).to_list(5000)
        if name == "sponsors":
            now = datetime.utcnow()
            for s in items:
                s["_state"] = sponsor_state(s, now)
            items.sort(key=sponsor_rank)
        if name == "events":
            cats = role_categories(request.state.admin_user.get("role"))
            items = [e for e in items if category_allowed(e.get("category"), cats)]
        return _strip(items)

    @admin.get(f"/{name}/{{id}}", name=f"admin_get_{name}")
    async def get_one(id: str):
        d = await db[coll].find_one({"id": id})
        if not d:
            raise HTTPException(404, "Not found")
        return _strip(d)

    @admin.post(f"/{name}", name=f"admin_create_{name}")
    async def create(body: dict, request: Request):
        # Validate via model class
        obj = model_cls(**{k: v for k, v in body.items() if v is not None and v != ""})
        d = {**obj.model_dump(), **_tidy_admin_write(name, body)}
        if name == "events":
            cats = role_categories(request.state.admin_user.get("role"))
            if not category_allowed(d.get("category"), cats):
                raise HTTPException(403, "Your role can only create events in: " + ", ".join(cats))
        _validate_admin_write(name, d)
        await db[coll].insert_one(d)
        await _after_admin_write(name)
        if name in AUDITED:
            await audit(_admin_name(request), AUDITED[name], d["id"], "create", note=d.get("title") or d.get("name") or "")
        return _strip(d)

    @admin.put(f"/{name}/{{id}}", name=f"admin_update_{name}")
    async def update(id: str, body: dict, request: Request):
        body.pop("_id", None)
        body.pop("id", None)
        body.update(_tidy_admin_write(name, body))
        if name in ("membership-plans", "sponsorship-plans"):
            # Validate tiers and rule settings the same way as on create
            body = model_cls(**{**{k: v for k, v in body.items() if v is not None}, "id": id}).model_dump()
            body.pop("id", None)
            body.pop("created_at", None)
        before = await db[coll].find_one({"id": id})
        if name == "events" and "category" in body:
            cats = role_categories(request.state.admin_user.get("role"))
            if not category_allowed(body.get("category"), cats):
                raise HTTPException(403, "Your role can only use these categories: " + ", ".join(cats))
        if model_cls is not None and name not in ("membership-plans", "sponsorship-plans"):
            # Blank number boxes mean "use the default" rather than storing text where a number belongs
            defaults = model_cls.model_fields
            for k, v in list(body.items()):
                if v == "" and k in defaults and defaults[k].annotation in (int, float):
                    body[k] = defaults[k].default
            merged = {k: v for k, v in {**(before or {}), **body}.items() if k != "_id" and v is not None and v != ""}
            try:
                model_cls(**{**merged, "id": id})
            except ValidationError as exc:
                # Only report problems in what was just submitted; older stored values don't block an edit
                mine = [e for e in exc.errors() if e.get("loc") and e["loc"][0] in body]
                if mine:
                    raise HTTPException(400, _friendly_validation(type("E", (), {"errors": lambda self: mine})()))
        _validate_admin_write(name, {**(before or {}), **body})
        await db[coll].update_one({"id": id}, {"$set": body})
        d = await db[coll].find_one({"id": id})
        await _after_admin_write(name)
        if name in AUDITED and before:
            await audit(_admin_name(request), AUDITED[name], id, "update", before=_audit_view(name, before), after=_audit_view(name, d))
        return _strip(d)

    @admin.delete(f"/{name}/{{id}}", name=f"admin_delete_{name}")
    async def delete(id: str, request: Request):
        before = await db[coll].find_one({"id": id})
        r = await db[coll].delete_one({"id": id})
        await _after_admin_write(name)
        if name in AUDITED and before:
            await audit(_admin_name(request), AUDITED[name], id, "delete", note=before.get("title") or before.get("name") or "")
        return {"ok": True, "deleted": r.deleted_count}


# Price, discount and fee settings are recorded in the audit trail
AUDITED = {"events": "event", "membership-plans": "membership_plan", "sponsorship-plans": "sponsorship_plan"}
EVENT_AUDIT_KEYS = ("ticket_types", "price_periods", "promo_codes", "sponsor_perks", "donations_enabled",
                    "fee_mode", "fee_percent", "fee_fixed", "capacity", "registration_open")


def _audit_view(name: str, d: dict) -> dict:
    d = {k: v for k, v in (d or {}).items() if k != "_id"}
    if name == "events":
        d = {k: d.get(k) for k in EVENT_AUDIT_KEYS}
        # Sold counts and promo usage change with every order; they aren't admin edits
        d["ticket_types"] = [{k: v for k, v in t.items() if k != "quantity_sold"} for t in d.get("ticket_types") or []]
        d["promo_codes"] = [{k: v for k, v in pc.items() if k != "used"} for pc in d.get("promo_codes") or []]
    return d


def _admin_name(request: Request) -> str:
    return getattr(request.state, "admin_user", {}).get("username", "admin")


def _tidy_admin_write(name: str, body: dict) -> dict:
    """Values stored differently from how the form sends them."""
    out = {}
    if name == "sponsors":
        for k, clock in (("start_date", time(0, 0)), ("expires_at", time(23, 59, 59))):
            if k in body:
                try:
                    # A day picked in the form counts in full
                    out[k] = datetime.combine(date.fromisoformat(str(body[k])[:10]), clock) if body[k] else None
                except ValueError:
                    raise HTTPException(400, "Please check the dates")
        if (body.get("website") or "").strip():
            out["website"] = safe_link(body["website"])
            if not out["website"]:
                raise HTTPException(400, "Please check the website address")
    return out


def _validate_admin_write(name: str, d: dict):
    if name == "sponsors" and d.get("start_date") and d.get("expires_at") and _parse_dt(d["start_date"]) > _parse_dt(d["expires_at"]):
        raise HTTPException(400, "The end date is before the start date")
    if name == "events":
        try:
            validate_event_pricing(d)
        except ValueError as e:
            raise HTTPException(400, str(e))
    if name == "sponsorship-plans":
        if (d.get("perk_kind") or "none") not in ("none", "free", "member", "percent", "fixed"):
            raise HTTPException(400, "Choose a valid ticket perk")
        if (d.get("perk_kind") == "percent") and not (0 <= float(d.get("perk_value") or 0) <= 100):
            raise HTTPException(400, "A percentage perk must be between 0 and 100")


async def reload_plan_rules():
    load_plan_rules(await db.membership_plans.find().to_list(200))


async def _after_admin_write(name: str):
    if name == "membership-plans":
        await reload_plan_rules()
    if name == "businesses":
        await ensure_slugs()
    if name in ("magazine-issues", "magazine-articles"):
        await ensure_magazine_slugs()


for name, cls in COLLECTIONS.items():
    register_admin_crud(name, cls, COLL_NAMES[name])


@admin.post("/sponsors/order")
async def order_sponsors(body: dict):
    """New order for the sponsors of one tier."""
    for i, id_ in enumerate([x for x in body.get("ids") or [] if isinstance(x, str)][:500]):
        await db.sponsors.update_one({"id": id_}, {"$set": {"order": (i + 1) * 10}})
    return {"ok": True}


# Admin read-only inbox-style endpoints
INBOX_COLLECTIONS = {
    "membership-applications": "membership_applications",
    "subscribers": "subscribers",
    "contact-messages": "contact_messages",
    "donations": "donations",
    "sponsorship-inquiries": "sponsorship_inquiries",
    "event-registrations": "event_registrations",
    "magazine-submissions": "magazine_submissions",
}


def register_inbox(name: str, coll: str):
    @admin.get(f"/{name}", name=f"admin_inbox_{name}")
    async def list_inbox(request: Request):
        f = {}
        if coll == "event_registrations":
            allowed = await allowed_event_ids(request.state.admin_user)
            if allowed is not None:
                f["event_id"] = {"$in": list(allowed)}
        return _strip(await db[coll].find(f).sort("created_at", -1).to_list(2000))

    @admin.delete(f"/{name}/{{id}}", name=f"admin_del_inbox_{name}")
    async def delete_one(id: str):
        r = await db[coll].delete_one({"id": id})
        return {"ok": True, "deleted": r.deleted_count}


for name, coll in INBOX_COLLECTIONS.items():
    register_inbox(name, coll)


# ===================== Admin Members =====================
@admin.get("/members")
async def admin_list_members(status: Optional[str] = None):
    f = {}
    if status and status != "all":
        f["membership.status"] = status
    items = await db.members.find(f).sort("created_at", -1).to_list(5000)
    return [_public_member(m) for m in items]


@admin.get("/members/{id}")
async def admin_get_member(id: str):
    m = await db.members.find_one({"id": id})
    if not m:
        raise HTTPException(404, "Not found")
    return _public_member(m)


@admin.post("/members/{id}/approve")
async def admin_approve_member(id: str, username: str = Depends(require_admin)):
    m = await db.members.find_one({"id": id})
    if not m:
        raise HTTPException(404, "Not found")
    now = datetime.utcnow()
    mem = m.get("membership") or {}
    term = compute_term(mem.get("plan"), mem.get("tier"), now, kind=mem.get("term_kind") or "new",
                        current_end=parse_dt(mem.get("purchase_base_end")))
    await log_history(id, "approve", username, previous_end=parse_dt(mem.get("end_date")), new_end=term["end_date"])
    await db.members.update_one({"id": id}, {"$set": {
        "membership.status": "active",
        "membership.start_date": now,
        "membership.end_date": term["end_date"],
        "membership.lifetime": term["lifetime"],
        "membership.approved_at": now,
        "membership.approved_by": username,
        "membership.rejection_reason": None,
        "updated_at": now,
    }})
    return {"ok": True}


@admin.post("/members/{id}/reject")
async def admin_reject_member(id: str, body: MemberRejectRequest):
    await db.members.update_one({"id": id}, {"$set": {
        "membership.status": "rejected",
        "membership.rejection_reason": body.reason or "",
        "updated_at": datetime.utcnow(),
    }})
    return {"ok": True}


PAYMENT_STATUSES = ("pending", "awaiting_check", "paid", "failed", "refunded")


@admin.post("/members/{id}/mark-paid")
async def admin_mark_paid(id: str, request: Request, paid: bool = True, status: Optional[str] = None):
    status = status or ("paid" if paid else "pending")
    if status not in PAYMENT_STATUSES:
        raise HTTPException(400, "Invalid status")
    m = await db.members.find_one({"id": id})
    if not m:
        raise HTTPException(404, "Not found")
    await apply_payment_status(m, status, request.state.admin_user["username"])
    return {"ok": True}


@admin.post("/members/{id}/lifetime")
async def admin_set_lifetime(id: str, request: Request, lifetime: bool = True):
    """Grant (or remove) a legacy lifetime membership. Lifetime members never expire."""
    m = await db.members.find_one({"id": id})
    if not m:
        raise HTTPException(404, "Not found")
    now = datetime.utcnow()
    if lifetime:
        update = {"membership.plan": LIFETIME_PLAN, "membership.tier": None, "membership.lifetime": True,
                  "membership.status": "active", "membership.end_date": None,
                  "membership.start_date": (m.get("membership") or {}).get("start_date") or now,
                  "membership.payment_received": True, "membership.payment_status": "paid"}
    else:
        update = {"membership.lifetime": False, "membership.plan": "regular", "membership.tier": "individual",
                  "membership.end_date": add_months(now, 12)}
    await db.members.update_one({"id": id}, {"$set": {**update, "updated_at": now}})
    await log_history(id, "override", request.state.admin_user["username"],
                      previous_end=parse_dt((m.get("membership") or {}).get("end_date")),
                      new_end=update["membership.end_date"],
                      reason="Granted legacy lifetime membership" if lifetime else "Removed lifetime status")
    return _public_member(await db.members.find_one({"id": id}))


@admin.get("/site-settings")
async def admin_get_site_settings():
    s = await db.site_settings.find_one({"id": "main"})
    if not s:
        default = SiteSettings().model_dump()
        await db.site_settings.insert_one(default)
        s = default
    s.pop("_id", None)
    return s


@admin.put("/site-settings")
async def admin_update_site_settings(body: SiteSettingsUpdate):
    update = {k: v for k, v in body.model_dump().items() if v is not None}
    update["updated_at"] = datetime.utcnow()
    await db.site_settings.update_one({"id": "main"}, {"$set": update}, upsert=True)
    s = await db.site_settings.find_one({"id": "main"})
    s.pop("_id", None)
    return s


@admin.get("/ticket-orders")
async def admin_list_ticket_orders(request: Request, event_id: Optional[str] = None, status: Optional[str] = None):
    f = {}
    if event_id: f["event_id"] = event_id
    if status: f["payment_status"] = status
    allowed = await allowed_event_ids(request.state.admin_user)
    if allowed is not None:
        f["event_id"] = {"$in": [event_id] if event_id in allowed else []} if event_id else {"$in": list(allowed)}
    return _strip(await db.ticket_orders.find(f).sort("created_at", -1).to_list(2000))


@admin.post("/ticket-orders/{order_id}/mark-paid")
async def admin_mark_order_paid(order_id: str, request: Request, status: str = "paid"):
    if status not in PAYMENT_STATUSES:
        raise HTTPException(400, "Invalid status")
    order = await db.ticket_orders.find_one({"id": order_id})
    if not order:
        raise HTTPException(404, "Order not found")
    # Paid orders also activate any membership bought in the same checkout (once)
    await apply_order_payment(order, status, _admin_name(request))
    if status != order.get("payment_status"):
        await audit(_admin_name(request), "ticket_order", order_id, "payment_status",
                    before={"payment_status": order.get("payment_status")}, after={"payment_status": status})
    return {"ok": True}


@admin.delete("/ticket-orders/{order_id}")
async def admin_delete_ticket_order(order_id: str):
    # Decrement sold counters when deleting
    order = await db.ticket_orders.find_one({"id": order_id})
    if order:
        event = await db.events.find_one({"id": order["event_id"]})
        if event and event.get("ticket_types"):
            updated = []
            for t in event["ticket_types"]:
                nt = dict(t)
                refund_qty = sum(i["quantity"] for i in order.get("items", []) if i["ticket_type_id"] == t["id"])
                nt["quantity_sold"] = max(0, int(t.get("quantity_sold") or 0) - refund_qty)
                updated.append(nt)
            await db.events.update_one({"id": order["event_id"]}, {"$set": {"ticket_types": updated}})
    await db.ticket_orders.delete_one({"id": order_id})
    return {"ok": True}


@admin.delete("/members/{id}")
async def admin_delete_member(id: str):
    r = await db.members.delete_one({"id": id})
    return {"ok": True, "deleted": r.deleted_count}


# Legacy membership-applications approval (for anonymous submissions)
@admin.post("/membership-applications/{id}/approve")
async def approve_membership_app(id: str):
    await db.membership_applications.update_one({"id": id}, {"$set": {"status": "approved"}})
    return {"ok": True}


@admin.post("/membership-applications/{id}/reject")
async def reject_membership_app(id: str):
    await db.membership_applications.update_one({"id": id}, {"$set": {"status": "rejected"}})
    return {"ok": True}


# Dashboard stats
@admin.get("/stats")
async def stats():
    sold = await db.ticket_orders.aggregate([{"$match": {"payment_status": "paid"}}, {"$unwind": "$tickets"}, {"$count": "n"}]).to_list(1)
    return {
        "ticket_orders": await db.ticket_orders.count_documents({}),
        "tickets_sold": sold[0]["n"] if sold else 0,
        "members": await db.members.count_documents({}),
        "members_active": await db.members.count_documents({"membership.status": "active"}),
        "members_pending": await db.members.count_documents({"membership.status": "pending"}),
        "applications": await db.membership_applications.count_documents({}),
        "subscribers": await db.subscribers.count_documents({}),
        "donations": await db.donations.count_documents({}),
        "contact": await db.contact_messages.count_documents({}),
        "events": await db.events.count_documents({}),
        "news": await db.news.count_documents({}),
        "gallery": await db.gallery.count_documents({}),
        "sponsors": await db.sponsors.count_documents({}),
        "classifieds_pending": await db.classifieds.count_documents({"status": "pending"}),
        "registrations": await db.event_registrations.count_documents({}),
        "sponsorship_inquiries": await db.sponsorship_inquiries.count_documents({}),
        "family_pending": await db.family_members.count_documents({"status": "pending"}),
        "sponsorships_pending": await db.sponsorships.count_documents({"status": "pending"}),
        "sponsorships_active": await db.sponsorships.count_documents({"status": "active"}),
        "businesses_pending": await db.businesses.count_documents({"status": "pending"}),
    }


# ===================== App wiring =====================
app.include_router(family_member_router)
app.include_router(tickets_public_router)
app.include_router(family_admin_router)
app.include_router(admin_security_router)
app.include_router(admin_users_router)
app.include_router(password_links_router)
app.include_router(site_pages_router)
app.include_router(sponsorships_public_router)
app.include_router(sponsorships_admin_router)
app.include_router(reports_router)
app.include_router(community_public_router)
app.include_router(classifieds_router)
app.include_router(classifieds_admin_router)
app.include_router(magazine_actions_router)
app.include_router(magazine_actions_admin_router)
app.include_router(pages_router)
app.include_router(page_admin_router)
app.include_router(gallery_router)
app.include_router(gallery_admin_router)
app.include_router(old_site_router)
app.include_router(awards_router)
app.include_router(magazine_router)
app.include_router(community_admin_router)
app.include_router(membership_public_router)
app.include_router(membership_admin_router)
app.include_router(payments_public_router)
app.include_router(payments_admin_router)
app.include_router(checkout_public_router)
app.include_router(checkout_admin_router)
app.include_router(api)
app.include_router(admin)

# Only the club's own sites may call the API from a browser. Add more with CORS_ORIGINS (comma-separated).
DEFAULT_ORIGINS = [
    "https://india-club-self.vercel.app",
    "https://indiaclubdayton.org",
    "https://www.indiaclubdayton.org",
]
# "*" (allow every site) is ignored on purpose: it would undo this restriction.
CORS_ORIGINS = DEFAULT_ORIGINS + [o.strip().rstrip("/") for o in os.environ.get("CORS_ORIGINS", "").split(",")
                                  if o.strip() and o.strip() != "*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    # Vercel preview deployments of this project, plus local development
    allow_origin_regex=r"https://india-club-self(-[a-z0-9-]+)?\.vercel\.app|http://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return response

logging.basicConfig(level=logging.INFO)


async def run_expiry_checks() -> dict:
    """Expire memberships and sponsorships whose end date has passed (lifetime never expires)."""
    now = datetime.utcnow()
    due = await db.members.find({"membership.status": "active", "membership.lifetime": {"$ne": True},
                                 "membership.end_date": {"$lt": now}}).to_list(5000)
    for m in due:
        await db.members.update_one({"id": m["id"]}, {"$set": {"membership.status": "expired", "updated_at": now}})
        await log_history(m["id"], "expire", "system", previous_end=m["membership"].get("end_date"),
                          new_end=m["membership"].get("end_date"))
    s = await expire_sponsorships(now)
    if due or s:
        logging.info(f"[expiry] expired {len(due)} memberships, {s} sponsorships")
    return {"members": len(due), "sponsorships": s}


async def _expiry_loop():
    while True:
        try:
            await run_expiry_checks()
        except Exception as e:
            logging.warning(f"[expiry] check failed: {e}")
        await asyncio.sleep(6 * 3600)


async def run_migrations():
    """Idempotent data updates for requirement changes."""
    for p in await db.membership_plans.find({"tiers.slug": "student"}).to_list(50):
        tiers = [dict(t, name="Student") if t.get("slug") == "student" and t.get("name") == "Youth" else t
                 for t in p["tiers"]]
        await db.membership_plans.update_one({"id": p["id"]}, {"$set": {"tiers": tiers}})
    if not await db.membership_plans.find_one({"slug": LIFETIME_PLAN}):
        await db.membership_plans.insert_one(MembershipPlan(
            slug=LIFETIME_PLAN, name="Lifetime (legacy)", price=0, period="legacy",
            description="Existing lifetime memberships. No longer sold; granted by an admin only.",
            hidden=True, order=99,
        ).model_dump())
    await seed_sponsorship_plans()
    await migrate_settings_promotion()
    if not await db.membership_plans.find_one({"slug": FREE_PLAN}):
        await db.membership_plans.insert_one(MembershipPlan(
            slug=FREE_PLAN, name="Free Membership", price=0, period="always free",
            description="Stay connected with the India Club community at no cost.",
            benefits=["Participation in select India Club Events", "Free India Club Vibrant Dayton eNewsletter",
                      "Browse classifieds and contact sellers"],
            order=0,
        ).model_dump())

    # Rule settings (covers family / member pricing / years) become editable per plan and tier
    for p in await db.membership_plans.find().to_list(200):
        changes = {}
        tiers = p.get("tiers") or []
        new_tiers = []
        for t in tiers:
            nt = dict(t)
            for k, v in default_settings(p.get("slug"), t.get("slug")).items():
                if nt.get(k) is None:
                    nt[k] = v
            new_tiers.append(nt)
        if new_tiers != tiers:
            changes["tiers"] = new_tiers
        for k, v in default_settings(p.get("slug"), None).items():
            if p.get(k) is None:
                changes[k] = v
        if changes:
            await db.membership_plans.update_one({"id": p["id"]}, {"$set": changes})

    # One sample record from each part of the old Joomla site
    await seed_legacy_samples()
    await ensure_slugs()
    await ensure_magazine_slugs()
    await ensure_classifieds()
    await apply_december_feedback()
    await apply_december_highlights()
    await ensure_hall_of_honor()
    await load_custom_roles()


_bg_tasks = []


@app.on_event("startup")
async def on_startup():
    # Never let a database problem crash the boot: a crash loop makes Render hang every request
    # with no response. Log clearly instead, and keep serving (DB endpoints will return errors).
    try:
        await asyncio.wait_for(seed_if_empty(), timeout=90)
        await asyncio.wait_for(run_migrations(), timeout=90)
        await reload_plan_rules()
    except Exception as e:
        logging.error(
            f"[startup] database setup failed ({type(e).__name__}: {e}). Check MONGO_URL, that the Atlas "
            "cluster isn't paused, and that Atlas Network Access allows Render (0.0.0.0/0)."
        )
    if os.environ.get("DISABLE_BACKGROUND_JOBS") != "1":
        _bg_tasks.append(asyncio.create_task(_expiry_loop()))
        _bg_tasks.append(asyncio.create_task(reconcile_loop()))
    logging.info("ICGD API started + seed verified")


@app.on_event("shutdown")
async def on_shutdown():
    for t in _bg_tasks:
        t.cancel()
