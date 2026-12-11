#!/usr/bin/env python3
"""Generate crawlable static detail pages for published job records.

Run only in a trusted GitHub Actions environment with Supabase secrets.
Current owner-approved published set was re-audited at 16 records on 2026-11-11.
Never exposes credentials in generated HTML. Draft and expired vacancy rows
are excluded. Generated output is intended for the Cloudflare Pages upload.
"""
import html
import json
import os
import re
import sys
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import requests

BASE = "https://sarkari-jobalert.com"
DB = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
OUT = Path("jobs")
TODAY = datetime.now(ZoneInfo("Asia/Kolkata")).date()
PAGE_SIZE = 1000


def esc(value):
    return html.escape(str(value or "").strip(), quote=True)


def slugify(value):
    slug = re.sub(r"[^a-z0-9]+", "-", str(value or "").lower()).strip("-")
    return slug[:70] or "update"


# Keep this already-indexed URL stable even when its display title is corrected.
STABLE_JOB_SLUGS = {
    "92b5ba65-5e52-4437-843d-ed9dc99d4b10": "up-sdma-internship-2026-27-27-10-000",
}


def job_slug(row):
    return STABLE_JOB_SLUGS.get(str(row.get("id") or ""), slugify(row.get("title")))


def job_path(row, rows):
    """Readable URL; preserve explicitly pinned slugs for already-indexed pages."""
    slug = job_slug(row)
    duplicates = [item for item in rows if slugify(item.get("title")) == slug]
    suffix = ""
    if len(duplicates) > 1:
        short_id = re.sub(r"[^a-z0-9]", "", str(row.get("id") or "").lower())[:6]
        suffix = f"-{short_id}" if short_id else ""
    return f"/jobs/{slug}-{row['id']}.html"


def iso_date(value):
    if not value:
        return ""
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")).date().isoformat()
    except (ValueError, TypeError):
        return ""


def date_display(value):
    parsed = iso_date(value)
    if not parsed:
        return str(value or "")
    date_value = datetime.strptime(parsed, "%Y-%m-%d")
    months = ["जनवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"]
    return f"{date_value.day:02d} {months[date_value.month - 1]} {date_value.year}"


def is_expired_vacancy(row):
    category = str(row.get("category") or "").strip().lower()
    deadline = iso_date(row.get("last_date"))
    return category in ("vacancy", "latest jobs", "jobs") and bool(deadline) and deadline < TODAY.isoformat()


def public_rows(rows):
    return [
        row for row in rows
        if row.get("status") == "published" and row.get("id") and not is_expired_vacancy(row)
    ]


LEGACY_SECTION_HEADINGS = [
    "Important Dates", "Important Details", "Important Information", "Important Instructions",
    "Recruitment Details", "Vacancy Details", "Post Details", "Post-wise vacancies", "Key Details",
    "Educational Qualification", "Eligibility Criteria", "Age Limit", "Age Relaxation",
    "Application Fee", "Application Fees", "Fee Structure", "Selection Process", "Exam Pattern",
    "Exam Schedule", "Exam Details", "How to Apply", "How to Download", "How to Download Admit Card",
    "How to Check Result", "Result Overview", "Result Details", "Result Status", "Result Date",
    "Important Links", "Official Links", "Important Note", "Salary Details", "Application Process",
    "महत्वपूर्ण तिथियां", "महत्वपूर्ण तिथियाँ", "महत्वपूर्ण विवरण", "महत्वपूर्ण जानकारी",
    "भर्ती का विवरण", "भर्ती का संक्षिप्त विवरण", "कुल पद", "पदों का विवरण", "शैक्षणिक योग्यता",
    "आयु सीमा", "आवेदन शुल्क", "चयन प्रक्रिया", "आवेदन कैसे करें", "कैसे आवेदन करें",
    "कैसे डाउनलोड करें", "कैसे देखें", "कैसे जांचें", "परिणाम कैसे देखें", "परिणाम की स्थिति",
    "परीक्षा विवरण", "परीक्षा कार्यक्रम", "उम्मीदवारों के लिए जरूरी सलाह",
    "उम्मीदवारों के लिए जरूरी कदम", "परिणाम किन पदों के लिए जारी हुआ है",
    "मुख्य सूची में श्रेणीवार उम्मीदवार", "UPSC CSE Mains Result 2026 की मुख्य जानकारी",
    "IBPS RRB PO Admit Card 2026 की मुख्य जानकारी", "रोल नंबर और नाम वाली सूची में क्या अंतर है",
    "कॉल लेटर कैसे डाउनलोड करें", "कॉल लेटर में कौन-सी जानकारी जाँचें",
    "परीक्षा केंद्र पर जाने से पहले तैयारी", "Information Handout और Scribe Guidelines",
    "UPSC Mains Result 2026 कैसे देखें", "यदि सूची में आपका रोल नंबर मिल जाता है",
    "यदि सूची में रोल नंबर नहीं मिलता है", "कट-ऑफ और अंक से जुड़ी जानकारी",
    "उपलब्ध reported details – अभी final न मानें",
]


