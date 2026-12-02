import hashlib
import importlib.util
import json
import shutil
import time
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen

FILE_BASE = "https://smallmonkeyas.github.io/explorable-software"
GAME_BASE = f"{FILE_BASE}/play"
ROOT = Path(__file__).resolve().parents[1]
RELEASE_ID = None
BUILD_MODULE_PATH = Path(__file__).resolve().parent / "build_public_review.py"
spec = importlib.util.spec_from_file_location("build_public_review", BUILD_MODULE_PATH)
build_module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build_module)
OLD_HOSTS = (b"37mq562grxqz4w1pazt.traesite.cn", b"37mpudp07v7yymtofnp.traesite.cn")
CHECKS = []


def fetch(url):
    request = Request(url, headers={"User-Agent": "ctp-world-non-js-github-pages-verifier/1.0"})
    try:
        with urlopen(request, timeout=60) as response:
            return response.status, response.headers.get("Content-Type", ""), response.read(), response.url
    except HTTPError as error:
        return error.code, error.headers.get("Content-Type", ""), error.read(), url


def check(name, passed, detail=None):
    CHECKS.append({"name": name, "passed": bool(passed), "detail": detail})


class PageAudit(HTMLParser):
    def __init__(self):
        super().__init__()
        self.hrefs = []
        self.assets = []
        self.scripts = 0

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "script":
            self.scripts += 1
            if values.get("src"):
                self.assets.append(values["src"])
        if tag == "a" and values.get("href"):
            self.hrefs.append(values["href"])
        if tag == "link" and values.get("href") and not values["href"].startswith("data:"):
            self.assets.append(values["href"])


class PreText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.inside = False
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag == "pre":
            self.inside = True

    def handle_endtag(self, tag):
        if tag == "pre":
            self.inside = False

    def handle_data(self, data):
        if self.inside:
            self.parts.append(data)


def verify_file(path, root, base):
    relative = path.relative_to(root).as_posix()
    url = f"{base}/{'/'.join(quote(part, safe='') for part in relative.split('/'))}"
    status, content_type, body, final_url = fetch(url)
    expected = path.read_bytes()
    errors = []
    if status != 200:
        errors.append(f"status={status}")
    if body != expected:
        errors.append(f"bytes mismatch expected_sha256={hashlib.sha256(expected).hexdigest()} actual_sha256={hashlib.sha256(body).hexdigest()}")
    return relative, errors, {"status": status, "content_type": content_type, "url": url, "final_url": final_url}


