#!/usr/bin/env python3
"""Unit tests for the evidence guard, never PHP/integration test results.

The baseline fixture is the actual downloaded GitHub JUnit. Passing fixed XML is
explicitly synthetic, constructed in temporary directories to test acceptance
and rejection logic. It is not shipped as a successful integration result.
"""

from __future__ import annotations

import contextlib
import copy
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
import xml.etree.ElementTree as ET

import compare_junit as guard

PACKAGE = Path(__file__).resolve().parents[1]
HISTORICAL = Path(os.environ.get("CP8873_HISTORICAL_JUNIT", str(PACKAGE / "historical" / "mcp-junit.xml")))
HISTORICAL_LOG = Path(os.environ.get("CP8873_HISTORICAL_LOG", str(PACKAGE / "historical" / "phpunit.log")))
SOURCE = Path(os.environ.get("CP8873_TEST_SOURCE", str(PACKAGE / "fixtures" / "McpTest.php")))


def recount(root: ET.Element) -> None:
    """Update synthetic fixture counters without changing testcase outcomes."""
    for suite in root.iter("testsuite"):
        cases = list(suite.iter("testcase"))
        counts = {
            "tests": len(cases),
            "assertions": sum(int(case.get("assertions", "0")) for case in cases),
            "failures": sum(case.find("failure") is not None for case in cases),
            "errors": sum(case.find("error") is not None for case in cases),
            "skipped": sum(case.find("skipped") is not None for case in cases),
        }
        for name, value in counts.items():
            suite.set(name, str(value))


class ComparisonGuardTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary = tempfile.TemporaryDirectory(prefix="cp8873-synthetic-guard-")
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.paths = {name: self.root / name for name in guard.PATH_ARGUMENTS}
        for name in ("baseline_source", "fixed_source"):
            self.paths[name].write_bytes(SOURCE.read_bytes())
        for name in ("historical_junit", "baseline_junit"):
            self.paths[name].write_bytes(HISTORICAL.read_bytes())
        for name in ("historical_log", "baseline_log"):
            self.paths[name].write_bytes(HISTORICAL_LOG.read_bytes())
        synthetic = ET.fromstring(HISTORICAL.read_bytes())
        target = next(case for case in synthetic.iter("testcase") if case.get("name") == guard.TARGET)
        target.remove(target.find("failure"))
        target.set("assertions", "9")
        recount(synthetic)
        self.write_xml("fixed_junit", synthetic)
        for name, value in {
            "baseline_exit_code": 1, "fixed_exit_code": 0,
            "baseline_guard_exit_code": 1, "fixed_guard_exit_code": 0,
        }.items():
            self.paths[name].write_text(str(value) + "\n", encoding="ascii")
        self.output = self.root / "comparison.json"

    def read_xml(self, name: str) -> ET.Element:
        return ET.fromstring(self.paths[name].read_bytes())

    def write_xml(self, name: str, root: ET.Element) -> None:
        ET.ElementTree(root).write(self.paths[name], encoding="utf-8", xml_declaration=True)

    def arguments(self) -> list[str]:
        values = []
        for name, path in self.paths.items():
            values.extend(["--" + name.replace("_", "-"), str(path)])
        return values + ["--output", str(self.output)]

    def target(self, root: ET.Element) -> ET.Element:
        return next(case for case in root.iter("testcase") if case.get("name") == guard.TARGET)

    def reject(self) -> None:
        with self.assertRaises(guard.GuardError):
            guard.audit(self.paths)

    def test_actual_historical_junit_has_exact_expected_failure(self) -> None:
        methods, _ = guard.source_inventory(SOURCE)
        observed = guard.read_report(HISTORICAL, methods)
        guard.require_historical_failure(observed)
        self.assertEqual(observed["test_count"], 18)
        self.assertEqual(observed["total_assertions"], 167)
        self.assertEqual(observed["junit_sha256"], guard.HISTORICAL_SHA256)

    def test_synthetic_complete_fixed_evidence_is_accepted(self) -> None:
        result = guard.audit(self.paths)
        self.assertEqual(result["status"], "PASS")
        self.assertEqual(result["baseline_status"], "EXPECTED_FAILURE")
        self.assertEqual(result["fixed"]["total_assertions"], 173)
        self.assertTrue(result["comparison_passed"])

    def test_synthetic_fixed_assertion_total_is_observed_not_forced_to_167(self) -> None:
        synthetic = self.read_xml("fixed_junit")
        self.target(synthetic).set("assertions", "10")
        recount(synthetic)
        self.write_xml("fixed_junit", synthetic)
        self.assertEqual(guard.audit(self.paths)["fixed"]["total_assertions"], 174)

    def test_missing_test_is_rejected_on_either_side(self) -> None:
        for side in ("baseline_junit", "fixed_junit"):
            with self.subTest(side=side):
                original = self.paths[side].read_bytes()
                root = self.read_xml(side)
                suite = root.find("testsuite")
                suite.remove(suite.find("testcase"))
                recount(root)
                self.write_xml(side, root)
                self.reject()
                self.paths[side].write_bytes(original)

    def test_duplicate_identity_with_unchanged_total_is_rejected(self) -> None:
        root = self.read_xml("fixed_junit")
        cases = list(root.iter("testcase"))
        cases[1].set("name", cases[0].get("name"))
        self.write_xml("fixed_junit", root)
        self.reject()

    def test_fixed_skip_error_failure_risky_and_incomplete_are_rejected(self) -> None:
        original = self.paths["fixed_junit"].read_bytes()
        for status in ("skipped", "error", "failure", "risky", "incomplete", "warning"):
            with self.subTest(status=status):
                root = ET.fromstring(original)
                ET.SubElement(self.target(root), status)
                recount(root)
                self.write_xml("fixed_junit", root)
                self.reject()
        self.paths["fixed_junit"].write_bytes(original)

    def test_zero_missing_and_truncated_assertions_are_rejected(self) -> None:
        original = self.paths["fixed_junit"].read_bytes()
        for value in ("0", "8", None, "-1", "NaN"):
            with self.subTest(assertions=value):
                root = ET.fromstring(original)
                target = self.target(root)
                if value is None:
                    target.attrib.pop("assertions")
                else:
                    target.set("assertions", value)
                if value in ("0", "8"):
                    recount(root)
                self.write_xml("fixed_junit", root)
                self.reject()

    def test_wrong_class_or_dotted_classname_is_rejected(self) -> None:
        original = self.paths["fixed_junit"].read_bytes()
        for field in ("class", "classname"):
            with self.subTest(field=field):
                root = ET.fromstring(original)
                self.target(root).set(field, "WrongClass")
                self.write_xml("fixed_junit", root)
                self.reject()

    def test_contradictory_suite_counters_are_rejected(self) -> None:
        original = self.paths["fixed_junit"].read_bytes()
        for counter, value in (("tests", "17"), ("assertions", "167"), ("errors", "1"),
                               ("failures", "1"), ("skipped", "1"), ("incomplete", "1")):
            with self.subTest(counter=counter):
                root = ET.fromstring(original)
                root.find("testsuite").set(counter, value)
                self.write_xml("fixed_junit", root)
                self.reject()

    def test_missing_required_suite_counter_is_rejected(self) -> None:
        root = self.read_xml("fixed_junit")
        root.find("testsuite").attrib.pop("assertions")
        self.write_xml("fixed_junit", root)
        self.reject()

    def test_nested_suite_aggregate_counts_are_not_double_counted(self) -> None:
        root = self.read_xml("fixed_junit")
        child = root.find("testsuite")
        root.remove(child)
        parent = ET.SubElement(root, "testsuite", {"name": "Functional"})
        parent.append(child)
        recount(root)
        self.write_xml("fixed_junit", root)
        self.assertEqual(guard.audit(self.paths)["fixed"]["test_count"], 18)
        parent.set("assertions", "346")
        self.write_xml("fixed_junit", root)
        self.reject()

    def test_root_counter_contradiction_is_rejected(self) -> None:
        root = self.read_xml("fixed_junit")
        root.set("failures", "1")
        self.write_xml("fixed_junit", root)
        self.reject()

    def test_baseline_wrong_failure_code_or_exception_is_rejected(self) -> None:
        original = self.paths["baseline_junit"].read_bytes()
        for mutation in ("code", "type"):
            with self.subTest(mutation=mutation):
                root = ET.fromstring(original)
                failure = self.target(root).find("failure")
                if mutation == "code":
                    failure.text = failure.text.replace("-32603", "-32600")
                else:
                    failure.set("type", "RuntimeException")
                self.write_xml("baseline_junit", root)
                self.reject()

    def test_baseline_failure_in_another_test_is_rejected(self) -> None:
        root = self.read_xml("baseline_junit")
        target = self.target(root)
        failure = target.find("failure")
        target.remove(failure)
        next(root.iter("testcase")).append(failure)
        recount(root)
        self.write_xml("baseline_junit", root)
        self.reject()

    def test_baseline_unexpected_pass_or_extra_failure_is_rejected(self) -> None:
        original = self.paths["baseline_junit"].read_bytes()
        for variant in ("pass", "extra"):
            with self.subTest(variant=variant):
                root = ET.fromstring(original)
                target = self.target(root)
                failure = target.find("failure")
                if variant == "pass":
                    target.remove(failure)
                else:
                    next(root.iter("testcase")).append(copy.deepcopy(failure))
                recount(root)
                self.write_xml("baseline_junit", root)
                self.reject()

    def test_assertions_cannot_move_between_existing_tests(self) -> None:
        for side in ("baseline_junit", "fixed_junit"):
            with self.subTest(side=side):
                original = self.paths[side].read_bytes()
                root = self.read_xml(side)
                cases = list(root.iter("testcase"))
                cases[0].set("assertions", str(int(cases[0].get("assertions")) + 1))
                cases[1].set("assertions", str(int(cases[1].get("assertions")) - 1))
                recount(root)
                self.write_xml(side, root)
                self.reject()
                self.paths[side].write_bytes(original)

    def test_changed_test_source_is_rejected(self) -> None:
        self.paths["fixed_source"].write_bytes(SOURCE.read_bytes() + b"\n// changed\n")
        self.reject()

    def test_process_exit_and_original_guard_exit_must_match_contract(self) -> None:
        for name in ("baseline_exit_code", "fixed_exit_code", "baseline_guard_exit_code", "fixed_guard_exit_code"):
            with self.subTest(name=name):
                original = self.paths[name].read_text()
                self.paths[name].write_text("0\n" if original.strip() == "1" else "1\n")
                self.reject()
                self.paths[name].write_text(original)

    def test_unusable_process_exit_code_is_rejected(self) -> None:
        for value in ("", "256", "-1", "0\n1", "success"):
            with self.subTest(value=value):
                self.paths["fixed_exit_code"].write_text(value)
                self.reject()

    def test_tampered_historical_fixture_is_rejected(self) -> None:
        self.paths["historical_junit"].write_bytes(HISTORICAL.read_bytes() + b"\n")
        self.reject()

    def test_extra_baseline_warning_with_unchanged_junit_and_exit_is_rejected(self) -> None:
        original = self.paths["baseline_log"].read_text()
        self.paths["baseline_log"].write_text(original + '\nAdditional PHP warning: unexpected key "other"\n')
        self.reject()

    def test_changed_baseline_diagnostic_or_footer_is_rejected(self) -> None:
        original = self.paths["baseline_log"].read_text()
        changes = (
            ('Undefined array key "id"', 'Undefined array key "other"'),
            ("Assertions: 167", "Assertions: 168"),
            ("Warnings: 1", "Warnings: 2"),
            ("Deprecations: 15", "Deprecations: 16"),
            ("1 test triggered 1 PHP warning:", "2 tests triggered 2 PHP warnings:"),
        )
        for previous, replacement in changes:
            with self.subTest(replacement=replacement):
                self.paths["baseline_log"].write_text(original.replace(previous, replacement))
                self.reject()

    def test_synthetic_log_allows_only_declared_environmental_variations(self) -> None:
        original = self.paths["baseline_log"].read_text()
        varied = original.replace("/home/runner/work/ChangeProof/ChangeProof/api-platform/",
                                  "/home/runner/work/OtherRepo/OtherRepo/work/baseline/")
        varied = varied.replace("Time: 00:01.548, Memory: 99.00 MB",
                                "Time: 00:12.345, Memory: 127.50 MB")
        varied = varied.replace("PHP 8.3.37", "PHP 8.3.38")
        raw = varied.replace("\n", "\r\n").encode("utf-8")
        self.paths["baseline_log"].write_bytes(raw)
        result = guard.audit(self.paths)
        console = result["baseline_console_comparison"]
        self.assertTrue(console["matched"])
        self.assertEqual(console["historical"]["php_version"], "8.3.37")
        self.assertEqual(console["baseline"]["php_version"], "8.3.38")
        self.assertEqual(self.paths["baseline_log"].read_bytes(), raw)
        self.assertEqual(console["baseline"]["raw_sha256"], guard.digest(raw))

    def test_baseline_log_other_php_minor_or_nonstable_version_is_rejected(self) -> None:
        original = self.paths["baseline_log"].read_text()
        for version in ("8.2.37", "8.4.1", "8.3.38-dev"):
            with self.subTest(version=version):
                self.paths["baseline_log"].write_text(original.replace("PHP 8.3.37", "PHP " + version))
                self.reject()

    def test_log_cannot_normalize_an_unrelated_path_or_extra_timing_line(self) -> None:
        original = self.paths["baseline_log"].read_text()
        for mutation in (
            original.replace("/api-platform/tests/Functional/McpTest.php:681", "/unrelated/tests/Functional/McpTest.php:681"),
            original + "Time: 00:01.000, Memory: 99.00 MB\n",
        ):
            with self.subTest(mutation=mutation[-60:]):
                self.paths["baseline_log"].write_text(mutation)
                self.reject()

    def test_tampered_historical_console_log_is_rejected(self) -> None:
        self.paths["historical_log"].write_bytes(HISTORICAL_LOG.read_bytes() + b"\n")
        self.reject()

    def test_orphan_and_duplicate_status_nodes_are_rejected(self) -> None:
        original = self.paths["baseline_junit"].read_bytes()
        for location in ("root", "case"):
            with self.subTest(location=location):
                root = ET.fromstring(original)
                parent = root if location == "root" else self.target(root)
                ET.SubElement(parent, "failure")
                self.write_xml("baseline_junit", root)
                self.reject()

    def test_document_type_is_rejected(self) -> None:
        data = self.paths["fixed_junit"].read_bytes()
        declaration = data.index(b"?>") + 2
        self.paths["fixed_junit"].write_bytes(data[:declaration] + b'<!DOCTYPE testsuites [<!ENTITY x "y">]>' + data[declaration:])
        self.reject()

    def test_missing_input_overwrites_stale_pass_with_failure_json(self) -> None:
        for missing in ("fixed_junit", "fixed_exit_code", "baseline_log"):
            with self.subTest(missing=missing):
                original = self.paths[missing].read_bytes()
                self.output.write_text('{"status":"PASS","comparison_passed":true}')
                self.paths[missing].unlink()
                with contextlib.redirect_stdout(io.StringIO()):
                    status = guard.main(self.arguments())
                result = json.loads(self.output.read_text())
                self.assertEqual(status, 1)
                self.assertEqual(result["status"], "FAIL_OR_INCOMPLETE")
                self.assertFalse(result["comparison_passed"])
                self.paths[missing].write_bytes(original)

    def test_malformed_xml_creates_failure_json(self) -> None:
        self.paths["fixed_junit"].write_text("<testsuites>")
        with contextlib.redirect_stdout(io.StringIO()):
            status = guard.main(self.arguments())
        self.assertEqual(status, 1)
        self.assertFalse(json.loads(self.output.read_text())["comparison_passed"])

    def test_output_cannot_overwrite_an_input(self) -> None:
        previous = self.paths["baseline_junit"].read_bytes()
        arguments = self.arguments()[:-1] + [str(self.paths["baseline_junit"])]
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(guard.main(arguments), 2)
        self.assertEqual(self.paths["baseline_junit"].read_bytes(), previous)


if __name__ == "__main__":
    unittest.main()
