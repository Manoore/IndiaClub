"""Outgoing email through a mail service's web API (Render's free plan blocks ordinary SMTP).

Settings (Render > Environment):
  BREVO_API_KEY or RESEND_API_KEY   the mail service's key; without one, nothing is sent
  EMAIL_FROM                        sender address, verified with that service (required)
  EMAIL_FROM_NAME                   optional, default "India Club of Greater Dayton"
  EMAIL_REPLY_TO                    optional
"""
import asyncio
import logging
import os
from html import escape
from typing import Optional

import requests

CLUB = "India Club of Greater Dayton"


def _provider() -> Optional[str]:
    if os.environ.get("BREVO_API_KEY"):
        return "brevo"
    if os.environ.get("RESEND_API_KEY"):
        return "resend"
    return None


def email_ready() -> bool:
    return bool(_provider() and os.environ.get("EMAIL_FROM"))


def email_status() -> dict:
    p = _provider()
    return {"ready": email_ready(), "provider": p, "from": os.environ.get("EMAIL_FROM") or "",
            "missing": [n for n, ok in (("BREVO_API_KEY", p), ("EMAIL_FROM", os.environ.get("EMAIL_FROM"))) if not ok]}


def _post(to: str, name: str, subject: str, html: str, text: str, reply_to: Optional[str] = None) -> None:
    sender, sender_name = os.environ["EMAIL_FROM"].strip(), os.environ.get("EMAIL_FROM_NAME") or CLUB
    reply = reply_to or os.environ.get("EMAIL_REPLY_TO")
    if _provider() == "brevo":
        url = os.environ.get("BREVO_API_BASE", "https://api.brevo.com/v3") + "/smtp/email"
        headers = {"api-key": os.environ["BREVO_API_KEY"].strip()}
        body = {"sender": {"email": sender, "name": sender_name}, "to": [{"email": to, "name": name or to}],
                "subject": subject, "htmlContent": html, "textContent": text}
        if reply:
            body["replyTo"] = {"email": reply}
    else:
        url = os.environ.get("RESEND_API_BASE", "https://api.resend.com") + "/emails"
        headers = {"Authorization": f"Bearer {os.environ['RESEND_API_KEY'].strip()}"}
        body = {"from": f"{sender_name} <{sender}>", "to": [to], "subject": subject, "html": html, "text": text}
        if reply:
            body["reply_to"] = reply
    r = requests.post(url, json=body, headers=headers, timeout=15)
    if r.status_code >= 300:
        try:
            reason = str(r.json().get("message") or "")[:200]
        except ValueError:
            reason = ""
        raise RuntimeError(f"{_provider()} answered {r.status_code}: {reason}")


async def send_email(to: str, name: str, subject: str, html: str, text: str, reply_to: Optional[str] = None) -> Optional[str]:
    """Sends one email. Returns None when it was accepted, or the reason it wasn't."""
    if not email_ready():
        return "Email isn't set up yet"
    try:
        await asyncio.to_thread(_post, to, name, subject, html, text, reply_to)
        return None
    except Exception as e:
        reason = str(e) if isinstance(e, RuntimeError) else f"couldn't reach the mail service ({type(e).__name__})"
        logging.error(f"[email] '{subject}' not sent: {reason}")
        return reason


def message(heading: str, paragraphs: list, button: Optional[tuple] = None, footer: str = "") -> tuple:
    """(html, text) in the club's style. Every value is plain text; button is (label, link)."""
    p = "".join(f'<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#443a33">{escape(x)}</p>' for x in paragraphs)
    b = link = ""
    if button:
        label, url = button
        b = (f'<p style="margin:26px 0"><a href="{escape(url)}" style="display:inline-block;background:#7A1C1C;color:#ffffff;'
             f'text-decoration:none;font-size:16px;font-weight:bold;padding:14px 28px;border-radius:8px">{escape(label)}</a></p>')
        link = (f'<p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:#6f6259">If the button doesn\'t work, copy this link into '
                f'your browser:<br><a href="{escape(url)}" style="color:#7A1C1C;word-break:break-all">{escape(url)}</a></p>')
    f = f'<p style="margin:0;font-size:13px;line-height:1.5;color:#6f6259">{escape(footer)}</p>' if footer else ""
    html = (f'<!doctype html><html><body style="margin:0;background:#FBF7F1;font-family:Arial,Helvetica,sans-serif">'
            f'<div style="max-width:560px;margin:0 auto;padding:28px 16px"><div style="background:#7A1C1C;color:#FBF3E6;padding:18px 28px;'
            f'border-radius:12px 12px 0 0;font-family:Georgia,serif;font-size:19px">{CLUB}</div>'
            f'<div style="background:#ffffff;border:1px solid #E8DFD3;border-top:0;border-radius:0 0 12px 12px;padding:28px">'
            f'<h1 style="margin:0 0 16px;font-family:Georgia,serif;font-size:25px;color:#7A1C1C">{escape(heading)}</h1>{p}{b}{link}{f}</div></div></body></html>')
    text = "\n\n".join([heading, *paragraphs] + ([f"{button[0]}: {button[1]}"] if button else []) + ([footer] if footer else []) + [CLUB])
    return html, text
