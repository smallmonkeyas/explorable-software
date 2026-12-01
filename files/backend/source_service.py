from __future__ import annotations

import hashlib
import hmac
import json
from pathlib import Path, PurePosixPath
import re
from typing import Any


SHA256 = re.compile(r"[0-9a-f]{64}")
MAX_SOURCE_FILE_BYTES = 8 * 1024 * 1024
MAX_SOURCE_SNIPPET_BYTES = 64 * 1024
MAX_SOURCE_SNIPPET_LINES = 400


class SourceServiceError(Exception):
    def __init__(self, status: int, code: str, message: str, **details: Any) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.details = details

    def to_dict(self) -> dict[str, Any]:
        return {"error": self.code, "message": self.message, **self.details}


class SourceService:
    """Read only exact, hash-pinned source ranges registered in a local catalog."""

    def __init__(self, catalog_path: Path) -> None:
        self.catalog_path = Path(catalog_path)
        self.workspace_root = self.catalog_path.resolve().parent.parent
        try:
            document = json.loads(self.catalog_path.read_text(encoding="utf-8"))
        except (OSError, UnicodeDecodeError, json.JSONDecodeError) as error:
            raise ValueError(f"Unable to load source catalog: {error}") from error
        entries = document.get("knowledge") if isinstance(document, dict) else None
        if not isinstance(entries, list):
            raise ValueError("Source catalog must contain a knowledge list")
        self._knowledge: dict[str, dict[str, Any]] = {}
        source_ids: set[str] = set()
        for entry in entries:
            if not isinstance(entry, dict):
                raise ValueError("Each source knowledge entry must be an object")
            knowledge_id = self._required_string(entry, "knowledge_id")
            if knowledge_id in self._knowledge:
                raise ValueError(f"Duplicate knowledge_id: {knowledge_id}")
            self._required_string(entry, "title")
            self._required_string(entry, "business_summary")
            model = entry.get("model_evidence")
            static = entry.get("source_evidence")
            if not isinstance(model, dict) or model.get("evidence_class") != "simulation_model":
                raise ValueError(f"{knowledge_id} must declare simulation_model evidence separately")
            if not isinstance(static, dict) or static.get("evidence_class") != "static_source_inspection":
                raise ValueError(f"{knowledge_id} must declare static_source_inspection evidence separately")
            if not isinstance(entry.get("unknowns"), list) or not all(isinstance(item, str) for item in entry["unknowns"]):
                raise ValueError(f"{knowledge_id} unknowns must be a string list")
            binding = entry.get("model_binding")
            if binding is not None:
                self._validate_model_binding_schema(knowledge_id, binding)
            sources = entry.get("sources")
            if not isinstance(sources, list):
                raise ValueError(f"{knowledge_id} sources must be a list")
            for source in sources:
                self._validate_source(source, source_ids)
            self._knowledge[knowledge_id] = entry

    @staticmethod
    def _required_string(document: dict[str, Any], key: str) -> str:
        value = document.get(key)
        if not isinstance(value, str) or not value:
            raise ValueError(f"Source catalog field {key} must be a non-empty string")
        return value

    def _validate_source(self, source: Any, source_ids: set[str]) -> None:
        if not isinstance(source, dict):
            raise ValueError("Each source location must be an object")
        for key in ("source_id", "repository", "repo_root", "branch", "commit", "relative_path", "symbol"):
            self._required_string(source, key)
        source_id = source["source_id"]
        if source_id in source_ids:
            raise ValueError(f"Duplicate source_id: {source_id}")
        source_ids.add(source_id)
        sha256 = self._required_string(source, "sha256")
        if not SHA256.fullmatch(sha256):
            raise ValueError(f"Invalid SHA-256 for {source_id}")
        start = source.get("start_line")
        end = source.get("end_line")
        if isinstance(start, bool) or isinstance(end, bool) or not isinstance(start, int) or not isinstance(end, int):
            raise ValueError(f"Source lines for {source_id} must be integers")
        if start < 1 or end < start or end - start + 1 > MAX_SOURCE_SNIPPET_LINES:
            raise ValueError(f"Source range for {source_id} exceeds the allowed snippet limits")

    def _validate_model_binding_schema(self, knowledge_id: str, binding: Any) -> None:
        if not isinstance(binding, dict):
            raise ValueError(f"{knowledge_id} model_binding must be an object")
        self._required_string(binding, "binding_id")
        files = binding.get("files")
        if not isinstance(files, list) or not files:
            raise ValueError(f"{knowledge_id} model_binding files must be a non-empty list")
        paths: set[str] = set()
        for item in files:
            if not isinstance(item, dict):
                raise ValueError(f"{knowledge_id} model binding files must be objects")
            path = self._required_string(item, "path")
            if path in paths:
                raise ValueError(f"Duplicate model binding path for {knowledge_id}: {path}")
            paths.add(path)
            relative = PurePosixPath(path)
            if (
                relative.is_absolute()
                or path != relative.as_posix()
                or "\\" in path
                or ":" in path
                or any(part in ("", ".", "..") for part in relative.parts)
            ):
                raise ValueError(f"Invalid model binding path for {knowledge_id}: {path}")
            sha256 = self._required_string(item, "sha256")
            if not SHA256.fullmatch(sha256):
                raise ValueError(f"Invalid model binding SHA-256 for {knowledge_id}: {path}")
            symbols = item.get("symbols")
            if (
                not isinstance(symbols, list)
                or not symbols
                or not all(isinstance(symbol, str) and symbol for symbol in symbols)
            ):
                raise ValueError(f"Model binding symbols for {knowledge_id}: {path} must be a non-empty string list")

    def validate_model_bindings(self, knowledge_id: str | None = None) -> list[dict[str, Any]]:
        entries = self._knowledge.values() if knowledge_id is None else [self._knowledge.get(knowledge_id)]
        validated = []
        for entry in entries:
            if entry is None:
                raise SourceServiceError(404, "unknown_knowledge", "未登记该 knowledge_id。")
            binding = entry.get("model_binding")
            if binding is None:
                continue
            files = [self._validate_model_file(entry["knowledge_id"], item) for item in binding["files"]]
            validated.append({"binding_id": binding["binding_id"], "files": files})
        return validated

    def _validate_model_file(self, knowledge_id: str, item: dict[str, Any]) -> dict[str, Any]:
        path = item["path"]
        candidate = self.workspace_root.joinpath(*PurePosixPath(path).parts)
        try:
            target = candidate.resolve(strict=True)
        except OSError as error:
            raise SourceServiceError(
                409,
                "stale_model",
                "当前模型实现文件不可读取；知识条目已失效。",
                knowledge_id=knowledge_id,
                path=path,
                reason="model_file_unavailable",
            ) from error
        if not target.is_relative_to(self.workspace_root) or target != candidate or not target.is_file():
            raise SourceServiceError(
                409,
                "stale_model",
                "当前模型实现路径不再匹配登记边界；知识条目已失效。",
                knowledge_id=knowledge_id,
                path=path,
                reason="invalid_model_path",
            )
        data = target.read_bytes()
        actual_sha256 = hashlib.sha256(data).hexdigest()
        if not hmac.compare_digest(actual_sha256, item["sha256"]):
            raise SourceServiceError(
                409,
                "stale_model",
                "当前模型实现的 SHA-256 已漂移；拒绝继续沿用旧知识。",
                knowledge_id=knowledge_id,
                path=path,
                expected_sha256=item["sha256"],
                actual_sha256=actual_sha256,
            )
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError as error:
            raise SourceServiceError(
                409,
                "stale_model",
                "当前模型实现不是可校验的 UTF-8 文本。",
                knowledge_id=knowledge_id,
                path=path,
                reason="model_not_utf8",
            ) from error
        missing_symbols = [symbol for symbol in item["symbols"] if symbol not in text]
        if missing_symbols:
            raise SourceServiceError(
                409,
                "stale_model",
                "当前模型实现缺少知识绑定的必要符号；拒绝继续沿用旧知识。",
                knowledge_id=knowledge_id,
                path=path,
                missing_symbols=missing_symbols,
            )
        return {"path": path, "sha256": actual_sha256, "symbols": list(item["symbols"])}

    def list_knowledge(self) -> dict[str, Any]:
        self.validate_model_bindings()
        return {
            "schema_version": "ctp_world.source-list.v1",
            "knowledge": [
                {
                    "knowledge_id": knowledge_id,
                    "title": entry["title"],
                    "source_count": len(entry["sources"]),
                    **{
                        key: entry[key]
                        for key in ("experience", "status")
                        if key in entry
                    },
                    **(
                        {"model_binding_id": entry["model_binding"]["binding_id"]}
                        if "model_binding" in entry else {}
                    ),
                }
                for knowledge_id, entry in self._knowledge.items()
            ],
        }

    def get_knowledge(self, knowledge_id: str) -> dict[str, Any]:
        entry = self._knowledge.get(knowledge_id)
        if entry is None:
            raise SourceServiceError(404, "unknown_knowledge", "未登记该 knowledge_id。")
        self.validate_model_bindings(knowledge_id)
        return {
            "schema_version": "ctp_world.source-knowledge.v1",
            "knowledge_id": knowledge_id,
            "title": entry["title"],
            "business_summary": entry["business_summary"],
            **{
                key: entry[key]
                for key in ("experience", "status")
                if key in entry
            },
            "model_evidence": dict(entry["model_evidence"]),
            "model_binding": (
                {
                    "binding_id": entry["model_binding"]["binding_id"],
                    "files": [dict(item) for item in entry["model_binding"]["files"]],
                }
                if "model_binding" in entry else None
            ),
            "source_evidence": dict(entry["source_evidence"]),
            "unknowns": list(entry["unknowns"]),
            "sources": [self._location(source) for source in entry["sources"]],
        }

    def get_content(self, knowledge_id: str, source_id: str) -> dict[str, Any]:
        entry = self._knowledge.get(knowledge_id)
        if entry is None:
            raise SourceServiceError(404, "unknown_knowledge", "未登记该 knowledge_id。")
        source = next((item for item in entry["sources"] if item["source_id"] == source_id), None)
        if source is None:
            raise SourceServiceError(
                404,
                "source_not_registered_for_knowledge",
                "该 source_id 没有登记在此知识条目下；拒绝跨知识读取。",
            )
        target = self._resolve_registered_file(source)
        try:
            with target.open("rb") as stream:
                data = stream.read(MAX_SOURCE_FILE_BYTES + 1)
        except OSError as error:
            raise SourceServiceError(404, "source_unavailable", f"登记源码不可读取：{error}") from error
        if len(data) > MAX_SOURCE_FILE_BYTES:
            raise SourceServiceError(413, "source_file_too_large", "登记源码文件超过服务读取上限。")
        actual_sha256 = hashlib.sha256(data).hexdigest()
        if not hmac.compare_digest(actual_sha256, source["sha256"]):
            raise SourceServiceError(
                409,
                "stale_source",
                "登记源码的 SHA-256 已漂移；当前文件不能作为该登记版本的证据，请重新核验 catalog。",
                expected_sha256=source["sha256"],
                actual_sha256=actual_sha256,
            )
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError as error:
            raise SourceServiceError(422, "source_not_utf8", "登记源码不是可展示的 UTF-8 文本。") from error
        lines = text.splitlines()
        start = source["start_line"]
        end = source["end_line"]
        if end > len(lines):
            raise SourceServiceError(422, "registered_lines_unavailable", "登记行范围超出当前哈希对应文件的内容。")
        content = "\n".join(lines[start - 1:end])
        content_bytes = len(content.encode("utf-8"))
        if content_bytes > MAX_SOURCE_SNIPPET_BYTES:
            raise SourceServiceError(413, "source_snippet_too_large", "登记代码片段超过展示大小上限。")
        return {
            "schema_version": "ctp_world.source-content.v1",
            "knowledge_id": knowledge_id,
            **self._location(source),
            "content": content,
            "line_count": end - start + 1,
            "content_bytes": content_bytes,
            "read_only": True,
        }

    def _resolve_registered_file(self, source: dict[str, Any]) -> Path:
        relative_text = source["relative_path"]
        relative = PurePosixPath(relative_text)
        if (
            not relative_text
            or relative.is_absolute()
            or relative_text != relative.as_posix()
            or "\\" in relative_text
            or ":" in relative_text
            or any(part in ("", ".", "..") for part in relative.parts)
        ):
            raise SourceServiceError(403, "invalid_registered_path", "登记 relative_path 不是规范、受限的仓库内相对路径。")
        try:
            root = Path(source["repo_root"]).resolve(strict=True)
        except OSError as error:
            raise SourceServiceError(404, "repository_unavailable", f"登记仓库根不可用：{error}") from error
        if not root.is_dir():
            raise SourceServiceError(403, "invalid_repository_root", "登记 repo_root 不是目录。")
        candidate = root.joinpath(*relative.parts)
        try:
            target = candidate.resolve(strict=True)
        except OSError as error:
            raise SourceServiceError(404, "source_unavailable", f"登记源码不存在：{error}") from error
        if not target.is_relative_to(root) or target != candidate:
            raise SourceServiceError(
                403,
                "source_outside_registered_root",
                "解析后的源码越出登记仓库根，或不精确等于登记相对路径。",
            )
        if not target.is_file():
            raise SourceServiceError(404, "source_not_file", "登记源码不是普通文件。")
        return target

    @staticmethod
    def _location(source: dict[str, Any]) -> dict[str, Any]:
        absolute_path = Path(source["repo_root"]).joinpath(*PurePosixPath(source["relative_path"]).parts)
        return {
            "source_id": source["source_id"],
            "evidence_class": "static_source_inspection",
            "repository": source["repository"],
            "repo_root": source["repo_root"],
            "branch": source["branch"],
            "commit": source["commit"],
            "relative_path": source["relative_path"],
            "absolute_path": str(absolute_path),
            "symbol": source["symbol"],
            "start_line": source["start_line"],
            "end_line": source["end_line"],
            "sha256": source["sha256"],
            "summary": source.get("summary", ""),
        }
