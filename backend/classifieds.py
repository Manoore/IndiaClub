"""Community classifieds: member listings, review queue, featured strip and paid extras.

Rules (ICGD classifieds requirements, Dec 2026):
- Listings are for signed-in accounts, free or paid. Contact details are given one at a time, when asked for.
- Two kinds of ad: regular (a single line) and enhanced ("rich": photo, description, website and member offer).
- What each account type gets free, what it pays, for how long, and the renewal price are set by admins
  (Classifieds > Pricing). Orders keep the price they were made at, so a change only affects later purchases.
- Paid ads are bought upfront; a featured slot is paid separately, at most 6 at a time.
- Every listing is reviewed before it goes live, and again after its owner edits it.
- A free ad is shown while its owner's membership covers it, and a paid ad until its paid time ends,
  so ads disappear on expiry and return on renewal without anyone touching them.

Stored statuses: draft, awaiting_payment, pending, live, closed, rejected, removed. "expired" and
"featured" are worked out from dates when a listing is read.
"""
import asyncio
import base64
import copy
import io
import re
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta
from typing import Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field

from admin_access import admin_guard
from audit import audit
from auth import require_member
from community import _url, _visible as visible_businesses, business_eligible
from database import db
from membership_rules import add_months, paid_member
from models import gen_id
from spam import spam_guard

public_router = APIRouter(prefix="/api")
admin_router = APIRouter(prefix="/api/admin", dependencies=[Depends(admin_guard)])

AREAS = ["Dayton", "Centerville", "Beavercreek", "Kettering", "Springboro", "Oakwood", "Online / anywhere"]
FEATURE_DAYS, FEATURE_SLOTS = 30, 6
MONTH_CHOICES = (1, 3, 6, 12)
ACCOUNT_TYPES = {"free": "Free Account", "student": "Student", "individual": "Individual", "family": "Family", "business": "Business",
                 "silver": "Silver", "gold": "Gold", "lifetime": "Lifetime", "honorary": "Honorary"}


def _default_type(key: str) -> dict:
    business = key == "business"
    return {"regular_price": 10.0, "regular_renewal": 10.0, "enhanced_price": 25.0 if business else None,
            "enhanced_renewal": 25.0 if business else None,
            "free_regular": 0 if key == "free" or business else 1, "free_enhanced": 1 if business else 0}


# Used until an admin saves Classifieds > Pricing. A price of None means that ad isn't offered to that account type.
_pricing = {"period_months": 1, "allowance_period": "current", "feature_price": 50.0, "feature_days": FEATURE_DAYS,
            "types": {k: _default_type(k) for k in ACCOUNT_TYPES}}
REPORTS_TO_HIDE = 3
MAX_PHOTO_BYTES = 5 * 1024 * 1024
REJECT_REASONS = ["Wrong category", "Missing details", "Not allowed", "Duplicate"]
REPORT_REASONS = ["Not allowed or offensive", "Scam or misleading", "Already sold or filled", "Wrong category", "Other"]
NOT_ALLOWED = [
    "Weapons, ammunition or explosives",
    "Alcohol, tobacco or drugs, including medicines and prescriptions",
    "Sexual or pornographic content",
    "Political or religious campaigning",
    "Derogatory, hateful or inflammatory content about any person or group",
    "Anything illegal, misleading or a scam, including pyramid schemes",
]
USES_ALLOWANCE = ("pending", "live")

# key, full name, chip label, icon
DEFAULT_CATEGORIES = [
    ("housing", "Housing and roommates", "Housing", "Home"),
    ("for-sale", "For sale", "For sale", "ShoppingBag"),
    ("free", "Free and giveaway", "Free", "Gift"),
    ("services", "Services", "Services", "Wrench"),
    ("classes", "Classes and tutoring", "Classes", "GraduationCap"),
    ("jobs", "Jobs and internships", "Jobs", "Briefcase"),
    ("rides", "Rides and travel", "Rides", "Car"),
    ("wanted", "Wanted", "Wanted", "Search"),
    ("lost-found", "Lost and found", "Lost & found", "HelpCircle"),
]
OLD_CATEGORIES = {"education": "classes", "housing": "housing", "vehicles": "for-sale", "services": "services",
                  "for sale": "for-sale", "jobs": "jobs"}


# ===================== Helpers =====================
def _clean(d: dict) -> dict:
    return {k: v for k, v in d.items() if k != "_id"}


def _now() -> datetime:
    return datetime.utcnow()


async def categories(include_hidden: bool = False) -> List[dict]:
    items = [_clean(c) async for c in db.classified_categories.find({}).sort("order", 1)]
    return items if include_hidden else [c for c in items if not c.get("hidden")]


async def pricing() -> dict:
    """Current prices and allowances, refreshed from the database."""
    saved = await db.classified_pricing.find_one({"id": "main"}) or {}
    for k in ("period_months", "allowance_period", "feature_price", "feature_days"):
        if saved.get(k) is not None:
            _pricing[k] = saved[k]
    for k, row in (saved.get("types") or {}).items():
        if k in ACCOUNT_TYPES:
            _pricing["types"][k] = {**_default_type(k), **row}
    return _pricing


def month_choices(p: dict) -> List[int]:
    return [m for m in MONTH_CHOICES if m % p["period_months"] == 0]


def account_type(m: Optional[dict]) -> str:
    """Which row of the price table applies. No membership, or one that ended, counts as a free account."""
    mem = (m or {}).get("membership") or {}
    # Past the end date counts as expired even before the background job updates the record
    ended = not mem.get("lifetime") and isinstance(mem.get("end_date"), datetime) and mem["end_date"] < _now()
    if ended or not paid_member(mem):
        return "free"
    if mem.get("lifetime"):
        return "lifetime"
    return next((k for k in (mem.get("tier"), mem.get("plan")) if k in ACCOUNT_TYPES and k != "free"), "individual")


def _rates(p: dict, m: Optional[dict], fmt: str) -> tuple:
    """(price, renewal price) per period; None when this ad isn't sold to this account type."""
    row, kind = p["types"][account_type(m)], "enhanced" if fmt == "rich" else "regular"
    price = row[f"{kind}_price"]
    return price, (row[f"{kind}_renewal"] if row[f"{kind}_renewal"] is not None else price)


