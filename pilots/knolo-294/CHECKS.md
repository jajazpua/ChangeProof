# Reusing and verifying ChangeProof Replay

## Replay 3.1 checks

The [competition branch](https://github.com/jajazpua/ChangeProof/tree/challenge/knolo-294-v3.1) carries v3.1. Check the commit in the [Replay runs](https://github.com/jajazpua/ChangeProof/actions?query=branch%3Achallenge%2Fknolo-294-v3.1) before comparing results.

- `npm test` includes 35 Node tests plus the rebuilt pack, fresh retrievals, release comparison, historical example, fixed search results and generated-file checks.
- `npm run verify` runs the Knolo CLI on seven fixture bundles and the separate runtime bundle. It also checks a fresh lookup and full text.
- `npm run diagnose` compares both clients in four states. The [custom guide](CUSTOM.md) explains the opt-in contract.
- `npm run test:upgrade` runs six controls including a truncated reply, a repaired response and a startup failure. The gate makes temporary installs.
- `npm run test:ui` checks the generated pages, evidence fields, digests and mutations. The browser runner exercises real controls, all 267 cases and 50 questions, three release views and a wrong receipt.
- `node workbench.mjs --standalone replay.html` builds a single-page offline preview. Open the full folder for separate files, the video and the custom JSON sandbox.

## Release checks

The GitHub Actions job runs on changes to this directory or its workflow on
the challenge branch and on pull requests. The matrix combines
Ubuntu, Windows and macOS runners with Node 20.20.2, 22.14.0 and
24.24.0 (nine jobs, fail-fast disabled). Pushes to `challenge/knolo-294-v3.1`
use the standard `macos-15-intel` pool after repeated queue cancellations on
Apple silicon during the challenge. Other triggers keep `macos-latest`.
Both use the same tests. Every job installs the same lockfile
with lifecycle scripts disabled, runs the full suite, tests the portable
CI guard, checks both expected exit codes and verifies the saved receipts.
It needs only read access. No release or credentials are published.
[The v2 baseline at a8515906](https://github.com/jajazpua/ChangeProof/actions/runs/51434931896/attempts/3)
passed 9/9 on December 23, 2026. The [earlier v3 run](https://github.com/jajazpua/ChangeProof/actions/runs/51483149407/attempts/4) belongs to commit `4878bca1` only.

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

## Review a specific build

The Ubuntu job on Node 22.14.0 creates one `ChangeProof-Replay-<commit>-<run>-<attempt>`
artifact. Its ZIP contains `START_HERE.md`, a manifest with the Git commit and
SHA-256 of every other file, the pilot and both workflows. The job builds from
Git objects, checks local Markdown and HTML targets, tests detection of missing, extra
and changed files, then installs and runs Knolo receipt verification and the
report tests in a second clean copy. Only the original clean kit is uploaded.
Check all nine job results separately. A retry can retain a kit from an earlier
attempt at the same commit. GitHub may require sign-in to download artifacts.
The requested retention period is 14 days.

Extract into an empty directory. Before installing packages, run the command
from the build summary in that directory. It supplies the expected digest
of `review-manifest.json`. Without a supplied digest, the following check
only compares files with the included manifest and checks internal consistency.

```sh
node pilots/knolo-294/review-kit.mjs check
```

For an independent live check, follow [the CLI steps](README.md#run-locally).
To reproduce the kit in a Git checkout, run the following from `pilots/knolo-294`
with Git and Node 20+. Choose a new destination directory.

```sh
node --test review-kit.test.mjs
node review-kit.mjs build ../../../review-kit
```

## Exit codes and summary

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
force LF text checkouts and keep the V5 image binary. Never regenerate or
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

`npm test` begins with seven replay tests, rebuilds the image from the playbook alone
and compares the image, pin and policy byte for byte. It verifies every saved
bundle, issues fresh MCP searches and reads, checks the corresponding object
and result root, and exercises CLI export, verify and cite on each fresh
receipt. Two controls reject a modified image and a valid receipt paired with
the wrong query. The latter is a local application check. Receipt IDs, timing
and bundle digests can differ on a fresh run.

`npm run verify` verifies and cites all seven fixture receipts and the upgrade receipt against the
submitted image without rebuilding it. It prints the pending-ETA example.
`npm run report` uses those stored lookups and reruns the matrix, local
reader and live release comparison. The command runs independently of the
Knolo CLI verification step. Use `npm test` for both.
