from __future__ import annotations

import base64
from datetime import datetime, timezone
import hashlib
import io
import json
from http.client import IncompleteRead
from pathlib import Path
import subprocess
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen
import zipfile

from public_evidence_sanitizer import inspect_public_json, registered_source_texts, sanitize_public_report

ROOT = Path(__file__).resolve().parents[1]
REPOSITORY = "https://github.com/smallmonkeyas/explorable-software"
API = "https://api.github.com/repos/smallmonkeyas/explorable-software"
OUTPUT = ROOT / "runtime/g05b2-p0-redaction/audit/history-impact.json"
CACHE = OUTPUT.parent / "history-cache"
MEDIA_SUFFIXES = {".png", ".jpg", ".jpeg", ".webm", ".mp4"}


def fetch(url: str) -> tuple[int, bytes, str | None]:
    request = Request(url, headers={"User-Agent": "ctp-world-public-history-audit", "Accept": "application/vnd.github+json"})
    try:
        with urlopen(request, timeout=60) as response:
            return response.status, response.read(), None
    except HTTPError as error:
        return error.code, error.read(), None
    except (URLError, TimeoutError, IncompleteRead, ConnectionError) as error:
        return 0, b"", type(error).__name__


def cached_content(cache_key: str) -> bytes | None:
    path = CACHE / f"{cache_key}.json"
    return path.read_bytes() if path.is_file() else None


def store_content(cache_key: str, raw: bytes) -> None:
    CACHE.mkdir(parents=True, exist_ok=True)
    (CACHE / f"{cache_key}.json").write_bytes(raw)


def local_git_content(path: str, expected_sha256: str) -> bytes | None:
    cached = cached_content(expected_sha256)
    if cached is not None and hashlib.sha256(cached).hexdigest() == expected_sha256:
        return cached
    current = ROOT / path
    if current.is_file() and hashlib.sha256(current.read_bytes()).hexdigest() == expected_sha256:
        raw = current.read_bytes()
        store_content(expected_sha256, raw)
        return raw
    commits = subprocess.check_output(
        ["git", "log", "--all", "--format=%H", "--", path], cwd=ROOT, text=True
    ).splitlines()
    for commit in dict.fromkeys(commits + ["HEAD"]):
        result = subprocess.run(["git", "show", f"{commit}:{path}"], cwd=ROOT, capture_output=True)
        if result.returncode == 0 and hashlib.sha256(result.stdout).hexdigest() == expected_sha256:
            store_content(expected_sha256, result.stdout)
            return result.stdout
    return None


def archived_content(commit: str, path: str, cache_key: str) -> tuple[int, bytes, str | None]:
    archive_path = CACHE / f"{commit}.zip"
    if archive_path.is_file():
        archive_bytes = archive_path.read_bytes()
    else:
        print(f"Fetching codeload archive for {commit}", flush=True)
        status, archive_bytes, fetch_error = fetch(
            f"https://codeload.github.com/smallmonkeyas/explorable-software/zip/{commit}"
        )
        if status != 200:
            return status, b"", fetch_error or "codeload_archive_unavailable"
        CACHE.mkdir(parents=True, exist_ok=True)
        archive_path.write_bytes(archive_bytes)
    try:
        with zipfile.ZipFile(io.BytesIO(archive_bytes)) as archive:
            raw = archive.read(f"explorable-software-{commit}/{path}")
    except (zipfile.BadZipFile, KeyError) as error:
        return 0, b"", type(error).__name__
    store_content(cache_key, raw)
    return 200, raw, None


def historical_content(commit: str, path: str, *, content_sha256: str | None = None) -> tuple[int, bytes, str | None]:
    cache_key = content_sha256 or hashlib.sha256(f"{commit}\0{path}".encode("utf-8")).hexdigest()
    cached = cached_content(cache_key)
    if cached is not None:
        return 200, cached, None
    encoded_path = "/".join(quote(part, safe="") for part in path.split("/"))
    status, body, fetch_error = fetch(f"{API}/contents/{encoded_path}?ref={quote(commit, safe='')}")
    if status != 200:
        return archived_content(commit, path, cache_key)
    try:
        payload = json.loads(body)
        if payload.get("type") != "file" or payload.get("encoding") != "base64":
            return status, b"", "unexpected_github_content_payload"
        raw = base64.b64decode(payload["content"])
    except (ValueError, KeyError, json.JSONDecodeError) as error:
        return status, b"", type(error).__name__
    store_content(cache_key, raw)
    return status, raw, None