def _has_contact(text: str) -> bool:
    return bool(re.search(r"[^\s@]+@[^\s@]+\.[^\s@]+", text or "")) or len(re.sub(r"\D", "", text or "")) >= 7


def owner_ok(c: dict, owner: Optional[dict]) -> bool:
    """The owner's membership still entitles them to this kind of listing."""
    if not c.get("member_id"):
        return True  # club notices and listings an admin added
    if c.get("extra"):
        return True  # bought: shown for the time paid, whatever the membership does
    kind = account_type(owner)
    row = _pricing["types"][kind]
    if c.get("format") == "rich":
        return row["free_enhanced"] > 0 or (kind != "free" and business_eligible(owner))
    return kind != "free" or row["free_regular"] > 0


def state_of(c: dict, owner: Optional[dict], now: datetime) -> str:
    """The status people see: stored status, plus expired / featured worked out from dates."""
    s = c.get("status")
    if s != "live":
        return s
    if not owner_ok(c, owner) or (c.get("extra") and not (c.get("paid_until") and c["paid_until"] > now)):
        return "expired"
    if c.get("featured_from") and c["featured_from"] <= now < (c.get("featured_until") or now):
        return "featured"
    return "live"


def expires_at(c: dict, owner: Optional[dict]) -> Optional[datetime]:
    ends = []
    mem = (owner or {}).get("membership") or {}
    if c.get("member_id") and not c.get("extra") and account_type(owner) != "free" and not mem.get("lifetime") and isinstance(mem.get("end_date"), datetime):
        ends.append(mem["end_date"])
    if c.get("extra") and c.get("paid_until"):
        ends.append(c["paid_until"])
    return min(ends) if ends else None


async def _owners(items: List[dict]) -> dict:
    ids = list({c["member_id"] for c in items if c.get("member_id")})
    return {m["id"]: m async for m in db.members.find({"id": {"$in": ids}}, {"password_hash": 0})} if ids else {}


async def _businesses(items: List[dict]) -> dict:
    """Directory entry for each Business listing's owner."""
    ids = list({c["member_id"] for c in items if c.get("member_id") and c.get("format") == "rich"})
    if not ids:
        return {}
    found = await db.businesses.find({"member_id": {"$in": ids}, "status": "approved"}).to_list(1000)
    return {b["member_id"]: {"name": b.get("name"), "slug": b.get("slug")} for b in await visible_businesses(found)}


def _public(c: dict, state: str, cats: dict, biz: dict) -> dict:
    cat = cats.get(c.get("category")) or {}
    return {
        **{k: c.get(k) for k in ("id", "title", "category", "location", "price", "description", "image_url", "thumb_url",
                                 "website", "member_offer", "cta_label")},
        "format": c.get("format") or "single",
        "category_label": cat.get("short") or cat.get("name") or c.get("category"),
        "poster": "club" if c.get("poster") == "club" else "business" if c.get("format") == "rich" and c.get("member_id") else "member",
        "verified": bool(c.get("member_id")),
        "business": biz.get(c.get("member_id")),
        "featured": state == "featured",
        "has_contact": bool(c.get("contact")),
        "created_at": c.get("posted_at") or c.get("created_at"),
    }


async def _live(f: Optional[dict] = None) -> List[tuple]:
    """(listing, state) for everything the public may see, newest first."""
    await pricing()
    items = await db.classifieds.find({"status": "live", **(f or {})}).to_list(2000)
    owners, now = await _owners(items), _now()
    out = []
    for c in items:
        if len(c.get("reports") or []) >= REPORTS_TO_HIDE:
            continue
        s = state_of(c, owners.get(c.get("member_id")), now)
        if s in ("live", "featured"):
            out.append((c, s))
    out.sort(key=lambda x: x[0].get("posted_at") or x[0].get("created_at") or now, reverse=True)
    return out


# ===================== Featured slots =====================
async def _slots(exclude: Optional[str] = None) -> List[tuple]:
    now = _now()
    return [(c["featured_from"], c["featured_until"]) async for c in
            db.classifieds.find({"status": {"$in": ["live", "pending"]}, "featured_until": {"$gt": now}, "id": {"$ne": exclude}}) if c.get("featured_from")]


def slot_free(slots: List[tuple], start: datetime, end: datetime) -> bool:
    """Fewer than FEATURE_SLOTS others at every moment between start and end."""
    moments = [start] + [s for s, _ in slots if start < s < end]
    return all(sum(1 for s, e in slots if s <= t < e) < FEATURE_SLOTS for t in moments)


def next_free_start(slots: List[tuple], now: datetime, days: int = FEATURE_DAYS) -> datetime:
    for start in sorted([now] + [e for _, e in slots if e > now]):
        if slot_free(slots, start, start + timedelta(days=days)):
            return start
    return now


async def _use_feature_credit(c: dict):
    """Turn paid featured days into real dates once the listing is live."""
    days = int(c.get("feature_credit") or 0)
    if days <= 0 or c.get("status") != "live":
        return
    now = _now()
    if c.get("featured_until") and c["featured_until"] > now:
        start = c["featured_from"]
        end = c["featured_until"] + timedelta(days=days)
        slots = await _slots(c["id"])
        if not slot_free(slots, start, end):
            return  # stays as credit until the strip has room again
    else:
        start = next_free_start(await _slots(c["id"]), now, days)
        end = start + timedelta(days=days)
    await db.classifieds.update_one({"id": c["id"], "feature_credit": days},
                                    {"$set": {"featured_from": start, "featured_until": end, "feature_credit": 0}})


