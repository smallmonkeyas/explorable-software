#!/usr/bin/env python3
"""Validate the internal Project Atlas registry and emit its strict public DTO."""

from __future__ import annotations

import argparse
from collections import Counter
import copy
import hashlib
import json
from pathlib import Path
import re
import sys
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
REGISTRY_PATH = ROOT / "knowledge/project_atlas.json"
OUTPUT_PATH = ROOT / "game/project_atlas.json"
INTERNAL_SCHEMA = "ctp_world.project-atlas.v1"
PUBLIC_SCHEMA = "ctp_world.project-atlas-public.v1"
DIMENSIONS = {
    "components": ("组件", "一个具有明确工程职责的组件、通道或服务单元。"),
    "business_capabilities": ("业务能力", "一个可区分的业务能力或行为，不以文件或函数计数替代。"),
    "protocol_messages": ("协议消息", "一个已核定的消息、协议头或通道控制语义单元。"),
    "process_thread_mechanisms": ("进程与线程机制", "一个进程、线程池、执行上下文或线程亲和机制。"),
    "ipc_cross_process_relations": ("主要 IPC 与跨进程关系", "一条方向明确、端点和载体已核定的主要跨进程关系。"),
    "research_questions": ("已研究与待研究问题", "一个可反驳且具有下一证据动作的研究问题。"),
}
REGION_IDS = (
    "session-main",
    "proxy-transport",
    "input",
    "display",
    "audio",
    "usb-devices",
    "clipboard",
    "multi-display",
    "guest-agent",
    "user-session",
    "execution-bus",
)
EVIDENCE_CLASSES = {
    "ontology_model",
    "static_source_inspection",
    "source_derived_hypothesis",
    "simulation_model",
    "real_component",
    "real_system_trace",
    "unknown",
}
PUBLIC_DOCUMENT_KEYS = {"schema_version", "phase", "atlas_revision", "scope", "dimensions", "regions", "relations"}
PUBLIC_REGION_KEYS = {
    "id", "title", "map", "summary", "existence", "engineering_coverage",
    "world_implementation_coverage", "confirmed_facts", "unknowns", "next_research",
    "knowledge_ids", "units",
}
PUBLIC_UNIT_KEYS = {"id", "label", "dimension", "evidence_class", "status"}
FORBIDDEN_PUBLIC_KEYS = {
    "source_refs", "sources", "source_baselines", "snapshots", "snapshot", "repository",
    "repo", "repo_root", "branch", "commit", "path", "relative_path", "absolute_path",
    "sha256", "hash", "lines", "symbol", "ontology_refs", "personal_coverage", "personal",
    "assessed_by", "ai_may_not_set", "source_content", "content",
}
ABSOLUTE_PATH = re.compile(r"(?:[A-Za-z]:[\\/]|\\\\|(?<![\w])/(?:[^\s/]+/)*[^\s/]+)")
COMMIT_OR_HASH = re.compile(r"(?:[0-9a-fA-F]{40}|[0-9a-fA-F]{64})")
# Match internal repository-shaped identifiers without publishing the internal
# repository allowlist itself. The public product/schema names are explicitly
# excluded; the build pipeline performs a second literal scan of the registry.
INTERNAL_REPOSITORY = re.compile(
    r"\b(?!(?:ctp_world|ctp-world)\b)(?:ctp|cutt|sdk)(?:[_-][a-z0-9]+)+\b",
    re.IGNORECASE,
)
UNIT_ID = re.compile(r"^ATLAS-(?:COMP|CAP|MSG|EXEC|IPC|Q)-[A-Z0-9-]+$")
REGION_ID = re.compile(r"^[a-z][a-z0-9-]+$")


class AtlasError(ValueError):
    """The internal registry or public projection violates the Atlas contract."""


def fail(message: str) -> None:
    raise AtlasError(message)


def require(condition: bool, message: str) -> None:
    if not condition:
        fail(message)


def nonempty_text(value: Any, location: str) -> str:
    require(isinstance(value, str) and bool(value.strip()), f"{location} must be non-empty text")
    return value


def text_list(value: Any, location: str, *, allow_empty: bool = False) -> list[str]:
    require(isinstance(value, list), f"{location} must be a list")
    require(allow_empty or bool(value), f"{location} must not be empty")
    for index, item in enumerate(value):
        nonempty_text(item, f"{location}[{index}]")
    return value


