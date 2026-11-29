from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import shutil

ROOT = Path(__file__).resolve().parents[1]
ACCEPTANCE = ROOT / "reports/g0.2/world_acceptance.json"
OUTPUT = ROOT / "reports/g0.2/evidence_manifest.json"
SAFE_PART = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$")


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def relative(path: Path) -> str:
    return path.relative_to(ROOT).as_posix()


def main() -> int:
    acceptance_bytes = ACCEPTANCE.read_bytes()
    acceptance = json.loads(acceptance_bytes)
    if acceptance.get("result") != "passed":
        raise RuntimeError("World acceptance must pass before evidence archival")
    acceptance_hash = hashlib.sha256(acceptance_bytes).hexdigest()
    executions = acceptance.get("executions", [])
    if not executions:
        raise RuntimeError("No real executions to archive")
    execution_identities = [(item.get("source_variant"), item.get("request_id")) for item in executions]
    if len(execution_identities) != len(set(execution_identities)):
        raise RuntimeError("Duplicate variant/request_id in acceptance report")
    archive_root = ROOT / "reports/g0.2/executions" / acceptance_hash[:12]
    archived = []
    for execution in executions:
        request_id = execution.get("request_id")
        variant = execution.get("source_variant")
        if not isinstance(request_id, str) or not SAFE_PART.fullmatch(request_id):
            raise RuntimeError("Unsafe request_id in acceptance report")
        if not isinstance(variant, str) or not SAFE_PART.fullmatch(variant):
            raise RuntimeError("Unsafe source_variant in acceptance report")
        if variant not in {"reference", "isolated_65534"}:
            raise RuntimeError("Unknown source_variant in acceptance report")
        if execution.get("status") != "succeeded" or execution.get("execution_class") != "real_component":
            raise RuntimeError(f"Execution is not a successful real component: {request_id}")
        source = (ROOT / execution["evidence_directory"]).resolve()
        runtime_root = (ROOT / "runtime/executions").resolve()
        if not source.is_relative_to(runtime_root) or not source.is_dir():
            raise RuntimeError(f"Evidence source escapes runtime root or is absent: {source}")
        destination = archive_root / variant / request_id
        destination.mkdir(parents=True, exist_ok=True)
        files = []
        for path in sorted(source.iterdir()):
            if not path.is_file():
                raise RuntimeError(f"Unexpected nested evidence content: {path}")
            copied = destination / path.name
            shutil.copy2(path, copied)
            actual = {"sha256": sha256(copied), "size_bytes": copied.stat().st_size}
            expected = execution.get("artifacts", {}).get(path.name)
            if expected is not None and actual != expected:
                raise RuntimeError(f"Archived artifact mismatch: {request_id}/{path.name}")
            files.append({"name": path.name, **actual, "hash_verified_against_response": expected is not None})
        for name in execution.get("artifacts", {}):
            if not (destination / name).is_file():
                raise RuntimeError(f"Missing expected artifact: {request_id}/{name}")
        archived.append({
            "request_id": request_id,
            "source_variant": variant,
            "source_implementation": execution.get("source_implementation"),
            "executable_sha256": execution.get("executable_sha256"),
            "input_size": execution.get("input_size"),
            "segment_count": execution.get("segment_count"),
            "serial": execution.get("serial"),
            "original_evidence_directory": execution["evidence_directory"],
            "archived_evidence_directory": relative(destination),
            "files": files,
        })
    build_source = ROOT / "experiments/interactive/results/bridge_build.json"
    build_copy = archive_root / "bridge_build.json"
    shutil.copy2(build_source, build_copy)
    manifest = {
        "schema_version": "ctp_world.g02-evidence-manifest.v1",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "result": "passed",
        "acceptance_report": relative(ACCEPTANCE),
        "acceptance_sha256": acceptance_hash,
        "acceptance_request_ids": [item["request_id"] for item in executions],
        "bridge_build": relative(build_copy),
        "bridge_build_sha256": sha256(build_copy),
        "executions": archived,
        "summary": {"executions": len(archived), "files": sum(len(item["files"]) for item in archived)},
    }
    OUTPUT.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"result": manifest["result"], "summary": manifest["summary"], "output": str(OUTPUT)}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
