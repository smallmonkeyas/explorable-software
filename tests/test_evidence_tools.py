from __future__ import annotations

import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


def load_tool(name: str):
    path = ROOT / "tools" / f"{name}.py"
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


class EvidenceToolTests(unittest.TestCase):
    def test_protocol_checks_are_scoped_and_unique(self) -> None:
        report = json.loads((ROOT / "experiments/protocol/results/verification_report.json").read_text(encoding="utf-8"))
        names = [item["name"] for item in report["checks"]]
        self.assertEqual(84, len(names))
        self.assertEqual(len(names), len(set(names)))
        self.assertTrue(report["unique_check_names"])
        self.assertIn("adapter_hash:client:harness_common.h", names)
        self.assertIn("adapter_hash:server:harness_common.h", names)

    def test_validation_has_real_schema_runtime_and_unique_names(self) -> None:
        report = json.loads((ROOT / "reports/validation_report.json").read_text(encoding="utf-8"))
        names = [item["name"] for item in report["checks"]]
        self.assertEqual("passed", report["result"])
        self.assertEqual(len(names), len(set(names)))
        self.assertEqual("passed", report["json_schema_runtime_validation"]["status"])
        self.assertEqual("4.25.1", report["json_schema_runtime_validation"]["version"])

    def test_evolution_report_binds_each_variant_case(self) -> None:
        report = json.loads((ROOT / "experiments/evolution/results/evolution_report.json").read_text(encoding="utf-8"))
        self.assertEqual(6, len(report["checks"]))
        self.assertTrue(report["unique_check_names"])
        for item in report["checks"]:
            result_path = ROOT / item["result_file"]
            result = json.loads(result_path.read_text(encoding="utf-8"))
            case_name = item["name"].split(":", 1)[1]
            case = next(case for case in result["cases"] if case["name"] == case_name)
            self.assertEqual(case["passed"], item["passed"])

    def test_failure_reports_overwrite_output_and_record_error(self) -> None:
        for tool_name in ("verify_protocol_results", "validate_genesis_artifacts"):
            with self.subTest(tool=tool_name), tempfile.TemporaryDirectory() as directory:
                module = load_tool(tool_name)
                module.OUTPUT = Path(directory) / "report.json"
                module.OUTPUT.write_text('{"result":"passed"}\n', encoding="utf-8")
                module.CHECKS[:] = [{"name": "forced_failure", "passed": False}]
                report = module.write_report("failed", error="forced test failure")
                persisted = json.loads(module.OUTPUT.read_text(encoding="utf-8"))
                self.assertEqual("failed", report["result"])
                self.assertEqual("failed", persisted["result"])
                self.assertEqual(1, persisted["summary"]["failed"])
                self.assertEqual("forced test failure", persisted["error"])

    def test_relative_artifacts_resolve_from_workspace_not_cwd(self) -> None:
        for tool_name in ("verify_protocol_results", "validate_genesis_artifacts"):
            with self.subTest(tool=tool_name):
                module = load_tool(tool_name)
                self.assertEqual(ROOT / "reports/example.json", module.artifact_path("reports/example.json"))


if __name__ == "__main__":
    unittest.main()
