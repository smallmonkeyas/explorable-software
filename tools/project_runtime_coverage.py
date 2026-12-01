from __future__ import annotations

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "knowledge/coverage_registry.json"
OUTPUT = ROOT / "game/runtime_coverage.json"
WORLD_FIELDS = ("state", "observable", "executable", "experimentable", "modifiable")


def project(document: dict) -> dict:
    """Project only the fields consumed by the legacy studio UI and 3D nodes."""
    entries = []
    identifiers = set()
    for entry in document.get("entries", []):
        knowledge_id = entry.get("id")
        if not isinstance(knowledge_id, str) or not knowledge_id or knowledge_id in identifiers:
            raise ValueError("Runtime coverage requires unique non-empty knowledge IDs")
        identifiers.add(knowledge_id)
        world = entry.get("world_implementation_coverage") or {}
        entries.append({
            "id": knowledge_id,
            "title": entry.get("title") or knowledge_id,
            "engineering_coverage": {
                "state": (entry.get("engineering_coverage") or {}).get("state", "registered"),
            },
            "world_implementation_coverage": {
                key: world[key] for key in WORLD_FIELDS if key in world
            },
            "personal_coverage": {
                "state": "not_assessed_by_player",
                "assessed_by": None,
                "evidence": None,
                "ai_may_not_set": True,
            },
        })
    return {
        "schema_version": "ctp_world.runtime-coverage.v1",
        "scope": "public_runtime_projection_not_engineering_evidence",
        "entries": entries,
    }


def serialized(document: dict) -> bytes:
    return (json.dumps(document, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate the browser-safe legacy knowledge projection.")
    parser.add_argument("--check", action="store_true", help="Fail if the checked-in projection is stale")
    args = parser.parse_args()
    source = json.loads(SOURCE.read_text(encoding="utf-8"))
    expected = serialized(project(source))
    if args.check:
        if not OUTPUT.is_file() or OUTPUT.read_bytes() != expected:
            raise SystemExit("game/runtime_coverage.json is stale; run tools/project_runtime_coverage.py")
    else:
        OUTPUT.write_bytes(expected)
    print(json.dumps({"ok": True, "output": str(OUTPUT), "records": len(source.get("entries", [])), "check": args.check}, ensure_ascii=False))


if __name__ == "__main__":
    main()
