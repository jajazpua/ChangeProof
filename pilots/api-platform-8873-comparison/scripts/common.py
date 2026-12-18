#!/usr/bin/env python3
"""Small stdlib helpers for the API Platform #8873 comparison."""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import stat
import subprocess
import sys

API_SHA = "87e14ee723dd901cc5ce890e4e4c9d414a78b5b3"
SUBMITTED_SHA = "9c2e37fbebfd215c20f70511f3b751ed2a1a31af"
FIX_SOURCE_SHA = "41160e92b2a3604b1ce540e7ebf9ac5bbdac4656"
LOCK_SHA256 = "83e599a519a141dbcbff8ce6ea3bfb7e3931f535d9d84a346452efc1ef15e293"
FIX_SHA256 = "b79f96975e24682e5431da4059ca073733131344c85209ee20c15751f3699d56"
TEST_SOURCE_SHA256 = "38758682e451a503f8618d55f83a5ea8af716106eb2352c879ee5cb6e8140c40"
TEST_FILE = "tests/Functional/McpTest.php"
FACTORY_FILE = "src/Mcp/JsonSchema/ToolInputSchemaFactory.php"


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def json_hash(value: object) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, value: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + ".tmp")
    temporary.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(temporary, path)


def checked(command: list[str], cwd: Path | None = None) -> str:
    result = subprocess.run(command, cwd=cwd, capture_output=True, text=True, check=False)
    if result.returncode:
        raise RuntimeError(f"Command failed ({result.returncode}): {command!r}\n{result.stdout}{result.stderr}")
    return result.stdout


def capture(command: list[str], cwd: Path, log: Path, exit_file: Path,
            env: dict[str, str] | None = None, timeout: int = 600) -> int:
    """Record the real process code. No shell, pipeline, or success substitution."""
    log.parent.mkdir(parents=True, exist_ok=True)
    exit_file.unlink(missing_ok=True)
    with log.open("wb") as output:
        try:
            result = subprocess.run(command, cwd=cwd, env=env, stdout=output,
                                    stderr=subprocess.STDOUT, timeout=timeout, check=False)
            code = result.returncode
        except subprocess.TimeoutExpired:
            output.write(b"\nHARNESS: process timeout; this is not a valid test result.\n")
            code = 124
        except OSError as exc:
            output.write((f"\nHARNESS: process could not start: {exc}\n").encode())
            code = 127
    exit_file.write_text(str(code) + "\n", encoding="ascii")
    sys.stdout.write(log.read_text(encoding="utf-8", errors="replace"))
    print(f"Recorded exit code: {code}")
    return code


def inventory(root: Path, paths: list[str] | None = None) -> dict:
    """Content/mode/link inventory, independent of checkout's absolute path."""
    root = root.resolve()
    candidates = [root / p for p in paths] if paths is not None else list(root.rglob("*"))
    entries = {}
    for path in sorted(candidates):
        rel = path.relative_to(root).as_posix()
        if path.is_symlink():
            require(path.resolve().is_relative_to(root), f"External symlink in inventory: {rel}")
            entries[rel] = {"kind": "symlink", "target": os.readlink(path)}
        elif path.is_file():
            entries[rel] = {"kind": "file", "sha256": sha256(path),
                            "mode": stat.S_IMODE(path.stat().st_mode)}
        elif paths is not None:
            raise ValueError(f"Required tracked file missing: {rel}")
    require(bool(entries), f"Empty inventory: {root}")
    return entries


def graph_from_packages(packages: list[dict]) -> list[dict]:
    result = [{"name": p["name"], "version": p["version"].lstrip("v"),
               "source_reference": p.get("source", {}).get("reference"),
               "dist_reference": p.get("dist", {}).get("reference")} for p in packages]
    require(len({p["name"] for p in result}) == len(result), "Duplicate dependency package names")
    return sorted(result, key=lambda item: item["name"])


def installed_graph(root: Path) -> list[dict]:
    installed = read_json(root / "vendor/composer/installed.json")
    return graph_from_packages(installed["packages"] if isinstance(installed, dict) else installed)


def locked_graph(lock: Path) -> list[dict]:
    data = read_json(lock)
    return graph_from_packages(data["packages"] + data["packages-dev"])


def verify_bundle(kit: Path) -> dict:
    manifest = read_json(kit / "bundle-integrity.json")
    for relative, expected in manifest["files"].items():
        path = Path(relative)
        require(not path.is_absolute() and ".." not in path.parts, "Unsafe bundle manifest path")
        require(sha256(kit / path) == expected, f"Bundle file changed: {relative}")
    provenance = read_json(kit / "provenance.json")
    require(provenance["api_platform_sha"] == API_SHA, "Unexpected API Platform revision")
    require(provenance["submitted_package_sha"] == SUBMITTED_SHA, "Unexpected submitted test revision")
    require(provenance["fix_source_sha"] == FIX_SOURCE_SHA, "Unexpected fix source revision")
    require(sha256(kit / "historical/composer.lock") == LOCK_SHA256, "Historical lock changed")
    require(sha256(kit / "patches/required_uri_variable_default_fix.patch") == FIX_SHA256, "Fix patch changed")
    require(sha256(kit / "fixtures/McpTest.php") == TEST_SOURCE_SHA256, "Expected test source changed")
    return provenance
