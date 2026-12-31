#!/usr/bin/env python3
"""Generate crawlable static pages for published study guides."""
import html
import json
import os
import re
import sys
from datetime import datetime
from zoneinfo import ZoneInfo
from pathlib import Path
from urllib.parse import urlparse
from xml.etree.ElementTree import Element, SubElement, ElementTree, register_namespace
import requests

BASE = "https://sarkari-jobalert.com"
POST_THEME_CSS = r'''/* Sarkari Job Alert public article theme: static CSS, no images or animation. */
header{background:linear-gradient(110deg,#0a285d,#1557ad 64%,#43318a);padding:14px 16px;border-bottom:3px solid #d4e3f8}
header .wrap{max-width:960px}.brand{font-size:20px;letter-spacing:-.25px}.brand span{color:#ffdc62}
main.wrap{max-width:960px;padding:24px 16px 36px}
main.wrap>article{background:#fff;border:1px solid #cbdbee;border-top:4px solid #2465b5;border-radius:18px;padding:clamp(18px,4vw,34px);box-shadow:0 10px 32px #173b7014}
article>.tag{display:inline-flex;align-items:center;max-width:100%;border:1px solid #c6dafa;border-radius:6px;background:#eaf2ff;color:#174d96;padding:5px 11px;font-size:12px;font-weight:800;letter-spacing:.15px}
article>h1{font-size:clamp(25px,4.4vw,37px);line-height:1.32;letter-spacing:-.4px;color:#15345f;margin:13px 0 9px;overflow-wrap:anywhere}
article>.dept{color:#425b78;font-weight:650;margin:0 0 8px}
article>.meta{font-size:12.5px;line-height:1.65;color:#536783;margin:0 0 20px;padding-bottom:14px;border-bottom:1px solid #dce6f2}
article>table{width:100%;table-layout:fixed;border-collapse:separate;border-spacing:0;margin:18px 0 24px;border:1px solid #cadcf1;border-radius:12px;overflow:hidden;background:#fff}
article>table th,article>table td{padding:12px 13px;border-bottom:1px solid #dce8f5;text-align:left;vertical-align:top;overflow-wrap:anywhere}
article>table th{width:34%;background:#eaf2ff;color:#244b7a;font-size:14px;font-weight:750}
article>table td{background:#fff;color:#243c58;font-weight:550;line-height:1.6}
article>table tr:nth-child(even) td{background:#f8fbff}
article>table tr:last-child th,article>table tr:last-child td{border-bottom:0}
article>h2,.description h2,.content h2{font-size:21px;line-height:1.45;color:#173d70;margin:24px 0 14px;padding:10px 13px;border-left:4px solid #2866b3;background:#eef4fd;border-radius:0 8px 8px 0}
.description:has(>p,>h3,>ul,>ol){white-space:normal}
.description,.content{color:#334155;font-size:16px;line-height:1.8;overflow-wrap:anywhere}
.description h3,.content h3{font-size:18px;line-height:1.48;color:#173d70;margin:23px 0 10px;padding-left:10px;border-left:3px solid #8daedc}
.description p,.content p{margin:0 0 13px}
.description ul,.description ol,.content ul,.content ol{padding-left:23px;margin:8px 0 16px}
.description li,.content li{margin:5px 0}
.description a,.content a,.source a{color:#1459a8;text-decoration:underline;text-underline-offset:2px;overflow-wrap:anywhere}
.description strong,.content strong{color:#203c61;font-weight:750}
.actions{gap:9px;flex-wrap:wrap;margin:24px 0 0;padding-top:16px;border-top:1px solid #dbe5f2}
.action{max-width:100%;white-space:normal;overflow-wrap:anywhere;background:#1756a2;border:1px solid #154a8b;padding:10px 15px;border-radius:9px;color:#fff;text-decoration:none;font-weight:750;box-shadow:none}
.action:focus-visible,.description a:focus-visible,.content a:focus-visible{outline:2px solid #2b69b2;outline-offset:3px}
article>.note,.source{background:#f5f8fc;border:1px solid #d4e2f2;border-left:3px solid #7e9bc6;border-radius:9px;color:#40536f;line-height:1.65}
.related-jobs{margin-top:24px;padding-top:12px;border-top:1px solid #dbe5f2}
.related-jobs h2{font-size:19px;color:#173d70}
footer{line-height:1.8}footer a{white-space:normal}
@media(max-width:560px){header{padding:11px 12px}header .wrap{padding:0 4px}main.wrap{padding:12px 9px 24px}main.wrap>article{border-radius:13px;padding:15px 12px}article>h1{font-size:clamp(22px,5.8vw,29px);letter-spacing:-.2px}article>.meta{font-size:12px;margin-bottom:14px;padding-bottom:12px}article>table{margin:14px 0 20px}article>table th{width:38%;font-size:12.5px}article>table th,article>table td{padding:9px 8px;font-size:13px}article>h2,.description h2,.content h2{font-size:19px;padding:8px 10px;margin:20px 0 12px}.description h3,.content h3{font-size:17px;margin:20px 0 8px}.description,.content{font-size:15px;line-height:1.72}.actions .action{font-size:13px;padding:9px 12px}}
'''
POST_THEME_MARKER = '<style id="sja-post-theme-v1">'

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
    folder = "study-guides"
    slug = slugify(row.get("slug") or row.get("title"))
    return f"/{folder}/{slug}-{row.get('id')}"


