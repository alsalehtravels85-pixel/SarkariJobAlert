import tempfile
import unittest
from pathlib import Path
from scripts.generate_job_pages import generate, render_page, public_rows


class StaticJobPageTests(unittest.TestCase):
    def sample(self, **updates):
        row = {
            "id": "abc-123", "title": "Test Recruitment 2026",
            "department": "Test Department", "category": "Vacancy",
            "vacancies": 10, "qualification": "12th Pass",
            "last_date": "2099-12-31", "fees": "100",
            "age_limit": "18-25 years", "selection_process": "Written Exam",
            "notification_url": "https://example.gov.in/notice.pdf",
            "apply_url": "https://example.gov.in/apply",
            "description": "उम्मीदवार आधिकारिक अधिसूचना पढ़ें।",
            "status": "published",
        }
        row.update(updates)
        return row

    def test_page_has_unique_canonical_metadata_and_official_links(self):
        page = render_page(self.sample())
        self.assertIn("https://sarkari-jobalert.com/jobs/test-recruitment-2026-abc-123", page)
        self.assertIn("<title>Test Recruitment 2026 | Sarkari Job Alert</title>", page)
        self.assertIn("12th Pass", page)
        self.assertIn("https://example.gov.in/notice.pdf", page)
        self.assertIn('rel="noopener noreferrer"', page)
        self.assertIn("स्वतंत्र सूचना वेबसाइट", page)

    def test_untrusted_html_is_escaped(self):
        page = render_page(self.sample(title="<script>alert(1)</script>"))
        self.assertNotIn("<script>alert(1)</script>", page)
        self.assertIn("&lt;script&gt;", page)

    def test_drafts_and_expired_vacancies_are_excluded(self):
        rows = [
            self.sample(),
            self.sample(id="draft-1", status="draft"),
            self.sample(id="expired-1", last_date="2000-01-01"),
        ]
        self.assertEqual([x["id"] for x in public_rows(rows)], ["abc-123"])

    def test_admit_card_and_result_fields_are_rendered(self):
        admit = self.sample(category="Admit Card", exam_date="2099-01-01",
                            admit_card_release_date="2098-12-20",
                            admit_card_url="https://example.gov.in/admit")
        self.assertIn("प्रवेश पत्र डाउनलोड करें", render_page(admit))
        result = self.sample(category="Result", result_date="2099-02-01",
                             result_status="Declared", result_url="https://example.gov.in/result")
        self.assertIn("परिणाम / नोटिस देखें", render_page(result))
        self.assertIn("Declared", render_page(result))

    def test_result_page_prefers_specific_official_notice_over_homepage(self):
        row = self.sample(
            category="Result",
            result_url="https://bpsc.bihar.gov.in/",
            notification_url="https://bpsc.bihar.gov.in/wp-content/uploads/result.pdf",
            merit_list_url="https://bpsc.bihar.gov.in/",
        )
        page = render_page(row)
        self.assertIn('href="https://bpsc.bihar.gov.in/wp-content/uploads/result.pdf"', page)
        self.assertNotIn(">मेरिट सूची ↗</a>", page)

    def test_corrected_sdma_title_keeps_its_existing_indexed_url(self):
        row = self.sample(
            id="92b5ba65-5e52-4437-843d-ed9dc99d4b10",
            title="UP SDMA Internship 2026-27: 27 सीटें, ₹10,000 मासिक स्टाइपेंड",
        )
        from scripts.generate_job_pages import job_path
        self.assertEqual(
            job_path(row, [row]),
            "/jobs/up-sdma-internship-2026-27-27-10-000-92b5ba65-5e52-4437-843d-ed9dc99d4b10",
        )

    def test_editorial_title_updates_preserve_three_indexed_urls(self):
        from scripts.generate_job_pages import job_path
        pinned = {
            "6bc99050-3ac9-4e40-b0b2-d96e07acba7a": "cmat-2027-registration-open-regular-deadline-20-december",
            "42241d1f-978f-4cb2-995b-ab627029e8fd": "up-police-constable-normalised-marks-2026-15",
            "a505fb3b-9926-40f6-940f-36c5f0353bf0": "upsssc-bcg-technician-result-2026-76-candidates-shortlisted-document-u",
        }
        for record_id, original_slug in pinned.items():
            row = self.sample(id=record_id, title="Corrected editorial title")
            self.assertEqual(job_path(row, [row]), f"/jobs/{original_slug}-{record_id}")

    def test_home_promotes_current_rows_without_deleting_archive(self):
        from scripts.generate_job_pages import home_rows, render_home_card
        today_job = self.sample(id="current", created_at="2026-12-25", updated_at="2026-12-25")
        old_result = self.sample(id="old-result", category="Result", last_date=None, created_at="2026-11-01", updated_at="2026-12-25")
        ended = self.sample(id="42241d1f-978f-4cb2-995b-ab627029e8fd", category="Latest Update", last_date=None, created_at="2026-12-25")
        old_admit = self.sample(id="old-admit", category="Admit Card", exam_date="2000-01-01", last_date=None)
        from unittest.mock import patch
        from datetime import date
        rows = [ended, old_result, old_admit, today_job]
        with patch("scripts.generate_job_pages.TODAY", date(2026,12,25)):
            self.assertEqual([r["id"] for r in home_rows(public_rows(rows))], ["current", "old-result"])
            self.assertEqual(len(public_rows(rows)),4)
        card = render_home_card(self.sample(category="Latest Update", notification_date=None, created_at="2026-12-25"), [])
        self.assertIn("पोस्ट प्रकाशित", card)
        self.assertNotIn("तारीख की पुष्टि नहीं हुई", card)
        self.assertIn(">महत्वपूर्ण अपडेट</span>", card)

    def test_same_day_deadline_remains_visible_and_old_results_stay_indexable(self):
        from datetime import date
        from unittest.mock import patch
        from scripts.generate_job_pages import home_rows, job_path
        active = self.sample(id="same-day", created_at="2026-12-25", last_date="2026-12-25")
        past = self.sample(id="archive-result", category="Result", last_date=None,
                           created_at="2026-11-01", updated_at="2026-12-25")
        with patch("scripts.generate_job_pages.TODAY", date(2026, 12, 25)):
            rows = public_rows([past, active])
            self.assertEqual([r["id"] for r in home_rows(rows)], ["same-day", "archive-result"])
            self.assertIn(job_path(past, rows), render_page(past, rows))
            self.assertEqual(len(rows), 2)

    def test_related_links_only_same_department_and_relevant_published_topic(self):
        current = self.sample(id="clerk-current", title="IBPS Clerk Mains Admit Card 2026",
                              department="Institute of Banking Personnel Selection (IBPS)", category="Admit Card")
        relevant = self.sample(id="clerk-result", title="IBPS Clerk Prelims Result 2026",
                               department=current["department"], category="Result", last_date=None)
        other_topic = self.sample(id="po-result", title="IBPS PO Result 2026", department=current["department"], category="Result")
        draft = self.sample(id="clerk-draft", title="IBPS Clerk Result 2026", department=current["department"], status="draft")
        expired = self.sample(id="clerk-expired", title="IBPS Clerk Recruitment 2025", department=current["department"], last_date="2000-01-01")
        other_department = self.sample(id="clerk-other", title="Bank Clerk Result 2026", department="Other bank")
        stale_admit = self.sample(id="clerk-old", title="IBPS Clerk Admit Card 2025", department=current["department"],
                                  category="Admit Card", exam_date="2000-01-01")
        rows = [current, relevant, other_topic, draft, expired, other_department, stale_admit]
        from scripts.generate_job_pages import related_job_rows, job_path
        self.assertEqual([item["id"] for item in related_job_rows(current, rows)], ["clerk-result"])
        page = render_page(current, rows)
        self.assertIn('href="' + job_path(relevant, rows) + '"', page)
        self.assertNotIn(job_path(draft, rows), page)
        self.assertNotIn(job_path(expired, rows), page)
        self.assertNotIn(job_path(other_topic, rows), page)
        self.assertNotIn(job_path(other_department, rows), page)
        self.assertNotIn(job_path(stale_admit, rows), page)
        self.assertIn('rel="canonical" href="https://sarkari-jobalert.com' + job_path(current, rows) + '"', page)
        self.assertNotIn('related-jobs-heading', render_page(current, [current]))
        fallback = render_page(current, [current, other_topic, draft, expired, other_department, stale_admit])
        self.assertIn('इसी विभाग की अन्य अपडेट', fallback)
        self.assertIn(job_path(other_topic, [current, other_topic]), fallback)
        self.assertNotIn(job_path(other_department, [current, other_topic]), fallback)

    def test_old_vacancy_preserves_url_and_notice_but_marks_expired_date(self):
        from scripts.generate_job_pages import mark_old_vacancy
        old = self.sample(last_date="2000-01-01")
        source = render_page(old)
        result = mark_old_vacancy(source)
        self.assertIn('data-sja-expired="true"', result)
        self.assertIn('पुराना आवेदन पोर्टल', result)
        self.assertNotIn('>ऑनलाइन आवेदन ↗</a>', result)
        self.assertIn('https://example.gov.in/notice.pdf', result)
        self.assertIn('rel="canonical" href="https://sarkari-jobalert.com/jobs/test-recruitment-2026-abc-123"', result)
        self.assertEqual(mark_old_vacancy(result), result)
        future = render_page(self.sample())
        self.assertEqual(mark_old_vacancy(future), future)
        result_page = render_page(self.sample(category="Result", last_date="2000-01-01"))
        self.assertEqual(mark_old_vacancy(result_page), result_page)

    def test_generator_preserves_previously_published_html_and_other_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "jobs"
            out.mkdir()
            (out / "old.html").write_text("old", encoding="utf-8")
            (out / "keep.txt").write_text("keep", encoding="utf-8")
            generate([self.sample()], output=out)
            self.assertTrue((out / "test-recruitment-2026-abc-123.html").exists())
            self.assertTrue((out / "old.html").exists())
            self.assertTrue((out / "keep.txt").exists())
            self.assertTrue((out.parent / "job-redirects.js").exists())
            self.assertIn("/jobs/test-recruitment-2026-abc-123", (out.parent / "job-redirects.js").read_text(encoding="utf-8"))
            self.assertIn("# BEGIN generated SarkariJobAlert legacy job URL redirects", (out.parent / "_redirects").read_text(encoding="utf-8"))


    def test_legacy_alias_resolves_to_same_article_and_sitemap_is_direct(self):
        record = self.sample(id="12345678-1234-1234-1234-123456789abc")
        public = "/jobs/test-recruitment-2026-12345678-1234-1234-1234-123456789abc"
        with tempfile.TemporaryDirectory() as temp:
            out = Path(temp) / "jobs"
            generate([record], output=out)
            rules = (out.parent / "_redirects").read_text()
            self.assertTrue((out / (Path(public).name + ".html")).exists())
            self.assertIn(f"/jobs/test-recruitment-2026 {public} 301", rules)
            self.assertIn(f"/jobs/test-recruitment-2026.html {public} 301", rules)
            self.assertIn(f"{public}.html {public} 301", rules)
            self.assertNotIn(f"{public} {public} 301", rules)
            sitemap = (out.parent / "sitemap-jobs.xml").read_text()
            self.assertIn(f"<loc>https://sarkari-jobalert.com{public}</loc>", sitemap)
            self.assertNotIn(f"{public}.html</loc>", sitemap)
            page = (out / (Path(public).name + ".html")).read_text()
            self.assertIn(f'rel="canonical" href="https://sarkari-jobalert.com{public}"', page)


