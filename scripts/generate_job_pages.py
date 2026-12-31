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
    "cd073c29-aaf0-49de-ad31-1e66c71d361a": "jkssb-junior-engineer-mechanical-recruitment-2026-127",
    "8a5d19c7-582f-4a89-a00a-b44613e577f4": "dsssb-exam-date-15-2026-post-codes-32-26-33-26-45-26",
    "c6c31a64-ca88-4375-8109-a44af34ca57f": "ssc-chsl-2025-tier-ii-final-answer-key-response-sheet-marks",
    "300229b1-f3f7-4457-86c3-aa4bf547b2f8": "sbi-po-2026-main-result-1-interview-call-letter",
    "d197d370-6141-4d47-ba4d-17279ce9aa1e": "ibps-rrb-po-admit-card-2026-officer-scale-i",
    "5f4f891c-bae1-45f3-adcf-f150c6e222a8": "ibps-rrb-po-mains-admit-card-2026-officer-scale-i",
    "b1794f8e-b4de-4f96-b9e9-5910bbc997c8": "up-tgt-admit-card-2026-out-upessc-exam-on-23-and-24-december",
    "05006e3f-6d39-42a5-a511-61333ba2fbcb": "ssc-gd-constable-2026-pet-pst-date-clash-rescheduling",
    "be32d131-3707-4254-a606-2c6813c06452": "ugc-net-december-2026-subject-wise-exam-schedule-14-21",
    "1987c360-461f-471c-a429-412c9dc12abb": "ssc-cpo-paper-ii-answer-key-2025-response-sheet-and-objection-window",
    "b43713e6-01a0-421e-86fe-76dfab9ed201": "dsssb-draft-answer-key-2026-21-post-codes-objection-schedule",
    "efb18424-22c2-4e4c-8a5a-4b95580e5062": "supreme-court-junior-court-assistant-admit-card-2026-download-link",
    "7ec05dcb-fa2f-4834-aacd-dc94a7cf14ab": "up-pgt-answer-key-2026-upessc-objection-link-open-till-25-december",
    "0f0f6620-b8c3-41f2-a5d9-7f636518adf8": "update",
    "6bc99050-3ac9-4e40-b0b2-d96e07acba7a": "cmat-2027-registration-open-regular-deadline-20-december",
    "42241d1f-978f-4cb2-995b-ab627029e8fd": "up-police-constable-normalised-marks-2026-15",
    "a505fb3b-9926-40f6-940f-36c5f0353bf0": "upsssc-bcg-technician-result-2026-76-candidates-shortlisted-document-u",
    "5d0769d7-731d-4adb-9b38-712fd7d67cdd": "uptet-online-form-2026-last-date-23-december-exam-date-and-application",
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
    return f"/jobs/{slug}-{row['id']}"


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


# A past action does not make the original article useless; keep it in the
# sitemap and category/archive view, but do not promote it as a fresh update.
HOME_ACTION_DEADLINES = {
    "1a847074-77c0-4abb-b830-6fdabb78ed6d": "2021-11-02",  # Historical CEN 02/2018 re-medical result issued
    "8ae47f08-f451-4c36-937f-b7444687b471": "2026-12-22",
    "c6c31a64-ca88-4375-8109-a44af34ca57f": "2026-12-16",
    "d197d370-6141-4d47-ba4d-17279ce9aa1e": "2026-11-22",
    "5f4f891c-bae1-45f3-adcf-f150c6e222a8": "2026-12-20",
    "b1794f8e-b4de-4f96-b9e9-5910bbc997c8": "2026-12-24",
    "05006e3f-6d39-42a5-a511-61333ba2fbcb": "2026-11-28",
    "be32d131-3707-4254-a606-2c6813c06452": "2026-12-29",  # UGC-NET provisional key objections
    "78aeffbb-2167-42fa-9117-b895666b9af4": "2026-12-27",  # last scheduled CSIR-NET exam
    "1987c360-461f-471c-a429-412c9dc12abb": "2026-12-07",
    "b43713e6-01a0-421e-86fe-76dfab9ed201": "2026-12-12",
    "efb18424-22c2-4e4c-8a5a-4b95580e5062": "2026-11-20",
    "9358d002-3015-4af2-8efe-ee21ef0b578d": "2026-12-04",
    "67c5712d-a84b-4a77-b8d5-d642c3c3fbed": "2026-12-10",
    "22e62dd7-ffc9-4a4f-b4b6-7e84f7c3b288": "2026-12-07",
    "42241d1f-978f-4cb2-995b-ab627029e8fd": "2026-12-15",  # UP Police score link
    "a505fb3b-9926-40f6-940f-36c5f0353bf0": "2026-11-20",  # BCG dossier
    "7cd56509-8530-49f2-a252-588aeeb25d45": "2026-12-11",  # SSC JE objections
    "61d43c18-b591-4be3-a05c-54eea344ab3b": "2026-12-15",  # PA dossier
    "8a5d19c7-582f-4a89-a00a-b44613e577f4": "2026-12-15",  # DSSSB exam
    "7ec05dcb-fa2f-4834-aacd-dc94a7cf14ab": "2026-12-25",  # PGT objections
    "6bc99050-3ac9-4e40-b0b2-d96e07acba7a": "2026-12-31",  # CMAT application correction
}

