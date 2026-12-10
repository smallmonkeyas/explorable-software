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
import sys
import zipfile
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "tools"))
from source_service import SourceService
from project_atlas import load_and_project as load_and_project_atlas
from public_evidence_sanitizer import PublicEvidenceError, inspect_public_json, registered_source_texts, sanitize_public_report

DEFAULT_FILE_BASE_URL = "https://smallmonkeyas.github.io/explorable-software"
DEFAULT_GAME_BASE_URL = f"{DEFAULT_FILE_BASE_URL}/play"
TEXT_SUFFIXES = {".md", ".txt", ".json", ".jsonl", ".js", ".mjs", ".css", ".html", ".py", ".yaml", ".yml", ".csv", ".xml"}
PUBLIC_VERSION = "G0.6-B2"
PACKAGE_VERSION = "0.6.0"
RELEASE_PREFIX = "g06b2"
BASELINE_RELEASE_ID = "g05ca-20261203T150428938Z-605fd887ca"
BASELINE_SOURCE_COMMIT = "605fd887caa68ec5b390855c5bf17df6eaf38090"
BASELINE_SOURCE_SNAPSHOT_SHA256 = "d9540754fd2088830882dae7f7ab0ef6551b370596308fcf4b790daee4a07676"
CORE_FILES = [
    "README.md",
    "package.json",
    "vite.config.js",
    "index.html",
    "docs/PRODUCT_CHARTER.md",
    "docs/GENESIS_GAME_DESIGN.md",
    "docs/G04_PRODUCT_CORRECTION.md",
    "docs/G05_VERTICAL_SLICE_DESIGN.md",
    "docs/G05C_ATLAS_REUSE_AND_SESSION_DESIGN.md",
    "docs/AURORA_VERTICAL_SLICE.md",
    "game/main.js",
    "game/aurora_model.js",
    "game/aurora_characters.js",
    "game/aurora_navigation.js",
    "game/aurora_scene.js",
    "game/aurora_ui.js",
    "game/guest_tool_model.js",
    "game/guest_tool_scheduler.js",
    "game/business_ui.js",
    "game/business_model.js",
    "game/rover_model.js",
    "game/rover_frame_renderer.js",
    "game/rover_ui.js",
    "game/world_worker.js",
    "game/source_ui.js",
    "game/software_world_model.js",
    "game/software_world_ui.js",
    "game/input_research_model.js",
    "game/input_research_store.js",
    "game/input_research_ui.js",
    "game/project_atlas_ui.js",
    "game/project_atlas.json",
    "game/g05b_input_archive.json",
    "game/g05b1_coverage.json",
    "game/runtime_coverage.json",
    "game/ui.js",
    "game/styles.css",
    "spikes/g05-remote-frame/index.html",
    "spikes/g05-remote-frame/spike.js",
    "spikes/g05-remote-frame/worker.js",
    "backend/server.py",
    "backend/protocol_service.py",
    "backend/source_service.py",
    "tools/test_business_model.mjs",
    "tools/test_g04_world.mjs",
    "tools/test_g05_spike.mjs",
    "tools/test_rover_model.mjs",
    "tools/test_g05_world.mjs",
    "tools/test_g05b_model_risks.mjs",
    "tools/test_g05b_browser_risks.mjs",
    "tools/test_g05b1_software_model.mjs",
    "tools/test_g05b1_browser.mjs",
    "tools/test_g05b2_space_model.mjs",
    "tools/test_g05b2_space_browser.mjs",
    "tools/test_g05b2_input_research_model.mjs",
    "tools/test_g05b2_input_research_store.mjs",
    "tools/test_g05b2_input_research_browser.mjs",
    "tools/test_g05c_atlas_browser.mjs",
    "tools/test_aurora_model.mjs",
    "tools/test_guest_tool_scheduler.mjs",
    "tools/test_aurora_startup.mjs",
    "tools/test_aurora_world.mjs",
    "tools/test_aurora_browser.mjs",
    "tools/test_aurora_navigation.mjs",
    "tools/test_aurora_mobile.mjs",
    "tools/project_runtime_coverage.py",
    "tools/project_g05b1_coverage.py",
    "tools/project_atlas.py",
    "tools/capture_public_review.mjs",
    "tests/test_public_review.py",
    "tests/test_project_atlas.py",
]
EVIDENCE_FILES = [
    "reports/g0.5/spike/spike_acceptance.json",
    "reports/g0.5/rover_model.json",
    "reports/g0.5/world_acceptance.json",
    "reports/g0.5/public-expedition.json",
    "reports/g0.5/public-expedition-entry.png",
    "reports/g0.5/public-expedition-finding.png",
    "reports/g0.5/public-static-source.png",
    "reports/g0.5/public-expedition.webm",
    "reports/g0.5b/model_risks_after.json",
    "reports/g0.5b/browser_risks_g05b1.json",
    "reports/g0.5b/worker_capacity_g05b1.json",
    "reports/g0.5b1/software_model.json",
    "reports/g0.5b1/browser_path.json",
    "reports/g0.5b1/browser_path_public.json",
    "reports/g0.5b1/python_regression.json",
    "reports/g0.5b1/ide_navigation.json",
    "reports/g0.5b2/space_model.json",
    "reports/g0.5b2/space_browser.json",
    "reports/g0.5b2/space_browser_public.json",
    "reports/g0.5b2/input_research_model.json",
    "reports/g0.5b2/input_research_store.json",
    "reports/g0.5b2/input_research_browser.json",
    "reports/g0.5b2/input_research_browser_public.json",
    "reports/g0.5b2/input_research_video_playback.json",
    "reports/g0.5b2/input-research-results-public.png",
    "reports/g0.5b2/input-research-small-public.png",
    "reports/g0.5b2/input-research-browser-public.webm",
    "reports/g0.5b2/rover-entry-public.png",
    "reports/g0.5b2/space-following-public.png",
    "reports/g0.5b2/space-source-selected-public.png",
    "reports/g0.5c/atlas_browser.json",
    "reports/g0.5c/atlas_browser_public.json",
    "reports/g0.5c/atlas_video_playback.json",
    "reports/g0.5c/atlas-ready-public.png",
    "reports/g0.5c/atlas-source-public.png",
    "reports/g0.5c/atlas-small-public.png",
    "reports/g0.5c/atlas-browser-public.webm",
    "reports/aurora/model.json",
    "reports/aurora/scheduler.json",
    "reports/aurora/startup.json",
    "reports/aurora/startup-webgl-disabled.png",
    "reports/aurora/startup-worker-error.png",
    "reports/aurora/startup-worker-timeout.png",
    "reports/aurora/startup-player-resource-failure.png",
    "reports/aurora/navigation.json",
    "reports/aurora/world.json",
    "reports/aurora/mobile.json",
    "reports/aurora/browser.json",
    "reports/aurora/browser_public.json",
    "reports/aurora/browser-public.webm",
    "reports/aurora/aurora-entry-public.png",
    "reports/aurora/aurora-research-public.png",
    "reports/aurora/aurora-created-public.png",
    "reports/aurora/aurora-holding-public.png",
    "reports/g0.4/world_acceptance.json",
    "reports/g0.4/business_acceptance.json",
]
SOURCE_BOUND_EVIDENCE_FILES = [
    "reports/g0.5/spike/spike_acceptance.json",
    "reports/g0.5/rover_model.json",
    "reports/g0.5/world_acceptance.json",
    "reports/g0.5b/model_risks_after.json",
    "reports/g0.5b/browser_risks_g05b1.json",
    "reports/g0.5b/worker_capacity_g05b1.json",
    "reports/g0.5b1/software_model.json",
    "reports/g0.5b1/browser_path.json",
    "reports/g0.5b1/browser_path_public.json",
    "reports/g0.5b1/python_regression.json",
    "reports/g0.5b2/space_model.json",
    "reports/g0.5b2/space_browser.json",
    "reports/g0.5b2/space_browser_public.json",
    "reports/g0.5b2/input_research_model.json",
    "reports/g0.5b2/input_research_store.json",
    "reports/g0.5b2/input_research_browser.json",
    "reports/g0.5b2/input_research_browser_public.json",
    "reports/g0.5b2/input_research_video_playback.json",
    "reports/g0.5c/atlas_browser.json",
    "reports/g0.5c/atlas_browser_public.json",
    "reports/g0.5c/atlas_video_playback.json",
    "reports/aurora/model.json",
    "reports/aurora/scheduler.json",
    "reports/aurora/startup.json",
    "reports/aurora/navigation.json",
    "reports/aurora/world.json",
    "reports/aurora/mobile.json",
    "reports/aurora/browser.json",
    "reports/aurora/browser_public.json",
]
EVIDENCE_METHODS = {
    "reports/g0.5/spike/spike_acceptance.json": "browser_automation_remote_image_bitmap_spike",
    "reports/g0.5/rover_model.json": "deterministic_rover_model_regression",
    "reports/g0.5/world_acceptance.json": "browser_automation_delivered_frames_navigation_persistence_and_decode",
    "reports/g0.5/public-expedition.json": "public_static_browser_capture_and_causal_event_assertions",
    "reports/g0.5/public-expedition-entry.png": "public_static_browser_screenshot",
    "reports/g0.5/public-expedition-finding.png": "public_static_browser_screenshot",
    "reports/g0.5/public-static-source.png": "public_static_redacted_knowledge_screenshot",
    "reports/g0.5/public-expedition.webm": "public_static_browser_recording_with_decode_check",
    "reports/g0.5b/model_risks_after.json": "deterministic_rover_model_risk_regression",
    "reports/g0.5b/browser_risks_g05b1.json": "browser_visibility_input_trace_and_real_worker_regression",
    "reports/g0.5b/worker_capacity_g05b1.json": "isolated_real_worker_capacity_recovery_contract",
    "reports/g0.5b1/software_model.json": "same_operation_software_exploration_model_regression",
    "reports/g0.5b1/browser_path.json": "local_same_operation_complete_player_path",
    "reports/g0.5b1/browser_path_public.json": "public_static_complete_player_path_with_zero_internal_api",
    "reports/g0.5b1/python_regression.json": "complete_local_python_unittest_discovery",
    "reports/g0.5b1/ide_navigation.json": "local_vscode_protocol_and_goto_interaction_with_visual_line_limit",
    "reports/g0.5b2/space_model.json": "operation_bound_spatial_projection_measured_protocol_layout_and_shared_causality_regression",
    "reports/g0.5b2/space_browser.json": "local_space_protocol_workbench_visual_cargo_migration_real_component_rerun_and_layout_rejection_path",
    "reports/g0.5b2/space_browser_public.json": "public_static_space_protocol_workbench_archive_and_model_path_with_zero_internal_api",
    "reports/g0.5b2/input_research_model.json": "deterministic_dual_strategy_input_hypothesis_trajectory_regression",
    "reports/g0.5b2/input_research_store.json": "player_gesture_bound_research_record_persistence_and_failure_regression",
    "reports/g0.5b2/input_research_browser.json": "local_real_keyboard_dual_world_counterexample_rerun_storage_recovery_and_source_path",
    "reports/g0.5b2/input_research_browser_public.json": "public_static_real_keyboard_research_and_persistence_path_with_zero_internal_api",
    "reports/g0.5b2/input_research_video_playback.json": "actual_webm_decode_frame_count_and_playback_to_ended_with_sampled_visual_review",
    "reports/g0.5b2/input-research-results-public.png": "visually_inspected_public_static_computed_counterexample_screenshot",
    "reports/g0.5b2/input-research-small-public.png": "visually_inspected_public_static_700x640_research_layout_screenshot",
    "reports/g0.5b2/input-research-browser-public.webm": "public_static_real_browser_recording_decoded_and_played_to_ended",
    "reports/g0.5b2/rover-entry-public.png": "visually_inspected_public_static_direct_operation_entry_screenshot",
    "reports/g0.5b2/space-following-public.png": "visually_inspected_public_static_real_camera_message_follow_screenshot",
    "reports/g0.5b2/space-source-selected-public.png": "visually_inspected_public_static_raycast_source_entity_selection_screenshot",
    "reports/g0.5c/atlas_browser.json": "local_atlas_dynamic_loading_keyboard_world_frame_source_and_focus_regression",
    "reports/g0.5c/atlas_browser_public.json": "public_static_atlas_complete_path_with_zero_internal_api_and_real_component_calls",
    "reports/g0.5c/atlas_video_playback.json": "actual_atlas_webm_decode_frame_count_and_playback_to_ended",
    "reports/g0.5c/atlas-ready-public.png": "visually_inspected_public_atlas_regions_denominators_and_kwp_screenshot",
    "reports/g0.5c/atlas-source-public.png": "visually_inspected_public_atlas_redacted_source_navigator_screenshot",
    "reports/g0.5c/atlas-small-public.png": "visually_inspected_public_atlas_700x640_layout_screenshot",
    "reports/g0.5c/atlas-browser-public.webm": "public_static_atlas_browser_recording_decoded_and_played_to_ended",
    "reports/aurora/model.json": "deterministic_aurora_life_npc_research_creation_restore_and_public_identity_boundary_regression",
    "reports/aurora/scheduler.json": "deterministic_guest_tool_scheduler_dedup_resource_capacity_cancellation_restore_and_terminal_identity_regression",
    "reports/aurora/startup.json": "real_edge_webgl_worker_resource_fault_matrix_with_save_and_input_guards",
    "reports/aurora/startup-webgl-disabled.png": "real_edge_webgl_disabled_startup_failure_screenshot",
    "reports/aurora/startup-worker-error.png": "real_edge_injected_worker_startup_failure_screenshot",
    "reports/aurora/startup-worker-timeout.png": "real_edge_bounded_worker_timeout_failure_screenshot",
    "reports/aurora/startup-player-resource-failure.png": "real_edge_player_resource_failure_degraded_world_screenshot",
    "reports/aurora/navigation.json": "deterministic_aurora_walkability_collision_replanning_and_facility_approach_regression",
    "reports/aurora/world.json": "real_module_worker_aurora_shared_tick_research_creation_transport_and_rover_boundary_contract",
    "reports/aurora/mobile.json": "mobile_browser_touch_simulation_dynamic_encounter_layout_asset_cache_and_software_rendering_not_real_device",
    "reports/aurora/browser.json": "local_aurora_complete_life_research_creation_source_navigation_restore_and_video_playback_path",
    "reports/aurora/browser_public.json": "public_static_aurora_complete_path_with_zero_internal_api_source_or_real_component_requests",
    "reports/aurora/browser-public.webm": "public_static_aurora_browser_recording_decoded_and_played_to_ended",
    "reports/aurora/aurora-entry-public.png": "visually_inspected_public_static_aurora_living_place_screenshot",
    "reports/aurora/aurora-research-public.png": "visually_inspected_public_static_aurora_computed_research_screenshot",
    "reports/aurora/aurora-created-public.png": "visually_inspected_public_static_aurora_creation_and_archived_page_screenshot",
    "reports/aurora/aurora-holding-public.png": "visually_inspected_public_static_aurora_production_holding_screenshot",
    "reports/g0.4/world_acceptance.json": "historical_experience_browser_regression",
    "reports/g0.4/business_acceptance.json": "historical_business_model_regression",
}
FORBIDDEN_PATTERNS = [
    re.compile(r"[A-Za-z]:[\\/]+prj[\\/]+item[\\/]+", re.IGNORECASE),
    re.compile(r"\b(?:cutt_vdi|cutt_gtk|ctp_client|ctp_sdk_core|ctp_agent|ctp_common|sdk_reform|ctp-engineering)\b", re.IGNORECASE),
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
    "reports/g0.5/PUBLIC_DELIVERY_REPORT.md",
    "REVIEW.md",
    "CHANGELOG.md",
    "VERSION.txt",
    "PUBLIC_CHANGE_INDEX.json",
]
PUBLIC_WHITELIST = sorted(CORE_FILES + EVIDENCE_FILES + GENERATED_PUBLIC_PATHS)
AUDIT_CANDIDATE_DIRS = {
    "docs", "game", "backend", "tools", "tests", "contracts",
    "knowledge", "experiments", "observations", "reports", "baseline",
}


