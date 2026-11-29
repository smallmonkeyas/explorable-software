"""Controlled process outcomes for browser lifecycle tests; never a production bridge."""
from __future__ import annotations

import json
from pathlib import Path
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from protocol_service import ProtocolExecutionService
from server import make_server


def main() -> int:
    with tempfile.TemporaryDirectory(prefix="g02-browser-process-") as directory:
        root = Path(directory)
        component = root / "controlled_component.exe"
        component.write_bytes(b"controlled-browser-test-double-not-a-real-component")
        script = root / "controlled_process.py"
        script.write_text(
            "import json, pathlib, sys, time\n"
            "args = dict(zip(sys.argv[1::2], sys.argv[2::2]))\n"
            "out = pathlib.Path(args['--output-dir'])\n"
            "payload = (out / 'input.bin').read_bytes()\n"
            "if payload == b'controlled-component-failure':\n"
            "    (out / 'result.json').write_text(json.dumps({'request_id': args['--request-id'], 'status': 'failed'}), encoding='utf-8')\n"
            "    sys.exit(1)\n"
            "if payload == b'controlled-timeout': time.sleep(2)\n"
            "if payload == b'controlled-cancel': time.sleep(10)\n"
            "(out / 'result.json').write_text(json.dumps({'request_id': args['--request-id'], 'status': 'succeeded', 'execution_class': 'controlled_process_fixture'}), encoding='utf-8')\n",
            encoding="utf-8",
        )
        service = ProtocolExecutionService(
            component,
            root / "evidence",
            command_prefix=[sys.executable, str(script)],
        )
        server = make_server(service, "127.0.0.1", 0, ROOT / "dist")
        print(json.dumps({
            "url": f"http://127.0.0.1:{server.server_address[1]}",
            "fixture": "real_http_service_and_world_with_controlled_process_outcomes",
            "real_ctp_component_executed": False,
        }), flush=True)
        try:
            server.serve_forever(poll_interval=0.1)
        except KeyboardInterrupt:
            pass
        finally:
            server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
