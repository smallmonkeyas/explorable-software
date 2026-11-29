#!/usr/bin/env python3
"""Run a controlled constant change against isolated copies of a real CTP source file."""

from __future__ import annotations

import difflib
import hashlib
import json
from pathlib import Path
import subprocess
from datetime import datetime, timezone

from run_protocol_experiments import build_environment, CMAKE, NINJA

ROOT = Path(__file__).resolve().parents[1]
EXPERIMENT = ROOT / "experiments/evolution"
RESULTS = EXPERIMENT / "results"
ORIGINAL = Path("D:/prj/item/ctp/ctp_server/ctp_agent/src/services/main_service/framework/CCtpMsgOutBuffer.cpp")
OLD_CONSTANT = b"const uint32_t MAX_MSG_BUFFER_SEGMENT_SIZE = 65535;"
NEW_CONSTANT = b"const uint32_t MAX_MSG_BUFFER_SEGMENT_SIZE = 65534;"


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def git(repo: Path, *args: str) -> str:
    result = subprocess.run(["git", "-C", str(repo), *args], text=True, encoding="utf-8", errors="replace", capture_output=True, timeout=30)
    if result.returncode != 0:
        raise RuntimeError(result.stderr)
    return result.stdout.strip()


def main() -> int:
    RESULTS.mkdir(parents=True, exist_ok=True)
    env, toolchain = build_environment()
    original_bytes = ORIGINAL.read_bytes()
    if original_bytes.count(OLD_CONSTANT) != 1:
        raise RuntimeError("Expected fragmentation constant was not found exactly once; stop for manual analysis")
    original_hash = hashlib.sha256(original_bytes).hexdigest()
    reference_status_before = git(Path("D:/prj/item/ctp/ctp_server/ctp_agent"), "status", "--porcelain=v1")
    commands: list[dict] = []
    log_path = RESULTS / "build_and_execution.log"
    log_path.write_text("", encoding="utf-8")

    def run(command: list[str], use_build_env: bool = False) -> subprocess.CompletedProcess:
        record = {"command": subprocess.list2cmdline(command), "started_at": utc_now()}
        commands.append(record)
        result = subprocess.run(command, cwd=ROOT, env=env if use_build_env else None, text=True, encoding="utf-8", errors="replace", capture_output=True, timeout=180)
        record.update({"exit_code": result.returncode, "finished_at": utc_now()})
        with log_path.open("a", encoding="utf-8") as log:
            log.write(f"$ {record['command']}\nexit_code={result.returncode}\n")
            if result.stdout: log.write("--- stdout ---\n" + result.stdout)
            if result.stderr: log.write("--- stderr ---\n" + result.stderr)
            log.write("\n")
        if result.returncode != 0:
            raise RuntimeError(f"Command failed ({result.returncode}); see {log_path}: {record['command']}")
        return result

    def build_and_run(label: str, source: Path, proxy_max: int) -> tuple[dict, Path]:
        build = EXPERIMENT / f"build-{label}"
        result_path = RESULTS / f"{label}_result.json"
        configure = [
            str(CMAKE), "--fresh", "-S", str(EXPERIMENT), "-B", str(build), "-G", "Ninja",
            f"-DCMAKE_MAKE_PROGRAM={NINJA.as_posix()}", "-DCMAKE_BUILD_TYPE=Debug",
            f"-DCTP_ROOT=D:/prj/item/ctp", f"-DVARIANT_SOURCE={source.as_posix()}",
            f"-DCMAKE_RC_COMPILER={Path(toolchain['resource_compiler']).as_posix()}",
            f"-DCMAKE_MT={Path(toolchain['manifest_tool']).as_posix()}",
        ]
        run(configure, True)
        run([str(CMAKE), "--build", str(build), "--verbose"], True)
        run([str(build / "evolution_fragmentation_harness.exe"), str(result_path), str(proxy_max)])
        document = json.loads(result_path.read_text(encoding="utf-8"))
        if document["summary"]["failed"] != 0:
            raise RuntimeError(f"{label} harness reported failures: {document['summary']}")
        document["controlled_variant"] = {
            "isolated_source": str(source), "isolated_source_sha256": sha256(source),
            "original_reference_source": str(ORIGINAL), "original_reference_sha256": original_hash,
            "expected_proxy_body_max": proxy_max,
            "execution_class": "real_algorithm_in_isolated_modified_copy_with_qt_and_logging_stubs",
            "not_current_reference_ctp": label != "v1",
        }
        result_path.write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        return document, result_path

    v1_source = EXPERIMENT / "isolated/v1/CCtpMsgOutBuffer.cpp"
    v1_source.parent.mkdir(parents=True, exist_ok=True)
    v1_source.write_bytes(original_bytes)
    v1, v1_result = build_and_run("v1", v1_source, 65535)
    world_v1 = {
        "schema_version": "genesis.world-version.v1",
        "world_version": "world-v1-reference-fragmentation",
        "captured_at": utc_now(),
        "source": {"path": str(v1_source), "sha256": sha256(v1_source), "proxy_body_max": 65535},
        "knowledge": {"GEN-K-PROTO-FRAGMENT-001": {"status": "verified", "scope": "unmodified isolated copy of current reference source"}},
        "models": {"GEN-MODEL-SERVER-FRAGMENTATION": {"status": "valid", "result": str(v1_result), "result_sha256": sha256(v1_result)}},
        "entity_links": ["ctp.component.server-fragmentation", "ctp.application-fragment-boundary"],
    }
    world_v1_path = RESULTS / "world_v1.json"
    world_v1_path.write_text(json.dumps(world_v1, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    v2_source = EXPERIMENT / "isolated/v2/CCtpMsgOutBuffer.cpp"
    v2_source.parent.mkdir(parents=True, exist_ok=True)
    v2_bytes = original_bytes.replace(OLD_CONSTANT, NEW_CONSTANT, 1)
    v2_source.write_bytes(v2_bytes)
    if sha256(v1_source) == sha256(v2_source):
        raise RuntimeError("Controlled change did not alter the isolated source")
    patch = "".join(difflib.unified_diff(
        original_bytes.decode("utf-8").splitlines(True), v2_bytes.decode("utf-8").splitlines(True),
        fromfile="isolated/v1/CCtpMsgOutBuffer.cpp", tofile="isolated/v2/CCtpMsgOutBuffer.cpp",
    ))
    (RESULTS / "constant_change.patch").write_text(patch, encoding="utf-8")
    invalidated = {
        "schema_version": "genesis.model-invalidation.v1",
        "detected_at": utc_now(),
        "change": {
            "symbol": "CCtpMsgOutBuffer.cpp::MAX_MSG_BUFFER_SEGMENT_SIZE",
            "old": 65535, "new": 65534, "old_sha256": sha256(v1_source), "new_sha256": sha256(v2_source),
            "change_location": "independent isolated copy only",
        },
        "impacted_knowledge": ["GEN-K-PROTO-FRAGMENT-001"],
        "impacted_models": ["GEN-MODEL-SERVER-FRAGMENTATION"],
        "impacted_entities": ["ctp.component.server-fragmentation", "ctp.application-fragment-boundary"],
        "old_world": str(world_v1_path),
        "old_evidence_disposition": "retained_and_valid_only_for_v1_source_hash",
        "new_model_status": "stale_pending_revalidation",
        "status_history": [{"status": "stale_pending_revalidation", "at": utc_now()}],
        "automatic_semantic_rewrite": False,
    }
    invalidated_path = RESULTS / "invalidated_before_v2_revalidation.json"
    invalidated_path.write_text(json.dumps(invalidated, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    try:
        v2, v2_result = build_and_run("v2", v2_source, 65534)
    except Exception as error:
        invalidated["new_model_status"] = "verification_failed_not_promoted"
        invalidated["status_history"].append({"status": "verification_failed_not_promoted", "at": utc_now()})
        invalidated["error"] = str(error)
        invalidated_path.write_text(json.dumps(invalidated, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        reference_unchanged = sha256(ORIGINAL) == original_hash and git(Path("D:/prj/item/ctp/ctp_server/ctp_agent"), "status", "--porcelain=v1") == reference_status_before
        failure_report = {
            "schema_version": "genesis.evolution-result.v1",
            "generated_at": utc_now(),
            "result": "failed",
            "summary": {"total": v1["summary"]["total"], "passed": v1["summary"]["passed"], "failed": v1["summary"]["failed"], "v2": "not_successfully_executed"},
            "controlled_change": invalidated["change"],
            "error": str(error),
            "new_model_status": invalidated["new_model_status"],
            "old_world_retained": world_v1_path.exists(),
            "reference_source_unchanged": reference_unchanged,
            "commands": commands,
            "log": str(log_path),
            "invalidation_record": str(invalidated_path),
        }
        (RESULTS / "evolution_report.json").write_text(json.dumps(failure_report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        raise

    v1_boundary = v1["cases"][0]["details"]
    v2_boundary = v2["cases"][0]["details"]
    if v1_boundary["actual_segment_count"] != 1 or v2_boundary["actual_segment_count"] != 2:
        raise RuntimeError("Observed boundary shift does not match controlled change")
    world_v2 = {
        "schema_version": "genesis.world-version.v1",
        "world_version": "world-v2-isolated-fragmentation-65534",
        "captured_at": utc_now(),
        "source": {"path": str(v2_source), "sha256": sha256(v2_source), "proxy_body_max": 65534},
        "knowledge": {"GEN-K-PROTO-FRAGMENT-001": {"status": "verified", "scope": "isolated modified copy only; not current reference CTP"}},
        "models": {"GEN-MODEL-SERVER-FRAGMENTATION": {"status": "valid", "result": str(v2_result), "result_sha256": sha256(v2_result)}},
        "entity_links": ["ctp.component.server-fragmentation", "ctp.application-fragment-boundary"],
        "history": {"previous_world": str(world_v1_path), "previous_world_sha256": sha256(world_v1_path), "invalidation_record": str(invalidated_path)},
        "reference_baseline": {"path": str(ORIGINAL), "sha256": original_hash, "unchanged_and_separately_valid": True},
    }
    world_v2_path = RESULTS / "world_v2.json"
    world_v2_path.write_text(json.dumps(world_v2, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    reference_status_after = git(Path("D:/prj/item/ctp/ctp_server/ctp_agent"), "status", "--porcelain=v1")
    reference_unchanged = sha256(ORIGINAL) == original_hash and reference_status_after == reference_status_before
    if not reference_unchanged:
        raise RuntimeError("Reference source or repository state changed during isolated experiment")
    invalidated["new_model_status"] = "revalidated_and_promoted_only_for_isolated_v2"
    invalidated["status_history"].append({"status": "revalidated_and_promoted_only_for_isolated_v2", "at": utc_now()})
    invalidated["new_world"] = str(world_v2_path)
    invalidated_path.write_text(json.dumps(invalidated, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    detailed_checks = []
    for label, document, result_path in (("v1", v1, v1_result), ("v2", v2, v2_result)):
        for case in document["cases"]:
            detailed_checks.append({
                "name": f"{label}:{case['name']}",
                "variant": label,
                "passed": case["passed"] is True,
                "result_file": result_path.relative_to(ROOT).as_posix(),
                "result_sha256": sha256(result_path),
            })

    report = {
        "schema_version": "genesis.evolution-result.v1",
        "generated_at": utc_now(),
        "result": "passed",
        "summary": {
            "total": v1["summary"]["total"] + v2["summary"]["total"],
            "passed": v1["summary"]["passed"] + v2["summary"]["passed"],
            "failed": v1["summary"]["failed"] + v2["summary"]["failed"],
        },
        "checks": detailed_checks,
        "unique_check_names": len({item["name"] for item in detailed_checks}) == len(detailed_checks),
        "controlled_change": invalidated["change"],
        "observed_boundary_shift": {"input_size": 65516, "v1_segments": 1, "v2_segments": 2},
        "closed_loop": ["v1_build_and_execute", "isolated_source_change", "impact_detection", "knowledge_entity_model_invalidation", "v2_build_and_execute", "world_v2_update"],
        "old_world_retained": world_v1_path.exists(),
        "old_result_retained": v1_result.exists(),
        "reference_source_unchanged": reference_unchanged,
        "new_model_scope": "isolated modified copy only; never current real CTP evidence",
        "commands": commands,
        "log": str(log_path),
        "toolchain": toolchain,
        "artifacts": [str(path) for path in [world_v1_path, invalidated_path, world_v2_path, v1_result, v2_result]],
    }
    report_path = RESULTS / "evolution_report.json"
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"result": report["result"], "summary": report["summary"], "boundary_shift": report["observed_boundary_shift"], "reference_source_unchanged": True, "report": str(report_path)}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
