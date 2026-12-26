# API Platform #8873 · Strict MCP results

[GitHub Actions run 51880654040](https://github.com/jajazpua/ChangeProof/actions/runs/51880654040) passed on [ChangeProof 4eec111](https://github.com/jajazpua/ChangeProof/commit/4eec111dc1042e070ea0b013df5a58db53fded26), attempt 1. The candidate passed all 18 tests in the pinned `McpTest` class with 173 assertions, no warnings and no deprecations. The [full result](strict-result.json) records **zero indirect deprecations in all three copies**.

| Copy | Tests | Assertions | Failures | PHP warnings | Deprecations | PHPUnit exit | Evidence |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Baseline | 18 | 167 | 1 | 1 | 0 | [1](baseline/phpunit.exit-code) | [JUnit](baseline/junit.xml) · [Log](baseline/phpunit.log) · [Events](baseline/events.txt) |
| Candidate | 18 | 173 | 0 | 0 | 0 | [0](fixed/phpunit.exit-code) | [JUnit](fixed/junit.xml) · [Log](fixed/phpunit.log) · [Events](fixed/events.txt) |
| Candidate + `AgentApi` | 18 | 173 | 0 | 0 | 1 | [1](control/phpunit.exit-code) | [JUnit](control/junit.xml) · [Log](control/phpunit.log) · [Events](control/events.txt) |

## Why two processes exited with code 1

The baseline reproduced the missing-`id` failure. Calling `get_item_by_id` without the required identifier produced `-32603` and an undefined-key warning. The [candidate patch](../../../patches/required_uri_variable_default_fix.patch) produced the expected `-32602` and reached all nine assertions in that test.

The control added `AgentApi` to the filter scan. All tests passed, but one direct `#[ApiFilter]` deprecation made PHPUnit exit with code 1. The [guard](../../guard.py) required that exact diagnostic. The [19 guard tests](guard-tests.log) include checks that reject each previously tolerated Symfony event.

## Scope and verification

The [strict workflow](../../../README.md#strict-mcp-check) used [API Platform 87e14ee](https://github.com/api-platform/core/commit/87e14ee723dd901cc5ce890e4e4c9d414a78b5b3), PHP 8.3.38, PHPUnit 11.5.53 and 222 locked packages. Only the filter registration pass was scoped to the MCP resources. The [historical comparison](../../../hosted/README.md) used the full fixture scan and retains its 15 reported deprecations per copy. These results cover a single test class in a Symfony test environment.

| Copy | Resources scanned | Command | Input fingerprints |
| --- | ---: | --- | --- |
| Baseline | [7](baseline/scan.json) | [Arguments](baseline/command.json) | [Inputs](baseline/inputs.json) |
| Candidate | [7](fixed/scan.json) | [Arguments](fixed/command.json) | [Inputs](fixed/inputs.json) |
| Control | [8](control/scan.json) | [Arguments](control/command.json) | [Inputs](control/inputs.json) |

The [SHA-256 manifest](SHA256SUMS.json) covers 25 byte-for-byte extracts from GitHub Actions artifact `17886030757`. The [PHPUnit configuration](phpunit.strict.xml) and [strict input hashes](strict-inputs.json) were identical across the three copies and are stored once. Runner paths in the original files are temporary. To verify the saved files after the artifact expires, run `python -B scripts/check_evidence.py` from the repository root.

Original ZIP SHA-256 · `25055de937794a31c5699dd4c2d57e0084dfacd36fbac02c759e3f59e37b4020`
