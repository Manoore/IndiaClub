"""Community Service Awards: Hall of Honor.

RECORDS is the club's own award list, copied as written from the "Community Service Awardees" page of the old
website (last edited there on 2025-09-28): 157 recognitions in 39 years. Spellings are kept as they were. Where two
entries may be the same person, or a name looks misspelled, the record has a review note that only admins see.
An asterisk in the list means the award was given posthumously.
"""
import logging
from datetime import datetime
from typing import Optional

from fastapi import APIRouter

from database import db

router = APIRouter(prefix="/api")
COMMUNITY = "community"

RECORDS = {
    2024: "Dr. Darshan Singh Selbi|Dr. Jhansi Koduri|Mrs. Saroj Makkar",
    2023: "Reena Goyal|Meenakshi Patel|Vijaya Patil",
    2018: "Anupriya Krishnan|Ashesh Agarwal",
    2013: "Gnan Thakore|Vadak Ranganathan",
    2012: "Ramesh N. Patel|Narayan S. Peddanna",
    2011: "Pichu Ravikumar|Hema Balwally|Chandu Raval|Ven Swaminathan|Shirin Dey",
    2010: "Shreedhar Murthy|Padma Murthy",
    2009: "Deepak Kumar|Satish Kathula|Ajay Patel|Aditi Argarwal|Inder Chandra|Alpana Gowda",
    2008: "Hemant Garg|Jyoti Singri|Sham Reddy",
    2007: "Ashwin Rao|Chaitanya Kadakia|Dilip Punatar|Kailash Mehta|Pandit Ashwani Kumar|Pandit Ramesh Rajamani",
    2006: "Raj Singh|Manisha Singh|A.V. Rangarajan|Sarita Gupta",
    2005: "Bhanu Raghavan|Rakesh Gupta|Uma Parekh|Surjit Singh|Hiloni Bhaysar",
    2004: "Krishna Sharma|Vinod Jain|Vasu Chakravarthy|Shyamal Patel",
    2003: "Inder Khera|Shubhra Goel|Surya Patel|Rajkamal Jit|Kamlesh Trivedi",
    2002: "Govind Patel|Satish Asundi|Raj Gupta",
    2001: "Alok Khare|Dinesh Shah|Sudesh Jain",
    2000: "Manju Gupta|Mahesh Saxena|Raghava Gowda",
    1999: "Alok Kumar|Parma Sinha|Madhu Parekh",
    1998: "Sharda Chauhan*|Rama Devara|K. Nagaraja*|Naynesh Patel|Ranga Raghavan",
    1997: "Rajiv Malhotra|Seetha Natarajan|Harish Trivedi|Disha Patel",
    1996: "P. K. Desai|Asha Mahambrey|Anita Saini|Thiru Veerabadran|Vipul Patel",
    1995: "Jyotsna Kamdar|Dolat Desai|Ranjana Sinha|Pandit Ramesh Rajamani|Pandit Ashwini Kumar",
    1994: "Sunder Bhatla|Mahesh Shah|Suhas Kakde|Jagdish Makkar|Geeta Pujara|Sham Reddy",
    1993: "Rai Pujara|Satish Jandial|Rishi Kumar|Rahul Chauhan",
    1992: "Indu Soin|Vraj Chauhan|Santosh Chawla|Suman Srinivasan",
    1991: "Vidya Desai|Anjali Mediratta|Mohan Joshi*",
    1990: "Amrit Dewan|Kailash Mehta|Kanika Bahl",
    1989: "Indira Mediratta|Ike Beediwala|Raj Soin|Monica Chitkara",
    1988: "B.K. Reddy|Rupak Shah|Harish Trivedi|Pavan Malhotra",
    1987: "Janaki Venkayya|Shree Chauhan|Ram Ramchandran|Krishan Joshi",
    1986: "Saroj Rajput|Satyendra Gupta|Anu Balakrishnan",
    1985: "Somma Avva|Dolat Desai|Vijay Gupta|Neerja Jandial|Vicky Joshi|Raman Patel",
    1984: "Lalita Chunduri|Vraj Chauhan|Swadeep Nigam|Jyothi Singri",
    1983: "Nanda Balwally|Romesh Chitkara|Sazro Mahambrey|Sonal Patel|Chander Saxena",
    1982: "Somma Avva|Rammohan Chunduri|Manu Doshi|Paul Mediratta|A. V. Rangarajan|Jayant Patel",
    1981: "Alka Chauhan|Vijay Chitkara|Satinder Saini|Surender Singhvi|P. K. Singri",
    1980: "Gaurang Desai|Om Dixit|Vicki Joshi|Mina Patel|Indra Rajput",
    1979: "Sharada Chauhan|Krishan Joshi|Yudh Vir Rajput|Yashwant Shah|Virendra Sharma|Surendra Saini",
    1977: "Yudh Vir Rajput|Indra Rajput",
}
DESCRIPTIONS = {
    (2018, "Anupriya Krishnan"): "For contributing to Indian Cultural activities",
    (2018, "Ashesh Agarwal"): "For helping India Club of Greater Dayton as President in 2017",
}
_SAME = "The old list also has “{}”. Please confirm whether this is the same person and which spelling is right."
REVIEW = {
    (1979, "Sharada Chauhan"): _SAME.format("Sharda Chauhan (1998)"),
    (1998, "Sharda Chauhan"): _SAME.format("Sharada Chauhan (1979)"),
    (1980, "Vicki Joshi"): _SAME.format("Vicky Joshi (1985)"),
    (1985, "Vicky Joshi"): _SAME.format("Vicki Joshi (1980)"),
    (1984, "Jyothi Singri"): _SAME.format("Jyoti Singri (2008)"),
    (2008, "Jyoti Singri"): _SAME.format("Jyothi Singri (1984)"),
    (1995, "Pandit Ashwini Kumar"): _SAME.format("Pandit Ashwani Kumar (2007)"),
    (2007, "Pandit Ashwani Kumar"): "The old list shows this name split over two boxes (“Pandit Ashwani” and “Kumar”). It also has “Pandit Ashwini Kumar (1995)”. Please confirm.",
    (2009, "Aditi Argarwal"): "Possible spelling mistake in the old list (Agarwal?). Please confirm.",
    (2005, "Hiloni Bhaysar"): "Possible spelling mistake in the old list (Bhavsar?). Please confirm.",
    (1983, "Sazro Mahambrey"): "Possible spelling mistake in the old list (Saroj?). Please confirm.",
}
# Made-up examples the new site was first set up with. They are not in the club's list.
EXAMPLES = {"csa-0": "Dr. Suresh Gupta", "csa-1": "Mrs. Lalita Rao", "csa-2": "Pradeep Mehta", "csa-3": "Dr. Anjali Verma",
            "csa-4": "Hyacinth Dey", "csa-5": "Ravi Swaminathan", "csa-6": "Bhanu Raghavan"}


