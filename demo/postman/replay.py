"""Replay the public collection and check each Newman result independently."""
import hashlib
from http.server import ThreadingHTTPServer
import json
import os
from pathlib import Path
import subprocess
import threading
import xml.etree.ElementTree as ET

from fixture import handler_for

ROOT = Path(__file__).resolve().parent
COLLECTION = ROOT / "ChangeProof.postman_collection.json"
CLI = ROOT / "node_modules/newman/bin/newman.js"
EXPECTED = {
    "healthy": None,
    "missing-field": "data.details should have required property 'state'",
    "wrong-type": "data.details.state should be string",
}
TESTS = ["status", "JSON media type", "valid JSON", "JSON Schema"]


def check(condition, message):
    if not condition:
        raise ValueError(message)


def replay(name, reason, output):
    report = output / f"{name}.json"
    junit = output / f"{name}.xml"
    with ThreadingHTTPServer(("127.0.0.1", 0), handler_for(name)) as server:
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            proc = subprocess.run([
                "node", str(CLI), "run", str(COLLECTION), "--ignore-redirects",
                "--env-var", f"baseUrl=http://127.0.0.1:{server.server_port}",
                "--timeout-request", "5000", "--timeout-script", "5000",
                "--reporters", "json,junit", "--reporter-json-export", str(report),
                "--reporter-junit-export", str(junit),
            ], timeout=30, env={k: v for k, v in os.environ.items() if not k.lower().endswith("_proxy")})
        finally:
            server.shutdown()
            worker.join(timeout=2)
    run = json.loads(report.read_text(encoding="utf-8"))["run"]
    execution, = run["executions"]
    checks = execution["assertions"]
    expected_failures = int(reason is not None)
    check(proc.returncode == expected_failures and execution["response"]["code"] == 200,
          f"{name} unexpected exit or HTTP status")
    check([item["assertion"] for item in checks] == TESTS and
          all(item["skipped"] is False for item in checks), f"{name} incomplete checks")
    check(len(run["failures"]) == expected_failures and
          [item["assertion"] for item in checks if item.get("error")] ==
          (["JSON Schema"] if reason else []), f"{name} unexpected failure")
    if reason:
        error = checks[-1]["error"]
        check(error["name"] == "AssertionError" and reason in error["message"],
              f"{name} incorrect schema diagnostic")
    cases = ET.parse(junit).findall("./testsuite/testcase")
    check([case.get("name") for case in cases] == TESTS and
          [case.get("name") for case in cases if case.find("failure") is not None] ==
          (["JSON Schema"] if reason else []) and
          all(case.find("error") is None and case.find("skipped") is None for case in cases),
          f"{name} unexpected JUnit report")
    print(f"{name} | HTTP 200 | {len(checks)} assertions | {len(run['failures'])} failed | exit {proc.returncode}")
    return {"scenario": name, "http": execution["response"]["code"], "newman_exit": proc.returncode,
            "assertions": len(checks), "failed": len(run["failures"]), "schema_error": reason}


def main():
    sample = json.loads((ROOT / "report.json").read_text(encoding="utf-8"))
    digest = hashlib.sha256(COLLECTION.read_bytes()).hexdigest()
    version = json.loads((ROOT / "node_modules/newman/package.json").read_text(encoding="utf-8"))["version"]
    check(sample["collection_sha256"] == digest and sample["newman"] == version,
          "Collection checksum or Newman version differs from the recorded sample")
    output = ROOT / "results"
    output.mkdir(exist_ok=False)
    rows = [replay(name, reason, output) for name, reason in EXPECTED.items()]
    check(len(rows) == len(sample["scenarios"]) and all(
        actual == {key: saved[key] for key in actual}
        for actual, saved in zip(rows, sample["scenarios"])), "Replay differs from recorded Newman results")
    observed = {"newman": version, "collection_sha256": digest, "scenarios": rows}
    (output / "replay.json").write_text(json.dumps(observed, indent=2) + "\n", encoding="utf-8")
    if "GITHUB_STEP_SUMMARY" in os.environ:
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as summary:
            summary.write("## Postman example · three synthetic HTTP 200 responses\n\n")
            summary.write("|Scenario|Assertions|Failed|Newman exit|\n|---|---:|---:|---:|\n")
            for row in rows:
                summary.write("|{scenario}|{assertions}|{failed}|{newman_exit}|\n".format(**row))
            summary.write("\nBoth intentional defects failed only the schema assertion.\n")


if __name__ == "__main__":
    main()