def main() -> int:
    commits_body = cached_content("gh-pages-commits")
    if commits_body is None:
        status, body, fetch_error = fetch(f"{API}/commits?sha=gh-pages&per_page=100")
        if status != 200:
            raise RuntimeError(f"Unable to enumerate gh-pages history: {fetch_error or f'HTTP {status}'}")
        commits_body = body
        store_content("gh-pages-commits", commits_body)
    commits = json.loads(commits_body)
    source_texts = registered_source_texts()
    releases = []
    documents: dict[tuple[str, str], dict] = {}
    media: dict[tuple[str, str], dict] = {}
    for commit in commits:
        sha = commit["sha"]
        manifest_status, manifest_body, fetch_error = historical_content(sha, "manifest.json")
        if manifest_status != 200:
            releases.append({"commit": sha, "manifest_status": manifest_status, "error": fetch_error or "manifest_unavailable"})
            continue
        try:
            manifest = json.loads(manifest_body)
        except json.JSONDecodeError:
            releases.append({"commit": sha, "manifest_status": manifest_status, "error": "invalid_manifest_json"})
            continue
        release_id = manifest.get("release_id")
        release = {
            "commit": sha,
            "release_id": release_id,
            "published_at": manifest.get("published_at"),
            "manifest_status": manifest_status,
            "manifest_file_count": len(manifest.get("files", [])),
        }
        releases.append(release)
        for entry in manifest.get("files", []):
            path = entry["path"]
            suffix = Path(path).suffix.lower()
            expected_sha = entry.get("sha256")
            if not expected_sha:
                continue
            key = (path, expected_sha)
            target = documents if suffix == ".json" and (path.startswith("reports/") or entry.get("role") in {"evidence", "knowledge"}) else media if suffix in MEDIA_SUFFIXES else None
            if target is None:
                continue
            record = target.setdefault(key, {"path": path, "sha256": expected_sha, "commit": sha, "release_ids": [], "commits": []})
            record["release_ids"].append(release_id)
            record["commits"].append(sha)

    document_results = []
    affected_internal = OUTPUT.parent / "historical-internal"
    for record in documents.values():
        path = record["path"]
        local = local_git_content(path, record["sha256"])
        if local is not None:
            status, raw, fetch_error = 200, local, None
            retrieval = "local_git_or_verified_cache_sha256_match"
        else:
            status, raw, fetch_error = historical_content(
                record["commit"], f"files/{path}", content_sha256=record["sha256"]
            )
            retrieval = "github_api_or_codeload_archive"
        result = {key: value for key, value in record.items() if key not in {"commit"}}
        result["retrieval"] = retrieval
        result["fetch_status"] = status
        result["confirmed_registered_source_text"] = False
        if status != 200 or fetch_error:
            result["error"] = fetch_error or "historical_file_unavailable"
            document_results.append(result)
            continue
        result["actual_sha256"] = hashlib.sha256(raw).hexdigest()
        result["hash_matches_manifest"] = result["actual_sha256"] == record["sha256"]
        result["bytes"] = len(raw)
        try:
            document = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            result["error"] = "invalid_json"
            document_results.append(result)
            continue
        findings = inspect_public_json(document, source_texts)
        result["findings"] = findings
        result["confirmed_registered_source_text"] = any(item["rule"].startswith("registered_source_") for item in findings)
        result["redaction_validation"] = "not_required"
        if findings:
            try:
                public, audit = sanitize_public_report(path, raw, source_texts)
                result["redaction_validation"] = "passed"
                result["redacted_field_count"] = audit["redacted_field_count"]
                result["sanitized_public_sha256"] = hashlib.sha256(public).hexdigest()
            except Exception as error:
                result["redaction_validation"] = type(error).__name__
        if result["confirmed_registered_source_text"]:
            affected_internal.mkdir(parents=True, exist_ok=True)
            (affected_internal / f"{record['sha256']}.json").write_bytes(raw)
        document_results.append(result)

    affected_releases = sorted({release for item in document_results if item.get("confirmed_registered_source_text") for release in item["release_ids"]})
    manifest_errors = sum("error" in item for item in releases)
    unscanned_documents = sum("findings" not in item for item in document_results)
    integrity_errors = sum(item.get("hash_matches_manifest") is False for item in document_results)
    scan_complete = manifest_errors == 0 and unscanned_documents == 0 and integrity_errors == 0
    if affected_releases:
        result = "completed_with_confirmed_exposure" if scan_complete else "incomplete_with_confirmed_exposure"
    else:
        result = "completed_no_registered_source_text_detected" if scan_complete else "incomplete"
    report = {
        "schema_version": "ctp_world.public-history-sensitive-evidence-audit.v1",
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        "repository": REPOSITORY,
        "branch": "gh-pages",
        "result": result,
        "scan_complete": scan_complete,
        "retrieval": {
            "primary": "Local Git blobs or current files selected only by exact manifest SHA-256 match",
            "secondary": "GitHub Contents API with internal verified-byte cache",
            "fallback": "GitHub codeload commit ZIP; only manifest-declared files are read",
            "integrity": "Every scanned historical JSON must match its manifest SHA-256",
            "cache": "Internal runtime-only cache; excluded from Git and public snapshots",
        },
        "history_scope": {
            "commit_count": len(commits),
            "newest_commit": commits[0]["sha"],
            "oldest_commit": commits[-1]["sha"],
            "complete_within_first_page": len(commits) < 100,
            "remote_history_modified": False,
        },
        "summary": {
            "releases_with_readable_manifest": sum("release_id" in item for item in releases),
            "manifest_error_count": manifest_errors,
            "unique_json_versions_discovered": len(document_results),
            "unique_json_versions_scanned": sum("findings" in item for item in document_results),
            "unscanned_json_version_count": unscanned_documents,
            "json_integrity_error_count": integrity_errors,
            "unique_media_versions_in_scope": len(media),
            "json_versions_with_registered_source_text": sum(item["confirmed_registered_source_text"] for item in document_results),
            "affected_release_count": len(affected_releases),
            "affected_release_ids": affected_releases,
        },
        "releases": releases,
        "documents": document_results,
        "media_inventory": list(media.values()),
        "method_boundary": "Registered source fingerprints and recursive policy fields are automated risk indicators, not a proof that no sensitive information exists. Media inventory identifies public scope; visual/video content review is recorded separately.",
        "source_catalog": {
            "registered_ranges": len(source_texts),
            "note": "Current hash-pinned registered source ranges are used for excerpt detection; unregistered or changed historical source requires manual review.",
        },
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps({"result": report["result"], "scan_complete": scan_complete, "summary": report["summary"], "history_scope": report["history_scope"], "output": str(OUTPUT)}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
