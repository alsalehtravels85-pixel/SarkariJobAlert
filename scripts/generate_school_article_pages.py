#!/usr/bin/env python3
"""Generate crawlable, source-linked static pages for published study guides and education news."""
import html
import json
import os
import re
import sys
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse
from xml.etree.ElementTree import Element, SubElement, ElementTree, register_namespace
import requests

BASE = "https://sarkari-jobalert.com"
DB = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
ROOT = Path(".")
SITEMAP = ROOT / "sitemap-school-articles.xml"
MARKER = "<!-- SJA GENERATED SCHOOL ARTICLE -->"
PAGE_SIZE = 1000

def esc(value):
    return html.escape(str(value or "").strip(), quote=True)

def slugify(value):
    slug = re.sub(r"[^a-z0-9]+", "-", str(value or "").lower()).strip("-")
    return slug[:90] or "article"

def safe_https(value):
    try:
        parsed = urlparse(str(value or "").strip())
        return parsed.geturl() if parsed.scheme == "https" and parsed.netloc else ""
    except ValueError:
        return ""

def parsed_date(value):
    if not value:
        return ""
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")).date().isoformat()
    except (ValueError, TypeError):
        return ""

def display_date(value):
    value = parsed_date(value)
    if not value:
        return ""
    date_value = datetime.strptime(value, "%Y-%m-%d")
    months = ["जनवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"]
    return f"{date_value.day:02d} {months[date_value.month - 1]} {date_value.year}"

def article_path(row):
    kind = str(row.get("article_type") or "")
    folder = "study-guides" if kind == "study_guide" else "education-news"
    slug = slugify(row.get("slug") or row.get("title"))
    return f"/{folder}/{slug}-{row.get('id')}.html"

def inline_markdown(value):
    safe = esc(value)
    links = []
    def replace_link(match):
        label, url = match.group(1), match.group(2)
        if not safe_https(url):
            return label
        token = f"__SJA_LINK_{len(links)}__"
        links.append(f'<a href="{esc(url)}" target="_blank" rel="noopener noreferrer">{label}</a>')
        return token
    safe = re.sub(r"\[([^\]]+)\]\((https://[^)\s]+)\)", replace_link, safe)
    safe = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", safe)
    safe = re.sub(r"\*([^*]+)\*", r"<em>\1</em>", safe)
    safe = re.sub(r"\x60([^\x60]+)\x60", r"<code>\1</code>", safe)
    def linkify(match):
        raw = match.group(0)
        clean = raw.rstrip("),.;!?।")
        tail = raw[len(clean):]
        if not safe_https(clean):
            return raw
        return f'<a href="{esc(clean)}" target="_blank" rel="noopener noreferrer">{esc(clean)}</a>{tail}'
    safe = re.sub(r"https://[^\s<]+", linkify, safe)
    for index, link in enumerate(links):
        safe = safe.replace(f"__SJA_LINK_{index}__", link)
    return safe

def render_markdown(raw):
    output, paragraph, list_kind = [], [], ""
    def flush_paragraph():
        nonlocal paragraph
        if paragraph:
            joined = " ".join(inline_markdown(x) for x in paragraph)
            if re.search(r"प्रश्न\s*\d+", joined):
                joined = re.sub(r"\s+([कखगघ][.)])\s*", r"<br>\1 ", joined)
            output.append("<p>" + joined + "</p>")
            paragraph = []
    def close_list():
        nonlocal list_kind
        if list_kind:
            output.append(f"</{list_kind}>")
            list_kind = ""
    for raw_line in str(raw or "").replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        line = raw_line.strip()
        if not line:
            flush_paragraph()
            close_list()
            continue
        heading = re.match(r"^(#{1,4})\s+(.+)$", line)
        if heading:
            flush_paragraph()
            close_list()
            level = min(len(heading.group(1)) + 1, 5)
            output.append(f"<h{level}>{inline_markdown(heading.group(2))}</h{level}>")
            continue
        bullet = re.match(r"^[-*+]\s+(.+)$", line)
        ordered = re.match(r"^\d+[.)]\s+(.+)$", line)
        if bullet or ordered:
            flush_paragraph()
            wanted = "ul" if bullet else "ol"
            if list_kind != wanted:
                close_list()
                output.append(f"<{wanted}>")
                list_kind = wanted
            item = (bullet or ordered).group(1)
            output.append(f"<li>{inline_markdown(item)}</li>")
            continue
        close_list()
        paragraph.append(line)
    flush_paragraph()
    close_list()
    return "\n".join(output)

