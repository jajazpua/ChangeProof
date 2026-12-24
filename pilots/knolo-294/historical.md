# When the offsets are correct but the text is short

A client joins two pages of text from a Knolo image. Each page reports the right
byte range. Both MCP response formats agree. The client still receives only
**22 of the original 28 bytes**. Re-encoding each page and comparing it to the
source catches what a schema check or a comparison of the two responses misses.

This is an independent reproduction of [hamedv94’s fix in Knolo PR #255](https://github.com/HiveForensics-AI/knolo-core/pull/255), merged on November 29, 2026.

## Run the two variants

From this directory, use Node.js 20+ and the locked dependencies.

```sh
npm ci --ignore-scripts --no-audit --no-fund
node historical.mjs
```

After installation, the test runs locally. It compares live observations to
[historical.json](historical.json) and exits nonzero if either variant behaves
unexpectedly. The historical loss must reproduce for the test to pass.

| Input | Reported byte ranges | Original tools | Tools with the #255 decoder |
| --- | --- | ---: | ---: |
| Parcel, both pages begin with U+FEFF | [0, 17), [17, 28) | 22 / 28 bytes | 28 / 28 bytes |
| Letter, no U+FEFF | [0, 17), [17, 25) | 25 / 25 bytes | 25 / 25 bytes |

### Why six bytes disappear

The first object contains `\uFEFFParcel café: \uFEFF30 days.` with real U+FEFF
characters. Each occupies three bytes. The original decoder interprets the first
character of each slice as a byte order mark and strips it. The second occurrence
lies inside the object. The upstream change keeps both characters while retaining
strict UTF-8 validation.

### What ran

[The test](historical.mjs) generates its own temporary V5 image with two synthetic
objects using `@knolo/core` 6.2.4. It passes the same image, policy and byte
limit to two local `@knolo/mcp` 0.2.4 servers over stdio. For each query, the
client uses the end offset from `knolo_search` as the start of `knolo_get`.
It checks both channels, all offsets, each page and the full reconstructed object.

1. The original run uses the installed `@knolo/tools` 0.2.2. The test checks
   the SHA-256 of its compiled `dist/index.js` before changing a copy.
2. The second run uses a temporary copy of the same MCP server and tools package.
   Only the decoder declaration in that tools copy changes, matching the upstream
   addition of `ignoreBOM: true`. The script deletes the temporary files on exit.

The comparison isolates one historical change in the locked runtime. It does not
build two complete upstream revisions or compare two published MCP releases.
The [separate release comparison](compare.mjs) exercises different inputs.
The historical fixture has its own pin. The submitted playbook image, policy,
receipts and installed packages stay unchanged.

## Source and credit

The relevant declaration comes from `packages/knolo-tools/src/index.ts`.
The links pin both sides of the upstream change.

- [Before, line 371](https://github.com/HiveForensics-AI/knolo-core/blob/cf90f456ddfb3278c3a3113876400c35d825cd93/packages/knolo-tools/src/index.ts#L371), Git blob `676ba8b1ffea163cfdcba3a7b9706ea141ae2542`.
- [Merged change, lines 371–372](https://github.com/HiveForensics-AI/knolo-core/blob/967a085642328b2cceeb50ce5626d21a8e09d06c/packages/knolo-tools/src/index.ts#L371-L372), Git blob `6069c38d4ccae29f93c4d98ebbe97e49a3433e7b`.
- [Upstream MCP regression test](https://github.com/HiveForensics-AI/knolo-core/blob/967a085642328b2cceeb50ce5626d21a8e09d06c/packages/mcp/test/mcp.test.mjs#L279-L317).

Credit for the original diagnosis and fix belongs to hamedv94. ChangeProof adds
a different two-object fixture, a byte-level comparison over stdio, a passing
control, and an offline replay of both variants.

## Upstream notice

[Apache-2.0 license](LICENSE) · [Original notice](https://github.com/HiveForensics-AI/knolo-core/blob/967a085642328b2cceeb50ce5626d21a8e09d06c/NOTICE)

```text
KnoLo Core
Copyright (c) 2025 Sam Paniagua

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0
```
