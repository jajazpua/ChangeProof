# API Platform #8873 • missing URI identifier

A request for `get_item_by_id` with empty arguments reached the provider without an `id`. The [archived PHPUnit log for run 49457998946](https://github.com/jajazpua/ChangeProof/blob/5b59657884a31d44f3acfc0198af9b12e6745dfc/pilots/api-platform-8873-comparison/historical/phpunit.log) records JSON-RPC `-32603` (internal error). The regression test expects `-32602` (invalid parameters) and a root-level validation error that names the missing property.

## Why this happened

The [upstream fixture](https://github.com/api-platform/core/blob/87e14ee723dd901cc5ce890e4e4c9d414a78b5b3/tests/Fixtures/TestBundle/ApiResource/McpToolWithUriVariables.php) initializes the identifier to an empty string. The [schema factory](https://github.com/api-platform/core/blob/87e14ee723dd901cc5ce890e4e4c9d414a78b5b3/src/Mcp/JsonSchema/ToolInputSchemaFactory.php) preserves that default while marking the property as required. With the pinned Opis 2.6.3 setup, validation accepted the omitted argument. The [handler](https://github.com/api-platform/core/blob/87e14ee723dd901cc5ce890e4e4c9d414a78b5b3/src/Mcp/Server/Handler.php) extracts URI variables from the actual arguments, leaving the provider without the key it reads.

The [candidate patch](patches/required_uri_variable_default_fix.patch) removes the generated default for URI variables only. It applies in one disposable checkout. The test for a supplied identifier and the [negative test](../api-platform-8873/missing_uri_id_negative.patch) run unchanged in both copies. The [original schema audit](../api-platform-8873/README.md) records an earlier, separate check of the public `get_book` example.

## Observations

The [hosted comparison](https://github.com/jajazpua/ChangeProof/actions/runs/50249134960) reproduced the original failure and verified the candidate patch on the same PHP 8.3.38 installation and 222 locked packages. The [saved JUnit files and logs](hosted/README.md) preserve the results after the downloadable artifact expires.

| Run | Tests | Assertions | Failures | Warnings | Deprecations |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Original hosted run](historical/phpunit.log) | 18 | 167 | 1 | 1 | 15 |
| [Hosted baseline](hosted/baseline-phpunit.log) | 18 | 167 | 1 | 1 | 15 |
| [Hosted with candidate patch](hosted/fixed-phpunit.log) | 18 | 173 | 0 | 0 | 15 |
| Local replay with original dependencies | 18 | 167 | 1 | 1 | 15 |
| [Local replay with candidate patch](https://github.com/api-platform/core/issues/8873#issuecomment-7725179854) | 18 | 173 | 0 | 0 | 15 |

The patched test reached all nine assertions in the missing-`id` case. The original failure stopped it after three. The other 17 tests kept the same assertion counts. The 15 deprecations remain.

These results cover the pinned MCP functional class in the Symfony test kernel. They do not establish behavior for all API Platform suites, released versions or deployed endpoints. The test does not instrument provider call counts or run the private ChangeProof analyzer. The patch is a candidate for review.

## Strict MCP check

[Archived run 51880654040](https://github.com/jajazpua/ChangeProof/blob/a603e233ec46a104194fc557246ae415c166ff45/pilots/api-platform-8873-comparison/strict/hosted/51880654040/README.md) includes the JUnit reports, console logs and event streams for all three copies. The candidate passed all 18 tests with 173 assertions and no deprecations.

The [strict workflow](../../.github/workflows/api-platform-8873-strict.yml) runs independently. The historical comparison above still scans all fixture directories and checks the original console output. The [strict bootstrap](strict/bootstrap.php) limits only Symfony's filter registration pass to the seven resources declared by `McpTest`, then restores the directories. This avoids registering deprecated `#[ApiFilter]` declarations on unrelated fixtures.

All three runs start with cold copies of the same locked installation. The [guard](strict/guard.py) checks the method list, per-test assertion counts, JUnit results, resource scan, logs, events and actual process exits.

| Copy | Required result for all 18 tests | PHPUnit exit |
| --- | --- | ---: |
| Baseline | 167 assertions, only the missing-`id` failure and its PHP warning, zero reported deprecations | 1 |
| Candidate | 173 assertions, no failures, warnings or reported deprecations | 0 |
| Candidate plus `AgentApi` | 173 assertions, all tests pass but exactly one known deprecation must fail the process | 1 |

The strict check requires **zero indirect deprecations in every copy**. The runner creates a sibling PHPUnit configuration with `ignoreIndirectDeprecations="false"` and uses `--ignore-baseline` and `--fail-on-deprecation`. The guard independently checks the raw events and rejects any extra diagnostic, even when the process already exits with code 1. Only the baseline's missing-key warning and the control's exact `AgentApi` deprecation are expected in their respective copies.

The [runner](strict/run.py) derives a separate test kernel from the pinned fixture. Its compatibility check asks Composer to locate the legacy PropertyInfo type without loading it. The strict bootstrap sets `framework.property_info.with_constructor_extractor` to `false` to preserve Symfony 7.4 behavior and enables `framework.profiler.collect_serializer_data` for serializer tracing. Automatic profile collection remains off. The original kernel, PHPUnit configuration, tests, lock and historical evidence stay unchanged.

Use [Actions → API Platform 8873 strict MCP](https://github.com/jajazpua/ChangeProof/actions/workflows/api-platform-8873-strict.yml) to run it manually. Changes under this pilot on `main` trigger both workflows. Check the final job status and `strict/strict-result.json` in the separate `api-platform-8873-strict-<run>-<attempt>` artifact. It retains the inputs, strict configuration, kernel fingerprint, per-copy JUnit XML, process exits, resource scans, event streams and console logs for 14 days.

## Repeat the comparison

Open [Actions → API Platform 8873 comparison](https://github.com/jajazpua/ChangeProof/actions/workflows/api-platform-8873-compare.yml) and select **Run workflow**. The [workflow](../../.github/workflows/api-platform-8873-compare.yml) also runs when the comparison files change on `main` or `verify/api-platform-8873-compare`. It has read-only repository permissions.

The job restores the exact dependency lock from the original run, installs the packages once, then creates two isolated copies. It checks matching PHP environments, test source, package versions, file hashes and PHPUnit configuration. Only `ToolInputSchemaFactory.php` may change between the two copies. A successful comparison requires the precise baseline failure, 18 passing tests after the patch, and both existing JUnit checks. A setup failure, a different failure or skipped tests fail the comparison.

After the historical comparison passes, the same job runs [four additional positive cases](../api-platform-8873-expanded/README.md) on each copy. Changes to those cases also trigger this workflow. The additional checks have their own JUnit files and `expanded/expanded-result.json`. They must pass for the job to succeed. The original 18-test results and the separate strict workflow keep their existing scope.

Use the final Actions job status and its downloadable artifact for the result of each new run. The artifact includes `comparison-result.json`, both JUnit XML files, PHP logs, process exit codes and the restored lock. Artifacts are retained for 14 days.

## Verify the inputs offline

The [provenance record](provenance.json) identifies the upstream revision, the original test, the candidate patch and the historical artifact. The 634,409-byte lock for 222 packages is stored as XZ-compressed base64 text. To inspect the exact lock locally from this directory on Linux, run

```bash
set -euo pipefail
base64 --decode historical/composer.lock.xz.b64 | xz --decompress --memlimit-decompress=64MiB > composer.lock
echo "83e599a519a141dbcbff8ce6ea3bfb7e3931f535d9d84a346452efc1ef15e293  composer.lock" | sha256sum --check -
```

Run the comparison checker tests from this directory with Python 3.10 or later.

```bash
python -B -m unittest discover -s scripts -p test_compare_junit.py -v
```

These tests use the original [JUnit report](historical/mcp-junit.xml) and altered copies to check how the comparison handles misleading evidence. They do not run PHP. The original API Platform [license](LICENSE.api-platform) accompanies the test fixture and patch.