def fetch_rows():
    headers = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Accept": "application/json"}
    rows, offset = [], 0
    with requests.Session() as session:
        while True:
            response = session.get(
                f"{DB}/rest/v1/school_articles",
                headers={**headers, "Range-Unit": "items", "Range": f"{offset}-{offset + PAGE_SIZE - 1}"},
                params={
                    "select": "id,slug,title,excerpt,content,grade,subject,status,article_type,source_url,source_name,original_published_at,published_at,updated_at,created_at",
                    "status": "eq.published",
                    "order": "published_at.desc.nullslast,created_at.desc",
                    "limit": PAGE_SIZE,
                    "offset": offset,
                },
                timeout=(12, 35),
            )
            response.raise_for_status()
            batch = response.json()
            if not isinstance(batch, list):
                raise RuntimeError("Supabase school_articles response was not a list")
            rows.extend(batch)
            if len(batch) < PAGE_SIZE:
                break
            offset += PAGE_SIZE
    return rows

def render_page(row):
    kind = str(row.get("article_type") or "")
    is_news = kind == "news"
    folder_label = "शिक्षा समाचार" if is_news else "अध्ययन मार्गदर्शिका"
    back_path = "/education-news.html" if is_news else "/education.html"
    category = (
        display_grade(row.get("grade")) + " • " + display_subject(row.get("subject"))
        if not is_news else "शिक्षा समाचार"
    )
    title = esc(row.get("title"))
    excerpt = esc(re.sub(r"\s+", " ", str(row.get("excerpt") or ""))[:180])
    content = render_markdown(row.get("content"))
    visible_date = display_date(row.get("original_published_at") or row.get("published_at") or row.get("created_at"))
    source_url = safe_https(row.get("source_url"))
    source_name = esc(row.get("source_name"))
    path = article_path(row)
    schema = {
        "@context": "https://schema.org",
        "@type": "Article",
        "articleSection": folder_label,
        "inLanguage": "hi",
        "headline": str(row.get("title") or ""),
        "description": re.sub(r"\s+", " ", str(row.get("excerpt") or ""))[:180],
        "datePublished": row.get("original_published_at") or row.get("published_at") or row.get("created_at"),
        "dateModified": row.get("updated_at") or row.get("published_at") or row.get("created_at"),
        "mainEntityOfPage": BASE + path,
        "author": {"@type": "Organization", "name": "Sarkari Job Alert Editorial Desk"},
        "publisher": {"@type": "Organization", "name": "Sarkari Job Alert", "url": BASE + "/"},
    }
    schema_json = json.dumps(schema, ensure_ascii=False).replace("</", "<\\/")
    source_block = ""
    if is_news and source_url:
        source_block = (
            '<aside class="source"><strong>प्रकाशित स्रोत:</strong> '
            + (source_name + " · " if source_name else "")
            + f'<a href="{esc(source_url)}" target="_blank" rel="noopener noreferrer nofollow">मूल स्रोत देखें</a></aside>'
        )
    note = (
        "यह स्वतंत्र शिक्षा समाचार सार है। नीति, पात्रता या समय-सीमा पर निर्णय लेने से पहले संबंधित विभाग/संस्थान की मूल सूचना जाँचें।"
        if is_news else
        "यह अध्ययन सामग्री शैक्षणिक सहायता के लिए है। परीक्षा की तैयारी में अपने विश्वविद्यालय/बोर्ड के नवीनतम पाठ्यक्रम और निर्धारित पुस्तकों को प्राथमिकता दें।"
    )
    return f'''{MARKER}
<!doctype html>
<html lang="hi">
<head>
<meta charset="utf-8"><meta http-equiv="content-language" content="hi"><meta name="language" content="Hindi"><meta name="googlebot" content="index,follow"><meta property="og:locale" content="hi_IN"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="index,follow,max-image-preview:large">
<title>{title} | Sarkari Job Alert</title>
<meta name="description" content="{excerpt}">
<link rel="canonical" href="{BASE}{path}">
<meta property="article:section" content="{esc(folder_label)}"><meta property="og:type" content="article"><meta property="og:site_name" content="Sarkari Job Alert">
<meta property="og:title" content="{title}"><meta property="og:description" content="{excerpt}">
<meta property="og:url" content="{BASE}{path}">
<meta name="twitter:card" content="summary"><meta name="twitter:title" content="{title}">
<meta name="twitter:description" content="{excerpt}">
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9762635033302606" crossorigin="anonymous"></script>
<script type="application/ld+json">{schema_json}</script>
<style>
*{{box-sizing:border-box}}body{{margin:0;background:#f4f7fb;color:#172033;font:16px/1.8 system-ui,-apple-system,Segoe UI,sans-serif}}
header{{background:linear-gradient(120deg,#063b35,#087d63);color:#fff;padding:18px 16px}}.wrap{{max-width:900px;margin:auto;padding:0 16px}}
.brand{{color:#fff;text-decoration:none;font-size:19px;font-weight:800}}.brand span{{color:#a7f3d0}}
main{{padding:28px 0 40px}}article{{background:#fff;border:1px solid #dce7f8;border-radius:18px;padding:clamp(18px,4vw,32px);box-shadow:0 8px 28px #173a750d}}
.tag{{display:inline-block;background:#e5f0ff;color:#0954b5;border-radius:99px;padding:4px 11px;font-size:12px;font-weight:800}}
h1{{font-size:clamp(25px,5vw,36px);line-height:1.35;margin:13px 0 8px}}.meta{{color:#64748b;font-size:13px;margin-bottom:20px}}
.content{{color:#334155;overflow-wrap:anywhere}}.content h2,.content h3,.content h4,.content h5{{color:#123b7a;line-height:1.45;margin:25px 0 10px}}
.content p{{margin:0 0 15px}}.content ul,.content ol{{padding-left:25px;margin:8px 0 18px}}.content li{{margin:6px 0}}
.content a{{color:#075bd9;overflow-wrap:anywhere}}.content code{{background:#eef4ff;padding:2px 5px;border-radius:5px}}
.note,.source{{padding:13px 15px;border-radius:12px;background:#f1f7ff;border:1px solid #d8e8ff;color:#40536f;font-size:13px;margin:20px 0}}
.source a{{color:#075bd9}}.back{{display:inline-block;margin-top:22px;color:#075bd9;font-weight:800;text-decoration:none}}
footer{{padding:20px 16px;text-align:center;color:#64748b;font-size:13px}}footer a{{color:#075bd9;margin:0 7px}}
</style>
<script>
window.MathJax = {{tex: {{inlineMath: [['
<body>
<header><div class="wrap"><a class="brand" href="{BASE}/">Sarkari <span>Job Alert</span></a></div></header>
<main class="wrap"><article>
<span class="tag">{esc(category)}</span><h1>{title}</h1>
<div class="meta">{esc(folder_label)}{(" · " + esc(visible_date)) if visible_date else ""} · Sarkari Job Alert Editorial Desk</div>
{source_block}
<div class="note">{esc(note)}</div>
<div class="content sja-math-content">{content}</div>
<a class="back" href="{back_path}">← {folder_label} सूची पर वापस जाएँ</a>
</article></main>
<footer><a href="{BASE}/about.html">हमारे बारे में</a><a href="{BASE}/contact.html">संपर्क</a><a href="{BASE}/privacy.html">गोपनीयता नीति</a><a href="{BASE}/disclaimer.html">अस्वीकरण</a><a href="{BASE}/editorial-policy.html">संपादकीय नीति</a></footer>
</body></html>
'''

