# ChangeProof · Which MCP callers break after an upgrade?

[Knolo Open-Source Challenge #294](https://github.com/HiveForensics-AI/knolo-core/issues/294) · Lane 3 · [Apache-2.0](LICENSE)

A parcel service still accepts a status request. Its new response passes its own
schema. An older client fails because the ETA changed from `"pending"` to `null`.
How can a reviewer reproduce this and find the right migration guidance?

This example pairs a **local replay of old calls** with a **portable Knolo V5
playbook**. The replay computes each finding from two catalogs and synthetic
observations. A local MCP client looks up a relevant section, checks the exact
section returned, and produces a verifiable retrieval record. It sends only
fixed playbook queries to Knolo. No parcel operation runs.

## Try the example

From this directory, use Node.js 20+ and npm. Installation needs the npm
registry or a populated cache. The checks then run locally, without a model,
API key, external service or running server.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run verify
```

- `npm test` runs seven replay tests, rebuilds the image from [one public file](playbook.md),
  compares its bytes, pin and policy with the supplied files, then starts
  `@knolo/mcp` over stdio. Each case must retrieve a distinct matching section
  via `knolo_search` and `knolo_get`. All seven searches go through
  `knolo receipt export`, `verify` and `cite`. A changed image must fail
  verification. The runner also rejects a valid receipt for the wrong query.
- `npm run verify` checks the shipped [receipt](evidence/pending-eta.receipt.json)
  against the [image](evidence/files.v5) and compares both CLI outputs with
  [output.json](evidence/output.json). No rebuild or MCP process is needed.
- `npm run guide` shows each computed finding with the retrieved guidance and
  source lines. `npm run replay` prints just the findings.
- `npm run build` writes a fresh example to a new directory under `build/`.
  It leaves the submitted evidence intact. Receipt times, IDs and bundle
  digests can vary between runs. The image pin should remain the same.

## Expected results

The [fixtures](cases.json) contain no expected labels. Four old requests break,
one reader rejects a new response, one call survives and one was already invalid.

| Case | Observation | Search in the mounted image |
| --- | --- | --- |
| legacy-zone | The old tool name disappeared | removed tool |
| quote-country | An existing caller omits the newly required country | new required argument |
| zpl-label | The printer's zpl format disappeared | narrowed enum |
| tracking-code | The string `"0012"` fails the new integer constraint | identifier type |
| pending-eta | Both requests pass, the old reader rejects `{"eta":null}` | nullable result |
| pdf-label | The pdf label input still passes | surviving call |
| svg-label | The original schema already rejected svg | invalid baseline |

Try changing only the candidate ETA back to `"pending"` in a copy of the
fixture, including its matching text representation. Keep the broader candidate
schema. Run `npm run guide -- my-cases.json`. The finding changes to a passing
sample. The broader schema still permits other values that could break readers.

## Independently verify the supplied example

[Pin](evidence/pin.json) for [files.v5](evidence/files.v5), built with
`@knolo/box@0.1.2`, mounted via `@knolo/mcp@0.2.4` with the supplied
[policy](evidence/policy.json), and checked with `@knolo/cli@6.2.11`.

```text
sha256     03b78169f6357a747719249951048c955e443f8195a2b5f267b31ba0a56b4dcd
stateRoot  sha256-45e8e28faaecf4d2f43b3aac1b00d5273469eaf9c0158c80382ff519ea89313d
```

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify evidence/pending-eta.receipt.json --pack evidence/files.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite evidence/pending-eta.receipt.json --pack evidence/files.v5
```

The shipped receipt covers the query `nullable result` with one hit, the
[older-reader section](playbook.md#cpresult--nullable-result-breaks-an-older-reader).
It checks retrieval integrity. The separate [replay](replay.mjs) tests the
compatibility claim against synthetic data. Neither check establishes the
behavior of a live service.

## Reuse and limits

Run `node replay.mjs my-cases.json` on trusted, sanitized fixtures in the same
shape. Supply complete `tools/list` results as `before` and `after` from the
same permission scope. Each case needs a unique ID and a JSON-RPC `tools/call`
request with explicit object arguments. To check outputs, also supply both
successful result payloads with text content and `structuredContent`. Each
must conform to its own `outputSchema`. The old schema models the consumer.
No values are coerced. Input-only cases make no claim about returned data.

The runner uses strict, synchronous JSON Schema 2020-12 validation. It handles
missing tools and single candidate input failures for `required`, `enum` or
`type`. Other or combined candidate input failures stop the replay. It samples
specific calls and cannot establish full schema inclusion. The playbook gives
illustrative examples per category, including identifier and nullable-result
examples. Inspect the actual validation path and message for your own data.
Expected findings are printed as data. Malformed fixtures or failed assertions
exit nonzero.

The original playbook, fixtures, code and generated evidence in this directory
are released under Apache-2.0. Third-party dependencies retain their own
licenses. Prepared for ChangeProof with OpenAI Codex assistance. All examples
are synthetic. No client data, private memory or transcripts were used.