def is_home_current(row):
    category = str(row.get("category") or "").strip().lower()
    deadline = HOME_ACTION_DEADLINES.get(str(row.get("id") or "")) or iso_date(row.get("last_date"))
    if category in ("admit card", "admitcard") and not deadline:
        deadline = iso_date(row.get("exam_date"))
    return not (deadline and deadline < TODAY.isoformat())


def home_rows(rows):
    # Editorial corrections must not make months-old notices appear newly issued.
    # Results and recent updates remain available; the full listing is unaffected.
    return sorted((row for row in rows if is_home_current(row)),
                  key=lambda row: str(row.get("created_at") or row.get("notification_date") or row.get("result_date") or ""), reverse=True)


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
        text, restore_math = protect_math(text)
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
        return restore_math(safe)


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


DISTRICT_COURT_REENGAGEMENT_ID = "29bd3ccf-4041-4321-b53b-73dc925d5b75"
OFFLINE_COURT_FORM_IDS = {
    "4a15e688-e785-49a6-9d0b-7061b37152fe",
    "516ac01d-273d-481d-a684-2dd247b33341",
}
DISTRICT_COURT_DEADLINES = (
    "बिजनौर 31 दिसंबर 2026; पीलीभीत 2 जनवरी 2027; इटावा 5 जनवरी 2027; "
    "बाराबंकी 10 जनवरी 2027; सिद्धार्थनगर 12 जनवरी 2027"
)


def district_specific_deadlines(row):
    return str(row.get("id") or "") == DISTRICT_COURT_REENGAGEMENT_ID or (
        "आवेदन की अंतिम तारीख जिले के अनुसार अलग है।" in str(row.get("description") or "").split("\n", 1)[0]
    )