def protect_math(value):
    """Keep TeX out of Markdown parsing; render native MathML at build time."""
    formulas = []
    def replace(match):
        tex = next(x for x in match.groups() if x is not None)
        try:
            from latex2mathml.converter import convert
            markup = convert(tex.strip())
        except Exception:
            markup = esc(match.group(0))
        token = f"__SJA_MATH_{len(formulas)}__"
        formulas.append(markup)
        return token
    value = re.sub(r"\$\$([^$]+)\$\$|(?<!\\)\$([^$\n]+)\$|\\\((.+?)\\\)|\\\[(.+?)\\\]", replace, str(value or ""))
    def restore(markup):
        return re.sub(r"__SJA_MATH_(\d+)__", lambda m: formulas[int(m.group(1))], markup)
    return value, restore

def inline_markdown(value):
    value, restore_math = protect_math(value)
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
    return restore_math(safe)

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
                    "article_type": "eq.study_guide",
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
    folder_label = "अध्ययन मार्गदर्शिका"
    back_path = "/education"
    category = display_grade(row.get("grade")) + " • " + display_subject(row.get("subject"))
    title = esc(row.get("title"))
    excerpt = esc(re.sub(r"\s+", " ", str(row.get("excerpt") or ""))[:180])
    content = render_markdown(row.get("content"))
    visible_date = display_date(row.get("original_published_at") or row.get("published_at") or row.get("created_at"))
    update_date = display_date(row.get("updated_at"))
    update_label = (" · अंतिम अपडेट: " + esc(update_date)) if update_date and update_date != visible_date else ""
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
    note = "यह अध्ययन सामग्री शैक्षणिक सहायता के लिए है। परीक्षा की तैयारी में अपने विश्वविद्यालय/बोर्ड के नवीनतम पाठ्यक्रम और निर्धारित पुस्तकों को प्राथमिकता दें।"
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
*{{box-sizing:border-box}}body{{margin:0;background:#f4f7fb;background-image:radial-gradient(ellipse at 0% 0%,#dceaff 0,transparent 49%),radial-gradient(ellipse at 100% 0%,#e6e4fa 0,transparent 46%),linear-gradient(135deg,#edf5ff 0%,#fcfdff 54%,#eaf5f5 100%);color:#172033;font:16px/1.8 system-ui,-apple-system,Segoe UI,sans-serif}}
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
window.MathJax = {{tex: {{inlineMath: [['$', '$'], ['\\\\(', '\\\\)']], displayMath: [['$$', '$$'], ['\\\\[', '\\\\]']], processEscapes: true}}, options: {{ignoreHtmlClass: '.*', processHtmlClass: 'sja-math-content'}}}};
</script>
<script defer src="https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-chtml.js"></script>
<style>.sja-math-content math{{max-width:100%;overflow-x:auto;font-size:1.05em}}.sja-math-content mjx-container{{max-width:100%;overflow-x:auto;overflow-y:hidden}}.sja-math-content mjx-container[display="true"]{{padding:6px 0}}</style>
<style id="sja-post-theme-v1">{POST_THEME_CSS}</style>
</head>
<body>
<header><div class="wrap"><a class="brand" href="{BASE}/">Sarkari <span>Job Alert</span></a></div></header>
<main class="wrap"><article>
<span class="tag">{esc(category)}</span><h1>{title}</h1>
<div class="meta">{esc(folder_label)}{(" · " + esc(visible_date)) if visible_date else ""}{update_label} · Sarkari Job Alert Editorial Desk</div>

<div class="note">{esc(note)}</div>
<div class="content">{content}</div>
<a class="back" href="{back_path}">← {folder_label} सूची पर वापस जाएँ</a>
</article></main>
<footer><a href="{BASE}/about">हमारे बारे में</a><a href="{BASE}/contact">संपर्क</a><a href="{BASE}/privacy">गोपनीयता नीति</a><a href="{BASE}/disclaimer">अस्वीकरण</a><a href="{BASE}/editorial-policy">संपादकीय नीति</a></footer>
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
    if marker_name == "SJA_GUIDE_INDEX":
        count = replacement.count('<article class="edu-card">')
        page, updates = re.subn(
            r'(<span id="eduCount" class="result-count">)[^<]*(</span>)',
            lambda match: f"{match[1]}{count} अध्ययन मार्गदर्शिकाएँ{match[2]}",
            page,
        )
        if updates != 1:
            raise RuntimeError(f"Expected one guide count in {path}, got {updates}")
    path.write_text(page, encoding="utf-8")

def display_grade(value):
    labels = {"Class 9": "कक्षा 9", "Class 10": "कक्षा 10", "Class 11": "कक्षा 11", "Class 12": "कक्षा 12"}
    return labels.get(str(value or "").strip(), str(value or "विद्यार्थी"))


def display_subject(value):
    labels = {"Mathematics": "गणित", "Science": "विज्ञान", "Hindi": "हिंदी", "English": "अंग्रेज़ी", "Social Science": "सामाजिक विज्ञान"}
    return labels.get(str(value or "").strip(), str(value or "सामान्य"))


def render_index_card(row, home=False):
    href = esc(article_path(row))
    title = esc(row.get("title"))
    excerpt = esc(re.sub(r"\s+", " ", str(row.get("excerpt") or ""))[:420])
    date = esc(display_date(row.get("original_published_at") or row.get("published_at") or row.get("created_at")))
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
    expected = {"study_guide": ROOT / "study-guides"}
    for row in rows:
        kind = str(row.get("article_type") or "")
        if kind not in expected or not row.get("id") or not str(row.get("title") or "").strip():
            continue
        if len(str(row.get("content") or "").strip()) < 1000:
            continue
        directory = expected[kind]
        directory.mkdir(parents=True, exist_ok=True)
        path = ROOT / (article_path(row).lstrip("/") + ".html")
        path.write_text(render_page(row), encoding="utf-8")
        included.append(row)

    guides = [row for row in included if row.get("article_type") == "study_guide"]
    replace_index_block(ROOT / "education.html", "SJA_GUIDE_INDEX", "\n".join(render_index_card(row) for row in guides) or '<div class="edu-empty">अभी कोई प्रकाशित अध्ययन सामग्री उपलब्ध नहीं है।</div>')
    replace_index_block(ROOT / "index.html", "SJA_HOME_GUIDES", "\n".join(render_index_card(row, home=True) for row in guides[:4]) or '<div class="loading-card">अभी कोई प्रकाशित अध्ययन मार्गदर्शिका उपलब्ध नहीं है।</div>')
    print(f"Static article directories refreshed | guides: {len(guides)}")
    # Remove only pages carrying this generator's marker; never touch unrelated files.
    for directory in expected.values():
        if directory.exists():
            for path in directory.glob("*.html"):
                try:
                    if MARKER in path.read_text(encoding="utf-8")[:300]:
                        if not any(ROOT / (article_path(row).lstrip("/") + ".html") == path for row in included):
                            path.unlink()
                except (OSError, UnicodeError):
                    continue

    # Preserve old shared .html URLs as permanent redirects to the public route.
    redirects = ROOT / "_redirects"
    begin = "# BEGIN generated SarkariJobAlert study guide URL redirects"
    end = "# END generated SarkariJobAlert study guide URL redirects"
    current = redirects.read_text(encoding="utf-8") if redirects.exists() else ""
    if begin in current and end in current:
        before = current.split(begin, 1)[0].rstrip()
        after = current.split(end, 1)[1].lstrip()
        current = "\n".join(part for part in (before, after) if part)
    rules = [f"{article_path(row)}.html {article_path(row)} 301" for row in included]
    block = "\n".join([begin, *sorted(set(rules)), end])
    redirects.write_text((current.rstrip() + "\n" if current.strip() else "") + block + "\n", encoding="utf-8")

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