# ===================== Paid extras =====================
async def _open_order(c: dict, member: dict, *, months: int = 0, feature: bool = False, renew: bool = False) -> Optional[dict]:
    """An unpaid order for the chosen extras. Payment is applied by apply_order_status."""
    lines, p = [], await pricing()
    if months:
        price, renewal = _rates(p, member, c["format"])
        rate = renewal if renew else price
        if rate is None:
            raise HTTPException(400, "This kind of ad isn't available for your account type")
        what = ("Enhanced ad with photo" if c["format"] == "rich" else "Regular ad") + (" renewal" if renew else "")
        lines.append([f"{what}: {months} month{'s' if months != 1 else ''}", round(rate * months / p["period_months"], 2)])
    if feature:
        lines.append([f"Featured listing: {p['feature_days']} days", p["feature_price"]])
    amount = round(sum(l[1] for l in lines), 2)
    if not lines:
        await db.classified_orders.update_many({"listing_id": c["id"], "payment_status": "pending"}, {"$set": {"payment_status": "cancelled"}})
        return None
    from payments import configured
    if not configured():
        raise HTTPException(503, "Card payments aren't available right now, so paid extras can't be bought. Your free listing isn't affected.")
    same = await db.classified_orders.find_one({"listing_id": c["id"], "months": months, "feature": feature,
                                                "format": c["format"], "amount": amount, "payment_status": "pending"})
    if same:
        return same
    # A changed choice replaces the earlier unpaid one
    await db.classified_orders.update_many({"listing_id": c["id"], "payment_status": "pending"}, {"$set": {"payment_status": "cancelled"}})
    o = {"id": gen_id(), "listing_id": c["id"], "listing_title": c["title"], "format": c["format"], "member_id": member["id"],
         "email": member.get("email"), "name": f"{member.get('first_name', '')} {member.get('last_name', '')}".strip(),
         "months": months, "feature": feature, "lines": lines, "amount": amount, "feature_days": p["feature_days"],
         "account_type": account_type(member),
         "payment_status": "pending", "payment_method": "stripe", "created_at": _now()}
    await db.classified_orders.insert_one(dict(o))
    return o


async def apply_order_status(order: dict, status: str, actor: str = "stripe"):
    """Called by payments. Each paid order is granted once, and taken back once if refunded."""
    now = _now()
    if status == "paid":
        r = await db.classified_orders.update_one({"id": order["id"], "payment_status": {"$nin": ["paid", "refunded"]}},
                                                  {"$set": {"payment_status": "paid", "paid_at": now}})
        if not r.modified_count:
            return
        inc = {}
        if order.get("months"):
            inc["months_credit"] = int(order["months"])
        if order.get("feature"):
            inc["feature_credit"] = int(order.get("feature_days") or FEATURE_DAYS)
        await db.classifieds.update_one({"id": order["listing_id"]}, {"$inc": inc, **({"$set": {"extra": True}} if order.get("months") else {})})
        await db.classifieds.update_one({"id": order["listing_id"], "status": "awaiting_payment"},
                                        {"$set": {"status": "pending", "submitted_at": now}})
        await _use_credits(order["listing_id"])
        await audit(actor, "classified", order["listing_id"], "extras_paid", note=f"{order['listing_title']}: ${order['amount']:.2f}")
        return
    if status == "refunded":
        r = await db.classified_orders.update_one({"id": order["id"], "payment_status": "paid"}, {"$set": {"payment_status": "refunded"}})
        if not r.modified_count:
            return
        c = await db.classifieds.find_one({"id": order["listing_id"]}) or {}
        upd = {}
        if order.get("months"):
            left = int(c.get("months_credit") or 0) - int(order["months"])
            if left >= 0:
                upd["months_credit"] = left
            elif c.get("paid_until"):
                upd.update(months_credit=0, paid_until=max(now, add_months(c["paid_until"], left)))
        if order.get("feature"):
            days = int(order.get("feature_days") or FEATURE_DAYS)
            if int(c.get("feature_credit") or 0) >= days:
                upd["feature_credit"] = int(c["feature_credit"]) - days
            elif c.get("featured_until"):
                upd["featured_until"] = max(now, c["featured_until"] - timedelta(days=days))
        if upd:
            await db.classifieds.update_one({"id": order["listing_id"]}, {"$set": upd})
        await audit(actor, "classified", order["listing_id"], "extras_refunded", note=f"{order['listing_title']}: ${order['amount']:.2f}")
        return
    await db.classified_orders.update_one({"id": order["id"], "payment_status": {"$nin": ["paid", "refunded"]}},
                                          {"$set": {"payment_status": status}})


async def _use_credits(listing_id: str):
    """Paid months and featured days start counting when the listing is live, not while it waits for review."""
    c = await db.classifieds.find_one({"id": listing_id})
    if not c or c.get("status") != "live":
        return
    months = int(c.get("months_credit") or 0)
    if months > 0:
        base = max(_now(), c.get("paid_until") or _now())
        await db.classifieds.update_one({"id": listing_id, "months_credit": months},
                                        {"$set": {"paid_until": add_months(base, months), "months_credit": 0}})
    await _use_feature_credit(await db.classifieds.find_one({"id": listing_id}))


# ===================== Public =====================
@public_router.get("/classifieds")
async def list_classifieds(_: str = Depends(require_member)):
    live = await _live()
    cats = {c["key"]: c for c in await categories(True)}
    biz = await _businesses([c for c, _ in live])
    return [_public(c, s, cats, biz) for c, s in live]


@public_router.get("/classifieds/options")
async def classified_options():
    now, p = _now(), await pricing()
    start = next_free_start(await _slots(), now, p["feature_days"])
    return {
        "categories": await categories(), "areas": AREAS,
        "prices": {"feature": p["feature_price"], "feature_days": p["feature_days"]}, "period_months": p["period_months"],
        "allowance_period": p["allowance_period"], "months": month_choices(p),
        "types": [{"key": k, "name": n, **p["types"][k]} for k, n in ACCOUNT_TYPES.items()], "not_allowed": NOT_ALLOWED, "report_reasons": REPORT_REASONS,
        "next_feature_start": None if start <= now else start,
    }


async def _visible_one(cid: str) -> tuple:
    found = await _live({"id": cid})
    if not found:
        raise HTTPException(404, "This listing is no longer available")
    return found[0]


@public_router.get("/classifieds/{cid}")
async def get_classified(cid: str, _: str = Depends(require_member)):
    c, s = await _visible_one(cid)
    cats = {x["key"]: x for x in await categories(True)}
    out = _public(c, s, cats, await _businesses([c]))
    out["category_name"] = (cats.get(c.get("category")) or {}).get("name") or out["category_label"]
    return out


_reveals = defaultdict(deque)
REVEALS_PER_HOUR = 40


@public_router.post("/classifieds/{cid}/contact")
async def show_contact(cid: str, member_id: str = Depends(require_member)):
    """Contact details, only to a signed-in account that asks (and not in bulk)."""
    c, _ = await _visible_one(cid)
    q, now = _reveals[member_id], time.monotonic()
    while q and now - q[0] > 3600:
        q.popleft()
    if len(q) >= REVEALS_PER_HOUR:
        raise HTTPException(429, "You've opened a lot of contacts in the last hour. Please try again later.")
    q.append(now)
    if c.get("member_id") != member_id:
        await db.classifieds.update_one({"id": cid}, {"$inc": {"contact_clicks": 1}})
    return {"contact": c.get("contact") or ""}


