from __future__ import annotations

import argparse
from collections import defaultdict
from datetime import datetime, timezone
import hashlib
import html
import json
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_FILE_BASE_URL = "https://smallmonkeyas.github.io/explorable-software"
DEFAULT_GAME_BASE_URL = f"{DEFAULT_FILE_BASE_URL}/play"
TEXT_SUFFIXES = {".md", ".txt", ".json", ".jsonl", ".js", ".mjs", ".css", ".html", ".py", ".yaml", ".yml", ".csv", ".xml"}
CORE_FILES = [
    "README.md",
    "package.json",
    "vite.config.js",
    "index.html",
    "docs/PRODUCT_CHARTER.md",
    "docs/GENESIS_GAME_DESIGN.md",
    "docs/G04_PRODUCT_CORRECTION.md",
    "game/main.js",
    "game/business_ui.js",
    "game/business_model.js",
    "game/world_worker.js",
    "game/source_ui.js",
    "game/ui.js",
    "game/styles.css",
    "backend/server.py",
    "backend/protocol_service.py",
    "backend/source_service.py",
    "tools/test_business_model.mjs",
    "tools/test_g04_world.mjs",
    "tools/capture_public_review.mjs",
    "tests/test_source_service.py",
]
EVIDENCE_FILES = [
    "reports/g0.4/world_acceptance.json",
    "reports/g0.4/business_acceptance.json",
    "reports/g0.4/public-business-loop.json",
    "reports/g0.4/public-business-entry.png",
    "reports/g0.4/public-business-45-delivered.png",
    "reports/g0.4/public-business-loop.webm",
]
EVIDENCE_METHODS = {
    "reports/g0.4/world_acceptance.json": "browser_automation_static_source_and_local_save_reload",
    "reports/g0.4/business_acceptance.json": "business_model_regression",
    "reports/g0.4/public-business-loop.json": "browser_automation_and_causal_event_assertions",
    "reports/g0.4/public-business-entry.png": "browser_full_page_screenshot",
    "reports/g0.4/public-business-45-delivered.png": "browser_full_page_screenshot",
    "reports/g0.4/public-business-loop.webm": "browser_screen_recording_with_decode_check",
}
FORBIDDEN_PATTERNS = [
    re.compile(r"[A-Za-z]:[\\/]+prj[\\/]+item[\\/]+", re.IGNORECASE),
    re.compile(r"\b(?:cutt_vdi|cutt_gtk|ctp_client|sdk_reform|ctp-engineering)\b", re.IGNORECASE),
    re.compile(r"-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----"),
    re.compile(r"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b"),
    re.compile(r"\bgithub_pat_[A-Za-z0-9_]{40,}\b"),
    re.compile(r"\bgh[pousr]_[A-Za-z0-9]{30,}\b"),
    re.compile(r"\bsk-[A-Za-z0-9]{32,}\b"),
    re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b"),
    re.compile(r"\bxox[abpr]-[A-Za-z0-9-]{10,}\b"),
]
GENERATED_PUBLIC_PATHS = [
    "knowledge/PUBLIC_COVERAGE_REGISTRY.json",
    "reports/g0.4/PUBLIC_DELIVERY_REPORT.md",
    "REVIEW.md",
    "CHANGELOG.md",
    "VERSION.txt",
]
PUBLIC_WHITELIST = sorted(CORE_FILES + EVIDENCE_FILES + GENERATED_PUBLIC_PATHS)
AUDIT_CANDIDATE_DIRS = {
    "docs", "game", "backend", "tools", "tests", "contracts",
    "knowledge", "experiments", "observations", "reports", "baseline",
}


