from __future__ import annotations

import copy
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import threading
import time
from datetime import datetime, timezone
from typing import Any

from protocol_service import REQUEST_ID, WINDOWS_RESERVED_NAME

ROOT = Path(__file__).resolve().parents[1]
EXECUTABLE = ROOT / "experiments/g05b_input/build-ninja/g05b_input.exe"
HARNESS = ROOT / "experiments/g05b_input/main.cpp"
EVIDENCE_ROOT = ROOT / "runtime/g05b_input"
SCENARIO = "w_down_up_v1"
TIMEOUT_SECONDS = 30.0
RESPONSE_SCHEMA = "ctp_world.g05b_input_execution_response.v1"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def key_values(line: str) -> dict[str, str | int]:
    result: dict[str, str | int] = {}
    for key, value in re.findall(r"([a-z_]+)=([^\s]+)", line):
        if key in {"serial", "ctp_serial", "serial_down", "serial_up"}:
            result[key] = value
        else:
            result[key] = int(value, 0) if re.fullmatch(r"-?(?:0x[0-9a-fA-F]+|\d+)", value) else value
    return result


def one_line(lines: list[str], prefix: str) -> str:
    matches = [line for line in lines if line.startswith(prefix)]
    if len(matches) != 1:
        raise ValueError(f"Expected exactly one {prefix.strip()} line, found {len(matches)}")
    return matches[0][len(prefix):]


def normalized_hex(value: str) -> tuple[str, bytes]:
    value = value.strip()
    if not value or not re.fullmatch(r"[0-9A-Fa-f]{2}(?: [0-9A-Fa-f]{2})*", value):
        raise ValueError("Harness byte output must be non-empty space-separated octets")
    data = bytes.fromhex(value)
    return " ".join(f"{byte:02x}" for byte in data), data