def normalize_legacy_blocks(raw):
    """Add visual section breaks to legacy single-paragraph records without changing words."""
    if "\n" in raw:
        return raw
    raw = re.sub(r"\s+(#{1,4}\s+)", r"\n\n\1", raw)
    for heading in sorted(LEGACY_SECTION_HEADINGS, key=len, reverse=True):
        pattern = re.compile(r"\s+(" + re.escape(heading) + r")(\s*[:：–—-]\s*)", re.IGNORECASE)
        raw = pattern.sub(lambda match: "\n\n" + match.group(1) + match.group(2) + "\n", raw)
    standalone = [
        "UPSC CSE Mains Result 2026 की मुख्य जानकारी",
        "IBPS RRB PO Admit Card 2026 की मुख्य जानकारी",
        "रोल नंबर और नाम वाली सूची में क्या अंतर है",
        "कॉल लेटर कैसे डाउनलोड करें",
        "कॉल लेटर में कौन-सी जानकारी जाँचें",
        "परीक्षा केंद्र पर जाने से पहले तैयारी",
        "Information Handout और Scribe Guidelines",
        "UPSC Mains Result 2026 कैसे देखें",
        "यदि सूची में आपका रोल नंबर मिल जाता है",
        "यदि सूची में रोल नंबर नहीं मिलता है",
        "कट-ऑफ और अंक से जुड़ी जानकारी",
    ]
    for heading in standalone:
        raw = re.sub(r"\s+(" + re.escape(heading) + r")(?=\s)", r"\n\n\1\n", raw, flags=re.IGNORECASE)
    raw = re.sub(r"\s+(•)\s+", r"\n\1 ", raw)
    raw = re.sub(r"\s+-\s+(?=[A-Zअ-ह][^:：]{1,65}[:：])", "\n- ", raw)
    raw = re.sub(r"\s+(?=\d{1,2}[.)]\s+[A-Zअ-ह])", "\n", raw)
    raw = re.sub(r"(?<=[.!?।])\s+(?=(?:[A-Zअ-ह][A-Za-zअ-ह0-9 &()/–—-]{2,65})\s*[:：])", "\n\n", raw)
    return re.sub(r"\n{3,}", "\n\n", raw).strip()


def description_for(row):
    # Repair accidental literal escape sequences and preserve paragraph breaks.
    raw = str(row.get("description") or "").replace("\\r\\n", "\n").replace("\\n", "\n").replace("\\r", "\n")
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in raw.splitlines()]
    raw = re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()
    if not raw:
        raw = f"{row.get('title', 'यह अपडेट')} की उपलब्ध जानकारी और आधिकारिक लिंक नीचे दिए गए हैं। आवेदन या अगला कदम उठाने से पहले विभाग की मूल अधिसूचना अवश्य पढ़ें।"
    if "\n" not in raw:
        raw = normalize_legacy_blocks(raw)
    return raw

def plain_excerpt(value, limit):
    """Keep previews readable and avoid cutting words or numeric amounts."""
    text = re.sub(r"\[([^\]]+)\]\(https?://[^)]+\)", r"\1", str(value or ""))
    text = re.sub(r"https?://\S+", "", text)
    text = re.sub(r"(?m)^\s*#{1,6}\s+", "", text)
    text = re.sub(r"\*\*|__|\x60", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) <= limit:
        return text
    prefix = text[:limit + 1]
    boundary = max(prefix.rfind("।"), prefix.rfind(". "))
    if boundary >= limit // 2:
        return prefix[:boundary + 1].strip()
    return prefix.rsplit(" ", 1)[0].rstrip(" ,;:") + "…" if " " in prefix else text[:limit] + "…"


def render_description(value):
    """Render safe, readable paragraphs, Markdown emphasis, lists and clickable URLs."""
    lines = str(value or "").splitlines()
    output = []
    list_open = False

    def close_list():
        nonlocal list_open
        if list_open:
            output.append("</ul>")
            list_open = False

    def inline(text):
        safe = esc(text)
        markdown_links = []

        def markdown_link(match):
            label, url = match.group(1), match.group(2)
            token = f"__SJA_LINK_{len(markdown_links)}__"
            markdown_links.append(
                f'<a href="{url}" target="_blank" rel="noopener noreferrer nofollow">{label}</a>'
            )
            return token

        safe = re.sub(r"\[([^\]]+)\]\((https?://[^)\s]+)\)", markdown_link, safe)
        safe = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", safe)

        def link(match):
            url = match.group(0)
            clean = url.rstrip("),.;!?।")
            tail = url[len(clean):]
            return f'<a href="{clean}" target="_blank" rel="noopener noreferrer nofollow">{clean}</a>{tail}'

        safe = re.sub(r"https?://[^\s<]+", link, safe)
        safe = re.sub(
            r"__SJA_LINK_(\d+)__",
            lambda match: markdown_links[int(match.group(1))],
            safe,
        )
        return safe


    first_content = True
    for raw_line in lines:
        line = raw_line.strip()
        if not line or re.fullmatch(r"#{1,4}", line) or re.fullmatch(r"[-–—_]{2,}", line):
            close_list()
            continue
        bullet = re.match(r"^[•-]\s*(.+)$", line)
        if bullet and not re.fullmatch(r"[-–—_]+", bullet.group(1).strip()):
            if not list_open:
                output.append("<ul>")
                list_open = True
            output.append(f"<li>{inline(bullet.group(1))}</li>")
            first_content = False
            continue
        close_list()
        markdown_heading = re.match(r"^#{1,4}\s+(.+)$", line)
        if markdown_heading:
            output.append(f"<h3>{inline(markdown_heading.group(1))}</h3>")
        elif len(line) <= 95 and (re.search(r"[:：–—-]$", line) or (not re.search(r"[.!?।,:;]$", line) and (first_content or len(line) <= 75))):
            output.append(f"<h3>{inline(line)}</h3>")
        else:
            output.append(f"<p>{inline(line)}</p>")
        first_content = False
    close_list()
    return "\n".join(output)


def is_generic_destination(value):
    """Identify a department homepage that is not a specific result/download destination."""
    from urllib.parse import urlparse
    try:
        parsed = urlparse(str(value or ""))
        return parsed.scheme in ("http", "https") and parsed.path in ("", "/") and not parsed.query
    except ValueError:
        return True


