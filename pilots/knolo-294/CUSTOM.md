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
