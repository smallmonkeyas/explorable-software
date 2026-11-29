#!/usr/bin/env python3
"""Build and run current CTP protocol sources without modifying reference trees."""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[1]
EXPERIMENT = ROOT / "experiments/protocol"
BUILD = EXPERIMENT / "build"
RESULTS = EXPERIMENT / "results"
CTP = Path("D:/prj/item/ctp")
VSWHERE = Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / "Microsoft Visual Studio/Installer/vswhere.exe"
CMAKE = Path("D:/VS2022BT/BuildTools/Common7/IDE/CommonExtensions/Microsoft/CMake/CMake/bin/cmake.exe")
NINJA = Path("D:/VS2022BT/BuildTools/Common7/IDE/CommonExtensions/Microsoft/CMake/Ninja/ninja.exe")
WINDOWS_KITS = Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / "Windows Kits/10"

SOURCE_MANIFEST = {
    "client_protocol_result.json": {
        "execution_class": "real_component_with_test_orchestration_and_logging_stub",
        "repositories": {
            "ctp_sdk_core": CTP / "ctp_client/ctp_sdk_core",
            "ctp_common": CTP / "ctp_common",
        },
        "sources": [
            ("ctp_sdk_core", "src/framework/CCtpMsgOutBuffer.cpp"),
            ("ctp_sdk_core", "src/framework/CCtpMsgOutBuffer.h"),
            ("ctp_sdk_core", "src/framework/CCtpMsgInBuffer.cpp"),
            ("ctp_sdk_core", "src/framework/CCtpMsgInBuffer.h"),
            ("ctp_sdk_core", "src/framework/os_depends/win/TCPSocket.cpp"),
            ("ctp_sdk_core", "src/framework/TCPSocket.h"),
            ("ctp_common", "protocol/ctp/protocol.h"),
            ("ctp_common", "protocol/ctp/enums.h"),
        ],
        "adapter": ["client_protocol_harness.cpp", "harness_common.h", "logging_stub.cpp"],
        "limitations": [
            "测试适配器编排 exact-size Recv 与缓冲访问；未执行 CCtpProxyChannel 或服务端 CCtpTransport。",
            "TCP 分段到达不是 CTP 应用分片；两帧交付不是按 serial 的业务重组证明。",
            "日志函数为无操作替身；未验证真实日志、CAG、加密、建链或真实 CTP 系统。",
        ],
    },
    "server_fragmentation_result.json": {
        "execution_class": "real_component_with_qt_and_logging_dependency_stubs",
        "repositories": {
            "ctp_agent": CTP / "ctp_server/ctp_agent",
            "ctp_common": CTP / "ctp_common",
        },
        "sources": [
            ("ctp_agent", "src/services/main_service/framework/CCtpMsgOutBuffer.cpp"),
            ("ctp_agent", "src/services/main_service/framework/CCtpMsgOutBuffer.h"),
            ("ctp_common", "protocol/ctp/protocol.h"),
            ("ctp_common", "protocol/ctp/enums.h"),
        ],
        "adapter": [
            "server_fragmentation_harness.cpp",
            "harness_common.h",
            "logging_stub.cpp",
            "stubs/QObject",
            "stubs/middleware/qt_type_register/CtpQtTypeRegister.h",
        ],
        "limitations": [
            "真实分片算法源文件直接参与编译；QObject 与 Qt 类型注册仅为空依赖替身，未执行 Qt 信号或 MOC。",
            "重组循环属于测试断言适配器，不是服务端业务重组实现。",
            "未执行 CCtpTransport、Channel 交付、真实日志或完整 CTP 系统。",
        ],
    },
}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def git(repo: Path, *args: str) -> str:
    result = subprocess.run(["git", "-C", str(repo), *args], text=True, encoding="utf-8", errors="replace", capture_output=True, timeout=30)
    return result.stdout.strip() if result.returncode == 0 else ""


def run(command: list[str] | str, log_path: Path, commands: list[dict], append: bool = True, env: dict[str, str] | None = None) -> subprocess.CompletedProcess:
    printable = command if isinstance(command, str) else subprocess.list2cmdline(command)
    commands.append({"command": printable, "started_at": datetime.now(timezone.utc).isoformat()})
    result = subprocess.run(command, cwd=ROOT, text=True, encoding="utf-8", errors="replace", capture_output=True, timeout=180, env=env)
    commands[-1].update({"exit_code": result.returncode, "finished_at": datetime.now(timezone.utc).isoformat()})
    with log_path.open("a" if append else "w", encoding="utf-8") as log:
        log.write(f"$ {printable}\nexit_code={result.returncode}\n")
        if result.stdout:
            log.write("--- stdout ---\n" + result.stdout)
        if result.stderr:
            log.write("--- stderr ---\n" + result.stderr)
        log.write("\n")
    return result


