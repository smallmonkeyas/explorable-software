from __future__ import annotations

import argparse
import copy
import hashlib
import json
from pathlib import Path
import re
import sys
from typing import Any, Iterable

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from source_service import SourceService

REDACTED = "[公开副本已隐藏内部敏感内容]"
FIELD_RULES = {
    "viewer": "internal_source_or_raw_viewer_text",
    "textcontent": "internal_source_or_raw_viewer_text",
    "content": "unreviewed_raw_content",
    "sourcetext": "internal_source_text",
    "sourcecontent": "internal_source_text",
    "sourcecode": "internal_source_text",
    "rawsource": "internal_source_text",
    "originalsource": "internal_source_text",
    "reporoot": "internal_source_location",
    "absolutepath": "internal_source_location",
    "relativepath": "internal_source_location",
    "sourcepath": "internal_source_location",
    "sourcelocation": "internal_source_location",
    "startline": "internal_source_position",
    "endline": "internal_source_position",
    "linerange": "internal_source_position",
    "sourcerange": "internal_source_position",
    "stdout": "internal_raw_log",
    "stderr": "internal_raw_log",
    "rawlog": "internal_raw_log",
    "rawlogs": "internal_raw_log",
    "requestbody": "internal_raw_request",
    "responsebody": "internal_raw_response",
    "headers": "internal_request_headers",
    "scenarioerror": "internal_error_stack",
    "errorstack": "internal_error_stack",
    "credential": "credential",
    "credentials": "credential",
    "password": "credential",
    "passwd": "credential",
    "token": "credential",
    "secret": "credential",
    "authorization": "credential",
    "cookie": "credential",
    "setcookie": "credential",
}
TEXT_PATTERNS = {
    "absolute_local_path": re.compile(r"(?:(?<![A-Za-z0-9])[A-Za-z]:[\\/]|(?<![a-z0-9])/(?:home|Users|root|mnt|media)/)[^\s\"'<>]*", re.IGNORECASE),
    "credential_text": re.compile(r"(?i)\b(?:authorization|password|passwd|token|secret|credential)\s*[:=]\s*(?:bearer\s+|basic\s+)?[^\s,;]+"),
}
CONCLUSION_KEYS = ("result", "summary", "passed", "total", "check_count", "passed_checks", "source_files")
LINE_PREFIX = re.compile(r"^\s*\d+\s*\|\s?")


class PublicEvidenceError(ValueError):
    def __init__(self, findings: list[dict[str, str]]) -> None:
        self.findings = findings
        super().__init__(f"Public evidence sensitive-text gate failed: {json.dumps(findings, ensure_ascii=False)}")


