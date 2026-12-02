from __future__ import annotations

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import ipaddress
import json
import mimetypes
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urlsplit

from g05b_input_service import G05BInputError, G05BInputService
from protocol_service import ProtocolExecutionService, REQUEST_ID, RequestConflict
from source_service import SourceService, SourceServiceError

ROOT = Path(__file__).resolve().parents[1]


class ApiHandler(BaseHTTPRequestHandler):
    server_version = "CTPWorld/0.3"

    def log_message(self, format: str, *args: Any) -> None:
        print(f"{self.address_string()} - {format % args}")

    def send_json(self, status: int, document: dict[str, Any]) -> None:
        data = json.dumps(document, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def read_json(self) -> dict[str, Any]:
        length = self.headers.get("Content-Length")
        if length is None:
            raise ValueError("Content-Length is required")
        size = int(length)
        if not 0 <= size <= 1_000_000:
            raise ValueError("Request body exceeds 1 MB")
        value = json.loads(self.rfile.read(size).decode("utf-8"))
        if not isinstance(value, dict):
            raise ValueError("JSON body must be an object")
        return value

    def serve_static(self) -> None:
        root = self.server.static_root
        request_path = unquote(urlsplit(self.path).path)
        if root is None or request_path.startswith("/api/"):
            self.send_json(404, {"error": "not_found"})
            return
        relative = "index.html" if request_path == "/" else request_path.lstrip("/")
        target = (root / relative).resolve()
        if not target.is_relative_to(root.resolve()) or not target.is_file():
            self.send_json(404, {"error": "not_found"})
            return
        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mimetypes.guess_type(target.name)[0] or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store" if target.name == "index.html" else "public, max-age=3600")
        self.end_headers()
        self.wfile.write(data)

    def serve_historical_evidence(self, query: dict[str, list[str]]) -> None:
        variant = query.get("variant", ["reference"])[0]
        service = self.server.protocol_services.get(variant)
        if service is None:
            self.send_json(400, {"error": "Unknown source_variant"})
            return
        directories = query.get("directory", [])
        if len(directories) != 1 or not directories[0]:
            self.send_json(400, {"error": "Exactly one evidence directory is required"})
            return
        candidate = Path(directories[0])
        target = candidate.resolve() if candidate.is_absolute() else (ROOT / candidate).resolve()
        root = service.evidence_root.resolve()
        response_path = target / "response.json"
        if target.parent != root or not REQUEST_ID.fullmatch(target.name) or not response_path.is_file():
            self.send_json(404, {"error": "Historical evidence is unavailable outside the configured request directories"})
            return
        try:
            response = json.loads(response_path.read_text(encoding="utf-8"))
            if response.get("request_id") != target.name:
                raise ValueError("Evidence request identity mismatch")
        except (OSError, ValueError, json.JSONDecodeError) as error:
            self.send_json(422, {"error": f"Invalid historical evidence: {error}"})
            return
        self.send_json(200, response)

    def serve_sources(self, query: dict[str, list[str]], content: bool = False) -> None:
        allowed = {"knowledge_id", "source_id"} if content else {"knowledge_id"}
        try:
            unexpected = set(query) - allowed
            if unexpected:
                raise SourceServiceError(
                    400,
                    "unexpected_query_parameter",
                    "Source API 只接受 knowledge_id/source_id；路径、行号和命令只能来自服务端 catalog。",
                    rejected=sorted(unexpected),
                )
            values = {key: query.get(key, []) for key in allowed}
            if any(len(items) > 1 for items in values.values()):
                raise SourceServiceError(400, "invalid_query", "每个 Source API 查询参数最多出现一次。")
            knowledge_values = values["knowledge_id"]
            if not content and not knowledge_values:
                self.send_json(200, self.server.source_service.list_knowledge())
                return
            if len(knowledge_values) != 1 or not knowledge_values[0]:
                raise SourceServiceError(400, "invalid_query", "必须提供一个非空 knowledge_id。")
            if not content:
                self.send_json(200, self.server.source_service.get_knowledge(knowledge_values[0]))
                return
            source_values = values["source_id"]
            if len(source_values) != 1 or not source_values[0]:
                raise SourceServiceError(400, "invalid_query", "读取源码必须提供一个非空 source_id。")
            self.send_json(200, self.server.source_service.get_content(knowledge_values[0], source_values[0]))
        except SourceServiceError as error:
            self.send_json(error.status, error.to_dict())

    def do_GET(self) -> None:
        route = urlsplit(self.path)
        if route.path == "/api/health":
            services = self.server.protocol_services
            g05b_service = getattr(self.server, "g05b_input_service", None)
            self.send_json(200, {
                "status": "ok",
                "variants": {name: service.health() for name, service in services.items()},
                "g05b_input": g05b_service.health() if g05b_service is not None else {"status": "unavailable", "real_harness_available": False},
                "static_world_available": self.server.static_root is not None,
            })
        elif route.path == "/api/protocol/evidence":
            self.serve_historical_evidence(parse_qs(route.query, keep_blank_values=True))
        elif route.path == "/api/sources":
            self.serve_sources(parse_qs(route.query, keep_blank_values=True))
        elif route.path == "/api/sources/content":
            self.serve_sources(parse_qs(route.query, keep_blank_values=True), content=True)
        else:
            self.serve_static()

    def do_POST(self) -> None:
        try:
            route = urlsplit(self.path)
            if route.path == "/api/g05b-input/execute":
                if route.query:
                    raise G05BInputError(422, "invalid_query", "G0.5b input execution does not accept query parameters")
                body = self.read_json()
                service = getattr(self.server, "g05b_input_service", None)
                if service is None:
                    raise G05BInputError(503, "harness_unavailable", "G0.5b input execution service is not configured")
                status, response = service.execute(body)
                self.send_json(status, response)
                return

            body = self.read_json()
            if self.path == "/api/protocol/cancel" and "source_variant" not in body:
                raise ValueError("source_variant is required for cancellation")
            variant = body.pop("source_variant", "reference")
            if variant not in self.server.protocol_services:
                raise ValueError("Unknown source_variant")
            service = self.server.protocol_services[variant]
            if self.path == "/api/protocol/execute":
                status, response = service.execute(body)
            elif self.path == "/api/protocol/cancel":
                status, response = service.cancel(body.get("request_id"))
            else:
                self.send_json(404, {"error": "not_found"})
                return
            self.send_json(status, response)
        except G05BInputError as error:
            self.send_json(error.http_status, error.to_dict())
        except RequestConflict as error:
            self.send_json(409, {"error": str(error)})
        except (ValueError, json.JSONDecodeError, UnicodeDecodeError) as error:
            self.send_json(400, {"error": str(error)})
        except Exception as error:
            self.send_json(500, {"error": f"{type(error).__name__}: {error}"})


def make_server(service: ProtocolExecutionService | dict[str, ProtocolExecutionService], host: str, port: int, static_root: Path | None = None, source_service: SourceService | None = None, g05b_input_service: G05BInputService | None = None) -> ThreadingHTTPServer:
    if ipaddress.ip_address(host).is_loopback is False:
        raise ValueError("G0.2 local execution API may only bind to a loopback address")
    server = ThreadingHTTPServer((host, port), ApiHandler)
    server.protocol_services = service if isinstance(service, dict) else {"reference": service}
    server.g05b_input_service = g05b_input_service
    server.source_service = source_service if source_service is not None else SourceService(ROOT / "knowledge/source_catalog.json")
    server.static_root = static_root.resolve() if static_root and static_root.exists() else None
    server.daemon_threads = True
    return server


def main() -> int:
    parser = argparse.ArgumentParser(description="CTP World local real-component API")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--bridge", type=Path, default=ROOT / "experiments/protocol/build-bridge/ctp_protocol_bridge_current.exe")
    parser.add_argument("--evidence-root", type=Path, default=ROOT / "runtime/executions")
    parser.add_argument("--build-provenance", type=Path, default=ROOT / "experiments/interactive/results/bridge_build.json")
    parser.add_argument("--static-root", type=Path, default=ROOT / "dist")
    args = parser.parse_args()
    build = json.loads(args.build_provenance.read_text(encoding="utf-8")) if args.build_provenance.exists() else {}
    services = {"reference": ProtocolExecutionService(args.bridge, args.evidence_root / "reference", args.build_provenance, source_variant="reference")}
    variant_path = Path(build.get("executables", {}).get("isolated_65534", {}).get("path", ROOT / "experiments/protocol/build-bridge/ctp_protocol_bridge_isolated_65534.exe"))
    if variant_path.is_file():
        services["isolated_65534"] = ProtocolExecutionService(variant_path, args.evidence_root / "isolated_65534", args.build_provenance, source_variant="isolated_65534")
    g05b_service = G05BInputService()
    server = make_server(services, args.host, args.port, args.static_root, g05b_input_service=g05b_service)
    print(json.dumps({"url": f"http://{server.server_address[0]}:{server.server_address[1]}", "variants": list(services), "static_root": str(server.static_root) if server.static_root else None}, ensure_ascii=False), flush=True)
    try:
        server.serve_forever(poll_interval=0.2)
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
