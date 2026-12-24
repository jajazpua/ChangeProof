# ChangeProof Replay 3.1 · Did the whole answer arrive?

[Try the live lab](https://changeproof-replay.russet-spark-1861.chatgpt.site/) · [Review guide and video](https://changeproof-replay.russet-spark-1861.chatgpt.site/review.html) · [Offline lab](index.html) · [Check your own calls](CUSTOM.md) · [License](LICENSE)

Knolo verifies which section a search returned. ChangeProof checks what the client actually received. Try the two checks on the same reply with the same receipt. Everything in the lab runs locally. Extract the full archive before opening it.

1. Click **Simulate data loss**. Both JSON representations now contain the same shortened answer, 888 of 1,267 UTF-8 bytes.
2. Click **Verify receipt**. The original search still checks out. The browser checks the saved CLI fields and, when available, SHA-256 digests.
3. Click **Check actual content**. The missing 379 bytes include the paragraph about UTF-8 offsets. Expand the text comparison.
4. Click **Apply repair**. Both copies return to the original. Run `npm run verify` to reproduce the actual CLI checks.

The shortened answer is a controlled simulation. Both published MCP servers returned all 1,267 bytes in the recorded comparison. The [release experiment](index.html#versions) shows a separate observed issue where an exit code of zero masked damaged Unicode.

## Review the evidence

| Question | What to inspect |
| --- | --- |
| Can one repair leave another client broken? | [Four response states](index.html#readers) switch between structured and text JSON. The stricter mode is opt-in. |
| Is the receipt for the right question? | [Eight bundles](index.html#receipts) include seven original fixtures and [one separate upgrade lookup](evidence/runtime/receipt.json). Try assigning a genuine PDF receipt to the pending ETA. |
| Which calls failed? | [All 267 scenarios](index.html#matrix) show the call, schemas, prediction and outcome. [Download the data](scenarios.json). |
| Can the playbook handle different wording? | [50 search trials](index.html#search) include 40 paraphrases and 10 unrelated questions. The first hit scored 38/50. Local ranking and abstention scored 45/50. [All five misses](search/README.md) remain visible, including one new miss. This small authored set describes one playbook. |
| How can I rerun a release check? | [Upgrade gate](upgrade/README.md) and [CLI regression tests](regressions/README.md) include exact steps, controls and upstream credit. |

[Download the public review ZIP](https://changeproof-replay.russet-spark-1861.chatgpt.site/ChangeProof-Replay-3.1-source.zip) and extract it into an empty folder. Open `pilots/knolo-294/index.html` to run the lab offline. Before installing packages, run `node pilots/knolo-294/review-kit.mjs check` from the extracted root.

**Check the exact build.** Select the matching commit in [GitHub Actions](https://github.com/jajazpua/ChangeProof/actions?query=branch%3Achallenge%2Fknolo-294-v3.1). The Ubuntu Node 22 job publishes a review kit with a manifest digest. Compare that digest using the [verification steps](CHECKS.md#review-a-specific-build). The [original v3 video](review.html) covers the parcel example and the [earlier run](https://github.com/jajazpua/ChangeProof/actions/runs/51483149407/attempts/4) covers v3 only.

## Replay the parcel client

**One request, three results.** A parcel server changes its pending ETA from
`"pending"` to `null`. Its own response validator stays green. An older client
calling `eta.toUpperCase()` throws a TypeError. Restore the legacy label and
the same client works again.

**Explore without installing anything.** Download the source ZIP, extract it
and open [report.html](report.html) in a browser. Click **Apply repair** to
run the old client on a repaired reply. Click **See Knolo guidance** for the
playbook excerpt and its receipt. The browser runs the original JavaScript reader
over recorded local MCP replies. You can also try a small sanitized JSON reply.
The offline page makes no network requests on its own.

## Release evidence and upstream examples

[Original v3 walkthrough](review.html) · [Lane 3 submission](https://github.com/HiveForensics-AI/knolo-core/issues/294#issuecomment-7981575491)

**Can a successful command damage the text?** The same V5 query exits 0 on
three published CLI versions. At the edge of an emoji, one version emits a
string that cannot survive a UTF-8 round trip. The other two keep the last
complete character. [Replay the three release comparisons](regressions/README.md)
to see the Unicode case, a Windows-style checkout and a shared mount configuration.
These tests run independently of the seven playbook receipts.

**Can this run on an upgrade?** [Use the composite action](upgrade/README.md)
to compare the exact Knolo MCP versions in two npm lockfiles. It checks four
dependent calls, writes JSON and distinguishes a regression from a setup error.
[The workflow](../../.github/workflows/knolo-upgrade.yml) also runs a pinned
example on this branch when the direct version is unchanged.

**What happens in a host?** The [mcp2cli example](https://github.com/HiveForensics-AI/knolo-core/pull/3272)
carries a partial search result across two protocol modes to recover the right
refund rule. A separate [stdio test](https://github.com/HiveForensics-AI/knolo-core/pull/3268)
checks text-only callers across consecutive UTF-8 page breaks. These are
separate upstream proposals with their own reviews and CI.

## Earlier v3 experiments included here

- **Check your own upgrade.** Compare sanitized MCP catalogs and calls locally,
  save an HTML report and portable receipts, then check them again. Start with
  [a four-call export example](example-custom.json) and [the walkthrough](CUSTOM.md).
- **Reproduce a reported failure.** Both representations of a Knolo reply can
  agree and still omit six bytes. We reproduced [hamedv94’s #255](https://github.com/HiveForensics-AI/knolo-core/pull/255)
  using two real stdio runs and a separate temporary image.
  The original tools package returned 22/28 bytes. A temporary copy with the
  upstream decoder fix returned 28/28. A 25-byte control passed both times.
  See the [scope and exact versions](historical.md).
- **Trace a recommendation.** Each case now shows a quote alongside the
  explanation. The live suite matches the exact retrieved section and line
  range against the pinned playbook. The [original pin](evidence/pin.json)
  and seven saved receipts are unchanged.

## Run locally

Use Node.js 20+ and npm in `pilots/knolo-294`. Installation requires registry
access or a populated cache. The main tests run locally without a model, API key or customer data.
The separate upgrade tests install fresh temporary dependencies and also need registry access or a populated cache.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run demo
npm test
node --test ci-checks.test.mjs
node ci-checks.mjs gates
npm run verify
npm run diagnose
npm run test:upgrade
```

| Check | What you can reproduce |
| --- | --- |
| `npm run demo` | Three actual local MCP servers in sequence. One frozen reader produces PENDING → TypeError → PENDING on a synthetic parcel. |
| `npm run compare` | The same four sampled calls against published Knolo MCP 0.2.4 and 0.2.6. All eight passed in the [recorded run](evidence/results.json). |
| `npm run matrix` | 267 generated cases checked against independent JavaScript predicates. 67 regressions, 108 surviving calls and 92 already-invalid inputs. |
| `npm run historical` | Independently replay the UTF-8 page-boundary example using the original decoder and the upstream fix. |
| `npm run test:browser` | Exercise the lab and report at phone and desktop widths using Chrome. Set CHROME_BIN if needed. |
| `npm run guide` | Seven replay decisions with source lines and migration advice retrieved via local Knolo MCP. |
| `npm run build` | Rebuild the image and export fresh evidence into a new folder under `build/`. Submitted files stay intact. |

**Keep synthetic and observed failures separate.** The parcel example is an
intentional break. The four-tool comparison passed on both releases. The separate #255 test uses different input and checks exact bytes.
The comparison fixes the image, policy, inputs, client and dependencies,
including core 6.2.4 and tools 0.2.2. It checks the published servers over
stdio, following status → search → get → verify. The four sampled tools do
not advertise an output schema. We check the fields the caller uses and
compare JSON text with structured content at every step. Coverage is limited to the sampled inputs, host and versions.

## Why use Knolo?

The [playbook](playbook.md) travels as a [V5 image](evidence/files.v5) with
a [reader policy](evidence/policy.json). Hosts can retrieve the same guidance
offline. Try the query `runtime chain` for the Knolo version check. The seven
fixture queries select distinct sections. The runner sends fixed queries to
Knolo and keeps caller arguments out of the index.

| Fixture | Finding | Lookup |
| --- | --- | --- |
| legacy-zone | A valid tool disappeared | removed tool |
| quote-country | A caller now needs a country | new required argument |
| zpl-label | A printer format disappeared | narrowed enum |
| tracking-code | The string `"0012"` fails integer validation | identifier type |
| pending-eta | The old reader rejects a provider-valid reply | nullable result |
| pdf-label | A different format still passes | surviving call |
| svg-label | The original schema already rejected it | invalid baseline |

[Image pin](evidence/pin.json) · `@knolo/box@0.1.2` · `@knolo/mcp@0.2.4` · `@knolo/cli@6.2.11`

```text
sha256     a0e2d7bc65657a59d650022cc9c7b999826d7bd8a089171e6f0696428b1882df
stateRoot  sha256-091b0fc90b125a2cf0ea2329065d70fa08d5fa6025e0758a5abddb3adddca900
```

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify evidence/pending-eta.receipt.json --pack evidence/files.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite evidence/pending-eta.receipt.json --pack evidence/files.v5
```

Compare [this output](evidence/output.json) or [all seven CLI outputs](evidence/proofs.json).
A receipt checks retrieval integrity. The [replay](replay.mjs) and [live reader](demo.mjs)
independently test the compatibility example. See [maintainer notes](CHECKS.md)
for CI, limits, fixture format and ways to test a different release.

The original code, fixtures, playbook and evidence in this directory are
Apache-2.0. Dependencies retain their licenses. Prepared for ChangeProof with
OpenAI Codex assistance. No client files, private memory or transcripts were used.
