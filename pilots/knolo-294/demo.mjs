// SPDX-License-Identifier: Apache-2.0
// Launch each version in a separate child. The client's renderer never changes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { McpServer, fromJsonSchema } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import Ajv2020 from 'ajv/dist/2020.js';
import { replay } from './replay.mjs';

const fixtures = JSON.parse(readFileSync(new URL('./cases.json', import.meta.url), 'utf8'));
const sample = fixtures.cases.find(c => c.id === 'pending-eta');
const stages = ['before', 'candidate', 'repair'];

async function serve(stage) {
  assert.ok(stages.includes(stage));
  const catalog = stage === 'candidate' ? fixtures.after : fixtures.before;
  const tool = catalog.tools.find(t => t.name === 'status');
  const server = new McpServer({ name: 'parcel-' + stage, version: '1.0.0' });
  server.registerTool(tool.name, {
    inputSchema: fromJsonSchema(tool.inputSchema),
    outputSchema: fromJsonSchema(tool.outputSchema)
  }, async ({ id }) => {
    assert.equal(id, sample.call.params.arguments.id);
    const pending = stage === 'before' ? 'pending' : null;
    // This fixture uses null solely for pending parcels. Restore the legacy label.
    const eta = stage === 'repair' ? pending ?? 'pending' : pending;
    return {
      content: [{ type: 'text', text: JSON.stringify({ eta }) }],
      structuredContent: { eta }
    };
  });
  await server.connect(new StdioServerTransport());
}

async function observe(stage) {
  const client = new Client({ name: 'parcel-reader', version: '1.0.0' });
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [fileURLToPath(import.meta.url), '--serve', stage]
    }));
    const catalog = await client.listTools();
    const result = await client.callTool(sample.call.params);
    assert.ok(!result.isError, JSON.stringify(result.content));
    return { catalog, result };
  } finally {
    await client.close();
  }
}

function legacyReader(value) {
  return value.eta.toUpperCase();
}

export async function runDemo() {
  const rows = [];
  const before = await observe('before');
  for (const stage of stages) {
    const { catalog, result } = stage === 'before' ? before : await observe(stage);
    const tool = catalog.tools.find(t => t.name === sample.call.params.name);
    const ajv = new Ajv2020({ strict: true, ownProperties: true });
    const inputValid = ajv.validate(tool.inputSchema, sample.call.params.arguments);
    const providerValid = ajv.validate(tool.outputSchema, result.structuredContent);
    assert.ok(inputValid && providerValid, stage + ': invalid request or response');
    const [{ key }] = replay({
      before: before.catalog, after: catalog,
      cases: [{ id: sample.id, call: sample.call, beforeResult: before.result, afterResult: result }]
    });
    let consumer;
    try {
      consumer = legacyReader(result.structuredContent);
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      consumer = error.name;
    }
    const compatible = consumer === 'PENDING';
    assert.equal(key, compatible ? 'cpstable' : 'cpresult', 'replay and live reader disagree');
    rows.push({ stage, inputValid, providerValid, eta: result.structuredContent.eta, consumer, compatible, key });
  }
  return rows;
}

async function main(args) {
  if (args[0] === '--serve') return serve(args[1]);
  const gate = args.length === 2 && args[0] === '--gate' && ['candidate', 'repair'].includes(args[1]);
  if (!(gate || !args.length || (args.length === 1 && args[0] === '--json'))) {
    throw new Error('Usage: node demo.mjs [--json | --gate candidate | --gate repair]');
  }
  const rows = await runDemo();
  if (args[0] === '--json') console.log(JSON.stringify(rows, null, 2));
  else console.table(rows);
  if (gate) {
    const target = rows.find(r => r.stage === args[1]);
    console.log(target.stage + ': ' + (target.compatible ? 'PASS' : 'FAIL'));
    if (!target.compatible) process.exitCode = 1;
  } else {
    assert.deepEqual(rows.map(r => [r.eta, r.consumer]), [
      ['pending', 'PENDING'], [null, 'TypeError'], ['pending', 'PENDING']
    ]);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main(process.argv.slice(2)).catch(error => { console.error(error); process.exitCode = 2; });
}
