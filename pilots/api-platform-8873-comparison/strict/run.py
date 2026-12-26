#!/usr/bin/env python3
"""Run three independent, cold copies of the pinned McpTest class."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import xml.etree.ElementTree as ET

from guard import KIT, validate_console, validate_events, validate_junit, validate_scan
from common import (API_SHA, FACTORY_FILE, TEST_FILE, capture, checked, installed_graph,
                    inventory, locked_graph, read_json, require, sha256, verify_bundle, write_json)
from run_variants import snapshot

HERE = KIT / "strict"
BOOTSTRAP = HERE / "bootstrap.php"
PATCH = KIT / "patches/required_uri_variable_default_fix.patch"
CONFIG = "phpunit.strict.xml"
KERNEL = "tests/Fixtures/app/StrictBaseKernel.php"
FLAGS = [
    "--configuration", CONFIG, "--colors=never", "--ignore-baseline",
    "--display-deprecations", "--display-phpunit-deprecations", "--display-notices",
    "--fail-on-deprecation", "--fail-on-phpunit-deprecation", "--fail-on-notice",
    "--fail-on-warning", "--fail-on-phpunit-warning", "--fail-on-incomplete",
    "--fail-on-skipped", "--fail-on-risky", "--fail-on-empty-test-suite",
]


def prepare_strict_inputs(root: Path) -> None:
    """Derive siblings in this cold copy only. Keep both pinned files intact."""
    def replace_once(text: str, old: str, new: str) -> str:
        require(text.count(old) == 1, f"Expected exactly one strict input match for {old!r}")
        return text.replace(old, new)

    app = root / "tests/Fixtures/app/AppKernel.php"
    config = root / "phpunit.xml.dist"
    require(sha256(app) == "e128d2d62f26cbb900397a6b293c02137e2d3b3968110263feece339937dcb79",
            "Unexpected pinned AppKernel")
    require(sha256(config) == "aff56fd9ee0657e63fa623e7ebbeab65423b7b6282e19e716571f417d69643a2",
            "Unexpected pinned PHPUnit configuration")

    # The upstream compatibility probe only needs to know whether the old Type
    # exists. Composer can answer that without loading the deprecated class.
    kernel = app.read_text(encoding="utf-8")
    kernel = replace_once(kernel, "class AppKernel extends Kernel", "class StrictBaseKernel extends Kernel")
    kernel = replace_once(kernel, "!class_exists(Type::class)",
                          "false === (require __DIR__.'/../../../vendor/autoload.php')->findFile(Type::class)")
    with (root / KERNEL).open("x", encoding="utf-8") as out:
        out.write(kernel)

    xml = config.read_text(encoding="utf-8")
    with (root / CONFIG).open("x", encoding="utf-8") as out:
        out.write(replace_once(xml, 'ignoreIndirectDeprecations="true"', 'ignoreIndirectDeprecations="false"'))


def execute(variant: str, root: Path, target: Path, paths: list[str], template: dict,
            fixed_hash: str) -> dict:
    target.mkdir()
    require(snapshot(root, paths) == template, "Copy differs from the installed template")
    if variant != "baseline":
        checked(["git", "apply", "--whitespace=error", str(PATCH)], root)
        require(sha256(root / FACTORY_FILE) == fixed_hash, "Unexpected factory patch")
    prepare_strict_inputs(root)
    checked(["php", "-l", KERNEL], root)
    before = snapshot(root, paths)
    derived = {name: sha256(root / name) for name in (CONFIG, KERNEL)}
    write_json(target / "inputs.json", before)
    write_json(target / "strict-inputs.json", derived)
    shutil.copyfile(root / CONFIG, target / CONFIG)
    env = os.environ.copy()
    for key in ("DATABASE_URL", "RESOURCES", "APP_CACHE_DIR", "APP_LOG_DIR",
                "SYMFONY_DOTENV_VARS", "KERNEL_CLASS"):
        env.pop(key, None)
    env.update(APP_ENV="test", APP_PHPUNIT="true",
               EXTRA_FILTER_CONTROL="1" if variant == "control" else "0")
    code = capture(["php", str(KIT / "scripts/preflight.php")], root, target / "preflight.json",
                   target / "preflight.exit-code", env=env)
    require(code == 0 and read_json(target / "preflight.json")["passed"] is True,
            "PHP preflight failed")
    cmd = ["php", "vendor/bin/phpunit", *FLAGS, "--bootstrap", str(BOOTSTRAP),
           "--log-junit", str(target / "junit.xml"),
           "--log-events-text", str(target / "events.txt"), TEST_FILE]
    write_json(target / "command.json", {"argv": cmd, "variant": variant,
                                        "EXTRA_FILTER_CONTROL": env["EXTRA_FILTER_CONTROL"]})
    log = target / "phpunit.log"
    code = capture(cmd, root, log, target / "phpunit.exit-code", env=env)
    shutil.copyfile(root / ".strict-scan.json", target / "scan.json")
    scan = read_json(target / "scan.json")
    validate_scan(variant, scan)
    console = log.read_text(encoding="utf-8")
    validate_console(variant, console, code)
    junit = validate_junit(variant, target / "junit.xml")
    indirect = validate_events(variant, (target / "events.txt").read_text(encoding="utf-8"),
                               root, list(junit["testcases"]))
    require(snapshot(root, paths) == before, "Inputs changed during the run")
    require(all(sha256(root / name) == digest for name, digest in derived.items()),
            "Strict inputs changed during the run")
    result = {"phpunit_exit": code, "tests": junit["test_count"],
              "assertions": junit["total_assertions"], "junit_sha256": junit["junit_sha256"],
              "failures": sum(t["status"] == "failure" for t in junit["testcases"].values()),
              "resources": len(scan["resources"]), "known_indirect_events": indirect,
              "reported_deprecations": console.count("Deprecations: 1."),
              "outcome": {"baseline": "EXPECTED_ID_FAILURE", "fixed": "PASS",
                          "control": "EXPECTED_DEPRECATION_REJECTED"}[variant]}
    print(variant, json.dumps(result, sort_keys=True))
    return result


def run(source: Path, inputs: Path, out: Path, result: dict) -> None:
    provenance = verify_bundle(KIT)
    require("Composer version 2.9.8 " in checked(["composer", "--version", "--no-ansi"], source),
            "Expected Composer 2.9.8")
    require(checked(["git", "rev-parse", "HEAD"], source).strip() == API_SHA, "Wrong core revision")
    require(not out.is_relative_to(source), "Reports must be outside the template")
    for name in ("tests/Fixtures/app/var", ".phpunit.cache", ".mcp-filter-scan", ".strict-scan.json"):
        require(not (source / name).exists(), f"Expected a cold template, found {name}")
    paths = read_json(inputs / "pinned-source-paths.json")
    require(inventory(source, paths) == read_json(inputs / "pinned-source-inventory.json"),
            "Sources changed after preparation")
    for name in ("composer.lock", "composer.json"):
        require(sha256(source / name) == sha256(inputs / name), f"{name} changed after preparation")
    graph = installed_graph(source)
    require(len(graph) == 222 and graph == locked_graph(KIT / "historical/composer.lock"),
            "Installed packages differ from the pinned graph")
    template = snapshot(source, paths)
    result.update(packages=len(graph), core_sha=API_SHA, bootstrap_sha256=sha256(BOOTSTRAP),
                  template=template)
    for variant in ("baseline", "fixed", "control"):
        try:
            with tempfile.TemporaryDirectory(prefix="strict-8873-") as work:
                root = Path(work).resolve() / "core"
                shutil.copytree(source, root, symlinks=True)
                result["variants"][variant] = execute(
                    variant, root, out / variant, paths, template,
                    provenance["hashes"]["fixed_factory"]["sha256"])
        except (OSError, ValueError, RuntimeError, KeyError, ET.ParseError) as error:
            result["errors"].append(f"{variant}: {error}")
            print(result["errors"][-1], file=sys.stderr)
        write_json(out / "strict-result.json", result)
    require(not result["errors"] and len(result["variants"]) == 3, "Incomplete strict comparison")
    require(read_json(out / "control/inputs.json") == read_json(out / "fixed/inputs.json"),
            "Candidate and control inputs differ")
    strict_inputs = read_json(out / "baseline/strict-inputs.json")
    baseline = read_json(out / "baseline/preflight.json")
    for v in ("fixed", "control"):
        require(read_json(out / v / "strict-inputs.json") == strict_inputs,
                "Strict kernel or PHPUnit configuration differs across copies")
        runtime = read_json(out / v / "preflight.json")
        for key in ("php", "php_binary_sha256", "loaded_extensions", "ini_file_sha256", "versions"):
            require(runtime[key] == baseline[key], f"PHP runtime changed: {key}")
    result["php"] = baseline["php"]
    result["phpunit"] = baseline["versions"]["phpunit/phpunit"]


def summary(result: dict) -> str:
    lines = [
        "### Strict MCP · " + result["status"], "",
        "| Copy | Tests | Assertions | Failures | Deprecations | Indirect events (limit 0) | Exit |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for name, row in result["variants"].items():
        lines.append(f"| {name} | {row['tests']} | {row['assertions']} | {row['failures']} | "
                     f"{row['reported_deprecations']} | {row['known_indirect_events']} | "
                     f"{row['phpunit_exit']} |")
    lines += ["", "Only the missing-id failure on baseline and the AgentApi deprecation on "
              "control are expected. The fixed copy must pass cleanly. "
              "The separate historical workflow retains the original filter scan.", ""]
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("upstream", "inputs", "output"):
        parser.add_argument("--" + name, required=True, type=Path)
    args = parser.parse_args()
    out = args.output.resolve()
    out.mkdir(parents=True, exist_ok=False)
    result = {"status": "FAIL_OR_INCOMPLETE", "commit": os.getenv("GITHUB_SHA"),
              "run_id": os.getenv("GITHUB_RUN_ID"), "attempt": os.getenv("GITHUB_RUN_ATTEMPT"),
              "scope": "McpTest only; isolated filter registration", "variants": {}, "errors": []}
    write_json(out / "strict-result.json", result)
    try:
        run(args.upstream.resolve(), args.inputs.resolve(), out, result)
        result["status"] = "PASS"
    except (OSError, ValueError, RuntimeError, KeyError, ET.ParseError) as error:
        result["errors"].append(str(error))
        print(error, file=sys.stderr)
    write_json(out / "strict-result.json", result)
    (out / "SUMMARY.md").write_text(summary(result), encoding="utf-8")
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as stream:
            stream.write(summary(result))
    print("Strict MCP:", result["status"])
    return 0 if result["status"] == "PASS" else 1


if __name__ == "__main__":
    sys.exit(main())
