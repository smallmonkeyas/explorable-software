from __future__ import annotations

import hashlib
import json
from pathlib import Path
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from server import make_server
from source_service import SourceService, SourceServiceError


class SourceServiceFixture:
    def __init__(self, test: unittest.TestCase) -> None:
        self.test = test
        self.temporary = tempfile.TemporaryDirectory()
        self.base = Path(self.temporary.name)
        self.repo = self.base / "repo"
        self.source = self.repo / "src/demo.cpp"
        self.other = self.repo / "src/other.cpp"
        self.model = self.base / "game/model.js"
        self.source.parent.mkdir(parents=True)
        self.model.parent.mkdir(parents=True)
        self.source.write_bytes(b"// demo\nint answer() {\n  return 42;\n}\n")
        self.other.write_bytes(b"int other() {\n  return 7;\n}\n")
        self.model.write_text("export function submitRoverInput() { return true; }\n", encoding="utf-8")
        self.catalog_path = self.base / "knowledge/catalog.json"
        self.catalog_path.parent.mkdir(parents=True)
        self.write_catalog()

    def cleanup(self) -> None:
        self.temporary.cleanup()

    def source_entry(self, source_id: str, path: Path, relative_path: str, start: int, end: int) -> dict:
        return {
            "source_id": source_id,
            "repository": "fixture",
            "repo_root": str(self.repo),
            "branch": "test",
            "commit": "0123456789abcdef0123456789abcdef01234567",
            "relative_path": relative_path,
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            "symbol": "fixture::answer",
            "start_line": start,
            "end_line": end,
            "summary": "test fixture",
        }

    def knowledge_entry(self, knowledge_id: str, sources: list[dict]) -> dict:
        return {
            "knowledge_id": knowledge_id,
            "title": knowledge_id,
            "business_summary": "simulation only",
            "model_evidence": {"evidence_class": "simulation_model", "summary": "model"},
            "source_evidence": {"evidence_class": "static_source_inspection", "summary": "static"},
            "unknowns": ["not executed"],
            "sources": sources,
        }

    def bind_current_model(self, entry: dict) -> dict:
        entry["experience"] = "rover"
        entry["status"] = "current"
        entry["model_binding"] = {
            "binding_id": "fixture-rover-model-v1",
            "files": [{
                "path": "game/model.js",
                "sha256": hashlib.sha256(self.model.read_bytes()).hexdigest(),
                "symbols": ["submitRoverInput"],
            }],
        }
        return entry

    def write_catalog(self, entries: list[dict] | None = None) -> None:
        if entries is None:
            entries = [
                self.knowledge_entry("K-A", [self.source_entry("S-A", self.source, "src/demo.cpp", 2, 3)]),
                self.knowledge_entry("K-B", [self.source_entry("S-B", self.other, "src/other.cpp", 1, 2)]),
            ]
        self.catalog_path.write_text(json.dumps({"schema_version": "test", "knowledge": entries}), encoding="utf-8")

    def service(self) -> SourceService:
        return SourceService(self.catalog_path)