class TrackIn(BaseModel):
    event: str


@public_router.post("/classifieds/{cid}/track", dependencies=[Depends(spam_guard)])
async def track(cid: str, body: TrackIn, _: str = Depends(require_member)):
    field = {"view": "views", "share": "shares"}.get(body.event)
    if not field:
        raise HTTPException(400, "Unknown event")
    await db.classifieds.update_one({"id": cid, "status": "live"}, {"$inc": {field: 1}})
    return {"ok": True}


class ReportIn(BaseModel):
    reason: str
    note: str = Field(default="", max_length=500)


@public_router.post("/classifieds/{cid}/report", dependencies=[Depends(spam_guard)])
async def report(cid: str, body: ReportIn, member_id: str = Depends(require_member)):
    await _visible_one(cid)
    if body.reason not in REPORT_REASONS:
        raise HTTPException(400, "Choose a reason")
    # One report per account, so one person can't hide a listing alone
    await db.classifieds.update_one({"id": cid, "reports.member_id": {"$ne": member_id}}, {"$push": {"reports": {
        "member_id": member_id, "reason": body.reason, "note": body.note.strip(), "at": _now()}}})
    return {"ok": True}


# ===================== The member's own listings =====================
class ListingIn(BaseModel):
    format: str = "single"
    title: str = Field(default="", max_length=80)
    category: str = ""
    location: str = ""
    price: str = Field(default="", max_length=40)
    contact: str = Field(default="", max_length=150)
    description: str = Field(default="", max_length=1000)
    image_url: str = ""
    website: str = Field(default="", max_length=300)
    member_offer: str = Field(default="", max_length=80)
    action: str = "submit"  # draft | submit
    rules_ok: bool = False
    feature: bool = False
    extra_months: int = 0


async def _member(member_id: str) -> dict:
    m = await db.members.find_one({"id": member_id})
    if not m:
        raise HTTPException(401, "Please sign in again")
    return m


async def _photo(url: str, member_id: Optional[str]) -> dict:
    """Only photos uploaded here can be used, and members only their own."""
    if not url:
        return {"image_url": "", "thumb_url": ""}
    m = re.fullmatch(r"/api/files/([\w-]+)", url)
    f = await db.files.find_one({"id": m.group(1)}, {"data_base64": 0}) if m else None
    if not f or (member_id and f.get("member_id") != member_id):
        raise HTTPException(400, "Please upload the photo again")
    return {"image_url": url, "thumb_url": f.get("thumb_url") or url}


async def _fields(body, member_id: Optional[str], complete: bool) -> dict:
    """Validated listing fields. A draft may be incomplete, but not invalid."""
    rich = body.format == "rich"
    if body.format not in ("single", "rich"):
        raise HTTPException(400, "Choose a listing type")
    d = {k: (getattr(body, k) or "").strip() for k in ("title", "category", "location", "price", "contact")}
    d["title"] = re.sub(r"\s+", " ", d["title"])
    d["format"] = body.format
    if d["category"] and d["category"] not in {c["key"] for c in await categories(include_hidden=member_id is None)}:
        raise HTTPException(400, "Choose a category from the list")
    if d["location"] and d["location"] not in AREAS:
        raise HTTPException(400, "Choose an area from the list")
    d.update(description="", image_url="", thumb_url="", website="", member_offer="")
    if rich:
        d["description"] = (body.description or "").strip()
        d["member_offer"] = (body.member_offer or "").strip()
        if re.search(r"https?://|www\.", d["description"], re.I):
            raise HTTPException(400, "Please take links out of the description. Use the Website box instead.")
        try:
            d["website"] = _url(body.website)
        except ValueError as e:
            raise HTTPException(400, str(e))
        d.update(await _photo(body.image_url, member_id))
    if complete:
        for key, label in (("title", "a title"), ("category", "a category"), ("location", "an area")):
            if not d[key]:
                raise HTTPException(400, f"Please add {label}")
        if not _has_contact(d["contact"]):
            raise HTTPException(400, "Please add a contact email or phone number")
        if rich and not d["description"]:
            raise HTTPException(400, "Please add a description")
    return d


async def _allowance(m: dict, exclude: Optional[str] = None) -> dict:
    """Free ads for this account type, used and left. An enhanced allowance can also be spent on a regular ad."""
    p = await pricing()
    row, bonus = p["types"][account_type(m)], int(m.get("classified_extra") or 0)
    total = {"single": row["free_regular"], "rich": row["free_enhanced"]}
    total["rich" if total["rich"] else "single"] += bonus
    used, counted = {"single": 0, "rich": 0}, set()
    if p["allowance_period"] == "year":
        async for u in db.classified_usage.find({"member_id": m["id"], "at": {"$gt": _now() - timedelta(days=365)}, "listing_id": {"$ne": exclude}}):
            used[u["format"]] += 1
            counted.add(u["listing_id"])
    async for c in db.classifieds.find({"member_id": m["id"], "extra": {"$ne": True}, "status": {"$in": list(USES_ALLOWANCE)}, "id": {"$ne": exclude}}):
        if c["id"] not in counted:
            used["rich" if c.get("format") == "rich" else "single"] += 1
    spill = max(0, used["single"] - total["single"])
    rich_left = max(0, total["rich"] - used["rich"] - spill)
    return {"total": sum(total.values()), "used": sum(used.values()),
            "left": {"rich": rich_left, "single": max(0, total["single"] - used["single"]) + rich_left}, "by_kind": total}


async def _may_post(m: dict, fmt: str) -> bool:
    """This account type gets this kind of ad free, or can buy it."""
    a = await _allowance(m)
    return bool(a["by_kind"]["rich"] or (fmt == "single" and a["by_kind"]["single"]) or _rates(_pricing, m, fmt)[0] is not None)


def _mine(c: dict, m: dict, orders: dict) -> dict:
    now = _now()
    o = orders.get(c["id"])
    return {
        **{k: v for k, v in _clean(c).items() if k not in ("reports", "member_id")},
        "state": state_of(c, m, now), "expires_at": expires_at(c, m),
        "under_review": c.get("status") == "live" and len(c.get("reports") or []) >= REPORTS_TO_HIDE,
        "views": c.get("views") or 0, "contact_clicks": c.get("contact_clicks") or 0, "shares": c.get("shares") or 0,
        "unpaid_order": {"id": o["id"], "amount": o["amount"], "lines": o["lines"]} if o else None,
    }