def build_environment() -> tuple[dict[str, str], dict]:
    """Construct an x64 MSVC environment from verified install paths, without registry calls."""
    found = subprocess.run(
        [str(VSWHERE), "-latest", "-products", "*", "-find", r"VC\Tools\MSVC\**\bin\Hostx64\x64\cl.exe"],
        text=True, encoding="utf-8", errors="replace", capture_output=True, timeout=30,
    )
    if found.returncode != 0 or not found.stdout.strip():
        raise RuntimeError(f"Cannot locate MSVC cl.exe: {found.stderr.strip()}")
    compiler = Path(found.stdout.splitlines()[0])
    msvc_root = compiler.parents[3]
    sdk_versions = sorted(
        (path for path in (WINDOWS_KITS / "Include").iterdir() if (path / "ucrt/stdlib.h").exists()),
        key=lambda path: tuple(int(part) for part in path.name.split(".")),
    )
    if not sdk_versions:
        raise RuntimeError(f"Cannot locate a Windows SDK under {WINDOWS_KITS}")
    sdk_include = sdk_versions[-1]
    sdk_version = sdk_include.name
    sdk_bin = WINDOWS_KITS / "bin" / sdk_version / "x64"
    sdk_lib = WINDOWS_KITS / "Lib" / sdk_version
    rc = sdk_bin / "rc.exe"
    mt = sdk_bin / "mt.exe"
    required = [compiler, CMAKE, NINJA, rc, mt, sdk_lib / "ucrt/x64/ucrt.lib", sdk_lib / "um/x64/kernel32.lib"]
    missing = [str(path) for path in required if not path.exists()]
    if missing:
        raise RuntimeError("Missing toolchain files: " + ", ".join(missing))

    include_dirs = [
        msvc_root / "include",
        sdk_include / "ucrt",
        sdk_include / "shared",
        sdk_include / "um",
        sdk_include / "winrt",
        sdk_include / "cppwinrt",
    ]
    lib_dirs = [msvc_root / "lib/x64", sdk_lib / "ucrt/x64", sdk_lib / "um/x64"]
    path_dirs = [compiler.parent, sdk_bin, CMAKE.parent, NINJA.parent]
    env = os.environ.copy()
    env["PATH"] = os.pathsep.join(str(path) for path in path_dirs) + os.pathsep + env.get("PATH", "")
    env["INCLUDE"] = os.pathsep.join(str(path) for path in include_dirs if path.exists())
    env["LIB"] = os.pathsep.join(str(path) for path in lib_dirs)
    env["LIBPATH"] = env["LIB"]
    env["WindowsSdkDir"] = str(WINDOWS_KITS) + "\\"
    env["WindowsSDKVersion"] = sdk_version + "\\"
    env["UCRTVersion"] = sdk_version
    env["VCToolsInstallDir"] = str(msvc_root) + "\\"
    env["Platform"] = "x64"
    env["VSLANG"] = "1033"
    info = {
        "initialization": "explicit_verified_paths_without_registry_or_vcvars",
        "compiler": str(compiler),
        "msvc_root": str(msvc_root),
        "windows_sdk_version": sdk_version,
        "resource_compiler": str(rc),
        "manifest_tool": str(mt),
        "cmake": str(CMAKE),
        "ninja": str(NINJA),
        "include_directories": [str(path) for path in include_dirs if path.exists()],
        "library_directories": [str(path) for path in lib_dirs],
    }
    return env, info


def source_provenance(spec: dict) -> dict:
    repos = {}
    for name, path in spec["repositories"].items():
        repos[name] = {
            "path": str(path),
            "git_root": git(path, "rev-parse", "--show-toplevel"),
            "branch": git(path, "branch", "--show-current"),
            "commit": git(path, "rev-parse", "HEAD"),
            "dirty": bool(git(path, "status", "--porcelain=v1")),
        }
    sources = []
    for repo_name, relative in spec["sources"]:
        repo = spec["repositories"][repo_name]
        path = repo / relative
        sources.append({
            "repository": repo_name,
            "commit": repos[repo_name]["commit"],
            "path": str(path),
            "relative_path": relative,
            "sha256": sha256(path),
            "worktree_status": git(repo, "status", "--porcelain=v1", "--", relative),
        })
    adapters = []
    for relative in spec["adapter"]:
        path = EXPERIMENT / relative
        adapters.append({"path": str(path), "relative_path": relative, "sha256": sha256(path)})
    return {"repositories": repos, "sources": sources, "adapter": adapters}