def exclusion_reason(path: str) -> str:
    if path == "knowledge/source_catalog.json":
        return "内部源码登记，按公开边界不发布"
    if path == "tests/test_source_service.py":
        return "内部源码位置回归含工程身份，只公开完整套件的汇总证据"
    if path.startswith("knowledge/"):
        return "内部工程知识或个人认知账本，不公开"
    if path.startswith("experiments/"):
        return "真实组件实验现场，含内部参考工程内容，不公开"
    if path.startswith("observations/"):
        return "历史回放数据，仅本地启动验证与回放使用"
    if path.startswith("baseline/"):
        return "本机构建基线（含本机工具链路径），不公开"
    if path.startswith("reports/") and not path.startswith(("reports/g0.5/", "reports/g0.5c/", "reports/aurora/")):
        return "历史阶段证据，超出当前 G0.6-B2 公开评审范围"
    if path.startswith(("reports/g0.5/", "reports/g0.5c/", "reports/aurora/")):
        return "内部证据、诊断媒体或未脱敏内容，不公开"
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
    document_identities = registered_document_identities(read_json(ROOT / "knowledge/source_catalog.json"))
    if any(identity in text for identity in document_identities):
        raise ValueError(f"Public content policy blocked withheld V4.0 document identity in {path}")


def sanitize_charter(data: bytes) -> bytes:
    text = data.decode("utf-8").replace("\r\n", "\n")
    legacy_replacement = (
        "### 6.2 公开版资料边界\n\n"
        "本公开副本移除了内部仓库绝对路径、内部源码文件登记和原生协议源文件清单。"
        "完整资料边界只在授权开发环境中维护；公开评审仅使用本快照 manifest.json 列出的白名单文件。\n\n"
    )
    legacy_rendered, legacy_count = re.subn(
        r"^### 6\.2 当前指定资料边界\n.*?(?=^### 6\.3 )",
        legacy_replacement,
        text,
        flags=re.DOTALL | re.MULTILINE,
    )
    current_rendered, current_count = re.subn(
        r"^当前指定的本地资料范围如下（路径是既有用户指定配置，本文不声称已访问当前磁盘内容）：\n.*?(?=^公开内容须采用授权白名单及最小必要信息。)",
        "本公开副本移除了内部仓库绝对路径和本地资料清单。"
        "完整资料边界只在授权开发环境中维护；公开评审仅使用本快照 manifest.json 列出的白名单文件。"
        "不得把不同源码版本拼接为未经证实的生产端到端链路。\n\n",
        text,
        flags=re.DOTALL | re.MULTILINE,
    )
    if legacy_count + current_count != 1:
        raise ValueError("PRODUCT_CHARTER public boundary section was not found exactly once")
    return (legacy_rendered if legacy_count else current_rendered).encode("utf-8")


