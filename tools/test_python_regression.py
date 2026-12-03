from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "reports/g0.5b1/python_regression.json"


def flatten(suite: unittest.TestSuite):
    for item in suite:
        if isinstance(item, unittest.TestSuite):
            yield from flatten(item)
        else:
            yield item


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    discovered = list(flatten(unittest.defaultTestLoader.discover(str(ROOT / "tests"))))
    result = unittest.TextTestRunner(verbosity=2).run(unittest.TestSuite(discovered))
    source_paths = sorted(
        path
        for directory in ("backend", "tests")
        for path in (ROOT / directory).glob("*.py")
    ) + [
        ROOT / "tools/build_public_review.py",
        ROOT / "tools/public_evidence_sanitizer.py",
        ROOT / "tools/audit_public_history.py",
        ROOT / "tools/verify_public_pages.py",
        ROOT / "tools/verify_video_playback.mjs",
        ROOT / "tools/project_runtime_coverage.py",
        ROOT / "tools/project_g05b1_coverage.py",
        ROOT / "tools/project_atlas.py",
        ROOT / "tools/test_python_regression.py",
    ]
    passed = result.wasSuccessful() and result.testsRun == len(discovered)
    report = {
        "schema_version": "ctp_world.g05b1-python-regression.v1",
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "result": "passed" if passed else "failed",
        "execution_class": "local_test_regression",
        "command": "python tools/test_python_regression.py",
        "git_commit": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(),
        "git_worktree_dirty": bool(subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT, text=True).strip()),
        "tests_run": result.testsRun,
        "discovered_tests": len(discovered),
        "failures": len(result.failures),
        "errors": len(result.errors),
        "skipped": len(result.skipped),
        "expected_failures": len(result.expectedFailures),
        "unexpected_successes": len(result.unexpectedSuccesses),
        "test_ids": [test.id() for test in discovered],
        "failure_details": [test.id() for test, _ in result.failures],
        "error_details": [test.id() for test, _ in result.errors],
        "source_files": [
            {"path": path.relative_to(ROOT).as_posix(), "sha256": sha256(path)}
            for path in source_paths
        ],
        "human_playtest": "not_performed_automation_cannot_judge_product_experience",
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps({key: report[key] for key in ("result", "tests_run", "failures", "errors", "skipped")} | {"report": OUTPUT.relative_to(ROOT).as_posix()}, ensure_ascii=False))
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
