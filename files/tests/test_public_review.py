from __future__ import annotations

import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import zipfile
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
        catalog = json.loads((ROOT / "knowledge/source_catalog.json").read_text(encoding="utf-8"))
        repositories = {source["repository"] for item in catalog["knowledge"] for source in item.get("sources", [])}
        commits = {source["commit"] for item in catalog["knowledge"] for source in item.get("sources", [])}
        branch_commits = {f'{source["branch"]}@{source["commit"]}' for item in catalog["knowledge"] for source in item.get("sources", [])}
        self.assertFalse(any(repository in serialized for repository in repositories))
        self.assertFalse(any(commit in serialized for commit in commits))
        self.assertFalse(any(branch_commit in serialized for branch_commit in branch_commits))
        document_identities = MODULE.registered_document_identities(catalog)
        self.assertGreaterEqual(len(document_identities), 6)
        self.assertFalse(any(identity in serialized for identity in document_identities))
        self.assertNotIn('"document_review"', serialized)
        for record in payload["records"]:
            self.assertEqual(record["source_evidence"]["evidence_class"], "static_source_inspection")
            self.assertEqual(record["personal_coverage"], {"state": "not_assessed_by_player", "ai_may_not_set": True})

    def test_public_coverage_refuses_stale_model_bindings(self) -> None:
        with mock.patch.object(MODULE, "validate_browser_projections"), mock.patch.object(MODULE, "SourceService") as service_type:
            service_type.return_value.validate_model_bindings.side_effect = SourceServiceError(
                409, "stale_model", "model drift", path="game/rover_model.js"
            )
            with self.assertRaises(SourceServiceError) as raised:
                MODULE.public_coverage("must-not-build")
        self.assertEqual("stale_model", raised.exception.code)

    def test_public_release_metadata_and_whitelist_are_g06b2(self) -> None:
        self.assertEqual(MODULE.PUBLIC_VERSION, "G0.6-B2")
        self.assertEqual(MODULE.PACKAGE_VERSION, "0.6.0")
        self.assertEqual(MODULE.RELEASE_PREFIX, "g06b2")
        self.assertEqual(MODULE.BASELINE_SOURCE_COMMIT, "605fd887caa68ec5b390855c5bf17df6eaf38090")
        self.assertEqual(MODULE.BASELINE_SOURCE_SNAPSHOT_SHA256, "d9540754fd2088830882dae7f7ab0ef6551b370596308fcf4b790daee4a07676")
        expected = {
            "docs/AURORA_VERTICAL_SLICE.md",
            "game/aurora_model.js",
            "game/aurora_characters.js",
            "game/aurora_navigation.js",
            "game/aurora_scene.js",
            "game/aurora_ui.js",
            "game/guest_tool_model.js",
            "game/guest_tool_scheduler.js",
            "tools/test_aurora_model.mjs",
            "tools/test_guest_tool_scheduler.mjs",
            "tools/test_aurora_startup.mjs",
            "tools/test_aurora_world.mjs",
            "tools/test_aurora_browser.mjs",
            "tools/test_aurora_navigation.mjs",
            "tools/test_aurora_mobile.mjs",
            "reports/aurora/model.json",
            "reports/aurora/scheduler.json",
            "reports/aurora/startup.json",
            "reports/aurora/navigation.json",
            "reports/aurora/world.json",
            "reports/aurora/mobile.json",
            "reports/aurora/browser.json",
            "reports/aurora/browser_public.json",
            "reports/aurora/browser-public.webm",
            "reports/aurora/aurora-entry-public.png",
            "reports/aurora/aurora-research-public.png",
            "reports/aurora/aurora-created-public.png",
            "reports/aurora/aurora-holding-public.png",
            "docs/G05C_ATLAS_REUSE_AND_SESSION_DESIGN.md",
            "game/project_atlas_ui.js",
            "game/project_atlas.json",
            "tools/project_atlas.py",
            "tools/test_g05c_atlas_browser.mjs",
            "tests/test_project_atlas.py",
            "reports/g0.5c/atlas_browser.json",
            "reports/g0.5c/atlas_browser_public.json",
            "reports/g0.5c/atlas_video_playback.json",
            "reports/g0.5c/atlas-ready-public.png",
            "reports/g0.5c/atlas-source-public.png",
            "reports/g0.5c/atlas-small-public.png",
            "reports/g0.5c/atlas-browser-public.webm",
            "game/rover_model.js",
            "game/rover_frame_renderer.js",
            "game/rover_ui.js",
            "game/software_world_model.js",
            "game/software_world_ui.js",
            "game/input_research_model.js",
            "game/input_research_store.js",
            "game/input_research_ui.js",
            "game/g05b_input_archive.json",
            "game/g05b1_coverage.json",
            "game/runtime_coverage.json",
            "docs/G05_VERTICAL_SLICE_DESIGN.md",
            "reports/g0.5/world_acceptance.json",
            "reports/g0.5/public-expedition.json",
            "reports/g0.5/public-expedition.webm",
            "reports/g0.5/PUBLIC_DELIVERY_REPORT.md",
            "reports/g0.5b/browser_risks_g05b1.json",
            "reports/g0.5b/worker_capacity_g05b1.json",
            "reports/g0.5b1/software_model.json",
            "reports/g0.5b1/browser_path.json",
            "reports/g0.5b1/browser_path_public.json",
            "reports/g0.5b1/python_regression.json",
            "reports/g0.5b1/ide_navigation.json",
            "reports/g0.5b2/space_model.json",
            "reports/g0.5b2/space_browser.json",
            "reports/g0.5b2/space_browser_public.json",
            "reports/g0.5b2/input_research_model.json",
            "reports/g0.5b2/input_research_store.json",
            "reports/g0.5b2/input_research_browser.json",
            "reports/g0.5b2/input_research_browser_public.json",
            "reports/g0.5b2/input_research_video_playback.json",
            "reports/g0.5b2/input-research-results-public.png",
            "reports/g0.5b2/input-research-small-public.png",
            "reports/g0.5b2/input-research-browser-public.webm",
            "reports/g0.5b2/rover-entry-public.png",
            "reports/g0.5b2/space-following-public.png",
            "reports/g0.5b2/space-source-selected-public.png",
            "PUBLIC_CHANGE_INDEX.json",
            "tools/test_g05b2_space_model.mjs",
            "tools/test_g05b2_space_browser.mjs",
            "tools/test_g05b_browser_risks.mjs",
            "tools/test_g05b_model_risks.mjs",
        }
        self.assertTrue(expected.issubset(set(MODULE.PUBLIC_WHITELIST)))
        self.assertNotIn("reports/g0.4/public-business-loop.webm", MODULE.PUBLIC_WHITELIST)
        self.assertNotIn("reports/aurora/browser.webm", MODULE.PUBLIC_WHITELIST)
        self.assertNotIn("reports/aurora/existing_regression_video_playback.json", MODULE.PUBLIC_WHITELIST)
        self.assertNotIn("tests/test_source_service.py", MODULE.PUBLIC_WHITELIST)
        self.assertEqual(len(MODULE.PUBLIC_WHITELIST), len(set(MODULE.PUBLIC_WHITELIST)))
        aurora = MODULE.sanitize_aurora_design((ROOT / "docs/AURORA_VERTICAL_SLICE.md").read_bytes()).decode("utf-8")
        self.assertIn("engineeringAcceptanceExecuted=false", aurora)
        self.assertIn("原始材料、运行时路径、ZIP/文档 SHA-256", aurora)
        catalog = json.loads((ROOT / "knowledge/source_catalog.json").read_text(encoding="utf-8"))
        document_identities = MODULE.registered_document_identities(catalog)
        self.assertGreaterEqual(len(document_identities), 6)
        for identity in document_identities:
            self.assertNotIn(identity, aurora)
        self.assertNotIn("runtime/aurora/v4/", aurora)
        self.assertNotIn("### 6.1 材料身份与范围", aurora)

    def test_browser_experiment_archive_matches_the_internal_allowlisted_projection(self) -> None:
        internal = json.loads((ROOT / "knowledge/g05b_input_experiment.json").read_text(encoding="utf-8"))
        public = json.loads((ROOT / "game/g05b_input_archive.json").read_text(encoding="utf-8"))
        self.assertEqual({key: internal[key] for key in MODULE.PUBLIC_ARCHIVE_FIELDS}, public)
        self.assertNotIn("source_files", public)
        self.assertNotIn("artifact_sha256", public)
        self.assertIsInstance(public["messages"]["down"]["application"]["serial"], str)
        self.assertRegex(public["messages"]["down"]["application"]["serial"], r"^\d+$")

    def test_every_hash_bound_public_report_is_in_the_build_gate(self) -> None:
        expected = {
            path for path in MODULE.EVIDENCE_FILES
            if path.endswith(".json") and MODULE.read_json(ROOT / path).get("source_files")
        }
        self.assertEqual(expected, set(MODULE.SOURCE_BOUND_EVIDENCE_FILES))
        self.assertIn("reports/g0.5/spike/spike_acceptance.json", MODULE.SOURCE_BOUND_EVIDENCE_FILES)

    def test_charter_sanitizer_supports_current_and_legacy_boundaries(self) -> None:
        current = MODULE.sanitize_charter((ROOT / "docs/PRODUCT_CHARTER.md").read_bytes()).decode("utf-8")
        self.assertIn("## 10. 安全与工程边界（PC-09、13、22）", current)
        self.assertIn("公开内容须采用授权白名单及最小必要信息。", current)
        self.assertIn("不得把不同源码版本拼接为未经证实的生产端到端链路。", current)
        self.assertNotIn("当前指定的本地资料范围如下", current)
        self.assertNotIn("D:\\prj", current)

        legacy = (
            "### 6.2 当前指定资料边界\n\n"
            "内部路径：`D:\\prj\\private`。\n\n"
            "### 6.3 三类执行主体\n"
        ).encode("utf-8")
        sanitized_legacy = MODULE.sanitize_charter(legacy).decode("utf-8")
        self.assertIn("### 6.2 公开版资料边界", sanitized_legacy)
        self.assertIn("### 6.3 三类执行主体", sanitized_legacy)
        self.assertNotIn("D:\\prj", sanitized_legacy)
        with self.assertRaises(ValueError):
            MODULE.sanitize_charter(b"# Missing public boundary\n")

    def test_public_change_index_compares_sanitized_core_files_to_sanitized_baseline(self) -> None:
        raw_by_path = {
            "docs/PRODUCT_CHARTER.md": (ROOT / "docs/PRODUCT_CHARTER.md").read_bytes(),
            "docs/AURORA_VERTICAL_SLICE.md": (ROOT / "docs/AURORA_VERTICAL_SLICE.md").read_bytes(),
        }
        entries = [
            {
                "path": path,
                "sha256": MODULE.sha256(MODULE.sanitize_public_core(path, raw_by_path.get(path, b"same baseline bytes"))),
            }
            for path in MODULE.CORE_FILES
        ]

        def baseline_entry(command, **_kwargs):
            path = command[2].split(":", 1)[1]
            return mock.Mock(returncode=0, stdout=raw_by_path.get(path, b"same baseline bytes"))

        with mock.patch.object(MODULE.subprocess, "run", side_effect=baseline_entry):
            result = json.loads(MODULE.public_change_index(entries, "unit-test", "a" * 64))
        self.assertEqual({"added": 0, "modified": 0, "unchanged": len(MODULE.CORE_FILES)}, result["summary"])
        for path in raw_by_path:
            change = next(item for item in result["files"] if item["path"] == path)
            self.assertEqual("unchanged", change["status"])
            self.assertEqual(change["baseline_sha256"], change["current_public_sha256"])

    def test_runtime_projection_is_current_and_contains_no_engineering_source_identity(self) -> None:
        MODULE.validate_browser_projections()
        runtime = json.loads((ROOT / "game/runtime_coverage.json").read_text(encoding="utf-8"))
        self.assertEqual("ctp_world.runtime-coverage.v1", runtime["schema_version"])
        self.assertTrue(any(entry["id"] == "G05B1-K-CLIENT-INPUT-001" for entry in runtime["entries"]))
        serialized = json.dumps(runtime, ensure_ascii=False)
        for forbidden in ('"source_refs"', '"repo_root"', '"relative_path"', '"knowledge_evidence"', '"ontology_baseline"'):
            self.assertNotIn(forbidden, serialized)
        for entry in runtime["entries"]:
            self.assertEqual("not_assessed_by_player", entry["personal_coverage"]["state"])
            self.assertTrue(entry["personal_coverage"]["ai_may_not_set"])
        atlas = json.loads((ROOT / "game/project_atlas.json").read_text(encoding="utf-8"))
        self.assertEqual("ctp_world.project-atlas-public.v1", atlas["schema_version"])
        self.assertEqual("G0.5c-A", atlas["phase"])
        self.assertEqual(11, len(atlas["regions"]))
        self.assertEqual(
            {"components": 14, "business_capabilities": 10, "protocol_messages": 8,
             "process_thread_mechanisms": 4, "ipc_cross_process_relations": 2, "research_questions": 11},
            {item["id"]: item["registered_units"] for item in atlas["dimensions"]},
        )
        serialized_atlas = json.dumps(atlas, ensure_ascii=False)
        for forbidden in ('"source_refs"', '"source_baselines"', '"repository"', '"commit"',
                          '"sha256"', '"personal_coverage"', '"ontology_refs"'):
            self.assertNotIn(forbidden, serialized_atlas)

    def test_recursive_redaction_preserves_raw_evidence_conclusions_and_bindings(self) -> None:
        original = {
            "result": "passed",
            "summary": {"total": 1, "passed": 1, "failed": 0},
            "source_files": [{"path": "game/main.js", "sha256": "a" * 64}],
            "checks": [{
                "id": "SOURCE-RETRY",
                "name": "source retry",
                "passed": True,
                "details": {
                    "viewer": "443 | internal enterprise source",
                    "safe_ui_text": "本地证据已恢复",
                    "nested": {
                        "repo_root": "D:/private/ctp",
                        "start_line": 443,
                        "stdout": "raw process output",
                        "credentials": {"token": "not-for-publication"},
                    },
                },
            }],
        }
        before = copy.deepcopy(original)
        raw = (json.dumps(original, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        payload, audit = MODULE.sanitize_public_report("reports/fixture.json", raw, source_texts=[])
        public = json.loads(payload)
        self.assertEqual(original, before)
        self.assertEqual(original["result"], public["result"])
        self.assertEqual(original["summary"], public["summary"])
        self.assertEqual(original["source_files"], public["source_files"])
        self.assertEqual("SOURCE-RETRY", public["checks"][0]["id"])
        self.assertTrue(public["checks"][0]["passed"])
        self.assertEqual("本地证据已恢复", public["checks"][0]["details"]["safe_ui_text"])
        details = public["checks"][0]["details"]
        self.assertEqual(MODULE.REDACTED if hasattr(MODULE, "REDACTED") else "[公开副本已隐藏内部敏感内容]", details["viewer"])
        self.assertEqual(details["nested"]["repo_root"], details["viewer"])
        self.assertEqual(details["nested"]["stdout"], details["viewer"])
        self.assertEqual(details["nested"]["credentials"], details["viewer"])
        self.assertEqual(hashlib.sha256(raw).hexdigest(), public["public_redaction"]["internal_report_sha256"])
        self.assertEqual(5, audit["redacted_field_count"])
        self.assertTrue(audit["conclusions_and_source_bindings_preserved"])

    def test_unlabelled_registered_source_excerpt_blocks_public_copy(self) -> None:
        source = "\n".join([
            "bool AuthorizedChannel::DispatchPacket(const Packet& packet) {",
            "    if (!packet.payload || packet.length < sizeof(DataHeader)) {",
            "        return false;",
            "    }",
            "}",
        ])
        leaked = "\n".join(f"{443 + index} | {line}" for index, line in enumerate(source.splitlines()))
        document = {"result": "passed", "checks": [], "details": {"unexpected": leaked}}
        with self.assertRaises(MODULE.PublicEvidenceError) as raised:
            MODULE.sanitize_public_report("reports/fixture.json", json.dumps(document).encode("utf-8"), [source])
        self.assertTrue(any(item["path"] == "details.unexpected" for item in raised.exception.findings))

    def test_every_public_evidence_json_has_a_safe_verified_public_copy(self) -> None:
        source_texts = MODULE.registered_source_texts()
        self.assertGreater(len(source_texts), 0)
        for path in MODULE.EVIDENCE_FILES:
            if not path.endswith(".json"):
                continue
            with self.subTest(path=path):
                raw = (ROOT / path).read_bytes()
                payload, audit = MODULE.sanitize_public_report(path, raw, source_texts)
                public = json.loads(payload)
                self.assertEqual(audit["internal_report_sha256"], hashlib.sha256(raw).hexdigest())
                self.assertEqual([], MODULE.inspect_public_json(public, source_texts))
                self.assertEqual(0, public["public_redaction"]["sensitive_text_findings"])

    def test_review_zip_contains_only_review_play_and_verified_manifest(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            review = root / "review"
            game = root / "game"
            (review / "read").mkdir(parents=True)
            (game / "assets").mkdir(parents=True)
            (review / "index.html").write_text("<meta charset=\"utf-8\">评审", encoding="utf-8")
            (review / "read" / "REVIEW.md.html").write_text("公开摘要", encoding="utf-8")
            (game / "index.html").write_text("game", encoding="utf-8")
            (game / "assets" / "game.js").write_text("const version = 1;\n", encoding="utf-8")
            output = root / "review.zip"
            result = MODULE.write_review_zip(output, review, game, "g05b1-test", "2026-12-01T00:00:00Z", "a" * 64)
            self.assertEqual(5, result["file_count"])
            with zipfile.ZipFile(output) as archive:
                names = set(archive.namelist())
                self.assertEqual({
                    "review/index.html", "review/read/REVIEW.md.html",
                    "play/index.html", "play/assets/game.js", "ZIP_MANIFEST.json",
                }, names)
                manifest = json.loads(archive.read("ZIP_MANIFEST.json"))
                self.assertEqual("review/index.html", manifest["entry_point"])
                self.assertEqual("play/index.html", manifest["game_entry_point"])
                for entry in manifest["files"]:
                    data = archive.read(entry["path"])
                    self.assertEqual(str(len(data)), entry["size_bytes"])
                    self.assertEqual(MODULE.sha256(data), entry["sha256"])
                    self.assertFalse(any(part in {".venv", "runtime", "node_modules", "__pycache__"} for part in Path(entry["path"]).parts))
            second = root / "review-second.zip"
            MODULE.write_review_zip(second, review, game, "g05b1-test", "2026-12-01T00:00:00Z", "a" * 64)
            self.assertEqual(output.read_bytes(), second.read_bytes())

    def test_actual_bundle_scan_rejects_an_internal_source_identity(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            dist = Path(temporary)
            catalog = json.loads((ROOT / "knowledge/source_catalog.json").read_text(encoding="utf-8"))
            internal_path = catalog["knowledge"][0]["sources"][0]["relative_path"]
            (dist / "game.js").write_text(f"const leaked = {json.dumps(internal_path)};\n", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "internal source identity"):
                MODULE.scan_public_game_dist(dist)
            atlas = json.loads((ROOT / "knowledge/project_atlas.json").read_text(encoding="utf-8"))
            atlas_path = atlas["regions"][0]["source_refs"][0]["path"]
            (dist / "game.js").write_text(f"const leaked = {json.dumps(atlas_path)};\n", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "internal source identity"):
                MODULE.scan_public_game_dist(dist)
            document_identities = sorted(MODULE.registered_document_identities(catalog), key=len, reverse=True)
            (dist / "game.js").write_text(f"const leaked = {json.dumps(document_identities[0])};\n", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "withheld V4.0 document identity"):
                MODULE.scan_public_game_dist(dist)


if __name__ == "__main__":
    unittest.main()