def parse_harness_output(stdout: str) -> dict[str, Any]:
    lines = stdout.splitlines()
    checks = [line for line in lines if line.startswith("CHECK ")]
    if not checks or any(not re.fullmatch(r"CHECK [A-Za-z0-9_]+=PASS", line) for line in checks):
        raise ValueError("Harness did not produce an all-PASS check log")
    check_names = [line[len("CHECK "):-len("=PASS")] for line in checks]
    if len(set(check_names)) != len(check_names):
        raise ValueError("Harness check names must be unique")

    result = key_values(one_line(lines, "RESULT "))
    if result.get("failures") != 0 or result.get("status") != "PASS":
        raise ValueError("Harness result is not PASS")
    evidence = key_values(one_line(lines, "EVIDENCE "))
    expected_evidence = {
        "real_component": "CCtpMsgOutBuffer+ctp_common_key_messages",
        "input_module_executed": "false",
        "w_mapping_provenance": "static_source_inspection",
        "network_send_executed": "false",
        "byte_order": "little_endian",
    }
    if any(evidence.get(key) != value for key, value in expected_evidence.items()):
        raise ValueError("Harness evidence boundary does not match the fixed W down/up scenario")

    layouts: dict[str, dict[str, str | int]] = {}
    for line in lines:
        if line.startswith("LAYOUT "):
            remainder = line[len("LAYOUT "):]
            if " " not in remainder:
                raise ValueError("Malformed LAYOUT line")
            name, values = remainder.split(" ", 1)
            if name in layouts:
                raise ValueError(f"Duplicate LAYOUT {name}")
            layouts[name] = key_values(values)
    expected_layout_keys = {
        "CtpMsgcKeyDown": {"sizeof", "code_offset"},
        "CtpMsgcKeyUp": {"sizeof", "code_offset"},
        "CtpDataHeader": {"sizeof", "serial_offset", "type_offset", "size_offset", "sub_list_offset", "is_encrypted_offset"},
        "ProxyProtolHeader": {"sizeof", "cmd_offset", "id_offset", "data_len_offset"},
    }
    if set(layouts) != set(expected_layout_keys):
        raise ValueError("Harness layout set does not match the fixed scenario")
    for name, required in expected_layout_keys.items():
        if set(layouts[name]) != required or any(not isinstance(value, int) for value in layouts[name].values()):
            raise ValueError(f"Harness layout fields are invalid for {name}")

    messages: dict[str, Any] = {}
    for phase in ("down", "up"):
        application = key_values(one_line(lines, f"APP_MESSAGE {phase} "))
        proxy = key_values(one_line(lines, f"PROXY_FRAME {phase} "))
        payload_hex, payload = normalized_hex(one_line(lines, f"PAYLOAD_HEX {phase} "))
        application_hex, application_bytes = normalized_hex(one_line(lines, f"APP_HEX {phase} "))
        frame_hex, frame = normalized_hex(one_line(lines, f"FRAME_HEX {phase} "))
        expected_type = 101 if phase == "down" else 102
        expected_serial = "1" if phase == "down" else "2"
        expected_payload = bytes.fromhex("11000000" if phase == "down" else "91000000")
        if payload != expected_payload:
            raise ValueError(f"Unexpected {phase} W payload")
        if application.get("type") != expected_type or application.get("serial") != expected_serial:
            raise ValueError(f"Unexpected {phase} application identity")
        if application.get("has_proxy") != 0 or application.get("sub_list") != 0 or application.get("is_encrypted") != 0:
            raise ValueError(f"Unexpected {phase} application flags")
        if application.get("size") != len(payload) or application.get("data_size") != len(application_bytes):
            raise ValueError(f"Invalid {phase} application sizes")

        header = layouts["CtpDataHeader"]
        header_size = header["sizeof"]
        if len(application_bytes) != header_size + len(payload) or application_bytes[header_size:] != payload:
            raise ValueError(f"Invalid {phase} CtpDataHeader or payload boundary")

        def application_field(name: str, width: int) -> int:
            offset = header[name]
            return int.from_bytes(application_bytes[offset:offset + width], "little")

        if application_field("serial_offset", 8) != int(expected_serial):
            raise ValueError(f"Application serial bytes do not match {phase} text output")
        if application_field("type_offset", 2) != expected_type or application_field("size_offset", 4) != len(payload):
            raise ValueError(f"Application type/size bytes do not match {phase} text output")
        if application_field("sub_list_offset", 4) != 0 or application_field("is_encrypted_offset", 1) != 0:
            raise ValueError(f"Application flag bytes do not match {phase} text output")

        proxy_layout = layouts["ProxyProtolHeader"]
        proxy_size = proxy_layout["sizeof"]
        if proxy.get("cmd") != 10 or proxy.get("id") != 7:
            raise ValueError(f"Unexpected {phase} proxy fixture")
        if proxy.get("data_len") != len(application_bytes) or proxy.get("frame_size") != len(frame):
            raise ValueError(f"Invalid {phase} proxy sizes")
        if proxy.get("ctp_type") != expected_type or proxy.get("ctp_serial") != expected_serial or proxy.get("ctp_size") != len(payload):
            raise ValueError(f"Proxy CTP fields do not match {phase} application")
        expected_proxy = bytes((10, 7)) + len(application_bytes).to_bytes(2, "little")
        if len(frame) != proxy_size + len(application_bytes) or frame[:proxy_size] != expected_proxy or frame[proxy_size:] != application_bytes:
            raise ValueError(f"Proxy frame bytes do not preserve {phase} application")
        messages[phase] = {
            "application": application,
            "proxy": proxy,
            "payload_hex": payload_hex,
            "application_hex": application_hex,
            "frame_hex": frame_hex,
        }

    return {
        "evidence_class": "real_component",
        "presentation": "fresh_local_real_component_execution",
        "status": "passed_within_declared_scope",
        "checks": {"passed": len(checks), "total": len(checks)},
        "evidence_flags": {
            "real_component": "CCtpMsgOutBuffer+ctp_common_key_messages",
            "input_module_executed": False,
            "w_mapping_provenance": "static_source_inspection",
            "network_send_executed": False,
            "byte_order": "little_endian",
        },
        "layouts": layouts,
        "messages": messages,
        "fixtures": {
            "proxy_id": 7,
            "serial_down": "1",
            "serial_up": "2",
            "byte_order": "little_endian",
            "belongs_to_current_rover_session": False,
        },
        "execution_boundaries": {
            "input_module_executed": False,
            "network_send_executed": False,
            "channel_tcp_cag_guest_or_production_display_executed": False,
            "current_rover_session": False,
            "current_player_connection": False,
        },
        "limitations": [
            "本次响应来自新启动的本地独立 harness 进程，不是当前 Rover 会话或玩家连接中的生产调用。",
            "InputModule 未执行；W 映射仍是 static_source_inspection。",
            "Channel、TcpSocket、CAG、Guest、生产 Display 和端到端业务均未执行，未发送网络数据。",
            "serial=1/2、W make/break=0x11/0x91 与 Proxy id=7 是固定实验夹具值，不属于玩家当前连接。",
            "布局只绑定本响应记录的 executable/harness 哈希及既有 Windows/x64 小端实验边界，其他 ABI 未验证。",
        ],
    }


