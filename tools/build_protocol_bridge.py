#!/usr/bin/env python3
"""Build the thin interactive adapter against the current read-only CTP source."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import subprocess
from datetime import datetime, timezone

from run_protocol_experiments import build_environment, CMAKE, NINJA

ROOT = Path(__file__).resolve().parents[1]
EXPERIMENT = ROOT / "experiments/protocol"
BUILD = EXPERIMENT / "build-bridge"
RESULTS = ROOT / "experiments/interactive/results"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    RESULTS.mkdir(parents=True, exist_ok=True)
    env, toolchain = build_environment()
    baseline = json.loads((ROOT / "baseline/baseline.json").read_text(encoding="utf-8"))
    ctp_root = Path(baseline["ctp_source_root"])
    real_source = ctp_root / "ctp_server/ctp_agent/src/services/main_service/framework/CCtpMsgOutBuffer.cpp"
    records = []

    def run(command: list[str], use_build_environment: bool = False) -> None:
        record = {"command": command, "started_at": utc_now()}
        result = subprocess.run(command, cwd=ROOT, env=env if use_build_environment else None, text=True, encoding="utf-8", errors="replace", capture_output=True, timeout=180)
        record.update({"exit_code": result.returncode, "finished_at": utc_now(), "stdout": result.stdout, "stderr": result.stderr})
        records.append(record)
        if result.returncode != 0:
            report = {"schema_version": "ctp_world.bridge-build.v1", "generated_at": utc_now(), "result": "failed", "commands": records}
            (RESULTS / "bridge_build.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            raise RuntimeError(f"Build command failed; see {RESULTS / 'bridge_build.json'}")

    configure = [
        str(CMAKE), "--fresh", "-S", str(EXPERIMENT), "-B", str(BUILD), "-G", "Ninja",
        f"-DCMAKE_MAKE_PROGRAM={NINJA.as_posix()}", "-DCMAKE_BUILD_TYPE=Debug",
        f"-DCTP_ROOT={ctp_root.as_posix()}",
        f"-DCMAKE_RC_COMPILER={Path(toolchain['resource_compiler']).as_posix()}",
        f"-DCMAKE_MT={Path(toolchain['manifest_tool']).as_posix()}",
    ]
    try:
        run(configure, True)
        run([str(CMAKE), "--build", str(BUILD), "--target", "ctp_protocol_bridge_current", "ctp_protocol_bridge_isolated_65534", "--verbose"], True)
    except Exception as error:
        print(f"Bridge build failed: {error}")
        return 1

    executable = BUILD / "ctp_protocol_bridge_current.exe"
    variant_executable = BUILD / "ctp_protocol_bridge_isolated_65534.exe"
    variant_source = ROOT / "experiments/evolution/isolated/v2/CCtpMsgOutBuffer.cpp"
    sources = [real_source, variant_source, EXPERIMENT / "protocol_bridge.cpp", EXPERIMENT / "harness_common.h", EXPERIMENT / "logging_stub.cpp", EXPERIMENT / "CMakeLists.txt"]
    report = {
        "schema_version": "ctp_world.bridge-build.v1",
        "generated_at": utc_now(),
        "result": "passed",
        "target": "ctp_protocol_bridge_current",
        "execution_class": "real_component_with_thin_adapter_and_qt_logging_stubs",
        "executable": str(executable),
        "executable_sha256": sha256(executable),
        "executables": {
            "reference": {"path": str(executable), "sha256": sha256(executable), "source_implementation": "current_reference_server"},
            "isolated_65534": {"path": str(variant_executable), "sha256": sha256(variant_executable), "source_implementation": "isolated_65534_not_current_ctp", "not_current_reference_ctp": True}
        },
        "sources": [{"path": str(path), "sha256": sha256(path), "read_only_reference": path == real_source} for path in sources],
        "commands": records,
        "toolchain": toolchain,
    }
    (RESULTS / "bridge_build.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"result": "passed", "executable": str(executable), "sha256": report["executable_sha256"], "report": str(RESULTS / 'bridge_build.json')}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
