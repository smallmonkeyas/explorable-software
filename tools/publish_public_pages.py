import base64
import importlib.util
import json
import shutil
import subprocess
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

WORKSPACE = Path(__file__).resolve().parents[1]
OWNER = "smallmonkeyas"
REPO = "explorable-software"
BRANCH = "gh-pages"
FILE_BASE = f"https://{OWNER}.github.io/{REPO}"
GAME_BASE = f"{FILE_BASE}/play"
API_ROOT = f"https://api.github.com/repos/{OWNER}/{REPO}"


def run(command, cwd=None):
    result = subprocess.run(command, cwd=cwd, capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError(f"Command failed ({result.returncode}): {' '.join(map(str, command))}\n{result.stdout}\n{result.stderr}")
    return result


def github_credential():
    result = subprocess.run(
        ["git", "credential", "fill"],
        input="protocol=https\nhost=github.com\n\n",
        capture_output=True,
        text=True,
        check=True,
    )
    fields = dict(line.split("=", 1) for line in result.stdout.splitlines() if "=" in line)
    if not fields.get("username") or not fields.get("password"):
        raise RuntimeError("No GitHub credential is available")
    return fields["username"], fields["password"]


def main():
    report_path = Path(__file__).with_name("ctp-github-pages-publish.json")
    if report_path.exists():
        report_path.unlink()
    source_dir = Path(tempfile.mkdtemp(prefix="ctp-github-pages-"))
    public_dir = source_dir / "public"
    game_dir = source_dir / "game"
    python = WORKSPACE / ".venv" / "Scripts" / "python.exe"
    npm = shutil.which("npm.cmd") or shutil.which("npm")
    if not npm:
        raise RuntimeError("npm is required to build the public subpath game")
    run([npm, "run", "build:public"], cwd=WORKSPACE)
    build = run([
        str(python),
        str(WORKSPACE / "tools" / "build_public_review.py"),
        "--output-dir", str(source_dir),
        "--game-dist", str(WORKSPACE / "dist"),
        "--game-output-dir", str(game_dir),
        "--file-base-url", FILE_BASE,
        "--game-base-url", GAME_BASE,
    ])
    build_info = json.loads(build.stdout)
    release_id = build_info["release_id"]
    shutil.copytree(game_dir / "public", public_dir / "play")
    (public_dir / ".nojekyll").write_bytes(b"")

    # Reader navigation is generated with the absolute project URL for every depth.

    spec = importlib.util.spec_from_file_location("build_public_review", WORKSPACE / "tools" / "build_public_review.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    for path in public_dir.rglob("*"):
        if path.is_file() and path.suffix.lower() in module.TEXT_SUFFIXES:
            module.check_public_text(path.relative_to(public_dir).as_posix(), path.read_bytes())

    files = sorted(path for path in public_dir.rglob("*") if path.is_file())
    if not files:
        raise RuntimeError("Empty Pages snapshot")

    username, token = github_credential()
    if username.lower() != OWNER.lower():
        raise RuntimeError(f"Authorized account {username!r} does not match target owner {OWNER!r}")

    def api(method, path, payload=None):
        body = None if payload is None else json.dumps(payload).encode("utf-8")
        request = urllib.request.Request(
            API_ROOT + path,
            data=body,
            method=method,
            headers={
                "Authorization": f"Bearer {token}",
                "Accept": "application/vnd.github+json",
                "X-GitHub-Api-Version": "2022-11-28",
                "User-Agent": "CTP-World-Public-Publisher",
                "Content-Type": "application/json",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                raw = response.read()
                return response.status, json.loads(raw) if raw else None
        except urllib.error.HTTPError as error:
            detail = error.read().decode("utf-8", errors="replace")
            if error.code == 404:
                return error.code, None
            raise RuntimeError(f"GitHub API {method} {path} failed: {error.code} {detail}") from None

    status, existing_ref = api("GET", f"/git/ref/heads/{BRANCH}")
    parent = existing_ref["object"]["sha"] if status == 200 else None

    tree_entries = []
    total_bytes = 0
    for index, path in enumerate(files, 1):
        data = path.read_bytes()
        total_bytes += len(data)
        _, blob = api("POST", "/git/blobs", {
            "content": base64.b64encode(data).decode("ascii"),
            "encoding": "base64",
        })
        tree_entries.append({
            "path": path.relative_to(public_dir).as_posix(),
            "mode": "100644",
            "type": "blob",
            "sha": blob["sha"],
        })
        if index % 20 == 0 or index == len(files):
            print(f"Uploaded blobs {index}/{len(files)}", flush=True)

    _, tree = api("POST", "/git/trees", {"tree": tree_entries})
    commit_payload = {
        "message": f"Publish CTP World public review {release_id}",
        "tree": tree["sha"],
    }
    if parent:
        commit_payload["parents"] = [parent]
    _, commit = api("POST", "/git/commits", commit_payload)
    if parent:
        api("PATCH", f"/git/refs/heads/{BRANCH}", {"sha": commit["sha"], "force": False})
    else:
        api("POST", "/git/refs", {"ref": f"refs/heads/{BRANCH}", "sha": commit["sha"]})

    status, pages = api("GET", "/pages")
    source = (pages or {}).get("source") or {}
    if status == 200 and source.get("branch") == BRANCH and source.get("path") in {"/", "/(root)", ""}:
        pass
    elif status == 200:
        _, pages = api("PUT", "/pages", {"source": {"branch": BRANCH, "path": "/"}})
    else:
        _, pages = api("POST", "/pages", {"source": {"branch": BRANCH, "path": "/"}})

    report = {
        "schema": "ctp_world.github-pages-publish.v1",
        "release_id": release_id,
        "repository": f"https://github.com/{OWNER}/{REPO}",
        "branch": BRANCH,
        "commit": commit["sha"],
        "file_count": len(files),
        "size_bytes": str(total_bytes),
        "source_dir": str(source_dir),
        "static_index_url": f"{FILE_BASE}/review/INDEX.html",
        "manifest_url": f"{FILE_BASE}/manifest.json",
        "game_url": f"{GAME_BASE}/",
        "pages": pages,
    }
    report_path = Path(__file__).with_name("ctp-github-pages-publish.json")
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
