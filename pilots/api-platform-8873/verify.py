#!/usr/bin/env python3
"""Independently verify the published #8873 schemas and recorded evidence.

Offline: this does not execute PHP, an MCP server or the private ChangeProof
engine. The archived engine findings are checked as records, not regenerated.
"""
from __future__ import annotations

import argparse
from copy import deepcopy
import hashlib
import importlib.metadata
import json
import math
from pathlib import Path
import sys

from jsonschema import Draft7Validator, Draft202012Validator

ROOT = Path(__file__).resolve().parent
BEFORE_COMMIT = "980ea30602a1a7689bc0eed5493b0ada5e428c82"
AFTER_COMMIT = "87e14ee723dd901cc5ce890e4e4c9d414a78b5b3"
ENGINE_VERSION = "deep-verification-v1.2.4"
ENGINE_SHA256 = "99dd64d3d775781aa89fc99267f91e56392d211e2be3a35b761d436e243bc845"
PACKAGE_FILES = frozenset({
    "README.md", "before.schema.json", "after.schema.json", "provenance.json",
    "recorded_changeproof.json", "verify.py", "requirements.txt",
    "missing_uri_id_negative.patch", "assert_junit_test_ran.py", "LICENSE.api-platform",
})
EXPECTED_BEFORE = {"type": "object", "properties": {"id": {"type": "string"}, "title": {"type": "string"}}}
EXPECTED_AFTER = {**deepcopy(EXPECTED_BEFORE), "required": ["id"]}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def reject_duplicates(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, f"Duplicate JSON key: {key}")
        result[key] = value
    return result


def reject_constant(value):
    raise ValueError(f"Non-finite JSON constant: {value}")


def finite_float(value):
    number = float(value)
    require(math.isfinite(number), f"Non-finite JSON number: {value}")
    return number


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=reject_duplicates, parse_constant=reject_constant, parse_float=finite_float)


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify_manifest(root):
    manifest = read_json(root / "SHA256SUMS.json")
    require(isinstance(manifest, dict) and manifest.get("algorithm") == "SHA-256", "Manifest must declare SHA-256")
    files = manifest.get("files")
    require(isinstance(files, dict) and set(files) == PACKAGE_FILES, "Manifest must cover exactly the published package files")
    for name, expected in files.items():
        require(isinstance(expected, str) and len(expected) == 64, f"Invalid SHA-256 entry: {name}")
        require(digest(root / name) == expected, f"SHA-256 mismatch: {name}")
    return len(files)


def validation_cases():
    # Expectations are fixed independently of the fixture files.
    return [
        ("missing_id", {}, True, False),
        ("title_only", {"title": "Example"}, True, False),
        ("valid_id", {"id": "abc"}, True, True),
        ("empty_string_id", {"id": ""}, True, True),
        ("zero_string_id", {"id": "0"}, True, True),
        ("null_id", {"id": None}, False, False),
        ("integer_id", {"id": 1}, False, False),
        ("boolean_id", {"id": True}, False, False),
        ("array_id", {"id": []}, False, False),
        ("object_id", {"id": {}}, False, False),
        ("array_arguments", [], False, False),
        ("null_arguments", None, False, False),
        ("missing_id_unknown_property", {"unknown": 1}, True, False),
        ("valid_id_unknown_property", {"id": "abc", "unknown": 1}, True, True),
        ("valid_id_and_title", {"id": "abc", "title": "Example"}, True, True),
        ("invalid_title", {"id": "abc", "title": 123}, False, False),
    ]


def required_delta(old, new):
    before, after = set(old.get("required", [])), set(new.get("required", []))
    return {"added": sorted(after - before), "removed": sorted(before - after)}


def verify_recorded_engine(root):
    record = read_json(root / "recorded_changeproof.json")
    require(record["engine"] == {"version": ENGINE_VERSION, "sha256": ENGINE_SHA256, "included_in_public_bundle": False}, "Unexpected archived engine identity or inclusion claim")
    require(record["evidence_type"] == "recorded_archived_engine_results", "Engine results must be labeled as recorded")
    require(record["private_engine_rerun_by_public_verifier"] is False, "Public verifier must not claim to rerun the private engine")
    require(record["live_deployment_verified"] is False, "Deployment verification is not established")
    require(record["full_symfony_mcp_integration"] == "NOT_RUN", "Full integration must remain NOT_RUN")
    for side in ("before", "after"):
        require(record["input_schema_sha256"][side] == digest(root / f"{side}.schema.json"), f"Recorded engine input hash mismatch: {side}")
    rows = record["comparisons"]
    require(isinstance(rows, list) and len(rows) == 4, "Expected four recorded comparisons")
    indexed = {row["case"]: row["observed"] for row in rows}
    expected_cases = {"forward", "reverse", "before_unchanged", "after_unchanged"}
    require(set(indexed) == expected_cases, "Duplicate, missing or unexpected recorded comparison")
    for name, observed in indexed.items():
        require(observed["comparison_complete"] is True and observed["limitations"] == [], f"Unexpected recorded comparison scope: {name}")
        expected_findings = []
        if name in ("forward", "reverse"):
            expected_findings = [{"code": "REQUIRED_ADDED" if name == "forward" else "REQUIRED_REMOVED", "role": "request", "risk": "BREAKING_CANDIDATE" if name == "forward" else "INFO", "pointer": "/tools/get_book/inputSchema/required/id"}]
        actual = [{key: finding[key] for key in ("code", "role", "risk", "pointer")} for finding in observed["structural_findings"]]
        require(actual == expected_findings, f"Recorded finding mismatch: {name}")
        require(observed["status"] == ("REVIEW_REQUIRED" if expected_findings else "NO_CHANGE"), f"Recorded status mismatch: {name}")
    return len(rows)


