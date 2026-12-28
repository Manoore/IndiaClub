"""Pages the club edits itself: the event landing pages (DIFI, Diwali, ...) and Become a Sponsor.

A page is a heading plus an ordered list of sections. Admins change a draft; visitors see the published copy only.
Every publish is kept as a version that can be brought back or reused another year. An event page also carries an
ordered list of gallery albums. The Become a Sponsor draft may carry sponsorship packages: publishing the page updates
the sponsorship plans, which are what sponsors are charged.
"""
import re
from datetime import datetime
from typing import List, Literal, Optional
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from admin_access import admin_guard
from audit import audit
from database import db
from gallery_albums import all_albums, published_albums
from models import EventCategory, SponsorshipPlan, gen_id
from rich_text import clean_html, paragraphs, safe_link, video_embed

public_router = APIRouter(prefix="/api/pages")
admin_router = APIRouter(prefix="/api/admin/page-content", dependencies=[Depends(admin_guard)])

SPONSOR = "become-sponsor"
CALENDAR = "upcoming"  # the full calendar, not a landing page


class Item(BaseModel):
    label: str = Field("", max_length=300)
    text: str = Field("", max_length=2000)
    link: str = Field("", max_length=600)
    image_url: str = Field("", max_length=600)


class Section(BaseModel):
    id: str = Field(default_factory=gen_id, max_length=60)
    type: Literal["text", "list", "details", "buttons", "photos", "video", "files", "packages"]
    title: str = Field("", max_length=160)
    html: str = Field("", max_length=30000)
    image_url: str = Field("", max_length=600)
    url: str = Field("", max_length=600)
    items: List[Item] = Field(default_factory=list, max_length=60)
    half: bool = False
    highlight: bool = False
    hidden: bool = False


class Package(BaseModel):
    slug: str = Field("", max_length=60)
    name: str = Field(min_length=1, max_length=60)
    price: float = Field(ge=1, le=1000000)
    benefits: List[str] = Field(default_factory=list, max_length=40)
    active: bool = True


