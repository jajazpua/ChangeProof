# Can one tool invalidate an entire MCP catalog?

**Yes.** A synthetic tool called `list_files` advertised an array of strings or null. Under MCP 2025-11-25 this made the whole `tools/list` result invalid, even though its neighbor `health` was valid. Under MCP 2026-07-28 the same declaration and sample list passed.

**[Open the interactive report](https://changeproofapi.com/mcp-output-compatibility?utm_source=github)** · [HTML file for offline reading](report.html) · [Request a compatibility review](https://changeproofapi.com/quote?utm_source=github)

**[Addendum · Wrapped null and empty array](wrapped-empty/README.md)** · Case 11 covers null. The empty array passed two separate local checks, one per protocol version.

## Release decision

For consumers on both versions, test an object with a required `result` field containing the list (case 06). Update the advertised schema and returned value together. Plan the migration for callers already expecting an array. If you choose text only (case 07), clients lose the structured value.

## All 44 decisions

**44/44 matched expectations, with zero failures and zero skips.** The suite used 22 synthetic scenarios under two protocol versions. The 16 accepted examples and 28 expected rejections all count toward the 44 matches. Four scenarios worked under both versions, eight only under the newer version, and ten under neither.

| Protocol | Accepted | Expected rejections | Matched |
| --- | ---: | ---: | ---: |
| 2025-11-25 | 4 | 18 | 22/22 |
| 2026-07-28 | 12 | 10 | 22/22 |

Read the labels in parentheses as the checks that rejected the sample. **List** covers the complete tool catalog, **Schema** checks the output definition against JSON Schema 2020-12, **Call** checks the result structure, and **Value** checks the sample against the declared output schema. We assessed calls independently, even if discovery failed. Without a usable output schema, the value check does not apply.

| ID | Synthetic scenario | MCP 2025-11-25 | MCP 2026-07-28 |
| --- | --- | --- | --- |
| 01 | Nullable array | Rejected (List, Call) | Accepted |
| 02 | Explicit null | Rejected (List, Call) | Accepted |
| 03 | Array of strings | Rejected (List, Call) | Accepted |
| 04 | Reversed type order | Rejected (List, Call) | Accepted |
| 05 | Object at the root | Accepted | Accepted |
| 06 | Array inside an object | Accepted | Accepted |
| 07 | Text only | Accepted | Accepted |
| 08 | String at the root | Rejected (List, Call) | Accepted |
| 09 | Alternatives without a root type | Rejected (List, Call) | Accepted |
| 10 | Empty schema | Rejected (List) | Accepted |
| 11 | Nullable field inside an object | Accepted | Accepted |
| 12 | Object type in a list | Rejected (List) | Accepted |
| 13 | Array in place of a schema | Rejected (List, Schema) | Rejected (List, Schema) |
| 14 | Null in place of a schema | Rejected (List, Schema) | Rejected (List, Schema) |
| 15 | Boolean schema | Rejected (List) | Rejected (List) |
| 16 | Unknown type name | Rejected (List, Schema) | Rejected (Schema) |
| 17 | Duplicate types | Rejected (List, Schema, Call) | Rejected (Schema) |
| 18 | Array input | Rejected (List) | Rejected (List) |
| 19 | Wrong array item | Rejected (List, Call, Value) | Rejected (Value) |
| 20 | Missing required field | Rejected (Value) | Rejected (Value) |
| 21 | Unexpected array | Rejected (Call, Value) | Rejected (Value) |
| 22 | Invalid dialect declaration | Rejected (List, Schema) | Rejected (List, Schema) |

## What the evidence covers

The [Go SDK #1188 discussion](https://github.com/modelcontextprotocol/go-sdk/issues/1188#issuecomment-7946568787) prompted this test. The [2025 definition](https://modelcontextprotocol.io/specification/2025-11-25/schema#tool) requires the literal string `"object"` at the root of a declared output schema. The [2026 definition](https://modelcontextprotocol.io/specification/2026-07-28/schema#tool) allows the schema to describe other result types. The descriptor itself still has to be an object. We supplied the metadata required by each version.

The ChangeProof engine evaluated identical before and after snapshots for each version. GitHub Actions run **51242634097** completed successfully on December 22, 2026 (Pacific time). The run was private. We matched the SHA-256 digests of the local evidence to the three digests recorded by the job. The [HTML report](report.html) includes those digests.

These are synthetic contract tests. We did not connect to a production server or exercise client SDKs. The results do not establish a fix in any SDK, a customer engagement or an upstream endorsement.