def _key(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", value.lower())


def _walk_redact(value: Any, path: str, redactions: list[dict[str, str]]) -> Any:
    if isinstance(value, dict):
        result = {}
        for key, child in value.items():
            child_path = f"{path}.{key}" if path else key
            rule = FIELD_RULES.get(_key(key))
            if rule and child != REDACTED:
                redactions.append({"path": child_path, "rule": rule})
                result[key] = REDACTED
            else:
                result[key] = _walk_redact(child, child_path, redactions)
        return result
    if isinstance(value, list):
        return [_walk_redact(child, f"{path}[{index}]", redactions) for index, child in enumerate(value)]
    return copy.deepcopy(value)


def _iter_nodes(value: Any, path: str = "") -> Iterable[tuple[str, Any, str | None]]:
    if isinstance(value, dict):
        for key, child in value.items():
            child_path = f"{path}.{key}" if path else key
            yield child_path, child, key
            yield from _iter_nodes(child, child_path)
    elif isinstance(value, list):
        for index, child in enumerate(value):
            yield from _iter_nodes(child, f"{path}[{index}]")


def registered_source_texts(catalog_path: Path | None = None) -> list[str]:
    catalog_path = catalog_path or ROOT / "knowledge/source_catalog.json"
    service = SourceService(catalog_path)
    catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    texts = []
    for entry in catalog["knowledge"]:
        for source in entry.get("sources", []):
            texts.append(service.get_content(entry["knowledge_id"], source["source_id"])["content"])
    return texts


def _source_lines(text: str, viewer_prefixes: bool = False) -> list[str]:
    lines = []
    for raw in text.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        line = LINE_PREFIX.sub("", raw).strip() if viewer_prefixes else raw.strip()
        if line:
            lines.append(line)
    return lines


def _code_line(line: str) -> bool:
    return len(line) >= 40 and any(marker in line for marker in ("::", ";", "{", "}", "#include", " = ", "("))


def _fingerprints(source_texts: list[str]) -> tuple[set[str], set[str]]:
    single_lines: set[str] = set()
    triples: set[str] = set()
    for text in source_texts:
        lines = _source_lines(text)
        single_lines.update(line for line in lines if _code_line(line))
        for index in range(max(0, len(lines) - 2)):
            window = lines[index:index + 3]
            if sum(len(line) for line in window) >= 60 and sum(_code_line(line) for line in window) >= 1:
                triples.add("\n".join(window))
    return single_lines, triples


def inspect_public_json(document: Any, source_texts: list[str]) -> list[dict[str, str]]:
    findings = []
    single_lines, triples = _fingerprints(source_texts)
    for path, value, key in _iter_nodes(document):
        rule = FIELD_RULES.get(_key(key)) if key else None
        if rule and value != REDACTED:
            findings.append({"path": path, "rule": rule})
        if not isinstance(value, str) or value == REDACTED:
            continue
        for text_rule, pattern in TEXT_PATTERNS.items():
            if pattern.search(value):
                findings.append({"path": path, "rule": text_rule})
        lines = _source_lines(value, viewer_prefixes=True)
        if any(line in single_lines for line in lines):
            findings.append({"path": path, "rule": "registered_source_line"})
        if any("\n".join(lines[index:index + 3]) in triples for index in range(max(0, len(lines) - 2))):
            findings.append({"path": path, "rule": "registered_source_excerpt"})
    unique = {(item["path"], item["rule"]): item for item in findings}
    return sorted(unique.values(), key=lambda item: (item["path"], item["rule"]))


def _assert_conclusions_preserved(original: dict[str, Any], sanitized: dict[str, Any]) -> None:
    for key in CONCLUSION_KEYS:
        if key in original and original[key] != sanitized.get(key):
            raise ValueError(f"Public evidence redaction changed conclusion/binding field: {key}")
    original_checks = original.get("checks")
    if isinstance(original_checks, list):
        identity = [{"id": item.get("id"), "name": item.get("name"), "passed": item.get("passed")} for item in original_checks]
        sanitized_identity = [{"id": item.get("id"), "name": item.get("name"), "passed": item.get("passed")} for item in sanitized.get("checks", [])]
        if identity != sanitized_identity:
            raise ValueError("Public evidence redaction changed check identities or conclusions")


def sanitize_public_report(path: str, raw: bytes, source_texts: list[str] | None = None) -> tuple[bytes, dict[str, Any]]:
    original = json.loads(raw.decode("utf-8"))
    if not isinstance(original, dict):
        raise ValueError(f"Public evidence must be a JSON object: {path}")
    source_texts = registered_source_texts() if source_texts is None else source_texts
    redactions: list[dict[str, str]] = []
    sanitized = _walk_redact(original, "", redactions)
    _assert_conclusions_preserved(original, sanitized)
    internal_sha256 = hashlib.sha256(raw).hexdigest()
    sanitized["public_redaction"] = {
        "schema_version": "ctp_world.public-evidence-redaction.v1",
        "public_copy": True,
        "internal_report_sha256": internal_sha256,
        "redacted_field_count": len(redactions),
        "redacted_fields": redactions,
        "registered_source_ranges_scanned": len(source_texts),
        "sensitive_text_findings": 0,
        "conclusions_and_source_bindings_preserved": True,
    }
    findings = inspect_public_json(sanitized, source_texts)
    if findings:
        raise PublicEvidenceError(findings)
    payload = (json.dumps(sanitized, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    audit = {
        "schema_version": "ctp_world.public-evidence-redaction-audit.v1",
        "path": path,
        "result": "passed",
        "internal_report_sha256": internal_sha256,
        "public_report_sha256": hashlib.sha256(payload).hexdigest(),
        "redacted_field_count": len(redactions),
        "redacted_fields": redactions,
        "registered_source_ranges_scanned": len(source_texts),
        "findings": [],
        "conclusions_and_source_bindings_preserved": True,
    }
    return payload, audit


def main() -> int:
    parser = argparse.ArgumentParser(description="Create or check a recursively redacted public JSON evidence copy.")
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--audit", required=True, type=Path)
    parser.add_argument("--check-only", action="store_true")
    args = parser.parse_args()
    raw = args.input.read_bytes()
    source_texts = registered_source_texts()
    args.audit.parent.mkdir(parents=True, exist_ok=True)
    if args.check_only:
        document = json.loads(raw.decode("utf-8"))
        findings = inspect_public_json(document, source_texts)
        audit = {
            "schema_version": "ctp_world.public-evidence-redaction-audit.v1",
            "path": str(args.input),
            "mode": "check_only",
            "result": "failed" if findings else "passed",
            "internal_report_sha256": hashlib.sha256(raw).hexdigest(),
            "findings": findings,
        }
        args.audit.write_text(json.dumps(audit, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
        print(json.dumps(audit, ensure_ascii=False, indent=2))
        return 1 if findings else 0
    try:
        payload, audit = sanitize_public_report(args.input.as_posix(), raw, source_texts)
    except PublicEvidenceError as error:
        audit = {
            "schema_version": "ctp_world.public-evidence-redaction-audit.v1",
            "path": str(args.input),
            "result": "failed",
            "internal_report_sha256": hashlib.sha256(raw).hexdigest(),
            "findings": error.findings,
        }
        args.audit.write_text(json.dumps(audit, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
        print(json.dumps(audit, ensure_ascii=False, indent=2))
        return 1
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_bytes(payload)
    args.audit.write_text(json.dumps(audit, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps(audit, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
