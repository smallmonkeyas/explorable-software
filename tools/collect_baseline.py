#!/usr/bin/env python3
"""Collect a read-only, reproducible Genesis source and environment baseline."""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import platform
import subprocess
import sys
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[1]
CTP = Path("D:/prj/item/ctp")
REPOSITORIES = [
    ("ontology", Path("D:/prj/item/ontology"), "唯一指定 Ontology 与治理权威"),
    ("ctp_common", CTP / "ctp_common", "CTP 公共协议与工具"),
    ("ctp_build", CTP / "ctp_build", "CTP 构建与调试资产"),
    ("ctp_sdk_core", CTP / "ctp_client/ctp_sdk_core", "CTP 客户端核心"),
    ("ctp_sdk", CTP / "ctp_client/ctp_sdk", "CTP 客户端绑定与预编译测试"),
    ("ctp_agent", CTP / "ctp_server/ctp_agent", "CTP Guest Agent"),
    ("ctp_auto_test", CTP / "ctp_auto_test", "CTP 自动化测试"),
    ("ctp_thirdparty", CTP / "ctp_thirdparty", "CTP 第三方依赖"),
    ("cutt_vdi", Path("D:/prj/item/cutt/sdk_reform/cutt_vdi"), "上线 VDI SDK 补充来源"),
    ("cutt_gtk", Path("D:/prj/item/cutt/cutt_gtk"), "上线 GTK SDK 补充来源"),
]
SOURCE_ANCHORS = [
    ("ctp_common", "protocol/ctp/protocol.h"),
    ("ctp_common", "protocol/ctp/enums.h"),
    ("ctp_common", "protocol/ctp/message.h"),
    ("ctp_sdk_core", "src/framework/CCtpMsgOutBuffer.cpp"),
    ("ctp_sdk_core", "src/framework/CCtpMsgOutBuffer.h"),
    ("ctp_sdk_core", "src/framework/CCtpMsgInBuffer.cpp"),
    ("ctp_sdk_core", "src/framework/CCtpMsgInBuffer.h"),
    ("ctp_sdk_core", "src/framework/CCtpProxyChannel.cpp"),
    ("ctp_sdk_core", "src/framework/CCtpChannel.cpp"),
    ("ctp_sdk_core", "src/framework/os_depends/win/TCPSocket.cpp"),
    ("ctp_agent", "src/services/main_service/framework/CCtpMsgOutBuffer.cpp"),
    ("ctp_agent", "src/services/main_service/framework/CCtpMsgOutBuffer.h"),
    ("ctp_agent", "src/services/main_service/framework/CCtpTransport.cpp"),
    ("ctp_agent", "src/services/main_service/framework/CCtpTransport.h"),
    ("ctp_agent", "tests/debug_tests/test_cases/main_service/test_cases_mainservice.cpp"),
    ("ctp_agent", "tests/debug_tests/test_cases/main_service/test_cases_mainservice_abnormal.cpp"),
]


def run(command: list[str], cwd: Path | None = None) -> dict:
    try:
        result = subprocess.run(command, cwd=cwd, text=True, encoding="utf-8", errors="replace", capture_output=True, timeout=30)
        return {
            "command": command,
            "exit_code": result.returncode,
            "stdout": result.stdout.strip(),
            "stderr": result.stderr.strip(),
        }
    except (OSError, subprocess.TimeoutExpired) as error:
        return {"command": command, "exit_code": None, "error": str(error), "stdout": "", "stderr": ""}


def git_value(repo: Path, *args: str) -> str:
    result = run(["git", "-C", str(repo), *args])
    return result["stdout"] if result["exit_code"] == 0 else ""


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def first_existing(paths: list[Path]) -> Path | None:
    return next((path for path in paths if path.exists()), None)