def sanitize_aurora_design(data: bytes) -> bytes:
    text = data.decode("utf-8").replace("\r\n", "\n")
    replacement = (
        "## 6. V4.0 跨文档审阅的公开摘要\n\n"
        "五份指定材料已在授权开发环境完成完整静态审阅。原始材料、运行时路径、ZIP/文档 SHA-256 和内部工程身份不进入公开副本。"
        "公开运行数据只保留 `complete_static_review`、`registeredDocumentCount=5` 与 `engineeringAcceptanceExecuted=false`。\n\n"
        "Aurora 仅以同一合成初始状态和虚拟时间线否定本场景下的朴素新 ID 重放安全主张，并提供精确副作用次数的工程反馈。"
        "这不证明 V4.0 设计正确，也不代表真实 Guest Tool Executor、生产 CTP、V01–V14 或专项工程验收已经执行。\n\n"
    )
    rendered, count = re.subn(r"^## 6\. V4\.0 跨文档审阅结论\n.*?(?=^## 7\. )", replacement, text, flags=re.DOTALL | re.MULTILINE)
    if count != 1:
        raise ValueError("Aurora V4.0 internal review section was not found exactly once")
    return rendered.encode("utf-8")


def sanitize_public_core(path: str, data: bytes) -> bytes:
    if path == "docs/PRODUCT_CHARTER.md":
        return sanitize_charter(data)
    if path == "docs/AURORA_VERTICAL_SLICE.md":
        return sanitize_aurora_design(data)
    return data


PUBLIC_ARCHIVE_FIELDS = (
    "schema_version", "capture_id", "captured_at", "evidence_class",
    "presentation", "status", "checks", "process", "evidence_flags",
    "layouts", "messages", "key_namespaces", "fixtures", "limitations",
)


def validate_browser_projections() -> None:
    """Internal archives may never become an implicit Vite data dependency."""
    for script in ("project_runtime_coverage.py", "project_g05b1_coverage.py"):
        subprocess.run(
            [sys.executable, str(ROOT / "tools" / script), "--check"],
            cwd=ROOT,
            check=True,
            capture_output=True,
            text=True,
        )
    internal = read_json(ROOT / "knowledge/g05b_input_experiment.json")
    public = read_json(ROOT / "game/g05b_input_archive.json")
    expected = {key: internal[key] for key in PUBLIC_ARCHIVE_FIELDS}
    if public != expected:
        raise ValueError("game/g05b_input_archive.json is stale or exceeds its public DTO")
    for forbidden_key in ("source_files", "artifact_sha256", "repo_root", "relative_path"):
        if forbidden_key in public:
            raise ValueError(f"Public experiment archive contains withheld field: {forbidden_key}")
    check_public_text("game/g05b_input_archive.json", (ROOT / "game/g05b_input_archive.json").read_bytes())
    check_public_text("game/g05b1_coverage.json", (ROOT / "game/g05b1_coverage.json").read_bytes())
    check_public_text("game/runtime_coverage.json", (ROOT / "game/runtime_coverage.json").read_bytes())
    if load_and_project_atlas(ROOT / "knowledge/project_atlas.json") != (ROOT / "game/project_atlas.json").read_text(encoding="utf-8"):
        raise ValueError("Project Atlas browser projection is stale")
    check_public_text("game/project_atlas.json", (ROOT / "game/project_atlas.json").read_bytes())


def registered_document_identities(catalog: dict) -> set[str]:
    identities = set()
    for knowledge in catalog["knowledge"]:
        review = knowledge.get("document_review", {})
        for document in [review.get("zip", {}), *review.get("documents", [])]:
            for key in ("path", "sha256"):
                if document.get(key):
                    identities.add(document[key])
    return identities


def scan_public_game_dist(directory: Path) -> None:
    """Scan the actual browser payload, not only its source-level whitelist."""
    if not directory.is_dir():
        raise ValueError(f"Game distribution does not exist: {directory}")
    catalog = read_json(ROOT / "knowledge/source_catalog.json")
    sensitive = registered_document_identities(catalog)
    for knowledge in catalog["knowledge"]:
        for source in knowledge.get("sources", []):
            sensitive.add(source["repo_root"])
            sensitive.add(source["relative_path"])
            sensitive.add(source["sha256"])
    archive = read_json(ROOT / "knowledge/g05b_input_experiment.json")
    sensitive.update(archive.get("artifact_sha256", {}).values())
    for source in archive.get("source_files", []):
        sensitive.add(source["relative_path"])
        sensitive.add(source["sha256"])
    atlas = read_json(ROOT / "knowledge/project_atlas.json")
    for snapshot in atlas["source_baselines"].values():
        sensitive.add(snapshot["root"])
        sensitive.add(snapshot["commit"])
    for region in atlas["regions"]:
        for reference in [*region["source_refs"], *(ref for unit in region["units"] for ref in unit["source_refs"])]:
            sensitive.add(reference["path"])
            sensitive.add(reference["sha256"])
    scanned = 0
    for path in directory.rglob("*"):
        if not path.is_file() or path.suffix.lower() not in {".js", ".mjs", ".json", ".html", ".css", ".map"}:
            continue
        data = path.read_bytes()
        relative = path.relative_to(directory).as_posix()
        check_public_text(f"dist/{relative}", data)
        text = data.decode("utf-8")
        for literal in sensitive:
            if literal and literal in text:
                raise ValueError(f"Browser bundle contains internal source identity in {relative}")
        scanned += 1
    if not scanned:
        raise ValueError("Game distribution has no text payload to scan")