def validate_source_ref(reference: Any, snapshots: dict[str, Any], location: str) -> None:
    require(isinstance(reference, dict), f"{location} must be an object")
    require(set(reference) <= {"snapshot", "path", "sha256", "lines", "note"}, f"{location} has unsupported keys")
    snapshot_id = reference.get("snapshot")
    require(snapshot_id in snapshots, f"{location} references an unknown snapshot")
    snapshot = snapshots[snapshot_id]
    nonempty_text(reference.get("path"), f"{location}.path")
    require(not Path(reference["path"]).is_absolute() and ".." not in Path(reference["path"]).parts, f"{location}.path must be relative")
    require(re.fullmatch(r"[0-9a-f]{64}", reference.get("sha256", "")) is not None, f"{location}.sha256 must bind exact source bytes")
    if "lines" in reference:
        nonempty_text(reference["lines"], f"{location}.lines")
    require(snapshot.get("kind") in {"ontology", "source"}, f"{location} snapshot has invalid kind")


def validate_internal(registry: Any) -> None:
    require(isinstance(registry, dict), "Atlas registry must be an object")
    require(registry.get("schema_version") == INTERNAL_SCHEMA, f"Internal schema must be {INTERNAL_SCHEMA}")
    require(set(registry) == {
        "schema_version", "phase", "atlas_revision", "scope", "source_baselines", "regions", "relations",
    }, "Internal Atlas root violates its schema whitelist")
    require(registry["phase"] == "G0.5c-A", "This registry belongs to G0.5c-A")
    nonempty_text(registry["atlas_revision"], "atlas_revision")
    scope = registry["scope"]
    require(isinstance(scope, dict), "scope must be an object")
    require(scope.get("kind") == "versioned_registered_units_not_whole_project", "Atlas scope must remain a limited registered baseline")
    require(scope.get("whole_project_percentage") is None, "Whole-project percentage is forbidden")
    nonempty_text(scope.get("statement"), "scope.statement")

    snapshots = registry["source_baselines"]
    require(isinstance(snapshots, dict) and snapshots, "source_baselines must be a non-empty object")
    for snapshot_id, snapshot in snapshots.items():
        require(re.fullmatch(r"[a-z][a-z0-9-]*", snapshot_id) is not None, f"Invalid snapshot ID: {snapshot_id}")
        require(isinstance(snapshot, dict), f"Snapshot {snapshot_id} must be an object")
        require(set(snapshot) == {"kind", "root", "commit", "dirty", "note"}, f"Snapshot {snapshot_id} violates its whitelist")
        require(snapshot["kind"] in {"ontology", "source"}, f"Snapshot {snapshot_id} has invalid kind")
        nonempty_text(snapshot["root"], f"{snapshot_id}.root")
        require(Path(snapshot["root"]).is_absolute(), f"{snapshot_id}.root must be absolute internally")
        require(re.fullmatch(r"[0-9a-f]{40}", snapshot["commit"]) is not None, f"{snapshot_id}.commit must be a full HEAD")
        require(type(snapshot["dirty"]) is bool, f"{snapshot_id}.dirty must be boolean")
        nonempty_text(snapshot["note"], f"{snapshot_id}.note")

    regions = registry["regions"]
    require(isinstance(regions, list) and regions, "regions must be a non-empty list")
    region_ids = [region.get("id") if isinstance(region, dict) else None for region in regions]
    require(len(region_ids) == len(set(region_ids)), "Duplicate region IDs")
    require(set(REGION_IDS) <= set(region_ids), f"Missing required regions: {sorted(set(REGION_IDS) - set(region_ids))}")
    unit_ids: list[str] = []
    knowledge_ids: set[str] = set()
    for region in regions:
        region_id = region.get("id", "<unknown>")
        require(isinstance(region, dict) and REGION_ID.fullmatch(region_id) is not None, f"Invalid region: {region_id}")
        require(set(region) == {
            "id", "title", "map", "summary", "existence", "engineering_coverage",
            "world_implementation_coverage", "personal_coverage", "confirmed_facts", "unknowns",
            "next_research", "knowledge_ids", "source_refs", "ontology_refs", "units",
        }, f"{region_id} violates the internal region whitelist")
        nonempty_text(region["title"], f"{region_id}.title")
        nonempty_text(region["summary"], f"{region_id}.summary")
        position = region["map"]
        require(isinstance(position, dict) and set(position) == {"x", "y"}, f"{region_id}.map must contain x/y")
        require(all(type(position[key]) is int and 5 <= position[key] <= 95 for key in ("x", "y")), f"{region_id}.map coordinates must be within 5..95")
        existence = region["existence"]
        require(isinstance(existence, dict) and set(existence) == {"state", "summary"}, f"{region_id}.existence is invalid")
        nonempty_text(existence["state"], f"{region_id}.existence.state")
        nonempty_text(existence["summary"], f"{region_id}.existence.summary")
        engineering = region["engineering_coverage"]
        require(isinstance(engineering, dict) and set(engineering) == {"state", "evidence_class", "summary"}, f"{region_id}.engineering_coverage is invalid")
        nonempty_text(engineering["state"], f"{region_id}.engineering_coverage.state")
        require(engineering["evidence_class"] in EVIDENCE_CLASSES, f"{region_id} has invalid K evidence")
        nonempty_text(engineering["summary"], f"{region_id}.engineering_coverage.summary")
        world = region["world_implementation_coverage"]
        world_keys = {"state", "evidence_class", "observable", "executable", "experimentable", "modifiable", "production_component_execution", "summary"}
        require(isinstance(world, dict) and set(world) == world_keys, f"{region_id}.world_implementation_coverage is invalid")
        nonempty_text(world["state"], f"{region_id}.world_implementation_coverage.state")
        require(world["evidence_class"] in EVIDENCE_CLASSES, f"{region_id} has invalid W evidence")
        require(all(type(world[key]) is bool for key in world_keys - {"state", "evidence_class", "summary"}), f"{region_id} W flags must be boolean")
        require(not world["production_component_execution"], "G0.5c-A cannot claim production component execution")
        if world["evidence_class"] == "unknown":
            require(not any(world[key] for key in ("observable", "executable", "experimentable", "modifiable")), f"{region_id} unknown W cannot claim capabilities")
        nonempty_text(world["summary"], f"{region_id}.world_implementation_coverage.summary")
        personal = region["personal_coverage"]
        require(personal == {
            "state": "not_assessed_by_player", "assessed_by": None, "evidence": None, "ai_may_not_set": True,
        }, f"{region_id} P ledger must remain player-owned and unassessed")
        text_list(region["confirmed_facts"], f"{region_id}.confirmed_facts")
        text_list(region["unknowns"], f"{region_id}.unknowns")
        text_list(region["next_research"], f"{region_id}.next_research")
        text_list(region["knowledge_ids"], f"{region_id}.knowledge_ids", allow_empty=True)
        knowledge_ids.update(region["knowledge_ids"])
        text_list(region["ontology_refs"], f"{region_id}.ontology_refs", allow_empty=True)
        require(isinstance(region["source_refs"], list) and region["source_refs"], f"{region_id} needs existence evidence")
        for index, reference in enumerate(region["source_refs"]):
            validate_source_ref(reference, snapshots, f"{region_id}.source_refs[{index}]")
        require(isinstance(region["units"], list) and region["units"], f"{region_id}.units must not be empty")
        for index, unit in enumerate(region["units"]):
            location = f"{region_id}.units[{index}]"
            require(isinstance(unit, dict), f"{location} must be an object")
            require(set(unit) == {"id", "label", "dimension", "summary", "status", "evidence_class", "ontology_refs", "source_refs"}, f"{location} violates its whitelist")
            require(UNIT_ID.fullmatch(unit.get("id", "")) is not None, f"{location} has invalid local unit ID")
            unit_ids.append(unit["id"])
            require(unit["dimension"] in DIMENSIONS, f"{location} has invalid dimension")
            nonempty_text(unit["label"], f"{location}.label")
            nonempty_text(unit["summary"], f"{location}.summary")
            nonempty_text(unit["status"], f"{location}.status")
            require(unit["evidence_class"] in EVIDENCE_CLASSES, f"{location} has invalid evidence class")
            text_list(unit["ontology_refs"], f"{location}.ontology_refs", allow_empty=True)
            require(isinstance(unit["source_refs"], list), f"{location}.source_refs must be a list")
            if unit["evidence_class"] in {"ontology_model", "unknown"}:
                require(unit["ontology_refs"] or unit["source_refs"], f"{location} needs an existence reference")
            else:
                require(unit["source_refs"], f"{location} needs source binding")
            for ref_index, reference in enumerate(unit["source_refs"]):
                validate_source_ref(reference, snapshots, f"{location}.source_refs[{ref_index}]")
        question_count = sum(unit["dimension"] == "research_questions" for unit in region["units"])
        require(question_count >= 1, f"{region_id} needs at least one explicit research question")
    require(len(unit_ids) == len(set(unit_ids)), "Unit IDs must be globally unique; use relations instead of duplicate counting")
    counts = Counter(unit["dimension"] for region in regions for unit in region["units"])
    require(set(counts) == set(DIMENSIONS), f"All six independent denominators are required: {counts}")

    relations = registry["relations"]
    require(isinstance(relations, list), "relations must be a list")
    relation_ids = set()
    for index, relation in enumerate(relations):
        location = f"relations[{index}]"
        require(isinstance(relation, dict) and set(relation) == {"id", "from", "to", "label", "evidence_class", "source_refs"}, f"{location} violates its whitelist")
        nonempty_text(relation["id"], f"{location}.id")
        require(relation["id"] not in relation_ids, f"Duplicate relation ID: {relation['id']}")
        relation_ids.add(relation["id"])
        require(relation["from"] in region_ids and relation["to"] in region_ids and relation["from"] != relation["to"], f"{location} has invalid endpoints")
        nonempty_text(relation["label"], f"{location}.label")
        require(relation["evidence_class"] in EVIDENCE_CLASSES, f"{location} has invalid evidence class")
        require(isinstance(relation["source_refs"], list), f"{location}.source_refs must be a list")
        for ref_index, reference in enumerate(relation["source_refs"]):
            validate_source_ref(reference, snapshots, f"{location}.source_refs[{ref_index}]")