def replace_index_block(path, marker_name, replacement):
    path = Path(path)
    page = path.read_text(encoding="utf-8")
    start = f"<!-- {marker_name}_START -->"
    end = f"<!-- {marker_name}_END -->"
    if start not in page or end not in page:
        raise RuntimeError(f"Missing index markers in {path}: {marker_name}")
    before, rest = page.split(start, 1)
    _, after = rest.split(end, 1)
    page = before + start + "\n" + replacement + "\n" + end + after
    path.write_text(page, encoding="utf-8")

def display_grade(value):
    labels = {"Class 9": "कक्षा 9", "Class 10": "कक्षा 10", "Class 11": "कक्षा 11", "Class 12": "कक्षा 12"}
    return labels.get(str(value or "").strip(), str(value or "विद्यार्थी"))


def display_subject(value):
    labels = {"Mathematics": "गणित", "Science": "विज्ञान", "Hindi": "हिंदी", "English": "अंग्रेज़ी", "Social Science": "सामाजिक विज्ञान"}
    return labels.get(str(value or "").strip(), str(value or "सामान्य"))


def render_index_card(row, is_news=False, home=False):
    href = esc(article_path(row))
    title = esc(row.get("title"))
    excerpt = esc(re.sub(r"\s+", " ", str(row.get("excerpt") or ""))[:420])
    date = esc(display_date(row.get("original_published_at") or row.get("published_at") or row.get("created_at")))
    if is_news:
        source_name = esc(row.get("source_name") or "Education News")
        source_url = safe_https(row.get("source_url"))
        source_link = f'<a class="source-link" href="{esc(source_url)}" target="_blank" rel="noopener noreferrer nofollow">मूल स्रोत देखें ↗</a>' if source_url else ""
        if home:
            return (
                f'<article class="home-education-card"><span class="home-education-tag">{source_name}</span>'
                f'<h3><a href="{href}">{title}</a></h3><div class="home-education-meta"><span>शिक्षा समाचार</span><time>{date}</time></div>'
                f'<p>{excerpt}</p><a href="{href}">पूरा लेख पढ़ें ↗</a> {source_link}</article>'
            )
        return (
            f'<article class="news-card"><div class="news-meta"><span>{source_name}</span><time>{date}</time></div>'
            f'<h2><a href="{href}">{title}</a></h2><p>{excerpt}</p><a class="read-link" href="{href}">पूरा लेख पढ़ें →</a><br>{source_link}</article>'
        )
    tag = esc(display_grade(row.get("grade")) + " • " + display_subject(row.get("subject")) )
    if home:
        return (
            f'<article class="home-education-card"><span class="home-education-tag">{tag}</span>'
            f'<h3><a href="{href}">{title}</a></h3><div class="home-education-meta"><span>अध्ययन मार्गदर्शिका</span><time>{date}</time></div>'
            f'<p>{excerpt}</p><a href="{href}">पूरा लेख पढ़ें ↗</a></article>'
        )
    return (
        f'<article class="edu-card"><span class="edu-tag">{tag}</span><h2><a href="{href}">{title}</a></h2>'
        f'<div class="edu-meta">अध्ययन मार्गदर्शिका · {date} · Sarkari Job Alert Editorial Desk</div><p>{excerpt}</p>'
        f'<a href="{href}">पूरा लेख पढ़ें →</a></article>'
    )

