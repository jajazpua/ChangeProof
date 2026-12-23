# Debug a missing MCP tool with a two-tool catalog

If a tool disappears after an unrelated change, isolate the discovery step. A strict client that rejects the complete listing can hide an otherwise valid sibling.

## Reproduce a single rule offline

This example checks one constraint from the [2025-11-25 MCP schema](https://modelcontextprotocol.io/specification/2025-11-25/schema). For a declared output schema, the top-level type must be an object. The declaration itself is optional.

Save as `catalog.mjs` and run `node catalog.mjs`.

```js
import assert from 'node:assert/strict';

const inputSchema = {type: 'object', properties: {}};
const health = {name: 'health', inputSchema};
const files = {name: 'list_files', inputSchema,
  outputSchema: {type: 'array', items: {type: 'string'}}};
const wrapped = {...files, outputSchema: {
  type: 'object', required: ['files'],
  properties: {files: files.outputSchema}
}};

function rejectedRoots(tools) {
  return tools.filter(t => t.outputSchema !== undefined &&
    t.outputSchema?.type !== 'object').map(t => t.name);
}

assert.deepEqual(rejectedRoots([health]), []);
assert.deepEqual(rejectedRoots([health, files]), ['list_files']);
assert.deepEqual(rejectedRoots([health, wrapped]), []);
console.log('3 checks passed');
```

## Decide what to change

Keep the negotiated protocol version, permissions and input schemas fixed. If the first case fails in the real client, inspect transport and authorization before attributing the failure to the second tool. If only the middle case fails, validate the full catalog with the matching protocol schema.

Wrapping the declaration also changes what callers should receive. Test both `{"files":[]}` and `{"files":["a.txt"]}` as structured results. A client expecting a bare array needs a migration path. The small predicate above tests neither execution nor the complete protocol.

[Work through the discovery example](https://changeproofapi.com/mcp-server-compatibility-testing?utm_source=github) · [Inspect 44 protocol decisions](https://changeproofapi.com/mcp-output-compatibility?utm_source=github)