def verify(root=ROOT):
    root = Path(root)
    manifest_count = verify_manifest(root)
    before, after = (read_json(root / f"{side}.schema.json") for side in ("before", "after"))
    require(canonical(before) == canonical(EXPECTED_BEFORE), "Before schema differs from the public issue control")
    require(canonical(after) == canonical(EXPECTED_AFTER), "After schema must add only required id")
    provenance = read_json(root / "provenance.json")
    require(provenance["upstream"]["repository"] == "api-platform/core", "Unexpected upstream repository")
    require(provenance["upstream"]["before_commit"] == BEFORE_COMMIT and provenance["upstream"]["after_commit"] == AFTER_COMMIT, "Unexpected upstream revision pair")
    require(provenance["schemas"]["live_tools_list_capture"] is False, "Schemas are not live tools/list captures")
    require(provenance["schemas"]["controlled_collaborators"] is True, "Controlled collaborators must be disclosed")
    for side in ("before", "after"):
        require(provenance["schemas"]["schema_sha256"][side] == digest(root / f"{side}.schema.json"), f"Provenance schema hash mismatch: {side}")
    historical = provenance["recorded_source_execution"]
    require(historical["reproduced_by_public_verifier"] is False, "Public verifier does not rerun source execution")
    require(historical["full_symfony_mcp_integration"] == "NOT_RUN", "Full integration must remain NOT_RUN")
    require(provenance["prepared_negative_test"]["status"] == "NOT_RUN_AS_INTEGRATION_TEST", "Prepared patch must not claim an integration pass")
    require(provenance["prepared_negative_test"]["patch_sha256"] == digest(root / "missing_uri_id_negative.patch"), "Prepared patch hash mismatch")

    controls = []
    for name, old, new, expected in [
        ("forward", before, after, {"added": ["id"], "removed": []}),
        ("reverse", after, before, {"added": [], "removed": ["id"]}),
        ("before_unchanged", before, deepcopy(before), {"added": [], "removed": []}),
        ("after_unchanged", after, deepcopy(after), {"added": [], "removed": []}),
    ]:
        observed = required_delta(old, new)
        require(observed == expected, f"Independent required-direction control failed: {name}")
        controls.append({"case": name, "required_delta": observed, "passed": True})

    evaluations, witnesses = 0, set()
    for validator in (Draft7Validator, Draft202012Validator):
        validator.check_schema(before)
        validator.check_schema(after)
        old_validator, new_validator = validator(before), validator(after)
        for name, arguments, old_expected, new_expected in validation_cases():
            old_actual, new_actual = old_validator.is_valid(arguments), new_validator.is_valid(arguments)
            require((old_actual, new_actual) == (old_expected, new_expected), f"Validation mismatch: {validator.__name__}/{name}")
            evaluations += 2
            if old_expected and not new_expected:
                errors = list(new_validator.iter_errors(arguments))
                require([e.validator for e in errors] == ["required"], f"Missing-id witness failed for another reason: {name}")
                witnesses.add(name)

    return {
        "case": "API Platform #8873", "passed": True,
        "verification_scope": "independent_offline_schema_and_record_consistency_checks",
        "jsonschema_version": importlib.metadata.version("jsonschema"),
        "manifest_files_checked": manifest_count,
        "unique_synthetic_payloads": len(validation_cases()),
        "validation_evaluations": evaluations,
        "missing_id_witnesses": sorted(witnesses),
        "independent_directional_controls": controls,
        "recorded_engine_comparisons_checked": verify_recorded_engine(root),
        "php_executed": False, "private_engine_executed": False,
        "full_symfony_mcp_integration": "NOT_RUN", "network_requests": 0,
        "limits": "Checks package consistency and a specific schema change; does not authenticate recorded execution or prove runtime/client compatibility.",
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--package-dir", type=Path, default=ROOT)
    args = parser.parse_args()
    try:
        result = verify(args.package_dir)
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(json.dumps({"passed": False, "error": str(error)}, indent=2), file=sys.stderr)
        return 1
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