def detail_rows(row):
    category = str(row.get("category") or "").strip().lower()
    common = [("विभाग", row.get("department"))]
    if category in ("latest update", "update", "latest updates"):
        common += [
            ("अपडेट", row.get("vacancies")),
            ("अधिसूचना की तारीख", date_display(row.get("notification_date"))),
        ]
        if str(row.get("id") or "") == "5d0769d7-731d-4adb-9b38-712fd7d67cdd" and row.get("notification_url") == "https://apply.upessc.org/upessc":
            common.append(("आवेदन की अंतिम तारीख", date_display(row.get("last_date"))))
            deadline = iso_date(row.get("last_date"))
            label = "उम्मीदवार पोर्टल (OTR)" if not deadline or deadline < TODAY.isoformat() else "आवेदन पोर्टल (OTR)"
            links = [(label, row.get("notification_url"))]
        elif str(row.get("id") or "") == "6bc99050-3ac9-4e40-b0b2-d96e07acba7a" and is_home_current(row):
            common.append(("सुधार की अंतिम तारीख", "31 दिसंबर 2026, रात 11:50 बजे"))
            links = [("पंजीकृत अभ्यर्थी लॉगिन", row.get("apply_url")), ("सुधार की आधिकारिक सूचना", row.get("notification_url"))]
        else:
            links = [("आधिकारिक नोटिस", row.get("notification_url"))]
    elif category in ("vacancy", "latest jobs", "jobs"):
        common += [
            ("कुल पद", row.get("vacancies")),
            ("योग्यता", row.get("qualification")),
            ("अधिसूचना की तारीख", date_display(row.get("notification_date"))),
            ("आवेदन की अंतिम तारीख", "जिले के अनुसार अलग; नीचे देखें" if district_specific_deadlines(row) else date_display(row.get("last_date"))),
            ("आवेदन शुल्क", row.get("fees")),
            ("आयु सीमा", row.get("age_limit")),
            ("चयन प्रक्रिया", row.get("selection_process")),
        ]
        apply_label = "ईमेल से आवेदन भेजें" if str(row.get("apply_url") or "").startswith("mailto:") else "ऑनलाइन आवेदन"
        if str(row.get("id") or "") == "91393a61-acaf-46a1-87b4-4077a48dba1c" and row.get("apply_url") == "https://uppbpb.gov.in/Home/Notice":
            apply_label = "भर्ती सूचना / आवेदन लिंक"
        if str(row.get("id") or "") == DISTRICT_COURT_REENGAGEMENT_ID:
            common.insert(4, ("जिलेवार अंतिम तारीखें", DISTRICT_COURT_DEADLINES))
            links = [("जिलेवार अधिसूचनाएँ", row.get("apply_url"))]
        elif district_specific_deadlines(row):
            links = [("विभागीय भर्ती पोर्टल", row.get("apply_url"))]
        elif str(row.get("id") or "") in OFFLINE_COURT_FORM_IDS and row.get("apply_url") == row.get("notification_url"):
            links = [("अधिसूचना और ऑफलाइन फॉर्म", row.get("notification_url"))]
        else:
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



# Related article links are for users as well as crawlers; require both the same
# recruiting body and a meaningful shared topic, never a generic keyword match.
RELATED_COMMON_WORDS = frozenset("""
    recruitment vacancy vacancies result results admit card call letter online form
    application apply update latest date dates notice notification exam examination
    answer key score marks cut off cutoff merit list selection selected final provisional
    posts post declared shortlisted download released out phase stage paper official
    details revised schedule status important government sarkari job alert
    main mains preliminary prelims open extended last time assistant
    up and for with from till until by to of on in new official final revised check
    january february march april may june july august september october november december
    jan feb mar apr jun jul aug sep sept oct nov dec ii iii iv vi vii viii ix xi xii xiii xiv xv xvi xvii
    ibps crp ssc upsc uppsc upsssc upessc dsssb psc police kerala rrc rrb bank
    level tier scale board department commission officer nominated provisionally programme supplementary
""".split())


def related_title_tokens(row):
    words = set(re.findall(r"[a-z][a-z0-9]{1,}", str(row.get("title") or "").lower()))
    department_words = set(re.findall(r"[a-z][a-z0-9]{1,}", str(row.get("department") or "").lower()))
    return words - RELATED_COMMON_WORDS - department_words


def related_job_rows(row, rows, limit=3, same_department_only=False):
    department = re.sub(r"\W+", "", str(row.get("department") or "").lower())
    tokens = related_title_tokens(row)
    if not department or (not tokens and not same_department_only):
        return []
    ranked = []
    for candidate in public_rows(rows):
        if candidate["id"] == row.get("id"):
            continue
        if re.sub(r"\W+", "", str(candidate.get("department") or "").lower()) != department:
            continue
        deadline = iso_date(candidate.get("last_date"))
        if deadline and deadline < TODAY.isoformat():
            continue
        exam_date = iso_date(candidate.get("exam_date"))
        if str(candidate.get("category") or "").lower() == "admit card" and exam_date and exam_date < TODAY.isoformat():
            continue
        source_year = re.search(r"\b20\d{2}\b", str(row.get("title") or ""))
        target_year = re.search(r"\b20\d{2}\b", str(candidate.get("title") or ""))
        if source_year and target_year and source_year.group() != target_year.group():
            continue
        shared = tokens & related_title_tokens(candidate)
        if not shared and not same_department_only:
            continue
        # Prefer the most specific overlapping title. Use the existing order
        # for equal scores (the publisher supplies newest published rows first).
        ranked.append((len(shared), candidate))
    ranked.sort(key=lambda item: item[0], reverse=True)
    return [candidate for _, candidate in ranked[:limit]]


