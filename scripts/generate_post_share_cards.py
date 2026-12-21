"""Render branded, crawlable sharing images for the already-published HTML."""
from argparse import ArgumentParser
from functools import lru_cache
from hashlib import sha256
from html import escape, unescape
from html.parser import HTMLParser
from pathlib import Path
import json
import re

ORIGIN = "https://sarkari-jobalert.com"
HOST = "sarkari-jobalert.com"
SECTIONS = ("jobs", "study-guides", "education-news")
SIZE = (1200, 630)
THEMES = {
    "भर्ती": ("#10294f", "#1c3963", "#ffd463"),
    "परिणाम": ("#123441", "#1e4852", "#b8f3d1"),
    "प्रवेश पत्र": ("#2d2150", "#483368", "#e5c3ff"),
    "महत्वपूर्ण अपडेट": ("#4a2635", "#63394c", "#ffc7a0"),
    "अध्ययन मार्गदर्शिका": ("#2d2150", "#483368", "#e5c3ff"),
    "शिक्षा समाचार": ("#123441", "#1e4852", "#b8f3d1"),
}
FALLBACKS = dict(zip(SECTIONS, ("नौकरी अपडेट", "अध्ययन मार्गदर्शिका", "शिक्षा समाचार")))
FIELDS = (
    ("आवेदन की अंतिम तारीख", "अंतिम तारीख"),
    ("कुल पद", "कुल पद"),
    ("परिणाम की तारीख", "परिणाम की तारीख"),
    ("प्रवेश पत्र जारी होने की तारीख", "प्रवेश पत्र"),
    ("परीक्षा की तारीख", "परीक्षा की तारीख"),
    ("अधिसूचना की तारीख", "अधिसूचना की तारीख"),
    ("योग्यता", "योग्यता"),
    ("विभाग", "विभाग"),
)
PATTERN = re.compile(
    r'\n[ \t]*<!-- SJA_SHARE_START -->.*?<!-- SJA_SHARE_END -->[ \t]*',
    re.S,
)
HEAD_END = re.compile(r'</head\s*>', re.I)
TAG = re.compile(r'<meta\b[^>]*>', re.I)
CELL = re.compile(r'<tr\b[^>]*>\s*<th\b[^>]*>(.*?)</th>\s*<td\b[^>]*>(.*?)</td>\s*</tr>', re.I | re.S)

def plain(s):
    return " ".join(unescape(re.sub(r'<[^>]*>', ' ', s or '')).split())

class Meta(HTMLParser):
    def __init__(self):
        super().__init__()
        self.data = {}
        self.canonical = ""
    def handle_starttag(self, tag, attrs):
        d = dict(attrs)
        if tag == "meta":
            key = d.get("property") or d.get("name")
            if key:
                self.data[key.lower()] = d.get("content") or ""
        if tag == "link" and d.get("rel") == "canonical":
            self.canonical = d.get("href") or ""

def facts_for(body, section, metadata, title):
    if section == "jobs":
        rows = {plain(k): plain(v) for k, v in CELL.findall(body)}
        facts = [f"{label}: {rows[key]}" for key, label in FIELDS
                 if rows.get(key) and not re.match(r'^(?:[—–-]|उपलब्ध नहीं|उल्लेख नहीं|लागू नहीं|not available|n/a)$', rows[key], re.I)]
        if facts:
            return facts[:2]
    desc = plain(metadata.get("og:description") or metadata.get("description"))
    if desc.casefold().startswith(title.casefold()):
        desc = desc[len(title):].lstrip(" :।.–—")
    return [desc] if desc else []

