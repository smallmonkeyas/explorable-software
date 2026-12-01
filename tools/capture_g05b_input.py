from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
import re
import subprocess


ROOT = Path(__file__).resolve().parents[1]
EXECUTABLE = ROOT / "experiments/g05b_input/build-ninja/g05b_input.exe"
HARNESS = ROOT / "experiments/g05b_input/main.cpp"
OUTPUT = ROOT / "knowledge/g05b_input_experiment.json"
PUBLIC_OUTPUT = ROOT / "game/g05b_input_archive.json"
CTP_ROOT = Path("D:/prj/item/ctp")
SOURCE_FILES = [
    ("ctp_sdk_core", CTP_ROOT / "ctp_client/ctp_sdk_core", "src/framework/CCtpMsgOutBuffer.cpp", "executed_real_component"),
    ("ctp_common", CTP_ROOT / "ctp_common", "protocol/ctp/message.h", "executed_public_structure"),
    ("ctp_common", CTP_ROOT / "ctp_common", "protocol/ctp/protocol.h", "executed_protocol_layout"),
    ("ctp_sdk_core", CTP_ROOT / "ctp_client/ctp_sdk_core", "src/modules/input_module/InputModule.cpp", "static_mapping_reference_only"),
]


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def public_archive(document: dict) -> dict:
    """Return the only experiment data that may enter a browser bundle."""
    return {
        key: document[key]
        for key in (
            "schema_version", "capture_id", "captured_at", "evidence_class",
            "presentation", "status", "checks", "process", "evidence_flags",
            "layouts", "messages", "key_namespaces", "fixtures", "limitations",
        )
    }


def key_values(line: str) -> dict[str, str | int]:
    result: dict[str, str | int] = {}
    for key, value in re.findall(r"([a-z_]+)=([^\s]+)", line):
        if key in {"serial", "ctp_serial", "serial_down", "serial_up"}:
            result[key] = value
        else:
            result[key] = int(value, 0) if re.fullmatch(r"-?(?:0x[0-9a-fA-F]+|\d+)", value) else value
    return result


def main() -> None:
    completed = subprocess.run(
        [str(EXECUTABLE)],
        cwd=EXECUTABLE.parent,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="strict",
        timeout=30,
        check=False,
    )
    if completed.returncode != 0:
        raise SystemExit(f"Real component failed with exit code {completed.returncode}; no archive written.")
    lines = completed.stdout.splitlines()
    checks = [line for line in lines if line.startswith("CHECK ")]
    if not checks or any(not line.endswith("=PASS") for line in checks):
        raise SystemExit("Real component did not produce an all-PASS check log; no archive written.")
    result_line = next((line for line in lines if line.startswith("RESULT ")), None)
    result = key_values(result_line or "")
    if result.get("failures") != 0 or result.get("status") != "PASS":
        raise SystemExit("Real component result is not PASS; no archive written.")

    evidence_line = next(line for line in lines if line.startswith("EVIDENCE "))
    layouts = {}
    for line in lines:
        if line.startswith("LAYOUT "):
            remainder = line[len("LAYOUT "):]
            name, values = remainder.split(" ", 1)
            layouts[name] = key_values(values)
    messages = {}
    for phase in ("down", "up"):
        app_line = next(line for line in lines if line.startswith(f"APP_MESSAGE {phase} "))
        proxy_line = next(line for line in lines if line.startswith(f"PROXY_FRAME {phase} "))
        messages[phase] = {
            "application": key_values(app_line[len(f"APP_MESSAGE {phase} "):]),
            "proxy": key_values(proxy_line[len(f"PROXY_FRAME {phase} "):]),
            "payload_hex": next(line[len(f"PAYLOAD_HEX {phase} "):] for line in lines if line.startswith(f"PAYLOAD_HEX {phase} ")),
            "application_hex": next(line[len(f"APP_HEX {phase} "):] for line in lines if line.startswith(f"APP_HEX {phase} ")),
            "frame_hex": next(line[len(f"FRAME_HEX {phase} "):] for line in lines if line.startswith(f"FRAME_HEX {phase} ")),
        }

    now = datetime.now(timezone.utc)
    document = {
        "schema_version": "ctp_world.g05b1.w-component-archive.v1",
        "capture_id": f"g05b1-w-{now.strftime('%Y%m%dT%H%M%S%fZ')}",
        "captured_at": now.isoformat().replace("+00:00", "Z"),
        "evidence_class": "real_component",
        "presentation": "archived_real_component_capture_not_current_rover_execution",
        "status": "passed_within_declared_scope",
        "checks": {"passed": len(checks), "total": len(checks)},
        "process": {"exit_code": completed.returncode, "timeout_seconds": 30},
        "artifact_sha256": {"executable": sha256(EXECUTABLE), "harness": sha256(HARNESS)},
        "source_files": [
            {
                "repository": repository,
                "relative_path": relative_path,
                "sha256": sha256(root / relative_path),
                "role": role,
            }
            for repository, root, relative_path, role in SOURCE_FILES
        ],
        "evidence_flags": key_values(evidence_line[len("EVIDENCE "):]),
        "layouts": layouts,
        "messages": messages,
        "key_namespaces": [
            {"name": "native_ctp_enum", "value": 17, "evidence_class": "static_source_inspection"},
            {"name": "set1_make", "value": "0x11", "evidence_class": "static_source_inspection"},
            {"name": "set1_break", "value": "0x91", "evidence_class": "static_source_inspection"},
            {"name": "windows_vk", "value": 87, "evidence_class": "static_source_inspection"},
            {"name": "x11_keycode", "value": 25, "evidence_class": "static_source_inspection"},
        ],
        "fixtures": {"proxy_id": 7, "serial_down": "1", "serial_up": "2", "byte_order": "little_endian"},
        "limitations": [
            "归档只证明本次独立进程直接执行真实 CCtpMsgOutBuffer 与公共 W 结构，不是当前 Rover 操作的生产调用。",
            "InputModule 未执行；W 映射仍是 static_source_inspection。",
            "Channel、TcpSocket、CAG、Guest、生产 Display 和端到端业务均未执行。",
            "serial=1/2 与 Proxy id=7 是实验夹具值，不属于玩家当前连接。",
            "布局仅绑定所列实际文件哈希和既有 Windows/x64 小端实验边界，其他 ABI 未验证。",
        ],
    }
    OUTPUT.write_text(json.dumps(document, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    PUBLIC_OUTPUT.write_text(json.dumps(public_archive(document), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "output": OUTPUT.relative_to(ROOT).as_posix(),
        "public_output": PUBLIC_OUTPUT.relative_to(ROOT).as_posix(),
        "capture_id": document["capture_id"],
        "checks": document["checks"],
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
