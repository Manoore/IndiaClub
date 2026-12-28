"""Fills Admin > Old Site Records from the old site's exports.

    python load_old_site.py new.sql.gz --since old.sql            # dry run: prints the counts, writes nothing
    python load_old_site.py new.sql.gz --since old.sql --write

Safe to run again: the new copy replaces the last one. It only writes legacy_records and legacy_meta.
Passwords, IP addresses, payment tokens and street addresses are left out on purpose.
"""
import argparse
import collections
import os
import re
import sys
import uuid
from datetime import datetime
from pathlib import Path

TABLES = {
    "users": "users", "subscriptions": "osmembership_subscribers", "events": "eb_events", "registrations": "eb_registrants",
    "tickets": "eb_registrant_tickets", "sponsors": "sponsorswall_sponsors", "donations": "cmdonation_donations",
    "articles": "content", "newsletter": "acymailing_subscriber", "ads": "jomcl_adverts", "photos": "phocagallery",
    "gallery_files": "eventgallery_file",
}
HERE = "On the new site"


def mongo_url() -> str:
    """backend/.env, saved by Notepad in any encoding, or the MONGO_URL variable."""
    env, text = Path(__file__).with_name(".env"), ""
    if env.exists():
        raw = env.read_bytes()
        text = raw.decode("utf-16") if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else raw.decode("utf-8-sig", "replace")
    m = re.search(r"mongodb(?:\+srv)?://[^\s\"'“”]+", text) or re.search(r"mongodb(?:\+srv)?://\S+", os.environ.get("MONGO_URL", ""))
    if not m:
        sys.exit(f"No usable MONGO_URL in {env}")
    return m[0]