def exclusion_reason(path: str) -> str:
    if path == "knowledge/source_catalog.json":
        return "内部源码登记，按公开边界不发布"
    if path.startswith("knowledge/"):
        return "内部工程知识或个人认知账本，不公开"
    if path.startswith("experiments/"):
        return "真实组件实验现场，含内部参考工程内容，不公开"
    if path.startswith("observations/"):
        return "历史回放数据，仅本地启动验证与回放使用"
    if path.startswith("baseline/"):
        return "本机构建基线（含本机工具链路径），不公开"
    if path.startswith("reports/") and not path.startswith("reports/g0.4/"):
        return "历史阶段证据，超出当前 G0.4 评审范围"
    if path.startswith("reports/g0.4/"):
        return "内部证据（含内部路径、完整录像或未脱敏内容），不公开"
    if path in {"package-lock.json", "requirements.txt", "AGENTS.md", ".gitignore"}:
        return "工程配置或治理规则，评审不需要"
    if path in {"tools/build_public_review.py", "tools/publish_public_pages.py", "tools/verify_public_pages.py"}:
        return "公开发布流水线脚本，评审不需要"
    if path == "docs/PUBLIC_DEPLOYMENT.md":
        return "本地操作手册，评审不需要"
    return "未登记公开用途"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def read_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def encoded_url(base: str, kind: str, path: str) -> str:
    return f"{base}/{kind}/{'/'.join(quote(part, safe='') for part in path.split('/'))}"


def check_public_text(path: str, data: bytes) -> None:
    text = data.decode("utf-8")
    for pattern in FORBIDDEN_PATTERNS:
        if pattern.search(text):
            raise ValueError(f"Public content policy blocked {path}: {pattern.pattern}")


def sanitize_charter(data: bytes) -> bytes:
    text = data.decode("utf-8").replace("\r\n", "\n")
    replacement = (
        "### 6.2 公开版资料边界\n\n"
        "本公开副本移除了内部仓库绝对路径、内部源码文件登记和原生协议源文件清单。"
        "完整资料边界只在授权开发环境中维护；公开评审仅使用本快照 manifest.json 列出的白名单文件。\n\n"
    )
    rendered, count = re.subn(r"^### 6\.2 当前指定资料边界\n.*?(?=^### 6\.3 )", replacement, text, flags=re.DOTALL | re.MULTILINE)
    if count != 1:
        raise ValueError("PRODUCT_CHARTER public boundary section was not found exactly once")
    return rendered.encode("utf-8")


