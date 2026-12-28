"""Old Site Records: every row of the old website's main tables, kept for reference.

The new site only uses what is real and paid. This keeps the rest too (unpaid bookings, repeated ticket rows, blocked
accounts), each marked with what happened to it, so the old and new totals can be compared one to one. Nothing here
feeds sales, check-in or reports. Filled by load_old_site.py.
"""
import re
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from admin_access import admin_guard
from database import db

admin_router = APIRouter(prefix="/api/admin/old-site", dependencies=[Depends(admin_guard)])
KINDS = {
    "users": "Joomla Users", "subscriptions": "Membership Subscriptions", "events": "Events",
    "registrations": "Event Registrations", "tickets": "Event Tickets", "sponsors": "Sponsors", "donations": "Donations",
    "articles": "Website Articles", "newsletter": "Newsletter Subscribers", "ads": "Classified Ads",
    "photos": "Photo Gallery Images", "gallery_files": "Event Gallery Files",
}
# Where each kind lives on the new site. Website articles have no list of their own here.
LIVE = {"users": "members", "subscriptions": "membership_history", "events": "events", "registrations": "ticket_orders", "sponsors": "sponsors",
        "donations": "donations", "newsletter": "subscribers", "ads": "classifieds", "photos": "gallery", "gallery_files": "gallery"}
# Both kinds of old photo are in one gallery
EVENT_FILE = {"legacy_source": {"$regex": "^eventgallery_file#"}}
ONLY = {"photos": {"$nor": [EVENT_FILE]}, "gallery_files": EVENT_FILE}
PAGE = 50


async def _tickets(match):
    n = await db.ticket_orders.aggregate([{"$match": match}, {"$unwind": "$tickets"}, {"$count": "n"}]).to_list(1)
    return n[0]["n"] if n else 0


@admin_router.get("")
async def summary():
    meta = await db.legacy_meta.find_one({"id": "old_site"}, {"_id": 0})
    if not meta:
        return {"loaded_at": None, "kinds": []}
    found = {}
    # Counted from the stored rows, never from a saved number
    async for g in db.legacy_records.aggregate([{"$match": {"run": meta["run"]}},
                                                {"$group": {"_id": {"kind": "$kind", "outcome": "$outcome", "used": "$used"}, "n": {"$sum": 1}}}]):
        found.setdefault(g["_id"]["kind"], []).append({"label": g["_id"]["outcome"], "used": g["_id"]["used"], "count": g["n"]})
    kinds = []
    for k, label in KINDS.items():
        o = sorted(found.get(k, []), key=lambda x: (not x["used"], -x["count"]))
        used = sum(x["count"] for x in o if x["used"])
        # A booking is one order here, so the people on it aren't orders of their own
        counted = sum(x["count"] for x in o if x["label"] == "Order on the new site") if k == "registrations" else used
        now = await db[LIVE[k]].count_documents(ONLY.get(k, {})) if k in LIVE else await _tickets({}) if k == "tickets" else None
        added = await _tickets({"legacy_source": {"$exists": False}}) if k == "tickets" else now - counted if now is not None else 0
        kinds.append({"kind": k, "label": label, "previous": meta["previous"].get(k), "current": meta["current"].get(k),
                      "kept": sum(x["count"] for x in o), "used": used, "outcomes": o,
                      "not_counted": sum(x["count"] for x in o) - counted, "added": added, "now": now})
    return {"loaded_at": meta["loaded_at"], "export": meta["export"], "kinds": kinds}


@admin_router.get("/{kind}")
async def rows(kind: str, q: str = Query("", max_length=100), outcome: Optional[str] = Query(None, max_length=100), page: int = Query(0, ge=0, le=10000)):
    if kind not in KINDS:
        raise HTTPException(404, "Not found")
    meta = await db.legacy_meta.find_one({"id": "old_site"})
    if not meta:
        return {"total": 0, "rows": []}
    f = {"run": meta["run"], "kind": kind}
    if outcome:
        f["outcome"] = outcome
    if q.strip():
        f["search"] = {"$regex": re.escape(q.strip().lower())}
    total = await db.legacy_records.count_documents(f)
    found = await db.legacy_records.find(f, {"_id": 0, "run": 0, "search": 0}).sort("n", -1).skip(page * PAGE).limit(PAGE).to_list(PAGE)
    return {"total": total, "page_size": PAGE, "rows": found}
