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
SECTIONS = ("jobs", "study-guides")
SIZE = (1200, 630)
THEMES = {
    "भर्ती": ("#0c4b62", "#176b82", "#8ff4e0"),
    "परिणाम": ("#23491d", "#3b6927", "#ddf88a"),
    "प्रवेश पत्र": ("#37236d", "#513b91", "#e9ceff"),
    "महत्वपूर्ण अपडेट": ("#713126", "#913d2b", "#ffd792"),
    "अध्ययन मार्गदर्शिका": ("#16407a", "#235ea3", "#acdeff"),
    "नौकरी अपडेट": ("#16476c", "#1b6da8", "#ffe17f"),
    "पढ़ाई और अभ्यास": ("#503166", "#795296", "#fce0a0"),
    "हाईस्कूल और इंटरमीडिएट": ("#5a3d13", "#845e24", "#ffe19a"),
}
FALLBACKS = dict(zip(SECTIONS, ("नौकरी अपडेट", "अध्ययन मार्गदर्शिका")))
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
    if meta.canonical not in {f"{ORIGIN}/{relative}", f"{ORIGIN}/{relative.removesuffix('.html')}"}:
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
    bg, pane, accent = THEMES.get(category, ("#0c4b62", "#176b82", "#8ff4e0"))
    # A richer category-specific gradient, rendered once for each category.
    start, end = bytes.fromhex(bg[1:]), bytes.fromhex(pane[1:])
    strip = Image.new("RGB", (SIZE[0], 1))
    strip.putdata([tuple(round(a*(1-x/(SIZE[0]-1))+b*x/(SIZE[0]-1))
                         for a, b in zip(start, end)) for x in range(SIZE[0])])
    gradient = strip.resize(SIZE)
    im = gradient.copy()
    d = ImageDraw.Draw(im)
    # Larger, legible repeated brand marks without competing with the article title.
    watermark_font = font(30)
    ink = tuple(round(a * .74 + b * .26)
                for a, b in zip(bytes.fromhex(bg[1:]), bytes.fromhex("d6e3f3")))
    for row, y in enumerate(range(25, 620, 91)):
        for x in range(-135 + (row % 2)*120, 1201, 350):
            d.text((x, y), HOST, font=watermark_font, fill=ink)
    d.rounded_rectangle((37, 35, 1163, 595), radius=32, outline=pane, width=2)
    mask = Image.new("L", SIZE, 0)
    ImageDraw.Draw(mask).rounded_rectangle((62, 63, 1138, 600), radius=27, fill=255)
    im.paste(Image.blend(gradient, Image.new("RGB", SIZE, bg), .52), mask=mask)
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((62, 63, 1138, 600), radius=27, outline=accent, width=2)
    limit = 1138 - round(d.textlength(HOST, font=watermark_font))
    for row, y in enumerate(range(88, 540, 91)):
        for x in range(83 + (row % 2) * 100, limit, 350):
            d.text((x, y), HOST, font=watermark_font, fill=ink)
    category_width = round(text_width(d, category, 32)) + 44
    d.rounded_rectangle((86, 91, 86+category_width, 143), radius=14, fill=pane, outline=accent, width=2)
    paint(d, (108, 128), category, 32, accent)
    d.text((1107, 116), "SARKARI JOB ALERT", font=font(29), fill="#e6eef9", anchor="rm")
    return im, pane, accent

def brand_banner(d, pane, accent, category):
    d.rounded_rectangle((268, 531, 932, 594), radius=15, fill=pane, outline=accent, width=3)
    d.text((600, 563), HOST, font=font(52), fill="#ffffff", anchor="mm", stroke_width=1, stroke_fill=THEMES.get(category, ("#0c4b62", "#176b82", "#8ff4e0"))[0])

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
    # Keep a high-contrast domain badge readable even in small chat thumbnails.
    brand_banner(d, pane, accent, category)
    dst.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst, format="JPEG", quality=85, optimize=True)

def generate(root, sections):
    prefix = root / "share" / "posts"
    version = "a949eb7606e469dc"  # Update only when cover rendering changes, not URL metadata.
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

