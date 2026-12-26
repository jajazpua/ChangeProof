# Evidence checks

The [Evidence checks workflow](../.github/workflows/evidence.yml) runs on pushes to `main`, pull requests targeting `main`, and manual dispatch. It has read-only repository permissions, no deployment or publishing steps, and does not use private ChangeProof code or credentials.

## What it checks

- Tracked JSON parses, without duplicate keys or non-finite values.
- Tracked Python files parse and the SVG preview is well-formed XML.
- Inline Markdown and HTML relative link paths point to tracked files or directories.
- Existing Denkeeper and ShenYu SHA-256 manifests match their files.
- Independent checker regression tests pass.
- Existing Denkeeper and ShenYu synthetic fixture verifiers pass.
- The API Platform #8873 public fixture verifier checks file hashes, the exact added `required: ["id"]`, input validity and directional controls. It also checks the consistency of the recorded ChangeProof result; it does not execute the private analyzer or PHP.
- The independent Immich verifier fetches and verifies the two pinned public source files.

**Limits:** relative-link checking does not probe external websites, validate URL fragments, or handle every possible Markdown extension. Passing checks do not prove runtime compatibility, endorse upstream projects, or reproduce the proprietary engine. An upstream download failure fails the Immich step rather than claiming a successful source check.

The workflow pins its official GitHub Actions by commit and installs `jsonschema==4.25.1` for the existing synthetic fixture checks. Dependency installation and the Immich source download use the network; the repository checker, unit tests and synthetic fixture verification are offline.

## Run locally

Use Python 3.10 or newer from a Git checkout. CI uses Python 3.12. To avoid changing another project environment, create a virtual environment first.

```bash
python -m venv .venv
.venv/bin/python -m pip install "jsonschema==4.25.1"
.venv/bin/python -B scripts/check_evidence.py
.venv/bin/python -B -m unittest discover -s tests -v
.venv/bin/python -B pilots/denkeeper-583/verify.py
.venv/bin/python -B pilots/shenyu-7935/verify_fixture.py
.venv/bin/python -B pilots/api-platform-8873/verify.py
.venv/bin/python -B pilots/immich-28325/verify.py
```

On Windows, use `.venv\Scripts\python.exe` instead of `.venv/bin/python`. The repository checker reads Git's tracked-file list, so a newly created file must be staged before it is included. The Immich [case README](../pilots/immich-28325/README.md#reproduce-the-public-source-checks) also documents a network-free run with your own exact source files.

Tracked text uses LF line endings through [Git attributes](../.gitattributes), preserving evidence byte hashes on Windows as well as Linux and macOS.

Historical fixture files and their manifests are preserved. A legitimate future change to a hashed fixture should update its manifest and explain why; never update hashes merely to conceal an unexpected mismatch.

The `NOT_RUN` field in the original API Platform #8873 fixture applies only to the initial schema audit. In Symfony run `49457998946`, a call without `id` returned `-32603` instead of `-32602`. The [archived PHPUnit log](https://github.com/jajazpua/ChangeProof/blob/5b59657884a31d44f3acfc0198af9b12e6745dfc/pilots/api-platform-8873-comparison/historical/phpunit.log) and [JUnit report](https://github.com/jajazpua/ChangeProof/blob/5b59657884a31d44f3acfc0198af9b12e6745dfc/pilots/api-platform-8873-comparison/historical/mcp-junit.xml) show one failure in 18 tests (167 assertions).

The [comparison workflow](../pilots/api-platform-8873-comparison/README.md) tests both variants in separate working directories with the same dependencies. The [archived results for run 50249134960](https://github.com/jajazpua/ChangeProof/blob/3ec58c6301e5970322a18395f21eb5e8e0c49615/pilots/api-platform-8873-comparison/hosted/README.md) show the same failure before the candidate patch and 18 passing tests (173 assertions) after it. For a new run, check its own job status and JUnit reports.

## Public Postman replay

The [separate workflow](../.github/workflows/postman-example.yml) runs the [synthetic Postman example](../demo/postman/README.md) when its files change on the main branch or a pull request, and on manual dispatch. It verifies the collection checksum and the outcome of each request with Newman. The HTML report describes a recorded comparison with the Python runner. The live public job rebuilds only the Newman results.