def build(d: dict, live: dict) -> list:
    """One record per old row. live: {"sources": legacy ids on the new site, "members"/"subscribers": emails there}"""
    import import_legacy as il
    src, out, clean = live["sources"], [], il._clean
    full = lambda r: clean(f"{r.get('first_name') or ''} {r.get('last_name') or ''}")
    events = {e["id"]: clean(e["title"]) for e in d["eb_events"]}
    plans = {p["id"]: clean(p["title"]) for p in d["osmembership_plans"]}
    types = {t["id"]: clean(t["title"]) for t in d["eb_ticket_types"]}
    regs = {r["id"]: r for r in d["eb_registrants"]}

    def add(kind, old_id, title, outcome, used, date=None, amount=None, **details):
        info = [{"label": k.replace("_", " ").capitalize(), "value": str(v)} for k, v in details.items() if v not in (None, "", "0000-00-00 00:00:00")]
        money = None if amount in (None, "") else round(float(amount), 2)
        out.append({"id": f"{kind}#{old_id}", "kind": kind, "old_id": str(old_id), "n": int(old_id), "title": title or "(no name)",
                    "outcome": outcome, "used": used, "date": il._dt(date), "amount": money, "details": info,
                    "search": " ".join([str(old_id), title or "", *(x["value"] for x in info)]).lower()[:1500]})

    for u in d["users"]:
        email = il._email(u["email"])
        used = f"users#{u['id']}" in src or email in live["members"]
        add("users", u["id"], clean(u["name"]), HERE if used else "Blocked on the old site" if u["block"] == "1" else "Deleted on the new site", used,
            u["registerDate"], email=email, username=u["username"], last_visit=u["lastvisitDate"])
    for s in d["osmembership_subscribers"]:
        used = f"osmembership_subscribers#{s['id']}" in src
        add("subscriptions", s["id"], full(s), HERE if used else "Not on the new site", used, s["created_date"], s["amount"],
            plan=plans.get(s["plan_id"]), email=il._email(s["email"]), valid_from=(s["from_date"] or "")[:10], valid_to=(s["to_date"] or "")[:10], payment=s["payment_method"])
    for e in d["eb_events"]:
        used = f"eb_events#{e['id']}" in src
        add("events", e["id"], events[e["id"]], HERE if used else "Never published, no bookings" if e["published"] != "1" else "Not on the new site", used, e["event_date"])

    def booking(r):
        """What happened to a booking: (outcome, on the new site)"""
        if f"eb_registrants#{r['id']}" in src:
            return "Order on the new site", True
        if r["event_id"] not in events:
            return "Event was deleted on the old site", False
        return "Never paid", False

    def head_of(r):
        return r if r["group_id"] in (None, "0") else regs.get(r["group_id"])

    for r in regs.values():
        head = head_of(r)
        if head is r:
            outcome, used = booking(r)
        elif not head:
            outcome, used = "Booking no longer exists", False
        else:
            outcome, used = booking(head)
            outcome = "Person on an order" if used else outcome
        add("registrations", r["id"], full(r), outcome, used, r["register_date"], r["amount"] if head is r else None,
            event=events.get(r["event_id"], f"Deleted event {r['event_id']}"), email=il._email(r["email"]), phone=clean(r["phone"]),
            row="Booking" if head is r else f"Person on booking {r['group_id']}", people=r["number_registrants"] if head is r else None,
            payment=r["payment_method"] if head is r else None)
    with_rows = {t["registrant_id"] for t in d["eb_registrant_tickets"]}
    for t in d["eb_registrant_tickets"]:
        r = regs.get(t["registrant_id"])
        head = head_of(r) if r else None
        if not head:
            outcome, used = "Booking no longer exists", False
        else:
            outcome, used = booking(head)
            if used:
                repeat = head is not r and head["id"] in with_rows
                outcome, used = ("Repeat of the booking's ticket", False) if repeat else ("Ticket on the new site", True)
        add("tickets", t["id"], full(r) if r else "", outcome, used, r["register_date"] if r else None,
            event=events.get(r["event_id"], f"Deleted event {r['event_id']}") if r else None, ticket=types.get(t["ticket_type_id"], "Deleted ticket type"),
            quantity=t["quantity"], booking=head["id"] if head else None)
    for s in d["sponsorswall_sponsors"]:
        add("sponsors", s["id"], clean(s["name"]), "In the old site's trash" if s["state"] == "-2" else "Published" if s["state"] == "1" else "Unpublished on the old site",
            False, s["created"], website=s["link"])
    for x in d["cmdonation_donations"]:
        used = f"cmdonation_donations#{x['id']}" in src
        add("donations", x["id"], full(x), HERE if used else "Never completed" if x["status"] != "COMPLETED" else "Not on the new site", used,
            x["created"], x["amount"], email=il._email(x["email"]), payment=x["payment_method_id"])
    for c in d["content"]:
        text = il._text(f"{c['introtext'] or ''}\n{c['fulltext'] or ''}")
        add("articles", c["id"], clean(c["title"]), {"1": "Published on the old site", "-2": "In the old site's trash"}.get(c["state"], "Unpublished on the old site"),
            False, c["created"], text=text[:3000])
    for x in d["acymailing_subscriber"]:
        email = il._email(x["email"])
        ok = x["enabled"] == "1" and x["confirmed"] == "1"
        used = ok and (f"acymailing_subscriber#{x['subid']}" in src or email in live["subscribers"])
        made = datetime.utcfromtimestamp(int(x["created"])).strftime("%Y-%m-%d %H:%M:%S") if (x["created"] or "").isdigit() and int(x["created"]) else None
        add("newsletter", x["subid"], clean(x["name"]) or email, HERE if used else "Switched off" if x["enabled"] != "1" else "Never confirmed" if not ok else "Not on the new site",
            used, made, email=email)
    for a in d["jomcl_adverts"]:
        add("ads", a["id"], clean(a["title"]), "Published on the old site" if a["published"] == "1" else "Never published", False, a["createddate"],
            price=a["price"], email=il._email(a["email"]), text=il._text(a["description"] or "")[:1500])
    names = {p["filename"].split("/")[-1].lower() for p in d["phocagallery"]}
    cats = {c["id"]: clean(c["title"]) for c in d["phocagallery_categories"]}
    for p in d["phocagallery"]:
        used = f"phocagallery#{p['id']}" in src
        add("photos", p["id"], clean(p["title"]), HERE if used else "Not on the new site", used, p["date"], album=cats.get(p["catid"]), file=p["filename"])
    for f in d["eventgallery_file"]:
        used = f"eventgallery_file#{f['id']}" in src
        add("gallery_files", f["id"], f["file"], HERE if used else "Same file name as a gallery photo" if f["file"].lower() in names else "Not in the new gallery", used,
            f["created"], folder=f["folder"])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("dump")
    ap.add_argument("--since", required=True, help="the earlier export, for the Previous column")
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()
    from pymongo import MongoClient
    url = mongo_url()
    os.environ["MONGO_URL"], os.environ["DB_NAME"] = url, os.environ.get("DB_NAME") or "icgd"
    import import_legacy as il
    il.TABLES = set(il.TABLES) | set(TABLES.values()) | {"osmembership_plans"}
    d = il.read_dump(args.dump)
    before = il.read_dump(args.since)
    db = MongoClient(url, serverSelectionTimeoutMS=20000)[os.environ["DB_NAME"]]
    sources = set()
    for c in ("members", "events", "ticket_orders", "membership_history", "donations", "subscribers", "gallery"):
        for x in db[c].find({"$or": [{"legacy_source": {"$exists": True}}, {"legacy_merged_from": {"$exists": True}}]}, {"legacy_source": 1, "legacy_merged_from": 1}):
            sources |= {v for k, v in x.items() if k != "_id"}
    emails = lambda c: {il._email(x.get("email")) for x in db[c].find({}, {"email": 1})}
    records = build(d, {"sources": sources, "members": emails("members"), "subscribers": emails("subscribers")})
    current = {k: len(d.get(t, [])) for k, t in TABLES.items()}
    previous = {k: len(before.get(t, [])) for k, t in TABLES.items()}
    made, outcomes = collections.Counter(r["kind"] for r in records), collections.Counter((r["kind"], r["outcome"], r["used"]) for r in records)
    for k in TABLES:
        print(f"{k}: previous {previous[k]}, current {current[k]}, kept {made[k]}")
        for (kind, label, used), n in sorted(outcomes.items(), key=lambda x: -x[1]):
            if kind == k:
                print(f"    {n:>5}  {label}{'  (in use)' if used else ''}")
    if any(made[k] != current[k] for k in TABLES):
        sys.exit("Stopped: some rows were not kept.")
    if not args.write:
        return print("\nDry run. Nothing written.")
    run = uuid.uuid4().hex
    db.legacy_records.create_index([("run", 1), ("kind", 1), ("n", -1)])
    for i in range(0, len(records), 1000):
        db.legacy_records.insert_many([{**r, "run": run} for r in records[i:i + 1000]], ordered=False)
    if db.legacy_records.count_documents({"run": run}) != len(records):
        sys.exit("Stopped: not every row was saved. The last copy is still the one shown.")
    db.legacy_meta.update_one({"id": "old_site"}, {"$set": {"run": run, "previous": previous, "current": current, "export": Path(args.dump).name,
                                                            "loaded_at": datetime.utcnow()}}, upsert=True)
    db.legacy_records.delete_many({"run": {"$ne": run}})
    print(f"\nWritten: {len(records)} records")


if __name__ == "__main__":
    main()