class StaticStudyGuidePageTests(unittest.TestCase):
    def test_republished_guide_uses_old_slug_and_has_readable_hindi_content(self):
        from scripts.generate_school_article_pages import article_path, render_page
        row = {
            "id": 1,
            "slug": "2026-10-28-class-12-mathematics-1",
            "title": "Class 12 Mathematics: आव्यूह और सारणिक",
            "grade": "Class 12",
            "subject": "Mathematics",
            "article_type": "study_guide",
            "status": "published",
            "excerpt": "सारणिक का हल और पुनरावर्तन",
            "content": "## अभ्यास\n\nयदि x < 2, तो 2x − 4 ऋणात्मक है।\n\n1. गणना करें।\n2. उत्तर जाँचें।",
            "published_at": "2026-12-25T05:50:00+00:00",
        }
        expected = "/study-guides/2026-10-28-class-12-mathematics-1-1"
        self.assertEqual(article_path(row), expected)
        page = render_page(row)
        self.assertIn('rel="canonical" href="https://sarkari-jobalert.com' + expected + '"', page)
        self.assertIn('<html lang="hi">', page)
        self.assertIn("<h3>अभ्यास</h3>", page)
        self.assertIn("x &lt; 2", page)
        self.assertIn("2x − 4", page)
        self.assertIn("<li>उत्तर जाँचें।</li>", page)


    def test_study_guide_example_and_source_are_rendered_without_script(self):
        from scripts.generate_school_article_pages import render_markdown
        raw = """## हल किया उदाहरण

        2x + 1 = 5, इसलिए x = 2।

        ## संदर्भ

        https://ncert.nic.in/textbook.php

        <script>alert(1)</script>
        """
        rendered = render_markdown(raw)
        self.assertIn("<h3>हल किया उदाहरण</h3>", rendered)
        self.assertIn("2x + 1 = 5", rendered)
        self.assertIn('<a href="https://ncert.nic.in/textbook.php"', rendered)
        self.assertIn('rel="noopener noreferrer"', rendered)
        self.assertNotIn("<script>", rendered)
        self.assertIn("&lt;script&gt;", rendered)


    def test_study_guides_remain_and_retired_section_not_in_navigation(self):
        for name in ("index.html", "admin.html"):
            page = Path(name).read_text(encoding="utf-8")
            self.assertIn("homeEducationGuides", page)
            self.assertNotIn("homeEducationNews", page)
            self.assertNotIn('href="education-news.html"', page)
            self.assertNotIn("eq('article_type','news')", page)
        generator = Path("scripts/generate_school_article_pages.py").read_text(encoding="utf-8")
        self.assertIn('"article_type": "eq.study_guide"', generator)
        self.assertNotIn("SJA_HOME_NEWS", generator)
        sitemap = Path("scripts/generate-sitemap.mjs").read_text(encoding="utf-8")
        self.assertNotIn("/education-news.html", sitemap)
        self.assertIn("'/education'", sitemap)
        self.assertFalse(Path(".github/workflows/daily-education-news.yml").exists())


if __name__ == "__main__":
    unittest.main()
