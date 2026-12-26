"""Offline checks for the strict MCP evidence validator. No PHP runs here."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import xml.etree.ElementTree as ET

from guard import validate_console, validate_events, validate_junit, validate_scan


KIT = Path(__file__).resolve().parents[1]
BASELINE = KIT / "historical/mcp-junit.xml"
FIXED = KIT / "hosted/fixed-junit.xml"
TARGET = "testToolUriVariableIdIsRequiredWhenCallingTool"
EXITS = {"baseline": 1, "fixed": 0, "control": 1}
PREFIX = "ApiPlatform\\Tests\\Fixtures\\TestBundle\\"
AGENT = PREFIX + r"ApiResource\AgentApi"
RESOURCES = [PREFIX + name for name in (
    r"ApiResource\McpToolAttribute", r"ApiResource\McpToolWithUriVariables",
    r"Entity\McpBook", r"ApiResource\McpTools", r"ApiResource\McpWithMarkdown",
    r"ApiResource\McpResourceExample", r"ApiResource\McpAppExample",
)]


def scan(variant):
    control = variant == "control"
    return {"resources": RESOURCES + ([AGENT] if control else []),
            "restored": True, "control": control}


def synthetic_console(variant):
    # Build short test inputs in memory. Never write to the archived evidence.
    if variant == "baseline":
        original = (KIT / "hosted/baseline-phpunit.log").read_text(encoding="utf-8")
        return original.replace("D...........F.....", "............F.....").replace(
            ", Deprecations: 15.", ".")
    progress = "D" if variant == "control" else "."
    header = (
        "PHPUnit 11.5.53 by Sebastian Bergmann and contributors.\n\n"
        "Runtime:       PHP 8.3.37\nConfiguration: /work/core/phpunit.xml.dist\n\n"
        f"{progress}{'.' * 17}{' ' * 48}18 / 18 (100%)\n\n"
        "Time: 00:02.617, Memory: 97.00 MB\n\n"
    )
    if variant == "fixed":
        return header + "OK (18 tests, 173 assertions)\n"
    return header + (
        "1 test triggered 1 deprecation:\n\n"
        "1) /work/core/src/Symfony/Bundle/DependencyInjection/Compiler/AttributeFilterPass.php:60\n"
        f'Since api-platform/core 4.4: Declaring filters on "{AGENT}" with the "#[ApiFilter]" '
        'attribute is deprecated, use the "#[QueryParameter]" attribute instead. '
        'The "#[ApiFilter]" attribute will be removed in 6.0.\n\nTriggered by:\n\n'
        "* ApiPlatform\\Tests\\Functional\\McpTest::testBasicProvider\n"
        "  /work/core/tests/Functional/McpTest.php:87\n\n"
        "OK, but there were issues!\nTests: 18, Assertions: 173, Deprecations: 1.\n"
    )


class JUnitTests(unittest.TestCase):
    def reject(self, variant, tree):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "mutated.xml"
            tree.write(path, encoding="utf-8", xml_declaration=True)
            with self.assertRaises(ValueError):
                validate_junit(variant, path)

    def test_all_three_outcomes_preserve_the_historical_assertions(self):
        for variant in EXITS:
            with self.subTest(variant=variant):
                baseline = variant == "baseline"
                report = validate_junit(variant, BASELINE if baseline else FIXED)
                self.assertEqual(report["test_count"], 18)
                self.assertEqual(report["total_assertions"], 167 if baseline else 173)
                self.assertEqual(report["assertions_by_method"][TARGET], 3 if baseline else 9)

    def test_missing_test_even_if_summary_is_adjusted(self):
        tree = ET.parse(FIXED)
        suite = tree.find("testsuite")
        case = suite.find("testcase")
        suite.remove(case)
        suite.set("tests", "17")
        suite.set("assertions", str(173 - int(case.get("assertions"))))
        self.reject("fixed", tree)

    def test_unchanged_total_cannot_hide_redistributed_assertions(self):
        for variant in EXITS:
            with self.subTest(variant=variant):
                tree = ET.parse(BASELINE if variant == "baseline" else FIXED)
                first, second = tree.findall(".//testcase")[:2]
                first.set("assertions", str(int(first.get("assertions")) - 1))
                second.set("assertions", str(int(second.get("assertions")) + 1))
                self.reject(variant, tree)

    def test_wrong_failure_with_identical_counts(self):
        tree = ET.parse(BASELINE)
        failure = tree.find(".//failure")
        failure.text = failure.text.replace("-32603", "-32601")
        self.reject("baseline", tree)

    def test_unexpected_pass_or_failure(self):
        for variant in EXITS:
            with self.subTest(variant=variant), self.assertRaises(ValueError):
                validate_junit(variant, FIXED if variant == "baseline" else BASELINE)

    def test_skips_even_with_consistent_summary(self):
        tree = ET.parse(FIXED)
        tree.find("testsuite").set("skipped", "1")
        ET.SubElement(tree.find(".//testcase"), "skipped")
        self.reject("control", tree)


class ScanTests(unittest.TestCase):
    def test_expected_scan_and_restoration(self):
        for variant in EXITS:
            with self.subTest(variant=variant):
                validate_scan(variant, scan(variant))

    def test_bad_scope_or_incomplete_restoration(self):
        for variant in EXITS:
            record = scan(variant)
            names = record["resources"]
            for change in ({"restored": False}, {"control": not record["control"]},
                           {"resources": names[:-1]}, {"resources": names + [AGENT]},
                           {"resources": [names[1], *names[1:]]},
                           {"resources": ["Other\\McpToolAttribute", *names[1:]]}):
                with self.subTest(variant=variant, change=change), self.assertRaises(ValueError):
                    validate_scan(variant, {**record, **change})


class ConsoleTests(unittest.TestCase):
    def test_strict_outcomes(self):
        for variant, code in EXITS.items():
            with self.subTest(variant=variant):
                validate_console(variant, synthetic_console(variant), code)

    def test_exit_code_is_part_of_the_result(self):
        for variant, code in EXITS.items():
            with self.subTest(variant=variant), self.assertRaises(ValueError):
                validate_console(variant, synthetic_console(variant), 1 - code)

    def test_pinned_runner_and_runtime(self):
        for old, new in (("11.5.53", "11.5.54"), ("8.3.37", "8.4.1")):
            with self.subTest(new=new), self.assertRaises(ValueError):
                validate_console("fixed", synthetic_console("fixed").replace(old, new), 0)

    def test_extra_diagnostics_despite_expected_footer(self):
        for variant, code in EXITS.items():
            for extra in ("PHP Warning: unexpected\n", "PHP Deprecated: unexpected\n"):
                text = synthetic_console(variant).replace("Time:", extra + "Time:")
                with self.subTest(variant=variant, extra=extra), self.assertRaises(ValueError):
                    validate_console(variant, text, code)

    def test_original_logs_are_not_strict_results(self):
        for variant in ("baseline", "fixed"):
            log = (KIT / f"hosted/{variant}-phpunit.log").read_text(encoding="utf-8")
            with self.subTest(variant=variant), self.assertRaises(ValueError):
                validate_console(variant, log, EXITS[variant])

    def test_misleading_failure_or_control_with_matching_exit_and_counts(self):
        for variant, old, new in (
            ("baseline", '"id"', '"name"'),
            ("baseline", "-32603", "-32601"),
            ("baseline", TARGET, "testBasicProvider"),
            ("control", "AgentApi", "FilterWithStateOptions"),
            ("control", "AttributeFilterPass.php:60", "OtherPass.php:60"),
            ("control", "testBasicProvider", TARGET),
            ("control", "Deprecations: 1.", "Deprecations: 2."),
            ("fixed", "173 assertions", "172 assertions"),
        ):
            with self.subTest(variant=variant, mutation=old):
                text = synthetic_console(variant)
                self.assertIn(old, text)
                with self.assertRaises(ValueError):
                    validate_console(variant, text.replace(old, new), EXITS[variant])


class EventTests(unittest.TestCase):
    root = Path("/work/core")
    methods = [case.get("name") for case in ET.parse(FIXED).iter("testcase")]
    test_class = r"ApiPlatform\Tests\Functional\McpTest"

    def stream(self, variant):
        prefix = f"Test Triggered Deprecation ({self.test_class}::testBasicProvider, issue triggered by "
        third = f"third-party code, suppressed using operator) in {self.root}/"
        text = (prefix + third + "vendor/symfony/property-info/Type.php:14\n"
                r'Since symfony/property-info 7.3: The "Symfony\Component\PropertyInfo\Type" class is '
                r'deprecated. Use "Symfony\Component\TypeInfo\Type" class from "symfony/type-info" instead.'
                "\n")
        if variant == "control":
            message = next(s for s in synthetic_console(variant).splitlines() if s.startswith("Since "))
            text += (prefix + "first-party code calling into " + third +
                     "src/Symfony/Bundle/DependencyInjection/Compiler/AttributeFilterPass.php:60\n"
                     + message + "\n")
        text += "".join(f"Test Finished ({self.test_class}::{m})\n" for m in self.methods)
        return text + f"PHPUnit Finished (Shell Exit Code: {EXITS[variant]})\n"

    def test_known_symfony_event_and_control_counted_separately(self):
        for variant in EXITS:
            with self.subTest(variant=variant):
                self.assertEqual(validate_events(variant, self.stream(variant), self.root, self.methods), 1)

    def test_unexpected_or_truncated_events(self):
        fixed, control = self.stream("fixed"), self.stream("control")
        indirect = fixed.split("Test Finished", 1)[0]
        for variant, stream in (
            ("fixed", indirect + fixed),
            ("fixed", fixed.replace("Type.php:14", "Other.php:14")),
            ("fixed", fixed.replace("by third-party", "by first-party")),
            ("control", control.replace("AgentApi", "DummyDate")),
            ("control", self.stream("baseline")),
            ("fixed", fixed.split("PHPUnit Finished", 1)[0]),
            ("fixed", fixed.replace(f"Test Finished ({self.test_class}::{TARGET})\n", "")),
        ):
            with self.subTest(variant=variant, length=len(stream)), self.assertRaises(ValueError):
                validate_events(variant, stream, self.root, self.methods)


if __name__ == "__main__":
    unittest.main()
