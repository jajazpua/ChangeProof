"""Independent acceptance rules for the scoped MCP test, never for archived logs."""
from __future__ import annotations

from collections import Counter
from pathlib import Path
import re
import sys

KIT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(KIT / "scripts"))

from common import TEST_SOURCE_SHA256, require, sha256
from compare_junit import (HISTORICAL_SHA256, TARGET, TEST_CLASS, read_report,
                           require_historical_failure, source_inventory)

BASE = "ApiPlatform\\Tests\\Fixtures\\TestBundle\\"
AGENT = BASE + "ApiResource\\AgentApi"
RESOURCES = [BASE + name for name in (
    r"ApiResource\McpToolAttribute", r"ApiResource\McpToolWithUriVariables",
    r"Entity\McpBook", r"ApiResource\McpTools", r"ApiResource\McpWithMarkdown",
    r"ApiResource\McpResourceExample", r"ApiResource\McpAppExample",
)]
EXIT = {"baseline": 1, "fixed": 0, "control": 1}
COMPILER = "src/Symfony/Bundle/DependencyInjection/Compiler/AttributeFilterPass.php:60"
CONTROL = (f'Since api-platform/core 4.4: Declaring filters on "{AGENT}" with the "#[ApiFilter]" '
           'attribute is deprecated, use the "#[QueryParameter]" attribute instead. '
           'The "#[ApiFilter]" attribute will be removed in 6.0.')


def validate_scan(variant: str, record: dict) -> None:
    control = variant == "control"
    require(variant in EXIT and record.get("control") is control, "Unexpected scan mode")
    require(record.get("resources") == RESOURCES + ([AGENT] if control else []),
            "Incomplete or unexpected filter scan")
    require(record.get("restored") is True, "Original resource directories not restored")


def validate_junit(variant: str, path: Path) -> dict:
    methods, source_hash = source_inventory(KIT / "fixtures/McpTest.php")
    require(variant in EXIT and source_hash == TEST_SOURCE_SHA256, "Invalid test input")
    original = KIT / "historical/mcp-junit.xml"
    require(sha256(original) == HISTORICAL_SHA256, "Historical JUnit changed")
    expected = read_report(original, methods)["assertions_by_method"]
    report = read_report(path, methods)
    if variant == "baseline":
        require_historical_failure(report)
    else:
        expected[TARGET] = 9
        require(all(t["status"] == "passed" for t in report["testcases"].values()),
                "The candidate must pass all 18 tests, including in the control")
    require(report["assertions_by_method"] == expected, "Assertion counts changed")
    return report


def validate_console(variant: str, text: str, exit_code: int) -> None:
    require(variant in EXIT and exit_code == EXIT[variant], "Unexpected PHPUnit exit code")
    # Keep all diagnostics. Only the checkout prefix, PHP patch, timing and memory vary.
    header = re.match(
        r"PHPUnit 11\.5\.53 by Sebastian Bergmann and contributors\.\n\n"
        r"Runtime: +PHP 8\.3\.\d+\nConfiguration: (/[^\n]+)/phpunit\.xml\.dist\n\n"
        r"([.DF]{18}) +18 / 18 \(100%\)\n\nTime: \d+:\d+\.\d+, Memory: \d+\.\d+ MB\n\n",
        text,
    )
    require(header is not None, "Unexpected PHPUnit header or progress")
    directory, progress = header.groups()
    expected = {"fixed": "." * 18, "baseline": "." * 12 + "F.....", "control": "D" + "." * 17}
    require(progress == expected[variant], "Unexpected test progress")
    body = text[header.end():].replace(directory + "/", "").rstrip("\n")
    if variant == "fixed":
        require(body == "OK (18 tests, 173 assertions)", "Candidate has diagnostics")
    elif variant == "baseline":
        require(body == f"""There was 1 failure:

1) {TEST_CLASS}::{TARGET}
Failed asserting that -32603 is identical to -32602.

tests/Functional/McpTest.php:681

--

1 test triggered 1 PHP warning:

1) tests/Fixtures/TestBundle/ApiResource/McpToolWithUriVariables.php:38
Undefined array key "id"

Triggered by:

* {TEST_CLASS}::{TARGET}
  tests/Functional/McpTest.php:645

FAILURES!
Tests: 18, Assertions: 167, Failures: 1, Warnings: 1.""", "Unexpected baseline diagnostics")
    else:
        require(body == f"""1 test triggered 1 deprecation:

1) {COMPILER}
{CONTROL}

Triggered by:

* {TEST_CLASS}::testBasicProvider
  tests/Functional/McpTest.php:87

OK, but there were issues!
Tests: 18, Assertions: 173, Deprecations: 1.""", "Expected only the AgentApi control")


# The pinned phpunit.xml.dist filters indirect events from its console. Inspect the
# raw event stream too, allowing at most these four existing Symfony occurrences.
INDIRECT = {
    ("vendor/symfony/property-info/Type.php:14",
     r'Since symfony/property-info 7.3: The "Symfony\Component\PropertyInfo\Type" class is deprecated. '
     r'Use "Symfony\Component\TypeInfo\Type" class from "symfony/type-info" instead.'): 1,
    ("vendor/symfony/framework-bundle/DependencyInjection/Configuration.php:1349",
     'Since symfony/framework-bundle 7.3: Not setting the "framework.property_info.with_constructor_extractor" '
     'option explicitly is deprecated because its default value will change in version 8.0.'): 2,
    ("vendor/symfony/framework-bundle/DependencyInjection/FrameworkExtension.php:1099",
     'Since symfony/framework-bundle 7.3: Not setting the "framework.profiler.collect_serializer_data" '
     'config option to "true" is deprecated.'): 1,
}


def validate_events(variant: str, text: str, root: Path, methods: list[str]) -> int:
    lines = text.splitlines()
    require(lines and lines[-1] == f"PHPUnit Finished (Shell Exit Code: {EXIT[variant]})",
            "Missing or truncated PHPUnit events")
    finished = [s for s in lines if s.startswith("Test Finished (")]
    require(finished == [f"Test Finished ({TEST_CLASS}::{m})" for m in methods],
            "Event stream does not cover all tests in order")
    seen = Counter()
    controls = 0
    for i, line in enumerate(lines):
        if not line.startswith("Test Triggered ") or "Deprecation" not in line:
            continue
        trigger, _, location = line.partition(") in " + str(root) + "/")
        require(i + 1 < len(lines) and location, "Malformed deprecation event")
        event = (location, lines[i + 1])
        expected = f"Test Triggered Deprecation ({TEST_CLASS}::testBasicProvider, issue triggered by "
        if event == (COMPILER, CONTROL):
            require(trigger == expected + "first-party code calling into third-party code, suppressed using operator",
                    "Unexpected control source")
            controls += 1
        else:
            seen[event] += 1
            require(trigger == expected + "third-party code, suppressed using operator"
                    and seen[event] <= INDIRECT.get(event, 0), f"Unexpected deprecation: {event}")
    require(controls == int(variant == "control"), "Wrong number of control events")
    return sum(seen.values())
