# Check an upgrade with your own calls

Run from `pilots/knolo-294` with Node.js 20+ and npm. Install from the registry
or a populated cache. All later commands use the local Knolo image.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run guide -- example-custom.json --out my-review
npm run guide -- example-custom.json --check my-review
```

Open `my-review/report.html` offline. The synthetic export tool used to accept
CSV, TSV and JSON. The new tool accepts only JSON. Accounting and warehouse
requests now fail. The dashboard still works at the input-validation stage.
The original version already rejected XML. No export tool runs.

The two new failures share one piece of migration advice. Each row gets a
separate numbered bundle, even when two lookups return the same object.
Expand a row to read the exact playbook passage and its source lines.
`review.json` includes the diagnosis, retrieved content, object ID and CLI
verification and citation output. The receipt verifies the lookup against
the pinned image. Replay classifies compatibility from the snapshots you supply.

## Try a partial repair with two clients

Use [dual.json](dual.json) when one client reads `structuredContent` and the
other decodes the single text block as JSON. The sample runs entirely locally.
To try just the classifier, use the first command. The next two commands
save a report with four Knolo receipts and verify it in place. Choose a new
output directory for each export.

```sh
node replay.mjs dual.json --dual-json
npm run guide -- dual.json --dual-json --out dual-review
npm run guide -- dual.json --dual-json --check dual-review
```

The original parcel client calls `eta.toUpperCase()`. The candidate schema
allows a string or null. Only the last example repairs both clients.

| Fixture | Structured client | Text JSON client | Values agree | Replay |
| --- | --- | --- | --- | --- |
| broken | TypeError | TypeError | Yes | cpresult |
| structured-only | PENDING | TypeError | No | cpresult |
| text-only | TypeError | PENDING | No | cpresult |
| repaired | PENDING | PENDING | Yes | cpstable |

The general classifier checks each decoded object against the original output
schema. The parcel test also executes the actual sample reader for both
representations. Run `node --test dual.test.mjs` to repeat it. These are
synthetic examples, separate from the 267-case matrix and the seven original
receipts. A receipt verifies a guidance lookup. The reader test establishes the
behavior shown above.

### When to use the flag

Choose `--dual-json` only when a host promises the same JSON object in both
channels. Without this flag the v3 response check evaluates only
`structuredContent` and allows descriptive text. The option changes only
cases with paired results. For programmatic use, call
`replay(document, { dualJson: true })`.

- Both channels must satisfy their provider schema at each stage. Supply exactly
  one JSON text block per result. Malformed JSON, arbitrary prose, ambiguous
  blocks or a baseline that already disagrees stop the run as inconclusive.
- For a valid pair the original schema tests each candidate channel independently.
  Even two accepted objects produce `cpresult` if their decoded values differ.
  JSON object key order and whitespace do not affect equality. Values follow
  JavaScript JSON parsing semantics.
- In dual mode, `review.json` includes `dualJson: true` and a `readers` entry
  for each result pair. The separate `structured` and `text` statuses are
  `pass` or `fail`. The boolean `equal` covers decoded JSON agreement.
  Use the same mode for export and verification. Reports compare diagnoses,
  reader statuses and Knolo evidence. They omit raw payloads and cannot detect
  every payload change that preserves these observations.

## Substitute a local snapshot

Copy [example-custom.json](example-custom.json) to a private location.
Replace the catalogs and calls using the [fixture format](CHECKS.md#bring-a-small-sanitized-fixture).
For a worked response check see `pending-eta` in [cases.json](cases.json).
Use complete catalogs from the same permission scope. Only use trusted,
sanitized fixtures. The runner compiles the supplied JSON schemas locally.

Use a new output folder under an existing parent. Keep reports outside
version control. Never include secrets, production data or personal information.
Only fixed category queries reach the local Knolo server. Reports omit raw
argument and reply payloads but include case labels, tool names and validation
details such as field paths. Review those before sharing.

```sh
npm run guide -- my-cases.json --out my-second-review
npm run guide -- my-cases.json --check my-second-review
```

The second command reruns the calls against both catalogs, fetches the
playbook sections again and verifies and cites the saved receipts.
It checks the query, object ID, result root and the generated JSON and HTML.
It does not overwrite the review. To inspect one receipt manually, run

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify my-review/lookup-0001.receipt.json --pack evidence/files.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite my-review/lookup-0001.receipt.json --pack evidence/files.v5
```

A successful command means the review completed, even when it reports a
regression. Invalid input or mismatched evidence stops the command with a
nonzero exit code. A later export may have different IDs and timings.
