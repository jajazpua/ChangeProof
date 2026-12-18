#!/usr/bin/env python3
"""Strict JUnit evidence check for the pinned, patched MCP functional class.

This supplements the unchanged ChangeProof assert_junit_test_ran.py. A passing
report is not a substitute for checking the PHPUnit process exit status.
No PHP code or integration tests are executed by this script.
"""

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
EXPECTED_COUNT = 18
REQUIRED_METHODS = {
    "testToolUriVariablesAreInInputSchemaAndPassedToProvider",
    "testToolUriVariableIdIsRequiredWhenCallingTool",
}
BAD_ELEMENTS = {"skipped", "failure", "error", "incomplete"}


class GuardError(ValueError):
    """The source inventory or JUnit evidence is incomplete or inconsistent."""


def source_methods(source: str) -> list[str]:
    namespace = re.search(r"(?m)^[ \t]*namespace[ \t]+([^;\s]+)[ \t]*;", source)
    declaration = re.search(r"(?m)^[ \t]*class[ \t]+McpTest\b", source)
    if namespace is None or namespace.group(1) != TEST_CLASS.rsplit("\\", 1)[0] or declaration is None:
        raise GuardError("source is not the pinned MCP functional test class")
    methods = re.findall(
        r"(?m)^[ \t]*public[ \t]+function[ \t]+(test[A-Za-z0-9_]+)[ \t]*\(",
        source,
    )
    duplicates = sorted(name for name, count in Counter(methods).items() if count != 1)
    if duplicates:
        raise GuardError("duplicate source methods: " + ", ".join(duplicates))
    if len(methods) != EXPECTED_COUNT:
        raise GuardError(f"source must contain exactly {EXPECTED_COUNT} public test methods; found {len(methods)}")
    missing = REQUIRED_METHODS - set(methods)
    if missing:
        raise GuardError("source omits mandatory methods: " + ", ".join(sorted(missing)))
    return methods


def decimal_integer(value: str | None, label: str) -> int:
    if value is None or re.fullmatch(r"[0-9]+", value) is None:
        raise GuardError(f"{label} must be an explicit nonnegative decimal integer")
    try:
        return int(value)
    except ValueError as exc:
        raise GuardError(f"{label} is not a usable decimal integer") from exc


def validate_report(junit_path: Path, source_path: Path) -> dict:
    source_bytes = source_path.read_bytes()
    methods = source_methods(source_bytes.decode("utf-8"))
    junit_bytes = junit_path.read_bytes()
    root = ET.fromstring(junit_bytes)
    if root.tag not in {"testsuites", "testsuite"}:
        raise GuardError("expected an unnamespaced PHPUnit JUnit testsuites/testsuite root")

    for element in root.iter():
        if isinstance(element.tag, str) and "}" in element.tag:
            raise GuardError("namespaced JUnit elements are not supported by this pinned PHPUnit guard")
        if element.tag in BAD_ELEMENTS:
            raise GuardError(f"JUnit contains a {element.tag} element")
        if element.tag in {"testsuites", "testsuite"}:
            for counter in ("errors", "failures", "skipped", "incomplete"):
                if counter in element.attrib and decimal_integer(element.get(counter), f"suite {counter}") != 0:
                    raise GuardError(f"suite {counter} counter is not zero")

    cases = list(root.iter("testcase"))
    if len(cases) != EXPECTED_COUNT:
        raise GuardError(f"JUnit must contain exactly {EXPECTED_COUNT} testcases; found {len(cases)}")
    names = [case.get("name") for case in cases]
    duplicates = sorted(str(name) for name, count in Counter(names).items() if count != 1)
    if duplicates:
        raise GuardError("duplicate JUnit testcase names: " + ", ".join(duplicates))
    expected = set(methods)
    actual = set(names)
    if actual != expected:
        missing = sorted(expected - actual)
        unexpected = sorted(str(name) for name in actual - expected)
        raise GuardError(f"JUnit inventory mismatch; missing={missing}; unexpected={unexpected}")

    assertions = {}
    for case in cases:
        name = case.get("name")
        if case.get("class") != TEST_CLASS:
            raise GuardError(f"{name}: missing or wrong PHP test class")
        # PHPUnit 11.5 writes the PHP FQCN in class, but dots in classname.
        if "classname" in case.attrib and case.get("classname") != TEST_CLASS.replace("\\", "."):
            raise GuardError(f"{name}: wrong dotted JUnit classname")
        count = decimal_integer(case.get("assertions"), f"{name}: assertions")
        if count == 0:
            raise GuardError(f"{name}: assertions must be positive")
        assertions[name] = count

    return {
        "status": "PASS",
        "scope": "full pinned MCP functional class",
        "evidence": "JUnit structure and testcase status; PHPUnit exit code must be checked separately",
        "test_class": TEST_CLASS,
        "test_count": len(cases),
        "total_assertions": sum(assertions.values()),
        "methods": methods,
        "assertions_by_method": {name: assertions[name] for name in methods},
        "junit_sha256": hashlib.sha256(junit_bytes).hexdigest(),
        "test_source_sha256": hashlib.sha256(source_bytes).hexdigest(),
    }


def write_summary(path: Path, payload: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as handle:
            temporary = Path(handle.name)
            handle.write(payload)
        os.replace(temporary, path)
        temporary = None
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    if len(argv) != 3:
        print("Usage: python3 assert_mcp_suite.py junit_path patched_source_php output_json", file=sys.stderr)
        return 2
    junit_path, source_path, output_path = map(Path, argv)
    try:
        if output_path.resolve() in {junit_path.resolve(), source_path.resolve()}:
            raise GuardError("output_json must not alias either input file")
        # Remove any previous PASS before parsing or validating new evidence.
        output_path.unlink(missing_ok=True)
        result = validate_report(junit_path, source_path)
        payload = json.dumps(result, indent=2, ensure_ascii=False) + "\n"
        write_summary(output_path, payload)
    except (GuardError, OSError, UnicodeError, ET.ParseError) as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        return 1
    print(payload, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