# Versioned header cards for all three main pages; retain the original JPEGs.
HUBS = (
    ("index.html", "home.jpg", "नौकरी अपडेट", "सरकारी नौकरी की हर खबर", ["भर्ती • एडमिट कार्ड • रिज़ल्ट"]),
    ("education.html", "exam-guide.jpg", "पढ़ाई और अभ्यास", "School & Exam Guide", ["अध्ययन सामग्री • उदाहरण • अभ्यास"]),
    ("up-board/index.html", "up-board.jpg", "हाईस्कूल और इंटरमीडिएट", "UP Board Class 10 & 12", ["रिज़ल्ट • टाइम टेबल • मॉडल पेपर"]),
)

def draw_hub_cover(dst, source_name, category, facts):
    from PIL import ImageDraw
    base, pane, accent = background(category)
    im = base.copy()
    d = ImageDraw.Draw(im)
    lines = {
        "home.jpg": ("सरकारी नौकरी", "की हर खबर"),
        "exam-guide.jpg": ("School &", "Exam Guide"),
        "up-board.jpg": ("UP Board", "Class 10 & 12"),
    }[source_name]
    for i, line in enumerate(lines):
        paint(d, (87, 250 + i*90), line, 80, "#ffffff")
    d.rounded_rectangle((832, 178, 1095, 423), radius=48, fill=pane, outline=accent, width=4)
    d.ellipse((861, 199, 1066, 404), outline=accent, width=2)
    if source_name == "home.jpg":
        # Bell silhouette.
        d.rounded_rectangle((925, 234, 1002, 331), radius=38, fill=accent)
        d.polygon(((925, 279), (1002, 279), (1010, 325), (1027, 339), (900, 339), (917, 325)), fill=accent)
        d.ellipse((950, 344, 978, 364), fill=accent)
    elif source_name == "exam-guide.jpg":
        # Two-page open book.
        d.rounded_rectangle((897, 250, 963, 347), radius=8, fill=accent)
        d.rounded_rectangle((967, 250, 1033, 347), radius=8, fill=accent)
        for y in (274, 295, 316):
            d.line((908, y, 950, y), fill=pane, width=5)
            d.line((978, y, 1022, y), fill=pane, width=5)
    else:
        # Board-exam checklist.
        d.rounded_rectangle((915, 239, 1015, 366), radius=12, fill=accent)
        d.rounded_rectangle((940, 227, 990, 247), radius=6, fill=accent)
        for y in (270, 304, 338):
            d.line((930, y, 941, y+9, 953, y-7), fill=pane, width=6, joint="curve")
            d.line((961, y, 1000, y), fill=pane, width=5)
    d.line((87, 421, 1110, 421), fill=pane, width=3)
    paint(d, (88, 482), facts[0], 32, "#f4f8ff", "Regular")
    brand_banner(d, pane, accent, category)
    dst.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst, format="JPEG", quality=88, optimize=True)

def generate_hubs(root):
    version = "a949eb7606e469dc"  # Update only when cover rendering changes, not URL metadata.
    count = 0
    for page_path, source_name, category, hub_title, facts in HUBS:
        page = root / page_path
        source = root / "share" / source_name
        if not page.is_file() or not source.is_file():
            raise FileNotFoundError(f"Hub page or image missing: {page_path}, {source_name}")
        original = page.read_text(encoding="utf-8")
        head_end = HEAD_END.search(original)
        if not head_end:
            raise ValueError(f"{page_path}: missing head")
        meta = Meta()
        meta.feed(original[:head_end.start()])
        title = meta.data.get("og:image:alt") or meta.data.get("og:title") or "Sarkari Job Alert"
        key = sha256(version.encode() + source.read_bytes()).hexdigest()[:24]
        name = f"{Path(source_name).stem}-{key}.jpg"
        dst = root / "share" / "posts" / "hubs" / name
        if not dst.is_file():
            draw_hub_cover(dst, source_name, category, facts)
        updated = patch_meta(original, f"{ORIGIN}/share/posts/hubs/{name}", title)
        if updated != original:
            page.write_text(updated, encoding="utf-8")
        count += 1
    return count

if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path.cwd())
    parser.add_argument("--section", choices=SECTIONS, action="append")
    args = parser.parse_args()
    print(f"Share previews ready: {generate(args.root, args.section or SECTIONS)}")
    if not args.section:
        print(f"Hub covers ready: {generate_hubs(args.root)}")

