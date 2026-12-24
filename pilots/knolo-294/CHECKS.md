# Reusing and verifying ChangeProof Replay

## Release checks

The GitHub Actions job runs on changes to this directory or its workflow on
the challenge branch and on pull requests. The matrix combines
Ubuntu, Windows and macOS runners with Node 20.20.2, 22.14.0 and
24.24.0 (nine jobs, fail-fast disabled). Every job installs the same lockfile
with lifecycle scripts disabled, runs the full suite, tests the portable
CI guard, checks both expected exit codes and verifies the saved receipts.
It needs only read access. No release or credentials are published.
[The v2 baseline at a8515906](https://github.com/jajazpua/ChangeProof/actions/runs/51434931896/attempts/3)
passed 9/9 on December 23, 2026. For the exact v3 revision, match the commit in
[the branch runs](https://github.com/jajazpua/ChangeProof/actions/workflows/knolo-replay.yml?query=branch%3Achallenge%2Fknolo-294-v2)
to the SHA being reviewed.

The replay jobs also install the [isolated release fixtures](regressions/README.md)
with their own lockfile. For CLI 6.2.11, 6.2.12 and 6.2.13, the assertions check
the exit code and the observed reply on the same inputs. The
[upgrade workflow](../../.github/workflows/knolo-upgrade.yml) runs as a separate
Ubuntu job on the competition branch. It checks an actual npm lockfile change
when one is present, or the pinned pair otherwise. Read the mode in its summary.

All replay jobs also check [the independent #255 experiment](historical.md), a
[four-call local export](CUSTOM.md), the exact playbook quotes and the offline
report. Each Ubuntu job runs Chrome at 390 × 844 and 1440 × 900. The browser
test exercises all three states, guidance, filters, downloads by link target,
layout bounds, sample JSON validation and repair. To run it locally use
`npm run test:browser` with a local Chrome executable named `google-chrome`
or set `CHROME_BIN` to its path.

The gate and job-summary commands use Node directly, without POSIX shell
syntax or PowerShell-specific code. Locally, after `npm ci`, run:

```sh
npm test
node --test ci-checks.test.mjs
node ci-checks.mjs gates
npm run verify
node ci-checks.mjs summary
```

The summary prints to stdout outside CI, and appends UTF-8 to
`GITHUB_STEP_SUMMARY` in CI. The guard requires an exact gate exit code
and its expected final stage marker, so an uncaught startup failure that
happens to return 1 cannot pass the candidate gate. Git attributes already
force LF text checkouts and keep the V5 image binary; never regenerate or
normalize the evidence merely to make a platform pass.

- `node demo.mjs --gate candidate` returns 1 when the sample reader breaks.
- `node demo.mjs --gate repair` returns 0 when it reads the repaired result.
- A runner failure returns 2. The workflow checks the exact code so a server
  startup failure cannot masquerade as a successful negative test.

For a different published release, in a disposable copy replace the candidate
alias using `npm install --ignore-scripts --save-exact knolo-mcp-candidate@npm:@knolo/mcp@0.2.6`
with your target version. Run `npm run compare` and inspect the lockfile for
dependency drift. The check exits nonzero for a failed call, a changed
required sample field or old arguments rejected by a catalog. Metadata-only
differences appear in the result. Review those differences before regenerating
a recorded report. `npm run report` refreshes the HTML and results JSON.
`npm test` enforces agreement with the checked-in snapshot.

## Check coverage

[The matrix](matrix.mjs) enumerates four finite domains. The expected
answers come from plain membership checks and predicates independent of Ajv.

| Domain | Enumeration | Cases |
| --- | --- | ---: |
| Formats | 7 nonempty old sets × (7 candidate sets + removal) × 3 formats | 168 |
| Identifiers | 3 old types × 3 candidate types × 3 values | 27 |
| Required country | 2 old flags × 2 candidate flags × 2 field states | 8 |
| ETA replies | 8 valid pairs of schema and sample per release × 8 | 64 |

The old reader determines output compatibility only after both samples pass
their provider schemas. Missing, null and string are distinct. The check
covers this finite domain only.

## Bring a small, sanitized fixture

Use `node replay.mjs my-cases.json` or `npm run guide -- my-cases.json`.
Follow [cases.json](cases.json). Supply complete, matching-scope
`tools/list` results as `before` and `after`. Each case needs a unique ID
and a JSON-RPC `tools/call` request with explicit object arguments. For
response checks supply paired successful results with text content and
`structuredContent`. Each must satisfy its own `outputSchema`. The old
schema models the consumer. Input-only observations make no output claim.

Use trusted local fixtures. The runner uses synchronous strict JSON Schema
2020-12, without coercion. It handles missing tools and single candidate
input violations for `required`, `enum` or `type`. Unsupported or compound
candidate input failures stop replay. Printed findings are data. Malformed
fixtures or failed test assertions exit nonzero. Category guidance gives
examples. Inspect the actual validation path when applying it elsewhere.

## Portable evidence

`npm test` checks seven unit tests, rebuilds the image from the playbook alone
and compares the image, pin and policy byte for byte. It verifies every saved
bundle, issues fresh MCP searches and reads, checks the corresponding object
and result root, and exercises CLI export, verify and cite on each fresh
receipt. Two controls reject a modified image and a valid receipt paired with
the wrong query. The latter is a local application check. Receipt IDs, timing
and bundle digests can differ on a fresh run.

`npm run verify` verifies and cites all seven saved receipts against the
submitted image without rebuilding it. It prints the pending-ETA example.
`npm run report` uses those stored lookups and reruns the matrix, local
reader and live release comparison. The command runs independently of the
Knolo CLI verification step. Use `npm test` for both.
