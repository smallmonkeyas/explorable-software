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

ROOT = Path(__file__).resolve().parents[1]
REQUEST_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$")
WINDOWS_RESERVED_NAME = re.compile(r"^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)", re.IGNORECASE)


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


class RequestConflict(ValueError):
    pass


class ProtocolExecutionService:
    def __init__(self, executable: Path, evidence_root: Path, build_provenance: Path | None = None, command_prefix: list[str] | None = None, source_variant: str = "reference") -> None:
        self.executable = executable.resolve()
        self.source_variant = source_variant
        self.command_prefix = command_prefix or [str(self.executable)]
        self.evidence_root = evidence_root.resolve()
        self.build_provenance = build_provenance
        self._lock = threading.RLock()
        self._records: dict[str, dict[str, Any]] = {}
        if not self.executable.is_file():
            raise FileNotFoundError(f"Real protocol bridge is missing: {self.executable}")
        self.build = json.loads(build_provenance.read_text(encoding="utf-8")) if build_provenance and build_provenance.exists() else None
        self.evidence_root.mkdir(parents=True, exist_ok=True)

    def normalize(self, request: dict[str, Any]) -> tuple[dict[str, Any], bytes, str]:
        if not isinstance(request, dict):
            raise ValueError("Request body must be a JSON object")
        request_id = request.get("request_id")
        if not isinstance(request_id, str) or not REQUEST_ID.fullmatch(request_id) or WINDOWS_RESERVED_NAME.match(request_id) or request_id.endswith("."):
            raise ValueError("request_id must be 1-80 safe ASCII characters and a portable directory name")
        has_hex = "payload_hex" in request
        has_text = "payload_text" in request
        if has_hex == has_text:
            raise ValueError("Provide exactly one of payload_hex or payload_text")
        if has_hex:
            value = request["payload_hex"]
            if not isinstance(value, str) or len(value) % 2:
                raise ValueError("payload_hex must be an even-length string")
            try:
                payload = bytes.fromhex(value)
            except ValueError as error:
                raise ValueError("payload_hex contains non-hexadecimal characters") from error
        else:
            value = request["payload_text"]
            if not isinstance(value, str):
                raise ValueError("payload_text must be a string")
            payload = value.encode("utf-8")
        if not 1 <= len(payload) <= 200000:
            raise ValueError("Payload size must be between 1 and 200000 bytes")
        message_type = request.get("message_type", 1001)
        proxy_id = request.get("proxy_id", 11)
        timeout_ms = request.get("timeout_ms", 3000)
        if isinstance(message_type, bool) or not isinstance(message_type, int) or not 1 <= message_type <= 65535:
            raise ValueError("message_type must be an integer in [1, 65535]")
        if isinstance(proxy_id, bool) or not isinstance(proxy_id, int) or not 0 <= proxy_id <= 255:
            raise ValueError("proxy_id must be an integer in [0, 255]")
        if isinstance(timeout_ms, bool) or not isinstance(timeout_ms, int) or not 100 <= timeout_ms <= 10000:
            raise ValueError("timeout_ms must be an integer in [100, 10000]")
        normalized = {
            "request_id": request_id,
            "payload_sha256": hashlib.sha256(payload).hexdigest(),
            "payload_size": len(payload),
            "message_type": message_type,
            "proxy_id": proxy_id,
            "timeout_ms": timeout_ms,
        }
        fingerprint = hashlib.sha256(json.dumps(normalized, sort_keys=True, separators=(",", ":")).encode("utf-8")).hexdigest()
        return {"request_id": request_id, "message_type": message_type, "proxy_id": proxy_id, "timeout_ms": timeout_ms}, payload, fingerprint

    def _evidence_name(self, path: Path) -> str:
        try:
            return path.relative_to(ROOT).as_posix()
        except ValueError:
            return str(path)

    def _persist(self, record: dict[str, Any], response: dict[str, Any]) -> None:
        record["response"] = response
        record["updated_at"] = utc_now()
        evidence = Path(record["evidence_dir"])
        evidence.mkdir(parents=True, exist_ok=True)
        (evidence / "response.json").write_text(json.dumps(response, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        public_record = {key: value for key, value in record.items() if key not in {"process", "cancel_event", "response"}}
        (evidence / "record.json").write_text(json.dumps(public_record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    def _duplicate(self, record: dict[str, Any], fingerprint: str) -> tuple[int, dict[str, Any]]:
        if record["fingerprint"] != fingerprint:
            raise RequestConflict("request_id already refers to a different payload or protocol parameters")
        if record["status"] in {"queued", "running"}:
            return 202, {"schema_version": "ctp_world.execution_response.v1", "request_id": record["request_id"], "status": record["status"], "source_variant": self.source_variant, "idempotent_replay": True, "result": None}
        response = copy.deepcopy(record["response"])
        response["idempotent_replay"] = True
        response["original_completed_at"] = record["updated_at"]
        return 200 if response["status"] != "timeout" else 504, response

    def _artifacts(self, evidence: Path) -> dict[str, dict[str, Any]]:
        artifacts = {}
        for path in sorted(evidence.iterdir()):
            if path.is_file() and (path.name in {"input.bin", "result.json", "stdout.txt", "stderr.txt"} or path.name.startswith("segment_")):
                artifacts[path.name] = {"sha256": sha256(path), "size_bytes": path.stat().st_size}
        return artifacts

    def execute(self, request: dict[str, Any]) -> tuple[int, dict[str, Any]]:
        options, payload, fingerprint = self.normalize(request)
        request_id = options["request_id"]
        with self._lock:
            if request_id in self._records:
                return self._duplicate(self._records[request_id], fingerprint)
            evidence = self.evidence_root / request_id
            response_path = evidence / "response.json"
            record_path = evidence / "record.json"
            if response_path.exists() and record_path.exists():
                previous = json.loads(record_path.read_text(encoding="utf-8"))
                previous["response"] = json.loads(response_path.read_text(encoding="utf-8"))
                self._records[request_id] = previous
                return self._duplicate(previous, fingerprint)
            if evidence.exists():
                recovered_at = utc_now()
                error_message = "Recovered an interrupted request without a terminal record; partial artifacts preserved and the same request_id was not re-executed"
                response = {
                    "schema_version": "ctp_world.execution_response.v1",
                    "request_id": request_id,
                    "status": "failed",
                    "source_variant": self.source_variant,
                    "idempotent_replay": False,
                    "error": error_message,
                    "result": None,
                    "process": {"exit_code": None, "duration_ms": None, "model": "interrupted_request_recovery_without_reexecution"},
                    "provenance": {
                        "executable_sha256": sha256(self.executable),
                        "build_report": self._evidence_name(self.build_provenance) if self.build_provenance else None,
                        "source_scope": "recovery record only; no component execution was claimed",
                    },
                    "evidence": {"directory": self._evidence_name(evidence), "artifacts": self._artifacts(evidence)},
                }
                record = {
                    "request_id": request_id,
                    "fingerprint": fingerprint,
                    "status": "failed",
                    "created_at": recovered_at,
                    "updated_at": recovered_at,
                    "finished_at": recovered_at,
                    "evidence_dir": str(evidence),
                    "process": None,
                    "cancel_event": threading.Event(),
                    "response": response,
                    "error": error_message,
                }
                self._records[request_id] = record
                self._persist(record, response)
                return 200, response
            evidence.mkdir(parents=True, exist_ok=False)
            record = {
                "request_id": request_id,
                "fingerprint": fingerprint,
                "status": "queued",
                "created_at": utc_now(),
                "updated_at": utc_now(),
                "evidence_dir": str(evidence),
                "process": None,
                "cancel_event": threading.Event(),
                "response": None,
            }
            self._records[request_id] = record

        (evidence / "input.bin").write_bytes(payload)
        (evidence / "request.json").write_text(json.dumps({**options, "payload_sha256": hashlib.sha256(payload).hexdigest(), "payload_size": len(payload)}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        command = [
            *self.command_prefix,
            "--request-id", request_id,
            "--input", str(evidence / "input.bin"),
            "--output-dir", str(evidence),
            "--message-type", str(options["message_type"]),
            "--proxy-id", str(options["proxy_id"]),
        ]
        record["command"] = command
        executable_sha256 = sha256(self.executable)
        started = time.monotonic()
        record["status"] = "running"
        record["started_at"] = utc_now()
        # Anonymous files avoid pipe EOF waits without exposing evidence files to inherited handles.
        with tempfile.TemporaryFile() as stdout_file, tempfile.TemporaryFile() as stderr_file:
            process = subprocess.Popen(command, cwd=ROOT, stdout=stdout_file, stderr=stderr_file, creationflags=subprocess.CREATE_NEW_PROCESS_GROUP if os.name == "nt" else 0)
            record["process"] = process
            outcome = "succeeded"
            error_message = None
            while process.poll() is None:
                if record["cancel_event"].is_set():
                    outcome = "cancelled"
                    process.terminate()
                    break
                if (time.monotonic() - started) * 1000 >= options["timeout_ms"]:
                    outcome = "timeout"
                    error_message = f"Real component exceeded {options['timeout_ms']} ms"
                    process.terminate()
                    break
                time.sleep(0.01)
            try:
                process.wait(timeout=2)
            except subprocess.TimeoutExpired:
                process.kill()
                try:
                    process.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    outcome = "failed"
                    error_message = "Component process could not be reaped after kill"
            stdout_file.seek(0)
            stderr_file.seek(0)
            stdout = stdout_file.read().decode("utf-8", errors="replace")
            stderr = stderr_file.read().decode("utf-8", errors="replace")
        executable_sha256_after = sha256(self.executable)
        if outcome == "succeeded" and executable_sha256_after != executable_sha256:
            outcome = "failed"
            error_message = "Executable changed during execution; result rejected"
        duration_ms = round((time.monotonic() - started) * 1000, 3)
        (evidence / "stdout.txt").write_text(stdout, encoding="utf-8")
        (evidence / "stderr.txt").write_text(stderr, encoding="utf-8")
        if outcome == "succeeded" and process.returncode != 0:
            outcome = "failed"
            error_message = f"Bridge exited with {process.returncode}: {stderr.strip()}"

        component_result = None
        result_path = evidence / "result.json"
        if outcome == "succeeded":
            try:
                component_result = json.loads(result_path.read_text(encoding="utf-8"))
                if component_result.get("request_id") != request_id or component_result.get("status") != "succeeded":
                    raise ValueError("Component result identity or status mismatch")
            except Exception as error:
                outcome = "failed"
                error_message = f"Invalid component result: {error}"

        artifacts = self._artifacts(evidence)
        response = {
            "schema_version": "ctp_world.execution_response.v1",
            "request_id": request_id,
            "status": outcome,
            "source_variant": self.source_variant,
            "idempotent_replay": False,
            "error": error_message,
            "result": component_result,
            "process": {
                "exit_code": process.returncode,
                "duration_ms": duration_ms,
                "model": "fresh_component_process_per_request",
                "output_capture": "snapshot_at_component_exit",
                "process_tree_tracking": "not_managed",
            },
            "provenance": {
                "executable_sha256": executable_sha256,
                "executable_sha256_after": executable_sha256_after,
                "identity_stable_during_execution": executable_sha256 == executable_sha256_after,
                "build_report": self._evidence_name(self.build_provenance) if self.build_provenance else None,
                "source_scope": "current read-only CTP server source; thin local adapter; Qt and logging stubs" if self.source_variant == "reference" else "isolated 65534 algorithm copy only; never current reference CTP; Qt and logging stubs",
            },
            "evidence": {"directory": self._evidence_name(evidence), "artifacts": artifacts},
        }
        record["status"] = outcome
        record["finished_at"] = utc_now()
        record["error"] = error_message
        self._persist(record, response)
        record["process"] = None
        return (504 if outcome == "timeout" else 200), response

    def cancel(self, request_id: Any) -> tuple[int, dict[str, Any]]:
        if not isinstance(request_id, str) or not REQUEST_ID.fullmatch(request_id):
            raise ValueError("Invalid request_id")
        with self._lock:
            record = self._records.get(request_id)
            if record is None:
                return 404, {"request_id": request_id, "status": "not_found"}
            if record["status"] not in {"queued", "running"}:
                return 409, {"request_id": request_id, "status": record["status"], "error": "Execution is already terminal"}
            record["cancel_event"].set()
            return 202, {"request_id": request_id, "status": "cancellation_requested"}

    def health(self) -> dict[str, Any]:
        available = self.executable.is_file()
        return {
            "status": "ok",
            "real_bridge_available": available,
            "executable_sha256": sha256(self.executable) if available else None,
            "execution_class": "real_component",
            "source_scope": "current_reference_server" if self.source_variant == "reference" else "isolated_65534_not_current_ctp",
            "source_variant": self.source_variant,
        }
