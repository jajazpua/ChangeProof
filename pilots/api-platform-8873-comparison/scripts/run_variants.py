#!/usr/bin/env python3
"""Run the complete MCP class twice from isolated copies of one installation."""
from __future__ import annotations

import argparse
import os
from pathlib import Path
import re
import shutil
import sys

from common import (FACTORY_FILE, LOCK_SHA256, TEST_FILE, TEST_SOURCE_SHA256,
                    capture, checked, installed_graph, inventory, json_hash,
                    locked_graph, read_json, require, sha256, verify_bundle, write_json)


def snapshot(root: Path, tracked_paths: list[str]) -> dict:
    vendor = inventory(root / "vendor")
    tracked = inventory(root, tracked_paths)
    return {
        "composer_lock_sha256": sha256(root / "composer.lock"),
        "composer_json_sha256": sha256(root / "composer.json"),
        "vendor_tree_sha256": json_hash(vendor),
        "vendor_entries": len(vendor),
        "installed_graph_sha256": json_hash(installed_graph(root)),
        "tracked_source_tree_sha256": json_hash(tracked),
        "test_source_sha256": sha256(root / TEST_FILE),
        "factory_sha256": sha256(root / FACTORY_FILE),
        "phpunit_config_sha256": sha256(root / "phpunit.xml.dist"),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("kit", "upstream", "submitted", "reports", "workdir"):
        parser.add_argument("--" + name, required=True, type=Path)
    args = parser.parse_args()
    kit, upstream, submitted, reports, workdir = (getattr(args, n).resolve() for n in
                                                ("kit", "upstream", "submitted", "reports", "workdir"))
    reports.mkdir(parents=True, exist_ok=True)
    output = reports / "variant-execution.json"
    output.unlink(missing_ok=True)
    result = {"status": "NOT_RUN", "same_dependencies_verified": False,
              "variants": {}, "errors": [], "scope": "All 18 MCP functional tests; not all API Platform suites"}
    write_json(output, result)
    try:
        provenance = verify_bundle(kit)
        require(not workdir.exists(), "Work directory already exists; use a fresh empty comparison location")
        require(not workdir.is_relative_to(upstream) and not upstream.is_relative_to(workdir),
                "Work directory and source checkout must be separate")
        require(sha256(upstream / "composer.lock") == LOCK_SHA256, "Composer installation changed the lock")
        require(sha256(upstream / "composer.json") == provenance["hashes"]["composer_effective"]["sha256"],
                "Composer installation changed the effective manifest")
        composer_version = checked(["composer", "--version", "--no-ansi"], upstream).strip()
        require(re.search(r"\bComposer version 2\.9\.8\b", composer_version) is not None,
                f"Expected historical Composer 2.9.8: {composer_version}")
        (reports / "composer-version.txt").write_text(composer_version + "\n", encoding="utf-8")
        graph = installed_graph(upstream)
        require(graph == locked_graph(kit / "historical/composer.lock"), "Installed graph differs from historical lock")
        require(len(graph) == 222, "Expected all 222 historical packages, including development dependencies")
        write_json(reports / "installed-dependency-graph.json", graph)
        paths = read_json(reports / "pinned-source-paths.json")
        expected_sources = read_json(reports / "pinned-source-inventory.json")
        require(inventory(upstream, paths) == expected_sources, "Installation modified pinned source or tests")
        original_guard = submitted / "pilots/api-platform-8873/assert_junit_test_ran.py"
        require(sha256(original_guard) == provenance["hashes"]["original_junit_guard"]["sha256"], "Original JUnit guard changed")
        full_guard = kit / "scripts/assert_mcp_suite.py"
        require(sha256(full_guard) == provenance["hashes"]["original_full_suite_guard"]["sha256"], "Full-suite guard changed")

        template = snapshot(upstream, paths)
        write_json(reports / "vendor-file-inventory.json", inventory(upstream / "vendor"))
        write_json(reports / "template-fingerprint.json", template)
        workdir.mkdir()

        # Make BOTH pristine copies before running either test suite. Physical vendor
        # copies keep Composer's root-relative autoload and fixture state independent.
        # Each copy retains its own .git so patch paths never resolve against a parent repo.
        roots = {name: workdir / name for name in ("baseline", "fixed")}
        for root in roots.values():
            shutil.copytree(upstream, root, symlinks=True)
            require(snapshot(root, paths) == template, "Pristine copy differs from installed template")
        fix = kit / "patches/required_uri_variable_default_fix.patch"
        checked(["git", "apply", "--check", "--whitespace=error", str(fix)], roots["fixed"])
        checked(["git", "apply", "--whitespace=error", str(fix)], roots["fixed"])
        fixed_sources = inventory(roots["fixed"], paths)
        changed = sorted(p for p in paths if fixed_sources[p] != expected_sources[p])
        require(changed == [FACTORY_FILE], f"Fix changed unexpected tracked files: {changed}")
        require(sha256(roots["fixed"] / FACTORY_FILE) == provenance["hashes"]["fixed_factory"]["sha256"],
                "Fixed factory differs from the supplied patch result")
        shutil.copyfile(fix, reports / "applied-fix.patch")

        env = dict(os.environ)
        removed = []
        for key in ("DATABASE_URL", "RESOURCES", "APP_CACHE_DIR", "APP_LOG_DIR", "SYMFONY_DOTENV_VARS"):
            if key in env:
                removed.append(key)
                env.pop(key)
        env.update({"APP_ENV": "test", "APP_PHPUNIT": "true", "COMPOSER_ROOT_VERSION": "5.0.x-dev"})
        result["removed_runtime_override_names"] = removed
        result["installed_package_count"] = len(graph)
        result["template"] = template
        result["fixed_changed_source_files"] = changed

        for name, root in roots.items():
            target = reports / name
            target.mkdir()
            shutil.copyfile(root / TEST_FILE, target / "McpTest.php")
            shutil.copyfile(root / FACTORY_FILE, target / "ToolInputSchemaFactory.php")
            before = snapshot(root, paths)
            write_json(target / "fingerprint-before.json", before)
            observed = {"status": "NOT_RUN", "before": before}
            result["variants"][name] = observed
            write_json(output, result)
            # Syntax/preflight failures are infrastructure failures, never expected regressions.
            for filename in (TEST_FILE, FACTORY_FILE, str(kit / "scripts/preflight.php")):
                checked(["php", "-l", filename], root)
            code = capture(["php", str(kit / "scripts/preflight.php")], root,
                           target / "preflight.json", target / "preflight.exit-code", env=env)
            observed["preflight_exit_code"] = code
            if code != 0:
                result["errors"].append(f"{name}: preflight failed ({code}); PHPUnit not run")
                continue
            require(read_json(target / "preflight.json")["passed"] is True, f"{name}: preflight evidence invalid")
            observed["preflight"] = read_json(target / "preflight.json")
            command = ["php", "vendor/bin/phpunit", "--configuration", "phpunit.xml.dist", "--colors=never",
                       "--fail-on-skipped", "--fail-on-incomplete", "--fail-on-risky", "--fail-on-warning",
                       "--log-junit", str(target / "junit.xml"), TEST_FILE]
            write_json(target / "phpunit-command.json", {"argv": command, "working_directory": str(root)})
            observed["phpunit_exit_code"] = capture(command, root, target / "phpunit.log",
                                                    target / "phpunit.exit-code", env=env)
            observed["original_guard_exit_code"] = capture(
                [sys.executable, "-B", str(original_guard), str(target / "junit.xml")], root,
                target / "original-junit-guard.log", target / "original-junit-guard.exit-code", env=env)
            observed["full_suite_guard_exit_code"] = capture(
                [sys.executable, "-B", str(full_guard), str(target / "junit.xml"), str(root / TEST_FILE),
                 str(target / "full-suite-guard.json")], root,
                target / "full-suite-guard.log", target / "full-suite-guard.exit-code", env=env)
            after = snapshot(root, paths)
            write_json(target / "fingerprint-after.json", after)
            observed["after"] = after
            observed["status"] = "EXECUTED"
            if before != after:
                result["errors"].append(f"{name}: dependencies, tracked source, tests or config changed during execution")
            write_json(output, result)

        dependency_keys = ("composer_lock_sha256", "composer_json_sha256", "vendor_tree_sha256",
                           "vendor_entries", "installed_graph_sha256", "test_source_sha256", "phpunit_config_sha256")
        both_ran = all(result["variants"].get(n, {}).get("status") == "EXECUTED" for n in roots)
        same = both_ran and all(
            result["variants"][name][phase][key] == template[key]
            for name in roots for phase in ("before", "after") for key in dependency_keys)
        result["same_dependencies_verified"] = same
        require(same, "Both versions must execute with byte-identical dependencies, tests and PHPUnit config")
        runtime_keys = ("php", "php_binary", "php_binary_sha256", "loaded_extensions", "ini_file_sha256",
                        "app_env", "versions", "psr17_factories")
        runtime_equal = all(result["variants"]["baseline"]["preflight"][key]
                            == result["variants"]["fixed"]["preflight"][key] for key in runtime_keys)
        result["same_php_runtime_verified"] = runtime_equal
        require(runtime_equal, "The variants did not use identical PHP binaries, versions, extensions and INI files")
        result["historical_php"] = "8.3.37"
        result["actual_php"] = result["variants"]["baseline"]["preflight"]["php"]
        result["matches_historical_php_patch"] = result["actual_php"] == result["historical_php"]
        require(template["test_source_sha256"] == TEST_SOURCE_SHA256, "Test source fingerprint changed")
        for name in roots:
            wanted = 1 if name == "baseline" else 0
            require(result["variants"][name]["full_suite_guard_exit_code"] == wanted,
                    f"{name}: preserved full-suite guard did not return {wanted}")
        require(not result["errors"], "; ".join(result["errors"]))
        result["status"] = "EXECUTED_WITH_IDENTICAL_DEPENDENCIES"
        result["interpretation"] = "Execution and dependency checks only; compare_junit.py must still validate actual test outcomes."
        write_json(output, result)
        return 0
    except (OSError, ValueError, RuntimeError, KeyError, TypeError) as exc:
        result["status"] = "FAIL_OR_INCOMPLETE"
        result["errors"].append(str(exc))
        write_json(output, result)
        print(f"FAIL: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