def detail_rows(row):
    category = str(row.get("category") or "").strip().lower()
    common = [("विभाग", row.get("department"))]
    if category in ("latest update", "update", "latest updates"):
        common += [
            ("अपडेट", row.get("vacancies")),
            ("अधिसूचना की तारीख", date_display(row.get("notification_date"))),
        ]
        links = [("आधिकारिक नोटिस", row.get("notification_url"))]
    elif category in ("vacancy", "latest jobs", "jobs"):
        common += [
            ("कुल पद", row.get("vacancies")),
            ("योग्यता", row.get("qualification")),
            ("अधिसूचना की तारीख", date_display(row.get("notification_date"))),
            ("आवेदन की अंतिम तारीख", date_display(row.get("last_date"))),
            ("आवेदन शुल्क", row.get("fees")),
            ("आयु सीमा", row.get("age_limit")),
            ("चयन प्रक्रिया", row.get("selection_process")),
        ]
        apply_label = "ईमेल से आवेदन भेजें" if str(row.get("apply_url") or "").startswith("mailto:") else "ऑनलाइन आवेदन"
        links = [("आधिकारिक अधिसूचना", row.get("notification_url")), (apply_label, row.get("apply_url"))]
    elif category in ("admit card", "admitcard"):
        common += [
            ("परीक्षा की तारीख", date_display(row.get("exam_date"))),
            ("प्रवेश पत्र जारी होने की तारीख", date_display(row.get("admit_card_release_date"))),
        ]
        links = [("प्रवेश पत्र डाउनलोड करें", row.get("admit_card_url")), ("आधिकारिक अधिसूचना", row.get("notification_url"))]
    elif category in ("result", "results"):
        common += [
            ("परिणाम की तारीख", date_display(row.get("result_date"))),
            ("परिणाम की स्थिति", row.get("result_status")),
            ("कट-ऑफ विवरण", row.get("cutoff_details") or row.get("cutoff")),
        ]
        result_url = row.get("result_url")
        # If the action field only points to a generic homepage, prefer the
        # specific official result notice/PDF already stored in notification_url.
        if is_generic_destination(result_url) and row.get("notification_url"):
            result_url = row.get("notification_url")
        merit_url = row.get("merit_list_url")
        if is_generic_destination(merit_url):
            merit_url = None
        links = [
            ("परिणाम / नोटिस देखें", result_url),
            ("मेरिट सूची", merit_url),
            ("आधिकारिक अधिसूचना", row.get("notification_url")),
        ]
    else:
        common += [
            ("कुल पद", row.get("vacancies")),
            ("योग्यता", row.get("qualification")),
            ("महत्वपूर्ण तारीख", date_display(row.get("last_date"))),
        ]
        links = [("आधिकारिक जानकारी", row.get("notification_url")), ("आवेदन / आगे बढ़ें", row.get("apply_url"))]
    rows = [(label, value) for label, value in common if value not in (None, "")]
    return rows, [(label, url) for label, url in links if url and (str(url).startswith("https://") or (label == "ईमेल से आवेदन भेजें" and str(url).startswith("mailto:")))]


def category_label(value):
    labels = {"vacancy": "भर्ती", "latest update": "महत्वपूर्ण अपडेट", "admit card": "प्रवेश पत्र", "result": "परिणाम"}
    return labels.get(str(value or "").strip().lower(), "महत्वपूर्ण अपडेट")


