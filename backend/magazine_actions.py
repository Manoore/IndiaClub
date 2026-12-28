"""The three calls to action on the Vibrant Dayton page: Advertise, Nominate a Youth, Nominate a Volunteer.

Each one opens its own form (or any link an admin sets). Submissions are kept in Admin > Magazine Submissions and
emailed to the editorial address.
"""
from datetime import datetime
from typing import Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field

from admin_access import admin_guard
from audit import audit
from database import db
from emailer import message, send_email
from models import gen_id
from rich_text import safe_link
from spam import spam_guard

public_router = APIRouter(prefix="/api/magazine")
admin_router = APIRouter(prefix="/api/admin", dependencies=[Depends(admin_guard)])

Kind = Literal["advertise", "youth", "volunteer"]
DEFAULTS = {
    "advertise": ("Advertise", "Put your business in front of the Indian community of Greater Dayton."),
    "youth": ("Nominate a Youth for Achievement", "Tell us about a young person whose achievement deserves a story."),
    "volunteer": ("Nominate a Volunteer", "Tell us about someone who gives their time to our community."),
}
# Form answers: key -> (label in the email and inbox, required, longest answer)
FIELDS = {
    "advertise": {"business": ("Business", True, 150), "website": ("Website", False, 300), "ad_size": ("Ad size", False, 60),
                  "edition": ("Edition", False, 100), "details": ("About the ad", True, 3000)},
    "youth": {"nominee": ("Youth's name", True, 120), "grade": ("Grade or age", False, 60), "school": ("School", False, 150),
              "achievement": ("Achievement", True, 4000), "relationship": ("How the sender knows them", False, 150),
              "parent_aware": ("Parent or guardian knows and agrees", True, 10)},
    "volunteer": {"nominee": ("Volunteer's name", True, 120), "nominee_contact": ("Volunteer's email or phone", False, 150),
                  "service": ("What they do for the community", True, 4000), "relationship": ("How the sender knows them", False, 150)},
}


async def _settings() -> dict:
    d = await db.magazine_settings.find_one({"id": "main"}) or {}
    saved = d.get("actions") or {}
    actions = []
    for k, (label, text) in DEFAULTS.items():
        s = saved.get(k) or {}
        actions.append({"key": k, "label": s.get("label") or label, "text": s.get("text", text), "link": s.get("link") or "", "visible": s.get("visible", True)})
    site = await db.site_settings.find_one({"id": "main"}, {"contact_email": 1}) or {}
    club = (site.get("contact_email") or "contact@indiaclubdayton.org").strip()
    return {"editorial_email": d.get("editorial_email") or "", "club_email": club, "actions": actions}


@public_router.get("/actions")
async def public_actions():
    return [{**{k: a[k] for k in ("key", "label", "text")}, "link": a["link"] or f"/magazine/form/{a['key']}"}
            for a in (await _settings())["actions"] if a["visible"]]


class SubmissionIn(BaseModel):
    kind: Kind
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    phone: Optional[str] = Field("", max_length=30)
    answers: Dict[str, str] = Field(default_factory=dict)


@public_router.post("/submissions", dependencies=[Depends(spam_guard)])
async def submit(body: SubmissionIn):
    s = await _settings()
    action = next(a for a in s["actions"] if a["key"] == body.kind)
    if not action["visible"]:
        raise HTTPException(404, "This form is closed at the moment")
    name = " ".join(body.name.split())
    if not name:
        raise HTTPException(400, "Please add your name")
    answers = []
    for k, (label, required, longest) in FIELDS[body.kind].items():
        v = (body.answers.get(k) or "").strip()
        if required and not v:
            raise HTTPException(400, f"Please fill in: {label}")
        if len(v) > longest:
            raise HTTPException(400, f"{label} is too long (up to {longest} letters)")
        if v:
            answers.append({"label": label, "value": v})
    about = body.answers.get("business") or body.answers.get("nominee") or name
    d = {"id": gen_id(), "kind": body.kind, "kind_label": action["label"], "about": about.strip(), "name": name, "email": str(body.email),
         "phone": (body.phone or "").strip(), "answers": answers, "emailed": False, "created_at": datetime.utcnow()}
    await db.magazine_submissions.insert_one(dict(d))
    lines = [f"From: {name} ({d['email']}{', ' + d['phone'] if d['phone'] else ''})"]
    for a in answers:
        parts = [p for p in a["value"].splitlines() if p.strip()]
        lines += [f"{a['label']}: {parts[0]}", *parts[1:]]
    html, text = message(f"Vibrant Dayton: {action['label']}", lines, footer="Reply to this email to answer them directly. A copy is in Admin > Magazine Submissions.")
    subject = " ".join(f"{action['label']}: {d['about']}".split())
    error = await send_email(s["editorial_email"] or s["club_email"], "Vibrant Dayton editorial team", subject, html, text, reply_to=d["email"])
    if not error:
        await db.magazine_submissions.update_one({"id": d["id"]}, {"$set": {"emailed": True}})
    # The team's inbox in Admin has it either way, so the visitor doesn't need to send it twice
    return {"ok": True, "id": d["id"]}


class ActionIn(BaseModel):
    key: Kind
    label: str = Field(min_length=1, max_length=60)
    text: str = Field("", max_length=200)
    link: str = Field("", max_length=600)
    visible: bool = True


class ActionsIn(BaseModel):
    editorial_email: Optional[EmailStr] = None
    actions: List[ActionIn] = Field(max_length=3)


@admin_router.get("/magazine-actions")
async def get_actions():
    return await _settings()


@admin_router.put("/magazine-actions")
async def save_actions(body: ActionsIn, request: Request):
    out = {}
    for a in body.actions:
        link = safe_link(a.link)
        if a.link.strip() and not link:
            raise HTTPException(400, f"“{a.label}”: that link isn't valid. Leave it empty to use the built-in form")
        if not a.label.strip():
            raise HTTPException(400, "Every button needs a label")
        out[a.key] = {"label": a.label.strip(), "text": a.text.strip(), "link": link, "visible": a.visible}
    await db.magazine_settings.update_one({"id": "main"}, {"$set": {"editorial_email": str(body.editorial_email or ""), "actions": out}}, upsert=True)
    await audit(request.state.admin_user["username"], "magazine_actions", "main", "update")
    return await _settings()
