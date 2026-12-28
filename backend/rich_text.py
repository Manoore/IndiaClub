"""Cleans formatted text and links typed in the admin editor, so nothing that runs code can reach a public page."""
import re
from html import escape
from html.parser import HTMLParser
from typing import Optional

TAGS = {"p", "br", "strong", "em", "u", "h2", "h3", "ul", "ol", "li", "a", "blockquote"}
RENAME = {"b": "strong", "i": "em", "div": "p", "h1": "h2", "h4": "h3", "h5": "h3", "h6": "h3"}
DROP_WITH_TEXT = {"script", "style", "iframe", "object", "embed", "template", "svg", "math", "noscript", "title"}


def safe_link(url: Optional[str]) -> str:
    """The address when it is a normal web, email, phone or site link; otherwise an empty string."""
    u = (url or "").strip()
    if not u or re.search(r"[\s\x00-\x1f\\]", u):
        return ""
    if re.match(r"(https?://[^/]|mailto:|tel:|#)", u, re.I) or re.match(r"/(?!/)", u):
        return u
    return f"https://{u}" if re.match(r"[a-z0-9-]+(\.[a-z0-9-]+)+(/|$|\?)", u, re.I) else ""


class _Cleaner(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.open, self.skip = [], [], 0

    def handle_starttag(self, tag, attrs):
        if tag in DROP_WITH_TEXT:
            self.skip += 1
            return
        tag = RENAME.get(tag, tag)
        if self.skip or tag not in TAGS:
            return
        if tag == "br":
            self.out.append("<br>")
            return
        if tag == "p" and "p" in self.open:
            return
        if tag == "a":
            href = safe_link(dict(attrs).get("href"))
            if not href:
                return
            ext = ' target="_blank" rel="noopener noreferrer"' if href.lower().startswith("http") else ""
            self.out.append(f'<a href="{escape(href)}"{ext}>')
        else:
            self.out.append(f"<{tag}>")
        self.open.append(tag)

    def handle_startendtag(self, tag, attrs):
        if tag == "br":
            self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag):
        if tag in DROP_WITH_TEXT:
            self.skip = max(0, self.skip - 1)
            return
        tag = RENAME.get(tag, tag)
        if self.skip or tag not in self.open:
            return
        while self.open:
            t = self.open.pop()
            self.out.append(f"</{t}>")
            if t == tag:
                break

    def handle_data(self, data):
        if not self.skip:
            self.out.append(escape(data, quote=False))


def clean_html(html: Optional[str]) -> str:
    c = _Cleaner()
    c.feed(html or "")
    c.close()
    while c.open:
        c.out.append(f"</{c.open.pop()}>")
    s = re.sub(r"<p>(?:\s|\xa0|<br>)*</p>", "", "".join(c.out)).strip()
    return s if re.sub(r"<[^>]+>|\s|\xa0", "", s) else ""


def paragraphs(text: Optional[str]) -> str:
    """Plain text as simple paragraphs."""
    return "".join(f"<p>{escape(p.strip(), quote=False)}</p>" for p in re.split(r"\n\s*\n|\n", text or "") if p.strip())


def video_embed(url: Optional[str]) -> str:
    """Player address for a YouTube or Vimeo link, or an empty string."""
    m = re.match(r"(?:https?://)?(?:www\.|m\.)?(?:youtube\.com/(?:watch\?(?:[^#]*&)?v=|embed/|shorts/|live/)|youtu\.be/)([\w-]{11})(?![\w-])", (url or "").strip(), re.I)
    if m:
        return f"https://www.youtube-nocookie.com/embed/{m.group(1)}"
    m = re.match(r"(?:https?://)?(?:www\.|player\.)?vimeo\.com/(?:video/)?(\d+)", (url or "").strip(), re.I)
    return f"https://player.vimeo.com/video/{m.group(1)}" if m else ""
