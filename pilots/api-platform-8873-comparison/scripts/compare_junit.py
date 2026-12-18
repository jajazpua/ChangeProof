#!/usr/bin/env python3
"""Compare recorded PHPUnit evidence; this program does not run PHP tests.

The historical failure is immutable. A new baseline must reproduce that exact
failure, while the fixed run must execute the same complete test source cleanly.
Dependency/source fingerprints are a separate workflow gate.
"""

from __future__ import annotations

import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import xml.etree.ElementTree as ET

TEST_CLASS = "ApiPlatform\\Tests\\Functional\\McpTest"
TARGET = "testToolUriVariableIdIsRequiredWhenCallingTool"
POSITIVE = "testToolUriVariablesAreInInputSchemaAndPassedToProvider"
FAILURE_TYPE = "PHPUnit\\Framework\\ExpectationFailedException"
FAILURE_MESSAGE = "Failed asserting that -32603 is identical to -32602."
HISTORICAL_SHA256 = "a5609d6f5f2df3024ce4d464b359735b33e242ed4f4c4a4f298ed0e0851df017"
HISTORICAL_LOG_SHA256 = "c0892a6a99eb6af091431aa9d394bff2a7e52627c734ca779422d5a7cc341aa2"
EXPECTED_TESTS = 18
HISTORICAL_ASSERTIONS = 167
MIN_FIXED_TARGET_ASSERTIONS = 9
STATUS_TAGS = {"failure", "error", "skipped", "incomplete", "risky", "warning"}
PATH_ARGUMENTS = (
    "baseline_source", "fixed_source", "historical_junit", "baseline_junit",
    "fixed_junit", "baseline_exit_code", "fixed_exit_code",
    "baseline_guard_exit_code", "fixed_guard_exit_code",
    "historical_log", "baseline_log",
)


class GuardError(ValueError):
    """Missing, contradictory or unexpected evidence."""


def require(condition: bool, message: str) -> None:
    if not condition:
        raise GuardError(message)


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def integer(value: str | None, label: str) -> int:
    require(value is not None and re.fullmatch(r"[0-9]+", value) is not None,
            f"{label}: expected explicit nonnegative decimal integer")
    try:
        return int(value)
    except ValueError as exc:
        raise GuardError(f"{label}: invalid decimal integer") from exc


def source_inventory(path: Path) -> tuple[list[str], str]:
    data = path.read_bytes()
    source = data.decode("utf-8")
    namespace = re.search(r"(?m)^[ \t]*namespace[ \t]+([^;\s]+)[ \t]*;", source)
    declaration = re.search(r"(?m)^[ \t]*(?:final[ \t]+)?class[ \t]+McpTest\b", source)
    require(namespace is not None and namespace.group(1) == TEST_CLASS.rsplit("\\", 1)[0]
            and declaration is not None, "source: wrong namespace or test class")
    methods = re.findall(r"(?m)^[ \t]*public[ \t]+function[ \t]+(test[A-Za-z0-9_]+)[ \t]*\(", source)
    require(len(methods) == EXPECTED_TESTS, f"source: expected {EXPECTED_TESTS} test methods")
    require(len(set(methods)) == len(methods), "source: duplicate test method")
    require({TARGET, POSITIVE} <= set(methods), "source: mandatory URI tests missing")
    return methods, digest(data)