def read_details(html, relative):
    end = HEAD_END.search(html)
    if not end:
        raise ValueError(f"{relative}: missing head")
    meta = Meta()
    meta.feed(html[:end.start()])
    section = relative.split("/")[0]
    if meta.canonical != f"{ORIGIN}/{relative}":
        raise ValueError(f"{relative}: canonical must match")
    body = html[end.end():]
    h1 = re.search(r'<h1\b[^>]*>(.*?)</h1>', body, re.I | re.S)
    title = plain(h1.group(1) if h1 else meta.data.get("og:title"))
    title = re.sub(r'\s*\|\s*Sarkari Job Alert$', '', title, flags=re.I)
    if not title:
        raise ValueError(f"{relative}: missing title")
    category = plain(meta.data.get("article:section")) or FALLBACKS[section]
    return title, category, facts_for(body, section, meta.data, title)

def patch_meta(html, asset, title):
    i = HEAD_END.search(html).start()
    head, tail = PATTERN.sub("", html[:i]), html[i:]
    def remove(tag):
        p = Meta()
        p.feed(tag.group())
        return "" if any(k == "twitter:card" or k == "twitter:image" or k.startswith(("og:image", "twitter:image:")) for k in p.data) else tag.group()
    head = TAG.sub(remove, head)
    keys = {
        "og:image": asset, "og:image:type": "image/jpeg",
        "og:image:width": "1200", "og:image:height": "630", "og:image:alt": title,
        "twitter:card": "summary_large_image", "twitter:image": asset, "twitter:image:alt": title,
    }
    tags = "\n".join(f'<meta {"property" if k.startswith("og:") else "name"}="{k}" content="{escape(v, quote=True)}">' for k, v in keys.items())
    return head.rstrip() + "\n<!-- SJA_SHARE_START -->\n" + tags + "\n<!-- SJA_SHARE_END -->\n" + tail

@lru_cache(maxsize=64)
def font(n, variant="Bold", devanagari=False):
    from PIL import ImageFont
    noto = Path("/usr/share/fonts/truetype/noto")
    family = "NotoSansDevanagari" if devanagari else "NotoSans"
    return ImageFont.truetype(str(noto / f"{family}-{variant}.ttf"), n)

def text_runs(value):
    return re.findall(r'[ऀ-ॿ᳐-᳿‌‍]+|[^ऀ-ॿ᳐-᳿‌‍]+', value)

def text_width(draw, value, size, variant="Bold"):
    return sum(draw.textlength(run, font=font(size, variant, "ऀ" <= run[0] <= "ॿ"
                                             or "᳐" <= run[0] <= "᳿"
                                             or run[0] in "\u200c\u200d"))
               for run in text_runs(value))

def paint(draw, at, value, size, color, variant="Bold"):
    x, y = at
    for run in text_runs(value):
        indic = ("ऀ" <= run[0] <= "ॿ" or "᳐" <= run[0] <= "᳿"
                 or run[0] in "\u200c\u200d")
        f = font(size, variant, indic)
        draw.text((round(x), y), run, font=f, fill=color, anchor="ls")
        x += draw.textlength(run, font=f)

@lru_cache(maxsize=16)
def background(category):
    from PIL import Image, ImageDraw
    from PIL import features
    if not features.check_feature("raqm"):
        raise RuntimeError("Pillow RAQM is required for shaping Hindi text")
    bg, pane, accent = THEMES.get(category, ("#10294f", "#1c3963", "#ffd463"))
    im = Image.new("RGB", SIZE, bg)
    d = ImageDraw.Draw(im)
    for row, y in enumerate(range(31, 620, 83)):
        for x in range(-120 + (row % 2)*70, 1201, 211):
            d.text((x, y), HOST, font=font(16), fill=pane)
    d.rounded_rectangle((37, 35, 1163, 595), radius=32, outline=pane, width=2)
    d.rounded_rectangle((62, 63, 1138, 566), radius=27, fill=bg, outline=pane, width=2)
    watermark_font = font(16)
    ink = tuple(round(a * .48 + b * .52) for a, b in zip(bytes.fromhex(bg[1:]), bytes.fromhex(pane[1:])))
    for row, y in enumerate(range(89, 560, 76)):
        for x in range(83 + (row % 2) * 76, 1012, 205):
            d.text((x, y), HOST, font=watermark_font, fill=ink)
    d.rounded_rectangle((86, 93, 93, 137), radius=3, fill=accent)
    paint(d, (110, 131), category, 37, accent)
    d.text((1107, 116), "SARKARI JOB ALERT", font=font(23), fill="#d6e3f3", anchor="rm")
    return im, pane, accent