def iter_source_refs(registry: dict[str, Any]):
    for region in registry["regions"]:
        for reference in region["source_refs"]:
            yield reference
        for unit in region["units"]:
            yield from unit["source_refs"]
    for relation in registry["relations"]:
        yield from relation["source_refs"]


def validate_source_bytes(registry: dict[str, Any]) -> None:
    """Bind every internal claim to the exact bytes in its declared snapshot."""
    snapshots = registry["source_baselines"]
    roots = {
        snapshot_id: Path(snapshot["root"]).resolve()
        for snapshot_id, snapshot in snapshots.items()
    }
    actual_hashes: dict[tuple[str, str], str] = {}
    for reference in iter_source_refs(registry):
        key = (reference["snapshot"], reference["path"])
        if key not in actual_hashes:
            source_path = (roots[key[0]] / key[1]).resolve()
            require(source_path.is_relative_to(roots[key[0]]), f"Evidence path escapes its snapshot: {key[1]}")
            require(source_path.is_file(), f"Evidence file is missing: {key[1]}")
            actual_hashes[key] = hashlib.sha256(source_path.read_bytes()).hexdigest()
        require(
            actual_hashes[key] == reference["sha256"],
            f"Evidence SHA-256 does not match current source bytes: {key[0]}:{key[1]}",
        )


