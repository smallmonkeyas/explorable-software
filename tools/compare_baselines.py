#!/usr/bin/env python3
"""Compare two Genesis baselines without modifying either source snapshot."""

from __future__ import annotations

import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def changed(before: Any, after: Any) -> bool:
    return before != after


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("previous", type=Path)
    parser.add_argument("current", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()

    previous_path = args.previous.resolve()
    current_path = args.current.resolve()
    previous = json.loads(previous_path.read_text(encoding="utf-8"))
    current = json.loads(current_path.read_text(encoding="utf-8"))

    repositories = []
    for name in sorted(set(previous["repositories"]) | set(current["repositories"])):
        before = previous["repositories"].get(name, {})
        after = current["repositories"].get(name, {})
        fields = ["path", "exists", "git_root", "branch", "commit", "commit_time", "status_porcelain", "dirty"]
        differences = {field: {"previous": before.get(field), "current": after.get(field)} for field in fields if changed(before.get(field), after.get(field))}
        if differences:
            repositories.append({"repository": name, "changes": differences})

    old_anchors = {(item["repository"], item["relative_path"]): item for item in previous["source_anchors"]}
    new_anchors = {(item["repository"], item["relative_path"]): item for item in current["source_anchors"]}
    anchors = []
    for key in sorted(set(old_anchors) | set(new_anchors)):
        before = old_anchors.get(key, {})
        after = new_anchors.get(key, {})
        fields = ["exists", "sha256", "size_bytes", "worktree_status", "repository_commit"]
        differences = {field: {"previous": before.get(field), "current": after.get(field)} for field in fields if changed(before.get(field), after.get(field))}
        if differences:
            anchors.append({"repository": key[0], "relative_path": key[1], "changes": differences})

    tool_changes = {}
    for name in sorted(set(previous["tools"]) | set(current["tools"])):
        before = previous["tools"].get(name)
        after = current["tools"].get(name)
        if before != after:
            tool_changes[name] = {"previous": before, "current": after}

    document = {
        "schema_version": "genesis.baseline.diff.v1",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "previous": {"path": str(previous_path), "sha256": sha256(previous_path), "generated_at": previous["generated_at"]},
        "current": {"path": str(current_path), "sha256": sha256(current_path), "generated_at": current["generated_at"]},
        "repository_changes": repositories,
        "source_anchor_changes": anchors,
        "tool_changes": tool_changes,
        "summary": {
            "repositories_compared": len(current["repositories"]),
            "repositories_changed": len(repositories),
            "source_anchors_compared": len(current["source_anchors"]),
            "source_anchors_changed": len(anchors),
            "tools_changed": len(tool_changes),
        },
        "interpretation": "这是两个采集快照的差异，不代表变更由本项目造成；所有参考仓库继续保持只读。",
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(document["summary"], ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
