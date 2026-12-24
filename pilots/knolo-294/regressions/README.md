# Would the shipping desk survive an upgrade?

A tool can exit successfully while returning text a downstream client cannot preserve. Here a shipping desk checks its local setup, reads the same skill after a Windows checkout and displays a parcel label. We run unmodified published Knolo packages on generated inputs. No customer records are used.

## Reproduce

From this folder, use Node.js 20.20.2, 22.14.0 or 24.24.0 and npm.

```sh
npm ci --ignore-scripts --no-bin-links --no-audit --no-fund
npm test
```

Installation uses the registry or a populated cache. The checks run locally without a model, network service or API key. The [lockfile](package-lock.json) pins each release and its dependencies. The [runner](releases.mjs) launches each alias by its exact executable path, so multiple packages providing a command named `knolo` can coexist. All runs share `@knolo/core@6.2.4` and `@knolo/tools@0.2.2`.

A successful test means **both the old failures and the newer working behavior were reproduced**, including positive controls. The process prints the measured JSON after it matches [evidence.json](evidence.json). A changed observation, timeout, unexpected error or missing marker fails the suite. To capture fresh JSON after installation use `node releases.mjs > observed.json` in a UTF-8 shell. The evidence file is never rewritten by the test.

## What changed on the same inputs?

| CLI command and input | 6.2.11 | 6.2.12 | 6.2.13 |
|---|---|---|---|
| `mount list` on a config with a UTF-8 byte order mark | Exit 1, invalid JSON | Exit 0, guide found | Exit 0, guide found |
| `skill check` on a CRLF skill | Exit 1, frontmatter error | Exit 0, one hit | Exit 0, one hit |
| V5 `query` at the parcel symbol boundary | Exit 0, broken text | Exit 0, clean prefix | Exit 0, clean prefix |

### 1. Can the server read what the CLI accepts?

A Windows editor can prepend three bytes, EF BB BF, to a UTF-8 file. With those bytes present, CLI 6.2.13 lists the image while MCP 0.2.4 exits 1 with `IMAGE_INVALID` before it can serve a caller. The caller using MCP 0.2.6 gets the correct image ID and state root from `knolo_status` over stdio. The CLI and server read the exact same file. The plain UTF-8 control works across all three CLI versions and both servers. The test cross-checks JSON text and structured content on every successful server call.

**Practical check.** Run one real tool call after listing mounts. For a mixed deployment, save the shared config as UTF-8 without a byte order mark.

### 2. Can the same skill travel between checkouts?

The skill and its one-note knowledge folder are identical except for the line endings in `SKILL.md`. Both forms keep the same frontmatter. The LF control finds one note and returns a receipt ID in every version. The CRLF version fails only on the oldest CLI tested.

**Practical check.** Exercise the exact file distributed to the host. If an old reader is required, choose LF for the source before packing it.

### 3. Would an exit-code check catch a broken parcel label?

Three labels put 📦 after 198, 199 and 200 UTF-16 code units. The 200-unit budget fits both units of the symbol in the first case and neither in the last. Both controls pass everywhere. At 199, CLI 6.2.11 leaves a lone high surrogate in JSON. A UTF-8 round trip changes that string. The terminal displays the replacement character. CLI 6.2.12 and 6.2.13 each stop at a complete, 199-unit prefix.

Every JSON and terminal query exits 0. The three JSON responses also have the same `resultRoot`. That value identifies the query result, while the CLI renders the snippet separately. The evidence stores the tail as hexadecimal UTF-16 units, so a JSON reader can inspect it without parsing a broken character.

**Practical check.** Validate the string the application actually consumes, even when the query succeeded.

## Scope and attribution

These are independent regression tests for previously reported behavior. Credit for the upstream changes belongs to the contributors.

- [Rishet11, #358](https://github.com/HiveForensics-AI/knolo-core/pull/358) for CLI config handling. The two-server comparison above is a separate observation.
- [Rishet11, #454](https://github.com/HiveForensics-AI/knolo-core/pull/454) for CRLF skill parsing.
- [sacefa, #558](https://github.com/HiveForensics-AI/knolo-core/pull/558) for Unicode snippet boundaries. Here we test V5 only.

The fixtures include a separate temporary V5 image. The submitted playbook, its pin and its seven receipts stay untouched. These observations cover the named versions and inputs, with the shared dependencies fixed. They do not establish the first fixed version of every component or imply that other versions fail. The [earlier #255 reproduction](../historical.md) uses a different image and a temporary patched copy, outside this release comparison.

Independent test code and documentation are under [Apache-2.0](../LICENSE).
