#!/usr/bin/env python3
"""Deterministically project the six internal G0.5b.1 registry entries to public K/W data."""

from __future__ import annotations

import argparse
import copy
import json
from pathlib import Path
import re
import sys
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
REGISTRY_PATH = ROOT / "knowledge/coverage_registry.json"
OUTPUT_PATH = ROOT / "game/g05b1_coverage.json"
SCHEMA_VERSION = "ctp_world.g05b1-coverage.v1"
KNOWLEDGE_IDS = (
    "G05B1-K-CLIENT-INPUT-001",
    "G05B1-K-MESSAGE-BUFFER-001",
    "G05B1-K-GUEST-WORKER-001",
    "G05B1-K-X11-INPUT-001",
    "G05B1-K-SESSION-READINESS-001",
    "G05B1-K-VDI-OWNERSHIP-001",
)
DOCUMENT_KEYS = {"schema_version", "records"}
RECORD_KEYS = {
    "knowledge_id",
    "engineering_coverage",
    "world_implementation_coverage",
    "unknowns",
}
ENGINEERING_COVERAGE_KEYS = {
    "state",
    "static_source_inspection",
    "real_component",
    "runtime_verification",
    "research_status",
}
WORLD_COVERAGE_KEYS = {
    "state",
    "evidence_class",
    "observable",
    "executable",
    "experimentable",
    "modifiable",
    "production_component_execution",
}
WORLD_BOOLEAN_KEYS = WORLD_COVERAGE_KEYS - {"state", "evidence_class"}
FORBIDDEN_NESTED_KEYS = {
    "source_refs",
    "sources",
    "source_id",
    "repository",
    "repo",
    "repo_root",
    "branch",
    "commit",
    "path",
    "relative_path",
    "absolute_path",
    "sha256",
    "hash",
    "symbol",
    "lines",
    "start_line",
    "end_line",
    "knowledge_evidence",
    "model_binding",
    "model_business_facts",
    "static_source_facts",
    "verified_conclusions",
    "personal_coverage",
    "personal",
    "assessed_by",
    "ai_may_not_set",
}
ABSOLUTE_PATH = re.compile(r"(?:[A-Za-z]:[\\/]|\\\\|(?<![\w])/(?:[^\s/]+/)*[^\s/]+)")
COMMIT_OR_HASH = re.compile(r"(?:[0-9a-fA-F]{40}|[0-9a-fA-F]{64})")


class ProjectionError(ValueError):
    """The registry cannot be represented by the strict public DTO."""


def _fail(message: str) -> None:
    raise ProjectionError(message)


def _validate_public_scalars(value: Any, location: str = "records") -> None:
    if isinstance(value, dict):
        for key, nested in value.items():
            normalized = str(key).lower()
            if normalized in FORBIDDEN_NESTED_KEYS or "personal" in normalized:
                _fail(f"Forbidden public key at {location}: {key}")
            if normalized.endswith(("_path", "_sha256", "_hash")):
                _fail(f"Forbidden public identity key at {location}: {key}")
            _validate_public_scalars(nested, f"{location}.{key}")
    elif isinstance(value, list):
        for index, nested in enumerate(value):
            _validate_public_scalars(nested, f"{location}[{index}]")
    elif isinstance(value, str):
        if ABSOLUTE_PATH.search(value):
            _fail(f"Absolute path leaked at {location}")
        if COMMIT_OR_HASH.search(value):
            _fail(f"Commit or hash leaked at {location}")
        if value == "not_assessed_by_player":
            _fail(f"Personal coverage state leaked at {location}")


