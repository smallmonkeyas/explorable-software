from __future__ import annotations

from datetime import datetime, timezone
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
REPORT = ROOT / "reports/g0.2/delivery_checks.json"


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def write_report(report: dict) -> None:
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def output_text(value: str | bytes | None) -> str:
    if isinstance(value, bytes):
        return value.decode("utf-8", errors="replace")
    return value or ""


def main() -> int:
    npm = shutil.which("npm")
    if not npm:
        raise RuntimeError("npm is required")
    python = sys.executable
    isolated_python = ROOT / ".venv/Scripts/python.exe"
    (ROOT / "runtime").mkdir(exist_ok=True)
    install_check = tempfile.mkdtemp(prefix="npm-ci-", dir=ROOT / "runtime")
    install_root = Path(install_check)
    shutil.copy2(ROOT / "package.json", install_root / "package.json")
    shutil.copy2(ROOT / "package-lock.json", install_root / "package-lock.json")
    commands = [
        ("real_cpp_bridge_build", [python, "tools/build_protocol_bridge.py"], 300),
        ("protocol_verification_84", [python, "tools/verify_protocol_results.py"], 120),
        ("isolated_evolution_6", [python, "tools/run_evolution_experiment.py"], 300),
        ("schema_and_artifact_validation", [str(isolated_python), "tools/validate_genesis_artifacts.py"], 120),
        ("python_unit_and_integration", [python, "-m", "unittest", "discover", "-s", "tests", "-v"], 180),
        ("frontend_fresh_npm_ci", [npm, "ci", "--ignore-scripts", "--registry=https://registry.npmmirror.com", "--prefix", str(install_root)], 300),
        ("frontend_workspace_dependency_reconcile", [npm, "install", "--ignore-scripts", "--registry=https://registry.npmmirror.com"], 300),
        ("frontend_production_build", [npm, "run", "build"], 180),
        ("real_browser_world_acceptance", ["node", "tools/test_g02_world.mjs"], 180),
        ("archive_real_execution_evidence", [python, "tools/archive_g02_evidence.py"], 120),
    ]
    report = {
        "schema_version": "ctp_world.g02-delivery-checks.v1",
        "started_at": now(),
        "result": "running",
        "working_directory": str(ROOT),
        "frontend_fresh_npm_ci_directory": install_root.relative_to(ROOT).as_posix(),
        "frontend_fresh_npm_ci_cleanup": "retained_under_ignored_runtime_no_bulk_delete_without_confirmation",
        "steps": [],
        "human_playtest": "not_performed_automation_cannot_judge_fun_or_return_intent",
    }
    write_report(report)
    environment = {**os.environ, "PYTHONUTF8": "1"}
    for name, command, timeout in commands:
        step = {"name": name, "command": command, "started_at": now()}
        report["steps"].append(step)
        started = time.monotonic()
        try:
            completed = subprocess.run(
                command,
                cwd=ROOT,
                env=environment,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=timeout,
                check=False,
            )
            step.update({
                "exit_code": completed.returncode,
                "duration_ms": round((time.monotonic() - started) * 1000),
                "stdout": completed.stdout,
                "stderr": completed.stderr,
                "passed": completed.returncode == 0,
            })
        except subprocess.TimeoutExpired as error:
            step.update({
                "exit_code": None,
                "duration_ms": round((time.monotonic() - started) * 1000),
                "stdout": output_text(error.stdout),
                "stderr": output_text(error.stderr),
                "passed": False,
                "error": f"timeout after {timeout} seconds",
            })
        write_report(report)
        print(f"{name}: {'PASS' if step['passed'] else 'FAIL'}", flush=True)
        if not step["passed"]:
            report["result"] = "failed"
            report["finished_at"] = now()
            write_report(report)
            return 1
    report["result"] = "passed"
    report["finished_at"] = now()
    report["summary"] = {
        "total": len(report["steps"]),
        "passed": sum(step["passed"] for step in report["steps"]),
        "failed": sum(not step["passed"] for step in report["steps"]),
    }
    write_report(report)
    return 0


if __name__ == "__main__":
    try:
        with urlopen("http://127.0.0.1:8765/api/health", timeout=3) as response:
            health = json.load(response)
        if health.get("status") != "ok" or not health.get("static_world_available"):
            raise RuntimeError("local world service is not ready")
    except Exception as error:
        write_report({
            "schema_version": "ctp_world.g02-delivery-checks.v1",
            "generated_at": now(),
            "result": "failed",
            "steps": [],
            "error": f"start backend/server.py before delivery checks: {error}",
        })
        raise SystemExit(1)
    raise SystemExit(main())
