from __future__ import annotations

import importlib.util
import json
from pathlib import Path
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    "build_public_review", ROOT / "tools/build_public_review.py"
)
assert SPEC and SPEC.loader
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)
from source_service import SourceServiceError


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

    def test_public_coverage_is_release_bound_and_withholds_source_locations(self) -> None:
        raw = MODULE.public_coverage("g05b-unit-test")
        payload = json.loads(raw)
        self.assertEqual(payload["release_id"], "g05b-unit-test")
        historical = next(record for record in payload["records"] if record["knowledge_id"] == "G04-K-INPUT-001")
        current = next(record for record in payload["records"] if record["knowledge_id"] == "G05B-K-INPUT-001")
        self.assertEqual(("g04", "historical"), (historical["experience"], historical["status"]))
        self.assertEqual(("rover", "current"), (current["experience"], current["status"]))
        self.assertEqual("g05b-rover-input-v1", current["model_binding"]["binding_id"])
        self.assertTrue(any(item["path"] == "game/rover_model.js" for item in current["model_binding"]["files"]))
        withheld = {'"sources"', '"source_id"', '"absolute_path"', '"repo_root"', '"relative_path"', '"content"'}
        serialized = json.dumps(payload, ensure_ascii=False)
        self.assertFalse(any(key in serialized for key in withheld))
        self.assertFalse(any(pattern.search(raw.decode("utf-8")) for pattern in MODULE.FORBIDDEN_PATTERNS))
        for record in payload["records"]:
            self.assertEqual(record["source_evidence"]["evidence_class"], "static_source_inspection")
            self.assertEqual(record["personal_coverage"], {"state": "not_assessed_by_player", "ai_may_not_set": True})

    def test_public_coverage_refuses_stale_model_bindings(self) -> None:
        with mock.patch.object(MODULE, "SourceService") as service_type:
            service_type.return_value.validate_model_bindings.side_effect = SourceServiceError(
                409, "stale_model", "model drift", path="game/rover_model.js"
            )
            with self.assertRaises(SourceServiceError) as raised:
                MODULE.public_coverage("must-not-build")
        self.assertEqual("stale_model", raised.exception.code)

    def test_public_release_metadata_and_whitelist_are_g05b(self) -> None:
        self.assertEqual(MODULE.PUBLIC_VERSION, "G0.5b")
        self.assertEqual(MODULE.PACKAGE_VERSION, "0.5.0")
        self.assertEqual(MODULE.RELEASE_PREFIX, "g05b")
        expected = {
            "game/rover_model.js",
            "game/rover_frame_renderer.js",
            "game/rover_ui.js",
            "docs/G05_VERTICAL_SLICE_DESIGN.md",
            "reports/g0.5/world_acceptance.json",
            "reports/g0.5/public-expedition.json",
            "reports/g0.5/public-expedition.webm",
            "reports/g0.5/PUBLIC_DELIVERY_REPORT.md",
        }
        self.assertTrue(expected.issubset(set(MODULE.PUBLIC_WHITELIST)))
        self.assertNotIn("reports/g0.4/public-business-loop.webm", MODULE.PUBLIC_WHITELIST)
        self.assertEqual(len(MODULE.PUBLIC_WHITELIST), len(set(MODULE.PUBLIC_WHITELIST)))


if __name__ == "__main__":
    unittest.main()
