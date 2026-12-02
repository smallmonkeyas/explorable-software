from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from g05b_input_service import (
    EXECUTABLE,
    SCENARIO,
    G05BInputError,
    G05BInputService,
)
from server import make_server

ARCHIVE_PATH = ROOT / "knowledge/g05b_input_experiment.json"
PUBLIC_ARCHIVE_PATH = ROOT / "game/g05b_input_archive.json"
ARCHIVE = json.loads(ARCHIVE_PATH.read_text(encoding="utf-8"))


def file_hash(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def realistic_harness_output() -> str:
    flags = ARCHIVE["evidence_flags"]
    lines = [
        "EVIDENCE " + " ".join(f"{key}={value}" for key, value in flags.items()),
        "STATIC_SOURCE_INSPECTION source=InputModule.h:18-38,InputModule.cpp:637-643,667-688 CTPKBD_W=17 expected_make=0x11 expected_break=0x91",
    ]
    for name, layout in ARCHIVE["layouts"].items():
        lines.append(f"LAYOUT {name} " + " ".join(f"{key}={value}" for key, value in layout.items()))
        lines.append(f"CHECK layout_{name}=PASS")
    for phase in ("down", "up"):
        message = ARCHIVE["messages"][phase]
        lines.append(f"APP_MESSAGE {phase} " + " ".join(f"{key}={value}" for key, value in message["application"].items()))
        lines.append(f"PAYLOAD_HEX {phase} {message['payload_hex']}")
        lines.append(f"APP_HEX {phase} {message['application_hex']}")
        lines.append(f"PROXY_FRAME {phase} " + " ".join(f"{key}={value}" for key, value in message["proxy"].items()))
        lines.append(f"FRAME_HEX {phase} {message['frame_hex']}")
        lines.append(f"CHECK message_{phase}=PASS")
    lines.append("RESULT failures=0 status=PASS")
    return "\n".join(lines) + "\n"


def request(request_id: str = "w-request") -> dict[str, str]:
    return {"request_id": request_id, "scenario": SCENARIO}


def post(base: str, body: dict, path: str = "/api/g05b-input/execute") -> tuple[int, dict]:
    http_request = urllib.request.Request(
        base + path,
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(http_request, timeout=5) as reply:
            return reply.status, json.load(reply)
    except urllib.error.HTTPError as error:
        return error.code, json.loads(error.read().decode("utf-8"))


class G05BInputServiceTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.executable = self.root / "g05b_input.exe"
        self.executable.write_bytes(b"test-executable-identity")
        self.harness = self.root / "main.cpp"
        self.harness.write_text("// fixed test harness identity\n", encoding="utf-8")
        self.mode = self.root / "mode.txt"
        self.count = self.root / "invocations.txt"
        fake = self.root / "fake_harness.py"
        fake.write_text(
            "import pathlib, sys, time\n"
            "root = pathlib.Path(__file__).parent\n"
            "with (root / 'invocations.txt').open('a', encoding='utf-8') as stream: stream.write('run\\n')\n"
            "mode_path = root / 'mode.txt'\n"
            "mode = mode_path.read_text(encoding='utf-8').strip() if mode_path.exists() else ''\n"
            "if mode == 'block':\n"
            "    (root / 'started.txt').write_text('started', encoding='utf-8')\n"
            "    deadline = time.monotonic() + 10\n"
            "    while not (root / 'release.txt').exists() and time.monotonic() < deadline: time.sleep(0.01)\n"
            "if mode == 'timeout': time.sleep(5)\n"
            "if mode == 'exit':\n"
            "    sys.stderr.write('deliberate fake harness failure\\n')\n"
            "    sys.exit(7)\n"
            "if mode == 'invalid':\n"
            "    print('not a component protocol capture')\n"
            "    sys.exit(0)\n"
            "if mode == 'mutate': (root / 'g05b_input.exe').write_bytes(b'changed-during-execution')\n"
            f"sys.stdout.write({realistic_harness_output()!r})\n",
            encoding="utf-8",
        )
        self.service = G05BInputService(
            executable=self.executable,
            harness=self.harness,
            evidence_root=self.root / "evidence",
            command_prefix=[sys.executable, str(fake)],
        )
        self.service.timeout_seconds = 2

    def tearDown(self) -> None:
        self.temporary.cleanup()

    def test_fixed_scenario_parses_real_component_shape_and_preserves_archives(self) -> None:
        internal_hash = file_hash(ARCHIVE_PATH)
        public_hash = file_hash(PUBLIC_ARCHIVE_PATH)
        status, response = self.service.execute(request())
        self.assertEqual(200, status)
        self.assertEqual("succeeded", response["status"])
        self.assertFalse(response["idempotent_replay"])
        result = response["result"]
        self.assertEqual("real_component", result["evidence_class"])
        self.assertEqual("fresh_local_real_component_execution", result["presentation"])
        self.assertEqual(ARCHIVE["layouts"], result["layouts"])
        self.assertEqual(ARCHIVE["messages"], result["messages"])
        self.assertEqual("1", result["messages"]["down"]["application"]["serial"])
        self.assertEqual("2", result["messages"]["up"]["proxy"]["ctp_serial"])
        self.assertIsInstance(result["messages"]["up"]["application"]["serial"], str)
        self.assertFalse(result["evidence_flags"]["input_module_executed"])
        self.assertFalse(result["evidence_flags"]["network_send_executed"])
        self.assertFalse(result["fixtures"]["belongs_to_current_rover_session"])
        self.assertFalse(result["execution_boundaries"]["current_rover_session"])
        self.assertEqual(0, response["process"]["exit_code"])
        self.assertFalse(response["process"]["shell"])
        self.assertEqual([], response["process"]["arguments"])
        self.assertTrue(response["provenance"]["identity_stable_during_execution"])
        self.assertEqual(file_hash(self.executable), response["provenance"]["executable_sha256"])
        self.assertEqual(file_hash(self.harness), response["provenance"]["harness_sha256_after"])
        evidence = Path(response["evidence"]["directory"])
        self.assertEqual(self.root / "evidence" / "w-request", evidence)
        self.assertEqual(request(), json.loads((evidence / "request.json").read_text(encoding="utf-8")))
        self.assertEqual(realistic_harness_output(), (evidence / "stdout.txt").read_text(encoding="utf-8"))
        self.assertEqual(response, json.loads((evidence / "response.json").read_text(encoding="utf-8")))
        self.assertEqual(internal_hash, file_hash(ARCHIVE_PATH))
        self.assertEqual(public_hash, file_hash(PUBLIC_ARCHIVE_PATH))

    def test_only_fixed_request_fields_and_safe_ids_are_accepted(self) -> None:
        invalid = [
            None,
            [],
            {},
            {"request_id": "missing-scenario"},
            {"scenario": SCENARIO},
            {"request_id": "wrong-scenario", "scenario": "w_down_v1"},
            {"request_id": "bad space", "scenario": SCENARIO},
            {"request_id": "CON", "scenario": SCENARIO},
            {"request_id": "CON.txt", "scenario": SCENARIO},
            {"request_id": "trailing-dot.", "scenario": SCENARIO},
            {"request_id": "../escape", "scenario": SCENARIO},
        ]
        for field in ("exe", "executable", "cwd", "payload", "payload_hex", "env", "shell", "output", "output_path", "timeout_ms", "source_variant"):
            body = request("forbidden-field")
            body[field] = "caller-controlled"
            invalid.append(body)
        for body in invalid:
            with self.subTest(body=body):
                with self.assertRaises(G05BInputError) as rejected:
                    self.service.execute(body)
                self.assertEqual(422, rejected.exception.http_status)
        self.assertFalse(self.count.exists())
        self.assertEqual([], list((self.root / "evidence").iterdir()))

    def test_duplicate_replays_terminal_response_without_reexecution(self) -> None:
        status, original = self.service.execute(request("duplicate"))
        self.assertEqual(200, status)
        self.executable.unlink()
        self.harness.unlink()
        status, replay = self.service.execute(request("duplicate"))
        self.assertEqual(200, status)
        self.assertTrue(replay["idempotent_replay"])
        self.assertEqual(original["result"], replay["result"])
        self.assertEqual(original["evidence"], replay["evidence"])
        restored = G05BInputService(self.executable, self.harness, self.root / "evidence", self.service.command)
        restored_status, restored_replay = restored.execute(request("duplicate"))
        self.assertEqual(200, restored_status)
        self.assertTrue(restored_replay["idempotent_replay"])
        self.assertEqual(original["result"], restored_replay["result"])
        self.assertEqual("run\n", self.count.read_text(encoding="utf-8"))

    def test_running_duplicate_is_idempotent_and_does_not_start_another_process(self) -> None:
        self.mode.write_text("block", encoding="utf-8")
        outcome = []
        thread = threading.Thread(target=lambda: outcome.append(self.service.execute(request("running"))))
        thread.start()
        deadline = time.monotonic() + 2
        while not (self.root / "started.txt").exists() and time.monotonic() < deadline:
            time.sleep(0.01)
        self.assertTrue((self.root / "started.txt").is_file())
        status, duplicate = self.service.execute(request("running"))
        self.assertEqual(202, status)
        self.assertTrue(duplicate["idempotent_replay"])
        self.assertEqual("running", duplicate["status"])
        (self.root / "release.txt").write_text("release", encoding="utf-8")
        thread.join(timeout=3)
        self.assertFalse(thread.is_alive())
        self.assertEqual(200, outcome[0][0])
        self.assertEqual("run\n", self.count.read_text(encoding="utf-8"))

    def test_concurrent_requests_have_isolated_evidence(self) -> None:
        ids = [f"concurrent-{index}" for index in range(6)]
        with ThreadPoolExecutor(max_workers=len(ids)) as executor:
            outcomes = list(executor.map(lambda request_id: self.service.execute(request(request_id)), ids))
        for request_id, (status, response) in zip(ids, outcomes):
            self.assertEqual(200, status)
            self.assertEqual(request_id, response["request_id"])
            evidence = Path(response["evidence"]["directory"])
            self.assertEqual(self.root / "evidence" / request_id, evidence)
            self.assertEqual(request(request_id), json.loads((evidence / "request.json").read_text(encoding="utf-8")))
            self.assertEqual(response, json.loads((evidence / "response.json").read_text(encoding="utf-8")))
        self.assertEqual(len(ids), len(list((self.root / "evidence").iterdir())))

    def test_timeout_is_terminal_and_recorded(self) -> None:
        self.mode.write_text("timeout", encoding="utf-8")
        self.service.timeout_seconds = 0.1
        status, response = self.service.execute(request("timeout"))
        self.assertEqual(504, status)
        self.assertEqual("timeout", response["status"])
        self.assertIsNone(response["result"])
        evidence = Path(response["evidence"]["directory"])
        self.assertEqual("timeout", json.loads((evidence / "response.json").read_text(encoding="utf-8"))["status"])

    def test_nonzero_exit_and_invalid_output_are_not_success(self) -> None:
        self.mode.write_text("exit", encoding="utf-8")
        status, response = self.service.execute(request("exit"))
        self.assertEqual(422, status)
        self.assertEqual("failed", response["status"])
        self.assertEqual(7, response["process"]["exit_code"])
        self.assertIsNone(response["result"])
        self.assertIn("deliberate fake harness failure", response["error"])

        self.mode.write_text("invalid", encoding="utf-8")
        status, response = self.service.execute(request("invalid-output"))
        self.assertEqual(422, status)
        self.assertEqual("failed", response["status"])
        self.assertIsNone(response["result"])
        self.assertIn("Invalid fixed W harness output", response["error"])

    def test_hash_change_during_execution_rejects_output(self) -> None:
        self.mode.write_text("mutate", encoding="utf-8")
        status, response = self.service.execute(request("mutation"))
        self.assertEqual(422, status)
        self.assertEqual("failed", response["status"])
        self.assertIsNone(response["result"])
        self.assertFalse(response["provenance"]["identity_stable_during_execution"])
        self.assertNotEqual(response["provenance"]["executable_sha256"], response["provenance"]["executable_sha256_after"])

    def test_missing_harness_is_503_and_never_executes(self) -> None:
        self.executable.unlink()
        with self.assertRaises(G05BInputError) as rejected:
            self.service.execute(request("missing"))
        self.assertEqual(503, rejected.exception.http_status)
        self.assertEqual("harness_unavailable", rejected.exception.code)
        self.assertFalse(self.count.exists())

    def test_interrupted_request_is_not_reexecuted_or_overwritten(self) -> None:
        evidence = self.root / "evidence" / "interrupted"
        evidence.mkdir()
        partial = evidence / "stdout.txt"
        partial.write_bytes(b"partial-original-output")
        with self.assertRaises(G05BInputError) as rejected:
            self.service.execute(request("interrupted"))
        self.assertEqual(409, rejected.exception.http_status)
        self.assertEqual(b"partial-original-output", partial.read_bytes())
        self.assertFalse(self.count.exists())


class G05BInputHttpTests(unittest.TestCase):
    def test_loopback_endpoint_uses_only_dedicated_service(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            executable = root / "g05b_input.exe"
            executable.write_bytes(b"http-component")
            harness = root / "main.cpp"
            harness.write_text("http harness", encoding="utf-8")
            fake = root / "fake.py"
            fake.write_text(f"import sys\nsys.stdout.write({realistic_harness_output()!r})\n", encoding="utf-8")
            service = G05BInputService(executable, harness, root / "runtime", [sys.executable, str(fake)])
            server = make_server(object(), "127.0.0.1", 0, g05b_input_service=service)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                base = f"http://127.0.0.1:{server.server_address[1]}"
                status, response = post(base, request("http-fixed"))
                self.assertEqual(200, status)
                self.assertEqual("real_component", response["result"]["evidence_class"])
                status, rejected = post(base, request("http-extra") | {"source_variant": "reference"})
                self.assertEqual(422, status)
                self.assertEqual("invalid_request_fields", rejected["error_code"])
                status, rejected = post(base, request("http-query"), "/api/g05b-input/execute?cwd=D:/")
                self.assertEqual(422, status)
                self.assertEqual("invalid_query", rejected["error_code"])
            finally:
                server.shutdown()
                server.server_close()
                thread.join(timeout=3)
            with self.assertRaises(ValueError):
                make_server(object(), "0.0.0.0", 0, g05b_input_service=service)

    def test_unconfigured_or_missing_real_harness_returns_503(self) -> None:
        server = make_server(object(), "127.0.0.1", 0)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            base = f"http://127.0.0.1:{server.server_address[1]}"
            status, response = post(base, request("not-configured"))
            self.assertEqual(503, status)
            self.assertEqual("harness_unavailable", response["error_code"])
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=3)

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            service = G05BInputService(root / "missing.exe", root / "missing.cpp", root / "runtime")
            server = make_server(object(), "127.0.0.1", 0, g05b_input_service=service)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                status, response = post(f"http://127.0.0.1:{server.server_address[1]}", request("missing-binary"))
                self.assertEqual(503, status)
                self.assertEqual("unavailable", response["status"])
                self.assertIsNone(response["result"])
            finally:
                server.shutdown()
                server.server_close()
                thread.join(timeout=3)


@unittest.skipUnless(EXECUTABLE.is_file(), "Fixed real G0.5b harness build artifact is not present")
class RealG05BInputIntegrationTests(unittest.TestCase):
    def test_existing_real_harness_executes_and_matches_archive_scope(self) -> None:
        internal_hash = file_hash(ARCHIVE_PATH)
        public_hash = file_hash(PUBLIC_ARCHIVE_PATH)
        with tempfile.TemporaryDirectory() as directory:
            service = G05BInputService(evidence_root=Path(directory))
            status, response = service.execute(request("real-existing-harness"))
            self.assertEqual(200, status)
            self.assertEqual("succeeded", response["status"])
            result = response["result"]
            self.assertEqual(ARCHIVE["checks"], result["checks"])
            self.assertEqual(ARCHIVE["layouts"], result["layouts"])
            self.assertEqual(ARCHIVE["messages"], result["messages"])
            self.assertEqual("fresh_local_real_component_execution", result["presentation"])
            self.assertNotEqual(ARCHIVE["presentation"], result["presentation"])
            self.assertFalse(result["fixtures"]["belongs_to_current_rover_session"])
            self.assertTrue(response["provenance"]["identity_stable_during_execution"])
        self.assertEqual(internal_hash, file_hash(ARCHIVE_PATH))
        self.assertEqual(public_hash, file_hash(PUBLIC_ARCHIVE_PATH))


if __name__ == "__main__":
    unittest.main(verbosity=2)