@public_router.get("/members/me/classifieds")
async def my_listings(member_id: str = Depends(require_member)):
    m = await _member(member_id)
    items = await db.classifieds.find({"member_id": member_id}).sort("created_at", -1).to_list(200)
    orders = {o["listing_id"]: o async for o in db.classified_orders.find({"member_id": member_id, "payment_status": {"$in": ["pending", "failed"]}})}
    mem, kind, allow = m.get("membership") or {}, account_type(m), await _allowance(m)
    single, rich = _rates(_pricing, m, "single"), _rates(_pricing, m, "rich")
    may = {f: await _may_post(m, f) for f in ("single", "rich")}
    return {
        "can_post": may["single"] or may["rich"], "business": may["rich"], "paid_member": kind != "free",
        "account_type": kind, "account_name": ACCOUNT_TYPES[kind],
        "allowance": {"total": allow["total"], "used": allow["used"]}, "free_left": allow["left"], "allowance_period": _pricing["allowance_period"],
        "prices": {"single": single[0], "single_renewal": single[1], "rich": rich[0], "rich_renewal": rich[1]}, "period_months": _pricing["period_months"],
        "tier": mem.get("tier"), "plan": mem.get("plan"), "valid_through": mem.get("end_date"), "lifetime": bool(mem.get("lifetime")),
        "email": m.get("email"),
        "listings": [_mine(c, m, orders) for c in items],
    }


async def _save(body: ListingIn, m: dict, before: Optional[dict]) -> dict:
    if not await _may_post(m, body.format):
        raise HTTPException(403, "Ads with a photo aren't available for your account type." if body.format == "rich"
                            else "Posting isn't available for your account type.")
    if body.action not in ("draft", "submit"):
        raise HTTPException(400, "Unknown action")
    submit = body.action == "submit"
    if submit and not body.rules_ok:
        raise HTTPException(400, "Please confirm that your listing follows the classifieds rules")
    if before and before["status"] == "removed":
        raise HTTPException(400, "This listing was removed by the club and can't be posted again.")
    if before and not submit and before["status"] not in ("draft", "rejected", "closed"):
        raise HTTPException(400, "Only a listing that isn't submitted can be saved as a draft")
    d = await _fields(body, m["id"], complete=submit)
    now = _now()
    c = {**(before or {"id": gen_id(), "member_id": m["id"], "poster": "member", "created_at": now, "extra": False}), **d}
    # Months already paid for on this listing keep covering it
    months, covered = 0, bool(c.get("extra") and (int(c.get("months_credit") or 0) > 0 or (c.get("paid_until") or now) > now))
    if covered and before.get("format") != c["format"]:
        raise HTTPException(400, "A paid listing keeps its type. Post a new listing to use the other type.")
    if submit and not covered:
        # An ad already on the board or in review keeps its free place; posting again uses a new one
        same_ad = bool(before and before["status"] in USES_ALLOWANCE and owner_ok(before, m))
        allow = await _allowance(m, c["id"] if same_ad else None)
        # ...even if an admin has lowered the number of free ads since
        if allow["left"][c["format"]] > 0 or (same_ad and not before.get("extra") and before.get("format") == c["format"]):
            c["extra"] = False  # there's room, so nobody is charged for an extra they don't need
        else:
            months = int(body.extra_months or 0)
            if _rates(_pricing, m, c["format"])[0] is None:
                raise HTTPException(400, "You've used your free ads, and this kind isn't sold to your account type")
            if months not in month_choices(_pricing):
                raise HTTPException(400, "Choose how many months to pay for" if not allow["total"] else
                                    "Your free ad is already used. Choose how many months to pay for, or mark your other ad as sold first.")
            c["extra"] = True
    feature = bool(submit and body.feature and not int(c.get("feature_credit") or 0)
                   and not (c.get("featured_until") and c["featured_until"] > now))
    order = await _open_order(c, m, months=months, feature=feature, renew=bool(before and before.get("extra") and before.get("paid_until"))) if submit else None
    if submit and not c.get("extra") and not (before and before["status"] in USES_ALLOWANCE):
        await db.classified_usage.insert_one({"id": gen_id(), "member_id": m["id"], "listing_id": c["id"], "format": c["format"], "at": now})
    c.update(status="draft" if not submit else "awaiting_payment" if months else "pending", updated_at=now,
             reject_reason=None, reject_note=None)
    if submit:
        c.update(submitted_at=now, rules_ok_at=now)
    await db.classifieds.update_one({"id": c["id"]}, {"$set": _clean(c)}, upsert=True)
    await audit(f"member:{m.get('email')}", "classified", c["id"], "submit" if submit else "save_draft", note=c["title"])
    return {"listing": _mine(c, m, {}), "order": {"id": order["id"], "amount": order["amount"]} if order else None}


async def _own(cid: str, member_id: str) -> dict:
    c = await db.classifieds.find_one({"id": cid, "member_id": member_id})
    if not c:
        raise HTTPException(404, "Listing not found")
    return c


@public_router.post("/members/me/classifieds", dependencies=[Depends(spam_guard)])
async def create_listing(body: ListingIn, member_id: str = Depends(require_member)):
    return await _save(body, await _member(member_id), None)


@public_router.put("/members/me/classifieds/{cid}", dependencies=[Depends(spam_guard)])
async def edit_listing(cid: str, body: ListingIn, member_id: str = Depends(require_member)):
    return await _save(body, await _member(member_id), await _own(cid, member_id))


@public_router.post("/members/me/classifieds/{cid}/close")
async def close_listing(cid: str, member_id: str = Depends(require_member)):
    """Sold / filled: off the board, and the free listing can be used again."""
    c = await _own(cid, member_id)
    if c["status"] not in ("live", "pending"):
        raise HTTPException(400, "Only a submitted listing can be closed")
    await db.classifieds.update_one({"id": cid}, {"$set": {"status": "closed", "closed_at": _now()}})
    return {"ok": True}


