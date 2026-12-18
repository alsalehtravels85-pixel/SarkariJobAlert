import signal
import time
import unittest
from pathlib import Path
from unittest.mock import MagicMock, Mock

from scripts import fetch_jobs, job_article_writer, recruitment_sources


class NationwideScannerTests(unittest.TestCase):
    def test_all_jurisdictions_have_official_seeds_and_up_first(self):
        self.assertEqual(len(recruitment_sources.STATE_AND_UT_SOURCES), 35)
        self.assertGreaterEqual(len(fetch_jobs.SOURCES), 70)
        self.assertTrue(all(fetch_jobs.official(url) for _, url in fetch_jobs.SOURCES))
        self.assertIn("UPSSSC", fetch_jobs.SOURCES[0][0])
        self.assertFalse(fetch_jobs.official("https://upanganwadibharti.in.example.com"))
        self.assertTrue(fetch_jobs.official("https://www.upanganwadibharti.in/"))

    def test_national_admit_discovery_uses_official_domains(self):
        page = '<li><a href="/exam-admit">Railway NTPC Admit Card Released</a></li><li><a href="https://fake.org/exam">Hall ticket download</a></li>'
        got = fetch_jobs.discover_up_updates(page, "https://rrb.indianrailways.gov.in/", require_up=False)
        self.assertEqual(len(got), 1)
        self.assertEqual(got[0][0], "Admit Card")

    def test_hindi_official_deadline_and_count(self):
        got = fetch_jobs.extract_fields("कुल रिक्त पद 172। आवेदन करने की अंतिम तिथि 19.12.2026 होगी।")
        self.assertEqual(got["last_date"], "2026-12-19")
        self.assertEqual(got["vacancies"], "172")

    def test_post_is_draft_only_and_requires_verified_return(self):
        session = Mock()
        rec = dict(title="Example Recruitment", description="Verified text", category="Vacancy",
                   notification_url="https://ssc.gov.in/notice.pdf", status="draft")
        with self.assertRaises(ValueError):
            fetch_jobs.insert_verified_draft(session, dict(rec, status="published"))
        session.post.assert_not_called()
        session.post.return_value.json.return_value = [dict(rec, id="test-id")]
        self.assertEqual(fetch_jobs.insert_verified_draft(session, rec), "test-id")
        session.post.return_value.json.return_value = []
        with self.assertRaises(RuntimeError):
            fetch_jobs.insert_verified_draft(session, rec)

    def test_repeat_filler_is_not_a_completed_draft(self):
        para = " ".join(["आवेदन की आधिकारिक सूचना पूरी तरह पढ़कर उम्मीदवार अपनी योग्यता और दस्तावेज खुद सत्यापित करें।"] * 25)
        self.assertFalse(job_article_writer.usable_original_draft(para + "\n\n" + para, {}, "मूल"))

    def test_manual_and_marked_push_cannot_trigger_expiry(self):
        yml = Path(".github/workflows/auto-government-jobs.yml").read_text()
        destructive = yml.split("- name: Permanently delete expired", 1)[1].split("        env:", 1)[0]
        self.assertIn("github.event_name == 'schedule'", destructive)
        self.assertNotIn("workflow_dispatch", destructive)
        self.assertIn("contains(github.event.head_commit.message, '[scan-now]')", yml)


class SarkariResultDiscoveryTests(unittest.TestCase):
    def test_only_official_notice_survives_third_party_discovery(self):
        page = "https://www.sarkariresult.com/2026/ssc-test/"
        html = '<a href="/uploads/test.pdf">Download Notification</a><a href="https://example.com/a.pdf">Notification</a><a href="https://ssc.gov.in/notice.pdf">Download Notification</a>'
        got = list(fetch_jobs.sarkariresult_official_leads(html, page, "Vacancy", "SSC Combined Recruitment 2026"))
        self.assertEqual(got, [("SSC", "Vacancy", "SSC Combined Recruitment 2026", "https://ssc.gov.in/notice.pdf")])

    def test_no_sarkariresult_url_sent_to_supabase_even_in_source_field(self):
        session = Mock()
        rec = dict(status="draft", notification_url="https://ssc.gov.in/notice.pdf",
                   source_url="https://www.sarkariresult.com/2026/ssc-test/")
        with self.assertRaises(ValueError):
            fetch_jobs.insert_verified_draft(session, rec)
        session.post.assert_not_called()

class ScannerBudgetTests(unittest.TestCase):
    def test_round_robin_preserves_first_up_and_gives_others_a_turn(self):
        q=[("UP","a"),("UP","b"),("Central","c"),("State","d"),("Central","e")]
        self.assertEqual(fetch_jobs.round_robin_departments(q),
                         [("UP","a"),("Central","c"),("State","d"),("UP","b"),("Central","e")])

    def test_hindi_selection_panels_are_not_vacancies(self):
        html='<a href="/notice.pdf">भर्ती अधिसूचना 2026: चयन पैनल जारी</a>'
        self.assertEqual(fetch_jobs.discover_links(html,"https://ssc.gov.in/"), [])

    def test_expired_vacancy_read_does_not_contact_source(self):
        session = Mock()
        self.assertEqual(fetch_jobs.fetch(session, "https://ssc.gov.in/notice.pdf",
                                         deadline=time.monotonic() - 1), (None, None, None))
        session.get.assert_not_called()

    @unittest.skipUnless(hasattr(signal, "setitimer"), "Linux Actions timer")
    def test_slow_body_closes_and_does_not_consume_the_next_phase(self):
        session = MagicMock()
        response = session.get.return_value.__enter__.return_value
        response.status_code = 200
        response.url = "https://ssc.gov.in/notice.pdf"
        def slow_body(_):
            time.sleep(1)
            yield b"late"
        response.iter_content.side_effect = slow_body
        previous = signal.getsignal(signal.SIGALRM)
        started = time.monotonic()
        got = fetch_jobs.fetch(session, response.url, deadline=started + 0.04)
        self.assertEqual(got, (None, None, None))
        self.assertLess(time.monotonic() - started, 0.8)
        session.get.return_value.__exit__.assert_called_once()
        self.assertEqual(signal.getsignal(signal.SIGALRM), previous)
        self.assertEqual(signal.getitimer(signal.ITIMER_REAL), (0.0, 0.0))
        response.iter_content.side_effect = None
        response.iter_content.return_value = [b"following phase"]
        response.headers = {"Content-Type": "application/pdf"}
        self.assertEqual(fetch_jobs.fetch(session, response.url,
            deadline=time.monotonic() + 2)[0], b"following phase")
