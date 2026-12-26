// Local simulation only. No scenario IDs, external APIs, persistence or message delivery.
import { createServer } from 'node:http';
import { once } from 'node:events';

const modes = new Set(['reference', 'double-hold', 'double-event', 'sliding-ttl', 'lost-binding']);
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const createPath = '/v1/pickups';
const releasePath = /^\/v1\/pickups\/(P[1-9]\d*)\/release$/;
const error = (code, reason, headers) => ({ code, body: { error: reason }, headers });
const success = (record, replay) => ({
  code: record.code,
  body: record.snapshot,
  headers: { 'X-Replayed': String(replay) }
});

function newRun() {
  return {
    tick: 0, bookings: new Map(), deltas: [], events: [],
    committed: new Map(), pending: new Map()
  };
}

function commit(run, scope, input, at, target) {
  const id = target || 'P' + (run.bookings.size + 1);
  // Replace the working entry on release, retaining the original response snapshot.
  const snapshot = Object.freeze(target
    ? { ...run.bookings.get(id), state: 'released' }
    : { id, slot: input.slot, units: input.units, state: 'held' });
  run.bookings.set(id, snapshot);
  run.deltas.push(target ? -snapshot.units : snapshot.units);
  run.events.push(snapshot.state + ':' + id);
  const record = { at, input, snapshot, code: target ? 200 : 201 };
  run.committed.set(scope, record);
  return record;
}

function advance(run, tick) {
  run.tick = tick;
  // Virtual time is deterministic even if no request arrived at the exact due tick.
  for (const [scope, work] of run.pending) {
    if (tick >= work.due) {
      commit(run, scope, work.input, work.due);
      run.pending.delete(scope);
    }
  }
}

function validInput(input, target) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  if (target) return Object.keys(input).length === 0;
  return Object.keys(input).length === 2 && ['AM', 'PM'].includes(input.slot)
    && Number.isInteger(input.units) && input.units >= 1 && input.units <= 5;
}

function dispatch(runs, mode, { method, url, headers }, raw) {
  const runId = headers['x-lab-run'];
  const time = headers['x-lab-tick'];
  if (!uuid.test(runId)) return error(400, 'invalid_run');
  if (!/^\d+$/.test(time) || !Number.isSafeInteger(Number(time) + 2)) {
    return error(400, 'invalid_tick');
  }
  const run = runs.get(runId) || newRun();
  if (Number(time) < run.tick) return error(400, 'invalid_tick');
  runs.set(runId, run);
  advance(run, Number(time));

  if (method === 'GET' && url === '/v1/audit') {
    return { code: 200, body: {
      bookings: Array.from(run.bookings.values()),
      heldUnits: run.deltas.reduce((sum, amount) => sum + amount, 0),
      events: run.events
    } };
  }
  const target = releasePath.exec(url)?.[1];
  if (method !== 'POST' || (url !== createPath && !target)) return error(404, 'not_found');
  const key = headers['idempotency-key']?.trim();
  if (!key) return error(400, 'key_required');
  let input;
  try { input = JSON.parse(raw); }
  catch { return error(422, 'invalid_input'); }
  if (!validInput(input, target)) return error(422, 'invalid_input');

  const scope = JSON.stringify([url, key]);
  const record = run.committed.get(scope);
  const pending = run.pending.get(scope);
  if (record && run.tick - record.at >= 60) return error(410, 'key_expired');
  const prior = record || pending;
  if (prior && (prior.input.slot !== input.slot || prior.input.units !== input.units)) {
    return error(409, 'key_reused');
  }
  if (pending) return error(409, 'in_progress', { 'Retry-After': String(pending.due - run.tick) });
  if (record) {
    // Intentional local negative controls. Response content can hide a second side effect.
    const { id, units } = record.snapshot;
    if (mode === 'double-hold' && !target && run.bookings.get(id).state === 'held') {
      run.deltas.push(units);
    }
    if (mode === 'double-event' && target) run.events.push('released:' + id);
    if (mode === 'sliding-ttl') record.at = run.tick;
    return success(record, true);
  }

  if (target) {
    const booking = run.bookings.get(target);
    if (!booking) return error(404, 'not_found');
    if (booking.state === 'released') return error(409, 'already_released');
    return success(commit(run, scope, input, run.tick, target), false);
  }

  const fault = headers['x-lab-fault'];
  if (fault === 'before') return error(503, 'try_again');
  if (fault === 'defer') {
    run.pending.set(scope, { input, due: run.tick + 2 });
    return { code: 202, body: { status: 'pending' } };
  }
  const created = commit(run, scope, input, run.tick);
  if (fault === 'after') {
    if (mode === 'lost-binding') run.committed.delete(scope);
    return error(504, 'outcome_unknown');
  }
  return success(created, false);
}

function reply(response, { code, body, headers }) {
  response.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers
  });
  response.end(JSON.stringify(body));
}

export async function startMock(mode = 'reference', port = 0) {
  if (!modes.has(mode)) throw new Error('Unknown mock mode: ' + mode);
  const runs = new Map();
  const server = createServer(async (req, res) => {
    try {
      const parts = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 16384) return reply(res, error(413, 'body_too_large'));
        parts.push(chunk);
      }
      // Keep lookup and commit in the same synchronous turn of the event loop.
      reply(res, dispatch(runs, mode, req, Buffer.concat(parts).toString('utf8')));
    } catch {
      if (!res.destroyed && !res.headersSent) reply(res, error(500, 'fixture_error'));
    }
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  return {
    port: server.address().port,
    close: async () => {
      await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
      runs.clear();
    }
  };
}