try:
    publish = json.loads(Path(__file__).with_name("ctp-github-pages-publish.json").read_text(encoding="utf-8"))
    public_dir = Path(publish["source_dir"]) / "public"
    RELEASE_ID = publish["release_id"]
    check("publish:release", bool(RELEASE_ID), RELEASE_ID)
    check("publish:current-release-prefix", RELEASE_ID.startswith(f"{build_module.RELEASE_PREFIX}-"), RELEASE_ID)

    propagated = False
    deadline = time.time() + 600
    while time.time() <= deadline:
        status, _, version_body, _ = fetch(f"{FILE_BASE}/VERSION.txt")
        if status == 200 and RELEASE_ID.encode() in version_body:
            propagated = True
            break
        time.sleep(15)
    check("pages:propagation", propagated, RELEASE_ID)

    status, manifest_type, manifest_body, _ = fetch(f"{FILE_BASE}/manifest.json")
    manifest = json.loads(manifest_body)
    check("manifest:http", status == 200, status)
    check("manifest:content-type", manifest_type.lower().startswith("application/json"), manifest_type)
    check("manifest:release", manifest["release_id"] == RELEASE_ID, manifest["release_id"])
    check("manifest:current-version", manifest.get("version") == build_module.PUBLIC_VERSION and manifest.get("package_version") == build_module.PACKAGE_VERSION, {"version": manifest.get("version"), "package_version": manifest.get("package_version")})
    check("manifest:file-count", manifest["file_count"] == len(manifest["files"]), manifest["file_count"])
    expected_paths = set(build_module.PUBLIC_WHITELIST)
    manifest_paths = {entry["path"] for entry in manifest["files"]}
    missing_whitelist = sorted(expected_paths - manifest_paths)
    check("manifest:whitelist-complete", not missing_whitelist, missing_whitelist)
    unexpected_files = sorted(manifest_paths - expected_paths)
    check("manifest:no-unexpected-files", not unexpected_files, unexpected_files)
    check("manifest:no-forbidden-content", not any(pattern.search(manifest_body.decode("utf-8")) for pattern in build_module.FORBIDDEN_PATTERNS))
    check("manifest:new-host-only", not any(host in manifest_body for host in OLD_HOSTS))

    status, audit_type, audit_body, _ = fetch(manifest["audit_url"])
    audit_doc = json.loads(audit_body)
    check("audit:http", status == 200 and audit_type.lower().startswith("application/json"), {"status": status, "content_type": audit_type})
    check("audit:release", audit_doc["release_id"] == RELEASE_ID, audit_doc["release_id"])
    check("audit:included-matches-manifest", audit_doc["included_count"] == len(audit_doc["included_paths"]) and set(audit_doc["included_paths"]) == manifest_paths, {"included": audit_doc["included_count"], "manifest": len(manifest_paths)})
    check("audit:excluded-have-reasons", audit_doc["excluded_count"] == len(audit_doc["excluded"]) and all(item.get("reason") for item in audit_doc["excluded"]), audit_doc["excluded_count"])
    check("audit:no-forbidden-content", not any(host in audit_body for host in OLD_HOSTS) and not any(pattern.search(audit_body.decode("utf-8")) for pattern in build_module.FORBIDDEN_PATTERNS))

    status, index_type, index_body, _ = fetch(manifest["static_index_url"])
    index_parser = PageAudit()
    index_parser.feed(index_body.decode("utf-8"))
    check("index:http", status == 200, status)
    check("index:content-type", index_type.lower().startswith("text/html"), index_type)
    check("index:no-javascript", index_parser.scripts == 0, index_parser.scripts)
    missing_links = [entry["path"] for entry in manifest["files"] if entry["download_url"] not in index_parser.hrefs or (entry["read_url"] and entry["read_url"] not in index_parser.hrefs)]
    check("index:native-direct-links", not missing_links, missing_links)
    check("index:new-host-only", not any(host in index_body for host in OLD_HOSTS))

    status, _, dynamic_body, _ = fetch(manifest["dynamic_browser_url"])
    dynamic_parser = PageAudit()
    dynamic_parser.feed(dynamic_body.decode("utf-8"))
    check("dynamic-browser:preserved", status == 200 and dynamic_parser.scripts > 0, {"status": status, "scripts": dynamic_parser.scripts})
    check("dynamic-browser:initial-html-links", all(entry["download_url"] in dynamic_parser.hrefs for entry in manifest["files"]))

    file_version = fetch(manifest["version_url"])
    game_version = fetch(manifest["game_version_url"])
    check("version:file-http", file_version[0] == 200 and file_version[1].lower().startswith("text/plain"), file_version[:2])
    check("version:game-http", game_version[0] == 200 and game_version[1].lower().startswith("text/plain"), game_version[:2])
    check("version:identical", file_version[2] == game_version[2] and RELEASE_ID.encode() in file_version[2])
    version_text = file_version[2].decode("utf-8-sig")
    check("version:current-metadata", f"version={build_module.PUBLIC_VERSION}" in version_text and f"package_version={build_module.PACKAGE_VERSION}" in version_text, version_text)

    for name in ("REVIEW.md", "CHANGELOG.md"):
        status, content_type, body, _ = fetch(f"{FILE_BASE}/{name}")
        text = body.decode("utf-8-sig")
        check(f"{name}:http", status == 200, status)
        check(f"{name}:release", RELEASE_ID in text)
        check(f"{name}:no-template-placeholders", "{{" not in text)

    def audit_entry(entry):
        errors = []
        download = fetch(entry["download_url"])
        if download[0] != 200:
            errors.append(f"download status={download[0]}")
        if hashlib.sha256(download[2]).hexdigest() != entry["sha256"] or str(len(download[2])) != entry["size_bytes"]:
            errors.append("download bytes/hash mismatch")
        if not entry["read_url"]:
            return entry["path"], errors
        legacy = fetch(entry["legacy_read_url"])
        if legacy[0] != 200 or not legacy[1].lower().startswith("text/plain"):
            errors.append(f"legacy status/type={legacy[0]}/{legacy[1]}")
        if not legacy[2].startswith(b"\xef\xbb\xbf") or hashlib.sha256(legacy[2][3:]).hexdigest() != entry["sha256"]:
            errors.append("legacy text bytes/hash mismatch")
        reader = fetch(entry["read_url"])
        if reader[0] != 200 or not reader[1].lower().startswith("text/html"):
            errors.append(f"reader status/type={reader[0]}/{reader[1]}")
        parser = PreText()
        parser.feed(reader[2].decode("utf-8"))
        if "".join(parser.parts) != download[2].decode("utf-8"):
            errors.append("HTML reader text mismatch")
        return entry["path"], errors

    with ThreadPoolExecutor(max_workers=8) as executor:
        entry_results = list(executor.map(audit_entry, manifest["files"]))
    entry_errors = [{"path": path, "errors": errors} for path, errors in entry_results if errors]
    check("manifest:all-download-and-reading-copies", not entry_errors, entry_errors)

    source_texts = build_module.registered_source_texts()
    evidence_json = [entry for entry in manifest["files"] if entry["path"] in build_module.EVIDENCE_FILES and entry["path"].endswith(".json")]
    redaction_errors = []
    for entry in evidence_json:
        status, _, body, _ = fetch(entry["download_url"])
        document = json.loads(body)
        metadata = document.get("public_redaction") or {}
        errors = []
        if status != 200:
            errors.append(f"status={status}")
        if not metadata.get("public_copy") or metadata.get("conclusions_and_source_bindings_preserved") is not True:
            errors.append("missing public redaction provenance")
        if metadata.get("internal_report_sha256") != hashlib.sha256((ROOT / entry["path"]).read_bytes()).hexdigest():
            errors.append("internal evidence binding mismatch")
        findings = build_module.inspect_public_json(document, source_texts)
        if findings:
            errors.append({"sensitive_findings": findings})
        if errors:
            redaction_errors.append({"path": entry["path"], "errors": errors})
    check("evidence:recursive-public-redaction", not redaction_errors, {"file_count": len(evidence_json), "errors": redaction_errors})

    game_status, game_type, game_body, _ = fetch(f"{GAME_BASE}/")
    game_parser = PageAudit()
    game_parser.feed(game_body.decode("utf-8"))
    check("game:http", game_status == 200 and game_type.lower().startswith("text/html"), {"status": game_status, "content_type": game_type})
    check("game:entry-preserved", '<div id="app"></div>' in game_body.decode("utf-8") and game_parser.scripts > 0)
    check("game:current-title", build_module.PUBLIC_VERSION in game_body.decode("utf-8") and "雾溪谷" in game_body.decode("utf-8"))
    check("game:subpath-assets", bool(game_parser.assets) and all(asset.startswith("/explorable-software/play/") for asset in game_parser.assets), game_parser.assets)

    sources_status, sources_type, sources_body, _ = fetch(f"{GAME_BASE}/public-sources.json")
    public_sources = json.loads(sources_body)
    check("game:public-sources-http", sources_status == 200 and sources_type.lower().startswith("application/json"), {"status": sources_status, "content_type": sources_type})
    check("game:public-sources-release", public_sources.get("release_id") == RELEASE_ID, public_sources.get("release_id"))
    check("game:public-sources-known-record", any(record.get("knowledge_id") == "G04-K-INPUT-001" for record in public_sources.get("records", [])))
    withheld_keys = {"sources", "source_id", "absolute_path", "repo_root", "relative_path", "content", "ide_url"}
    def find_withheld_keys(value):
        if isinstance(value, dict):
            return sorted(withheld_keys.intersection(value)) + [found for child in value.values() for found in find_withheld_keys(child)]
        if isinstance(value, list):
            return [found for child in value for found in find_withheld_keys(child)]
        return []
    leaked_keys = sorted(set(find_withheld_keys(public_sources)))
    check("game:public-sources-no-withheld-fields", not leaked_keys, leaked_keys)
    check("game:public-sources-no-forbidden-content", not any(pattern.search(sources_body.decode("utf-8")) for pattern in build_module.FORBIDDEN_PATTERNS))
    check("game:public-sources-personal-coverage-untouched", all(record.get("personal_coverage", {}).get("state") == "not_assessed_by_player" and record.get("personal_coverage", {}).get("ai_may_not_set") is True for record in public_sources.get("records", [])))
    coverage_entry = next(entry for entry in manifest["files"] if entry["path"] == "knowledge/PUBLIC_COVERAGE_REGISTRY.json")
    check("game:public-sources-matches-reviewed-copy", hashlib.sha256(sources_body).hexdigest() == coverage_entry["sha256"])

    snapshot_files = sorted(path for path in public_dir.rglob("*") if path.is_file())
    with ThreadPoolExecutor(max_workers=8) as executor:
        snapshot_results = list(executor.map(lambda path: verify_file(path, public_dir, FILE_BASE), snapshot_files))
    snapshot_errors = [{"path": path, "errors": errors} for path, errors, _ in snapshot_results if errors]
    check("snapshot:all-files-byte-identical", not snapshot_errors, {"file_count": len(snapshot_files), "errors": snapshot_errors})

    forbidden = {
        "source-catalog-original": f"{FILE_BASE}/files/knowledge/source_catalog.json",
        "source-catalog-text": f"{FILE_BASE}/read/knowledge/source_catalog.json.txt",
        "local-backend-api": f"{FILE_BASE}/api/health",
    }
    for name, url in forbidden.items():
        status, content_type, body, _ = fetch(url)
        lowered = body.lower()
        leaked = any(marker in lowered for marker in (b'"repo_root"', b'"source_id"', b'"executable_sha256"', b'"variants"'))
        check(f"security:{name}", status == 404 and not leaked, {"status": status, "content_type": content_type, "sensitive_content_detected": leaked})

    if all(item["passed"] for item in CHECKS):
        shutil.rmtree(Path(publish["source_dir"]), ignore_errors=True)