def render_page(row, rows=None):
    rows = rows or [row]
    title = str(row.get("title") or "सरकारी अपडेट").strip()
    category = category_label(row.get("category"))
    description = description_for(row)
    description_html = render_description(description)
    canonical = f"{BASE}{job_path(row, rows)}"
    published_date = iso_date(row.get("created_at") or row.get("notification_date") or row.get("result_date") or row.get("admit_card_release_date"))
    modified_date = iso_date(row.get("updated_at") or row.get("created_at") or row.get("notification_date") or row.get("result_date"))
    schema = {"@context": "https://schema.org", "@type": "Article", "inLanguage": "hi", "articleSection": category, "headline": title, "description": plain_excerpt(description, 200), "datePublished": published_date or None, "dateModified": modified_date or published_date or None, "mainEntityOfPage": canonical, "author": {"@type": "Organization", "name": "Sarkari Job Alert Editorial Desk"}, "publisher": {"@type": "Organization", "name": "Sarkari Job Alert", "url": BASE + "/"}}
    schema_json = json.dumps(schema, ensure_ascii=False).replace("</", "<\\/")
    rows, links = detail_rows(row)
    table = "\n".join(
        f"<tr><th>{esc(label)}</th><td>{esc(value)}</td></tr>" for label, value in rows
    )
    link_html = "\n".join(
        f'<a class="action" href="{esc(url)}" target="_blank" rel="noopener noreferrer">{esc(label)} ↗</a>'
        for label, url in links
    )
    return f"""<!doctype html>
<html lang="hi">
<head>
<meta charset="utf-8"><meta http-equiv="content-language" content="hi"><meta name="language" content="Hindi"><meta name="googlebot" content="index,follow"><meta property="og:locale" content="hi_IN"><meta name="application-name" content="Sarkari-jobalert.com"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="index,follow,max-image-preview:large">
<title>{esc(title)} | Sarkari Job Alert</title>
<meta name="description" content="{esc(plain_excerpt(description, 155))}">
<link rel="canonical" href="{canonical}">
<meta property="article:section" content="{esc(category)}"><meta property="og:type" content="article"><meta property="og:site_name" content="Sarkari Job Alert">
<meta property="og:title" content="{esc(title)} | Sarkari Job Alert">
<meta property="og:description" content="{esc(plain_excerpt(description, 200))}">
<meta property="og:url" content="{canonical}">
<meta name="twitter:card" content="summary"><meta name="twitter:title" content="{esc(title)}">
<meta name="twitter:description" content="{esc(plain_excerpt(description, 200))}">
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9762635033302606" crossorigin="anonymous"></script>
<script type="application/ld+json">{schema_json}</script>
<style>
*{{box-sizing:border-box}}body{{margin:0;background:#f4f7fb;color:#172033;font:16px/1.7 system-ui,-apple-system,Segoe UI,sans-serif}}
header{{background:linear-gradient(120deg,#063b35,#087d63);color:#fff;padding:20px 16px}}.wrap{{max-width:900px;margin:auto;padding:0 16px}}
.brand{{font-weight:800;font-size:19px}}.brand span{{color:#a7f3d0}}main{{padding:28px 0 40px}}
article{{background:#fff;border:1px solid #dce7f8;border-radius:18px;padding:clamp(18px,4vw,30px);box-shadow:0 8px 28px #173a750d}}
.tag{{display:inline-block;background:#e5f0ff;color:#0954b5;border-radius:99px;padding:4px 11px;font-size:12px;font-weight:800}}
h1{{font-size:clamp(25px,5vw,36px);line-height:1.3;margin:13px 0 6px}}.dept{{color:#64748b;margin:0 0 20px}}
table{{width:100%;border-collapse:collapse;margin:18px 0}}th,td{{padding:12px 10px;border-bottom:1px solid #e5edf7;text-align:left;vertical-align:top}}th{{width:36%;color:#40536f;font-size:14px}}td{{overflow-wrap:anywhere}}
h2{{font-size:20px;margin-top:26px}}.description{{white-space:pre-line;overflow-wrap:anywhere;color:#334155}}
.actions{{display:flex;flex-wrap:wrap;gap:10px;margin-top:20px}}.action{{display:inline-block;background:#075bd9;color:white;text-decoration:none;padding:10px 15px;border-radius:10px;font-weight:800;font-size:14px}}
.note{{background:#f1f7ff;border:1px solid #d8e8ff;border-radius:12px;padding:13px;color:#40536f;font-size:13px;margin-top:20px}}
footer{{padding:20px 16px;text-align:center;color:#64748b;font-size:13px}}footer a{{color:#075bd9;margin:0 7px}}
@media(max-width:560px){{th{{width:40%}}th,td{{padding:10px 7px;font-size:13px}}}}
</style>
<script>
window.MathJax = {{tex: {{inlineMath: [['
<body>
<header><div class="wrap"><a class="brand" href="{BASE}/" style="color:white;text-decoration:none">Sarkari <span>Job Alert</span></a></div></header>
<main class="wrap"><article>
<span class="tag">{esc(category)}</span><h1>{esc(title)}</h1>
<p class="dept">{esc(row.get('department') or 'विभाग की जानकारी उपलब्ध नहीं')}</p>
<p class="meta">प्रकाशित: {date_display(published_date) or "तारीख उपलब्ध नहीं"} · अंतिम अपडेट: {date_display(modified_date) or "तारीख उपलब्ध नहीं"} · Sarkari Job Alert Editorial Desk</p>
<table><tbody>{table}</tbody></table>
<h2>पूरी जानकारी</h2><div class="description sja-math-content">{description_html}</div>
<div class="actions">{link_html}</div>
<div class="note">महत्वपूर्ण: आवेदन करने या परिणाम संबंधी अगला कदम उठाने से पहले संबंधित विभाग की आधिकारिक वेबसाइट और मूल अधिसूचना से सभी तारीखों, पात्रता, शुल्क तथा लिंक की पुष्टि करें। Sarkari Job Alert एक स्वतंत्र सूचना वेबसाइट है, सरकारी विभाग नहीं।</div>
</article></main>
<footer><a href="{BASE}/">होम</a><a href="{BASE}/about.html">हमारे बारे में</a><a href="{BASE}/contact.html">संपर्क</a><a href="{BASE}/privacy.html">गोपनीयता नीति</a><a href="{BASE}/disclaimer.html">अस्वीकरण</a><a href="{BASE}/editorial-policy.html">संपादकीय नीति</a><p>© Sarkari Job Alert</p></footer>
</body></html>"""


def replace_marker_block(content, marker_name, replacement):
    start = f"<!-- {marker_name}_START -->"
    end = f"<!-- {marker_name}_END -->"
    if start not in content or end not in content:
        raise RuntimeError(f"Missing static homepage markers: {marker_name}")
    before, rest = content.split(start, 1)
    _, after = rest.split(end, 1)
    return before + start + "\n" + replacement + "\n" + end + after

def render_home_card(row, rows):
    title = esc(row.get("title") or "सरकारी अपडेट")
    detail = esc(job_path(row, rows))
    category = str(row.get("category") or "Update").strip()
    department = esc(row.get("department") or "विभाग की जानकारी उपलब्ध नहीं")
    excerpt = esc(plain_excerpt(description_for(row), 240))
    if category.lower() in ("vacancy", "latest jobs", "jobs"):
        meta_label, meta_value = "आवेदन की अंतिम तारीख", date_display(row.get("last_date")) or "अधिसूचना देखें"
        external = row.get("apply_url") or row.get("notification_url")
    elif category.lower() in ("admit card", "admitcard"):
        meta_label, meta_value = "परीक्षा की तारीख", date_display(row.get("exam_date")) or "प्रवेश पत्र देखें"
        external = row.get("admit_card_url") or row.get("notification_url")
    elif category.lower() in ("result", "results"):
        meta_label, meta_value = "परिणाम की तारीख", date_display(row.get("result_date")) or "परिणाम देखें"
        external = row.get("result_url") or row.get("notification_url")
    else:
        meta_label, meta_value = "सूचना की तारीख", date_display(row.get("notification_date")) or "तारीख की पुष्टि नहीं हुई"
        external = row.get("notification_url")
    external_link = ""
    if external and str(external).startswith(("https://", "mailto:")):
        external_link = f'<a class="apply-btn" href="{esc(external)}" rel="nofollow noopener">आधिकारिक लिंक ↗</a>'
    return (
        '<article class="job-card"><div class="card-top">'
        f'<span class="tag">{esc(category)}</span><span class="status-tag">विवरण देखें</span></div>'
        f'<h3><a class="job-title-link" href="{detail}">{title}</a></h3>'
        f'<p class="department">{department}</p>'
        f'<div class="card-meta"><div class="meta-item"><small>{esc(meta_label)}</small><strong>{esc(meta_value)}</strong></div></div>'
        f'<p class="home-card-excerpt">{excerpt}</p>'
        f'<div class="card-actions"><a class="details-btn" href="{detail}">पूरी जानकारी पढ़ें</a>{external_link}</div></article>'
    )