def records() -> list:
    out = []
    for year, names in RECORDS.items():
        for i, raw in enumerate(names.split("|")):
            name = raw.rstrip("*")
            out.append({"id": f"honor-{year}-{i + 1}", "year": year, "name": name, "contribution": DESCRIPTIONS.get((year, name), ""),
                        "type": COMMUNITY, "order": (i + 1) * 10, "photo_url": None, "posthumous": raw.endswith("*"), "published": True,
                        "review_note": REVIEW.get((year, name), "")})
    return out


async def ensure_hall_of_honor():
    """Once: add the club's award history, and take the made-up examples off the page (they stay in Admin, unpublished)."""
    if await db.migration_flags.find_one({"id": "hall_of_honor_2026_12"}):
        return
    now = datetime.utcnow()
    for r in records():
        await db.awardees.update_one({"id": r["id"]}, {"$setOnInsert": {**r, "created_at": now}}, upsert=True)
    for id_, name in EXAMPLES.items():
        await db.awardees.update_one({"id": id_, "name": name}, {"$set": {
            "published": False, "review_note": "Example from when the site was first built. Not in the club's award list."}})
    await db.migration_flags.insert_one({"id": "hall_of_honor_2026_12", "at": now})
    logging.info("[hall of honor] award history added")


@router.get("/awardees")
async def list_awardees(type: Optional[str] = None):
    f = {"published": {"$ne": False}, **({"type": type} if type else {})}
    keep = ("id", "year", "name", "contribution", "type", "photo_url", "posthumous", "order")
    rows = await db.awardees.find(f).to_list(5000)
    rows.sort(key=lambda a: (-(a.get("year") or 0), a.get("order") or 0, a.get("name") or ""))
    return [{k: a.get(k) for k in keep} for a in rows]
