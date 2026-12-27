"""Replay just the wrapped empty array against two local MCP schema snapshots."""
import argparse
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path

from jsonschema import Draft202012Validator as Draft
from jsonschema.exceptions import SchemaError
from referencing import Registry

HERE = Path(__file__).resolve().parent
SCHEMAS = {
    "2025-11-25": "268a5f82ba70fd7e4b6dc4aa1e64f116f74b4d0edcb69dc046829c79dd4e97e7",
    "2026-07-28": "2e3a8972df2154523045cd33e388f8856b3505cbcd7d38d048f3cd3cf6c5d937",
}
# The exact two tool descriptors from historical case 11, including required result.
CATALOG_SHA256 = "ebc55fd30fae99b253913ae0f5ba6b6bd21bd566b778524c9360d57ceb8f535b"


def examples(case, version):
    listing = {"tools": deepcopy(case["tools"])}
    call = deepcopy(case["call"])
    if version == "2026-07-28":
        listing.update(resultType="complete", cacheScope="private", ttlMs=0)
        call.update(resultType="complete")
    return listing, call


def check(case, version, schemas):
    data = (schemas / version / "schema.json").read_bytes()
    if sha256(data).hexdigest() != SCHEMAS[version]:
        raise ValueError(f"{version} schema differs from the pinned snapshot")
    doc = json.loads(data)
    listing, call = examples(case, version)
    output = listing["tools"][1]["outputSchema"]

    def valid(name, instance):
        schema = {"$defs": doc["$defs"], "$ref": "#/$defs/" + name}
        return Draft(schema, registry=Registry()).is_valid(instance)

    # Schema validation alone accepts null here. Check the exact JSON value too.
    payload = call["structuredContent"]
    text = json.loads(call["content"][0]["text"])
    try:
        Draft.check_schema(output)
        schema_ok = True
    except SchemaError:
        schema_ok = False
    actual = {
        "list": valid("ListToolsResult", listing),
        "schema": schema_ok,
        "call": valid("CallToolResult", call),
        "value": schema_ok and Draft(output, registry=Registry()).is_valid(payload),
        "exact_empty_array": payload == {"result": []},
        "matching_text": call["content"][0]["type"] == "text" and text == payload,
    }
    return {"protocol": version, "schema_sha256": SCHEMAS[version],
            "observed": {"structuredContent": payload, "decoded_text": text},
            "checks": actual, "passed": all(actual.values())}


def run(schemas):
    data = (HERE / "wrapped_empty.json").read_bytes()
    case = json.loads(data)
    catalog = json.dumps(case["tools"], sort_keys=True, separators=(",", ":")).encode()
    if case["id"] != "wrapped_empty" or sha256(catalog).hexdigest() != CATALOG_SHA256:
        raise ValueError("Expected the wrapped_empty case with the case 11 catalog")
    rows = [check(case, version, schemas) for version in SCHEMAS]
    passed = sum(row["passed"] for row in rows)
    return {"id": case["id"], "fixture_sha256": sha256(data).hexdigest(),
            "expected": {"structuredContent": {"result": []}, "all_checks": True},
            "total": len(rows), "passed": passed, "failed": len(rows) - passed,
            "results": rows}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--schemas", type=Path, required=True, help="Local MCP schema/ directory")
    parser.add_argument("--check", action="store_true", help="Compare with the recorded results")
    args = parser.parse_args()
    result = run(args.schemas)
    print(json.dumps(result, indent=2))
    if result["failed"] or result["total"] != 2:
        raise SystemExit("Wrapped empty array regression")
    if args.check and result != json.loads((HERE / "results.json").read_bytes()):
        raise SystemExit("Recorded results differ")