def main():
    if not DB or not KEY:
        print("ERROR: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing")
        return 2
    rows = fetch_rows()
    included = []
    expected = {"study_guide": ROOT / "study-guides", "news": ROOT / "education-news"}
    for row in rows:
        kind = str(row.get("article_type") or "")
        if kind not in expected or not row.get("id") or not str(row.get("title") or "").strip():
            continue
        if len(str(row.get("content") or "").strip()) < 1000:
            continue
        directory = expected[kind]
        directory.mkdir(parents=True, exist_ok=True)
        path = ROOT / article_path(row).lstrip("/")
        path.write_text(render_page(row), encoding="utf-8")
        included.append(row)

    guides = [row for row in included if row.get("article_type") == "study_guide"]
    news = [row for row in included if row.get("article_type") == "news"]
    replace_index_block(ROOT / "education.html", "SJA_GUIDE_INDEX", "\n".join(render_index_card(row) for row in guides) or '<div class="edu-empty">अभी कोई प्रकाशित अध्ययन सामग्री उपलब्ध नहीं है।</div>')
    replace_index_block(ROOT / "education-news.html", "SJA_NEWS_INDEX", "\n".join(render_index_card(row, is_news=True) for row in news) or '<div class="news-empty">अभी कोई प्रकाशित शिक्षा समाचार उपलब्ध नहीं है।</div>')
    replace_index_block(ROOT / "index.html", "SJA_HOME_GUIDES", "\n".join(render_index_card(row, home=True) for row in guides[:4]) or '<div class="loading-card">अभी कोई प्रकाशित अध्ययन मार्गदर्शिका उपलब्ध नहीं है।</div>')
    replace_index_block(ROOT / "index.html", "SJA_HOME_NEWS", "\n".join(render_index_card(row, is_news=True, home=True) for row in news[:4]) or '<div class="loading-card">अभी कोई प्रकाशित शिक्षा समाचार उपलब्ध नहीं है।</div>')
    print(f"Static article directories refreshed | guides: {len(guides)} | news: {len(news)}")
    # Remove only pages carrying this generator's marker; never touch unrelated files.
    for directory in expected.values():
        if directory.exists():
            for path in directory.glob("*.html"):
                try:
                    if MARKER in path.read_text(encoding="utf-8")[:300]:
                        if not any(article_path(row).lstrip("/") == str(path) for row in included):
                            path.unlink()
                except (OSError, UnicodeError):
                    continue

    register_namespace("", "http://www.sitemaps.org/schemas/sitemap/0.9")
    root = Element("{http://www.sitemaps.org/schemas/sitemap/0.9}urlset")
    for row in included:
        node = SubElement(root, "{http://www.sitemaps.org/schemas/sitemap/0.9}url")
        SubElement(node, "{http://www.sitemaps.org/schemas/sitemap/0.9}loc").text = BASE + article_path(row)
        lastmod = parsed_date(row.get("updated_at") or row.get("published_at") or row.get("created_at"))
        if lastmod:
            SubElement(node, "{http://www.sitemaps.org/schemas/sitemap/0.9}lastmod").text = lastmod
    ElementTree(root).write(SITEMAP, encoding="utf-8", xml_declaration=True)
    print(f"SCHOOL ARTICLE PAGES GENERATED | fetched: {len(rows)} | published crawlable pages: {len(included)} | sitemap: {SITEMAP}")
    return 0