def draw_cover(dst, title, category, facts):
    from PIL import ImageDraw
    base, pane, accent = background(category)
    im = base.copy()
    d = ImageDraw.Draw(im)

    def wrapped(value, point, width, max_lines, variant="Bold"):
        lines = []
        current = ""
        for word in value.split():
            combined = (current + " " + word).strip()
            if current and text_width(d, combined, point, variant) > width:
                lines.append(current)
                current = word
            else:
                current = combined
        if current:
            lines.append(current)
        cropped = len(lines) > max_lines
        lines = lines[:max_lines]
        for i, line in enumerate(lines):
            needs_ellipsis = (cropped and i == len(lines) - 1) or text_width(d, line, point, variant) > width
            if needs_ellipsis:
                # Keep wrapping at word boundaries; for a rare unbroken token, omit it.
                while text_width(d, line + "…", point, variant) > width:
                    tokens = line.rsplit(" ", 1)
                    line = tokens[0] if len(tokens) == 2 else ""
                lines[i] = line.rstrip() + "…"
        return lines, cropped
    for size in (74, 67, 61, 55, 50):
        title_lines, cropped = wrapped(title, size, 1009, 3)
        if not cropped and (len(title_lines) < 3 or size <= 67):
            break
    step = size + 12
    title_y = 239 if len(title_lines) >= 2 else 264
    for j, line in enumerate(title_lines):
        paint(d, (87, title_y+j*step), line, size, "#ffffff")
    d.line((87, 421, 1110, 421), fill=pane, width=3)
    if facts:
        lines = wrapped(facts[0], 28, 964, 2 if len(facts) == 1 else 1, "Regular")[0]
        if len(facts) == 2:
            lines += wrapped(facts[1], 28, 964, 1, "Regular")[0]
        for j, line in enumerate(lines):
            y = 447 + j*40
            if j == 0 or len(facts) == 2:
                d.ellipse((88, y+9, 96, y+17), fill=accent)
            paint(d, (111, y+24), line, 28, "#e6eef9", "Regular")
    d.text((1110, 540), HOST, font=font(18), fill="#c0cfe2", anchor="rm")
    dst.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst, format="JPEG", quality=85, optimize=True)

def generate(root, sections):
    prefix = root / "share" / "posts"
    version = sha256(Path(__file__).read_bytes()).hexdigest()[:16]
    count = 0
    for section in sections:
        plans = []
        for page in sorted((root / section).glob("*.html")):
            relative = f"{section}/{page.name}"
            original = page.read_text(encoding="utf-8")
            title, category, facts = read_details(original, relative)
            key = sha256(json.dumps([version, relative, title, category, facts], ensure_ascii=False).encode()).hexdigest()[:24]
            name = key + ".jpg"
            asset = f"{ORIGIN}/share/posts/{section}/{name}"
            plans.append((page, original, patch_meta(original, asset, title), name, title, category, facts))
        directory = prefix / section
        for _, _, _, name, title, category, facts in plans:
            dst = directory / name
            if not dst.is_file():
                draw_cover(dst, title, category, facts)
        for page, original, updated, *_ in plans:
            if updated != original:
                page.write_text(updated, encoding="utf-8")
        keep = {p[3] for p in plans}
        for old in directory.glob("*.jpg"):
            if re.fullmatch(r'[a-f0-9]{24}\.jpg', old.name) and old.name not in keep:
                old.unlink()
        count += len(plans)
    return count

if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path.cwd())
    parser.add_argument("--section", choices=SECTIONS, action="append")
    args = parser.parse_args()
    print(f"Share previews ready: {generate(args.root, args.section or SECTIONS)}")