def read_report(path: Path, methods: list[str]) -> dict:
    data = path.read_bytes()
    require(0 < len(data) <= 4 * 1024 * 1024, "JUnit: empty or unreasonably large input")
    require(b"<!DOCTYPE" not in data.upper() and b"<!ENTITY" not in data.upper(),
            "JUnit: document types and entities are not accepted")
    root = ET.fromstring(data)
    require(root.tag in {"testsuites", "testsuite"}, "JUnit: unsupported root")
    parents = {child: parent for parent in root.iter() for child in parent}
    for element in root.iter():
        require(isinstance(element.tag, str) and "}" not in element.tag,
                "JUnit: namespaced elements are not supported")
        if element.tag in STATUS_TAGS:
            require(element.tag in {"failure", "error", "skipped"},
                    f"JUnit: {element.tag} evidence is not accepted")
            require(parents.get(element) is not None and parents[element].tag == "testcase",
                    f"JUnit: orphan {element.tag} element")
        if element.tag == "testcase":
            require(parents.get(element) is not None and parents[element].tag == "testsuite",
                    "JUnit: testcase must be directly inside a testsuite")
        if element.tag in {"testsuite", "testsuites"} and element is not root:
            require(parents.get(element) is not None and parents[element].tag in {"testsuite", "testsuites"},
                    "JUnit: suite has an invalid parent")

    cases = list(root.iter("testcase"))
    require(len(cases) == EXPECTED_TESTS, f"JUnit: expected exactly {EXPECTED_TESTS} testcases")
    names = [case.get("name") for case in cases]
    require(len(Counter(names)) == len(cases), "JUnit: duplicate testcase identity")
    require(set(names) == set(methods), "JUnit: testcase inventory does not match PHP source")
    records = {}
    for case in cases:
        name = case.get("name")
        require(case.get("class") == TEST_CLASS, f"{name}: wrong or missing PHP class")
        require(case.get("classname") == TEST_CLASS.replace("\\", "."),
                f"{name}: wrong or missing dotted JUnit classname")
        assertions = integer(case.get("assertions"), f"{name}: assertions")
        require(assertions > 0, f"{name}: zero assertions")
        statuses = [child for child in case if child.tag in STATUS_TAGS]
        require(len(statuses) <= 1, f"{name}: contradictory or duplicate testcase status")
        status = statuses[0] if statuses else None
        records[name] = {
            "assertions": assertions,
            "status": status.tag if status is not None else "passed",
            "failure_type": status.get("type") if status is not None else None,
            "failure_text": "".join(status.itertext()).strip() if status is not None else None,
        }

    suites = list(root.iter("testsuite"))
    require(any(suite.get("name") == TEST_CLASS for suite in suites),
            "JUnit: expected MCP testsuite is missing")
    for suite in root.iter():
        if suite.tag not in {"testsuite", "testsuites"}:
            continue
        descendants = list(suite.iter("testcase"))
        observed = {
            "tests": len(descendants),
            "assertions": sum(records[case.get("name")]["assertions"] for case in descendants),
            "failures": sum(records[case.get("name")]["status"] == "failure" for case in descendants),
            "errors": sum(records[case.get("name")]["status"] == "error" for case in descendants),
            "skipped": sum(records[case.get("name")]["status"] == "skipped" for case in descendants),
        }
        for counter, count in observed.items():
            if suite.tag == "testsuite" or counter in suite.attrib:
                require(integer(suite.get(counter), f"suite {counter}") == count,
                        f"JUnit: suite {counter} counter contradicts descendant testcases")
        for counter in ("incomplete", "risky", "disabled", "warnings"):
            if counter in suite.attrib:
                require(integer(suite.get(counter), f"suite {counter}") == 0,
                        f"JUnit: nonzero suite {counter} counter")

    return {
        "test_class": TEST_CLASS,
        "test_count": len(cases),
        "total_assertions": sum(item["assertions"] for item in records.values()),
        "assertions_by_method": {name: records[name]["assertions"] for name in methods},
        "testcases": {name: records[name] for name in methods},
        "junit_sha256": digest(data),
    }


def require_historical_failure(report: dict) -> None:
    require(report["total_assertions"] == HISTORICAL_ASSERTIONS,
            "baseline: expected the historical 167 assertions")
    failures = {name: case for name, case in report["testcases"].items() if case["status"] != "passed"}
    require(set(failures) == {TARGET}, "baseline: expected only the specified URI-id failure")
    failure = failures[TARGET]
    require(failure["status"] == "failure" and failure["failure_type"] == FAILURE_TYPE,
            "baseline: wrong failure kind or exception type")
    lines = (failure["failure_text"] or "").splitlines()
    require(len(lines) >= 2 and lines[0] == TEST_CLASS + "::" + TARGET
            and lines[1] == FAILURE_MESSAGE, "baseline: exact -32603 versus -32602 failure was not reproduced")
    require(failure["assertions"] == 3, "baseline: unexpected regression-test assertion count")


def exit_code(path: Path, label: str) -> int:
    code = integer(path.read_text(encoding="ascii").strip(), label)
    require(code <= 255, f"{label}: not a process exit code")
    return code


def normalize_log(path: Path) -> tuple[str, dict]:
    """Normalize four explicit environmental differences; never drop diagnostics."""
    data = path.read_bytes()
    require(0 < len(data) <= 4 * 1024 * 1024, "console log: empty or unreasonably large input")
    text = data.decode("utf-8").replace("\r\n", "\n").replace("\r", "\n")
    configurations = re.findall(r"(?m)^Configuration: (/[^\n]+/phpunit\.xml\.dist)$", text)
    require(len(configurations) == 1, "console log: expected one absolute PHPUnit configuration path")
    checkout_root = configurations[0].rsplit("/", 1)[0]
    versions = re.findall(r"(?m)^Runtime:       PHP ([0-9]+\.[0-9]+\.[0-9]+)$", text)
    require(len(versions) == 1 and re.fullmatch(r"8\.3\.[0-9]+", versions[0]) is not None,
            "console log: runtime must be one stable PHP 8.3.x version")
    timing = r"(?m)^Time: [0-9]{2,}:[0-9]{2}\.[0-9]{3}, Memory: [0-9]+\.[0-9]{2} MB$"
    require(len(re.findall(timing, text)) == 1, "console log: expected one PHPUnit Time/Memory line")
    # Only the exact inferred checkout prefix is replaced, including its slash.
    # Lines, diagnostic text, warning totals and final counters remain unchanged.
    normalized = text.replace(checkout_root + "/", "<CHECKOUT>/")
    normalized = normalized.replace("Runtime:       PHP " + versions[0] + "\n",
                                    "Runtime:       PHP 8.3.<PATCH>\n")
    normalized = re.sub(timing, "Time: <ELAPSED>, Memory: <MEMORY> MB", normalized)
    return normalized, {
        "raw_sha256": digest(data),
        "normalized_sha256": digest(normalized.encode("utf-8")),
        "php_version": versions[0],
        "checkout_root": checkout_root,
    }