def fetch_rows(session):
    headers = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Accept": "application/json"}
    result, offset = [], 0
    while True:
        params = {
            "select": "*", "status": "eq.published",
            "order": "updated_at.desc.nullslast,created_at.desc",
            "limit": PAGE_SIZE, "offset": offset,
        }
        response = session.get(f"{DB}/rest/v1/jobs", headers=headers, params=params, timeout=(12, 35))
        response.raise_for_status()
        batch = response.json()
        if not isinstance(batch, list):
            raise RuntimeError("Unexpected Supabase jobs response")
        result.extend(batch)
        if len(batch) < PAGE_SIZE:
            return result
        offset += PAGE_SIZE


def generate(rows, output=OUT):
    selected = public_rows(rows)
    output.mkdir(parents=True, exist_ok=True)
    homepage = output.parent / "index.html"
    if homepage.exists():
        home_html = homepage.read_text(encoding="utf-8")
        cards = "\n".join(render_home_card(row, selected) for row in selected[:8])
        home_html = replace_marker_block(home_html, "SJA_HOME_JOBS", cards or '<div class="empty-state">अभी कोई प्रकाशित अपडेट उपलब्ध नहीं है।</div>')
        home_html = re.sub(r'(<span class="result-count" id="resultCount">).*?(</span>)', lambda m: m.group(1) + f"{len(selected)} updates" + m.group(2), home_html, count=1)
        homepage.write_text(home_html, encoding="utf-8")
    expected = set()
    legacy_redirects = []
    sitemap_entries = []

    for row in selected:
        clean_path = job_path(row, selected)
        filename = Path(clean_path).name
        expected.add(filename)
        (output / filename).write_text(render_page(row, selected), encoding="utf-8")

        # Redirect old indexed full-UUID URLs to the clean canonical URL.
        legacy_name = f"{job_slug(row)}-{row['id']}.html"
        legacy_path = f"/jobs/{legacy_name}"
        if legacy_path != clean_path:
            legacy_redirects.append(f"{legacy_path} {clean_path} 301")

        updated = iso_date(row.get("updated_at") or row.get("created_at"))
        lastmod = f"<lastmod>{updated}</lastmod>" if updated else ""
        sitemap_entries.append(f"<url><loc>{BASE}{clean_path}</loc>{lastmod}</url>")

    # Keep previously published detail HTML in place.
    # Older URLs may already be indexed or externally shared; do not delete them
    # when a record expires or is no longer in the current published sitemap.

    # Replace only this script's redirect block and preserve manually managed rules.
    redirects_file = output.parent / "_redirects"
    begin = "# BEGIN generated SarkariJobAlert legacy job URL redirects"
    end = "# END generated SarkariJobAlert legacy job URL redirects"
    existing = redirects_file.read_text(encoding="utf-8") if redirects_file.exists() else ""
    if begin in existing and end in existing:
        before = existing.split(begin, 1)[0].rstrip()
        after = existing.split(end, 1)[1].lstrip()
        existing = "\n".join(part for part in (before, after) if part)
    block = "\n".join([begin, *sorted(set(legacy_redirects)), end])
    redirects_file.write_text((existing.rstrip() + "\n" if existing.strip() else "") + block + "\n", encoding="utf-8")

    # Publish a small ID-to-clean-URL map so legacy ?job= links can redirect
    # before Supabase/config.js loads. This prevents preview-mode HTML being indexed.
    job_url_map = {str(row["id"]): job_path(row, selected) for row in selected}
    lookup_js = "window.SJA_JOB_URLS = " + __import__("json").dumps(job_url_map, ensure_ascii=False) + ";\n"
    (output.parent / "job-redirects.js").write_text(lookup_js, encoding="utf-8")

    # Sitemap preserves the original job URLs already submitted to search engines.
    sitemap = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(sitemap_entries)
        + '\n</urlset>\n'
    )
    (output.parent / "sitemap-jobs.xml").write_text(sitemap, encoding="utf-8")

    print(f"JOB PAGES GENERATED | published eligible records: {len(selected)} | clean sitemap and legacy redirects refreshed")
    return selected


def main():
    if not DB.startswith("https://") or not KEY:
        print("ERROR: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing")
        return 2
    rows = fetch_rows(requests.Session())
    generate(rows)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print("JOB PAGE GENERATION ERROR:", str(exc)[:500])
        sys.exit(1)