except Exception as error:
    check("http-verification:exception", False, repr(error))

report = {
    "schema_version": "ctp_world.public-http-verification.v1",
    "client": "Python urllib; no JavaScript execution",
    "release_id": RELEASE_ID,
    "result": "passed" if CHECKS and all(item["passed"] for item in CHECKS) else "failed",
    "check_count": len(CHECKS),
    "passed_checks": sum(item["passed"] for item in CHECKS),
    "checks": CHECKS,
    "verified_urls": {
        "static_index": f"{FILE_BASE}/review/INDEX.html",
        "dynamic_browser": f"{FILE_BASE}/index.html",
        "manifest": f"{FILE_BASE}/manifest.json",
        "audit": f"{FILE_BASE}/PUBLIC_AUDIT.json",
        "version": f"{FILE_BASE}/VERSION.txt",
        "review": f"{FILE_BASE}/REVIEW.md",
        "game": f"{GAME_BASE}/",
        "game_version": f"{GAME_BASE}/VERSION.txt",
        "game_public_sources": f"{GAME_BASE}/public-sources.json",
    },
}
output = Path(__file__).with_name("ctp-github-pages-http-verification.json")
output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(json.dumps({"result": report["result"], "checks": report["check_count"], "passed": report["passed_checks"], "failures": [item for item in CHECKS if not item["passed"]], "verified_urls": report["verified_urls"], "report": str(output)}, ensure_ascii=False, indent=2))
raise SystemExit(0 if report["result"] == "passed" else 1)