def compare_console_logs(paths: dict[str, Path]) -> dict:
    require(digest(paths["historical_log"].read_bytes()) == HISTORICAL_LOG_SHA256,
            "historical console log bytes differ from the verified GitHub artifact")
    historical_text, historical_metadata = normalize_log(paths["historical_log"])
    baseline_text, baseline_metadata = normalize_log(paths["baseline_log"])
    return {
        "matched": historical_text == baseline_text,
        "historical": historical_metadata,
        "baseline": baseline_metadata,
        "normalization_scope": [
            "CRLF/CR/LF newline style only",
            "exact checkout-root prefix inferred from Configuration path",
            "one PHPUnit Time/Memory line with validated numeric format",
            "Runtime PHP patch version only within stable 8.3.x",
        ],
        "raw_logs_modified": False,
        "diagnostics_and_footer_compared_exactly": True,
    }


def audit(paths: dict[str, Path], result: dict | None = None) -> dict:
    result = result if result is not None else {}
    baseline_methods, baseline_hash = source_inventory(paths["baseline_source"])
    fixed_methods, fixed_hash = source_inventory(paths["fixed_source"])
    require(baseline_hash == fixed_hash and baseline_methods == fixed_methods,
            "source: baseline and fixed test source bytes differ")
    result["test_source_sha256"] = baseline_hash
    require(digest(paths["historical_junit"].read_bytes()) == HISTORICAL_SHA256,
            "historical JUnit bytes differ from the verified GitHub artifact")
    historical = read_report(paths["historical_junit"], baseline_methods)
    require_historical_failure(historical)
    result["historical"] = historical
    baseline = read_report(paths["baseline_junit"], baseline_methods)
    result["baseline"] = baseline
    require_historical_failure(baseline)
    require(baseline["assertions_by_method"] == historical["assertions_by_method"],
            "baseline: assertions per testcase differ from the historical run")
    console = compare_console_logs(paths)
    result["baseline_console_comparison"] = console
    require(console["matched"],
            "baseline: normalized console log differs from historical diagnostics or footer")
    fixed = read_report(paths["fixed_junit"], fixed_methods)
    result["fixed"] = fixed
    require(all(case["status"] == "passed" for case in fixed["testcases"].values()),
            "fixed: every testcase must pass without skips/errors/failures")
    for name, count in fixed["assertions_by_method"].items():
        if name == TARGET:
            require(count >= MIN_FIXED_TARGET_ASSERTIONS,
                    "fixed: regression test did not complete all required assertions")
        else:
            require(count == historical["assertions_by_method"][name],
                    f"fixed: assertion count changed in existing test {name}")
    codes = {name: exit_code(paths[name], name) for name in PATH_ARGUMENTS if name.endswith("exit_code")}
    result["process_exit_codes"] = codes
    expected = {"baseline_exit_code": 1, "fixed_exit_code": 0,
                "baseline_guard_exit_code": 1, "fixed_guard_exit_code": 0}
    require(codes == expected, "process exits: require baseline PHPUnit/guard 1/1 and fixed PHPUnit/guard 0/0")
    result.update({"status": "PASS", "baseline_status": "EXPECTED_FAILURE", "fixed_status": "PASS",
                   "comparison_passed": True, "methods": baseline_methods})
    return result


def write_json(path: Path, result: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as handle:
            temporary = Path(handle.name)
            json.dump(result, handle, indent=2, ensure_ascii=False)
            handle.write("\n")
        os.replace(temporary, path)
        temporary = None
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    for name in PATH_ARGUMENTS:
        parser.add_argument("--" + name.replace("_", "-"), required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args(argv)
    paths = {name: getattr(args, name) for name in PATH_ARGUMENTS}
    if args.output.resolve() in {path.resolve() for path in paths.values()}:
        print("FAIL: output must not alias an input file", file=sys.stderr)
        return 2
    result = {"status": "FAIL_OR_INCOMPLETE", "comparison_passed": False,
              "scope": "Recorded PHPUnit/JUnit evidence only; dependency and source gates are separate",
              "historical_run_url": "https://github.com/jajazpua/ChangeProof/actions/runs/49457998946"}
    try:
        args.output.unlink(missing_ok=True)
        audit(paths, result)
    except (GuardError, OSError, UnicodeError, ET.ParseError) as exc:
        result["error"] = str(exc)
    try:
        write_json(args.output, result)
    except OSError as exc:
        print(f"FAIL: could not write evidence result: {exc}", file=sys.stderr)
        return 1
    print(json.dumps({name: result[name] for name in ("status", "comparison_passed", "error") if name in result}))
    return 0 if result["comparison_passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
