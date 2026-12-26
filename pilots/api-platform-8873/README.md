# API Platform #8873 — required MCP URI input

[ChangeProof overview](../../README.md) · [Evidence index](../../docs/PUBLIC_EVIDENCE.md)

**Question:** Does the MCP input schema describe the `id` that the tool needs, and can a contract checker identify the change when `id` becomes required?

API Platform [fixed #8873](https://github.com/api-platform/core/commit/87e14ee723dd901cc5ce890e4e4c9d414a78b5b3) by exposing URI variables as required inputs and normalizing the list-form `uriVariables` metadata. For the public `get_book` example, `id` already existed in `properties`; the schema change adds `required: ["id"]`.

| Revision | Commit |
| --- | --- |
| Before — immediate parent | `980ea30602a1a7689bc0eed5493b0ada5e428c82` |
| After — fix | `87e14ee723dd901cc5ce890e4e4c9d414a78b5b3` |

This is a pair of pinned commits, not a comparison of two published releases.

## Results and their evidence level

| Evidence | Result | Limit |
| --- | --- | --- |
| Recorded isolated source execution, 13 December 2026 (America/Los_Angeles) | Original PHP factories were executed with controlled collaborators: 14 scenarios per revision, 256 passing assertions in total. | Historical observation from the source audit. This small public package does not reproduce that PHP harness. |
| Recorded archived ChangeProof build | `deep-verification-v1.2.4` reported one `REQUIRED_ADDED / BREAKING_CANDIDATE` finding. Reverse and unchanged controls were also recorded. | The proprietary engine is not included or rerun here; its equivalence to a deployed service was not established. |
| Public independent verifier | Rechecks the two schema shapes, 16 synthetic inputs in two JSON Schema dialects, direction controls, hashes and consistency of the recorded findings. | This is an offline verifier of this specific case, not the ChangeProof engine or an accuracy benchmark. |
| Prepared missing-id PHPUnit patch | Applies to the pinned fixed revision and passed PHP syntax checks in the source audit. | Full Symfony/MCP integration: **NOT_RUN**. No server response or provider call count was measured. |

The schema files are recorded outputs of the **original upstream PHP factories operating on controlled test inputs**, including the base `Book` schema from the issue. They are **not HTTP `tools/list` captures**. The engine input used an explicitly assembled tool wrapper. The separate list-form normalization fix was checked in the earlier source audit, but is not re-executed by this public schema verifier.

The source links, blob identifiers, observation scope and hashes are in [provenance.json](provenance.json). The four recorded analyzer comparisons are in [recorded_changeproof.json](recorded_changeproof.json).

## The contract change

Inspect [before.schema.json](before.schema.json) and [after.schema.json](after.schema.json). The only change is the addition of `required: ["id"]`.

| Synthetic arguments | Before schema | After schema |
| --- | --- | --- |
| `{}` | Accepted | Rejected: `id` is required |
| `{"title":"Example"}` | Accepted | Rejected: `id` is required |
| `{"id":"abc"}` | Accepted | Accepted |
| `{"id":""}` | Accepted | Accepted |
| `{"id":null}` | Rejected by `type` | Rejected by `type` |
| `{"id":1}` | Rejected by `type` | Rejected by `type` |

`required` checks presence, so this change does not impose a minimum string length. The new schema accepts a strict subset of the old schema's inputs. Removing the requirement reverses that relation. The [original issue](https://github.com/api-platform/core/issues/8873) already described a server error when `id` was missing, so the schema-level witness is not evidence that a previously working production caller broke.

The archived finding has semantic location `/tools/get_book/inputSchema/required/id`. This is the analyzer's report path, not a literal JSON Pointer into the `required` array.

## Reproduce the public checks

Use Python 3.10 or newer from the repository root, preferably in a virtual environment:

```bash
python -m pip install -r pilots/api-platform-8873/requirements.txt
python -B pilots/api-platform-8873/verify.py
python -B -m unittest discover -s tests -p 'test_api_platform_8873_verifier.py' -v
```

The requirements pin `jsonschema==4.25.1`, matching the repository evidence workflow. Dependency installation needs network access; the verifier and its tests are offline. They print the installed validator version and explicitly report `php_executed: false`, `private_engine_executed: false`, and `full_symfony_mcp_integration: "NOT_RUN"`.

Expected public verification: **64 validation evaluations**, **four independent required-direction controls** and **four checked recorded engine comparisons**. Checking a saved finding does not regenerate it. A nonzero exit code means a hash, schema, expectation or record check failed.

The mutation tests intentionally alter copies of the package. They ensure that a changed schema or false scope claim is rejected even if someone updates its checksum. These are verifier tests, not observed API Platform defects.

`SHA256SUMS.json` covers the ten companion files, including this verifier and README. Hashes protect byte consistency; they do not authenticate upstream provenance or historical execution. Legitimate evidence changes require an explained manifest update.

## Prepared integration test: missing `id`

The fix already contains `testToolUriVariablesAreInInputSchemaAndPassedToProvider`, which checks the advertised schema and a successful call with `id="abc"`. The additional [missing_uri_id_negative.patch](missing_uri_id_negative.patch) calls that same fixture with `arguments: {}` and checks JSON-RPC `-32602` with the specific root `required` error for `id`.

The error-message expectation follows [official PHP SDK v0.9.0](https://github.com/modelcontextprotocol/php-sdk/blob/v0.9.0/src/Capability/Discovery/SchemaValidator.php), the version observed in the source audit's saved CI logs. A different SDK version may format the same validation error differently. This patch has not been run in full Symfony/PHPUnit.

In a separate API Platform checkout at the fixed commit, with the upstream test dependencies installed:

```bash
git apply /path/to/missing_uri_id_negative.patch
vendor/bin/phpunit --filter testToolUriVariableIdIsRequiredWhenCallingTool --log-junit missing-id-junit.xml tests/Functional/McpTest.php
python /path/to/assert_junit_test_ran.py missing-id-junit.xml
```

[The JUnit guard](assert_junit_test_ran.py) rejects an absent, skipped, failed or errored testcase. A successful PHPUnit process with a skipped test must not be reported as an integration pass.

The patch targets the [upstream functional test file](https://github.com/api-platform/core/blob/87e14ee723dd901cc5ce890e4e4c9d414a78b5b3/tests/Functional/McpTest.php). API Platform's [MIT notice](LICENSE.api-platform) is retained for upstream context. No maintainer endorsement or commercial engagement is implied. The [follow-up discussion](https://github.com/api-platform/core/issues/8873#issuecomment-7683750929) offers this focused fixture and patch for review.

## Request a similar review

**[Request the $49 compatibility review](https://changeproofapi.com/quote?plan=professional&utm_source=github)** for one pair of public or sanitized MCP/OpenAPI contracts and up to three operations/tools. Scope, price and delivery terms are confirmed before work starts. [See the sample report](../../demo/stripe-openapi-sample-report.pdf) or [request a $19 Starter review of one specification in one version](https://changeproofapi.com/quote?plan=starter).