if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print("SCHOOL ARTICLE GENERATION ERROR:", str(exc)[:500])
        sys.exit(1)
, '
<body>
<header><div class="wrap"><a class="brand" href="{BASE}/">Sarkari <span>Job Alert</span></a></div></header>
<main class="wrap"><article>
<span class="tag">{esc(category)}</span><h1>{title}</h1>
<div class="meta">{esc(folder_label)}{(" · " + esc(visible_date)) if visible_date else ""} · Sarkari Job Alert Editorial Desk</div>
{source_block}
<div class="note">{esc(note)}</div>
<div class="content">{content}</div>
<a class="back" href="{back_path}">← {folder_label} सूची पर वापस जाएँ</a>
</article></main>
<footer><a href="{BASE}/about.html">हमारे बारे में</a><a href="{BASE}/contact.html">संपर्क</a><a href="{BASE}/privacy.html">गोपनीयता नीति</a><a href="{BASE}/disclaimer.html">अस्वीकरण</a><a href="{BASE}/editorial-policy.html">संपादकीय नीति</a></footer>
</body></html>
'''

def replace_index_block(path, marker_name, replacement):
    path = Path(path)
    page = path.read_text(encoding="utf-8")
    start = f"<!-- {marker_name}_START -->"
    end = f"<!-- {marker_name}_END -->"
    if start not in page or end not in page:
        raise RuntimeError(f"Missing index markers in {path}: {marker_name}")
    before, rest = page.split(start, 1)
    _, after = rest.split(end, 1)
    page = before + start + "\n" + replacement + "\n" + end + after
    path.write_text(page, encoding="utf-8")

def display_grade(value):
    labels = {"Class 9": "कक्षा 9", "Class 10": "कक्षा 10", "Class 11": "कक्षा 11", "Class 12": "कक्षा 12"}
    return labels.get(str(value or "").strip(), str(value or "विद्यार्थी"))


def display_subject(value):
    labels = {"Mathematics": "गणित", "Science": "विज्ञान", "Hindi": "हिंदी", "English": "अंग्रेज़ी", "Social Science": "सामाजिक विज्ञान"}
    return labels.get(str(value or "").strip(), str(value or "सामान्य"))


def render_index_card(row, is_news=False, home=False):
    href = esc(article_path(row))
    title = esc(row.get("title"))
    excerpt = esc(re.sub(r"\s+", " ", str(row.get("excerpt") or ""))[:420])
    date = esc(display_date(row.get("original_published_at") or row.get("published_at") or row.get("created_at")))
    if is_news:
        source_name = esc(row.get("source_name") or "Education News")
        source_url = safe_https(row.get("source_url"))
        source_link = f'<a class="source-link" href="{esc(source_url)}" target="_blank" rel="noopener noreferrer nofollow">मूल स्रोत देखें ↗</a>' if source_url else ""
        if home:
            return (
                f'<article class="home-education-card"><span class="home-education-tag">{source_name}</span>'
                f'<h3><a href="{href}">{title}</a></h3><div class="home-education-meta"><span>शिक्षा समाचार</span><time>{date}</time></div>'
                f'<p>{excerpt}</p><a href="{href}">पूरा लेख पढ़ें ↗</a> {source_link}</article>'
            )
        return (
            f'<article class="news-card"><div class="news-meta"><span>{source_name}</span><time>{date}</time></div>'
            f'<h2><a href="{href}">{title}</a></h2><p>{excerpt}</p><a class="read-link" href="{href}">पूरा लेख पढ़ें →</a><br>{source_link}</article>'
        )
    tag = esc(display_grade(row.get("grade")) + " • " + display_subject(row.get("subject")) )
    if home:
        return (
            f'<article class="home-education-card"><span class="home-education-tag">{tag}</span>'
            f'<h3><a href="{href}">{title}</a></h3><div class="home-education-meta"><span>अध्ययन मार्गदर्शिका</span><time>{date}</time></div>'
            f'<p>{excerpt}</p><a href="{href}">पूरा लेख पढ़ें ↗</a></article>'
        )
    return (
        f'<article class="edu-card"><span class="edu-tag">{tag}</span><h2><a href="{href}">{title}</a></h2>'
        f'<div class="edu-meta">अध्ययन मार्गदर्शिका · {date} · Sarkari Job Alert Editorial Desk</div><p>{excerpt}</p>'
        f'<a href="{href}">पूरा लेख पढ़ें →</a></article>'
    )

def main():
    if not DB or not KEY:
        print("ERROR: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing")
        return 2
    rows = fetch_rows()
    included = []
    expected = {"study_guide": ROOT / "study-guides", "news": ROOT / "education-news"}
    for row in rows:
        kind = str(row.get("article_type") or "")
        if kind not in expected or not row.get("id") or not str(row.get("title") or "").strip():
            continue
        if len(str(row.get("content") or "").strip()) < 1000:
            continue
        directory = expected[kind]
        directory.mkdir(parents=True, exist_ok=True)
        path = ROOT / article_path(row).lstrip("/")
        path.write_text(render_page(row), encoding="utf-8")
        included.append(row)

    guides = [row for row in included if row.get("article_type") == "study_guide"]
    news = [row for row in included if row.get("article_type") == "news"]
    replace_index_block(ROOT / "education.html", "SJA_GUIDE_INDEX", "\n".join(render_index_card(row) for row in guides) or '<div class="edu-empty">अभी कोई प्रकाशित अध्ययन सामग्री उपलब्ध नहीं है।</div>')
    replace_index_block(ROOT / "education-news.html", "SJA_NEWS_INDEX", "\n".join(render_index_card(row, is_news=True) for row in news) or '<div class="news-empty">अभी कोई प्रकाशित शिक्षा समाचार उपलब्ध नहीं है।</div>')
    replace_index_block(ROOT / "index.html", "SJA_HOME_GUIDES", "\n".join(render_index_card(row, home=True) for row in guides[:4]) or '<div class="loading-card">अभी कोई प्रकाशित अध्ययन मार्गदर्शिका उपलब्ध नहीं है।</div>')
    replace_index_block(ROOT / "index.html", "SJA_HOME_NEWS", "\n".join(render_index_card(row, is_news=True, home=True) for row in news[:4]) or '<div class="loading-card">अभी कोई प्रकाशित शिक्षा समाचार उपलब्ध नहीं है।</div>')
    print(f"Static article directories refreshed | guides: {len(guides)} | news: {len(news)}")
    # Remove only pages carrying this generator's marker; never touch unrelated files.
    for directory in expected.values():
        if directory.exists():
            for path in directory.glob("*.html"):
                try:
                    if MARKER in path.read_text(encoding="utf-8")[:300]:
                        if not any(article_path(row).lstrip("/") == str(path) for row in included):
                            path.unlink()
                except (OSError, UnicodeError):
                    continue

    register_namespace("", "http://www.sitemaps.org/schemas/sitemap/0.9")
    root = Element("{http://www.sitemaps.org/schemas/sitemap/0.9}urlset")
    for row in included:
        node = SubElement(root, "{http://www.sitemaps.org/schemas/sitemap/0.9}url")
        SubElement(node, "{http://www.sitemaps.org/schemas/sitemap/0.9}loc").text = BASE + article_path(row)
        lastmod = parsed_date(row.get("updated_at") or row.get("published_at") or row.get("created_at"))
        if lastmod:
            SubElement(node, "{http://www.sitemaps.org/schemas/sitemap/0.9}lastmod").text = lastmod
    ElementTree(root).write(SITEMAP, encoding="utf-8", xml_declaration=True)
    print(f"SCHOOL ARTICLE PAGES GENERATED | fetched: {len(rows)} | published crawlable pages: {len(included)} | sitemap: {SITEMAP}")
    return 0

if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print("SCHOOL ARTICLE GENERATION ERROR:", str(exc)[:500])
        sys.exit(1)
], ['\\(', '\\)']], displayMath: [['$', '$'], ['\\[', '\\]']], processEscapes: true}}, options: {{ignoreHtmlClass: '.*', processHtmlClass: 'sja-math-content'}}}};
</script>
<script defer src="https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-chtml.js"></script>
<style>.sja-math-content mjx-container{{max-width:100%;overflow-x:auto;overflow-y:hidden}}.sja-math-content mjx-container[display="true"]{{padding:6px 0}}</style>
</head>
<body>
<header><div class="wrap"><a class="brand" href="{BASE}/">Sarkari <span>Job Alert</span></a></div></header>
<main class="wrap"><article>
<span class="tag">{esc(category)}</span><h1>{title}</h1>
<div class="meta">{esc(folder_label)}{(" · " + esc(visible_date)) if visible_date else ""} · Sarkari Job Alert Editorial Desk</div>
{source_block}
<div class="note">{esc(note)}</div>
<div class="content">{content}</div>
<a class="back" href="{back_path}">← {folder_label} सूची पर वापस जाएँ</a>
</article></main>
<footer><a href="{BASE}/about.html">हमारे बारे में</a><a href="{BASE}/contact.html">संपर्क</a><a href="{BASE}/privacy.html">गोपनीयता नीति</a><a href="{BASE}/disclaimer.html">अस्वीकरण</a><a href="{BASE}/editorial-policy.html">संपादकीय नीति</a></footer>
</body></html>
'''

