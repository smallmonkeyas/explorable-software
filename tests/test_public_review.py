from __future__ import annotations

import importlib.util
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    "build_public_review", ROOT / "tools/build_public_review.py"
)
assert SPEC and SPEC.loader
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class PublicReviewEncodingTests(unittest.TestCase):
    def test_html_reader_declares_utf8_and_escapes_source_text(self) -> None:
        raw = "# 中文标题\n<script>alert('x')</script>\n".encode("utf-8")
        rendered = MODULE.render_text_reader("docs/示例.md", raw)
        text = rendered.decode("utf-8")
        self.assertIn('<meta charset="utf-8">', text)
        self.assertIn("中文标题", text)
        self.assertIn("docs/示例.md", text)
        self.assertIn("&lt;script&gt;", text)
        self.assertNotIn("<script>alert", text)

    def test_reader_navigation_targets_the_project_at_any_directory_depth(self) -> None:
        home = "https://example.github.io/project/index.html"
        text = MODULE.render_text_reader(
            "game/main.js", b"const value = 1;\n", home_url=home
        ).decode("utf-8")
        self.assertIn(f'href="{home}"', text)
        self.assertNotIn('href="/index.html"', text)
        self.assertEqual(
            MODULE.DEFAULT_GAME_BASE_URL,
            f"{MODULE.DEFAULT_FILE_BASE_URL}/play",
        )

    def test_legacy_plain_text_alias_has_utf8_bom_without_changing_content(self) -> None:
        raw = "CTP World · 远程观测研究室\n".encode("utf-8")
        aliased = MODULE.legacy_text_alias(raw)
        self.assertTrue(aliased.startswith(b"\xef\xbb\xbf"))
        self.assertEqual(aliased.decode("utf-8-sig"), raw.decode("utf-8"))

    def test_non_utf8_input_fails_instead_of_publishing_mojibake(self) -> None:
        with self.assertRaises(UnicodeDecodeError):
            MODULE.render_text_reader("bad.txt", b"\xff\xfe")


if __name__ == "__main__":
    unittest.main()
