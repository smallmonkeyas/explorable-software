from __future__ import annotations

import json
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
import urllib.request
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from protocol_service import ProtocolExecutionService, RequestConflict
from server import make_server


class RealProtocolServiceTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary = tempfile.TemporaryDirectory()
        self.service = ProtocolExecutionService(
            ROOT / "experiments/protocol/build-bridge/ctp_protocol_bridge_current.exe",
            Path(self.temporary.name),
            ROOT / "experiments/interactive/results/bridge_build.json",
        )

    def tearDown(self) -> None:
        self.temporary.cleanup()

    def execute(self, request_id: str, payload: bytes):
        return self.service.execute({"request_id": request_id, "payload_hex": payload.hex(), "message_type": 1001, "proxy_id": 11})

    def test_real_boundaries_generate_distinct_protocol_objects(self) -> None:
        for size, expected_segments, expected_frames in ((14, 1, [37]), (65516, 1, [65539]), (65517, 2, [65539, 5]), (200000, 4, [65539, 65539, 65539, 3418])):
            with self.subTest(size=size):
                payload = bytes(index % 256 for index in range(size))
                status, response = self.execute(f"real-{size}", payload)
                self.assertEqual(200, status)
                self.assertEqual("succeeded", response["status"])
                result = response["result"]
                self.assertEqual("real_component", result["execution_class"])
                self.assertEqual(expected_segments, result["segment_count"])
                self.assertEqual(expected_frames, [segment["frame_size"] for segment in result["segments"]])
                self.assertIsInstance(result["message"]["serial"], str)
                self.assertEqual(size, int(result["message"]["declared_size"]))
                self.assertTrue(result["verification"]["adapter_reassembly_matches_input"])
                for segment in result["segments"]:
                    self.assertEqual(segment["frame_size"] * 2, len(segment["frame_hex"]))
                    frame_path = Path(response["evidence"]["directory"]) / segment["frame_file"]
                    if not frame_path.is_absolute():
                        frame_path = ROOT / frame_path
                    self.assertEqual(segment["frame_hex"], frame_path.read_bytes().hex())

    def test_duplicate_is_replayed_and_conflicting_id_is_rejected(self) -> None:
        status, original = self.execute("duplicate-real", b"same-payload")
        self.assertEqual(200, status)
        status, replay = self.execute("duplicate-real", b"same-payload")
        self.assertEqual(200, status)
        self.assertTrue(replay["idempotent_replay"])
        self.assertEqual(original["result"], replay["result"])
        with self.assertRaises(RequestConflict):
            self.service.execute({"request_id": "duplicate-real", "payload_hex": b"same-payload".hex(), "message_type": 1001, "proxy_id": 11, "timeout_ms": 1000})
        with self.assertRaises(RequestConflict):
            self.execute("duplicate-real", b"different-payload")

    def test_isolated_65534_variant_is_real_and_not_current_reference(self) -> None:
        service = ProtocolExecutionService(
            ROOT / "experiments/protocol/build-bridge/ctp_protocol_bridge_isolated_65534.exe",
            Path(self.temporary.name) / "variant",
            ROOT / "experiments/interactive/results/bridge_build.json",
            source_variant="isolated_65534",
        )
        payload = bytes(index % 256 for index in range(65516))
        status, response = service.execute({"request_id": "isolated-65516", "payload_hex": payload.hex()})
        self.assertEqual(200, status)
        self.assertEqual(2, response["result"]["segment_count"])
        self.assertEqual("isolated_65534_not_current_ctp", response["result"]["source_implementation"])
        self.assertIn("never current reference CTP", response["provenance"]["source_scope"])

    def test_invalid_player_inputs_fail_before_component_execution(self) -> None:
        invalid = [
            {"request_id": "bad empty", "payload_text": "x"},
            {"request_id": "empty", "payload_text": ""},
            {"request_id": "odd", "payload_hex": "0"},
            {"request_id": "both", "payload_hex": "00", "payload_text": "x"},
            {"request_id": "bool", "payload_text": "x", "message_type": True},
            {"request_id": "large", "payload_hex": "00" * 200001},
            {"request_id": "CON", "payload_text": "x"},
            {"request_id": "CON.txt", "payload_text": "x"},
            {"request_id": "trailing-dot.", "payload_text": "x"},
        ]
        for request in invalid:
            with self.subTest(request=request["request_id"]):
                with self.assertRaises(ValueError):
                    self.service.execute(request)


class ProcessControlTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary = tempfile.TemporaryDirectory()
        root = Path(self.temporary.name)
        self.fake = root / "fake_bridge.py"
        self.component = root / "fake_component.exe"
        self.component.write_bytes(b"initial-test-component")
        child_code = (
            "import pathlib, sys, time\n"
            "ready = pathlib.Path(sys.argv[1])\n"
            "release = pathlib.Path(sys.argv[2])\n"
            "finished = pathlib.Path(sys.argv[3])\n"
            "ready.write_text('ready', encoding='utf-8')\n"
            "deadline = time.monotonic() + 10\n"
            "while not release.exists() and time.monotonic() < deadline: time.sleep(0.01)\n"
            "sys.stdout.close()\n"
            "sys.stderr.close()\n"
            "finished.write_text('done', encoding='utf-8')\n"
        )
        self.fake.write_text(
            "import json, pathlib, subprocess, sys, time\n"
            "args = dict(zip(sys.argv[1::2], sys.argv[2::2]))\n"
            "out = pathlib.Path(args['--output-dir'])\n"
            "out.mkdir(parents=True, exist_ok=True)\n"
            "payload = (out / 'input.bin').read_bytes()\n"
            f"if payload == b'mutate-component': pathlib.Path({str(self.component)!r}).write_bytes(b'changed-during-test-execution')\n"
            f"if args['--request-id'] == 'slow-inherited-output': subprocess.Popen([sys.executable, '-c', {child_code!r}, str(out / 'child-ready'), str(out / 'release-child'), str(out / 'child-finished')])\n"
            "if args['--request-id'] == 'slow-inherited-output':\n"
            "    while not (out / 'child-ready').exists(): time.sleep(0.01)\n"
            "if args['--request-id'].startswith('slow'): time.sleep(3)\n"
            "failed = args['--request-id'] == 'component-failure'\n"
            "(out / 'result.json').write_text(json.dumps({'request_id': args['--request-id'], 'status': 'failed' if failed else 'succeeded'}), encoding='utf-8')\n"
            "sys.exit(1 if failed else 0)\n",
            encoding="utf-8",
        )
        self.service = ProtocolExecutionService(
            self.component, root / "evidence", command_prefix=[sys.executable, str(self.fake)]
        )

    def tearDown(self) -> None:
        self.temporary.cleanup()

    def test_timeout_is_terminal_and_recorded(self) -> None:
        status, response = self.service.execute({"request_id": "slow-timeout", "payload_text": "x", "timeout_ms": 100})
        self.assertEqual(504, status)
        self.assertEqual("timeout", response["status"])
        evidence = Path(response["evidence"]["directory"]) / "response.json"
        self.assertEqual("timeout", json.loads(evidence.read_text(encoding="utf-8"))["status"])

    def test_timeout_does_not_wait_for_inherited_output_handles(self) -> None:
        evidence = Path(self.temporary.name) / "evidence" / "slow-inherited-output"
        try:
            status, response = self.service.execute({"request_id": "slow-inherited-output", "payload_text": "x", "timeout_ms": 1000})
            self.assertEqual(504, status)
            self.assertEqual("timeout", response["status"])
            self.assertLess(response["process"]["duration_ms"], 2500)
            self.assertEqual("snapshot_at_component_exit", response["process"]["output_capture"])
            self.assertEqual("not_managed", response["process"]["process_tree_tracking"])
        finally:
            (evidence / "release-child").write_text("release", encoding="utf-8")
            deadline = time.monotonic() + 2
            while not (evidence / "child-finished").is_file() and time.monotonic() < deadline:
                time.sleep(0.01)
            self.assertTrue((evidence / "child-finished").is_file())

    def test_running_duplicate_and_cancellation(self) -> None:
        outcome = []
        thread = threading.Thread(target=lambda: outcome.append(self.service.execute({"request_id": "slow-cancel", "payload_text": "x", "timeout_ms": 5000})))
        thread.start()
        deadline = time.monotonic() + 2
        while time.monotonic() < deadline:
            record = self.service._records.get("slow-cancel")
            if record and record.get("process") is not None:
                break
            time.sleep(0.01)
        else:
            self.fail("Fake process did not start")
        status, duplicate = self.service.execute({"request_id": "slow-cancel", "payload_text": "x", "timeout_ms": 5000})
        self.assertEqual(202, status)
        self.assertTrue(duplicate["idempotent_replay"])
        status, _ = self.service.cancel("slow-cancel")
        self.assertEqual(202, status)
        thread.join(timeout=3)
        self.assertFalse(thread.is_alive())
        self.assertEqual("cancelled", outcome[0][1]["status"])
        self.assertEqual(409, self.service.cancel("slow-cancel")[0])

    def test_component_process_failure_is_not_reported_as_success(self) -> None:
        status, response = self.service.execute({"request_id": "component-failure", "payload_text": "x"})
        self.assertEqual(200, status)
        self.assertEqual("failed", response["status"])
        self.assertIsNone(response["result"])

    def test_executable_identity_is_refreshed_after_rebuild(self) -> None:
        _, before = self.service.execute({"request_id": "component-failure", "payload_text": "x"})
        self.component.write_bytes(b"rebuilt-test-component")
        health = self.service.health()
        _, after = self.service.execute({"request_id": "hash-after-rebuild", "payload_text": "x"})
        self.assertNotEqual(before["provenance"]["executable_sha256"], health["executable_sha256"])
        self.assertEqual(health["executable_sha256"], after["provenance"]["executable_sha256"])
    def test_interrupted_request_is_recovered_as_failure_without_reexecution(self) -> None:
        evidence = Path(self.temporary.name) / "evidence" / "interrupted-request"
        evidence.mkdir(parents=True)
        (evidence / "input.bin").write_bytes(b"partial-original-input")
        status, response = self.service.execute({"request_id": "interrupted-request", "payload_text": "x"})
        self.assertEqual(200, status)
        self.assertEqual("failed", response["status"])
        self.assertEqual("interrupted_request_recovery_without_reexecution", response["process"]["model"])
        self.assertEqual(b"partial-original-input", (evidence / "input.bin").read_bytes())
        self.assertFalse((evidence / "result.json").exists())
        self.assertTrue((evidence / "record.json").is_file())
        replay_status, replay = self.service.execute({"request_id": "interrupted-request", "payload_text": "x"})
        self.assertEqual(200, replay_status)
        self.assertTrue(replay["idempotent_replay"])
        self.assertEqual("failed", replay["status"])

    def test_executable_change_during_execution_rejects_result(self) -> None:
        status, response = self.service.execute({"request_id": "identity-mutation", "payload_text": "mutate-component"})
        self.assertEqual(200, status)
        self.assertEqual("failed", response["status"])
        self.assertIsNone(response["result"])
        self.assertFalse(response["provenance"]["identity_stable_during_execution"])
        self.assertNotEqual(response["provenance"]["executable_sha256"], response["provenance"]["executable_sha256_after"])


