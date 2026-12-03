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

sys.path.insert(0, str(ROOT / "tools"))
from project_g05b1_coverage import (
    KNOWLEDGE_IDS as G05B1_KNOWLEDGE_IDS,
    project_coverage,
    serialize as serialize_g05b1_coverage,
    validate_public_document as validate_g05b1_public_document,
)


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
    def setUp(self) -> None:
        self.catalog_path = ROOT / "knowledge/source_catalog.json"
        self.catalog = json.loads(self.catalog_path.read_text(encoding="utf-8"))
        self.service = SourceService(self.catalog_path)

    def test_all_project_source_ranges_match_real_hashes_and_symbols(self) -> None:
        listing = self.catalog["knowledge"]
        identifiers = {item["knowledge_id"] for item in listing}
        self.assertEqual(6, len([item for item in identifiers if item.startswith("G04-")]))
        self.assertEqual(6, len([item for item in identifiers if item.startswith("G05B-")]))
        self.assertEqual(6, len([item for item in identifiers if item.startswith("G05B1-")]))
        self.assertTrue(all(item["status"] == "historical" for item in listing if item["knowledge_id"].startswith("G04-")))
        self.assertTrue(all(item["status"] == "current" and item.get("model_binding") for item in listing if item["knowledge_id"].startswith(("G05B-", "G05B1-"))))
        checked = 0
        checked_g05b1 = 0
        source_ids = set()
        for item in listing:
            for source in item["sources"]:
                with self.subTest(source_id=source["source_id"]):
                    self.assertNotIn(source["source_id"], source_ids)
                    source_ids.add(source["source_id"])
                    # Source range validation is independent of legacy model binding refreshes.
                    content = self.service.get_content(item["knowledge_id"], source["source_id"])
                    self.assertIn(source["symbol"].split("::")[-1], content["content"])
                    self.assertEqual(source["end_line"] - source["start_line"] + 1, content["line_count"])
                    self.assertEqual("static_source_inspection", content["evidence_class"])
                    checked += 1
                    if item["knowledge_id"].startswith("G05B1-"):
                        self.assertTrue(source["source_id"].startswith("G05B1-S-"))
                        checked_g05b1 += 1
        self.assertEqual(sum(len(item["sources"]) for item in listing), checked)
        self.assertEqual(22, checked_g05b1)

    def test_g05b1_model_bindings_match_current_software_world(self) -> None:
        for knowledge_id in G05B1_KNOWLEDGE_IDS:
            with self.subTest(knowledge_id=knowledge_id):
                knowledge = self.service.get_knowledge(knowledge_id)
                self.assertEqual("current", knowledge["status"])
                self.assertEqual("rover", knowledge["experience"])
                validated = self.service.validate_model_bindings(knowledge_id)
                self.assertEqual(1, len(validated))
                self.assertEqual(knowledge["model_binding"]["binding_id"], validated[0]["binding_id"])
                expected_files = {"game/software_world_model.js", "game/software_world_ui.js"}
                if knowledge_id == "G05B1-K-X11-INPUT-001":
                    expected_files.update({
                        "game/input_research_model.js",
                        "game/input_research_store.js",
                        "game/input_research_ui.js",
                        "game/main.js",
                    })
                self.assertEqual(
                    expected_files,
                    {item["path"] for item in validated[0]["files"]},
                )
                for item in validated[0]["files"]:
                    self.assertEqual(hashlib.sha256((ROOT / item["path"]).read_bytes()).hexdigest(), item["sha256"])

    def test_g04_g05b_and_g05b1_registry_keep_evidence_and_personal_coverage_separate(self) -> None:
        registry = json.loads((ROOT / "knowledge/coverage_registry.json").read_text(encoding="utf-8"))
        available = {
            source["source_id"]
            for item in self.catalog["knowledge"]
            for source in item["sources"]
        }
        entries = [entry for entry in registry["entries"] if entry["id"].startswith(("G04-", "G05B-", "G05B1-"))]
        self.assertEqual(18, len(entries))
        self.assertEqual(6, len([entry for entry in entries if entry["id"].startswith("G04-")]))
        self.assertEqual(6, len([entry for entry in entries if entry["id"].startswith("G05B-")]))
        self.assertEqual(6, len([entry for entry in entries if entry["id"].startswith("G05B1-")]))
        for entry in entries:
            with self.subTest(knowledge_id=entry["id"]):
                self.assertEqual("not_assessed_by_player", entry["personal_coverage"]["state"])
                self.assertIsNone(entry["personal_coverage"]["assessed_by"])
                self.assertIsNone(entry["personal_coverage"]["evidence"])
                self.assertTrue(entry["personal_coverage"]["ai_may_not_set"])
                self.assertEqual("simulation_model", entry["model_business_facts"]["evidence_class"])
                self.assertEqual("static_source_inspection", entry["static_source_facts"]["evidence_class"])
                self.assertEqual("simulation_model", entry["world_implementation_coverage"]["evidence_class"])
                self.assertTrue(entry["unknowns"])
                self.assertTrue({ref["source_id"] for ref in entry["source_refs"]}.issubset(available))
                for evidence in entry["knowledge_evidence"]:
                    if evidence["type"] == "real_component_execution":
                        self.assertEqual("real_component", evidence["evidence_class"])
                    elif evidence["type"] == "simulation_model":
                        self.assertEqual("simulation_model", evidence["evidence_class"])
                    elif evidence["type"] == "static_source_inspection":
                        self.assertEqual("static_source_inspection", evidence["evidence_class"])
        for knowledge_id in (
            "G05B1-K-X11-INPUT-001",
            "G05B1-K-SESSION-READINESS-001",
            "G05B1-K-VDI-OWNERSHIP-001",
        ):
            entry = next(item for item in entries if item["id"] == knowledge_id)
            self.assertEqual("not_a_confirmed_production_incident", entry["engineering_coverage"]["research_status"])
            self.assertTrue(any("不是现网确认故障" in unknown for unknown in entry["unknowns"]))
        vdi = next(item for item in entries if item["id"] == "G05B1-K-VDI-OWNERSHIP-001")
        self.assertTrue(any("独立" in unknown for unknown in vdi["unknowns"]))

    def test_g05b1_public_projection_is_deterministic_and_strictly_sanitized(self) -> None:
        registry = json.loads((ROOT / "knowledge/coverage_registry.json").read_text(encoding="utf-8"))
        projected = project_coverage(registry)
        validate_g05b1_public_document(projected)
        self.assertEqual(projected, project_coverage(registry))
        self.assertEqual(serialize_g05b1_coverage(projected), serialize_g05b1_coverage(project_coverage(registry)))
        output_path = ROOT / "game/g05b1_coverage.json"
        self.assertEqual(serialize_g05b1_coverage(projected), output_path.read_text(encoding="utf-8"))
        public_text = output_path.read_text(encoding="utf-8")
        self.assertEqual("ctp_world.g05b1-coverage.v1", projected["schema_version"])
        self.assertEqual({"schema_version", "records"}, set(projected))
        self.assertEqual(list(G05B1_KNOWLEDGE_IDS), [record["knowledge_id"] for record in projected["records"]])
        for record in projected["records"]:
            self.assertEqual(
                {"knowledge_id", "engineering_coverage", "world_implementation_coverage", "unknowns"},
                set(record),
            )
            internal = next(entry for entry in registry["entries"] if entry["id"] == record["knowledge_id"])
            self.assertEqual(internal["unknowns"], record["unknowns"])
        for forbidden in (
            '"source_refs"', '"sources"', '"repository"', '"repo_root"', '"path"',
            '"relative_path"', '"absolute_path"', '"sha256"', '"hash"', '"commit"',
            '"knowledge_evidence"', '"personal_coverage"', '"assessed_by"', '"ai_may_not_set"',
        ):
            self.assertNotIn(forbidden, public_text)
        self.assertNotIn("not_assessed_by_player", public_text)
        self.assertNotIn("D:/prj", public_text)
        self.assertNotIn("D:\\prj", public_text)

    def test_g05b1_public_projection_rejects_sensitive_or_extra_fields(self) -> None:
        registry = json.loads((ROOT / "knowledge/coverage_registry.json").read_text(encoding="utf-8"))
        projected = project_coverage(registry)
        mutations = []
        with_source_refs = json.loads(json.dumps(projected))
        with_source_refs["records"][0]["source_refs"] = []
        mutations.append(with_source_refs)
        with_repository = json.loads(json.dumps(projected))
        with_repository["records"][0]["engineering_coverage"]["repository"] = "ctp_sdk_core"
        mutations.append(with_repository)
        with_personal = json.loads(json.dumps(projected))
        with_personal["records"][0]["personal_coverage"] = {"state": "not_assessed_by_player"}
        mutations.append(with_personal)
        with_absolute_path = json.loads(json.dumps(projected))
        with_absolute_path["records"][0]["unknowns"][0] = "D:/prj/private/source.cpp"
        mutations.append(with_absolute_path)
        with_posix_path = json.loads(json.dumps(projected))
        with_posix_path["records"][0]["unknowns"][0] = "see /tmp/private/source.cpp"
        mutations.append(with_posix_path)
        for mutation in mutations:
            with self.subTest(mutation=mutation):
                with self.assertRaises(ValueError):
                    validate_g05b1_public_document(mutation)


if __name__ == "__main__":
    unittest.main()