@public_router.delete("/members/me/classifieds/{cid}")
async def delete_listing(cid: str, member_id: str = Depends(require_member)):
    c = await _own(cid, member_id)
    if c["status"] not in ("draft", "rejected", "closed", "awaiting_payment"):
        raise HTTPException(400, "Mark the listing as sold or filled first")
    if int(c.get("months_credit") or 0) or int(c.get("feature_credit") or 0):
        raise HTTPException(400, "This listing has paid extras that haven't been used. Edit and resubmit it, or ask the club for a refund.")
    await db.classified_orders.update_many({"listing_id": cid, "payment_status": "pending"}, {"$set": {"payment_status": "cancelled"}})
    await db.classifieds.delete_one({"id": cid})
    return {"ok": True}


class ExtrasIn(BaseModel):
    feature: bool = False
    months: int = 0


@public_router.post("/members/me/classifieds/{cid}/extras")
async def buy_extras(cid: str, body: ExtrasIn, member_id: str = Depends(require_member)):
    """Feature a live listing, or add months to an extra one."""
    c, m = await _own(cid, member_id), await _member(member_id)
    if c["status"] != "live" or not owner_ok(c, m):
        raise HTTPException(400, "This is available once your listing is live")
    if body.months and (body.months not in month_choices(await pricing()) or not c.get("extra")):
        raise HTTPException(400, "Choose one of the listed lengths for a paid ad")
    if body.feature and (int(c.get("feature_credit") or 0) or (c.get("featured_until") and c["featured_until"] > _now())):
        raise HTTPException(400, "This listing is already featured")
    order = await _open_order(c, m, months=body.months, feature=body.feature, renew=True)
    if not order:
        raise HTTPException(400, "Choose what to add")
    return {"order": {"id": order["id"], "amount": order["amount"]}}


def _process_photo(raw: bytes) -> tuple:
    """Re-encode the photo (this also strips the location stored in phone photos) and make a 4:3 thumbnail."""
    from PIL import Image, ImageOps
    im = Image.open(io.BytesIO(raw))
    if im.format not in ("JPEG", "PNG") or im.width * im.height > 60_000_000:
        raise ValueError("unsupported")
    im = ImageOps.exif_transpose(im)
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGB", im.size, "white")
        bg.paste(im, mask=im.getchannel("A"))
        im = bg
    im = im.convert("RGB")
    out = []
    for pic in (ImageOps.contain(im, (1600, 1600)) if max(im.size) > 1600 else im, ImageOps.fit(im, (640, 480))):
        buf = io.BytesIO()
        pic.save(buf, "JPEG", quality=84, optimize=True)
        out.append(buf.getvalue())
    return tuple(out)


async def _store_photo(file: UploadFile, member_id: Optional[str]) -> dict:
    raw = await file.read(MAX_PHOTO_BYTES + 1)
    if len(raw) > MAX_PHOTO_BYTES:
        raise HTTPException(400, "That photo is over 5 MB. Please choose a smaller one.")
    try:
        full, thumb = await asyncio.to_thread(_process_photo, raw)
    except Exception:
        raise HTTPException(400, "Please choose a JPG or PNG photo")
    ids = [gen_id(), gen_id()]
    for fid, data, extra in ((ids[1], thumb, {}), (ids[0], full, {"thumb_url": f"/api/files/{ids[1]}"})):
        await db.files.insert_one({"id": fid, "filename": "listing.jpg", "mime_type": "image/jpeg", "source": "classified",
                                   "data_base64": base64.b64encode(data).decode(), "member_id": member_id, "uploaded_at": _now(), **extra})
    return {"url": f"/api/files/{ids[0]}", "thumb_url": f"/api/files/{ids[1]}"}


@public_router.post("/members/me/classifieds/upload", dependencies=[Depends(spam_guard)])
async def upload_photo(file: UploadFile = File(...), member_id: str = Depends(require_member)):
    if not await _may_post(await _member(member_id), "rich"):
        raise HTTPException(403, "Ads with a photo aren't available for your account type.")
    return await _store_photo(file, member_id)


# ===================== Admin =====================
def _actor(request: Request) -> str:
    return getattr(request.state, "admin_user", {}).get("username", "admin")


async def _load(cid: str) -> dict:
    c = await db.classifieds.find_one({"id": cid})
    if not c:
        raise HTTPException(404, "Listing not found")
    return c


@admin_router.get("/classifieds")
async def admin_list():
    await pricing()
    items = await db.classifieds.find({"status": {"$ne": "draft"}}).to_list(5000)
    owners, now = await _owners(items), _now()
    paid = {}
    async for o in db.classified_orders.find({"payment_status": {"$in": ["paid", "refunded"]}}):
        paid.setdefault(o["listing_id"], []).append({k: o.get(k) for k in ("id", "amount", "lines", "payment_status", "paid_at", "stripe")})
    out = []
    for c in items:
        m = owners.get(c.get("member_id"))
        mem = (m or {}).get("membership") or {}
        out.append({**_clean(c), "state": state_of(c, m, now), "expires_at": expires_at(c, m), "orders": paid.get(c["id"], []),
                    "hidden_by_reports": len(c.get("reports") or []) >= REPORTS_TO_HIDE,
                    "owner": {"name": f"{m.get('first_name', '')} {m.get('last_name', '')}".strip(), "email": m.get("email"),
                              "tier": mem.get("tier") or mem.get("plan"), "membership_status": mem.get("status"),
                              "membership_payment": mem.get("payment_status")} if m else None})
    # Oldest first in the queue; the screen sorts the other tabs itself
    out.sort(key=lambda c: c.get("submitted_at") or c.get("created_at") or now)
    return {"listings": out, "categories": await categories(True), "areas": AREAS, "reject_reasons": REJECT_REASONS,
            "slots": FEATURE_SLOTS, "next_feature_start": next_free_start(await _slots(), now)}


class AdminListingIn(ListingIn):
    cta_label: str = Field(default="", max_length=40)


@admin_router.post("/classifieds")
async def post_notice(body: AdminListingIn, request: Request):
    """Club notices go live at once and have no limit."""
    d = await _fields(body, None, complete=False)
    if not d["title"] or not d["category"] or not d["location"]:
        raise HTTPException(400, "Please add a title, category and area")
    now = _now()
    c = {"id": gen_id(), "member_id": None, "poster": "club", "extra": False, "status": "live", "created_at": now, "posted_at": now,
         "updated_at": now, "cta_label": body.cta_label.strip(), **d}
    await db.classifieds.insert_one(dict(c))
    await audit(_actor(request), "classified", c["id"], "create", note=c["title"])
    return c


