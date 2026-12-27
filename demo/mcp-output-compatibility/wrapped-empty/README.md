# Addendum · Empty array in a required result field

27 December 2026 · [Go SDK #1188 discussion](https://github.com/modelcontextprotocol/go-sdk/issues/1188#issuecomment-8106756287) · [Original 44 decisions](https://github.com/jajazpua/ChangeProof/blob/194345c332b831ba0d296591d5bd7e4bca143c70/demo/mcp-output-compatibility/README.md#all-44-decisions)

**One new synthetic case passed under both MCP versions.** The new sample represents an empty list inside the same object that case 11 uses for a nil slice. Both samples require the `result` key. Its value may be null or an array of strings.

| Evidence | Structured content | 2025-11-25 | 2026-07-28 |
| --- | --- | --- | --- |
| 11 · historical | `{"result":null}` | Accepted | Accepted |
| A1 · new | `{"result":[]}` | Accepted | Accepted |

Case 04 tested a bare `[]`. Case 06 wrapped a nonempty list and allowed only an array in the field. Neither covered A1. Case 11 already covered wrapped null in both versions, so it remains in the original count.

## What passed

For A1, the local ChangeProof run and a separate check against the pinned MCP schemas agreed on the complete `health` and `list_files` catalog, the output schema, the call result and the structured value. The 2026 sample includes the required result and cache metadata.

Schema validation accepts both values. The new check also requires exactly `{"result":[]}` in `structuredContent` and verifies that the text block decodes to the same JSON. Substituting null for an empty list fails this assertion even when both representations match the schema.

- **Historical run 51242634097** · 44/44 matched. The local replay reproduced all three SHA-256 digests in the original report.
- **Local addendum** · 2/2 matched, zero failures or skips. These two decisions are separate from the historical run.

This tests synthetic samples only. It does not establish how a Go SDK release serializes slices, how real clients behave, or which fallback the maintainers will choose.

## Reproduce the two new decisions

Use Python 3.12 with `jsonschema==4.26.0` and `referencing==0.37.0`. From this directory, point the runner at the [pinned MCP schema directory](https://github.com/modelcontextprotocol/modelcontextprotocol/tree/fb2bcf7ed6be7c262d60b4323690b08d08b8c1ad/schema) with the original bytes of both versioned `schema.json` files.

```sh
python -B verify.py --schemas /path/to/modelcontextprotocol/schema --check
```

The runner verifies each schema digest and the case 11 catalog, then compares its results with the saved JSON. The replay uses local files only and needs no server or private engine.

[New sample](wrapped_empty.json) · [Two recorded decisions](results.json) · [Offline check](verify.py)