def main() -> int:
    repositories = {}
    repo_by_name = {}
    for name, path, role in REPOSITORIES:
        repo_by_name[name] = path
        entry = {
            "path": str(path),
            "role": role,
            "exists": path.exists(),
            "read_only_required": True,
        }
        if path.exists():
            git_root = git_value(path, "rev-parse", "--show-toplevel")
            entry.update({
                "git_root": git_root or None,
                "branch": git_value(path, "branch", "--show-current") or None,
                "commit": git_value(path, "rev-parse", "HEAD") or None,
                "commit_time": git_value(path, "show", "-s", "--format=%cI", "HEAD") or None,
                "status_porcelain": git_value(path, "status", "--porcelain=v1").splitlines(),
                "is_git_repository": bool(git_root),
            })
            entry["dirty"] = bool(entry["status_porcelain"])
        repositories[name] = entry

    anchors = []
    for repo_name, relative in SOURCE_ANCHORS:
        path = repo_by_name[repo_name] / relative
        anchor = {
            "repository": repo_name,
            "repository_commit": repositories[repo_name].get("commit"),
            "relative_path": relative,
            "absolute_path": str(path),
            "exists": path.exists(),
            "worktree_status": git_value(repo_by_name[repo_name], "status", "--porcelain=v1", "--", relative),
        }
        if path.exists():
            anchor["sha256"] = sha256(path)
            anchor["size_bytes"] = path.stat().st_size
        anchors.append(anchor)

    vswhere = Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / "Microsoft Visual Studio/Installer/vswhere.exe"
    compiler = None
    if vswhere.exists():
        found = run([str(vswhere), "-latest", "-products", "*", "-find", r"VC\Tools\MSVC\**\bin\Hostx64\x64\cl.exe"])
        if found["stdout"]:
            compiler = Path(found["stdout"].splitlines()[0])
    cmake = Path("D:/VS2022BT/BuildTools/Common7/IDE/CommonExtensions/Microsoft/CMake/CMake/bin/cmake.exe")
    ninja = Path("D:/VS2022BT/BuildTools/Common7/IDE/CommonExtensions/Microsoft/CMake/Ninja/ninja.exe")
    edge = Path("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe")

    tools = {
        "python": {"path": sys.executable, "version": platform.python_version()},
        "git": run(["git", "--version"]),
        "node": run(["node", "--version"]),
        "npm": run(["npm", "--version"]),
        "msvc": {"path": str(compiler) if compiler else None, "available": compiler is not None},
        "cmake": {"path": str(cmake), "available": cmake.exists(), "version": run([str(cmake), "--version"]) if cmake.exists() else None},
        "ninja": {"path": str(ninja), "available": ninja.exists(), "version": run([str(ninja), "--version"]) if ninja.exists() else None},
        "edge": {"path": str(edge), "available": edge.exists()},
        "qt_on_path": run(["qmake", "--version"]),
        "godot_on_path": run(["godot", "--version"]),
        "unity_on_path": run(["Unity", "-version"]),
        "docker_on_path": run(["docker", "--version"]),
        "wsl_on_path": run(["wsl.exe", "--status"]),
    }

    document = {
        "schema_version": "genesis.baseline.v1",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "workspace": str(ROOT),
        "ctp_source_root": str(CTP),
        "ctp_root_is_git_repository": bool(git_value(CTP, "rev-parse", "--show-toplevel")),
        "governance_root": "D:/prj/item/ontology/ctp-engineering",
        "host": {"platform": platform.platform(), "machine": platform.machine()},
        "repositories": repositories,
        "source_anchors": anchors,
        "tools": tools,
        "limitations": [
            "版本与哈希描述采集时的工作区；含未提交改动的仓库不能仅由 HEAD 复现。",
            "PATH 未暴露的工具按已确认安装位置补充核查；未做全盘扫描或大规模安装。",
            "此清单不是构建通过证明，也不证明不同仓库版本彼此兼容。",
        ],
    }
    output = ROOT / "baseline/baseline.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "output": str(output),
        "repositories": len(repositories),
        "dirty_repositories": [name for name, value in repositories.items() if value.get("dirty")],
        "source_anchors": len(anchors),
        "msvc": tools["msvc"]["available"],
        "cmake": tools["cmake"]["available"],
        "edge": tools["edge"]["available"],
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
