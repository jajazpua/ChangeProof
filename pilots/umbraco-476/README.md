# Umbraco CMS MCP Editor #476 · An unexpected warning on a valid success payload

**A test that checked only the returned status would have passed on both revisions.** ChangeProof checked the return object and the warning count together. For an empty JSON object, the parser returned `{ complete: true }` both times. The earlier parser also logged an unexpected payload. The merged parser accepted it quietly.

[Issue #476](https://github.com/umbraco/Umbraco-CMS-MCP-Editor/issues/476) · [Upstream PR #483](https://github.com/umbraco/Umbraco-CMS-MCP-Editor/pull/483) · [Published ChangeProof comparison](https://github.com/umbraco/Umbraco-CMS-MCP-Editor/issues/476#issuecomment-8137805536)

## What a release team can learn

When a tool starts returning `{}` for success, a consumer may still expect the older `""`. The issue describes how the mismatch could generate a warning for each item in a bulk publish. A useful regression test must show that both success formats are quiet and that unexpected inputs still trigger a warning. That distinction matters when deciding which log entries deserve investigation. This check does not measure production log volume or savings.

Upstream contributor **hifi-phil** authored the fix. Umbraco merged it on 26 December 2026. ChangeProof independently tested the two parser revisions after the merge. This public-source case study makes no claim of a customer relationship, sponsorship or endorsement.

## Historical evidence and local replay

| Evidence | Before | Merged | Meaning |
| --- | --- | --- | --- |
| [Published comment, 28 Dec 2026 UTC](historical/issuecomment-8137805536.json) | 11/12 | 12/12 | Original comment body and a structured summary |
| [Local replay, 28 Dec 2026](results/local.json) | 11/12 | 12/12 | Fresh execution of the same 12 input categories on both originals |

These are two records of one comparison. The denominator is **12 distinct scenarios**. Each passes only when both the entire returned object and the number of calls to `console.warn` match the same expected behavior on either revision. The single baseline failure is intentional evidence of the old warning. It does not represent a failed publish.

The public comment gives categories for several values. [The fixture](cases.json) uses explicit examples for those categories, including `{"foo":"bar"}`, `"job-7"`, `42`, `"unexpected"` and `17`. The original raw fixture file was not attached to the comment. Both local runs use the same fixture bytes.

| Input | Cases | Return on both revisions | Warnings per case, before → merged |
| --- | ---: | --- | --- |
| Legacy `""` | 1 | `complete: true` | 0 → 0 |
| Empty object `{}` | 1 | `complete: true` | **1 → 0** |
| Arrays `[]` and `[1]` | 2 | `complete: true` | 1 → 1 |
| Object with an unrelated key | 1 | `complete: true` | 1 → 1 |
| `in-progress` with a string task ID | 1 | `complete: false`, same task ID | 0 → 0 |
| `in-progress` with missing, null or numeric task ID | 3 | `complete: true` | 1 → 1 |
| Null, unexpected string or number | 3 | `complete: true` | 1 → 1 |

All 12 returned objects were unchanged. For nine unexpected inputs the parser kept its existing fallback and warned once per input. A fallback result does not confirm that a CMS job actually finished. The warning text changed in the upstream diff. This check compares warning counts only.

## Reproduce offline

Use **Node.js v24.24.0** (the version used for both the published check and this replay). From the extracted archive root, run the following commands in a terminal or PowerShell. No npm install, credentials, CMS or network access are needed.

```sh
node pilots/umbraco-476/verify.mjs
node --test pilots/umbraco-476/test.mjs
```

The first command prints the before and after observations, then exits 0 only if the expected baseline failure, the merged results, the change for `{}`, and the recorded observations all match. A mismatch or failed integrity check exits nonzero. Add `--json` to the first command for machine-readable output on stdout. Node may emit an experimental type-stripping notice on stderr. It is outside the parser's warning count.

The second command checks the harness, including deliberate errors in memory. It does not add upstream scenarios. Neither command rewrites history or stored results.

## What runs

1. [The verifier](verify.mjs) checks the [SHA-256 manifest](SHA256SUMS.json). [The replay code](replay.mjs) checks each helper's SHA-256 and Git blob ID before evaluating any of its code.
2. It extracts only `parsePublishWithDescendantsStatus` from each pinned helper, removes the export prefix, strips TypeScript annotations with Node, and runs each input in a fresh JavaScript context. The helper imports and publication logic never run.
3. It compares exact results and counts, then checks the historical summary and the separate local record. The archive records are inputs to verification only. The source pins and file offsets are in [sources.json](sources.json).

| Source | Pinned code | Local copy |
| --- | --- | --- |
| Historical baseline | [b343e4f, lines 50–67](https://github.com/umbraco/Umbraco-CMS-MCP-Editor/blob/b343e4f06fd4fb7ead260de6659d01fc294c98f5/src/umbraco-api/tools/helpers/publish-with-descendants.ts#L50-L67) | [Before](upstream/before.ts.txt) |
| Merged revision | [94db41a, lines 55–74](https://github.com/umbraco/Umbraco-CMS-MCP-Editor/blob/94db41ad0e1de1bcfd9257b681aa13889111db3d/src/umbraco-api/tools/helpers/publish-with-descendants.ts#L55-L74) | [After](upstream/after.ts.txt) |

The baseline helper and the [PR base helper at be4993c](https://github.com/umbraco/Umbraco-CMS-MCP-Editor/blob/be4993c6daecb18eaa276ee1d94fd707372af414/src/umbraco-api/tools/helpers/publish-with-descendants.ts) were byte-identical when collected. They share Git blob `feef40e7f5a2ea0d611ecf25e238d9db7f27f94f`. The archive stores that helper once. See the [upstream attribution and MIT notice](upstream/NOTICE.txt).

## Scope

This exercises one parser with synthetic values. No live CMS, MCP server, network request, dependency upgrade, publish operation, task polling, integration suite, private ChangeProof engine or release-wide compatibility test was part of this replay. Upstream test counts are separate.

**Planning an MCP change?** Share two public or sanitized contract versions, one tool name and the expected success and fallback behavior. [Compare ChangeProof review options](https://github.com/jajazpua/ChangeProof#choose-a-compatibility-review). Agree on the scope of any source-level replay separately.
