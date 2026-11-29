#!/usr/bin/env python3
"""Validate Genesis artifact semantics without hiding the absence of a JSON Schema runtime."""

from __future__ import annotations

import hashlib
import importlib.metadata
import json
from pathlib import Path
import py_compile
import tempfile
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "reports/validation_report.json"
CHECKS: list[dict] = []
SCHEMA_RUNTIME: dict = {"status": "not_run", "reason": "校验器尚未执行"}


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def artifact_path(value: str) -> Path:
    path = Path(value)
    return path if path.is_absolute() else ROOT / path


def write_report(result: str, protocol_verification: dict | None = None, error: str | None = None) -> dict:
    names = [item["name"] for item in CHECKS]
    passed = sum(item["passed"] for item in CHECKS)
    report = {
        "schema_version": "genesis.artifact-validation.v1",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "protocol_verification": protocol_verification,
        "result": result,
        "summary": {"total": len(CHECKS), "passed": passed, "failed": len(CHECKS) - passed},
        "checks": CHECKS,
        "unique_check_names": len(names) == len(set(names)),
        "json_schema_runtime_validation": SCHEMA_RUNTIME,
        "human_review_required": ["协议断言是否符合后续真实消费者", "Ontology 冲突的负责人裁决", "引擎 Spike 与游戏性验证", "个人认知由玩家本人评估"],
    }
    if error is not None:
        report["error"] = error
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return report