def replace_index_block(path, marker_name, replacement):
    path = Path(path)
    page = path.read_text(encoding="utf-8")
    start = f"<!-- {marker_name}_START -->"
    end = f"<!-- {marker_name}_END -->"
    if start not in page or end not in page:
        raise RuntimeError(f"Missing index markers in {path}: {marker_name}")
    before, rest = page.split(start, 1)
    _, after = rest.split(end, 1)
    page = before + start + "\n" + replacement + "\n" + end + after
    path.write_text(page, encoding="utf-8")

def display_grade(value):
    labels = {"Class 9": "कक्षा 9", "Class 10": "कक्षा 10", "Class 11": "कक्षा 11", "Class 12": "कक्षा 12"}
    return labels.get(str(value or "").strip(), str(value or "विद्यार्थी"))


def display_subject(value):
    labels = {"Mathematics": "गणित", "Science": "विज्ञान", "Hindi": "हिंदी", "English": "अंग्रेज़ी", "Social Science": "सामाजिक विज्ञान"}
    return labels.get(str(value or "").strip(), str(value or "सामान्य"))


def render_index_card(row, is_news=False, home=False):
    href = esc(article_path(row))
    title = esc(row.get("title"))
    excerpt = esc(re.sub(r"\s+", " ", str(row.get("excerpt") or ""))[:420])
    date = esc(display_date(row.get("original_published_at") or row.get("published_at") or row.get("created_at")))
    if is_news:
        source_name = esc(row.get("source_name") or "Education News")
        source_url = safe_https(row.get("source_url"))
        source_link = f'<a class="source-link" href="{esc(source_url)}" target="_blank" rel="noopener noreferrer nofollow">मूल स्रोत देखें ↗</a>' if source_url else ""
        if home:
            return (
                f'<article class="home-education-card"><span class="home-education-tag">{source_name}</span>'
                f'<h3><a href="{href}">{title}</a></h3><div class="home-education-meta"><span>शिक्षा समाचार</span><time>{date}</time></div>'
                f'<p>{excerpt}</p><a href="{href}">पूरा लेख पढ़ें ↗</a> {source_link}</article>'
            )
        return (
            f'<article class="news-card"><div class="news-meta"><span>{source_name}</span><time>{date}</time></div>'
            f'<h2><a href="{href}">{title}</a></h2><p>{excerpt}</p><a class="read-link" href="{href}">पूरा लेख पढ़ें →</a><br>{source_link}</article>'
        )
    tag = esc(display_grade(row.get("grade")) + " • " + display_subject(row.get("subject")) )
    if home:
        return (
            f'<article class="home-education-card"><span class="home-education-tag">{tag}</span>'
            f'<h3><a href="{href}">{title}</a></h3><div class="home-education-meta"><span>अध्ययन मार्गदर्शिका</span><time>{date}</time></div>'
            f'<p>{excerpt}</p><a href="{href}">पूरा लेख पढ़ें ↗</a></article>'
        )
    return (
        f'<article class="edu-card"><span class="edu-tag">{tag}</span><h2><a href="{href}">{title}</a></h2>'
        f'<div class="edu-meta">अध्ययन मार्गदर्शिका · {date} · Sarkari Job Alert Editorial Desk</div><p>{excerpt}</p>'
        f'<a href="{href}">पूरा लेख पढ़ें →</a></article>'
    )

