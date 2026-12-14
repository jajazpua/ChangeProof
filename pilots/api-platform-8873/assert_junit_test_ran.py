#!/usr/bin/env python3
"""Reject absent, skipped, failed or errored URI-id negative test results."""
import sys
import xml.etree.ElementTree as ET

METHOD = "testToolUriVariableIdIsRequiredWhenCallingTool"


def main():
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python3 assert_junit_test_ran.py path/to/junit.xml")
    root = ET.parse(sys.argv[1]).getroot()
    cases = [n for n in root.iter("testcase") if n.get("name") == METHOD]
    if not cases:
        raise SystemExit("FAIL: required testcase is absent from JUnit")
    for case in cases:
        for status in ("skipped", "failure", "error"):
            if case.find(status) is not None:
                raise SystemExit("FAIL: required testcase contains " + status)
        assertions = case.get("assertions")
        if assertions is not None and int(assertions) == 0:
            raise SystemExit("FAIL: required testcase recorded zero assertions")
    print("PASS: URI-id negative testcase executed without skip/failure/error")


if __name__ == "__main__":
    main()