def validate_public_scalars(value: Any, location: str = "public") -> None:
    if isinstance(value, dict):
        for key, nested in value.items():
            normalized = str(key).lower()
            require(normalized not in FORBIDDEN_PUBLIC_KEYS and "personal" not in normalized, f"Forbidden public key at {location}: {key}")
            require(not normalized.endswith(("_path", "_sha256", "_hash", "_commit")), f"Forbidden public identity key at {location}: {key}")
            validate_public_scalars(nested, f"{location}.{key}")
    elif isinstance(value, list):
        for index, nested in enumerate(value):
            validate_public_scalars(nested, f"{location}[{index}]")
    elif isinstance(value, str):
        require(ABSOLUTE_PATH.search(value) is None, f"Absolute path leaked at {location}")
        require(COMMIT_OR_HASH.search(value) is None, f"Commit or hash leaked at {location}")
        require(INTERNAL_REPOSITORY.search(value) is None, f"Internal repository identity leaked at {location}")
        require(value != "not_assessed_by_player", f"Personal coverage state leaked at {location}")


def validate_public(document: Any) -> None:
    require(isinstance(document, dict) and set(document) == PUBLIC_DOCUMENT_KEYS, "Public Atlas root violates its whitelist")
    require(document["schema_version"] == PUBLIC_SCHEMA, f"Public schema must be {PUBLIC_SCHEMA}")
    require(document["phase"] == "G0.5c-A", "Public Atlas phase mismatch")
    require(set(document["scope"]) == {"kind", "statement", "whole_project", "whole_project_percentage", "player_policy"}, "Public Atlas scope violates its whitelist")
    require(document["scope"].get("whole_project") is False, "Public Atlas must not claim whole-project coverage")
    require(document["scope"].get("whole_project_percentage") is None, "Public whole-project percentage must remain null")
    dimensions = document["dimensions"]
    require(isinstance(dimensions, list) and [item.get("id") for item in dimensions] == list(DIMENSIONS), "Public dimensions must preserve the six independent order")
    for dimension in dimensions:
        require(set(dimension) == {"id", "label", "registered_units", "unit_definition", "selection_scope", "whole_project"}, "Public dimension violates its whitelist")
        require(type(dimension["registered_units"]) is int and dimension["registered_units"] > 0, "Public denominator must be a positive integer")
        require(dimension["whole_project"] is False, "Public dimension cannot claim a whole-project denominator")
    regions = document["regions"]
    require(isinstance(regions, list) and regions, "Public regions must not be empty")
    region_ids = {region.get("id") for region in regions}
    for region in regions:
        require(isinstance(region, dict) and set(region) == PUBLIC_REGION_KEYS, "Public region violates its whitelist")
        require(region["id"] in REGION_IDS, f"Unknown public region {region['id']}")
        for unit in region["units"]:
            require(isinstance(unit, dict) and set(unit) == PUBLIC_UNIT_KEYS, "Public unit violates its whitelist")
            require(unit["dimension"] in DIMENSIONS, "Public unit has invalid dimension")
        require("personal_coverage" not in region, "P ledger leaked into public region")
    for relation in document["relations"]:
        require(set(relation) == {"id", "from", "to", "label", "evidence_class"}, "Public relation violates its whitelist")
        require(relation["from"] in region_ids and relation["to"] in region_ids, "Public relation has a dangling endpoint")
    validate_public_scalars(document)