class HttpApiTests(unittest.TestCase):
    def test_cancel_requires_explicit_source_variant(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            service = ProtocolExecutionService(
                ROOT / "experiments/protocol/build-bridge/ctp_protocol_bridge_current.exe",
                Path(directory),
                ROOT / "experiments/interactive/results/bridge_build.json",
            )
            server = make_server(service, "127.0.0.1", 0)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                request = urllib.request.Request(
                    f"http://127.0.0.1:{server.server_address[1]}/api/protocol/cancel",
                    data=json.dumps({"request_id": "missing-request"}).encode("utf-8"),
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with self.assertRaises(urllib.error.HTTPError) as rejected:
                    urllib.request.urlopen(request, timeout=3)
                self.assertEqual(400, rejected.exception.code)
                self.assertIn("source_variant", rejected.exception.read().decode("utf-8"))
            finally:
                server.shutdown()
                server.server_close()
                thread.join(timeout=3)

    def test_loopback_http_roundtrip_uses_real_component(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            service = ProtocolExecutionService(
                ROOT / "experiments/protocol/build-bridge/ctp_protocol_bridge_current.exe",
                Path(directory),
                ROOT / "experiments/interactive/results/bridge_build.json",
            )
            server = make_server(service, "127.0.0.1", 0)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                base = f"http://127.0.0.1:{server.server_address[1]}"
                with urllib.request.urlopen(base + "/api/health", timeout=3) as reply:
                    health = json.load(reply)
                self.assertTrue(health["variants"]["reference"]["real_bridge_available"])
                request = urllib.request.Request(
                    base + "/api/protocol/execute",
                    data=json.dumps({"request_id": "http-real", "payload_text": "through-http"}).encode("utf-8"),
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with urllib.request.urlopen(request, timeout=3) as reply:
                    response = json.load(reply)
                self.assertEqual("succeeded", response["status"])
                self.assertEqual(len("through-http"), response["result"]["input"]["size"])
                self.assertEqual(1, response["result"]["segment_count"])
                directory = quote(response["evidence"]["directory"], safe="")
                with urllib.request.urlopen(base + f"/api/protocol/evidence?directory={directory}", timeout=3) as reply:
                    restored = json.load(reply)
                self.assertEqual("http-real", restored["request_id"])
                self.assertEqual(response["result"], restored["result"])
                with tempfile.TemporaryDirectory() as outside_directory:
                    outside = Path(outside_directory) / "http-real"
                    outside.mkdir(parents=True)
                    (outside / "response.json").write_text(json.dumps({"request_id": "http-real"}), encoding="utf-8")
                    with self.assertRaises(urllib.error.HTTPError) as rejected:
                        urllib.request.urlopen(base + f"/api/protocol/evidence?directory={quote(str(outside), safe='')}", timeout=3)
                    self.assertEqual(404, rejected.exception.code)
            finally:
                server.shutdown()
                server.server_close()
                thread.join(timeout=3)
        with self.assertRaises(ValueError):
            make_server(service, "0.0.0.0", 0)


if __name__ == "__main__":
    unittest.main()
