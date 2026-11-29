#!/usr/bin/env python3
"""Independently re-check protocol bytes, binary evidence, provenance and reference Git state."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import struct
import subprocess
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[1]
RESULTS = ROOT / "experiments/protocol/results"
OUTPUT = RESULTS / "verification_report.json"
CHECKS: list[dict] = []


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def artifact_path(value: str) -> Path:
    """Resolve historical absolute paths and new workspace-relative paths explicitly."""
    path = Path(value)
    return path if path.is_absolute() else ROOT / path


def write_report(result: str, error: str | None = None) -> dict:
    names = [item["name"] for item in CHECKS]
    passed = sum(item["passed"] for item in CHECKS)
    report = {
        "schema_version": "genesis.protocol-verification.v1",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "result": result,
        "checks": CHECKS,
        "summary": {"total": len(CHECKS), "passed": passed, "failed": len(CHECKS) - passed},
        "unique_check_names": len(names) == len(set(names)),
        "scope": [
            "独立重算字节布局、TCP 流拼接、大二进制分片重组和 SHA-256。",
            "比较所有 10 个参考仓库采集前后的 branch、HEAD 与 porcelain 状态。",
            "不验证 CCtpTransport、真实业务重组、建链、Qt 信号或完整 CTP 系统。",
        ],
    }
    if error is not None:
        report["error"] = error
    OUTPUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return report


def binary(hex_text: str) -> bytes:
    return bytes.fromhex(hex_text)


def git(repo: Path, *args: str) -> str:
    result = subprocess.run(["git", "-C", str(repo), *args], text=True, encoding="utf-8", errors="replace", capture_output=True, timeout=30)
    if result.returncode != 0:
        raise RuntimeError(f"Git check failed for {repo}: {result.stderr}")
    return result.stdout.strip()


def main() -> int:
    checks = CHECKS

    def check(name: str, condition: bool) -> None:
        checks.append({"name": name, "passed": bool(condition)})

    client_path = RESULTS / "client_protocol_result.json"
    server_path = RESULTS / "server_fragmentation_result.json"
    summary = json.loads((RESULTS / "run_summary.json").read_text(encoding="utf-8"))
    baseline = json.loads((ROOT / "baseline/baseline.json").read_text(encoding="utf-8"))
    client = json.loads(client_path.read_text(encoding="utf-8"))
    server = json.loads(server_path.read_text(encoding="utf-8"))
    check("aggregate_8_of_8_passed", summary["summary"] == {"total": 8, "passed": 8, "failed": 0})
    check("both_harness_processes_exited_zero", client["process"]["exit_code"] == 0 and server["process"]["exit_code"] == 0)
    for listed in summary["results"]:
        check(f"result_hash_stable:{Path(listed['result']).name}", sha256(artifact_path(listed["result"])) == listed["result_sha256"])

    client_cases = {case["name"]: case["details"] for case in client["cases"]}
    layout = client_cases["layout_constants"]
    check("layout_4_and_19_bytes", layout["proxy_header_size"] == 4 and layout["ctp_data_header_size"] == 19)
    normal = client_cases["normal_message_and_actual_bytes"]
    payload = binary(normal["payload_hex"])
    ctp = struct.pack("<QHIIB", normal["serial"], normal["message_type"], len(payload), 0, 0) + payload
    proxy = struct.pack("<BBH", 10, 7, len(ctp)) + ctp
    check("client_ctp_bytes_reparsed", binary(normal["ctp_frame_hex"]) == ctp)
    check("client_proxy_bytes_reparsed", binary(normal["full_proxy_frame_hex"]) == proxy)

    tcp = client_cases["tcp_header_body_splits_and_consecutive_frames"]
    sent = b"".join(binary(chunk["hex"]) for chunk in tcp["send_chunks"])
    expected = b"".join(binary(value) for value in tcp["expected_frame_hex"])
    received = [binary(value["full_frame_hex"]) for value in tcp["received_frames"]]
    check("tcp_chunks_reconstruct_exact_stream", sent == expected)
    check("two_received_frames_equal_expected", received == [binary(value) for value in tcp["expected_frame_hex"]])
    check("tcp_split_pattern_verified", [chunk["size"] for chunk in tcp["send_chunks"]] == [2, 5, 7, 1, 39])
    check("real_distinct_sender_receiver_tids", tcp["sender_tid"] > 0 and tcp["receiver_tid"] > 0 and tcp["sender_tid"] != tcp["receiver_tid"])
    check("tcp_not_mislabeled_as_business_reassembly", tcp["tcp_chunks_are_not_ctp_fragments"] and not tcp["business_reassembly_verified"])

    server_cases = {case["name"]: case["details"] for case in server["cases"]}
    boundaries = server_cases["legal_fragment_boundaries"]["cases"]
    check("fragment_boundary_counts", [case["segment_count"] for case in boundaries] == [1, 2, 4])
    check("fragment_boundary_input_sizes", [case["input_size"] for case in boundaries] == [65516, 65517, 200000])
    check("one_byte_continuation_at_boundary", boundaries[1]["segments"][1]["payload_size"] == 1 and boundaries[1]["segments"][1]["proxy_data_len"] == 1)
    check("large_fragment_layout", [segment["frame_size"] for segment in boundaries[2]["segments"]] == [65539, 65539, 65539, 3418])
    limits = server_cases["invalid_and_single_message_limits"]
    check("single_message_limit_distinct_from_fragment_capacity", limits["single_message_max_payload"] == 65512 and server_cases["legal_fragment_boundaries"]["first_segment_payload_capacity"] == 65516)

    bytes_dir = RESULTS / "bytes"
    for evidence in server["binary_evidence"]:
        path = bytes_dir / evidence["file"]
        check(f"binary_size:{evidence['file']}", path.stat().st_size == evidence["size_bytes"])
        check(f"binary_hash:{evidence['file']}", sha256(path) == evidence["sha256"])
    original = (bytes_dir / "server_large_input.bin").read_bytes()
    reassembled = (bytes_dir / "server_large_reassembled.bin").read_bytes()
    check("large_input_pattern_complete", original == bytes(index % 256 for index in range(200000)))
    check("adapter_reassembly_complete", reassembled == original)
    segments = [(bytes_dir / f"server_large_segment_{index}.bin").read_bytes() for index in range(4)]
    serial, message_type, declared_size, sub_list, encrypted = struct.unpack("<QHIIB", segments[0][4:23])
    check("large_first_ctp_header", message_type == 1001 and declared_size == 200000 and sub_list == 0 and encrypted == 0 and serial > 0)
    reconstructed = segments[0][23:] + b"".join(segment[4:] for segment in segments[1:])
    check("independent_segment_reconstruction", reconstructed == original)
    check("only_first_large_segment_has_ctp_header", segments[1][4] == original[65516] and segments[2][4] == original[131051] and segments[3][4] == original[196586])

    seen_sources: set[str] = set()
    for component, document in (("client", client), ("server", server)):
        check(f"executable_hash:{component}", sha256(artifact_path(document["build"]["executable"])) == document["build"]["executable_sha256"])
        for source in document["provenance"]["sources"]:
            if source["path"] not in seen_sources:
                seen_sources.add(source["path"])
                check(f"source_unchanged:{source['path']}", sha256(artifact_path(source["path"])) == source["sha256"])
        for adapter in document["provenance"]["adapter"]:
            check(f"adapter_hash:{component}:{adapter['relative_path']}", sha256(artifact_path(adapter["path"])) == adapter["sha256"])

    for name, recorded in baseline["repositories"].items():
        repo = Path(recorded["path"])
        check(f"repo_commit_same:{name}", git(repo, "rev-parse", "HEAD") == recorded["commit"])
        check(f"repo_branch_same:{name}", git(repo, "branch", "--show-current") == (recorded["branch"] or ""))
        check(f"repo_status_same:{name}", git(repo, "status", "--porcelain=v1").splitlines() == recorded["status_porcelain"])

    names = [item["name"] for item in checks]
    result = "passed" if all(item["passed"] for item in checks) and len(names) == len(set(names)) else "failed"
    report = write_report(result)
    print(json.dumps({"result": report["result"], "summary": report["summary"], "unique_check_names": report["unique_check_names"], "output": str(OUTPUT)}, ensure_ascii=False, indent=2))
    return 0 if result == "passed" else 1


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        report = write_report("failed", f"{type(error).__name__}: {error}")
        print(json.dumps({"result": "failed", "summary": report["summary"], "error": report["error"], "output": str(OUTPUT)}, ensure_ascii=False, indent=2))
        raise SystemExit(1)
