# Would the search find the right playbook section?

A caller asks whether a missing property gets its JSON Schema default. Another asks how much a printer costs. Both questions share words with this shipping playbook. Only the first has an answer in it.

The [50 English questions and their expected sections](queries.json) were fixed before the first retrieval run. Each of the eight sections has five questions. Ten questions are out of scope, including five that share domain vocabulary. The introduction can appear as a real hit. No question targets it. An off-topic question counts as correct only when the policy declines to suggest a section.

## Run it

From the pilot directory, install the locked dependencies once. The installation requires npm registry access or a populated cache.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node --test search/rank.test.mjs
node search/run.mjs --check
```

The check starts a fresh local stdio server and compares every row with [results.json](results.json). No service account, model, hosted index or external data is involved. To inspect a fresh run without changing the reference, use `node search/run.mjs --write`. That command emits JSON to stdout and summary text to stderr.

## Observed results

| Selection policy | Correct first choice | Correct refusals | Combined |
| --- | ---: | ---: | ---: |
| First hit from Knolo | 34/40 | 4/10 | 38/50 |
| Reorder the same hits locally and allow a refusal | 36/40 | 9/10 | 45/50 |

The desired section occurred somewhere in the raw list for 39 of 40 in-scope queries. The local policy corrected eight first choices and lost one correct answer. Across all 50 questions, Knolo reported 44 partial matches, two any-term matches and four empty results. An unquoted “or” can activate the server’s any-term mode. We send the English queries unchanged.

These are descriptive counts on a small, hand-authored set tied to one public document. Section choices are editorial and some questions could fit multiple sections. The scorer has access to the original public chapters. It can be used by a reader who has that local copy. Its scores do not estimate production accuracy or validate the content of an answer. The overall percentage also depends on the chosen mix of relevant and off-topic questions.

### All five misses after local ranking

| ID | What happened |
| --- | --- |
| Q05 | The first hit was correct. Only “filtered” matched the local vocabulary, so the second policy withheld it. |
| Q10 | The desired section on required fields was absent from the returned hits. Reranking could not recover it. |
| Q15 | Several sections matched the question on enum changes. The margin was too small to choose. |
| Q30 | Both methods selected the invalid baseline section for a question about keeping a passing control. |
| Q48 | Both methods mistook a live shipping price request for a question about required fields. The words “quote”, “price” and “country” were misleading. |

All 50 rows include both choices, raw hit order, match mode, result root and a reason for the local choice. A null local choice with a nonempty candidate list means an explicit refusal. The JSON records object IDs by section. No question is discarded because of a miss.

## Reproduction details

The [runner](run.mjs) mounts the original [V5 image](../evidence/files.v5) using its [pin](../evidence/pin.json) and [policy](../evidence/policy.json). It checks the image bytes and verifies the mounted root. Versions are MCP 0.2.4, tools 0.2.2 and core 6.2.4. Each question makes one `knolo_search` call with the default hit limit. For each distinct returned object it calls `knolo_get`, comparing its full text and locator with the [playbook](../playbook.md). Every successful tool response must agree across JSON text and structured content. Each search hit must refer to the same receipt, result root, plan root and pinned image as the search response.

Temporary receipts stay in an isolated audit directory which is removed at the end of the run. The report records stable result roots. Session-specific IDs and timings are omitted. The search evaluation is separate from the portable playbook receipts distributed with Replay.

The optional [ranking policy](rank.mjs) accepts just the query and the ordered chapter keys that Knolo returned. It never receives the expected label. It uses the local source to count how many of the nine chunks contain each distinct word. It lowercases alphanumeric words including underscores, drops short words and a fixed list of common English terms, and trims a final “s” on words of at least five characters except those ending in “ss”. Source locator headers and internal chapter codes are excluded.

Each distinct shared word adds 10 minus its document frequency. High scores rank first, with ties preserving the server order. The policy declines when there are no hits, fewer than two matching words in the leading section, or a runner-up score exceeding 80% of the leader’s score. The policy does not synthesize hits or send a second query. This optional policy is evaluated separately from the fixed category lookups used by the Replay tool.