def public_coverage() -> bytes:
    source = read_json(ROOT / "knowledge/source_catalog.json")
    records = []
    for record in source["knowledge"]:
        records.append({
            "knowledge_id": record["knowledge_id"],
            "title": record["title"],
            "business_summary": record["business_summary"],
            "model_evidence": record["model_evidence"],
            "source_evidence": {
                "evidence_class": "static_source_inspection",
                "summary": "内部源码证据已登记但不公开；公开快照不据此声称真实组件或生产系统已运行。",
            },
            "unknowns": record["unknowns"],
            "source_records_withheld": len(record.get("sources", [])),
            "personal_coverage": {"state": "not_assessed_by_player", "ai_may_not_set": True},
        })
    return (json.dumps({"schema_version": "ctp_world.public-coverage-registry.v1", "records": records}, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def render_template(text: str, values: dict[str, str]) -> str:
    for key, value in values.items():
        text = text.replace("{{" + key + "}}", value)
    unresolved = sorted(set(re.findall(r"\{\{([A-Z0-9_]+)\}\}", text)))
    if unresolved:
        raise ValueError(f"Unresolved public template values: {unresolved}")
    return text


def render_text_reader(path: str, raw: bytes, home_url: str = "/index.html") -> bytes:
    """Render escaped UTF-8 text as HTML so hosting cannot lose its charset."""
    text = raw.decode("utf-8")
    document = f'''<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{html.escape(path)} · CTP World</title>
<style>body{{margin:0;background:#f7f8fa;color:#18202b;font:14px/1.65 system-ui,sans-serif}}nav{{position:sticky;top:0;padding:12px 20px;background:#fff;border-bottom:1px solid #d9dee7}}nav a{{color:#175da0}}main{{max-width:1200px;margin:auto;padding:20px}}h1{{font-size:18px;overflow-wrap:anywhere}}p{{color:#536174}}pre{{margin:0;padding:20px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;background:#fff;border:1px solid #d9dee7;border-radius:8px;font:13px/1.6 ui-monospace,Consolas,monospace}}</style>
</head><body><nav><a href="{html.escape(home_url, quote=True)}">← 返回 CTP World 文件目录</a></nav>
<main><h1>{html.escape(path)}</h1><p>UTF-8 只读文本；原始字节请使用文件目录中的“下载原文件”。</p>
<pre>{html.escape(text)}</pre></main></body></html>'''
    return document.encode("utf-8")


def legacy_text_alias(raw: bytes) -> bytes:
    """Keep old text/plain URLs readable when the host omits charset."""
    return b"\xef\xbb\xbf" + raw


def report_summary(report: dict) -> tuple[int, int]:
    checks = report.get("checks", [])
    return sum(1 for item in checks if item.get("passed")), len(checks)


def main() -> None:
    parser = argparse.ArgumentParser(description="Build a whitelisted public review snapshot and matching game metadata.")
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--game-dist", type=Path)
    parser.add_argument("--game-output-dir", type=Path)
    parser.add_argument("--release-id")
    parser.add_argument("--published-at")
    parser.add_argument("--file-base-url", default=DEFAULT_FILE_BASE_URL)
    parser.add_argument("--game-base-url", default=DEFAULT_GAME_BASE_URL)
    args = parser.parse_args()
    file_base = args.file_base_url.rstrip("/")
    game_base = args.game_base_url.rstrip("/")
    if bool(args.game_output_dir) != bool(args.game_dist):
        parser.error("--game-dist and --game-output-dir must be provided together")

    published_at = args.published_at or utc_now()
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    dirty = bool(subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT, text=True).strip())
    release_id = args.release_id or f"g04-{published_at.replace('-', '').replace(':', '').replace('.', '')}-{commit[:10]}"
    if not re.fullmatch(r"[A-Za-z0-9._-]+", release_id):
        parser.error("release ID may contain only letters, digits, dot, underscore and hyphen")

    public_dir = args.output_dir.resolve() / "public"
    if args.output_dir.resolve().exists() and any(args.output_dir.resolve().iterdir()):
        raise ValueError("output directory must be empty")
    public_dir.mkdir(parents=True, exist_ok=True)
    entries: list[dict] = []
    paths: set[str] = set()

    evidence_times = {
        "reports/g0.4/world_acceptance.json": read_json(ROOT / "reports/g0.4/world_acceptance.json").get("generated_at"),
        "reports/g0.4/business_acceptance.json": read_json(ROOT / "reports/g0.4/business_acceptance.json").get("generated_at"),
    }
    public_capture = read_json(ROOT / "reports/g0.4/public-business-loop.json")
    for path in EVIDENCE_FILES[2:]:
        evidence_times[path] = public_capture.get("generated_at")
    for name, report_path in (
        ("world acceptance", ROOT / "reports/g0.4/world_acceptance.json"),
        ("business acceptance", ROOT / "reports/g0.4/business_acceptance.json"),
        ("public capture", ROOT / "reports/g0.4/public-business-loop.json"),
    ):
        if read_json(report_path).get("result") != "passed":
            raise ValueError(f"Refusing to publish failed {name}")

    def add_file(path: str, *, data: bytes | None = None, role: str = "core", sanitized: bool = False, root_copy: bool = False) -> None:
        pure = PurePosixPath(path)
        if pure.is_absolute() or ".." in pure.parts or path in paths:
            raise ValueError(f"Invalid or duplicate public path: {path}")
        if any(pattern.search(path) for pattern in FORBIDDEN_PATTERNS):
            raise ValueError(f"Public path policy blocked {path}")
        paths.add(path)
        raw = (ROOT / path).read_bytes() if data is None else data
        is_text = pure.suffix.lower() in TEXT_SUFFIXES
        if is_text:
            check_public_text(path, raw)
        is_html = pure.suffix.lower() in {".html", ".htm"}
        stored = path + (".download" if is_html else "")
        original_path = public_dir / "files" / Path(*stored.split("/"))
        original_path.parent.mkdir(parents=True, exist_ok=True)
        original_path.write_bytes(raw)
        download_url = encoded_url(file_base, "files", stored)
        read_url = None
        legacy_read_url = None
        if is_text:
            read_path = public_dir / "read" / Path(*(path + ".html").split("/"))
            read_path.parent.mkdir(parents=True, exist_ok=True)
            read_path.write_bytes(render_text_reader(path, raw, home_url=f"{file_base}/index.html"))
            read_url = encoded_url(file_base, "read", path + ".html")

            # Older releases linked these aliases. A BOM lets browsers detect
            # UTF-8 even when the static host returns text/plain without charset.
            legacy_path = public_dir / "read" / Path(*(path + ".txt").split("/"))
            legacy_path.parent.mkdir(parents=True, exist_ok=True)
            legacy_path.write_bytes(legacy_text_alias(raw))
            legacy_read_url = encoded_url(file_base, "read", path + ".txt")
        actual_url = read_url if is_text else download_url
        if root_copy:
            root_path = public_dir / Path(*path.split("/"))
            root_path.parent.mkdir(parents=True, exist_ok=True)
            root_path.write_bytes(legacy_text_alias(raw) if is_text else raw)
            actual_url = read_url or f"{file_base}/{'/'.join(quote(part, safe='') for part in path.split('/'))}"
        entry = {
            "path": path,
            "size_bytes": str(len(raw)),
            "sha256": sha256(raw),
            "hash_algorithm": "SHA-256",
            "url": actual_url,
            "read_url": read_url,
            "legacy_read_url": legacy_read_url,
            "download_url": download_url,
            "content_kind": "text" if is_text else "binary-or-media",
            "role": role,
            "release_id": release_id,
            "version": "G0.4",
            "sanitized": sanitized,
        }
        if role == "evidence":
            entry["evidence_generated_at"] = evidence_times.get(path)
            entry["execution_class"] = "simulation_model"
            entry["validation_method"] = EVIDENCE_METHODS[path]
        entries.append(entry)

    for path in CORE_FILES:
        source_path = ROOT / path
        if not source_path.is_file():
            raise FileNotFoundError(source_path)
        add_file(path, data=sanitize_charter(source_path.read_bytes()) if path == "docs/PRODUCT_CHARTER.md" else None, sanitized=path == "docs/PRODUCT_CHARTER.md")
    add_file("knowledge/PUBLIC_COVERAGE_REGISTRY.json", data=public_coverage(), role="knowledge", sanitized=True)
    for path in EVIDENCE_FILES:
        add_file(path, role="evidence")

    source_snapshot = hashlib.sha256()
    for entry in sorted((item for item in entries if item["role"] == "core"), key=lambda item: item["path"]):
        source_snapshot.update(f"{entry['path']}\0{entry['sha256']}\n".encode("utf-8"))
    source_snapshot_sha256 = source_snapshot.hexdigest()

    business = read_json(ROOT / "reports/g0.4/business_acceptance.json")
    world = read_json(ROOT / "reports/g0.4/world_acceptance.json")
    business_passed, business_total = report_summary(business)
    world_passed, world_total = report_summary(world)
    values = {
        "RELEASE_ID": release_id,
        "PUBLISHED_AT": published_at,
        "GIT_COMMIT": commit,
        "GIT_DIRTY": str(dirty).lower(),
        "SOURCE_SNAPSHOT_SHA256": source_snapshot_sha256,
        "FILE_BASE_URL": file_base,
        "GAME_BASE_URL": game_base,
        "BUSINESS_RESULT": str(business.get("result")),
        "BUSINESS_PASSED": str(business_passed),
        "BUSINESS_TOTAL": str(business_total),
        "BUSINESS_GENERATED_AT": str(business.get("generated_at")),
        "WORLD_RESULT": str(world.get("result")),
        "WORLD_PASSED": str(world_passed),
        "WORLD_TOTAL": str(world_total),
        "WORLD_GENERATED_AT": str(world.get("generated_at")),
        "PUBLIC_CAPTURE_RESULT": str(public_capture.get("result")),
        "PUBLIC_CAPTURE_GENERATED_AT": str(public_capture.get("generated_at")),
    }
    add_file("reports/g0.4/PUBLIC_DELIVERY_REPORT.md", data=render_template((ROOT / "reports/g0.4/PUBLIC_DELIVERY_REPORT.md").read_text(encoding="utf-8"), values).encode("utf-8"), role="report")
    add_file("REVIEW.md", data=render_template((ROOT / "REVIEW.md").read_text(encoding="utf-8"), values).encode("utf-8"), role="review", root_copy=True)
    add_file("CHANGELOG.md", data=render_template((ROOT / "CHANGELOG.md").read_text(encoding="utf-8"), values).encode("utf-8"), role="metadata", root_copy=True)
    version_text = "\n".join([
        "product=CTP World",
        "version=G0.4",
        "package_version=0.4.0",
        f"release_id={release_id}",
        f"published_at={published_at}",
        f"git_commit={commit}",
        f"git_worktree_dirty={str(dirty).lower()}",
        f"source_snapshot_sha256={source_snapshot_sha256}",
        f"static_index_url={file_base}/review/INDEX.html",
        f"manifest_url={file_base}/manifest.json",
        f"review_url={file_base}/REVIEW.md",
        f"game_url={game_base}/",
        f"game_version_url={game_base}/VERSION.txt",
        "evidence_binding=manifest.json records immutable evidence SHA-256 and original generated_at",
        "human_playtest=not_judged_by_automation",
        "",
    ]).encode("utf-8")
    add_file("VERSION.txt", data=version_text, role="metadata", root_copy=True)

    entries.sort(key=lambda item: item["path"])
    groups: dict[str, list[dict]] = defaultdict(list)
    for entry in entries:
        groups[str(PurePosixPath(entry["path"]).parent) if "/" in entry["path"] else ""] .append(entry)

    def page(dynamic: bool) -> str:
        sections = []
        for directory, items in sorted(groups.items()):
            rows = []
            for entry in items:
                target = entry["read_url"] or entry["download_url"]
                read_action = f'<a href="{html.escape(entry["read_url"], quote=True)}">在线阅读（UTF-8 HTML）</a>' if entry["read_url"] else ""
                rows.append(
                    f'<tr><td><a class="file-path" href="{html.escape(target, quote=True)}">{html.escape(entry["path"])}</a></td>'
                    f'<td>{html.escape(entry["size_bytes"])} B</td><td class="sha">{entry["sha256"]}</td>'
                    f'<td class="actions">{read_action}<a href="{html.escape(entry["download_url"], quote=True)}" download>下载原文件</a></td></tr>'
                )
            sections.append(f'<section><h2>{html.escape(directory or "(根目录)")}</h2><table><thead><tr><th>文件路径</th><th>大小</th><th>SHA-256</th><th>操作</th></tr></thead><tbody>{"".join(rows)}</tbody></table></section>')
        filter_ui = '<p><input id="filter" type="search" placeholder="过滤路径或 SHA-256" style="width:100%;padding:10px;background:#111b31;color:#e7ecf6;border:1px solid #314263"></p>' if dynamic else ""
        script = '''<script>const filter=document.getElementById("filter");const rows=[...document.querySelectorAll("tbody tr")];filter.addEventListener("input",()=>{const q=filter.value.toLowerCase();for(const row of rows)row.hidden=!row.textContent.toLowerCase().includes(q);});</script>''' if dynamic else ""
        mode_link = f'{file_base}/review/INDEX.html' if dynamic else f'{file_base}/index.html'
        mode_text = "静态 INDEX" if dynamic else "动态过滤页面"
        return f'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CTP World G0.4 · 在线评审</title><style>:root{{color-scheme:dark;--bg:#0b1020;--panel:#121a2e;--line:#26334f;--text:#e7ecf6;--muted:#a7b5ce;--accent:#8bb7ff}}*{{box-sizing:border-box}}body{{margin:0;background:var(--bg);color:var(--text);font:14px/1.6 system-ui,sans-serif}}main{{max-width:1500px;margin:auto;padding:32px 22px 60px}}h1{{margin-bottom:6px}}h2{{margin-top:30px;font-size:18px;word-break:break-all}}p,td{{color:var(--muted)}}a{{color:var(--accent)}}nav{{display:flex;gap:16px;flex-wrap:wrap;margin:18px 0}}.release{{padding:12px;background:var(--panel);border-left:3px solid var(--accent);word-break:break-all}}table{{width:100%;border-collapse:collapse;background:var(--panel)}}th,td{{padding:8px 10px;border:1px solid var(--line);text-align:left;vertical-align:top}}th{{color:var(--text)}}td:first-child{{width:34%;word-break:break-all}}td.sha{{font:11px monospace;word-break:break-all}}td.actions{{white-space:nowrap}}td.actions a{{margin-right:12px}}@media(max-width:800px){{td.sha{{display:none}}th:nth-child(3){{display:none}}td.actions{{white-space:normal}}}}</style></head><body><main><h1>CTP World G0.4 · 在线评审</h1><p>白名单公开快照；所有文件路径、SHA-256、阅读和下载地址均已在初始 HTML 中，无需 JavaScript。</p><div class="release">发布 ID：{html.escape(release_id)}<br>版本：G0.4 / 0.4.0<br>Git commit：{commit}（dirty={str(dirty).lower()}）<br>发布时间：{published_at}</div><nav><a href="{file_base}/VERSION.txt">VERSION.txt</a><a href="{file_base}/manifest.json">manifest.json</a><a href="{file_base}/read/REVIEW.md.html">REVIEW.md</a><a href="{file_base}/read/CHANGELOG.md.html">CHANGELOG.md</a><a href="{file_base}/file-list.txt">file-list.txt</a><a href="{file_base}/PUBLIC_AUDIT.json">PUBLIC_AUDIT.json</a><a href="{game_base}/">在线游戏</a><a href="{game_base}/VERSION.txt">游戏版本</a><a href="{mode_link}">{mode_text}</a></nav>{filter_ui}{''.join(sections)}<p>自动化证据不等于真人试玩；G0.4 真人结论尚未产生。公开快照不包含企业内部源码、内部源码登记、个人认知账本或本地执行接口。</p></main></body>{script}</html>'''

    dynamic_page = page(True).encode("utf-8")
    static_page = page(False).encode("utf-8")
    check_public_text("index.html", dynamic_page)
    check_public_text("review/INDEX.html", static_page)
    (public_dir / "index.html").write_bytes(dynamic_page)
    (public_dir / "review").mkdir()
    (public_dir / "review" / "INDEX.html").write_bytes(static_page)
    list_lines = [
        "CTP World G0.4 public review snapshot",
        f"release_id={release_id}",
        f"published_at={published_at}",
        "Columns: path<TAB>size_bytes<TAB>sha256<TAB>actual_url<TAB>read_url<TAB>download_url",
    ]
    list_lines.extend(f'{entry["path"]}\t{entry["size_bytes"]}\t{entry["sha256"]}\t{entry["url"]}\t{entry["read_url"] or "-"}\t{entry["download_url"]}' for entry in entries)
    list_bytes = ("\n".join(list_lines) + "\n").encode("utf-8")
    check_public_text("file-list.txt", list_bytes)
    (public_dir / "file-list.txt").write_bytes(list_bytes)
    manifest = {
        "schema_version": "ctp_world.public-review-manifest.v1",
        "release_id": release_id,
        "version": "G0.4",
        "package_version": "0.4.0",
        "published_at": published_at,
        "git_commit": commit,
        "git_worktree_dirty": dirty,
        "source_snapshot_sha256": source_snapshot_sha256,
        "hash_algorithm": "SHA-256",
        "static_index_url": f"{file_base}/review/INDEX.html",
        "dynamic_browser_url": f"{file_base}/index.html",
        "version_url": f"{file_base}/VERSION.txt",
        "review_url": f"{file_base}/REVIEW.md",
        "changelog_url": f"{file_base}/CHANGELOG.md",
        "audit_url": f"{file_base}/PUBLIC_AUDIT.json",
        "game_url": f"{game_base}/",
        "game_version_url": f"{game_base}/VERSION.txt",
        "human_playtest": "not_judged_by_automation",
        "evidence_binding": "Evidence bytes are immutable; this release binds their original generated_at and SHA-256 without rewriting history.",
        "file_count": len(entries),
        "total_size_bytes": str(sum(int(entry["size_bytes"]) for entry in entries)),
        "files": entries,
    }
    manifest_bytes = (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    check_public_text("manifest.json", manifest_bytes)
    (public_dir / "manifest.json").write_bytes(manifest_bytes)

    tracked = subprocess.check_output(["git", "ls-files"], cwd=ROOT, text=True).splitlines()
    candidates = []
    for raw_path in tracked:
        path = raw_path.strip()
        if not path:
            continue
        if "/" not in path or path.split("/", 1)[0] in AUDIT_CANDIDATE_DIRS:
            candidates.append(path)
    excluded_entries = []
    redacted_internal = 0
    for path in sorted(set(candidates) - paths):
        if any(pattern.search(path) for pattern in FORBIDDEN_PATTERNS):
            redacted_internal += 1
            continue
        excluded_entries.append({"path": path, "reason": exclusion_reason(path)})
    audit = {
        "schema_version": "ctp_world.public-completeness-audit.v1",
        "release_id": release_id,
        "published_at": published_at,
        "git_commit": commit,
        "git_worktree_dirty": dirty,
        "included_count": len(paths),
        "included_paths": sorted(paths),
        "excluded_count": len(excluded_entries),
        "excluded": excluded_entries,
        "redacted_internal_count": redacted_internal,
        "note": "excluded 列出 Git 跟踪但未进入本次公开快照的候选文件及排除原因；含内部特征的路径仅以计数保留。",
    }
    audit_bytes = (json.dumps(audit, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    check_public_text("PUBLIC_AUDIT.json", audit_bytes)
    (public_dir / "PUBLIC_AUDIT.json").write_bytes(audit_bytes)

    if args.game_output_dir:
        game_public = args.game_output_dir.resolve() / "public"
        if args.game_output_dir.resolve().exists() and any(args.game_output_dir.resolve().iterdir()):
            raise ValueError("game output directory must be empty")
        shutil.copytree(args.game_dist.resolve(), game_public)
        if not (game_public / "index.html").is_file():
            raise ValueError("game dist has no index.html")
        (game_public / "VERSION.txt").write_bytes(version_text)

    print(json.dumps({
        "ok": True,
        "release_id": release_id,
        "published_at": published_at,
        "git_commit": commit,
        "git_worktree_dirty": dirty,
        "source_snapshot_sha256": source_snapshot_sha256,
        "payload_files": len(entries),
        "public_dir": str(public_dir),
        "game_public_dir": str(args.game_output_dir.resolve() / "public") if args.game_output_dir else None,
        "business_checks": f"{business_passed}/{business_total}",
        "world_checks": f"{world_passed}/{world_total}",
        "audit_excluded": len(excluded_entries),
        "audit_redacted_internal": redacted_internal,
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
