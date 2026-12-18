#!/usr/bin/env python3
"""Validate pinned inputs; install unchanged test patch and historical manifests."""
from __future__ import annotations

import argparse
from pathlib import Path
import shutil

from common import (API_SHA, SUBMITTED_SHA, TEST_FILE, FACTORY_FILE, checked,
                    inventory, require, sha256, verify_bundle, write_json)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("kit", "upstream", "submitted", "reports"):
        parser.add_argument("--" + name, required=True, type=Path)
    args = parser.parse_args()
    kit, upstream, submitted, reports = (getattr(args, n).resolve() for n in
                                        ("kit", "upstream", "submitted", "reports"))
    reports.mkdir(parents=True, exist_ok=True)
    provenance = verify_bundle(kit)
    for path, commit in ((upstream, API_SHA), (submitted, SUBMITTED_SHA)):
        require(checked(["git", "rev-parse", "HEAD"], path).strip() == commit, f"Wrong revision: {path}")
        require(not checked(["git", "status", "--porcelain=v1", "--untracked-files=all"], path),
                f"Checkout is not pristine: {path}")
    require(not (upstream / "composer.lock").exists(), "Unexpected upstream composer.lock")
    require(not (upstream / "vendor").exists(), "Unexpected preinstalled vendor directory")
    hashes = provenance["hashes"]
    checks = {
        upstream / "composer.json": "composer_original",
        upstream / TEST_FILE: "upstream_mcp_test",
        upstream / FACTORY_FILE: "upstream_factory",
        upstream / "phpunit.xml.dist": "phpunit_config",
        submitted / "pilots/api-platform-8873/missing_uri_id_negative.patch": "test_patch",
        submitted / "pilots/api-platform-8873/assert_junit_test_ran.py": "original_junit_guard",
        kit / "scripts/assert_mcp_suite.py": "original_full_suite_guard",
    }
    for path, key in checks.items():
        require(sha256(path) == hashes[key]["sha256"], f"Pinned source hash differs: {path}")
    patch = submitted / "pilots/api-platform-8873/missing_uri_id_negative.patch"
    checked(["git", "apply", "--check", "--whitespace=error", str(patch)], upstream)
    checked(["git", "apply", "--whitespace=error", str(patch)], upstream)
    require(sha256(upstream / TEST_FILE) == hashes["patched_mcp_test"]["sha256"], "Test patch produced unexpected bytes")
    checked(["git", "diff", "--exit-code", "--", "src"], upstream)
    require(checked(["git", "diff", "--name-only"], upstream).splitlines() == [TEST_FILE], "Test patch changed other files")
    shutil.copyfile(kit / "historical/composer.effective.json", upstream / "composer.json")
    shutil.copyfile(kit / "historical/composer.lock", upstream / "composer.lock")
    checked(["git", "diff", "--check"], upstream)
    (reports / "applied-test.patch").write_text(checked(["git", "diff", "--", TEST_FILE], upstream), encoding="utf-8")
    files = checked(["git", "ls-files", "-z", "--", "src", "tests", "phpunit.xml.dist", "phpunit.baseline.xml"], upstream)
    paths = [name for name in files.split("\0") if name]
    write_json(reports / "pinned-source-inventory.json", inventory(upstream, paths))
    write_json(reports / "pinned-source-paths.json", paths)
    for name in ("composer.json", "composer.lock"):
        shutil.copyfile(upstream / name, reports / name)
    shutil.copyfile(submitted / "pilots/api-platform-8873/assert_junit_test_ran.py", reports / "original-junit-guard.py")
    shutil.copyfile(kit / "scripts/assert_mcp_suite.py", reports / "original-full-suite-guard.py")
    shutil.copyfile(kit / "provenance.json", reports / "provenance.json")
    reference = reports / "historical-reference"
    reference.mkdir(exist_ok=True)
    for name in ("mcp-junit.xml", "phpunit.log", "preflight.json", "integration-result.json"):
        shutil.copyfile(kit / "historical" / name, reference / name)
    write_json(reports / "input-validation.json", {
        "status": "PASS", "api_platform_sha": API_SHA, "submitted_package_sha": SUBMITTED_SHA,
        "fix_source_sha": provenance["fix_source_sha"], "test_source_sha256": sha256(upstream / TEST_FILE),
        "composer_lock_sha256": sha256(upstream / "composer.lock"),
        "test_patch_unchanged": True, "source_code_fix_applied_to_template": False,
        "php_integration_executed": False,
    })
    print("Pinned inputs validated; original tests preserved; historical lock restored.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