# Categories are declared before /{cid} routes so "categories" isn't taken for a listing id
class CategoryIn(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    short: str = Field(default="", max_length=20)
    icon: str = "Tag"
    hidden: bool = False


@admin_router.post("/classifieds/categories")
async def add_category(body: CategoryIn, request: Request):
    base = re.sub(r"[^a-z0-9]+", "-", body.name.lower()).strip("-") or "category"
    key, n = base, 2
    while await db.classified_categories.find_one({"key": key}):
        key, n = f"{base}-{n}", n + 1
    last = await db.classified_categories.find().sort("order", -1).to_list(1)
    c = {"id": gen_id(), "key": key, "name": body.name.strip(), "short": body.short.strip() or body.name.strip()[:20],
         "icon": body.icon, "hidden": body.hidden, "order": (last[0]["order"] + 1) if last else 0}
    await db.classified_categories.insert_one(dict(c))
    await audit(_actor(request), "classified_category", c["id"], "create", note=c["name"])
    return c


class OrderIn(BaseModel):
    ids: List[str]


@admin_router.put("/classifieds/categories/order")
async def order_categories(body: OrderIn):
    for i, cid in enumerate(body.ids):
        await db.classified_categories.update_one({"id": cid}, {"$set": {"order": i}})
    return await categories(True)


@admin_router.put("/classifieds/categories/{cat_id}")
async def edit_category(cat_id: str, body: CategoryIn, request: Request):
    before = await db.classified_categories.find_one({"id": cat_id})
    if not before:
        raise HTTPException(404, "Category not found")
    upd = {"name": body.name.strip(), "short": body.short.strip() or body.name.strip()[:20], "icon": body.icon, "hidden": body.hidden}
    await db.classified_categories.update_one({"id": cat_id}, {"$set": upd})
    await audit(_actor(request), "classified_category", cat_id, "update", before={k: before.get(k) for k in upd}, after=upd, note=upd["name"])
    return {"ok": True}


class TypePrices(BaseModel):
    regular_price: Optional[float] = Field(default=None, ge=1, le=1000)
    regular_renewal: Optional[float] = Field(default=None, ge=1, le=1000)
    enhanced_price: Optional[float] = Field(default=None, ge=1, le=1000)
    enhanced_renewal: Optional[float] = Field(default=None, ge=1, le=1000)
    free_regular: int = Field(default=0, ge=0, le=20)
    free_enhanced: int = Field(default=0, ge=0, le=20)


class PricingIn(BaseModel):
    period_months: Literal[1, 3, 6, 12]
    allowance_period: Literal["current", "year"]
    feature_price: float = Field(ge=1, le=1000)
    feature_days: int = Field(ge=1, le=365)
    types: Dict[str, TypePrices]


async def _pricing_view() -> dict:
    p = await pricing()
    return {**{k: v for k, v in p.items() if k != "types"},
            "types": [{"key": k, "name": n, **p["types"][k]} for k, n in ACCOUNT_TYPES.items()]}


@admin_router.get("/classifieds/pricing")
async def get_pricing():
    return await _pricing_view()


@admin_router.put("/classifieds/pricing")
async def save_pricing(body: PricingIn, request: Request):
    """Applies to purchases made from now on; orders and paid time already bought are never recalculated."""
    if set(body.types) - set(ACCOUNT_TYPES):
        raise HTTPException(400, "Unknown account type")
    before = copy.deepcopy(await pricing())
    new = body.model_dump()
    new["types"] = {**before["types"], **new["types"]}
    await db.classified_pricing.update_one({"id": "main"}, {"$set": {**new, "updated_at": _now()}}, upsert=True)

    def flat(p):
        return {**{k: v for k, v in p.items() if k != "types"}, **{f"{ACCOUNT_TYPES[t]} {k}": v for t, row in p["types"].items() for k, v in row.items()}}
    a, b = flat(before), flat(new)
    diff = [k for k in b if a.get(k) != b[k]]
    await audit(_actor(request), "classified_pricing", "main", "update", before={k: a.get(k) for k in diff}, after={k: b[k] for k in diff},
                note="Classified ad pricing")
    return await _pricing_view()


class AllowanceIn(BaseModel):
    email: str
    extra: int = Field(ge=0, le=20)


@admin_router.get("/classifieds/allowances")
async def list_allowances():
    return [{"email": m.get("email"), "name": f"{m.get('first_name', '')} {m.get('last_name', '')}".strip(), "extra": m["classified_extra"]}
            async for m in db.members.find({"classified_extra": {"$gt": 0}})]


@admin_router.post("/classifieds/allowances")
async def set_allowance(body: AllowanceIn, request: Request):
    m = await db.members.find_one({"email": body.email.strip().lower()})
    if not m:
        raise HTTPException(404, "No member has that email")
    await db.members.update_one({"id": m["id"]}, {"$set": {"classified_extra": body.extra}})
    await audit(_actor(request), "classified", m["id"], "allowance", before={"extra_listings": m.get("classified_extra") or 0},
                after={"extra_listings": body.extra}, note=m["email"])
    return await list_allowances()


@admin_router.post("/classifieds/upload")
async def admin_upload(file: UploadFile = File(...)):
    return await _store_photo(file, None)


@admin_router.put("/classifieds/{cid}")
async def admin_edit(cid: str, body: AdminListingIn, request: Request):
    before = await _load(cid)
    d = await _fields(body, None, complete=False)
    if not d["title"] or not d["category"] or not d["location"]:
        raise HTTPException(400, "Please add a title, category and area")
    d["format"] = before.get("format") or d["format"]
    if d["format"] == "single":
        d.update(description="", image_url="", thumb_url="", website="", member_offer="")
    if before.get("poster") == "club":
        d["format"], d["cta_label"] = body.format, body.cta_label.strip()
    await db.classifieds.update_one({"id": cid}, {"$set": {**d, "updated_at": _now()}})
    await audit(_actor(request), "classified", cid, "update", before={k: before.get(k) for k in d}, after=d, note=d["title"])
    return {"ok": True}


@admin_router.post("/classifieds/{cid}/approve")
async def approve(cid: str, request: Request):
    """Approve from the queue, or put a closed, rejected or removed listing back on the board."""
    c = await _load(cid)
    if c["status"] in ("live", "draft", "awaiting_payment"):
        raise HTTPException(400, "This listing isn't waiting for approval")
    now = _now()
    await db.classifieds.update_one({"id": cid}, {"$set": {"status": "live", "posted_at": c.get("posted_at") or now, "reviewed_at": now,
                                                           "reviewed_by": _actor(request), "reject_reason": None, "reject_note": None}})
    await _use_credits(cid)
    await audit(_actor(request), "classified", cid, "approve", note=c["title"])
    return {"ok": True}


class ReasonIn(BaseModel):
    reason: str = Field(min_length=2, max_length=100)
    note: str = Field(default="", max_length=500)


@admin_router.post("/classifieds/{cid}/reject")
async def reject(cid: str, body: ReasonIn, request: Request):
    c = await _load(cid)
    if c["status"] != "pending":
        raise HTTPException(400, "Only a listing waiting for review can be rejected")
    if body.reason not in REJECT_REASONS:
        raise HTTPException(400, "Choose a reason from the list")
    await db.classifieds.update_one({"id": cid}, {"$set": {"status": "rejected", "reject_reason": body.reason, "reject_note": body.note.strip(),
                                                           "reviewed_at": _now(), "reviewed_by": _actor(request)}})
    # A rejected ad gives its free place back
    last = await db.classified_usage.find({"listing_id": cid}).sort("at", -1).to_list(1)
    if last and not c.get("extra"):
        await db.classified_usage.delete_one({"id": last[0]["id"]})
    await audit(_actor(request), "classified", cid, "reject", note=f"{c['title']}: {body.reason}. {body.note}".strip())
    return {"ok": True}


@admin_router.post("/classifieds/{cid}/remove")
async def remove(cid: str, body: ReasonIn, request: Request):
    c = await _load(cid)
    await db.classifieds.update_one({"id": cid}, {"$set": {"status": "removed", "reject_reason": body.reason, "reject_note": body.note.strip(),
                                                           "reviewed_at": _now(), "reviewed_by": _actor(request)}})
    await audit(_actor(request), "classified", cid, "remove", note=f"{c['title']}: {body.reason}. {body.note}".strip())
    return {"ok": True}


@admin_router.post("/classifieds/{cid}/clear-reports")
async def clear_reports(cid: str, request: Request):
    c = await _load(cid)
    await db.classifieds.update_one({"id": cid}, {"$set": {"reports": []}})
    await audit(_actor(request), "classified", cid, "reports_cleared", note=f"{c['title']}: {len(c.get('reports') or [])} report(s)")
    return {"ok": True}


class FeatureIn(BaseModel):
    on: bool = True
    start: Optional[str] = None  # YYYY-MM-DD
    end: Optional[str] = None


@admin_router.post("/classifieds/{cid}/feature")
async def feature(cid: str, body: FeatureIn, request: Request):
    c = await _load(cid)
    if not body.on:
        await db.classifieds.update_one({"id": cid}, {"$set": {"featured_from": None, "featured_until": None}})
        await audit(_actor(request), "classified", cid, "unfeature", note=c["title"])
        return {"ok": True}
    if c["status"] != "live":
        raise HTTPException(400, "Only a live listing can be featured")
    try:
        start = datetime.fromisoformat(body.start) if body.start else _now()
        end = datetime.fromisoformat(body.end) + timedelta(days=1) if body.end else start + timedelta(days=FEATURE_DAYS)
    except ValueError:
        raise HTTPException(400, "Enter valid dates")
    if end <= start or end <= _now():
        raise HTTPException(400, "The end date must be after the start date and not in the past")
    slots = await _slots(cid)
    if not slot_free(slots, start, end):
        raise HTTPException(400, f"All {FEATURE_SLOTS} featured places are taken for those dates. Next free start: "
                                 f"{next_free_start(slots, _now()):%B %d, %Y}")
    await db.classifieds.update_one({"id": cid}, {"$set": {"featured_from": start, "featured_until": end}})
    await audit(_actor(request), "classified", cid, "feature", note=f"{c['title']}: {start:%b %d} to {end:%b %d, %Y}")
    return {"ok": True}


@admin_router.delete("/classifieds/{cid}")
async def admin_delete(cid: str, request: Request):
    c = await _load(cid)
    if await db.classified_orders.find_one({"listing_id": cid, "payment_status": "paid"}):
        raise HTTPException(400, "This listing has a card payment on it, so its record is kept. Use Remove instead.")
    await db.classifieds.delete_one({"id": cid})
    await audit(_actor(request), "classified", cid, "delete", note=c.get("title") or "")
    return {"ok": True}


# ===================== Startup =====================
async def ensure_classifieds():
    """Seed the categories, and bring listings from the first version of the board up to date (once each)."""
    if await db.classified_categories.count_documents({}) == 0:
        await db.classified_categories.insert_many([
            {"id": gen_id(), "key": k, "name": n, "short": s, "icon": i, "order": x, "hidden": False}
            for x, (k, n, s, i) in enumerate(DEFAULT_CATEGORIES)])
    await db.perks.update_one({"id": "perk-classifieds", "link": "/classified/post-ads"}, {"$set": {
        "title": "Free Classified Listing", "link": "/classified/post-ad", "link_label": "Post a listing",
        "description": "Post one listing free for your whole membership: buy and sell, rentals, services, jobs and more. "
                       "Business members can add a photo."}})
    async for c in db.classifieds.find({"format": {"$exists": False}}):
        status = {"approved": "live", "pending": "pending", "rejected": "rejected"}.get(c.get("status"), "closed")
        upd = {"format": "rich" if c.get("image_url") or c.get("description") else "single", "extra": False,
               "category": OLD_CATEGORIES.get((c.get("category") or "").lower(), "services"),
               "location": c.get("location") if c.get("location") in AREAS else "Dayton",
               "poster": "member", "status": status, "posted_at": c.get("created_at")}
        if re.fullmatch(r"cls-\d+", c.get("id") or ""):  # made-up sample listings: off the public page, kept in admin
            upd.update(status="closed", sample=True)
        elif upd["format"] == "rich" and c.get("member_id"):
            upd["format"] = "rich" if business_eligible(await db.members.find_one({"id": c["member_id"]})) else "single"
        await db.classifieds.update_one({"id": c["id"]}, {"$set": upd})