class G05BInputError(ValueError):
    def __init__(self, http_status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.http_status = http_status
        self.code = code
        self.message = message

    def to_dict(self) -> dict[str, Any]:
        return {
            "schema_version": RESPONSE_SCHEMA,
            "status": "unavailable" if self.http_status == 503 else "rejected",
            "error_code": self.code,
            "error": self.message,
            "result": None,
        }


class G05BInputService:
    def __init__(
        self,
        executable: Path = EXECUTABLE,
        harness: Path = HARNESS,
        evidence_root: Path = EVIDENCE_ROOT,
        command_prefix: list[str] | None = None,
    ) -> None:
        self.executable = executable.resolve()
        self.harness = harness.resolve()
        self.evidence_root = evidence_root.resolve()
        self.command = list(command_prefix) if command_prefix is not None else [str(self.executable)]
        self.timeout_seconds = TIMEOUT_SECONDS
        self._lock = threading.RLock()
        self._records: dict[str, dict[str, Any]] = {}
        self.evidence_root.mkdir(parents=True, exist_ok=True)

    def normalize(self, request: dict[str, Any]) -> dict[str, str]:
        if not isinstance(request, dict):
            raise G05BInputError(422, "invalid_request", "Request body must be a JSON object")
        if set(request) != {"request_id", "scenario"}:
            raise G05BInputError(422, "invalid_request_fields", "Body must contain exactly request_id and scenario; executable, cwd, payload, environment, shell and output paths are server-fixed")
        request_id = request["request_id"]
        if not isinstance(request_id, str) or not REQUEST_ID.fullmatch(request_id) or WINDOWS_RESERVED_NAME.match(request_id) or request_id.endswith("."):
            raise G05BInputError(422, "invalid_request_id", "request_id must be 1-80 safe ASCII characters and a portable directory name")
        if request["scenario"] != SCENARIO:
            raise G05BInputError(422, "unsupported_scenario", f"scenario must be {SCENARIO}")
        return {"request_id": request_id, "scenario": SCENARIO}

    def _evidence_name(self, path: Path) -> str:
        try:
            return path.relative_to(ROOT).as_posix()
        except ValueError:
            return str(path)

    def _persist(self, record: dict[str, Any], response: dict[str, Any] | None = None) -> None:
        record["updated_at"] = utc_now()
        evidence = Path(record["evidence_dir"])
        if response is not None:
            record["response"] = response
            (evidence / "response.json").write_text(json.dumps(response, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        public_record = {key: value for key, value in record.items() if key != "response"}
        (evidence / "record.json").write_text(json.dumps(public_record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    def _duplicate(self, record: dict[str, Any]) -> tuple[int, dict[str, Any]]:
        if record["status"] in {"queued", "running"}:
            return 202, {
                "schema_version": RESPONSE_SCHEMA,
                "request_id": record["request_id"],
                "scenario": SCENARIO,
                "status": record["status"],
                "idempotent_replay": True,
                "result": None,
                "evidence": {"directory": self._evidence_name(Path(record["evidence_dir"]))},
            }
        response = copy.deepcopy(record["response"])
        response["idempotent_replay"] = True
        response["original_completed_at"] = record["finished_at"]
        return record["http_status"], response

    def _restore(self, request_id: str, evidence: Path) -> tuple[int, dict[str, Any]]:
        response_path = evidence / "response.json"
        record_path = evidence / "record.json"
        if not response_path.is_file() or not record_path.is_file():
            raise G05BInputError(409, "interrupted_request", "Partial evidence for this request_id is preserved; the fixed harness was not re-executed")
        try:
            record = json.loads(record_path.read_text(encoding="utf-8"))
            response = json.loads(response_path.read_text(encoding="utf-8"))
            if record.get("request_id") != request_id or record.get("scenario") != SCENARIO or response.get("request_id") != request_id:
                raise ValueError("request identity mismatch")
            if record.get("status") not in {"succeeded", "failed", "timeout"} or not isinstance(record.get("http_status"), int):
                raise ValueError("terminal status is invalid")
        except (OSError, ValueError, json.JSONDecodeError) as error:
            raise G05BInputError(409, "invalid_existing_evidence", f"Existing request evidence is invalid and was not overwritten: {error}") from error
        record["response"] = response
        self._records[request_id] = record
        return self._duplicate(record)

    def _artifacts(self, evidence: Path) -> dict[str, dict[str, Any]]:
        artifacts = {}
        for name in ("request.json", "stdout.txt", "stderr.txt"):
            path = evidence / name
            if path.is_file():
                artifacts[name] = {"sha256": sha256(path), "size_bytes": path.stat().st_size}
        return artifacts

    def execute(self, request: dict[str, Any]) -> tuple[int, dict[str, Any]]:
        normalized = self.normalize(request)
        request_id = normalized["request_id"]
        with self._lock:
            if request_id in self._records:
                return self._duplicate(self._records[request_id])
            evidence = self.evidence_root / request_id
            if evidence.exists():
                return self._restore(request_id, evidence)
            if not self.executable.is_file() or not self.harness.is_file():
                raise G05BInputError(503, "harness_unavailable", "Fixed G0.5b W harness executable or source is missing; no component execution was attempted")
            try:
                executable_before = sha256(self.executable)
                harness_before = sha256(self.harness)
            except OSError as error:
                raise G05BInputError(503, "harness_unavailable", f"Fixed G0.5b W harness cannot be read: {error}") from error
            evidence.mkdir(parents=False, exist_ok=False)
            record = {
                "request_id": request_id,
                "scenario": SCENARIO,
                "status": "queued",
                "created_at": utc_now(),
                "updated_at": utc_now(),
                "evidence_dir": str(evidence),
                "response": None,
            }
            self._records[request_id] = record
            self._persist(record)

        (evidence / "request.json").write_text(json.dumps(normalized, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        record["status"] = "running"
        record["started_at"] = utc_now()
        self._persist(record)
        started = time.monotonic()
        outcome = "succeeded"
        error_message = None
        http_status = 200
        exit_code = None
        stdout = b""
        stderr = b""

        with tempfile.TemporaryFile() as stdout_file, tempfile.TemporaryFile() as stderr_file:
            try:
                process = subprocess.Popen(
                    self.command,
                    cwd=self.executable.parent,
                    stdin=subprocess.DEVNULL,
                    stdout=stdout_file,
                    stderr=stderr_file,
                    shell=False,
                    creationflags=subprocess.CREATE_NEW_PROCESS_GROUP if os.name == "nt" else 0,
                )
                record["process_id"] = process.pid
                try:
                    exit_code = process.wait(timeout=self.timeout_seconds)
                except subprocess.TimeoutExpired:
                    outcome = "timeout"
                    http_status = 504
                    error_message = f"Fixed W harness exceeded {self.timeout_seconds} seconds"
                    process.terminate()
                    try:
                        process.wait(timeout=2)
                    except subprocess.TimeoutExpired:
                        process.kill()
                        process.wait(timeout=2)
                    exit_code = process.returncode
            except OSError as error:
                outcome = "failed"
                http_status = 500
                error_message = f"Fixed W harness could not start: {error}"
            stdout_file.seek(0)
            stderr_file.seek(0)
            stdout = stdout_file.read()
            stderr = stderr_file.read()

        duration_ms = round((time.monotonic() - started) * 1000, 3)
        (evidence / "stdout.txt").write_bytes(stdout)
        (evidence / "stderr.txt").write_bytes(stderr)
        try:
            executable_after = sha256(self.executable)
            harness_after = sha256(self.harness)
        except OSError as error:
            executable_after = None
            harness_after = None
            if outcome == "succeeded":
                outcome = "failed"
                http_status = 422
                error_message = f"Harness identity could not be verified after execution: {error}"
        identity_stable = executable_before == executable_after and harness_before == harness_after
        if outcome == "succeeded" and not identity_stable:
            outcome = "failed"
            http_status = 422
            error_message = "Executable or harness source changed during execution; output rejected"
        if outcome == "succeeded" and exit_code != 0:
            outcome = "failed"
            http_status = 422
            error_message = f"Fixed W harness exited with {exit_code}: {stderr.decode('utf-8', errors='replace').strip()}"

        component_result = None
        if outcome == "succeeded":
            try:
                component_result = parse_harness_output(stdout.decode("utf-8", errors="strict"))
            except (UnicodeDecodeError, ValueError, TypeError, KeyError, OverflowError) as error:
                outcome = "failed"
                http_status = 422
                error_message = f"Invalid fixed W harness output: {error}"

        response = {
            "schema_version": RESPONSE_SCHEMA,
            "request_id": request_id,
            "scenario": SCENARIO,
            "status": outcome,
            "idempotent_replay": False,
            "error": error_message,
            "result": component_result,
            "process": {
                "exit_code": exit_code,
                "duration_ms": duration_ms,
                "timeout_seconds": self.timeout_seconds,
                "model": "fresh_component_process_per_request",
                "arguments": [],
                "shell": False,
                "process_tree_tracking": "not_managed",
            },
            "provenance": {
                "executable": self._evidence_name(self.executable),
                "harness": self._evidence_name(self.harness),
                "executable_sha256": executable_before,
                "executable_sha256_after": executable_after,
                "harness_sha256": harness_before,
                "harness_sha256_after": harness_after,
                "identity_stable_during_execution": identity_stable,
                "source_scope": "fresh local real CCtpMsgOutBuffer harness process; not a current Rover session",
            },
            "evidence": {"directory": self._evidence_name(evidence), "artifacts": self._artifacts(evidence)},
        }
        record["status"] = outcome
        record["http_status"] = http_status
        record["finished_at"] = utc_now()
        record["error"] = error_message
        record.pop("process_id", None)
        self._persist(record, response)
        return http_status, response

    def health(self) -> dict[str, Any]:
        executable_available = self.executable.is_file()
        harness_available = self.harness.is_file()
        return {
            "status": "ok" if executable_available and harness_available else "unavailable",
            "scenario": SCENARIO,
            "real_harness_available": executable_available and harness_available,
            "executable_available": executable_available,
            "harness_source_available": harness_available,
            "executable_sha256": sha256(self.executable) if executable_available else None,
            "harness_sha256": sha256(self.harness) if harness_available else None,
            "evidence_root": self._evidence_name(self.evidence_root),
        }
