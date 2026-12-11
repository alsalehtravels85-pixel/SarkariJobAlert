#!/usr/bin/env python3
"""Read-only daily Hindi-content and crawler-readiness audit for SarkariJobAlert."""
import csv
import os
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import urlparse

import requests

DB = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
BASE = "https://sarkari-jobalert.com"
OUT = Path("audit-output")
PAGE_SIZE = 500
TIMEOUT = (12, 30)
HEADERS = {"User-Agent": "SarkariJobAlertContentAudit/1.0 (+https://sarkari-jobalert.com)"}


def plain_text(value):
    text = str(value or "")
    text = re.sub(r"https?://\S+", " ", text)
    text = re.sub(r"(?m)^\s{0,3}#{1,6}\s*", "", text)
    text = re.sub(r"[*_~`]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def language_metrics(value, minimum=120):
    text = plain_text(value)
    devanagari = sum(0x0900 <= ord(ch) <= 0x097F for ch in text)
    latin = sum(("A" <= ch <= "Z") or ("a" <= ch <= "z") for ch in text)
    sentences = re.split(r"(?<=[.!?।])\s+|\n+", text)
    english_sentences = [
        sentence.strip()[:180]
        for sentence in sentences
        if len(re.findall(r"\b[A-Za-z]{2,}\b", sentence)) >= 9
        and not re.search(r"[\u0900-\u097F]", sentence)
    ]
    ratio = round(devanagari / max(1, devanagari + latin), 3)
    flags = []
    if devanagari + latin < minimum:
        if latin >= 18 and devanagari == 0:
            flags.append("अंग्रेज़ी-मात्र पाठ")
        else:
            return ratio, devanagari, latin, flags, []
    if ratio < 0.45 and latin >= 18:
        flags.append("हिंदी अनुपात कम")
    if english_sentences:
        flags.append("अंग्रेज़ी वाक्य मौजूद")
    return ratio, devanagari, latin, flags, english_sentences[:3]


def fetch_table(table, select):
    rows, offset = [], 0
    headers = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Accept": "application/json"}
    while True:
        response = requests.get(
            f"{DB}/rest/v1/{table}",
            headers={**headers, "Range-Unit": "items", "Range": f"{offset}-{offset + PAGE_SIZE - 1}"},
            params={"select": select, "status": "eq.published", "limit": PAGE_SIZE, "offset": offset},
            timeout=TIMEOUT,
        )
        response.raise_for_status()
        batch = response.json()
        if not isinstance(batch, list):
            raise RuntimeError(f"Unexpected response from {table}")
        rows.extend(batch)
        if len(batch) < PAGE_SIZE:
            return rows
        offset += PAGE_SIZE


def audit_content():
    results = []
    jobs = fetch_table(
        "jobs",
        "id,title,category,department,vacancies,result_status,description,qualification,fees,age_limit,selection_process",
    )
    for row in jobs:
        fields = [
            ("विभाग", row.get("department")),
            ("संक्षिप्त विवरण", row.get("vacancies")),
            ("परिणाम स्थिति", row.get("result_status")),
            ("लेख", row.get("description")),
            ("योग्यता", row.get("qualification")),
            ("शुल्क", row.get("fees")),
            ("आयु सीमा", row.get("age_limit")),
            ("चयन प्रक्रिया", row.get("selection_process")),
        ]
        for field_name, value in fields:
            if not str(value or "").strip():
                continue
            ratio, dev, latin, flags, samples = language_metrics(value, minimum=120 if field_name == "लेख" else 40)
            if flags:
                results.append({
                    "प्रकार": "नौकरी/परीक्षा पोस्ट",
                    "आईडी": row.get("id"),
                    "शीर्षक": row.get("title"),
                    "खंड": field_name,
                    "हिंदी अनुपात": ratio,
                    "देवनागरी अक्षर": dev,
                    "अंग्रेज़ी अक्षर": latin,
                    "समस्या": "; ".join(flags),
                    "उदाहरण": " | ".join(samples),
                })

    articles = fetch_table(
        "school_articles",
        "id,slug,title,excerpt,content,article_type,subject",
    )
    for row in articles:
        content = str(row.get("content") or "")
        lines = content.splitlines()
        if lines and plain_text(lines[0]).strip() == plain_text(row.get("title")).strip():
            content = "\\n".join(lines[1:])
        for field_name, value in (("सारांश", row.get("excerpt")), ("लेख", content)):
            if str(row.get("subject") or "").strip().lower() in ("english", "अंग्रेज़ी") and field_name == "लेख":
                # English passages/questions are necessary exercise material in English-subject guides.
                # The surrounding explanation and excerpt are still checked in Hindi.
                continue
            if not str(value or "").strip():
                continue
            ratio, dev, latin, flags, samples = language_metrics(value)
            if flags:
                results.append({
                    "प्रकार": "शिक्षा समाचार/अध्ययन मार्गदर्शिका",
                    "आईडी": row.get("id"),
                    "शीर्षक": row.get("title"),
                    "खंड": field_name,
                    "हिंदी अनुपात": ratio,
                    "देवनागरी अक्षर": dev,
                    "अंग्रेज़ी अक्षर": latin,
                    "समस्या": "; ".join(flags),
                    "उदाहरण": " | ".join(samples),
                })
    return jobs, articles, results


def check_url(url):
    result = {"URL": url, "स्थिति": "जाँच नहीं हुई", "भाषा": "", "Canonical": "", "Robots": "", "पाठ": ""}
    try:
        response = requests.get(url, headers=HEADERS, timeout=TIMEOUT, allow_redirects=True)
        result["स्थिति"] = str(response.status_code)
        if response.status_code >= 400:
            return result
        html = response.text[:2_000_000]
        result["भाषा"] = "hi" if re.search(r"<html[^>]+lang=[\"']hi[\"']", html, re.I) else "hi नहीं"
        result["Canonical"] = "मिला" if re.search(r"""<link[^>]+rel=["']canonical["'][^>]+href=""", html, re.I) else "नहीं मिला"
        result["Robots"] = "index,follow" if re.search(r"""<meta[^>]+name=["']robots["'][^>]+content=["']index,follow""", html, re.I) else "जाँचें"
        body = re.search(r"<body[^>]*>(.*?)</body>", html, re.I | re.S)
        result["पाठ"] = str(len(re.sub(r"<[^>]+>", " ", body.group(1)))) if body else "body नहीं मिला"
    except requests.RequestException as exc:
        result["स्थिति"] = "त्रुटि: " + str(exc)[:120]
    return result


def crawler_checks():
    checks = []
    robots_url = BASE + "/robots.txt"
    try:
        r = requests.get(robots_url, headers=HEADERS, timeout=TIMEOUT)
        body = r.text
        checks.append({"URL": robots_url, "स्थिति": str(r.status_code), "भाषा": "", "Canonical": "", "Robots": "Allow: /" if "Allow: /" in body else "Allow नियम जाँचें", "पाठ": "Sitemap निर्देश मिला" if "sitemap.xml" in body.lower() else "Sitemap निर्देश नहीं मिला"})
    except requests.RequestException as exc:
        checks.append({"URL": robots_url, "स्थिति": "त्रुटि: " + str(exc)[:120], "भाषा": "", "Canonical": "", "Robots": "", "पाठ": ""})

    sitemap_url = BASE + "/sitemap.xml"
    try:
        r = requests.get(sitemap_url, headers=HEADERS, timeout=TIMEOUT)
        checks.append({"URL": sitemap_url, "स्थिति": str(r.status_code), "भाषा": "", "Canonical": "", "Robots": "Sitemap index", "पाठ": "XML उपलब्ध" if r.status_code == 200 else "XML त्रुटि"})
        if r.ok:
            root = ET.fromstring(r.content)
            locs = [el.text.strip() for el in root.iter() if el.tag.endswith("loc") and el.text]
            for sm in locs:
                try:
                    sr = requests.get(sm, headers=HEADERS, timeout=TIMEOUT)
                    if not sr.ok:
                        checks.append({"URL": sm, "स्थिति": str(sr.status_code), "भाषा": "", "Canonical": "", "Robots": "", "पाठ": "Sitemap नहीं खुला"})
                        continue
                    sroot = ET.fromstring(sr.content)
                    page_urls = [el.text.strip() for el in sroot.iter() if el.tag.endswith("loc") and el.text]
                    for page_url in page_urls[:2]:
                        checks.append(check_url(page_url))
                except (requests.RequestException, ET.ParseError) as exc:
                    checks.append({"URL": sm, "स्थिति": "त्रुटि: " + str(exc)[:120], "भाषा": "", "Canonical": "", "Robots": "", "पाठ": ""})
    except (requests.RequestException, ET.ParseError) as exc:
        checks.append({"URL": sitemap_url, "स्थिति": "त्रुटि: " + str(exc)[:120], "भाषा": "", "Canonical": "", "Robots": "", "पाठ": ""})
    for page in (
        "education.html", "education-news.html",
        "about.html", "contact.html", "privacy.html", "disclaimer.html", "editorial-policy.html",
        "jobs/up-police-si-recruitment-2026-91393a61-acaf-46a1-87b4-4077a48dba1c.html",
        "jobs/dsssb-draft-answer-key-2026-21-post-codes-objection-schedule-b43713e6-01a0-421e-86fe-76dfab9ed201.html",
    ):
        checks.append(check_url(BASE + "/" + page))
    return checks


def main():
    if not DB.startswith("https://") or not KEY:
        raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required")
    OUT.mkdir(parents=True, exist_ok=True)
    jobs, articles, flagged = audit_content()
    content_path = OUT / "hindi-content-review.csv"
    fields = ["प्रकार", "आईडी", "शीर्षक", "खंड", "हिंदी अनुपात", "देवनागरी अक्षर", "अंग्रेज़ी अक्षर", "समस्या", "उदाहरण"]
    with content_path.open("w", newline="", encoding="utf-8-sig") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        writer.writerows(flagged)

    crawler = crawler_checks()
    crawler_path = OUT / "crawler-access-check.csv"
    cfields = ["URL", "स्थिति", "भाषा", "Canonical", "Robots", "पाठ"]
    with crawler_path.open("w", newline="", encoding="utf-8-sig") as stream:
        writer = csv.DictWriter(stream, fieldnames=cfields)
        writer.writeheader()
        writer.writerows(crawler)

    summary = (
        f"प्रकाशित नौकरी/परीक्षा पोस्ट: {len(jobs)}\\n"
        f"प्रकाशित शिक्षा समाचार/अध्ययन लेख: {len(articles)}\\n"
        f"भाषा समीक्षा के लिए चिह्नित खंड: {len(flagged)}\\n"
        f"क्रॉलर पहुँच जाँच: {len(crawler)} URL\\n"
        "यह रिपोर्ट केवल पढ़ती है; कोई पोस्ट, URL, स्थिति या डेटाबेस रिकॉर्ड नहीं बदलती।\\n"
    )
    (OUT / "summary.txt").write_text(summary, encoding="utf-8")
    print(summary, flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
