# Check a Knolo MCP upgrade before merging

A dependency update can leave a server running while breaking a client.
This composite GitHub Action reads two npm lockfiles, starts each published
`@knolo/mcp` release over stdio and runs the same reader against the
[same V5 image](../evidence/pin.json). It needs Node.js 20+ and npm.
It uses no hosted model, account token or production data.

The [pilot workflow](../../../.github/workflows/knolo-upgrade.yml) runs on
the challenge branch. For pull requests it reads the base and head lockfiles.
For a push to an existing branch it reads the previous and current revisions.
The report in the job summary shows exactly which comparison ran.

## Run locally

From `pilots/knolo-294`, use a fresh output directory for each invocation.
The action creates its own temporary npm install. A local run needs registry
access or a populated npm cache. No global Knolo installation is needed.

~~~sh
node --test upgrade/gate.test.mjs
mkdir upgrade-example
cd upgrade-example
node ../upgrade/main.mjs ../package-lock.json ../package-lock.json true
~~~

Open `knolo-upgrade.json`. The pilot's example runs 0.2.4 against 0.2.6.
For a real change, pass two different files and omit the third argument.

~~~sh
node /path/to/pilots/knolo-294/upgrade/main.mjs /path/to/base/package-lock.json /path/to/head/package-lock.json
~~~

| Mode | Meaning |
| --- | --- |
| `lock-change` | The top-level `@knolo/mcp` release changed. This comparison takes priority. |
| `same-version` | Both locks specify the same release. This is a repeatability control. |
| `locked-example` | Explicit pilot option. When the direct release is unchanged, use the head lock's `knolo-mcp-candidate` alias as the second release. |

## Add it to an npm project

Copy the full [pilot](../README.md), including its license, lock, reader and
evidence folder, into `pilots/knolo-294` on your trusted base branch.
Then use this workflow for a project with a root-level npm lock.
The PR checkout supplies data only. The action and reader come from the base.

~~~yaml
name: Check Knolo upgrade
on:
  pull_request:
    paths: ['package-lock.json']
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09 # v5
        with:
          ref: ${{ github.event.pull_request.base.sha }}
          path: base
          persist-credentials: false
      - uses: actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09 # v5
        with:
          ref: ${{ github.event.pull_request.head.sha }}
          path: head
          persist-credentials: false
          sparse-checkout: package-lock.json
          sparse-checkout-cone-mode: false
      - uses: actions/setup-node@a0853c24544627f65ddf259abe73b1d18a591444 # v5
        with:
          node-version: 22.14.0
          package-manager-cache: false
      - uses: ./base/pilots/knolo-294/upgrade
        id: replay
        with:
          baseline-lock: base/package-lock.json
          candidate-lock: head/package-lock.json
      - uses: actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02 # v4
        if: ${{ !cancelled() && hashFiles('knolo-upgrade.json') != '' }}
        with:
          name: knolo-upgrade
          path: knolo-upgrade.json
          retention-days: 7
~~~

Alternatively, reference the public action directly with
`jajazpua/ChangeProof/pilots/knolo-294/upgrade@<reviewed-commit-sha>`
after replacing the placeholder with a full commit SHA. Keep both checkouts
for their lockfiles. Use a read-only job on a disposable runner without secrets.

## Read the result

| Exit | Status | Meaning |
| --- | --- | --- |
| 0 | `pass` | Both servers passed four sampled calls each. |
| 1 | `regression` | The baseline worked. The candidate broke an observed caller expectation. |
| 2 | `error` | Setup, baseline, transport, unsupported lock or inconclusive comparison. Investigate before merging. |

Both nonzero outcomes fail the job. Outputs are `status`, `exit-code`,
`baseline`, `candidate` and `report`. The report contains package coordinates,
the image pin and the result. A successful run lists each tool and whether
its input schema changed. Failures identify the phase and tool when known.
If the process cannot write fresh output, it exits 2. An existing report is
never overwritten. Check the current step status before consuming an artifact.

The reader derives the search from status and the get request from the hit.
It checks the original call arguments, text JSON against structured content,
required fields, the full retrieved guide and the image verification result.
An unrelated catalog change can pass. Coverage is limited to one call chain
on one pinned pack.

## How can 379 bytes disappear after a verified lookup?

Both MCP runs query `runtime chain`. The runner uses the pinned CLI to
export, verify and cite each fresh search receipt in a temporary directory.
It checks the receipt's object ID and result root against the hit. The
separate `knolo_get` call must return the complete guide with its exact
source locator, original byte range and text. The trusted source is the
`cpknolo` section of [playbook.md](../playbook.md).
For this release, that response is 1,267 UTF-8 bytes. Whitespace changes
and equal-length substitutions also fail the comparison.

The final [gate test](gate.test.mjs) shortens the candidate reply after
the lookup in a disposable test client. Both representations still agree
on the header and the first 888 bytes. The valid receipt covers the search.
The new content check catches the missing paragraph and returns regression
code 1. This loss is a simulated control. Both original releases pass
with the full content.

The [saved runtime receipt](../evidence/runtime/receipt.json) came from
the 0.2.4 baseline. [CLI results](../evidence/runtime/proof.json) and the
[recorded reply](../evidence/runtime/content.txt) accompany it. The seven
parcel receipts are separate. From the pilot directory after installation,
run the commands below to compare the saved files against a new local MCP
lookup and inspect the individual CLI results.

~~~sh
node integrity.mjs --check
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify evidence/runtime/receipt.json --pack evidence/files.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite evidence/runtime/receipt.json --pack evidence/files.v5
~~~

To retain a fresh baseline export, supply a new directory to
`node integrity.mjs --out my-runtime`. Receipt IDs, timestamps and bundle
digests can differ between runs. The source content, object ID and result
root should match. The upgrade job records content measurements and
receipt status for both versions in the JSON report. Live temporary
receipts are discarded when the check finishes.

## Lockfile scope

The action accepts npm lockfile v2/v3 with an explicit public npm tarball,
SHA-512 integrity and a stable numeric version at `node_modules/@knolo/mcp`.
It copies only these release coordinates into an isolated copy of the pilot
dependency graph and runs `npm ci --ignore-scripts`. The caller's other
dependencies and scripts are not installed. A changed dependency declaration
in a new server release requires reviewing and updating the trusted runner.
Test a full application upgrade separately, especially when transitive packages
also change.

The tests include an isolated synthetic server whose two replies disagree, a
startup failure, a broken baseline and a restored real server. The disagreement
is a deliberate control. It is not a finding against the published releases.