def validate_public_document(document: Any) -> None:
    if not isinstance(document, dict) or set(document) != DOCUMENT_KEYS:
        _fail("Public document must contain only schema_version and records")
    if document["schema_version"] != SCHEMA_VERSION:
        _fail(f"Public schema must be {SCHEMA_VERSION}")
    records = document["records"]
    if not isinstance(records, list) or len(records) != len(KNOWLEDGE_IDS):
        _fail("Public records must contain exactly the six G0.5b.1 entries")
    if tuple(record.get("knowledge_id") if isinstance(record, dict) else None for record in records) != KNOWLEDGE_IDS:
        _fail("Public records must use the fixed six-knowledge-ID order")
    for record in records:
        knowledge_id = record["knowledge_id"]
        if set(record) != RECORD_KEYS:
            _fail(f"{knowledge_id} violates the public record whitelist")
        engineering = record["engineering_coverage"]
        world = record["world_implementation_coverage"]
        unknowns = record["unknowns"]
        if not isinstance(engineering, dict) or set(engineering) != ENGINEERING_COVERAGE_KEYS:
            _fail(f"{knowledge_id} violates the engineering coverage whitelist")
        if not all(isinstance(value, str) and value for value in engineering.values()):
            _fail(f"{knowledge_id} engineering coverage values must be non-empty strings")
        if not isinstance(world, dict) or set(world) != WORLD_COVERAGE_KEYS:
            _fail(f"{knowledge_id} violates the world coverage whitelist")
        if world["evidence_class"] != "simulation_model":
            _fail(f"{knowledge_id} world facts must remain simulation_model")
        if not isinstance(world["state"], str) or not world["state"]:
            _fail(f"{knowledge_id} world state must be a non-empty string")
        if any(type(world[key]) is not bool for key in WORLD_BOOLEAN_KEYS):
            _fail(f"{knowledge_id} world capability flags must be booleans")
        if not isinstance(unknowns, list) or not unknowns or not all(isinstance(item, str) and item for item in unknowns):
            _fail(f"{knowledge_id} unknowns must be a non-empty string list")
        _validate_public_scalars(record, knowledge_id)


def project_coverage(registry: Any) -> dict[str, Any]:
    if not isinstance(registry, dict) or not isinstance(registry.get("entries"), list):
        _fail("Coverage registry must contain an entries list")
    selected: dict[str, dict[str, Any]] = {}
    for entry in registry["entries"]:
        if not isinstance(entry, dict) or entry.get("id") not in KNOWLEDGE_IDS:
            continue
        knowledge_id = entry["id"]
        if knowledge_id in selected:
            _fail(f"Duplicate internal registry entry: {knowledge_id}")
        selected[knowledge_id] = entry
    if set(selected) != set(KNOWLEDGE_IDS):
        missing = sorted(set(KNOWLEDGE_IDS) - set(selected))
        _fail(f"Missing internal registry entries: {missing}")
    records = []
    for knowledge_id in KNOWLEDGE_IDS:
        entry = selected[knowledge_id]
        record = {
            "knowledge_id": knowledge_id,
            "engineering_coverage": copy.deepcopy(entry.get("engineering_coverage")),
            "world_implementation_coverage": copy.deepcopy(entry.get("world_implementation_coverage")),
            "unknowns": copy.deepcopy(entry.get("unknowns")),
        }
        records.append(record)
    document = {"schema_version": SCHEMA_VERSION, "records": records}
    validate_public_document(document)
    return document


def serialize(document: dict[str, Any]) -> str:
    validate_public_document(document)
    return json.dumps(document, ensure_ascii=False, indent=2) + "\n"


def load_and_project(registry_path: Path) -> str:
    registry = json.loads(registry_path.read_text(encoding="utf-8"))
    return serialize(project_coverage(registry))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--registry", type=Path, default=REGISTRY_PATH)
    parser.add_argument("--output", type=Path, default=OUTPUT_PATH)
    parser.add_argument("--check", action="store_true", help="Fail instead of writing when output differs")
    arguments = parser.parse_args(argv)
    try:
        projected = load_and_project(arguments.registry)
        if arguments.check:
            if not arguments.output.is_file() or arguments.output.read_text(encoding="utf-8") != projected:
                _fail(f"Public projection is stale or missing: {arguments.output}")
        elif not arguments.output.is_file() or arguments.output.read_text(encoding="utf-8") != projected:
            arguments.output.parent.mkdir(parents=True, exist_ok=True)
            arguments.output.write_text(projected, encoding="utf-8", newline="\n")
    except (OSError, UnicodeDecodeError, json.JSONDecodeError, ProjectionError) as error:
        print(f"G0.5b.1 coverage projection failed: {error}", file=sys.stderr)
        return 1
    print(json.dumps({"result": "passed", "records": len(KNOWLEDGE_IDS), "check_only": arguments.check}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