def render_related_jobs(row, rows):
    related = related_job_rows(row, rows)
    heading = "संबंधित भर्ती और परीक्षा अपडेट"
    if not related:
        related = related_job_rows(row, rows, same_department_only=True)
        heading = "इसी विभाग की अन्य अपडेट"
    if not related:
        return ""
    items = "\n".join(
        f'<li><a href="{esc(job_path(other, rows))}">{esc(other.get("title"))}</a></li>'
        for other in related
    )
    return '<section class="related-jobs" aria-labelledby="related-jobs-heading"><h2 id="related-jobs-heading">' + esc(heading) + "</h2><ul>" + items + "</ul></section>"


def render_page(row, rows=None):
    rows = rows or [row]
    related_html = render_related_jobs(row, rows)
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
*{{box-sizing:border-box}}body{{margin:0;background:#f4f7fb;background-image:radial-gradient(ellipse at 0% 0%,#dceaff 0,transparent 49%),radial-gradient(ellipse at 100% 0%,#e6e4fa 0,transparent 46%),linear-gradient(135deg,#edf5ff 0%,#fcfdff 54%,#eaf5f5 100%);color:#172033;font:16px/1.7 system-ui,-apple-system,Segoe UI,sans-serif}}
header{{background:linear-gradient(120deg,#063b35,#087d63);color:#fff;padding:20px 16px}}.wrap{{max-width:900px;margin:auto;padding:0 16px}}
.brand{{font-weight:800;font-size:19px}}.brand span{{color:#a7f3d0}}main{{padding:28px 0 40px}}
article{{background:#fff;border:1px solid #dce7f8;border-radius:18px;padding:clamp(18px,4vw,30px);box-shadow:0 8px 28px #173a750d}}
.tag{{display:inline-block;background:#e5f0ff;color:#0954b5;border-radius:99px;padding:4px 11px;font-size:12px;font-weight:800}}
h1{{font-size:clamp(25px,5vw,36px);line-height:1.3;margin:13px 0 6px}}.dept{{color:#64748b;margin:0 0 20px}}
table{{width:100%;border-collapse:collapse;margin:18px 0}}th,td{{padding:12px 10px;border-bottom:1px solid #e5edf7;text-align:left;vertical-align:top}}th{{width:36%;color:#40536f;font-size:14px}}td{{overflow-wrap:anywhere}}
h2{{font-size:20px;margin-top:26px}}.description{{white-space:pre-line;overflow-wrap:anywhere;color:#334155}}
.actions{{display:flex;flex-wrap:wrap;gap:10px;margin-top:20px}}.action{{display:inline-block;background:#075bd9;color:white;text-decoration:none;padding:10px 15px;border-radius:10px;font-weight:800;font-size:14px}}
.note{{background:#f1f7ff;border:1px solid #d8e8ff;border-radius:12px;padding:13px;color:#40536f;font-size:13px;margin-top:20px}}
.related-jobs{{margin-top:20px;border-top:1px solid #dce7f8;padding-top:6px}}.related-jobs h2{{margin:12px 0 8px}}.related-jobs ul{{padding-left:20px;margin:0}}.related-jobs li{{margin:6px 0;overflow-wrap:anywhere}}.related-jobs a{{color:#075bd9;text-underline-offset:2px}}
footer{{padding:20px 16px;text-align:center;color:#64748b;font-size:13px}}footer a{{color:#075bd9;margin:0 7px}}
@media(max-width:560px){{th{{width:40%}}th,td{{padding:10px 7px;font-size:13px}}}}
</style>
<script>
window.MathJax = {{tex: {{inlineMath: [['$', '$'], ['\\\\(', '\\\\)']], displayMath: [['$$', '$$'], ['\\\\[', '\\\\]']], processEscapes: true}}, options: {{ignoreHtmlClass: '.*', processHtmlClass: 'sja-math-content'}}}};
</script>
<script defer src="https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-chtml.js"></script>
<style>.sja-math-content math{{max-width:100%;overflow-x:auto;font-size:1.05em}}.sja-math-content mjx-container{{max-width:100%;overflow-x:auto;overflow-y:hidden}}.sja-math-content mjx-container[display="true"]{{padding:6px 0}}</style>
<style id="sja-post-theme-v1">{POST_THEME_CSS}</style>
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
{related_html}
</article></main>
<footer><a href="{BASE}/">होम</a><a href="{BASE}/about">हमारे बारे में</a><a href="{BASE}/contact">संपर्क</a><a href="{BASE}/privacy">गोपनीयता नीति</a><a href="{BASE}/disclaimer">अस्वीकरण</a><a href="{BASE}/editorial-policy">संपादकीय नीति</a><p>© Sarkari Job Alert</p></footer>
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
        meta_label = "आवेदन की अंतिम तारीख"
        meta_value = "जिले के अनुसार अलग" if district_specific_deadlines(row) else (date_display(row.get("last_date")) or "अधिसूचना देखें")
        external = row.get("apply_url") or row.get("notification_url")
    elif category.lower() in ("admit card", "admitcard"):
        meta_label, meta_value = "परीक्षा की तारीख", date_display(row.get("exam_date")) or "प्रवेश पत्र देखें"
        external = row.get("admit_card_url") or row.get("notification_url")
    elif category.lower() in ("result", "results"):
        meta_label, meta_value = "परिणाम की तारीख", date_display(row.get("result_date")) or "परिणाम देखें"
        external = row.get("result_url") or row.get("notification_url")
    else:
        if row.get("notification_date"):
            meta_label, meta_value = "सूचना की तारीख", date_display(row.get("notification_date"))
        else:
            meta_label, meta_value = "पोस्ट प्रकाशित", date_display(row.get("created_at")) or "मूल सूचना देखें"
        external = row.get("notification_url")
        if str(row.get("id") or "") == "6bc99050-3ac9-4e40-b0b2-d96e07acba7a" and is_home_current(row) and row.get("apply_url"):
            meta_label, meta_value = "सुधार की अंतिम तारीख", "31 दिसंबर 2026"
            external = row.get("apply_url")
    external_link = ""
    if external and str(external).startswith(("https://", "mailto:")):
        label = "आधिकारिक लिंक"
        if str(row.get("id") or "") == "6bc99050-3ac9-4e40-b0b2-d96e07acba7a" and external == row.get("apply_url"):
            label = "पंजीकृत अभ्यर्थी लॉगिन"
        elif str(row.get("id") or "") == "5d0769d7-731d-4adb-9b38-712fd7d67cdd" and external == "https://apply.upessc.org/upessc":
            deadline = iso_date(row.get("last_date"))
            label = "आवेदन पोर्टल (OTR)" if deadline and deadline >= TODAY.isoformat() else "उम्मीदवार पोर्टल (OTR)"
        elif str(row.get("id") or "") == "91393a61-acaf-46a1-87b4-4077a48dba1c" and external == "https://uppbpb.gov.in/Home/Notice":
            label = "भर्ती सूचना / आवेदन लिंक"
        external_link = f'<a class="apply-btn" href="{esc(external)}" rel="nofollow noopener">{esc(label)} ↗</a>'
    return (
        '<article class="job-card"><div class="card-top">'
        f'<span class="tag">{esc(category_label(category))}</span><span class="status-tag">विवरण देखें</span></div>'
        f'<h3><a class="job-title-link" href="{detail}">{title}</a></h3>'
        f'<p class="department">{department}</p>'
        f'<div class="card-meta"><div class="meta-item"><small>{esc(meta_label)}</small><strong>{esc(meta_value)}</strong></div></div>'
        f'<p class="home-card-excerpt">{excerpt}</p>'
        f'<div class="card-actions"><a class="details-btn" href="{detail}">पूरी जानकारी पढ़ें</a>{external_link}</div></article>'
    )

def render_home_update_index(rows):
    """A lightweight, user-visible HTML list of every current sitemap job.
    Keep the eight-card homepage and its interactive filters unchanged."""
    groups = {}
    ordered = sorted(rows, key=lambda row: (
        not is_home_current(row),
        -int((iso_date(row.get("notification_date") or row.get("created_at")) or "0000-00-00").replace("-", "")),
        str(row.get("title") or "").lower(),
    ))
    for row in ordered:
        label = category_label(row.get("category"))
        title = esc(row.get("title") or "सरकारी अपडेट")
        href = esc(job_path(row, rows))
        past = ' <small>(पुरानी सूचना)</small>' if not is_home_current(row) else ""
        groups.setdefault(label, []).append(f'<li><a href="{href}">{title}</a>{past}</li>')
    sections = []
    for label in ("भर्ती", "प्रवेश पत्र", "परिणाम", "महत्वपूर्ण अपडेट"):
        items = groups.get(label, [])
        if items:
            sections.append(f'<h3 style="font-size:15px;margin:14px 0 6px">{label} ({len(items)})</h3>'
                            + '<ul style="padding-left:22px;margin:0;line-height:1.9">' + "".join(items) + "</ul>")
    return ('<details id="sja-static-update-list" style="margin-top:12px;padding:10px 14px;border:1px solid #dce5ef;border-radius:10px;overflow-wrap:anywhere">'
            '<summary style="cursor:pointer;font-weight:650">सभी प्रकाशित अपडेट की सूची (' + str(len(rows)) + ')</summary>'
            '<p style="margin:8px 0;font-size:13px">विभाग और विषय के अनुसार विवरण खोलें। पुरानी सूचना में नई आवेदन अवधि चालू होना आवश्यक नहीं है।</p>'
            + "".join(sections) + '</details>')


def update_home_update_index(content, rows):
    marker = "SJA_HOME_ALL_UPDATES"
    begin = f"<!-- {marker}_START -->"
    end = f"<!-- {marker}_END -->"
    block = render_home_update_index(rows)
    if begin in content or end in content:
        return replace_marker_block(content, marker, block)
    anchor = '<div class="show-more-wrap"><button class="show-more-jobs" id="showMoreJobs" type="button" hidden>सभी अपडेट देखें</button></div>'
    if anchor not in content:
        # Older test fixtures may contain only the required static-card markers.
        # Keep generation independent of optional homepage controls.
        return content
    return content.replace(anchor, anchor + "\n      " + begin + "\n" + block + "\n" + end, 1)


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


def mark_old_vacancy(html_text):
    """Keep a preserved vacancy page useful without advertising a past deadline as open."""
    if 'data-sja-expired="true"' in html_text:
        return html_text
    if '<span class="tag">भर्ती</span>' not in html_text:
        return html_text
    match = re.search(
        r"<tr><th>आवेदन की अंतिम तारीख</th><td>(\d{1,2}) ([^< ]+) (\d{4})</td></tr>",
        html_text,
    )
    if not match or "<table><tbody>" not in html_text:
        return html_text
    months = {date_display(date(2000, i, 1).isoformat()).split()[1]: i for i in range(1, 13)}
    try:
        deadline = date(int(match[3]), months[match[2]], int(match[1]))
    except (KeyError, ValueError):
        return html_text
    if deadline >= TODAY:
        return html_text
    banner = (
        '<div class="note" data-sja-expired="true" role="note">'
        '<strong>पुरानी भर्ती सूचना:</strong> इस लेख में दर्ज आवेदन की अंतिम तारीख '
        + esc(date_display(deadline.isoformat()))
        + ' बीत चुकी है। किसी समय-विस्तार या अगले चरण की पुष्टि के लिए मूल विभागीय सूचना देखें। '
        + '<a href="' + BASE + '/">वर्तमान भर्ती अपडेट देखें</a>।</div>\n'
    )
    updated = html_text.replace("<table><tbody>", banner + "<table><tbody>", 1)

    def relabel_actions(match):
        return (match[0]
                .replace(">ऑनलाइन आवेदन ↗</a>", ">पुराना आवेदन पोर्टल — स्थिति जाँचें ↗</a>")
                .replace(">ईमेल से आवेदन भेजें ↗</a>", ">पुराना आवेदन ईमेल — नई सूचना देखें ↗</a>"))

    return re.sub(r'<div class="actions">.*?</div>', relabel_actions, updated, count=1, flags=re.S)


def generate(rows, output=OUT):
    selected = public_rows(rows)
    output.mkdir(parents=True, exist_ok=True)
    homepage = output.parent / "index.html"
    if homepage.exists():
        home_html = homepage.read_text(encoding="utf-8")
        cards = "\n".join(render_home_card(row, selected) for row in home_rows(selected)[:8])
        home_html = replace_marker_block(home_html, "SJA_HOME_JOBS", cards or '<div class="empty-state">अभी कोई प्रकाशित अपडेट उपलब्ध नहीं है।</div>')
        home_html = update_home_update_index(home_html, selected)
        home_html = re.sub(r'(<span class="result-count" id="resultCount">).*?(</span>)', lambda m: m.group(1) + f"{len(selected)} अपडेट" + m.group(2), home_html, count=1)
        homepage.write_text(home_html, encoding="utf-8")
    expected = set()
    legacy_redirects = []
    sitemap_entries = []

    for row in selected:
        clean_path = job_path(row, selected)
        filename = Path(clean_path).name + ".html"
        expected.add(filename)
        (output / filename).write_text(render_page(row, selected), encoding="utf-8")

        # Redirect old indexed full-UUID URLs to the clean canonical URL.
        legacy_path = f"/jobs/{job_slug(row)}-{row['id']}"
        if legacy_path != clean_path:
            legacy_redirects.extend([f"{legacy_path} {clean_path} 301", f"{legacy_path}.html {clean_path} 301"])

        updated = iso_date(row.get("updated_at") or row.get("created_at"))
        lastmod = f"<lastmod>{updated}</lastmod>" if updated else ""
        sitemap_entries.append(f"<url><loc>{BASE}{clean_path}</loc>{lastmod}</url>")

    # Keep previously published detail HTML in place.
    # Older URLs may already be indexed or externally shared; do not delete them
    # when a record expires or is no longer in the current published sitemap.

    for old_page in output.glob("*.html"):
        if old_page.name in expected:
            continue
        original = old_page.read_text(encoding="utf-8")
        archived = mark_old_vacancy(original)
        # Keep historical article appearance consistent without changing content or URL.
        archived = archived.replace("body{margin:0;background:#f4f7fb;color:", "body{margin:0;background:#f4f7fb;background-image:radial-gradient(ellipse at 0% 0%,#dceaff 0,transparent 49%),radial-gradient(ellipse at 100% 0%,#e6e4fa 0,transparent 46%),linear-gradient(135deg,#edf5ff 0%,#fcfdff 54%,#eaf5f5 100%);color:", 1)
        # Existing archive files remain accessible; make their metadata agree with the actual 200 URL.
        old_url = f"{BASE}/jobs/{old_page.name}"
        archived = archived.replace(old_url, old_url.removesuffix(".html"))
        if POST_THEME_MARKER not in archived and "<main class=\"wrap\"><article>" in archived and "</head>" in archived:
            archived = archived.replace("</head>", POST_THEME_MARKER + POST_THEME_CSS + "</style>\n</head>", 1)
        if archived != original:
            old_page.write_text(archived, encoding="utf-8")

    # Redirect historical slug-only links only when exactly one surviving job file matches.
    # Never send an expired/removed article to an unrelated job or the homepage.
    physical_stems = {p.stem for p in output.glob("*.html")}
    aliases = {}
    uuid_pattern = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
    routed_sources = {line.split()[0] for line in legacy_redirects}
    for stem in sorted(physical_stems):
        if not re.fullmatch(r"[a-z0-9-]+", stem):
            continue
        # Cloudflare defaults to a 307 for .html; retain the old address as a permanent alias.
        target = f"/jobs/{stem}"
        if f"{target}.html" not in routed_sources:
            legacy_redirects.append(f"{target}.html {target} 301")
        if target in routed_sources:
            continue
        match = re.fullmatch(r"(.+)-(" + uuid_pattern + r")", stem)
        if match:
            aliases.setdefault(match.group(1), []).append(target)
    for slug, targets in aliases.items():
        if slug == "update" or slug in physical_stems or len(targets) != 1:
            continue
        target = targets[0]
        legacy_redirects.extend([f"/jobs/{slug} {target} 301", f"/jobs/{slug}.html {target} 301"])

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

    # The same UUID and slug keep old links working; the sitemap lists only direct 200 URLs.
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
