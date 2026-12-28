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
PAGE = 50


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
        kinds.append({"kind": k, "label": label, "previous": meta["previous"].get(k), "current": meta["current"].get(k),
                      "kept": sum(x["count"] for x in o), "used": sum(x["count"] for x in o if x["used"]), "outcomes": o})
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