def main() -> int:
    checks = CHECKS
    validation_started = datetime.now(timezone.utc)

    def check(name: str, condition: bool) -> None:
        checks.append({"name": name, "passed": bool(condition)})

    schema_path = ROOT / "contracts/unified_observation.schema.json"
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    observation_path = ROOT / "observations/protocol_world.json"
    observation = json.loads(observation_path.read_text(encoding="utf-8"))
    check("schema_draft_and_identifier", schema["$schema"] == "https://json-schema.org/draft/2020-12/schema" and observation["schema_version"] == schema["properties"]["schema_version"]["const"])
    try:
        import jsonschema

        validator_class = jsonschema.validators.validator_for(schema)
        validator_class.check_schema(schema)
        validator = validator_class(schema)
        schema_errors = [
            {"path": list(error.absolute_path), "message": error.message}
            for error in sorted(validator.iter_errors(observation), key=lambda item: list(item.absolute_path))
        ]
        SCHEMA_RUNTIME.pop("reason", None)
        SCHEMA_RUNTIME.update({
            "status": "passed" if not schema_errors else "failed",
            "tool": "jsonschema",
            "version": importlib.metadata.version("jsonschema"),
            "validator": validator_class.__name__,
            "schema_sha256": sha256(schema_path),
            "observation_sha256": sha256(observation_path),
            "errors": schema_errors,
        })
        check("full_json_schema_runtime_validation", not schema_errors)
    except (ImportError, importlib.metadata.PackageNotFoundError) as error:
        SCHEMA_RUNTIME.update({"status": "failed", "error": f"{type(error).__name__}: {error}"})
        check("full_json_schema_runtime_validation", False)
    run_ids = {run["run_id"] for run in observation["source_runs"]}
    entity_ids = {entity["entity_id"] for entity in observation["entities"]}
    check("entity_ids_unique", len(entity_ids) == len(observation["entities"]))
    event_ids = {event["event_id"] for event in observation["events"]}
    check("event_ids_unique", len(event_ids) == len(observation["events"]))
    check("event_sequences_are_output_order_only", [event["sequence"] for event in observation["events"]] == list(range(len(observation["events"]))))
    check("all_event_run_refs_resolve", all(event["run_id"] in run_ids for event in observation["events"]))
    check("all_event_entity_refs_resolve", all(ref in entity_ids for event in observation["events"] for ref in event["subject_entity_ids"] + event["object_entity_ids"]))
    check("no_fabricated_event_timestamps", all(event["time"] == {"wall_clock": None, "monotonic_ns": None, "capture_status": "not_captured"} for event in observation["events"]))
    check("no_unsupported_causality", all(event["causality"] == {"status": "not_established", "parent_event_ids": []} for event in observation["events"]))
    tid_events = [event for event in observation["events"] if event["execution_context"]["thread_capture_status"] == "real_windows_tid"]
    check("only_real_tcp_events_have_tids", len(tid_events) == 7 and all(event["execution_context"]["thread_id"] > 0 for event in tid_events))
    check("non_tid_events_keep_null", all(event["execution_context"]["thread_id"] is None for event in observation["events"] if event not in tid_events))
    check("only_real_component_execution_class", all(event["execution_subject"] == "real_component" and event["evidence"]["evidence_type"] == "real_component_execution" for event in observation["events"]))
    for run in observation["source_runs"]:
        check(f"observation_result_hash:{run['run_id']}", sha256(artifact_path(run["result_file"])) == run["result_sha256"])
        check(f"observation_process_zero:{run['run_id']}", run["process"]["exit_code"] == 0)

    registry = json.loads((ROOT / "knowledge/coverage_registry.json").read_text(encoding="utf-8"))
    entries = registry["entries"]
    check("knowledge_ids_unique", len({entry["id"] for entry in entries}) == len(entries))
    check("no_false_coverage_percentages", all(registry["scope"][key] is None for key in ["denominator", "engineering_coverage_percentage", "world_coverage_percentage", "personal_coverage_percentage"]))
    check("personal_coverage_never_ai_assessed", all(entry["personal_coverage"]["state"] == "not_assessed_by_player" and entry["personal_coverage"]["assessed_by"] is None and entry["personal_coverage"]["ai_may_not_set"] for entry in entries))
    check("all_entries_have_next_verification", all(entry["next_verification"] for entry in entries))
    baseline = json.loads((ROOT / "baseline/baseline.json").read_text(encoding="utf-8"))
    for entry in entries:
        check(f"three_coverage_dimensions:{entry['id']}", all(key in entry for key in ["engineering_coverage", "world_implementation_coverage", "personal_coverage"]))
        for source in entry["source_refs"]:
            repo = Path(baseline["repositories"][source["repository"]]["path"])
            check(f"coverage_source_hash:{entry['id']}:{source['path']}", sha256(repo / source["path"]) == source["sha256"])
        for evidence in entry["knowledge_evidence"]:
            if "result" in evidence:
                result = ROOT / evidence["result"].split("#", 1)[0]
                result_name = result.relative_to(ROOT).as_posix()
                check(f"coverage_result_exists:{entry['id']}:{result_name}", result.exists())

    protocol_verification_path = ROOT / "experiments/protocol/results/verification_report.json"
    protocol_verification = json.loads(protocol_verification_path.read_text(encoding="utf-8"))
    protocol_verification_names = [item["name"] for item in protocol_verification["checks"]]
    check(
        "independent_protocol_verification_passed",
        protocol_verification["result"] == "passed"
        and protocol_verification["summary"] == {"total": 84, "passed": 84, "failed": 0}
        and len(protocol_verification["checks"]) == 84
        and len(protocol_verification_names) == len(set(protocol_verification_names))
        and protocol_verification.get("unique_check_names") is True
        and all(item["passed"] is True for item in protocol_verification["checks"]),
    )
    protocol_verification_provenance = {
        "path": protocol_verification_path.relative_to(ROOT).as_posix(),
        "sha256": sha256(protocol_verification_path),
        "generated_at": protocol_verification["generated_at"],
    }
    verification_generated = datetime.fromisoformat(protocol_verification["generated_at"])
    check("verification_precedes_this_validation", verification_generated <= validation_started)
    check("verification_file_stable_during_validation", sha256(protocol_verification_path) == protocol_verification_provenance["sha256"])
    evolution = json.loads((ROOT / "experiments/evolution/results/evolution_report.json").read_text(encoding="utf-8"))
    evolution_checks = evolution.get("checks", [])
    evolution_names = [item["name"] for item in evolution_checks]
    check(
        "evolution_closed_loop_passed",
        evolution["result"] == "passed"
        and evolution["summary"] == {"total": 6, "passed": 6, "failed": 0}
        and len(evolution_checks) == 6
        and len(evolution_names) == len(set(evolution_names))
        and all(item["passed"] is True for item in evolution_checks),
    )
    for label in ("v1", "v2"):
        version_result = json.loads((ROOT / f"experiments/evolution/results/{label}_result.json").read_text(encoding="utf-8"))
        expected = [{"name": f"{label}:{case['name']}", "variant": label, "passed": case["passed"]} for case in version_result["cases"]]
        actual = [{key: item[key] for key in ("name", "variant", "passed")} for item in evolution_checks if item.get("variant") == label]
        check(f"evolution_detailed_cases_match:{label}", actual == expected)
    check("evolution_boundary_shift", evolution["observed_boundary_shift"] == {"input_size": 65516, "v1_segments": 1, "v2_segments": 2})
    check("evolution_reference_unchanged", evolution["reference_source_unchanged"])
    for artifact in evolution["artifacts"]:
        check(f"evolution_artifact_exists:{Path(artifact).name}", artifact_path(artifact).exists())
    invalidation = json.loads((ROOT / "experiments/evolution/results/invalidated_before_v2_revalidation.json").read_text(encoding="utf-8"))
    history = [item["status"] for item in invalidation["status_history"]]
    check("stale_and_revalidated_history_retained", history == ["stale_pending_revalidation", "revalidated_and_promoted_only_for_isolated_v2"])
    world_v1 = json.loads((ROOT / "experiments/evolution/results/world_v1.json").read_text(encoding="utf-8"))
    world_v2 = json.loads((ROOT / "experiments/evolution/results/world_v2.json").read_text(encoding="utf-8"))
    check("old_world_and_result_hashes_traceable", sha256(artifact_path(world_v1["models"]["GEN-MODEL-SERVER-FRAGMENTATION"]["result"])) == world_v1["models"]["GEN-MODEL-SERVER-FRAGMENTATION"]["result_sha256"])
    check("new_world_and_result_hashes_traceable", sha256(artifact_path(world_v2["models"]["GEN-MODEL-SERVER-FRAGMENTATION"]["result"])) == world_v2["models"]["GEN-MODEL-SERVER-FRAGMENTATION"]["result_sha256"])
    check("v2_not_claimed_as_reference", world_v2["reference_baseline"]["unchanged_and_separately_valid"] and "not current reference CTP" in world_v2["knowledge"]["GEN-K-PROTO-FRAGMENT-001"]["scope"])

    scripts = sorted((ROOT / "tools").glob("*.py"))
    (ROOT / "runtime").mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="python-syntax-", dir=ROOT / "runtime") as cache_directory:
        for script in scripts:
            cache_file = Path(cache_directory) / f"{script.stem}.pyc"
            py_compile.compile(str(script), cfile=str(cache_file), doraise=True)
            checks.append({"name": f"python_syntax:{script.name}", "passed": True})

    names = [item["name"] for item in checks]
    result = "passed" if all(item["passed"] for item in checks) and len(names) == len(set(names)) else "failed"
    report = write_report(result, protocol_verification_provenance)
    print(json.dumps({"result": report["result"], "summary": report["summary"], "unique_check_names": report["unique_check_names"], "json_schema_runtime_validation": SCHEMA_RUNTIME["status"], "output": str(OUTPUT)}, ensure_ascii=False, indent=2))
    return 0 if result == "passed" else 1


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        report = write_report("failed", error=f"{type(error).__name__}: {error}")
        print(json.dumps({"result": "failed", "summary": report["summary"], "error": report["error"], "output": str(OUTPUT)}, ensure_ascii=False, indent=2))
        raise SystemExit(1)
