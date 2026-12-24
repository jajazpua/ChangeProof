# ChangeProof Replay v3 · Which MCP callers break after an upgrade?

[Knolo Open-Source Challenge #294](https://github.com/HiveForensics-AI/knolo-core/issues/294) · Lane 3 · [Apache-2.0](LICENSE)

**[Try the browser demo](https://changeproof-replay.russet-spark-1861.chatgpt.site/)** · [Run the historical regression](historical.md) · [Check your own calls](CUSTOM.md)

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

## Review the challenge entry

[One-minute walkthrough and evidence](https://changeproof-replay.russet-spark-1861.chatgpt.site/review.html) · [Lane 3 submission](https://github.com/HiveForensics-AI/knolo-core/issues/294#issuecomment-7981575491)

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

## What changed in v3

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
access or a populated cache. All subsequent tests run locally without a model,
API key, network service or customer data.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run demo
npm test
node --test ci-checks.test.mjs
node ci-checks.mjs gates
npm run verify
```

| Check | What you can reproduce |
| --- | --- |
| `npm run demo` | Three actual local MCP servers in sequence. One frozen reader produces PENDING → TypeError → PENDING on a synthetic parcel. |
| `npm run compare` | The same four sampled calls against published Knolo MCP 0.2.4 and 0.2.6. All eight passed in the [recorded run](evidence/results.json). |
| `npm run matrix` | 267 generated cases checked against independent JavaScript predicates. 67 regressions, 108 surviving calls and 92 already-invalid inputs. |
| `npm run historical` | Independently replay the UTF-8 page-boundary example using the original decoder and the upstream fix. |
| `npm run test:browser` | Exercise the report at phone and desktop widths using Chrome. Set CHROME_BIN if needed. |
| `npm run guide` | Seven replay decisions with source lines and migration advice retrieved via local Knolo MCP. |
| `npm run build` | Rebuild the image and export fresh evidence into a new folder under `build/`. Submitted files stay intact. |

**Keep synthetic and observed failures separate.** The parcel example is an
intentional break. The four-tool comparison passed on both releases. The separate #255 test uses different input and checks exact bytes.
The comparison fixes the image, policy, inputs, client and dependencies,
including core 6.2.4 and tools 0.2.2. It checks the published servers over
stdio, following status → search → get → verify. The four sampled tools do
not advertise an output schema. We check the fields the caller uses and
compare JSON text with structured content at every step. This does not
establish compatibility for every client, setting or host.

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
