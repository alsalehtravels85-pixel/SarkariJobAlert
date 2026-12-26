import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts.generate_post_share_cards import generate, patch_meta, read_details

URL = "https://sarkari-jobalert.com/jobs/test.html"
HTML = f"""<!doctype html><html><head>
<link rel="canonical" href="{URL}"><meta property="article:section" content="भर्ती">
<meta property="og:image" content="old.jpg"><meta name="twitter:card" content="summary">
</head><body><h1>UP भर्ती &amp; परीक्षा 2026</h1>
<table><tr><th>कुल पद</th><td>1,483 पद</td></tr>
<tr><th>आवेदन की अंतिम तारीख</th><td>जिले के अनुसार अलग</td></tr></table></body></html>"""

class ShareCardsTest(unittest.TestCase):
    def test_details_use_published_facts(self):
        title, category, facts = read_details(HTML, "jobs/test.html")
        self.assertEqual(title, "UP भर्ती & परीक्षा 2026")
        self.assertEqual(category, "भर्ती")
        self.assertEqual(facts, ["अंतिम तारीख: जिले के अनुसार अलग", "कुल पद: 1,483 पद"])

    def test_details_accept_direct_public_route_without_changing_disk_filename(self):
        direct = HTML.replace(URL, URL.removesuffix(".html"))
        self.assertEqual(read_details(direct, "jobs/test.html"), read_details(HTML, "jobs/test.html"))

    def test_og_patch_is_idempotent_and_leaves_body_intact(self):
        p = patch_meta(HTML, "https://sarkari-jobalert.com/share/test.jpg", "UP & परीक्षा")
        self.assertEqual(p.count('property="og:image"'), 1)
        self.assertNotIn('old.jpg', p)
        self.assertIn('name="twitter:card" content="summary_large_image"', p)
        self.assertIn('UP &amp; परीक्षा', p)
        self.assertEqual(p.split("</head>")[1], HTML.split("</head>")[1])
        self.assertEqual(patch_meta(p, "https://sarkari-jobalert.com/share/test.jpg", "UP & परीक्षा"), p)

    def test_refresh_reuses_asset_and_never_removes_hub_cover(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "jobs").mkdir()
            (root / "share").mkdir()
            hub = root / "share" / "home.jpg"
            hub.write_bytes(b"hub")
            page = root / "jobs" / "test.html"
            page.write_text(HTML)
            def write_preview(dst, *_):
                dst.parent.mkdir(parents=True, exist_ok=True)
                dst.write_bytes(b"test")
            with patch("scripts.generate_post_share_cards.draw_cover", side_effect=write_preview) as render:
                self.assertEqual(generate(root, ["jobs"]), 1)
                old = list((root / "share" / "posts" / "jobs").glob("*.jpg"))
                self.assertEqual(len(old), 1)
                self.assertEqual(generate(root, ["jobs"]), 1)
                self.assertEqual(render.call_count, 1)
                page.write_text(HTML.replace("1,483 पद", "1,500 पद"))
                self.assertEqual(generate(root, ["jobs"]), 1)
                self.assertEqual(render.call_count, 2)
                self.assertFalse(old[0].exists())
                self.assertEqual(hub.read_bytes(), b"hub")

if __name__ == "__main__":
    unittest.main()

