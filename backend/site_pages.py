"""Pages the club can take off the public site and put back (Admin > Site Content > Pages).

A hidden page keeps all its content. Its menu links disappear, its address shows "not available", and the public
API stops serving its data and documents. Single programs can also be unpublished on the Programs screen.
"""
import re
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

from admin_access import admin_guard
from audit import audit
from database import db
from page_content import unpublished_paths

router = APIRouter(prefix="/api/admin/site-settings", dependencies=[Depends(admin_guard)])

PROGRAMS, TAX_RETURNS, HONORARY = "/programs", "/about/tax-returns", "/membership/honorary"
PAGES = {
    PROGRAMS: ("Programs", "The whole section: Charity, Education, Scholarship and Community Service Awards."),
    TAX_RETURNS: ("Tax Returns", "The page and its uploaded documents."),
    HONORARY: ("Honorary Membership", "The page and the membership type. Existing honorary members keep their membership."),
}


async def _stored() -> List[str]:
    s = await db.site_settings.find_one({"id": "main"}, {"hidden_pages": 1}) or {}
    return [p for p in s.get("hidden_pages") or [] if p in PAGES]


async def hidden_paths() -> List[str]:
    """Every public address that is switched off, including single unpublished programs and event pages."""
    out = await _stored() + await unpublished_paths()
    if PROGRAMS not in out:
        out += [f"{PROGRAMS}/{p['slug']}" async for p in db.programs.find({"published": False}, {"slug": 1})]
    return out


def is_hidden(path: str, hidden: List[str]) -> bool:
    path = re.split(r"[?#]", path or "")[0].rstrip("/")
    path = re.sub(r"^https?://[^/]+", "", path)
    return any(path == h or path.startswith(h + "/") for h in hidden)


async def require_published(path: str):
    if is_hidden(path, await hidden_paths()):
        raise HTTPException(404, "This page isn't available")


async def without_hidden_links(items: list, field: str) -> list:
    """Leave out banners and tiles that lead to a page that is switched off."""
    hidden = await hidden_paths()
    return [x for x in items if not is_hidden(x.get(field) or "", hidden)]


async def file_is_restricted(fid: str) -> bool:
    """Documents of the Tax Returns page can't be opened by address while the page is off."""
    if TAX_RETURNS not in await _stored():
        return False
    return bool(await db.tax_returns.find_one({"$or": [{"file_id": fid}, {"file_url": {"$regex": f"/api/files/{re.escape(fid)}$"}}]}, {"_id": 1}))


class PageIn(BaseModel):
    path: str
    published: bool


@router.get("/pages")
async def list_pages():
    off = await _stored()
    return [{"path": p, "name": n, "text": t, "published": p not in off} for p, (n, t) in PAGES.items()]


async def _set(path: str, published: bool):
    await db.site_settings.update_one({"id": "main"}, {"$pull" if published else "$addToSet": {"hidden_pages": path}})
    if path == HONORARY:
        await db.membership_plans.update_one({"slug": "honorary"}, {"$set": {"hidden": not published}})


@router.put("/pages")
async def set_page(body: PageIn, request: Request):
    if body.path not in PAGES:
        raise HTTPException(400, "Unknown page")
    await _set(body.path, body.published)
    await audit(request.state.admin_user["username"], "site_page", body.path, "publish" if body.published else "unpublish", note=PAGES[body.path][0])
    return await list_pages()


# ===================== Team feedback, December 2026 =====================
MAGAZINE = "Vibrant Dayton Community Magazine"
_OLD = r"(?:India Club )?(?:Samachar|Namaska+r)(?: Newsletter| Magazine)?"


def new_magazine_name(benefits: list) -> list:
    """Samachar and Namaskar became one magazine: rename them and keep each benefit once."""
    out = []
    for b in benefits or []:
        if re.search(_OLD, b, re.I):
            if re.match(r"\s*free\b", b, re.I):
                b = f"Free {MAGAZINE}"
            else:
                b = re.sub(rf"\bon {_OLD}", f"in {MAGAZINE}", b, flags=re.I)
                b = re.sub(rf"{_OLD}(?: (?:&|and) {_OLD})*", MAGAZINE, b, flags=re.I)
        if b not in out:
            out.append(b)
    return out


async def apply_december_feedback():
    """Once: switch off the pages the team asked for, and retire the old magazine names in plan and perk text."""
    if await db.migration_flags.find_one({"id": "feedback_2026_12"}):
        return
    if not await db.site_settings.find_one({"id": "main"}):
        from models import SiteSettings
        await db.site_settings.insert_one(SiteSettings().model_dump())
    for path in PAGES:
        await _set(path, False)
    async for p in db.membership_plans.find({}):
        await db.membership_plans.update_one({"_id": p["_id"]}, {"$set": {
            "benefits": new_magazine_name(p.get("benefits")),
            "tiers": [{**t, "benefits": new_magazine_name(t.get("benefits"))} for t in p.get("tiers") or []]}})
    async for p in db.sponsorship_plans.find({}):
        await db.sponsorship_plans.update_one({"_id": p["_id"]}, {"$set": {"benefits": new_magazine_name(p.get("benefits"))}})
    await db.perks.update_one({"id": "perk-newsletter", "title": {"$regex": "Samachar"}}, {"$set": {
        "title": MAGAZINE, "link": "/magazine",
        "description": "Our quarterly magazine with event highlights, member stories, recipes and cultural articles, online and as a PDF."}})
    await db.perks.update_one({"id": "perk-namaskar", "title": {"$regex": "Namaska"}}, {"$set": {"active": False}})
    await db.migration_flags.insert_one({"id": "feedback_2026_12"})


async def apply_december_highlights():
    """Once: "40+ Annual Events" becomes "One United Community", and years of service count themselves from 1967."""
    if await db.migration_flags.find_one({"id": "highlights_2026_12"}):
        return
    await db.site_stats.update_one({"value": "40+", "label": "Annual Events"}, {"$set": {"value": "One", "label": "United Community"}})
    await db.site_stats.update_one({"label": "Years of Service"}, {"$set": {"years_since": 1967}})
    s = await db.site_settings.find_one({"id": "main"}) or {}
    changes = {}
    if s.get("home_stat_3_value") == "40+":
        changes.update(home_stat_3_value="One", home_stat_3_label="United Community")
    if "58 years" in (s.get("home_hero_subtitle") or ""):
        changes["home_hero_subtitle"] = s["home_hero_subtitle"].replace("58 years", "{years} years")
    if changes:
        await db.site_settings.update_one({"id": "main"}, {"$set": changes})
    await db.migration_flags.insert_one({"id": "highlights_2026_12"})
