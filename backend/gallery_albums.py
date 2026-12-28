"""Gallery albums. A photo carries its album's name; this adds a title, year, cover and "published" to that name.

Albums an admin never touched are published, with a title and year read from the name.
"""
import re
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from admin_access import admin_guard
from audit import audit
from database import db

public_router = APIRouter(prefix="/api")
admin_router = APIRouter(prefix="/api/admin", dependencies=[Depends(admin_guard)])
GENERAL = "General"


def read_name(name: str) -> tuple:
    """("Republic_Day_2020 2020") -> ("Republic Day", 2020)"""
    t = re.sub(r"\s+", " ", (name or "").replace("_", " ")).strip()
    years = re.findall(r"\b(?:19|20)\d{2}\b", t)
    title = re.sub(r"\s+", " ", re.sub(r"\b(?:19|20)\d{2}\b", "", t)).strip(" -/") if years else t
    return title or t, int(years[-1]) if years else None


async def all_albums() -> List[dict]:
    """Every album with its details, newest year first."""
    saved = {a["name"]: a async for a in db.gallery_albums.find({})}
    out = []
    async for g in db.gallery.aggregate([{"$sort": {"created_at": 1}},
                                         {"$group": {"_id": "$album", "count": {"$sum": 1}, "cover": {"$first": "$image_url"}}}]):
        name = g["_id"] or GENERAL
        same = next((a for a in out if a["name"] == name), None)
        if same:  # photos without an album name belong to "General"
            same["count"] += g["count"]
            continue
        s = saved.pop(name, {})
        title, year = read_name(name)
        out.append({"name": name, "title": s.get("title") or title, "year": s.get("year") if "year" in s else year,
                    "cover_url": s.get("cover_url") or g["cover"], "custom_cover": s.get("cover_url") or "",
                    "published": s.get("published", True), "count": g["count"]})
    return sorted(out, key=lambda a: (-(a["year"] or 0), a["title"].lower()))


def _public(a: dict) -> dict:
    return {k: a[k] for k in ("name", "title", "year", "cover_url", "count")}


async def published_albums(names: Optional[List[str]] = None) -> List[dict]:
    """Published albums; with names, only those and in that order."""
    albums = [a for a in await all_albums() if a["published"]]
    if names is None:
        return [_public(a) for a in albums]
    by = {a["name"]: a for a in albums}
    return [_public(by[n]) for n in names if n in by]


async def hidden_album_names() -> List[str]:
    return [a["name"] async for a in db.gallery_albums.find({"published": False}, {"name": 1})]


@public_router.get("/gallery")
async def list_gallery():
    hidden = await hidden_album_names()
    if GENERAL in hidden:
        hidden += [None, ""]
    items = await db.gallery.find({"album": {"$nin": hidden}} if hidden else {}).sort("created_at", -1).to_list(5000)
    for i in items:
        i.pop("_id", None)
    return items


@public_router.get("/gallery/albums")
async def list_albums():
    return await published_albums()


class AlbumIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    title: str = Field(min_length=1, max_length=120)
    year: Optional[int] = Field(None, ge=1967, le=2100)
    cover_url: Optional[str] = Field("", max_length=600)
    published: bool = True


@admin_router.get("/gallery-albums")
async def admin_albums():
    return await all_albums()


@admin_router.put("/gallery-albums")
async def save_album(body: AlbumIn, request: Request):
    if body.name not in {a["name"] for a in await all_albums()}:
        raise HTTPException(404, "That album has no photos")
    d = {**body.model_dump(), "title": body.title.strip(), "updated_at": datetime.utcnow()}
    await db.gallery_albums.update_one({"name": body.name}, {"$set": d}, upsert=True)
    await audit(request.state.admin_user["username"], "gallery_album", body.name, "update", note="published" if body.published else "hidden")
    return await all_albums()
