#!/usr/bin/env python3
"""Write an honest final comparison result, even if prerequisite steps failed."""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import os
from pathlib import Path

from common import API_SHA, SUBMITTED_SHA, FIX_SOURCE_SHA, read_json, write_json


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reports", required=True, type=Path)
    args = parser.parse_args()
    reports = args.reports.resolve()
    stages = {name: os.environ.get("OUTCOME_" + name.upper(), "not_reported") for name in
              ("kit_checkout", "submitted_checkout", "upstream_checkout", "python", "inputs",
               "fixture", "guard_tests", "php", "dependencies", "variants", "comparison")}
    errors = []

    def load(name: str):
        try:
            return read_json(reports / name)
        except (OSError, ValueError) as exc:
            errors.append(f"{name}: {exc}")
            return None

    execution = load("variant-execution.json")
    comparison = load("junit-comparison.json")
    inputs = load("input-validation.json")
    passed = (all(value == "success" for value in stages.values()) and not errors
              and isinstance(inputs, dict) and inputs.get("status") == "PASS"
              and isinstance(execution, dict) and execution.get("status") == "EXECUTED_WITH_IDENTICAL_DEPENDENCIES"
              and execution.get("same_dependencies_verified") is True
              and execution.get("same_php_runtime_verified") is True
              and isinstance(comparison, dict) and comparison.get("status") == "PASS"
              and comparison.get("comparison_passed") is True)
    attempted = isinstance(execution, dict) and any(
        "phpunit_exit_code" in value for value in execution.get("variants", {}).values())
    status = "PASS" if passed else ("FAIL_OR_INCOMPLETE" if attempted else "NOT_RUN")
    result = {
        "case": "API Platform #8873", "status": status, "comparison_passed": passed,
        "recorded_at_utc": datetime.now(timezone.utc).isoformat(),
        "historical_run_url": "https://github.com/jajazpua/ChangeProof/actions/runs/49457998946",
        "api_platform_sha": API_SHA, "submitted_package_sha": SUBMITTED_SHA, "fix_source_sha": FIX_SOURCE_SHA,
        "workflow_ref": os.environ.get("GITHUB_WORKFLOW_REF"), "workflow_sha": os.environ.get("GITHUB_WORKFLOW_SHA"),
        "run_url": (os.environ.get("GITHUB_SERVER_URL", "https://github.com") + "/"
                    + os.environ.get("GITHUB_REPOSITORY", "") + "/actions/runs/" + os.environ.get("GITHUB_RUN_ID", "")),
        "run_attempt": os.environ.get("GITHUB_RUN_ATTEMPT"), "stage_outcomes": stages,
        "junit_comparison": comparison, "execution": execution, "evidence_errors": errors,
        "scope": "All 18 methods of the pinned McpTest class through the real Symfony test kernel and HTTP client.",
        "all_api_platform_suites_executed": False, "private_changeproof_engine_executed": False,
        "provider_call_count_measured": False,
        "artifact_upload_and_final_job_conclusion_must_also_succeed": True,
    }
    write_json(reports / "comparison-result.json", result)
    lines = ["## API Platform #8873 — baseline / supplied fix", "", f"**Comparison result: {status}**", "",
             "Both variants use the recovered historical lock and physical copies of one vendor installation.", "",
             "| Stage | Outcome |", "| --- | --- |"]
    lines += [f"| {name} | {value} |" for name, value in stages.items()]
    lines += ["", "Baseline is accepted only for the exact historical -32603 versus -32602 failure.",
              "Fixed must pass all 18 tests and both unchanged JUnit guards.",
              "PHP 8.3 is shared by both variants; its actual patch is recorded and can differ from historical 8.3.37.",
              "Actual assertion counts and per-test evidence are in junit-comparison.json.",
              "Dependency/setup failures and missing XML are not evidence that the fix works.",
              "Download the evidence artifact; also check the final job and artifact-upload conclusions.", ""]
    summary = "\n".join(lines)
    (reports / "SUMMARY.md").write_text(summary, encoding="utf-8")
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as handle:
            handle.write(summary)
    print(summary)
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