, '
<body>
<header><div class="wrap"><a class="brand" href="{BASE}/" style="color:white;text-decoration:none">Sarkari <span>Job Alert</span></a></div></header>
<main class="wrap"><article>
<span class="tag">{esc(category)}</span><h1>{esc(title)}</h1>
<p class="dept">{esc(row.get('department') or 'विभाग की जानकारी उपलब्ध नहीं')}</p>
<p class="meta">प्रकाशित: {date_display(published_date) or "तारीख उपलब्ध नहीं"} · अंतिम अपडेट: {date_display(modified_date) or "तारीख उपलब्ध नहीं"} · Sarkari Job Alert Editorial Desk</p>
<table><tbody>{table}</tbody></table>
<h2>पूरी जानकारी</h2><div class="description">{description_html}</div>
<div class="actions">{link_html}</div>
<div class="note">महत्वपूर्ण: आवेदन करने या परिणाम संबंधी अगला कदम उठाने से पहले संबंधित विभाग की आधिकारिक वेबसाइट और मूल अधिसूचना से सभी तारीखों, पात्रता, शुल्क तथा लिंक की पुष्टि करें। Sarkari Job Alert एक स्वतंत्र सूचना वेबसाइट है, सरकारी विभाग नहीं।</div>
</article></main>
<footer><a href="{BASE}/">होम</a><a href="{BASE}/about.html">हमारे बारे में</a><a href="{BASE}/contact.html">संपर्क</a><a href="{BASE}/privacy.html">गोपनीयता नीति</a><a href="{BASE}/disclaimer.html">अस्वीकरण</a><a href="{BASE}/editorial-policy.html">संपादकीय नीति</a><p>© Sarkari Job Alert</p></footer>
</body></html>"""


def replace_marker_block(content, marker_name, replacement):
    start = f"<!-- {marker_name}_START -->"
    end = f"<!-- {marker_name}_END -->"
    if start not in content or end not in content:
        raise RuntimeError(f"Missing static homepage markers: {marker_name}")
    before, rest = content.split(start, 1)
    _, after = rest.split(end, 1)
    return before + start + "\n" + replacement + "\n" + end + after

def render_home_card(row, rows):
    title = esc(row.get("title") or "सरकारी अपडेट")
    detail = esc(job_path(row, rows))
    category = str(row.get("category") or "Update").strip()
    department = esc(row.get("department") or "विभाग की जानकारी उपलब्ध नहीं")
    excerpt = esc(plain_excerpt(description_for(row), 240))
    if category.lower() in ("vacancy", "latest jobs", "jobs"):
        meta_label, meta_value = "आवेदन की अंतिम तारीख", date_display(row.get("last_date")) or "अधिसूचना देखें"
        external = row.get("apply_url") or row.get("notification_url")
    elif category.lower() in ("admit card", "admitcard"):
        meta_label, meta_value = "परीक्षा की तारीख", date_display(row.get("exam_date")) or "प्रवेश पत्र देखें"
        external = row.get("admit_card_url") or row.get("notification_url")
    elif category.lower() in ("result", "results"):
        meta_label, meta_value = "परिणाम की तारीख", date_display(row.get("result_date")) or "परिणाम देखें"
        external = row.get("result_url") or row.get("notification_url")
    else:
        meta_label, meta_value = "सूचना की तारीख", date_display(row.get("notification_date")) or "तारीख की पुष्टि नहीं हुई"
        external = row.get("notification_url")
    external_link = ""
    if external and str(external).startswith(("https://", "mailto:")):
        external_link = f'<a class="apply-btn" href="{esc(external)}" rel="nofollow noopener">आधिकारिक लिंक ↗</a>'
    return (
        '<article class="job-card"><div class="card-top">'
        f'<span class="tag">{esc(category)}</span><span class="status-tag">विवरण देखें</span></div>'
        f'<h3><a class="job-title-link" href="{detail}">{title}</a></h3>'
        f'<p class="department">{department}</p>'
        f'<div class="card-meta"><div class="meta-item"><small>{esc(meta_label)}</small><strong>{esc(meta_value)}</strong></div></div>'
        f'<p class="home-card-excerpt">{excerpt}</p>'
        f'<div class="card-actions"><a class="details-btn" href="{detail}">पूरी जानकारी पढ़ें</a>{external_link}</div></article>'
    )

def fetch_rows(session):
    headers = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Accept": "application/json"}
    result, offset = [], 0
    while True:
        params = {
            "select": "*", "status": "eq.published",
            "order": "updated_at.desc.nullslast,created_at.desc",
            "limit": PAGE_SIZE, "offset": offset,
        }
        response = session.get(f"{DB}/rest/v1/jobs", headers=headers, params=params, timeout=(12, 35))
        response.raise_for_status()
        batch = response.json()
        if not isinstance(batch, list):
            raise RuntimeError("Unexpected Supabase jobs response")
        result.extend(batch)
        if len(batch) < PAGE_SIZE:
            return result
        offset += PAGE_SIZE


def generate(rows, output=OUT):
    selected = public_rows(rows)
    output.mkdir(parents=True, exist_ok=True)
    homepage = output.parent / "index.html"
    if homepage.exists():
        home_html = homepage.read_text(encoding="utf-8")
        cards = "\n".join(render_home_card(row, selected) for row in selected[:8])
        home_html = replace_marker_block(home_html, "SJA_HOME_JOBS", cards or '<div class="empty-state">अभी कोई प्रकाशित अपडेट उपलब्ध नहीं है।</div>')
        home_html = re.sub(r'(<span class="result-count" id="resultCount">).*?(</span>)', lambda m: m.group(1) + f"{len(selected)} updates" + m.group(2), home_html, count=1)
        homepage.write_text(home_html, encoding="utf-8")
    expected = set()
    legacy_redirects = []
    sitemap_entries = []

    for row in selected:
        clean_path = job_path(row, selected)
        filename = Path(clean_path).name
        expected.add(filename)
        (output / filename).write_text(render_page(row, selected), encoding="utf-8")

        # Redirect old indexed full-UUID URLs to the clean canonical URL.
        legacy_name = f"{job_slug(row)}-{row['id']}.html"
        legacy_path = f"/jobs/{legacy_name}"
        if legacy_path != clean_path:
            legacy_redirects.append(f"{legacy_path} {clean_path} 301")

        updated = iso_date(row.get("updated_at") or row.get("created_at"))
        lastmod = f"<lastmod>{updated}</lastmod>" if updated else ""
        sitemap_entries.append(f"<url><loc>{BASE}{clean_path}</loc>{lastmod}</url>")

    # Keep previously published detail HTML in place.
    # Older URLs may already be indexed or externally shared; do not delete them
    # when a record expires or is no longer in the current published sitemap.

    # Replace only this script's redirect block and preserve manually managed rules.
    redirects_file = output.parent / "_redirects"
    begin = "# BEGIN generated SarkariJobAlert legacy job URL redirects"
    end = "# END generated SarkariJobAlert legacy job URL redirects"
    existing = redirects_file.read_text(encoding="utf-8") if redirects_file.exists() else ""
    if begin in existing and end in existing:
        before = existing.split(begin, 1)[0].rstrip()
        after = existing.split(end, 1)[1].lstrip()
        existing = "\n".join(part for part in (before, after) if part)
    block = "\n".join([begin, *sorted(set(legacy_redirects)), end])
    redirects_file.write_text((existing.rstrip() + "\n" if existing.strip() else "") + block + "\n", encoding="utf-8")

    # Publish a small ID-to-clean-URL map so legacy ?job= links can redirect
    # before Supabase/config.js loads. This prevents preview-mode HTML being indexed.
    job_url_map = {str(row["id"]): job_path(row, selected) for row in selected}
    lookup_js = "window.SJA_JOB_URLS = " + __import__("json").dumps(job_url_map, ensure_ascii=False) + ";\n"
    (output.parent / "job-redirects.js").write_text(lookup_js, encoding="utf-8")

    # Sitemap preserves the original job URLs already submitted to search engines.
    sitemap = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(sitemap_entries)
        + '\n</urlset>\n'
    )
    (output.parent / "sitemap-jobs.xml").write_text(sitemap, encoding="utf-8")

    print(f"JOB PAGES GENERATED | published eligible records: {len(selected)} | clean sitemap and legacy redirects refreshed")
    return selected


def main():
    if not DB.startswith("https://") or not KEY:
        print("ERROR: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing")
        return 2
    rows = fetch_rows(requests.Session())
    generate(rows)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print("JOB PAGE GENERATION ERROR:", str(exc)[:500])
        sys.exit(1)
], ['\\(', '\\)']], displayMath: [['$', '$'], ['\\[', '\\]']], processEscapes: true}}, options: {{ignoreHtmlClass: '.*', processHtmlClass: 'sja-math-content'}}}};
</script>
<script defer src="https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-chtml.js"></script>
<style>.sja-math-content mjx-container{{max-width:100%;overflow-x:auto;overflow-y:hidden}}.sja-math-content mjx-container[display="true"]{{padding:6px 0}}</style>
</head>
<body>
<header><div class="wrap"><a class="brand" href="{BASE}/" style="color:white;text-decoration:none">Sarkari <span>Job Alert</span></a></div></header>
<main class="wrap"><article>
<span class="tag">{esc(category)}</span><h1>{esc(title)}</h1>
<p class="dept">{esc(row.get('department') or 'विभाग की जानकारी उपलब्ध नहीं')}</p>
<p class="meta">प्रकाशित: {date_display(published_date) or "तारीख उपलब्ध नहीं"} · अंतिम अपडेट: {date_display(modified_date) or "तारीख उपलब्ध नहीं"} · Sarkari Job Alert Editorial Desk</p>
<table><tbody>{table}</tbody></table>
<h2>पूरी जानकारी</h2><div class="description">{description_html}</div>
<div class="actions">{link_html}</div>
<div class="note">महत्वपूर्ण: आवेदन करने या परिणाम संबंधी अगला कदम उठाने से पहले संबंधित विभाग की आधिकारिक वेबसाइट और मूल अधिसूचना से सभी तारीखों, पात्रता, शुल्क तथा लिंक की पुष्टि करें। Sarkari Job Alert एक स्वतंत्र सूचना वेबसाइट है, सरकारी विभाग नहीं।</div>
</article></main>
<footer><a href="{BASE}/">होम</a><a href="{BASE}/about.html">हमारे बारे में</a><a href="{BASE}/contact.html">संपर्क</a><a href="{BASE}/privacy.html">गोपनीयता नीति</a><a href="{BASE}/disclaimer.html">अस्वीकरण</a><a href="{BASE}/editorial-policy.html">संपादकीय नीति</a><p>© Sarkari Job Alert</p></footer>
</body></html>"""


