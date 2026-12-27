# Replay 3.1 local search follow-up

The local search policy distinguishes omitted or newly enforced input fields, type changes for opaque identifiers, passing controls, and live shipment tracking requests. It selects only chapters actually returned by the pinned server and checked against the playbook. A focused second query can retrieve a missing chapter once. The CLI reports which query and result root the choice came from.

## Reproduce

Run from `pilots/knolo-294` with Node.js 20+ and npm. The lockfile installs both MCP versions. After installation, the test uses local stdio, the pinned V5 image and the fixed policy.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run search
npm run search:local:check
node --test search/local-policy.test.mjs
npm run --silent search:local -- "Can parsing an identifier discard leading zeros?" 0.2.6
```

`npm run search` checks the [original 50 rows](results.json) with the original policy. The local CLI defaults to MCP 0.2.4 and accepts 0.2.6 as an optional final argument. The check reads the fixtures below and compares the full [saved evaluation](evaluation-results.json) with a fresh run of both releases. To produce a new JSON report, run `node search/evaluate-local.mjs --evaluate` and redirect stdout to a separate file.

## Results

The first 50 questions and the 24-question development set informed the search policies. A separate author froze the labels for 40 new questions before the new policy was scored. The new set contains three questions for each of the eight chapters and 16 out-of-scope questions, including 12 that share domain terminology. All three sets are disjoint after normalization.

| Set | First server hit | Historical local policy | Previous experiment | Revised local policy |
|---|---:|---:|---:|---:|
| [Historical](queries.json) | 38/50 | **45/50** | 50/50 | 50/50 |
| [Development regressions](regression-24.json) | 12/24 | 17/24 | 19/24 | **24/24** |
| [Fresh independent](holdout-fresh.json) | 12/40 | 20/40 | 21/40 | **22/40** |

The scores and all recorded rows agreed across MCP 0.2.4 and 0.2.6. The revised policy fixed H03, H04, H07, H12 and H20 without changing any of the 19 previously correct development rows. On the new set it correctly selected 10 of 24 chapters and declined 12 of 16 off-topic questions. F10 was the only changed selection, a recovered identifier chapter after one focused query. None of the 21 previously correct answers regressed. This measures section selection for one playbook with synthetic queries.

Each retrieval verifies that the text block and structured reply agree. The test also checks the mounted image, the returned object and its complete content, and the linkage among the pin, receipt, plan root and result root. The original image, receipt bundles, questions, policy and results are [available at the original competition commit](https://github.com/jajazpua/ChangeProof/tree/2dda2e478dc3444a85d601c6a4fe0eeecadcd7a0/pilots/knolo-294).

The independent fixture SHA-256 is `45b3448a44ac641c87eca8915f010b7977fa61a1be5fb4c13ffd01916c66e610`. The evaluator checks it before opening the MCP server.
