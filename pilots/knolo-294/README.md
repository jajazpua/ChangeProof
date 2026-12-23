# ChangeProof · Which MCP callers break after an upgrade?

[Knolo Open-Source Challenge #294](https://github.com/HiveForensics-AI/knolo-core/issues/294) · Lane 3 · [Apache-2.0](LICENSE)

**One request, three results.** A parcel server changes its pending ETA from
`"pending"` to `null`. Its own response validator stays green. An older client
calling `eta.toUpperCase()` throws a TypeError. Restore the legacy label and
the same client works again.

**Explore without installing anything.** Download the source ZIP, extract it
and open [report.html](report.html) in a browser. Select **Breaking change**
and **Repair**, filter the cases and open a row to see its Knolo receipt.
The page shows recorded runs and is printable. It makes no external requests.

## Run locally

Use Node.js 20+ and npm in `pilots/knolo-294`. Installation requires registry
access or a populated cache. All subsequent tests run locally without a model,
API key, network service or customer data.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run verify
```

| Check | What you can reproduce |
| --- | --- |
| `npm run demo` | Three actual local MCP servers in sequence. One frozen reader produces PENDING → TypeError → PENDING on a synthetic parcel. |
| `npm run compare` | The same four sampled calls against published Knolo MCP 0.2.4 and 0.2.6. All eight passed in the [recorded run](evidence/results.json). |
| `npm run matrix` | 267 generated cases checked against independent JavaScript predicates. 67 regressions, 108 surviving calls and 92 already-invalid inputs. |
| `npm run guide` | Seven replay decisions with source lines and migration advice retrieved via local Knolo MCP. |
| `npm run build` | Rebuild the image and export fresh evidence into a new folder under `build/`. Submitted files stay intact. |

**Keep synthetic and observed failures separate.** The parcel example is an
intentional break. No failure was observed in the sampled Knolo calls.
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