def replace_marker_block(content, marker_name, replacement):
    start = f"<!-- {marker_name}_START -->"
    end = f"<!-- {marker_name}_END -->"
    if start not in content or end not in content:
        raise RuntimeError(f"Missing static homepage markers: {marker_name}")
    before, rest = content.split(start, 1)
    _, after = rest.split(end, 1)
    return before + start + "\n" + replacement + "\n" + end + after

def render_home_card(row, rows):
    title = esc(row.get("title") or "सरकारी अपडेट")
    detail = esc(job_path(row, rows))
    category = str(row.get("category") or "Update").strip()
    department = esc(row.get("department") or "विभाग की जानकारी उपलब्ध नहीं")
    excerpt = esc(plain_excerpt(description_for(row), 240))
    if category.lower() in ("vacancy", "latest jobs", "jobs"):
        meta_label, meta_value = "आवेदन की अंतिम तारीख", date_display(row.get("last_date")) or "अधिसूचना देखें"
        external = row.get("apply_url") or row.get("notification_url")
    elif category.lower() in ("admit card", "admitcard"):
        meta_label, meta_value = "परीक्षा की तारीख", date_display(row.get("exam_date")) or "प्रवेश पत्र देखें"
        external = row.get("admit_card_url") or row.get("notification_url")
    elif category.lower() in ("result", "results"):
        meta_label, meta_value = "परिणाम की तारीख", date_display(row.get("result_date")) or "परिणाम देखें"
        external = row.get("result_url") or row.get("notification_url")
    else:
        meta_label, meta_value = "सूचना की तारीख", date_display(row.get("notification_date")) or "तारीख की पुष्टि नहीं हुई"
        external = row.get("notification_url")
    external_link = ""
    if external and str(external).startswith(("https://", "mailto:")):
        external_link = f'<a class="apply-btn" href="{esc(external)}" rel="nofollow noopener">आधिकारिक लिंक ↗</a>'
    return (
        '<article class="job-card"><div class="card-top">'
        f'<span class="tag">{esc(category)}</span><span class="status-tag">विवरण देखें</span></div>'
        f'<h3><a class="job-title-link" href="{detail}">{title}</a></h3>'
        f'<p class="department">{department}</p>'
        f'<div class="card-meta"><div class="meta-item"><small>{esc(meta_label)}</small><strong>{esc(meta_value)}</strong></div></div>'
        f'<p class="home-card-excerpt">{excerpt}</p>'
        f'<div class="card-actions"><a class="details-btn" href="{detail}">पूरी जानकारी पढ़ें</a>{external_link}</div></article>'
    )