def main() -> int:
    try:
        build_env, toolchain = build_environment()
    except (OSError, RuntimeError, subprocess.TimeoutExpired) as error:
        print(f"Missing build prerequisite: {error}", file=sys.stderr)
        return 2
    RESULTS.mkdir(parents=True, exist_ok=True)
    (RESULTS / "bytes").mkdir(exist_ok=True)
    commands: list[dict] = []
    build_log = RESULTS / "build.log"
    build_log.write_text("", encoding="utf-8")
    execution_log = RESULTS / "execution.log"
    execution_log.write_text("", encoding="utf-8")

    configure = [
        str(CMAKE), "--fresh", "-S", str(EXPERIMENT), "-B", str(BUILD), "-G", "Ninja",
        f"-DCMAKE_MAKE_PROGRAM={NINJA.as_posix()}", "-DCMAKE_BUILD_TYPE=Debug", f"-DCTP_ROOT={CTP.as_posix()}",
        f"-DCMAKE_RC_COMPILER={Path(toolchain['resource_compiler']).as_posix()}", f"-DCMAKE_MT={Path(toolchain['manifest_tool']).as_posix()}",
    ]
    build = [str(CMAKE), "--build", str(BUILD), "--verbose"]
    configured = run(configure, build_log, commands, append=False, env=build_env)
    if configured.returncode != 0:
        print(configured.stdout + configured.stderr, file=sys.stderr)
        print(f"Configure failed; see {build_log}", file=sys.stderr)
        return configured.returncode
    built = run(build, build_log, commands, env=build_env)
    if built.returncode != 0:
        print(built.stdout + built.stderr, file=sys.stderr)
        print(f"Build failed; see {build_log}", file=sys.stderr)
        return built.returncode

    run_specs = [
        ("client_protocol_harness.exe", RESULTS / "client_protocol_result.json", None),
        ("server_fragmentation_harness.exe", RESULTS / "server_fragmentation_result.json", RESULTS / "bytes"),
    ]
    combined = {"total": 0, "passed": 0, "failed": 0}
    result_entries = []
    exit_code = 0
    for executable, result_path, bytes_dir in run_specs:
        exe = BUILD / executable
        command = [str(exe), str(result_path)] + ([str(bytes_dir)] if bytes_dir else [])
        completed = run(command, RESULTS / "execution.log", commands, append=True)
        if completed.returncode != 0 or not result_path.exists():
            exit_code = exit_code or (completed.returncode or 1)
            result_entries.append({"result": str(result_path), "exit_code": completed.returncode, "error": "missing result or execution failure"})
            continue
        document = json.loads(result_path.read_text(encoding="utf-8"))
        spec = SOURCE_MANIFEST[result_path.name]
        document["execution_class"] = spec["execution_class"]
        document["provenance"] = source_provenance(spec)
        document["build"] = {
            "generator": "Ninja",
            "configuration": "Debug",
            "cxx_standard": "C++17",
            "compiler": toolchain["compiler"],
            "cmake": str(CMAKE),
            "toolchain": toolchain,
            "build_directory": str(BUILD),
            "executable": str(exe),
            "executable_sha256": sha256(exe),
            "reference_sources_modified": False,
        }
        document["limitations"] = spec["limitations"]
        document["process"] = {"exit_code": completed.returncode, "stdout": completed.stdout, "stderr": completed.stderr}
        if bytes_dir:
            binary_evidence = []
            for path in sorted(bytes_dir.glob("*.bin")):
                binary_evidence.append({"file": path.name, "size_bytes": path.stat().st_size, "sha256": sha256(path)})
            document["binary_evidence"] = binary_evidence
        result_path.write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        for key in combined:
            combined[key] += int(document["summary"][key])
        exit_code = exit_code or completed.returncode
        result_entries.append({
            "result": str(result_path),
            "result_sha256": sha256(result_path),
            "exit_code": completed.returncode,
            "summary": document["summary"],
            "execution_class": document["execution_class"],
        })

    summary = {
        "schema_version": "genesis.protocol-run-summary.v1",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "workspace": str(ROOT),
        "toolchain": toolchain,
        "reference_roots_read_only": [str(CTP)],
        "commands": commands,
        "results": result_entries,
        "summary": combined,
        "build_log": str(build_log),
        "execution_log": str(RESULTS / "execution.log"),
        "not_verified": [
            "完整 CTP configure/build/CTest",
            "CCtpTransport 的 Qt 信号交付和异常输入",
            "CCtpProxyChannel/CAG/InputChannel 建链",
            "业务消息按 serial 的真实重组",
            "真实 CTP 系统轨迹",
        ],
    }
    summary_path = RESULTS / "run_summary.json"
    summary_path.write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"summary": combined, "run_summary": str(summary_path), "results": result_entries}, ensure_ascii=False, indent=2))
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