def main():
    if not DB or not KEY:
        print("ERROR: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing")
        return 2
    rows = fetch_rows()
    included = []
    expected = {"study_guide": ROOT / "study-guides", "news": ROOT / "education-news"}
    for row in rows:
        kind = str(row.get("article_type") or "")
        if kind not in expected or not row.get("id") or not str(row.get("title") or "").strip():
            continue
        if len(str(row.get("content") or "").strip()) < 1000:
            continue
        directory = expected[kind]
        directory.mkdir(parents=True, exist_ok=True)
        path = ROOT / article_path(row).lstrip("/")
        path.write_text(render_page(row), encoding="utf-8")
        included.append(row)

    guides = [row for row in included if row.get("article_type") == "study_guide"]
    news = [row for row in included if row.get("article_type") == "news"]
    replace_index_block(ROOT / "education.html", "SJA_GUIDE_INDEX", "\n".join(render_index_card(row) for row in guides) or '<div class="edu-empty">अभी कोई प्रकाशित अध्ययन सामग्री उपलब्ध नहीं है।</div>')
    replace_index_block(ROOT / "education-news.html", "SJA_NEWS_INDEX", "\n".join(render_index_card(row, is_news=True) for row in news) or '<div class="news-empty">अभी कोई प्रकाशित शिक्षा समाचार उपलब्ध नहीं है।</div>')
    replace_index_block(ROOT / "index.html", "SJA_HOME_GUIDES", "\n".join(render_index_card(row, home=True) for row in guides[:4]) or '<div class="loading-card">अभी कोई प्रकाशित अध्ययन मार्गदर्शिका उपलब्ध नहीं है।</div>')
    replace_index_block(ROOT / "index.html", "SJA_HOME_NEWS", "\n".join(render_index_card(row, is_news=True, home=True) for row in news[:4]) or '<div class="loading-card">अभी कोई प्रकाशित शिक्षा समाचार उपलब्ध नहीं है।</div>')
    print(f"Static article directories refreshed | guides: {len(guides)} | news: {len(news)}")
    # Remove only pages carrying this generator's marker; never touch unrelated files.
    for directory in expected.values():
        if directory.exists():
            for path in directory.glob("*.html"):
                try:
                    if MARKER in path.read_text(encoding="utf-8")[:300]:
                        if not any(article_path(row).lstrip("/") == str(path) for row in included):
                            path.unlink()
                except (OSError, UnicodeError):
                    continue

    register_namespace("", "http://www.sitemaps.org/schemas/sitemap/0.9")
    root = Element("{http://www.sitemaps.org/schemas/sitemap/0.9}urlset")
    for row in included:
        node = SubElement(root, "{http://www.sitemaps.org/schemas/sitemap/0.9}url")
        SubElement(node, "{http://www.sitemaps.org/schemas/sitemap/0.9}loc").text = BASE + article_path(row)
        lastmod = parsed_date(row.get("updated_at") or row.get("published_at") or row.get("created_at"))
        if lastmod:
            SubElement(node, "{http://www.sitemaps.org/schemas/sitemap/0.9}lastmod").text = lastmod
    ElementTree(root).write(SITEMAP, encoding="utf-8", xml_declaration=True)
    print(f"SCHOOL ARTICLE PAGES GENERATED | fetched: {len(rows)} | published crawlable pages: {len(included)} | sitemap: {SITEMAP}")
    return 0

if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print("SCHOOL ARTICLE GENERATION ERROR:", str(exc)[:500])
        sys.exit(1)