class SourceServiceTests(unittest.TestCase):
    def setUp(self) -> None:
        self.fixture = SourceServiceFixture(self)
        self.service = self.fixture.service()

    def tearDown(self) -> None:
        self.fixture.cleanup()

    def assert_source_error(self, status: int, code: str, knowledge_id: str, source_id: str) -> SourceServiceError:
        with self.assertRaises(SourceServiceError) as raised:
            self.service.get_content(knowledge_id, source_id)
        self.assertEqual(status, raised.exception.status)
        self.assertEqual(code, raised.exception.code)
        return raised.exception

    def test_reads_only_the_registered_hash_pinned_snippet(self) -> None:
        knowledge = self.service.get_knowledge("K-A")
        self.assertEqual("simulation_model", knowledge["model_evidence"]["evidence_class"])
        self.assertEqual("static_source_inspection", knowledge["source_evidence"]["evidence_class"])
        content = self.service.get_content("K-A", "S-A")
        self.assertEqual("int answer() {\n  return 42;", content["content"])
        self.assertEqual((2, 3), (content["start_line"], content["end_line"]))
        self.assertEqual("static_source_inspection", content["evidence_class"])
        self.assertTrue(content["read_only"])
        self.assertEqual(hashlib.sha256(self.fixture.source.read_bytes()).hexdigest(), content["sha256"])

    def test_unknown_knowledge_and_source_are_rejected(self) -> None:
        self.assert_source_error(404, "unknown_knowledge", "missing", "S-A")
        self.assert_source_error(404, "source_not_registered_for_knowledge", "K-A", "missing")

    def test_cross_knowledge_source_is_rejected(self) -> None:
        error = self.assert_source_error(404, "source_not_registered_for_knowledge", "K-A", "S-B")
        self.assertNotIn("return 7", json.dumps(error.to_dict()))

    def test_catalog_traversal_cannot_escape_repository_root(self) -> None:
        outside = self.fixture.base / "outside.cpp"
        outside.write_bytes(b"secret = true;\n")
        entry = self.fixture.source_entry("S-ESCAPE", outside, "../outside.cpp", 1, 1)
        self.fixture.write_catalog([self.fixture.knowledge_entry("K-A", [entry])])
        self.service = self.fixture.service()
        error = self.assert_source_error(403, "invalid_registered_path", "K-A", "S-ESCAPE")
        self.assertNotIn("secret", json.dumps(error.to_dict()))

    def test_hash_drift_is_an_explicit_stale_error_not_old_evidence(self) -> None:
        self.fixture.source.write_bytes(b"// changed\nint answer() { return 0; }\n")
        error = self.assert_source_error(409, "stale_source", "K-A", "S-A")
        document = error.to_dict()
        self.assertEqual(hashlib.sha256(self.fixture.source.read_bytes()).hexdigest(), document["actual_sha256"])
        self.assertNotEqual(document["expected_sha256"], document["actual_sha256"])
        self.assertNotIn("content", document)

    def test_current_model_binding_checks_hash_and_symbols(self) -> None:
        entry = self.fixture.bind_current_model(self.fixture.knowledge_entry("K-ROVER", []))
        self.fixture.write_catalog([entry])
        self.service = self.fixture.service()
        metadata = self.service.get_knowledge("K-ROVER")
        self.assertEqual("rover", metadata["experience"])
        self.assertEqual("current", metadata["status"])
        self.assertEqual("fixture-rover-model-v1", metadata["model_binding"]["binding_id"])
        self.assertEqual("game/model.js", metadata["model_binding"]["files"][0]["path"])
        self.assertEqual("fixture-rover-model-v1", self.service.list_knowledge()["knowledge"][0]["model_binding_id"])

        self.fixture.model.write_text("export function submitRoverInput() { return false; }\n", encoding="utf-8")
        with self.assertRaises(SourceServiceError) as raised:
            self.service.get_knowledge("K-ROVER")
        self.assertEqual(409, raised.exception.status)
        self.assertEqual("stale_model", raised.exception.code)
        self.assertEqual("game/model.js", raised.exception.details["path"])
        with self.assertRaises(SourceServiceError) as listing_error:
            self.service.list_knowledge()
        self.assertEqual("stale_model", listing_error.exception.code)

    def test_model_symbol_drift_is_stale_even_when_hash_is_refreshed(self) -> None:
        entry = self.fixture.bind_current_model(self.fixture.knowledge_entry("K-ROVER", []))
        self.fixture.model.write_text("export function unrelatedImplementation() { return true; }\n", encoding="utf-8")
        entry["model_binding"]["files"][0]["sha256"] = hashlib.sha256(self.fixture.model.read_bytes()).hexdigest()
        self.fixture.write_catalog([entry])
        self.service = self.fixture.service()
        with self.assertRaises(SourceServiceError) as raised:
            self.service.validate_model_bindings()
        self.assertEqual("stale_model", raised.exception.code)
        self.assertEqual(["submitRoverInput"], raised.exception.details["missing_symbols"])


class SourceHttpApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.fixture = SourceServiceFixture(self)
        self.service = self.fixture.service()
        self.server = make_server(object(), "127.0.0.1", 0, source_service=self.service)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.base_url = f"http://127.0.0.1:{self.server.server_address[1]}"

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=3)
        self.fixture.cleanup()

    def get(self, path: str, expected: int = 200) -> dict:
        try:
            with urllib.request.urlopen(self.base_url + path, timeout=3) as response:
                self.assertEqual(expected, response.status)
                return json.load(response)
        except urllib.error.HTTPError as error:
            self.assertEqual(expected, error.code)
            return json.loads(error.read().decode("utf-8"))

    def test_list_metadata_and_content_roundtrip(self) -> None:
        listing = self.get("/api/sources")
        self.assertEqual(["K-A", "K-B"], [item["knowledge_id"] for item in listing["knowledge"]])
        metadata = self.get("/api/sources?" + urlencode({"knowledge_id": "K-A"}))
        self.assertEqual("S-A", metadata["sources"][0]["source_id"])
        content = self.get("/api/sources/content?" + urlencode({"knowledge_id": "K-A", "source_id": "S-A"}))
        self.assertIn("return 42", content["content"])

    def test_api_rejects_client_path_line_and_command_parameters(self) -> None:
        attacks = [
            {"knowledge_id": "K-A", "source_id": "S-A", "path": str(self.fixture.other)},
            {"knowledge_id": "K-A", "source_id": "S-A", "start_line": "1", "end_line": "99"},
            {"knowledge_id": "K-A", "source_id": "S-A", "command": "dir"},
        ]
        for attack in attacks:
            with self.subTest(attack=attack):
                response = self.get("/api/sources/content?" + urlencode(attack), expected=400)
                self.assertEqual("unexpected_query_parameter", response["error"])
                self.assertNotIn("content", response)
        metadata_attack = self.get("/api/sources?" + urlencode({"knowledge_id": "K-A", "path": "../outside.cpp"}), expected=400)
        self.assertEqual("unexpected_query_parameter", metadata_attack["error"])

    def test_content_requires_exact_single_identifiers(self) -> None:
        self.assertEqual("invalid_query", self.get("/api/sources/content?knowledge_id=K-A", expected=400)["error"])
        duplicate = "/api/sources/content?knowledge_id=K-A&knowledge_id=K-B&source_id=S-A"
        self.assertEqual("invalid_query", self.get(duplicate, expected=400)["error"])

    def test_loopback_restriction_and_old_make_server_signature(self) -> None:
        with self.assertRaises(ValueError):
            make_server(object(), "0.0.0.0", 0, source_service=self.service)
        old_style = make_server(object(), "127.0.0.1", 0)
        try:
            self.assertIsInstance(old_style.source_service, SourceService)
        finally:
            old_style.server_close()


class ProjectSourceCatalogTests(unittest.TestCase):
    def test_all_project_source_ranges_match_real_hashes_and_symbols(self) -> None:
        service = SourceService(ROOT / "knowledge/source_catalog.json")
        listing = service.list_knowledge()["knowledge"]
        identifiers = {item["knowledge_id"] for item in listing}
        self.assertEqual(6, len([item for item in identifiers if item.startswith("G04-")]))
        self.assertEqual(6, len([item for item in identifiers if item.startswith("G05B-")]))
        self.assertTrue(all(item["status"] == "historical" for item in listing if item["knowledge_id"].startswith("G04-")))
        self.assertTrue(all(item["status"] == "current" and item.get("model_binding_id") for item in listing if item["knowledge_id"].startswith("G05B-")))
        checked = 0
        for item in listing:
            knowledge = service.get_knowledge(item["knowledge_id"])
            for source in knowledge["sources"]:
                with self.subTest(source_id=source["source_id"]):
                    content = service.get_content(item["knowledge_id"], source["source_id"])
                    self.assertIn(source["symbol"].split("::")[-1], content["content"])
                    self.assertEqual(source["end_line"] - source["start_line"] + 1, content["line_count"])
                    checked += 1
        self.assertEqual(sum(item["source_count"] for item in listing), checked)
        self.assertGreater(checked, 14)

    def test_g04_and_g05b_registry_keep_model_static_and_personal_coverage_separate(self) -> None:
        registry = json.loads((ROOT / "knowledge/coverage_registry.json").read_text(encoding="utf-8"))
        service = SourceService(ROOT / "knowledge/source_catalog.json")
        available = {
            source["source_id"]
            for item in service.list_knowledge()["knowledge"]
            for source in service.get_knowledge(item["knowledge_id"])["sources"]
        }
        entries = [entry for entry in registry["entries"] if entry["id"].startswith(("G04-", "G05B-"))]
        self.assertEqual(12, len(entries))
        self.assertEqual(6, len([entry for entry in entries if entry["id"].startswith("G05B-")]))
        for entry in entries:
            self.assertEqual("not_assessed_by_player", entry["personal_coverage"]["state"])
            self.assertTrue(entry["personal_coverage"]["ai_may_not_set"])
            self.assertEqual("simulation_model", entry["model_business_facts"]["evidence_class"])
            self.assertEqual("static_source_inspection", entry["static_source_facts"]["evidence_class"])
            self.assertTrue({ref["source_id"] for ref in entry["source_refs"]}.issubset(available))


if __name__ == "__main__":
    unittest.main()
