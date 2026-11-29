#!/usr/bin/env python3
"""Transform verified CTP component results into renderer-independent world observations."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[1]
RESULTS = ROOT / "experiments/protocol/results"
OUTPUT = ROOT / "observations/protocol_world.json"
RESULT_FILES = [RESULTS / "client_protocol_result.json", RESULTS / "server_fragmentation_result.json"]


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


class ObservationBuilder:
    def __init__(self) -> None:
        self.entities: list[dict] = []
        self.events: list[dict] = []
        self.entity_ids: set[str] = set()

    def entity(self, run_id: str, stable_key: str, kind: str, layer: str, state: dict, status: str = "passed") -> str:
        entity_id = f"{stable_key}@{run_id}"
        if entity_id not in self.entity_ids:
            self.entity_ids.add(entity_id)
            self.entities.append({
                "entity_id": entity_id,
                "stable_key": stable_key,
                "run_id": run_id,
                "kind": kind,
                "layer": layer,
                "execution_subject": "real_component",
                "state": state,
                "verification_status": status,
            })
        return entity_id

    def event(self, run: dict, case_name: str, event_type: str, attributes: dict,
              subjects: list[str], objects: list[str] | None = None, status: str = "passed",
              thread_id: int | None = None, thread_status: str = "not_captured",
              binary_files: list[dict] | None = None) -> str:
        sequence = len(self.events)
        event_id = f"{run['run_id']}:event:{sequence:04d}"
        self.events.append({
            "event_id": event_id,
            "run_id": run["run_id"],
            "event_type": event_type,
            "sequence": sequence,
            "execution_subject": "real_component",
            "verification_status": status,
            "time": {"wall_clock": None, "monotonic_ns": None, "capture_status": "not_captured"},
            "execution_context": {
                "process_id": None,
                "thread_id": thread_id,
                "thread_capture_status": thread_status,
                "adapter": run["adapter_description"],
            },
            "subject_entity_ids": subjects,
            "object_entity_ids": objects or [],
            "attributes": attributes,
            "causality": {"status": "not_established", "parent_event_ids": []},
            "evidence": {
                "evidence_type": "real_component_execution",
                "result_file": run["result_file"],
                "case_name": case_name,
                "binary_files": binary_files or [],
            },
        })
        return event_id


def execution_window(summary: dict, result_path: Path) -> dict:
    for command in summary["commands"]:
        if result_path.name in command["command"] and ".exe" in command["command"]:
            return {
                "started_at": command["started_at"],
                "finished_at": command["finished_at"],
                "scope": "whole_harness_process_not_individual_events",
            }
    return {"started_at": None, "finished_at": None, "scope": "whole_harness_process_not_individual_events"}


def convert_client(builder: ObservationBuilder, run: dict, document: dict) -> None:
    run_id = run["run_id"]
    component = builder.entity(run_id, "ctp.component.client-protocol", "CCtpMsgOutBuffer/CCtpMsgInBuffer/TcpSocket",
                               "software_component", {"harness": document["harness"]})
    cases = {case["name"]: case for case in document["cases"]}
    for case in document["cases"]:
        builder.event(run, case["name"], "experiment.case.completed", {"details": case["details"]}, [component],
                      status="passed" if case["passed"] else "failed")

    case = cases["normal_message_and_actual_bytes"]
    details = case["details"]
    message = builder.entity(run_id, "ctp.message.client-normal", "ctp_application_message", "ctp_application_message", {
        "serial": details["serial"], "type": details["message_type"], "payload_hex": details["payload_hex"],
    })
    frame = builder.entity(run_id, "ctp.proxy-frame.client-normal", "encoded_proxy_frame", "proxy_frame", {
        "full_frame_hex": details["full_proxy_frame_hex"], "ctp_frame_hex": details["ctp_frame_hex"],
    })
    builder.event(run, case["name"], "protocol.proxy_frame.encoded", {
        "duplicate_proxy_add_accepted": details["duplicate_proxy_add_accepted"],
        "proxy_remove_restores_ctp_view": details["proxy_remove_restores_ctp_view"],
    }, [component], [message, frame])

    case = cases["tcp_header_body_splits_and_consecutive_frames"]
    details = case["details"]
    for chunk in details["send_chunks"]:
        chunk_entity = builder.entity(run_id, f"ctp.tcp-chunk.{chunk['index']}", "tcp_send_chunk", "tcp_input_chunk", {
            "index": chunk["index"], "size": chunk["size"], "hex": chunk["hex"],
        })
        builder.event(run, case["name"], "transport.tcp_chunk.sent", {
            "index": chunk["index"], "size": chunk["size"],
            "semantic_boundary": "test_sender_chunk_not_ctp_application_fragment",
        }, [component], [chunk_entity], thread_id=details["sender_tid"], thread_status="real_windows_tid")
    for index, received in enumerate(details["received_frames"]):
        message = builder.entity(run_id, f"ctp.message.tcp-received.{index}", "received_ctp_message", "ctp_application_message", received["ctp"])
        frame = builder.entity(run_id, f"ctp.proxy-frame.tcp-received.{index}", "received_proxy_frame", "proxy_frame", {
            "proxy": received["proxy"], "full_frame_hex": received["full_frame_hex"],
        })
        builder.event(run, case["name"], "protocol.proxy_frame.received", {
            "index": index, "header_wait_ms": received["header_wait_ms"],
            "exact_size_recv_orchestration": True,
            "business_reassembly_verified": details["business_reassembly_verified"],
        }, [component], [message, frame], thread_id=details["receiver_tid"], thread_status="real_windows_tid")


def convert_server(builder: ObservationBuilder, run: dict, document: dict) -> None:
    run_id = run["run_id"]
    component = builder.entity(run_id, "ctp.component.server-fragmentation", "CCtpMsgOutBuffer", "software_component", {
        "harness": document["harness"], "qt_and_logging_dependencies": "compile/link stubs only",
    })
    cases = {case["name"]: case for case in document["cases"]}
    for case in document["cases"]:
        builder.event(run, case["name"], "experiment.case.completed", {"details": case["details"]}, [component],
                      status="passed" if case["passed"] else "failed")

    binary_by_name = {item["file"]: item for item in document.get("binary_evidence", [])}
    fragment_groups = [("legal_fragment_boundaries", case) for case in cases["legal_fragment_boundaries"]["details"]["cases"]]
    fragment_groups.append(("large_message_binary_evidence", {
        "input_size": 200000,
        "segment_count": len(cases["large_message_binary_evidence"]["details"]["segments"]),
        "segments": cases["large_message_binary_evidence"]["details"]["segments"],
        "binary_evidence": True,
    }))
    for case_name, group in fragment_groups:
        for segment in group["segments"]:
            index = segment["index"]
            stable_key = f"ctp.fragment.{case_name}.{group['input_size']}.{index}"
            fragment = builder.entity(run_id, stable_key, "ctp_application_fragment", "ctp_application_fragment", segment)
            binary_files = []
            if group.get("binary_evidence"):
                name = f"server_large_segment_{index}.bin"
                binary_files.append(binary_by_name[name])
            builder.event(run, case_name, "protocol.application_fragment.produced", {
                "input_size": group["input_size"], "segment_index": index,
                "fragment_is_also_one_proxy_frame": True,
                "business_reassembly": "test_adapter_assertion_only" if group.get("binary_evidence") else "not_executed",
            }, [component], [fragment], binary_files=binary_files)


def main() -> int:
    summary_path = RESULTS / "run_summary.json"
    summary = json.loads(summary_path.read_text(encoding="utf-8"))
    builder = ObservationBuilder()
    source_runs = []
    for result_path in RESULT_FILES:
        raw_hash = sha256(result_path)
        listed = next(item for item in summary["results"] if Path(item["result"]) == result_path)
        if listed["result_sha256"] != raw_hash:
            raise RuntimeError(f"Result changed after run summary was written: {result_path}")
        document = json.loads(result_path.read_text(encoding="utf-8"))
        run = {
            "run_id": "run_" + raw_hash[:16],
            "result_file": str(result_path),
            "result_sha256": raw_hash,
            "execution_class": document["execution_class"],
            "provenance": document["provenance"],
            "build": document["build"],
            "process": document["process"],
            "execution_window": execution_window(summary, result_path),
            "limitations": document["limitations"],
            "adapter_description": "test orchestration and explicit dependency stubs; see source_runs.provenance.adapter",
        }
        source_runs.append({key: value for key, value in run.items() if key != "adapter_description"})
        if result_path.name.startswith("client_"):
            convert_client(builder, run, document)
        else:
            convert_server(builder, run, document)

    output = {
        "schema_version": "genesis.unified-observation.v1",
        "observation_id": "obs_" + hashlib.sha256("".join(run["run_id"] for run in source_runs).encode("ascii")).hexdigest()[:16],
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "world": {
            "world_id": "ctp-world-genesis-protocol-lab",
            "world_version": "world-v0.1-protocol-evidence",
            "rendering_coupling": "decoupled_observation_data",
        },
        "source_runs": source_runs,
        "entities": builder.entities,
        "events": builder.events,
        "limitations": [
            "事件 sequence 是转换后的确定性输出顺序，不是真实时间轴或因果证明。",
            "仅 TCP 发送/接收事件使用 harness 实际采集的 Windows TID；其余线程和时间未采集，保持 null。",
            "所有 causality 均为 not_established；不得从数组顺序推断因果。",
            "该数据可直接驱动调试实体，但不构成正式游戏原型或真实 CTP 系统轨迹。",
        ],
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(output, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "output": str(OUTPUT), "observation_id": output["observation_id"],
        "source_runs": len(source_runs), "entities": len(builder.entities), "events": len(builder.events),
        "real_tid_events": sum(event["execution_context"]["thread_capture_status"] == "real_windows_tid" for event in builder.events),
        "unestablished_causality_events": sum(event["causality"]["status"] == "not_established" for event in builder.events),
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