def fetch_rows(session):
    headers = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Accept": "application/json"}
    result, offset = [], 0
    while True:
        params = {
            "select": "*", "status": "eq.published",
            "order": "updated_at.desc.nullslast,created_at.desc",
            "limit": PAGE_SIZE, "offset": offset,
        }
        response = session.get(f"{DB}/rest/v1/jobs", headers=headers, params=params, timeout=(12, 35))
        response.raise_for_status()
        batch = response.json()
        if not isinstance(batch, list):
            raise RuntimeError("Unexpected Supabase jobs response")
        result.extend(batch)
        if len(batch) < PAGE_SIZE:
            return result
        offset += PAGE_SIZE


def generate(rows, output=OUT):
    selected = public_rows(rows)
    output.mkdir(parents=True, exist_ok=True)
    homepage = output.parent / "index.html"
    if homepage.exists():
        home_html = homepage.read_text(encoding="utf-8")
        cards = "\n".join(render_home_card(row, selected) for row in selected[:8])
        home_html = replace_marker_block(home_html, "SJA_HOME_JOBS", cards or '<div class="empty-state">अभी कोई प्रकाशित अपडेट उपलब्ध नहीं है।</div>')
        home_html = re.sub(r'(<span class="result-count" id="resultCount">).*?(</span>)', lambda m: m.group(1) + f"{len(selected)} updates" + m.group(2), home_html, count=1)
        homepage.write_text(home_html, encoding="utf-8")
    expected = set()
    legacy_redirects = []
    sitemap_entries = []

    for row in selected:
        clean_path = job_path(row, selected)
        filename = Path(clean_path).name
        expected.add(filename)
        (output / filename).write_text(render_page(row, selected), encoding="utf-8")

        # Redirect old indexed full-UUID URLs to the clean canonical URL.
        legacy_name = f"{job_slug(row)}-{row['id']}.html"
        legacy_path = f"/jobs/{legacy_name}"
        if legacy_path != clean_path:
            legacy_redirects.append(f"{legacy_path} {clean_path} 301")

        updated = iso_date(row.get("updated_at") or row.get("created_at"))
        lastmod = f"<lastmod>{updated}</lastmod>" if updated else ""
        sitemap_entries.append(f"<url><loc>{BASE}{clean_path}</loc>{lastmod}</url>")

    # Keep previously published detail HTML in place.
    # Older URLs may already be indexed or externally shared; do not delete them
    # when a record expires or is no longer in the current published sitemap.

    # Replace only this script's redirect block and preserve manually managed rules.
    redirects_file = output.parent / "_redirects"
    begin = "# BEGIN generated SarkariJobAlert legacy job URL redirects"
    end = "# END generated SarkariJobAlert legacy job URL redirects"
    existing = redirects_file.read_text(encoding="utf-8") if redirects_file.exists() else ""
    if begin in existing and end in existing:
        before = existing.split(begin, 1)[0].rstrip()
        after = existing.split(end, 1)[1].lstrip()
        existing = "\n".join(part for part in (before, after) if part)
    block = "\n".join([begin, *sorted(set(legacy_redirects)), end])
    redirects_file.write_text((existing.rstrip() + "\n" if existing.strip() else "") + block + "\n", encoding="utf-8")

    # Publish a small ID-to-clean-URL map so legacy ?job= links can redirect
    # before Supabase/config.js loads. This prevents preview-mode HTML being indexed.
    job_url_map = {str(row["id"]): job_path(row, selected) for row in selected}
    lookup_js = "window.SJA_JOB_URLS = " + __import__("json").dumps(job_url_map, ensure_ascii=False) + ";\n"
    (output.parent / "job-redirects.js").write_text(lookup_js, encoding="utf-8")

    # Sitemap preserves the original job URLs already submitted to search engines.
    sitemap = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(sitemap_entries)
        + '\n</urlset>\n'
    )
    (output.parent / "sitemap-jobs.xml").write_text(sitemap, encoding="utf-8")

    print(f"JOB PAGES GENERATED | published eligible records: {len(selected)} | clean sitemap and legacy redirects refreshed")
    return selected


def main():
    if not DB.startswith("https://") or not KEY:
        print("ERROR: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing")
        return 2
    rows = fetch_rows(requests.Session())
    generate(rows)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print("JOB PAGE GENERATION ERROR:", str(exc)[:500])
        sys.exit(1)