def project_atlas(registry: Any) -> dict[str, Any]:
    validate_internal(registry)
    validate_source_bytes(registry)
    regions = []
    counts: Counter[str] = Counter()
    for region in registry["regions"]:
        public_region = {
            key: copy.deepcopy(region[key])
            for key in (
                "id", "title", "map", "summary", "existence", "engineering_coverage",
                "world_implementation_coverage", "confirmed_facts", "unknowns", "next_research", "knowledge_ids",
            )
        }
        public_region["units"] = []
        for unit in region["units"]:
            counts[unit["dimension"]] += 1
            public_region["units"].append({
                "id": unit["id"],
                "label": unit["label"],
                "dimension": unit["dimension"],
                "evidence_class": unit["evidence_class"],
                "status": unit["status"],
            })
        regions.append(public_region)
    dimensions = [
        {
            "id": dimension_id,
            "label": label,
            "registered_units": counts[dimension_id],
            "unit_definition": definition,
            "selection_scope": "仅统计本 Atlas 修订中显式登记且带存在证据的唯一单元；不是全 CTP 完备分母。",
            "whole_project": False,
        }
        for dimension_id, (label, definition) in DIMENSIONS.items()
    ]
    document = {
        "schema_version": PUBLIC_SCHEMA,
        "phase": registry["phase"],
        "atlas_revision": registry["atlas_revision"],
        "scope": {
            "kind": registry["scope"]["kind"],
            "statement": registry["scope"]["statement"],
            "whole_project": False,
            "whole_project_percentage": None,
            "player_policy": "P 由玩家本人评估；打开地图、阅读或源码导航不会代填个人认知。",
        },
        "dimensions": dimensions,
        "regions": regions,
        "relations": [
            {key: copy.deepcopy(relation[key]) for key in ("id", "from", "to", "label", "evidence_class")}
            for relation in registry["relations"]
        ],
    }
    validate_public(document)
    return document


def serialize(document: dict[str, Any]) -> str:
    validate_public(document)
    return json.dumps(document, ensure_ascii=False, indent=2) + "\n"


def load_and_project(registry_path: Path) -> str:
    registry = json.loads(registry_path.read_text(encoding="utf-8"))
    return serialize(project_atlas(registry))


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
                fail(f"Public Atlas projection is stale or missing: {arguments.output}")
        elif not arguments.output.is_file() or arguments.output.read_text(encoding="utf-8") != projected:
            arguments.output.parent.mkdir(parents=True, exist_ok=True)
            arguments.output.write_text(projected, encoding="utf-8", newline="\n")
        document = json.loads(projected)
        summary = {item["id"]: item["registered_units"] for item in document["dimensions"]}
    except (OSError, UnicodeDecodeError, json.JSONDecodeError, AtlasError) as error:
        print(f"Project Atlas projection failed: {error}", file=sys.stderr)
        return 1
    print(json.dumps({"result": "passed", "regions": len(document["regions"]), "denominators": summary, "check_only": arguments.check}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