class Content(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    eyebrow: str = Field("", max_length=120)
    subtitle: str = Field("", max_length=400)
    image_url: str = Field("", max_length=600)
    sections: List[Section] = Field(default_factory=list, max_length=40)
    albums: List[str] = Field(default_factory=list, max_length=40)
    packages: Optional[List[Package]] = Field(None, max_length=12)


def _picture(url: str, where: str) -> str:
    u = safe_link(url)
    if url.strip() and not re.match(r"https?://|/", u):
        raise HTTPException(400, f"{where}: that picture address doesn't look right")
    return u


def _clean(c: Content) -> dict:
    """Check links and formatting. Problems are explained in the words the editor uses."""
    c.title = c.title.strip()
    if not c.title:
        raise HTTPException(400, "Please add a page title")
    c.image_url = _picture(c.image_url, "Banner")
    seen = set()
    for s in c.sections:
        where = s.title.strip() or {"text": "Text", "buttons": "Buttons", "files": "Downloads"}.get(s.type, s.type.title())
        if s.id in seen:
            s.id = gen_id()
        seen.add(s.id)
        s.title, s.html, s.image_url = s.title.strip(), clean_html(s.html), _picture(s.image_url, where)
        if s.type == "video" and s.url.strip() and not video_embed(s.url):
            raise HTTPException(400, f"{where}: use a YouTube or Vimeo video link")
        for i in s.items:
            i.label, i.text = i.label.strip(), i.text.strip()
            i.image_url = _picture(i.image_url, where)
            link = safe_link(i.link)
            if i.link.strip() and not link:
                raise HTTPException(400, f"{where}: “{i.link.strip()[:80]}” isn't a valid link. Use a full web address, or a page on this site like /contact")
            i.link = link
            if s.type in ("buttons", "files") and i.label and not link:
                raise HTTPException(400, f"{where}: “{i.label}” needs a {'link' if s.type == 'buttons' else 'file'}")
        s.items = [i for i in s.items if i.label or i.text or i.link or i.image_url]
    c.albums = list(dict.fromkeys(c.albums))
    if c.packages is not None:
        names = [p.name.strip().lower() for p in c.packages]
        if len(set(names)) != len(names):
            raise HTTPException(400, "Two packages have the same name")
        for p in c.packages:
            p.name, p.price, p.benefits = p.name.strip(), round(p.price, 2), [b.strip()[:300] for b in p.benefits if b.strip()]
        if not any(p.active for p in c.packages):
            raise HTTPException(400, "Keep at least one sponsorship package visible")
    return c.model_dump()


# ===================== Starting content =====================
def _section(id_: str, type_: str, title: str = "", **kw) -> dict:
    return Section(id=id_, type=type_, title=title, **kw).model_dump()


def _event_default(cat: dict) -> dict:
    """The page as it looked before it became editable, built from the event category's own fields."""
    out = []
    if cat.get("long_description") or cat.get("description"):
        out.append(_section("intro", "text", html=paragraphs(cat.get("long_description") or cat.get("description"))))
    if cat.get("highlights"):
        out.append(_section("expect", "list", "What to expect", half=True, items=[Item(text=h) for h in cat["highlights"]]))
    facts = [Item(label=l, text=cat[k]) for l, k in (("Usual venue", "venue"), ("Timing", "typical_timing")) if cat.get(k)]
    if facts:
        out.append(_section("details", "details", "Good to know", half=True, items=facts))
    out.append(_section("involved", "buttons", "Volunteer or Sponsor", highlight=True, items=[
        Item(label="Become a Sponsor", link="/sponsorship/become-sponsor"), Item(label="Volunteer", link="/contact")]))
    out.append(_section("next", "buttons", items=[
        Item(label="Become a Member", link="/membership"), Item(label="See Upcoming Events", link="/events/upcoming")]))
    return Content(title=cat.get("name") or "Event", eyebrow=cat.get("tagline") or "", subtitle=cat.get("description") or "",
                   image_url=cat.get("image_url") or "", sections=out).model_dump()


def _sponsor_default() -> dict:
    return Content(title="Become a Sponsor", eyebrow="Partner with us", subtitle="Reach 1000+ Indian-American families across Greater Dayton.",
                   image_url="https://images.unsplash.com/photo-1716714620140-9ed26b67e900?crop=entropy&cs=srgb&fm=jpg&q=85&w=1600",
                   sections=[_section("packages", "packages", "", html="<p>Annual sponsorships run through December 31.</p>")]).model_dump()


async def _event(ref: str) -> dict:
    cat = await db.event_categories.find_one({"$or": [{"id": ref}, {"slug": ref}], "slug": {"$ne": CALENDAR}})
    if not cat:
        raise HTTPException(404, "Page not found")
    return cat


async def _find(kind: str, ref: str) -> tuple:
    """(key, event category or None, stored document) for a page address in the admin API."""
    if kind == "event":
        cat = await _event(ref)
        key = f"event:{cat['id']}"
    elif kind == SPONSOR:
        cat, key = None, SPONSOR
    else:
        raise HTTPException(404, "Page not found")
    return key, cat, await db.page_contents.find_one({"key": key}) or {}


def _is_live(cat: Optional[dict], doc: dict) -> bool:
    return bool(cat.get("active", True)) if cat else doc.get("live", True)


def _published(cat: Optional[dict], doc: dict) -> dict:
    return doc.get("published") or (_event_default(cat) if cat else _sponsor_default())


async def _plans() -> List[dict]:
    rows = await db.sponsorship_plans.find({}).sort("order", 1).to_list(100)
    return [Package(slug=p["slug"], name=p["name"], price=p["price"], benefits=p.get("benefits") or [], active=p.get("active", True)).model_dump()
            for p in rows if p.get("price")]


# ===================== What visitors get =====================
async def _visible(content: dict, packages: bool = False) -> dict:
    """Published fields only: hidden sections and unpublished albums are left out."""
    out = []
    for s in content.get("sections") or []:
        if s.get("hidden"):
            continue
        s = {k: v for k, v in s.items() if k != "hidden"}
        if s["type"] == "video":
            s["embed"] = video_embed(s.get("url"))
        if s["type"] in ("text", "packages") or s.get("html") or s.get("image_url") or s.get("items") or s.get("embed"):
            out.append(s)
    d = {**{k: content.get(k) or "" for k in ("title", "eyebrow", "subtitle", "image_url")}, "sections": out,
         "albums": await published_albums(content.get("albums") or []) if content.get("albums") else []}
    if packages:
        rows = content.get("packages") if content.get("packages") is not None else await _plans()
        d["packages"] = [{**p, "id": p["slug"] or p["name"]} for p in rows if p["active"]]
    return d


@public_router.get("/event/{slug}")
async def public_event_page(slug: str):
    cat = await _event(slug)
    if not cat.get("active", True):
        raise HTTPException(404, "This page isn't available")
    doc = await db.page_contents.find_one({"key": f"event:{cat['id']}"}) or {}
    return {**await _visible(_published(cat, doc)), "slug": cat["slug"], "color": cat.get("color")}


@public_router.get(f"/{SPONSOR}")
async def public_sponsor_page():
    doc = await db.page_contents.find_one({"key": SPONSOR}) or {}
    if not _is_live(None, doc):
        raise HTTPException(404, "This page isn't available")
    return await _visible(_published(None, doc))


async def unpublished_paths() -> List[str]:
    out = [f"/events/{c['slug']}" async for c in db.event_categories.find({"active": False, "slug": {"$ne": CALENDAR}}, {"slug": 1})]
    if await db.page_contents.find_one({"key": SPONSOR, "live": False}, {"_id": 1}):
        out.append(f"/sponsorship/{SPONSOR}")
    return out


async def event_menu() -> List[dict]:
    """Published event pages for the site menu."""
    return [{"slug": c["slug"], "name": c["name"]} async for c in
            db.event_categories.find({"active": {"$ne": False}, "slug": {"$ne": CALENDAR}}, {"slug": 1, "name": 1}).sort("order", 1)]


# ===================== Admin =====================
def _user(request: Request) -> str:
    return request.state.admin_user["username"]


async def _editor(kind: str, ref: str) -> dict:
    key, cat, doc = await _find(kind, ref)
    content = doc.get("draft") or _published(cat, doc)
    if not cat and content.get("packages") is None:
        content = {**content, "packages": await _plans()}
    versions = await db.page_versions.find({"key": key}, {"_id": 0, "content": 0}).sort("created_at", -1).to_list(200)
    return {"kind": kind, "id": cat["id"] if cat else SPONSOR, "slug": cat["slug"] if cat else SPONSOR, "name": cat["name"] if cat else "Become a Sponsor",
            "path": f"/events/{cat['slug']}" if cat else f"/sponsorship/{SPONSOR}", "live": _is_live(cat, doc), "has_draft": bool(doc.get("draft")),
            "rev": doc.get("rev", 0), "content": content, "versions": versions, "updated_at": doc.get("updated_at"), "updated_by": doc.get("updated_by")}


@admin_router.get("/event")
async def list_event_pages():
    docs = {d["key"]: d async for d in db.page_contents.find({}, {"key": 1, "draft": 1, "updated_at": 1})}
    out = []
    async for c in db.event_categories.find({"slug": {"$ne": CALENDAR}}).sort("order", 1):
        d = docs.get(f"event:{c['id']}") or {}
        out.append({"id": c["id"], "slug": c["slug"], "name": c["name"], "image_url": c.get("image_url"), "tagline": c.get("tagline"),
                    "live": c.get("active", True), "has_draft": bool(d.get("draft")), "updated_at": d.get("updated_at")})
    return out


@admin_router.get("/albums")
async def album_choices():
    return await all_albums()


class NewPage(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    slug: str = Field("", max_length=60)
    copy_from: Optional[str] = None


@admin_router.post("/event")
async def new_event_page(body: NewPage, request: Request):
    """A new, unpublished page: blank, or a copy of another one (for example for next year)."""
    slug = re.sub(r"[^a-z0-9]+", "-", (body.slug or body.name).lower()).strip("-")
    if not slug or slug in ("past", CALENDAR):
        raise HTTPException(400, "Please use letters and numbers in the page address")
    if await db.event_categories.find_one({"slug": slug}):
        raise HTTPException(409, f"There is already a page at /events/{slug}")
    src = {}
    if body.copy_from:
        _, cat, doc = await _find("event", body.copy_from)
        src = {**(doc.get("draft") or _published(cat, doc))}
    last = await db.event_categories.find_one({"slug": {"$ne": CALENDAR}}, sort=[("order", -1)])
    cat = EventCategory(slug=slug, name=body.name.strip(), active=False, order=((last or {}).get("order") or 0) + 10,
                        image_url=src.get("image_url") or None, color=(await _event(body.copy_from)).get("color") if src else "#8B1A1A").model_dump()
    content = {**(src or _event_default(cat)), "title": cat["name"], "packages": None}
    now = datetime.utcnow()
    await db.event_categories.insert_one(dict(cat))
    await db.page_contents.insert_one({"key": f"event:{cat['id']}", "draft": content, "published": None, "rev": 1, "updated_at": now, "updated_by": _user(request)})
    await audit(_user(request), "page", f"/events/{slug}", "create", note=body.copy_from or "")
    return await _editor("event", cat["id"])


class Order(BaseModel):
    ids: List[str] = Field(max_length=200)


@admin_router.post("/event/order")
async def order_event_pages(body: Order):
    for i, id_ in enumerate(body.ids):
        await db.event_categories.update_one({"id": id_, "slug": {"$ne": CALENDAR}}, {"$set": {"order": (i + 1) * 10}})
    # The calendar tile stays last
    await db.event_categories.update_one({"slug": CALENDAR}, {"$set": {"order": (len(body.ids) + 1) * 10}})
    return await list_event_pages()


class DraftIn(BaseModel):
    rev: int
    content: Content


async def _write(key: str, rev: int, changes: dict, user: str):
    """Save unless someone else saved in the meantime."""
    if not await db.page_contents.find_one({"key": key}):
        await db.page_contents.insert_one({"key": key, "rev": 0, "draft": None, "published": None})
    r = await db.page_contents.update_one({"key": key, "rev": rev}, {"$set": {**changes, "updated_at": datetime.utcnow(), "updated_by": user}, "$inc": {"rev": 1}})
    if not r.matched_count:
        raise HTTPException(409, "Someone else changed this page while you were editing. Copy your text, then reload the page.")


@admin_router.get("/{kind}/{ref}")
async def get_page(kind: str, ref: str):
    return await _editor(kind, ref)


@admin_router.get("/{kind}/{ref}/preview")
async def preview_page(kind: str, ref: str):
    """The draft, shaped exactly like the public page."""
    _, cat, doc = await _find(kind, ref)
    d = await _visible(doc.get("draft") or _published(cat, doc), packages=not cat)
    return {**d, "slug": cat["slug"], "color": cat.get("color")} if cat else d


@admin_router.put("/{kind}/{ref}")
async def save_draft(kind: str, ref: str, body: DraftIn, request: Request):
    key, cat, doc = await _find(kind, ref)
    content = _clean(body.content)
    # Only carry packages in the draft when they differ from the live ones, so a price changed elsewhere isn't undone
    if cat or content["packages"] == await _plans():
        content["packages"] = None
    if cat and any(s["type"] == "packages" for s in content["sections"]):
        raise HTTPException(400, "Sponsorship packages belong on the Become a Sponsor page")
    await _write(key, body.rev, {"draft": content}, _user(request))
    return await _editor(kind, ref)


async def _apply_packages(rows: List[dict], user: str):
    """Make the sponsorship plans match the published packages. Plans are switched off, never deleted."""
    kept = []
    for i, p in enumerate(rows):
        fields = {"name": p["name"], "price": p["price"], "benefits": p["benefits"], "active": p["active"], "order": (i + 1) * 10}
        if p["slug"] and await db.sponsorship_plans.find_one({"slug": p["slug"]}):
            slug = p["slug"]
            old = await db.sponsorship_plans.find_one({"slug": slug})
            await db.sponsorship_plans.update_one({"slug": slug}, {"$set": fields})
            await audit(user, "sponsorship_plan", old["id"], "update", before={k: old.get(k) for k in fields}, after=fields)
        else:
            base = slug = re.sub(r"[^a-z0-9]+", "-", p["name"].lower()).strip("-") or "package"
            n = 2
            while await db.sponsorship_plans.find_one({"slug": slug}):
                slug, n = f"{base}-{n}", n + 1
            plan = SponsorshipPlan(slug=slug, **fields).model_dump()
            await db.sponsorship_plans.insert_one(plan)
            await audit(user, "sponsorship_plan", plan["id"], "create", note=p["name"])
        p["slug"] = slug
        kept.append(slug)
    await db.sponsorship_plans.update_many({"slug": {"$nin": kept}}, {"$set": {"active": False}})


class PublishIn(BaseModel):
    rev: int
    label: str = Field("", max_length=80)


@admin_router.post("/{kind}/{ref}/publish")
async def publish_page(kind: str, ref: str, body: PublishIn, request: Request):
    key, cat, doc = await _find(kind, ref)
    content = doc.get("draft") or _published(cat, doc)
    before = _published(cat, doc)
    packages = content.get("packages")
    plans_before = None if cat else await _plans()
    now = datetime.utcnow()
    await _write(key, body.rev, {"draft": None, "published": {**content, "packages": None}, "live": True}, _user(request))
    if cat:
        # The home page and events overview cards use the same words and picture
        await db.event_categories.update_one({"id": cat["id"]}, {"$set": {
            "name": content["title"], "tagline": content["eyebrow"], "description": content["subtitle"], "image_url": content["image_url"] or None, "active": True,
            # The page text now lives in the page itself
            "long_description": "", "highlights": [], "venue": "", "typical_timing": ""}})
    elif packages is not None:
        await _apply_packages(packages, _user(request))
    if not doc.get("published") and (not cat or cat.get("active", True)):
        # Keep the page as it was before its first edit
        await db.page_versions.insert_one({"id": gen_id(), "key": key, "label": "Before the first edit", "by": "", "created_at": now,
                                           "content": {**before, "packages": plans_before}})
    label = body.label.strip() or now.replace(tzinfo=ZoneInfo("UTC")).astimezone(ZoneInfo("America/New_York")).strftime("%B %d, %Y").replace(" 0", " ")
    await db.page_versions.insert_one({"id": gen_id(), "key": key, "label": label, "by": _user(request), "created_at": datetime.utcnow(),
                                       "content": {**content, "packages": None if cat else await _plans()}})
    await audit(_user(request), "page", f"/events/{cat['slug']}" if cat else SPONSOR, "publish", note=label)
    return await _editor(kind, ref)


@admin_router.post("/{kind}/{ref}/unpublish")
async def unpublish_page(kind: str, ref: str, request: Request):
    key, cat, doc = await _find(kind, ref)
    if cat:
        await db.event_categories.update_one({"id": cat["id"]}, {"$set": {"active": False}})
    else:
        await db.page_contents.update_one({"key": key}, {"$set": {"live": False}, "$setOnInsert": {"rev": 0, "draft": None, "published": None}}, upsert=True)
    await audit(_user(request), "page", f"/events/{cat['slug']}" if cat else SPONSOR, "unpublish")
    return await _editor(kind, ref)


@admin_router.post("/{kind}/{ref}/discard")
async def discard_draft(kind: str, ref: str, body: PublishIn, request: Request):
    key, _, doc = await _find(kind, ref)
    if doc.get("draft") and not doc.get("published") and kind == "event" and not (await _event(ref)).get("active", True):
        raise HTTPException(400, "This page was never published, so there is nothing to go back to")
    await _write(key, body.rev, {"draft": None}, _user(request))
    return await _editor(kind, ref)


@admin_router.post("/{kind}/{ref}/versions/{vid}/restore")
async def restore_version(kind: str, ref: str, vid: str, body: PublishIn, request: Request):
    """Bring an earlier version back as the draft. Nothing changes for visitors until it is published."""
    key, _, _ = await _find(kind, ref)
    v = await db.page_versions.find_one({"id": vid, "key": key})
    if not v:
        raise HTTPException(404, "Version not found")
    await _write(key, body.rev, {"draft": v["content"]}, _user(request))
    return await _editor(kind, ref)