def redact_public_identities(value, replacements: list[tuple[str, str]]):
    if isinstance(value, dict):
        return {key: redact_public_identities(item, replacements) for key, item in value.items()}
    if isinstance(value, list):
        return [redact_public_identities(item, replacements) for item in value]
    if isinstance(value, str):
        for literal, replacement in replacements:
            value = value.replace(literal, replacement)
        return value
    return value


def public_coverage(release_id: str = "local-static") -> bytes:
    validate_browser_projections()
    catalog_path = ROOT / "knowledge/source_catalog.json"
    SourceService(catalog_path).validate_model_bindings()
    source = read_json(catalog_path)
    records = []
    for record in source["knowledge"]:
        records.append({
            "knowledge_id": record["knowledge_id"],
            "title": record["title"],
            "business_summary": record["business_summary"],
            "experience": record.get("experience"),
            "status": record.get("status"),
            "model_evidence": record["model_evidence"],
            "model_binding": record.get("model_binding"),
            "source_evidence": {
                "evidence_class": "static_source_inspection",
                "summary": "内部源码证据已登记但不公开；公开快照不据此声称真实组件或生产系统已运行。",
            },
            "unknowns": record["unknowns"],
            "source_records_withheld": len(record.get("sources", [])),
            "personal_coverage": {"state": "not_assessed_by_player", "ai_may_not_set": True},
        })
    replacements = []
    for knowledge in source["knowledge"]:
        for source_record in knowledge.get("sources", []):
            replacements.extend([
                (f"{source_record['branch']}@{source_record['commit']}", "[内部分支与提交已隐藏]"),
                (source_record["commit"], "[内部提交哈希已隐藏]"),
                (source_record["repo_root"], "[内部工程根已隐藏]"),
                (source_record["relative_path"], "[内部源码路径已隐藏]"),
                (source_record["repository"], "[内部工程名已隐藏]"),
                (source_record["sha256"], "[内部文件哈希已隐藏]"),
            ])
    replacements.extend((identity, "[内部文档身份已隐藏]") for identity in registered_document_identities(source))
    replacements.sort(key=lambda item: len(item[0]), reverse=True)
    records = redact_public_identities(records, replacements)
    payload = {
        "schema_version": "ctp_world.public-coverage-registry.v1",
        "release_id": release_id,
        "records": records,
    }
    data = (json.dumps(payload, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    check_public_text("public-sources.json", data)
    serialized = json.dumps(payload, ensure_ascii=False)
    for forbidden_key in ("sources", "absolute_path", "repo_root", "relative_path", "source_id", "content", "branch", "commit"):
        if f'"{forbidden_key}"' in serialized:
            raise ValueError(f"Public knowledge contains withheld field: {forbidden_key}")
    return data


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


def validate_evidence_source_bindings(paths: list[str]) -> None:
    for report_path in paths:
        report = read_json(ROOT / report_path)
        for source in report.get("source_files", []):
            current_path = ROOT / source["path"]
            if not current_path.is_file() or sha256(current_path.read_bytes()) != source["sha256"]:
                raise ValueError(f"Evidence source binding is stale: {report_path}: {source['path']}")


def public_change_index(entries: list[dict], release_id: str, source_snapshot_sha256: str) -> bytes:
    current = {entry["path"]: entry["sha256"] for entry in entries}
    changes = []
    for path in CORE_FILES:
        baseline = subprocess.run(
            ["git", "show", f"{BASELINE_SOURCE_COMMIT}:{path}"],
            cwd=ROOT, capture_output=True, check=False,
        )
        if baseline.returncode == 0:
            baseline_bytes = baseline.stdout
            baseline_bytes = sanitize_public_core(path, baseline_bytes)
            previous_sha256 = sha256(baseline_bytes)
        elif baseline.returncode == 128:
            previous_sha256 = None
        else:
            raise ValueError(f"Unable to read public baseline entry: {path}")
        current_sha256 = current[path]
        changes.append({
            "path": path,
            "status": "added" if previous_sha256 is None else "unchanged" if previous_sha256 == current_sha256 else "modified",
            "baseline_sha256": previous_sha256,
            "current_public_sha256": current_sha256,
        })
    payload = {
        "schema_version": "ctp_world.g05b1-public-change-index.v1",
        "release_id": release_id,
        "baseline_release_id": BASELINE_RELEASE_ID,
        "baseline_source_commit": BASELINE_SOURCE_COMMIT,
        "baseline_source_snapshot_sha256": BASELINE_SOURCE_SNAPSHOT_SHA256,
        "current_source_snapshot_sha256": source_snapshot_sha256,
        "scope": "public_core_files_only_no_internal_source_or_patch_content",
        "summary": {
            state: sum(1 for item in changes if item["status"] == state)
            for state in ("added", "modified", "unchanged")
        },
        "files": changes,
        "human_playtest": "not_judged_by_automation",
    }
    data = (json.dumps(payload, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    check_public_text("PUBLIC_CHANGE_INDEX.json", data)
    return data


def write_review_zip(output: Path, review_root: Path, game_root: Path, release_id: str, published_at: str, source_snapshot_sha256: str) -> dict:
    output = output.resolve()
    if not output.parent.is_dir():
        raise ValueError("ZIP output parent must already exist")
    if output.exists() or output.is_relative_to(review_root) or output.is_relative_to(game_root):
        raise ValueError("ZIP output must be new and outside its input directories")
    files = []
    for root, prefix in ((review_root, "review"), (game_root, "play")):
        for path in sorted(root.rglob("*")):
            if path.is_symlink():
                raise ValueError("Public review ZIP does not accept symbolic links")
            if not path.is_file():
                continue
            relative = path.relative_to(root).as_posix()
            archive_path = f"{prefix}/{relative}"
            data = path.read_bytes()
            if path.suffix.lower() in TEXT_SUFFIXES:
                check_public_text(archive_path, data)
            files.append((archive_path, data))
    zip_manifest = {
        "schema_version": "ctp_world.g05b1-review-zip-manifest.v1",
        "release_id": release_id,
        "version": PUBLIC_VERSION,
        "package_version": PACKAGE_VERSION,
        "published_at": published_at,
        "source_snapshot_sha256": source_snapshot_sha256,
        "entry_point": "review/index.html",
        "static_entry_point": "review/review/INDEX.html",
        "game_entry_point": "play/index.html",
        "file_count_excluding_this_manifest": len(files),
        "files": [
            {"path": path, "size_bytes": str(len(data)), "sha256": sha256(data)}
            for path, data in files
        ],
        "human_playtest": "not_judged_by_automation",
    }
    manifest_data = (json.dumps(zip_manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    check_public_text("ZIP_MANIFEST.json", manifest_data)
    files.append(("ZIP_MANIFEST.json", manifest_data))
    with zipfile.ZipFile(output, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for path, data in files:
            info = zipfile.ZipInfo(path, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data)
    return {
        "path": str(output),
        "size_bytes": output.stat().st_size,
        "sha256": sha256(output.read_bytes()),
        "file_count": len(files),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Build a whitelisted public review snapshot and matching game metadata.")
    parser.add_argument("--output-dir", type=Path)
    parser.add_argument("--game-dist", type=Path)
    parser.add_argument("--game-output-dir", type=Path)
    parser.add_argument("--zip-output", type=Path)
    parser.add_argument("--public-sources-output", type=Path)
    parser.add_argument("--release-id")
    parser.add_argument("--published-at")
    parser.add_argument("--file-base-url", default=DEFAULT_FILE_BASE_URL)
    parser.add_argument("--game-base-url", default=DEFAULT_GAME_BASE_URL)
    args = parser.parse_args()
    if args.public_sources_output:
        if args.output_dir or args.game_dist or args.game_output_dir:
            parser.error("--public-sources-output is a standalone build mode")
        static_release = args.release_id or "local-static"
        if not re.fullmatch(r"[A-Za-z0-9._-]+", static_release):
            parser.error("release ID may contain only letters, digits, dot, underscore and hyphen")
        output = args.public_sources_output.resolve()
        if not output.parent.is_dir():
            raise ValueError("public sources output parent must already exist")
        output.write_bytes(public_coverage(static_release))
        scan_public_game_dist(output.parent)
        print(json.dumps({"ok": True, "public_sources": str(output), "release_id": static_release}, ensure_ascii=False))
        return
    if not args.output_dir:
        parser.error("--output-dir is required for a public review build")
    file_base = args.file_base_url.rstrip("/")
    game_base = args.game_base_url.rstrip("/")
    if bool(args.game_output_dir) != bool(args.game_dist):
        parser.error("--game-dist and --game-output-dir must be provided together")
    if args.zip_output and not args.game_output_dir:
        parser.error("--zip-output requires --game-dist and --game-output-dir")

    published_at = args.published_at or utc_now()
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    dirty = bool(subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT, text=True).strip())
    release_id = args.release_id or f"{RELEASE_PREFIX}-{published_at.replace('-', '').replace(':', '').replace('.', '')}-{commit[:10]}"
    if not re.fullmatch(r"[A-Za-z0-9._-]+", release_id):
        parser.error("release ID may contain only letters, digits, dot, underscore and hyphen")

    public_dir = args.output_dir.resolve() / "public"
    if args.output_dir.resolve().exists() and any(args.output_dir.resolve().iterdir()):
        raise ValueError("output directory must be empty")
    public_dir.mkdir(parents=True, exist_ok=True)
    entries: list[dict] = []
    paths: set[str] = set()

    public_capture = read_json(ROOT / "reports/g0.5/public-expedition.json")
    evidence_times = {}
    for path in EVIDENCE_FILES:
        if path.endswith(".json"):
            evidence_times[path] = read_json(ROOT / path).get("generated_at")
        else:
            evidence_times[path] = public_capture.get("generated_at")
    gated_reports = {
        "remote frame spike": ROOT / "reports/g0.5/spike/spike_acceptance.json",
        "Rover model": ROOT / "reports/g0.5/rover_model.json",
        "G0.5a world acceptance": ROOT / "reports/g0.5/world_acceptance.json",
        "Rover model risks": ROOT / "reports/g0.5b/model_risks_after.json",
        "browser and Worker risks": ROOT / "reports/g0.5b/browser_risks_g05b1.json",
        "isolated Worker capacity": ROOT / "reports/g0.5b/worker_capacity_g05b1.json",
        "software exploration model": ROOT / "reports/g0.5b1/software_model.json",
        "local complete player path": ROOT / "reports/g0.5b1/browser_path.json",
        "public static complete player path": ROOT / "reports/g0.5b1/browser_path_public.json",
        "complete Python regression": ROOT / "reports/g0.5b1/python_regression.json",
        "spatial projection model": ROOT / "reports/g0.5b2/space_model.json",
        "local spatial browser path": ROOT / "reports/g0.5b2/space_browser.json",
        "public static spatial browser path": ROOT / "reports/g0.5b2/space_browser_public.json",
        "input research model": ROOT / "reports/g0.5b2/input_research_model.json",
        "input research records": ROOT / "reports/g0.5b2/input_research_store.json",
        "local input research browser path": ROOT / "reports/g0.5b2/input_research_browser.json",
        "public static input research browser path": ROOT / "reports/g0.5b2/input_research_browser_public.json",
        "input research video playback": ROOT / "reports/g0.5b2/input_research_video_playback.json",
        "local Atlas browser path": ROOT / "reports/g0.5c/atlas_browser.json",
        "public static Atlas browser path": ROOT / "reports/g0.5c/atlas_browser_public.json",
        "Atlas video playback": ROOT / "reports/g0.5c/atlas_video_playback.json",
        "Aurora model": ROOT / "reports/aurora/model.json",
        "Guest Tool scheduler model": ROOT / "reports/aurora/scheduler.json",
        "Aurora startup fault matrix": ROOT / "reports/aurora/startup.json",
        "Aurora navigation": ROOT / "reports/aurora/navigation.json",
        "Aurora shared Worker": ROOT / "reports/aurora/world.json",
        "Aurora mobile simulation": ROOT / "reports/aurora/mobile.json",
        "local Aurora browser path": ROOT / "reports/aurora/browser.json",
        "public static Aurora browser path": ROOT / "reports/aurora/browser_public.json",
        "public static capture": ROOT / "reports/g0.5/public-expedition.json",
        "historical G0.4 world acceptance": ROOT / "reports/g0.4/world_acceptance.json",
        "historical G0.4 business acceptance": ROOT / "reports/g0.4/business_acceptance.json",
    }
    for name, report_path in gated_reports.items():
        if read_json(report_path).get("result") != "passed":
            raise ValueError(f"Refusing to publish failed {name}")
    expected_check_counts = {
        "reports/g0.5/rover_model.json": 15,
        "reports/g0.5/world_acceptance.json": 33,
        "reports/g0.5b/model_risks_after.json": 9,
        "reports/g0.5b/browser_risks_g05b1.json": 32,
        "reports/g0.5b/worker_capacity_g05b1.json": 3,
        "reports/g0.5b1/software_model.json": 8,
        "reports/g0.5b1/browser_path.json": 11,
        "reports/g0.5b1/browser_path_public.json": 12,
        "reports/g0.5b2/space_model.json": 11,
        "reports/g0.5b2/space_browser.json": 41,
        "reports/g0.5b2/space_browser_public.json": 38,
        "reports/g0.5b2/input_research_model.json": 12,
        "reports/g0.5b2/input_research_store.json": 10,
        "reports/g0.5b2/input_research_browser.json": 21,
        "reports/g0.5b2/input_research_browser_public.json": 22,
        "reports/g0.5c/atlas_browser.json": 16,
        "reports/g0.5c/atlas_browser_public.json": 16,
        "reports/aurora/model.json": 14,
        "reports/aurora/scheduler.json": 10,
        "reports/aurora/startup.json": 42,
        "reports/aurora/navigation.json": 9,
        "reports/aurora/world.json": 17,
        "reports/aurora/mobile.json": 10,
        "reports/aurora/browser.json": 37,
        "reports/aurora/browser_public.json": 38,
    }
    for path, expected in expected_check_counts.items():
        passed, total = report_summary(read_json(ROOT / path))
        if (passed, total) != (expected, expected):
            raise ValueError(f"Evidence check count mismatch: {path}: {passed}/{total}, expected {expected}/{expected}")
    public_path = read_json(ROOT / "reports/g0.5b1/browser_path_public.json")
    local_path = read_json(ROOT / "reports/g0.5b1/browser_path.json")
    if not public_path.get("public_static") or public_path.get("internal_api_requests"):
        raise ValueError("Public player path must be static and contain zero internal API requests")
    if local_path.get("public_static"):
        raise ValueError("Local player path evidence is incorrectly marked public static")
    public_space = read_json(ROOT / "reports/g0.5b2/space_browser_public.json")
    local_space = read_json(ROOT / "reports/g0.5b2/space_browser.json")
    if not public_space.get("public_static") or public_space.get("internal_api_requests") or public_space.get("real_component_requests") or public_space.get("console_errors"):
        raise ValueError("Public spatial path must be static with zero internal API, real component requests and browser errors")
    if local_space.get("public_static") or local_space.get("console_errors"):
        raise ValueError("Local spatial evidence has incorrect mode or browser errors")
    research_public = read_json(ROOT / "reports/g0.5b2/input_research_browser_public.json")
    research_local = read_json(ROOT / "reports/g0.5b2/input_research_browser.json")
    research_model = read_json(ROOT / "reports/g0.5b2/input_research_model.json")
    research_store = read_json(ROOT / "reports/g0.5b2/input_research_store.json")
    research_playback = read_json(ROOT / "reports/g0.5b2/input_research_video_playback.json")
    if (
        not research_public.get("public_static")
        or research_public.get("internal_api_requests")
        or research_public.get("source_content_requests")
        or research_public.get("console_errors")
    ):
        raise ValueError("Public input research must be static with zero internal API/source requests and browser errors")
    if research_local.get("public_static") or research_local.get("console_errors"):
        raise ValueError("Local input research evidence has incorrect mode or browser errors")
    for document in (research_model, research_store, research_local, research_public):
        if document.get("production_ctp_execution_verified") is not False or document.get("x11_execution_verified") is not False:
            raise ValueError("Input research evidence must preserve production CTP and X11 non-execution boundaries")
    playback_videos = research_playback.get("videos", [])
    if (
        research_playback.get("execution_class") != "browser_video_decode_and_playback_verification"
        or len(playback_videos) != 2
        or not all(
            item.get("passed") and item.get("ended")
            and item.get("metadata", {}).get("duration", 0) > 0
            and item.get("metadata", {}).get("videoWidth", 0) > 0
            and item.get("metadata", {}).get("videoHeight", 0) > 0
            and item.get("totalVideoFrames", 0) > 0
            for item in playback_videos
        )
    ):
        raise ValueError("Input research videos must actually decode and play to ended")
    expected_research_paths = {
        "runtime/g05b2-input-research/input-research-browser.webm",
        "runtime/g05b2-input-research/input-research-browser-public.webm",
    }
    if {item.get("path") for item in playback_videos} != expected_research_paths:
        raise ValueError("Input research playback report paths are incomplete")
    for item in playback_videos:
        if item.get("sha256") != sha256((ROOT / item["path"]).read_bytes()):
            raise ValueError(f"Input research playback hash is stale: {item['path']}")
        if item["path"].endswith("input-research-browser-public.webm") and item["sha256"] != sha256(
            (ROOT / "reports/g0.5b2/input-research-browser-public.webm").read_bytes()
        ):
            raise ValueError("Public input research WebM does not match its playback report")
    atlas_public = read_json(ROOT / "reports/g0.5c/atlas_browser_public.json")
    atlas_local = read_json(ROOT / "reports/g0.5c/atlas_browser.json")
    if (
        not atlas_public.get("public_static")
        or atlas_public.get("internal_api_requests")
        or atlas_public.get("source_content_requests")
        or atlas_public.get("real_component_requests")
        or atlas_public.get("console_errors")
    ):
        raise ValueError("Public Atlas must be static with zero internal API/source/real-component requests and browser errors")
    if atlas_local.get("public_static") or atlas_local.get("console_errors"):
        raise ValueError("Local Atlas evidence has incorrect mode or browser errors")
    for document in (atlas_local, atlas_public):
        if (
            document.get("execution_class") != "browser_operated_simulation_model_observation"
            or document.get("production_ctp_execution_verified") is not False
            or document.get("x11_execution_verified") is not False
        ):
            raise ValueError("Atlas evidence must preserve simulation and production non-execution boundaries")
    atlas_playback = read_json(ROOT / "reports/g0.5c/atlas_video_playback.json")
    atlas_videos = atlas_playback.get("videos", [])
    if (
        atlas_playback.get("execution_class") != "browser_video_decode_and_playback_verification"
        or len(atlas_videos) != 1
        or atlas_videos[0].get("path") != "reports/g0.5c/atlas-browser-public.webm"
        or atlas_videos[0].get("sha256") != sha256((ROOT / "reports/g0.5c/atlas-browser-public.webm").read_bytes())
        or not atlas_videos[0].get("passed")
        or not atlas_videos[0].get("ended")
        or atlas_videos[0].get("metadata", {}).get("duration", 0) <= 0
        or atlas_videos[0].get("metadata", {}).get("videoWidth", 0) <= 0
        or atlas_videos[0].get("metadata", {}).get("videoHeight", 0) <= 0
        or atlas_videos[0].get("totalVideoFrames", 0) <= 0
    ):
        raise ValueError("Atlas public video must exactly match and actually decode to ended")
    aurora_model = read_json(ROOT / "reports/aurora/model.json")
    aurora_scheduler = read_json(ROOT / "reports/aurora/scheduler.json")
    aurora_navigation = read_json(ROOT / "reports/aurora/navigation.json")
    aurora_worker = read_json(ROOT / "reports/aurora/world.json")
    aurora_mobile = read_json(ROOT / "reports/aurora/mobile.json")
    aurora_local = read_json(ROOT / "reports/aurora/browser.json")
    aurora_public = read_json(ROOT / "reports/aurora/browser_public.json")
    for document in (aurora_model, aurora_scheduler, aurora_navigation, aurora_worker, aurora_mobile, aurora_local, aurora_public):
        if (
            document.get("productionExecution") is not False
            or document.get("guestToolExecutorExecuted") is not False
            or document.get("realCtpInputChainExecuted") is not False
        ):
            raise ValueError("Aurora evidence must preserve production, Guest Tool Executor and real CTP non-execution boundaries")
    if aurora_navigation.get("world_tick_modified") is not False or aurora_navigation.get("business_state_modified") is not False:
        raise ValueError("Aurora navigation evidence must remain presentation-only")
    if (
        aurora_mobile.get("real_phone_executed") is not False
        or aurora_mobile.get("execution_class") != "mobile_browser_simulation_not_real_device"
    ):
        raise ValueError("Aurora mobile evidence must remain touch simulation, not a real-phone claim")
    if aurora_local.get("public_static") or aurora_local.get("console_errors"):
        raise ValueError("Local Aurora evidence has incorrect mode or browser errors")
    if (
        not aurora_public.get("public_static")
        or aurora_public.get("internal_api_requests")
        or aurora_public.get("source_content_requests")
        or aurora_public.get("real_component_requests")
        or aurora_public.get("console_errors")
    ):
        raise ValueError("Public Aurora must be static with zero internal API/source/real-component requests and browser errors")
    for document, expected_path in (
        (aurora_local, "reports/aurora/browser.webm"),
        (aurora_public, "reports/aurora/browser-public.webm"),
    ):
        video = document.get("video") or {}
        if (
            not document.get("video_decode_verified")
            or video.get("path") != expected_path
            or video.get("sha256") != sha256((ROOT / expected_path).read_bytes())
            or not video.get("browser_reached_ended")
            or video.get("duration_s", 0) <= 0
            or video.get("presented_frames", 0) <= 0
        ):
            raise ValueError(f"Aurora video must exactly match and actually decode to ended: {expected_path}")
    python_regression = read_json(ROOT / "reports/g0.5b1/python_regression.json")
    if python_regression.get("tests_run") != 62 or python_regression.get("discovered_tests") != 62:
        raise ValueError("Complete Python regression must contain exactly the reviewed 62 tests")
    ide = read_json(ROOT / "reports/g0.5b1/ide_navigation.json")
    if not ide.get("window_title_matched_registered_source_basename") or not ide.get("protocol_invocation_completed_without_os_error"):
        raise ValueError("IDE evidence does not verify a real file open")
    validate_evidence_source_bindings(SOURCE_BOUND_EVIDENCE_FILES)
    if public_capture.get("mode") != "public_static":
        raise ValueError("Refusing to publish capture that did not run against the static public game")
    if public_capture.get("internal_api_requests"):
        raise ValueError("Refusing to publish public capture with internal API requests")

    def add_file(path: str, *, data: bytes | None = None, role: str = "core", sanitized: bool = False, root_copy: bool = False) -> None:
        pure = PurePosixPath(path)
        if pure.is_absolute() or ".." in pure.parts or path in paths:
            raise ValueError(f"Invalid or duplicate public path: {path}")
        if any(pattern.search(path) for pattern in FORBIDDEN_PATTERNS):
            raise ValueError(f"Public path policy blocked {path}")
        paths.add(path)
        raw = (ROOT / path).read_bytes() if data is None else data
        redaction_audit = None
        if role == "evidence" and pure.suffix.lower() == ".json":
            raw, redaction_audit = sanitize_public_report(path, raw)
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
            "version": PUBLIC_VERSION,
            "sanitized": sanitized or bool(redaction_audit and redaction_audit["redacted_field_count"]),
            **({
                "public_redaction_checked": True,
                "redacted_field_count": redaction_audit["redacted_field_count"],
                "internal_report_sha256": redaction_audit["internal_report_sha256"],
            } if redaction_audit else {}),
        }
        if role == "evidence":
            entry["evidence_generated_at"] = evidence_times.get(path)
            evidence_document = read_json(ROOT / path) if path.endswith(".json") else public_capture
            entry["execution_class"] = evidence_document.get("execution_class", "simulation_model")
            entry["validation_method"] = EVIDENCE_METHODS[path]
        entries.append(entry)

    for path in CORE_FILES:
        source_path = ROOT / path
        if not source_path.is_file():
            raise FileNotFoundError(source_path)
        public_core = sanitize_public_core(path, source_path.read_bytes())
        add_file(path, data=public_core, sanitized=public_core != source_path.read_bytes())
    coverage_data = public_coverage(release_id)
    add_file("knowledge/PUBLIC_COVERAGE_REGISTRY.json", data=coverage_data, role="knowledge", sanitized=True)
    for path in EVIDENCE_FILES:
        add_file(path, role="evidence")

    source_snapshot = hashlib.sha256()
    for entry in sorted((item for item in entries if item["role"] == "core"), key=lambda item: item["path"]):
        source_snapshot.update(f"{entry['path']}\0{entry['sha256']}\n".encode("utf-8"))
    source_snapshot_sha256 = source_snapshot.hexdigest()

    spike = read_json(ROOT / "reports/g0.5/spike/spike_acceptance.json")
    rover = read_json(ROOT / "reports/g0.5/rover_model.json")
    world = read_json(ROOT / "reports/g0.5/world_acceptance.json")
    spike_passed, spike_total = report_summary(spike)
    rover_passed, rover_total = report_summary(rover)
    world_passed, world_total = report_summary(world)
    current_rows = []
    for label, path in (
        ("Rover 模型风险", "reports/g0.5b/model_risks_after.json"),
        ("浏览器风险与真实 Worker", "reports/g0.5b/browser_risks_g05b1.json"),
        ("独立 Worker 容量恢复", "reports/g0.5b/worker_capacity_g05b1.json"),
        ("软件探索模型", "reports/g0.5b1/software_model.json"),
        ("本地完整玩家路径", "reports/g0.5b1/browser_path.json"),
        ("公开静态完整玩家路径", "reports/g0.5b1/browser_path_public.json"),
        ("空间/协议模型", "reports/g0.5b2/space_model.json"),
        ("本地空间与协议完整路径", "reports/g0.5b2/space_browser.json"),
        ("公开静态空间与协议完整路径", "reports/g0.5b2/space_browser_public.json"),
        ("双策略输入研究模型", "reports/g0.5b2/input_research_model.json"),
        ("研究记录与故障恢复", "reports/g0.5b2/input_research_store.json"),
        ("本地真实键盘研究完整路径", "reports/g0.5b2/input_research_browser.json"),
        ("公开静态真实键盘研究完整路径", "reports/g0.5b2/input_research_browser_public.json"),
        ("本地 Project Atlas 完整路径", "reports/g0.5c/atlas_browser.json"),
        ("公开静态 Project Atlas 完整路径", "reports/g0.5c/atlas_browser_public.json"),
        ("Aurora 纯模型", "reports/aurora/model.json"),
        ("Guest Tool 调度器模型", "reports/aurora/scheduler.json"),
        ("Aurora 原生模块 Worker 契约", "reports/aurora/world.json"),
        ("本地 Aurora 完整纵切片", "reports/aurora/browser.json"),
        ("公开静态 Aurora 完整纵切片", "reports/aurora/browser_public.json"),
    ):
        document = read_json(ROOT / path)
        passed, total = report_summary(document)
        current_rows.append(f"| {label} | {document['result']}，{passed}/{total} | {document.get('generated_at')} |")
    playback_passed = sum(1 for item in playback_videos if item.get("passed") and item.get("ended"))
    current_rows.append(f"| 研究录像解码并播放至 ended | {research_playback['result']}，{playback_passed}/{len(playback_videos)} | {research_playback.get('generated_at')} |")
    atlas_playback_passed = sum(1 for item in atlas_videos if item.get("passed") and item.get("ended"))
    current_rows.append(f"| Atlas 公开录像解码并播放至 ended | {atlas_playback['result']}，{atlas_playback_passed}/{len(atlas_videos)} | {atlas_playback.get('generated_at')} |")
    aurora_video = aurora_public["video"]
    current_rows.append(f"| Aurora 公开录像解码并播放至 ended | {aurora_public['result']}，1/1，{aurora_video['presented_frames']} frames | {aurora_public.get('generated_at')} |")
    current_rows.append(f"| 完整 Python 回归 | {python_regression['result']}，{python_regression['tests_run']}/{python_regression['discovered_tests']} | {python_regression.get('generated_at')} |")
    experiment_archive = read_json(ROOT / "game/g05b_input_archive.json")
    current_rows.append(f"| 独立真实 W 组件归档 | {experiment_archive['status']}，{experiment_archive['checks']['passed']}/{experiment_archive['checks']['total']} | {experiment_archive.get('captured_at')} |")
    values = {
        "RELEASE_ID": release_id,
        "PUBLISHED_AT": published_at,
        "GIT_COMMIT": commit,
        "GIT_DIRTY": str(dirty).lower(),
        "SOURCE_SNAPSHOT_SHA256": source_snapshot_sha256,
        "FILE_BASE_URL": file_base,
        "GAME_BASE_URL": game_base,
        "SPIKE_RESULT": str(spike.get("result")),
        "SPIKE_PASSED": str(spike_passed),
        "SPIKE_TOTAL": str(spike_total),
        "SPIKE_GENERATED_AT": str(spike.get("generated_at")),
        "ROVER_RESULT": str(rover.get("result")),
        "ROVER_PASSED": str(rover_passed),
        "ROVER_TOTAL": str(rover_total),
        "ROVER_GENERATED_AT": str(rover.get("generated_at")),
        "WORLD_RESULT": str(world.get("result")),
        "WORLD_PASSED": str(world_passed),
        "WORLD_TOTAL": str(world_total),
        "WORLD_GENERATED_AT": str(world.get("generated_at")),
        "PUBLIC_CAPTURE_RESULT": str(public_capture.get("result")),
        "PUBLIC_CAPTURE_GENERATED_AT": str(public_capture.get("generated_at")),
        "CURRENT_EVIDENCE_TABLE": "\n".join(current_rows),
        "REAL_COMPONENT_CAPTURE_ID": str(experiment_archive["capture_id"]),
        "IDE_RESULT": str(ide["result"]),
    }
    add_file("reports/g0.5/PUBLIC_DELIVERY_REPORT.md", data=render_template((ROOT / "reports/g0.5/PUBLIC_DELIVERY_REPORT.md").read_text(encoding="utf-8"), values).encode("utf-8"), role="report")
    add_file("REVIEW.md", data=render_template((ROOT / "REVIEW.md").read_text(encoding="utf-8"), values).encode("utf-8"), role="review", root_copy=True)
    add_file("CHANGELOG.md", data=render_template((ROOT / "CHANGELOG.md").read_text(encoding="utf-8"), values).encode("utf-8"), role="metadata", root_copy=True)
    version_text = "\n".join([
        "product=CTP World",
        f"version={PUBLIC_VERSION}",
        f"package_version={PACKAGE_VERSION}",
        f"release_id={release_id}",
        f"published_at={published_at}",
        f"git_commit={commit}",
        f"git_worktree_dirty={str(dirty).lower()}",
        f"source_snapshot_sha256={source_snapshot_sha256}",
        f"static_index_url={file_base}/review/INDEX.html",
        f"manifest_url={file_base}/manifest.json",
        f"change_index_url={file_base}/PUBLIC_CHANGE_INDEX.json",
        f"review_url={file_base}/REVIEW.md",
        f"game_url={game_base}/",
        f"game_version_url={game_base}/VERSION.txt",
        "evidence_binding=manifest.json records immutable evidence SHA-256 and original generated_at",
        "human_playtest=not_judged_by_automation",
        "",
    ]).encode("utf-8")
    add_file("VERSION.txt", data=version_text, role="metadata", root_copy=True)
    add_file("PUBLIC_CHANGE_INDEX.json", data=public_change_index(entries, release_id, source_snapshot_sha256), role="metadata", root_copy=True)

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
        return f'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CTP World {PUBLIC_VERSION} · 在线评审</title><style>:root{{color-scheme:dark;--bg:#0b1020;--panel:#121a2e;--line:#26334f;--text:#e7ecf6;--muted:#a7b5ce;--accent:#8bb7ff}}*{{box-sizing:border-box}}body{{margin:0;background:var(--bg);color:var(--text);font:14px/1.6 system-ui,sans-serif}}main{{max-width:1500px;margin:auto;padding:32px 22px 60px}}h1{{margin-bottom:6px}}h2{{margin-top:30px;font-size:18px;word-break:break-all}}p,td{{color:var(--muted)}}a{{color:var(--accent)}}nav{{display:flex;gap:16px;flex-wrap:wrap;margin:18px 0}}.release{{padding:12px;background:var(--panel);border-left:3px solid var(--accent);word-break:break-all}}table{{width:100%;border-collapse:collapse;background:var(--panel)}}th,td{{padding:8px 10px;border:1px solid var(--line);text-align:left;vertical-align:top}}th{{color:var(--text)}}td:first-child{{width:34%;word-break:break-all}}td.sha{{font:11px monospace;word-break:break-all}}td.actions{{white-space:nowrap}}td.actions a{{margin-right:12px}}@media(max-width:800px){{td.sha{{display:none}}th:nth-child(3){{display:none}}td.actions{{white-space:normal}}}}</style></head><body><main><h1>CTP World {PUBLIC_VERSION} · 在线评审</h1><p>白名单公开快照；所有文件路径、SHA-256、阅读和下载地址均已在初始 HTML 中，无需 JavaScript。</p><div class="release">发布 ID：{html.escape(release_id)}<br>版本：{PUBLIC_VERSION} / {PACKAGE_VERSION}<br>Git commit：{commit}（dirty={str(dirty).lower()}）<br>发布时间：{published_at}</div><nav><a href="{file_base}/VERSION.txt">VERSION.txt</a><a href="{file_base}/manifest.json">manifest.json</a><a href="{file_base}/read/REVIEW.md.html">REVIEW.md</a><a href="{file_base}/read/CHANGELOG.md.html">CHANGELOG.md</a><a href="{file_base}/file-list.txt">file-list.txt</a><a href="{file_base}/PUBLIC_AUDIT.json">PUBLIC_AUDIT.json</a><a href="{file_base}/PUBLIC_CHANGE_INDEX.json">PUBLIC_CHANGE_INDEX.json</a><a href="{game_base}/">在线游戏</a><a href="{game_base}/VERSION.txt">游戏版本</a><a href="{mode_link}">{mode_text}</a></nav>{filter_ui}{''.join(sections)}<p>自动化证据不等于真人试玩；G0.4 真人结论尚未产生。公开快照不包含企业内部源码、内部源码登记、个人认知账本或本地执行接口。</p></main></body>{script}</html>'''

    dynamic_page = page(True).encode("utf-8")
    static_page = page(False).encode("utf-8")
    check_public_text("index.html", dynamic_page)
    check_public_text("review/INDEX.html", static_page)
    (public_dir / "index.html").write_bytes(dynamic_page)
    (public_dir / "review").mkdir()
    (public_dir / "review" / "INDEX.html").write_bytes(static_page)
    list_lines = [
        f"CTP World {PUBLIC_VERSION} public review snapshot",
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
        "version": PUBLIC_VERSION,
        "package_version": PACKAGE_VERSION,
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
        "change_index_url": f"{file_base}/PUBLIC_CHANGE_INDEX.json",
        "baseline_release_id": BASELINE_RELEASE_ID,
        "baseline_source_commit": BASELINE_SOURCE_COMMIT,
        "game_url": f"{game_base}/",
        "game_version_url": f"{game_base}/VERSION.txt",
        "human_playtest": "not_judged_by_automation",
        "evidence_binding": "Internal evidence bytes remain access-controlled and unchanged. Public JSON evidence is a recursively redacted copy; this manifest binds the public SHA-256, original generated_at and internal source SHA-256 without rewriting either report.",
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
        "public_evidence_json_count": sum(1 for entry in entries if entry.get("public_redaction_checked")),
        "public_evidence_redacted_field_count": sum(entry.get("redacted_field_count", 0) for entry in entries),
        "note": "excluded 列出 Git 跟踪但未进入本次公开快照的候选文件及排除原因；含内部特征的路径仅以计数保留。",
    }
    audit_bytes = (json.dumps(audit, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    check_public_text("PUBLIC_AUDIT.json", audit_bytes)
    (public_dir / "PUBLIC_AUDIT.json").write_bytes(audit_bytes)

    if args.game_output_dir:
        scan_public_game_dist(args.game_dist.resolve())
        game_public = args.game_output_dir.resolve() / "public"
        if args.game_output_dir.resolve().exists() and any(args.game_output_dir.resolve().iterdir()):
            raise ValueError("game output directory must be empty")
        shutil.copytree(args.game_dist.resolve(), game_public)
        if not (game_public / "index.html").is_file():
            raise ValueError("game dist has no index.html")
        (game_public / "VERSION.txt").write_bytes(legacy_text_alias(version_text))
        (game_public / "public-sources.json").write_bytes(coverage_data)

    zip_result = write_review_zip(
        args.zip_output, public_dir, game_public, release_id, published_at, source_snapshot_sha256
    ) if args.zip_output else None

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
        "spike_checks": f"{spike_passed}/{spike_total}",
        "rover_checks": f"{rover_passed}/{rover_total}",
        "world_checks": f"{world_passed}/{world_total}",
        "g05b1_browser_checks": f"{report_summary(local_path)[0]}/{report_summary(local_path)[1]}",
        "g05b1_public_browser_checks": f"{report_summary(public_path)[0]}/{report_summary(public_path)[1]}",
        "g05b2_space_browser_checks": f"{report_summary(local_space)[0]}/{report_summary(local_space)[1]}",
        "g05b2_public_space_browser_checks": f"{report_summary(public_space)[0]}/{report_summary(public_space)[1]}",
        "g05b2_research_model_checks": f"{report_summary(research_model)[0]}/{report_summary(research_model)[1]}",
        "g05b2_research_store_checks": f"{report_summary(research_store)[0]}/{report_summary(research_store)[1]}",
        "g05b2_research_browser_checks": f"{report_summary(research_local)[0]}/{report_summary(research_local)[1]}",
        "g05b2_public_research_browser_checks": f"{report_summary(research_public)[0]}/{report_summary(research_public)[1]}",
        "g05b2_research_videos_played_to_ended": f"{playback_passed}/{len(playback_videos)}",
        "g05c_atlas_browser_checks": f"{report_summary(atlas_local)[0]}/{report_summary(atlas_local)[1]}",
        "g05c_public_atlas_browser_checks": f"{report_summary(atlas_public)[0]}/{report_summary(atlas_public)[1]}",
        "g05c_atlas_videos_played_to_ended": f"{atlas_playback_passed}/{len(atlas_videos)}",
        "aurora_model_checks": f"{report_summary(aurora_model)[0]}/{report_summary(aurora_model)[1]}",
        "guest_tool_scheduler_checks": f"{report_summary(aurora_scheduler)[0]}/{report_summary(aurora_scheduler)[1]}",
        "aurora_navigation_checks": f"{report_summary(aurora_navigation)[0]}/{report_summary(aurora_navigation)[1]}",
        "aurora_worker_checks": f"{report_summary(aurora_worker)[0]}/{report_summary(aurora_worker)[1]}",
        "aurora_mobile_simulation_checks": f"{report_summary(aurora_mobile)[0]}/{report_summary(aurora_mobile)[1]}",
        "aurora_mobile_real_phone_executed": aurora_mobile["real_phone_executed"],
        "aurora_browser_checks": f"{report_summary(aurora_local)[0]}/{report_summary(aurora_local)[1]}",
        "aurora_public_browser_checks": f"{report_summary(aurora_public)[0]}/{report_summary(aurora_public)[1]}",
        "aurora_public_video_played_to_ended": aurora_public["video"]["browser_reached_ended"],
        "python_tests": f"{python_regression['tests_run']}/{python_regression['discovered_tests']}",
        "real_component_capture_id": experiment_archive["capture_id"],
        "review_zip": zip_result,
        "audit_excluded": len(excluded_entries),
        "audit_redacted_internal": redacted_internal,
        "public_evidence_json_count": sum(1 for entry in entries if entry.get("public_redaction_checked")),
        "public_evidence_redacted_field_count": sum(entry.get("redacted_field_count", 0) for entry in entries),
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
