import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { startMock } from '../src/fixture.mjs';

const create = '/v1/pickups';
const release = create + '/P1/release';
const audit = '/v1/audit';
const order = { slot: 'AM', units: 2 };
const first = { id: 'P1', ...order, state: 'held' };
const released = { ...first, state: 'released' };
const empty = { bookings: [], heldUnits: 0, events: [] };
const held = { bookings: [first], heldUnits: 2, events: ['held:P1'] };
const done = { bookings: [released], heldUnits: 0, events: ['held:P1', 'released:P1'] };

async function fixture(t, mode) {
  const app = await startMock(mode);
  t.after(() => app.close());
  const run = randomUUID();
  return async function send(path = create, options = {}) {
    const { id = run, tick = 0, key = 'sample', fault, input = path === create ? order : {} } = options;
    const headers = { 'X-Lab-Run': id, 'X-Lab-Tick': String(tick) };
    const init = { headers, redirect: 'error' };
    if (path !== audit) {
      init.method = 'POST';
      headers['Content-Type'] = 'application/json';
      if (key !== null) headers['Idempotency-Key'] = key;
      if (fault) headers['X-Lab-Fault'] = fault;
      init.body = options.raw ?? JSON.stringify(input);
    }
    const response = await fetch('http://127.0.0.1:' + app.port + path, init);
    assert.match(response.headers.get('content-type'), /^application\/json\b/i);
    return [
      response.status, await response.json(),
      response.headers.get('x-replayed'), response.headers.get('retry-after')
    ];
  };
}

const failure = (code, reason, delay = null) => [code, { error: reason }, null, delay];
const journal = value => [200, value, null, null];

test('Partitions have independent clocks, booking numbers and bindings', async t => {
  const send = await fixture(t);
  const other = randomUUID();
  assert.deepEqual(await send(create, { tick: 10 }), [201, first, 'false', null]);
  assert.deepEqual(await send(audit, { id: other }), journal(empty));
  assert.deepEqual(await send(create, { id: other }), [201, first, 'false', null]);
  assert.deepEqual(await send(audit, { id: 'bad' }), failure(400, 'invalid_run'));
  for (const tick of [-1, 'abc', 0.5, 9, '']) {
    assert.deepEqual(await send(audit, { tick }), failure(400, 'invalid_tick'));
  }
  assert.deepEqual(await send(audit, { tick: 10 }), journal(held));
});

test('Invalid input and missing keys do not consume a key or change the ledger', async t => {
  const send = await fixture(t);
  for (const key of [null, '']) {
    assert.deepEqual(await send(create, { key }), failure(400, 'key_required'));
  }
  for (const input of [null, [], {}, { ...order, extra: 1 }, { ...order, slot: 'NO' },
    ...[0, 6, 1.5, '2', true].map(units => ({ ...order, units }))]) {
    assert.deepEqual(await send(create, { input }), failure(422, 'invalid_input'));
  }
  assert.deepEqual(await send(create, { raw: '{' }), failure(422, 'invalid_input'));
  assert.deepEqual(await send(audit), journal(empty));
  assert.deepEqual(await send(), [201, first, 'false', null]);
});

test('Replay normalizes input order and rejects a change without replacing the original', async t => {
  const send = await fixture(t);
  await send();
  for (const input of [{ ...order, units: 3 }, { ...order, slot: 'PM' }]) {
    assert.deepEqual(await send(create, { input }), failure(409, 'key_reused'));
  }
  assert.deepEqual(await send(create, { input: { units: 2, slot: 'AM' } }), [201, first, 'true', null]);
  assert.deepEqual(await send(audit), journal(held));
});

test('Release and create bindings retain distinct snapshots through a late retry', async t => {
  const send = await fixture(t);
  assert.deepEqual(await send(release), failure(404, 'not_found'));
  await send();
  assert.deepEqual(await send(release, { input: order }), failure(422, 'invalid_input'));
  assert.deepEqual(await send(release), [200, released, 'false', null]);
  assert.deepEqual(await send(release, { key: 'other' }), failure(409, 'already_released'));
  assert.deepEqual(await send(release), [200, released, 'true', null]);
  assert.deepEqual(await send(), [201, first, 'true', null]);
  assert.deepEqual(await send(audit), journal(done));
});

test('The same release key can address two different bookings', async t => {
  const send = await fixture(t);
  const second = { id: 'P2', slot: 'PM', units: 5, state: 'held' };
  await send();
  assert.deepEqual(await send(create, { key: 'second', input: { slot: 'PM', units: 5 } }),
    [201, second, 'false', null]);
  await send(release);
  assert.deepEqual(await send(create + '/P2/release'), [200, { ...second, state: 'released' }, 'false', null]);
  assert.deepEqual(await send(audit), journal({
    bookings: [released, { ...second, state: 'released' }], heldUnits: 0,
    events: ['held:P1', 'held:P2', 'released:P1', 'released:P2']
  }));
});

test('Pre-commit interruption reserves nothing. Post-commit interruption preserves the result', async t => {
  const send = await fixture(t);
  assert.deepEqual(await send(create, { fault: 'before' }), failure(503, 'try_again'));
  assert.deepEqual(await send(audit), journal(empty));
  assert.deepEqual(await send(create, { fault: 'after' }), failure(504, 'outcome_unknown'));
  assert.deepEqual(await send(audit), journal(held));
  assert.deepEqual(await send(), [201, first, 'true', null]);
  assert.deepEqual(await send(audit), journal(held));
});

test('A replay cannot extend a fixed validity window', async t => {
  const send = await fixture(t);
  await send(create, { tick: 7 });
  assert.deepEqual(await send(create, { tick: 66 }), [201, first, 'true', null]);
  assert.deepEqual(await send(create, { tick: 67 }), failure(410, 'key_expired'));
  assert.deepEqual(await send(create, { tick: 250 }), failure(410, 'key_expired'));
  assert.deepEqual(await send(audit, { tick: 250 }), journal(held));
});

test('Deferred work advertises remaining delay, then commits once on the audit read', async t => {
  const send = await fixture(t);
  assert.deepEqual(await send(create, { fault: 'defer' }), [202, { status: 'pending' }, null, null]);
  assert.deepEqual(await send(), failure(409, 'in_progress', '2'));
  assert.deepEqual(await send(create, { input: { ...order, units: 1 } }), failure(409, 'key_reused'));
  assert.deepEqual(await send(create, { tick: 1 }), failure(409, 'in_progress', '1'));
  assert.deepEqual(await send(audit, { tick: 1 }), journal(empty));
  assert.deepEqual(await send(audit, { tick: 2 }), journal(held));
  assert.deepEqual(await send(create, { tick: 2 }), [201, first, 'true', null]);
  assert.deepEqual(await send(audit, { tick: 2 }), journal(held));
});

test('A time jump cannot shift the scheduled start of the validity window', async t => {
  const send = await fixture(t);
  await send(create, { fault: 'defer', tick: 9 });
  assert.deepEqual(await send(create, { tick: 70 }), [201, first, 'true', null]);
  assert.deepEqual(await send(create, { tick: 71 }), failure(410, 'key_expired'));
  assert.deepEqual(await send(audit, { tick: 71 }), journal(held));
});

test('Two local submissions in a single turn produce one hold and one replay', async t => {
  const send = await fixture(t);
  const replies = await Promise.all([send(), send()]);
  assert.deepEqual(replies.map(r => r[2]).sort(), ['false', 'true']);
  assert.ok(replies.every(r => r[0] === 201 && r[1].id === 'P1'));
  assert.deepEqual(await send(audit), journal(held));
});

test('Control double-hold corrupts the quantity ledger while the body stays stable', async t => {
  const send = await fixture(t, 'double-hold');
  await send();
  assert.deepEqual(await send(), [201, first, 'true', null]);
  assert.deepEqual(await send(audit), journal({ ...held, heldUnits: 4 }));
});

test('Control double-event repeats only the release event', async t => {
  const send = await fixture(t, 'double-event');
  await send();
  await send(release);
  assert.deepEqual(await send(release), [200, released, 'true', null]);
  assert.deepEqual(await send(audit), journal({ ...done, events: [...done.events, 'released:P1'] }));
});

test('Control sliding-ttl incorrectly permits a replay on the original deadline', async t => {
  const send = await fixture(t, 'sliding-ttl');
  await send();
  await send(create, { tick: 59 });
  assert.deepEqual(await send(create, { tick: 60 }), [201, first, 'true', null]);
});

test('Control lost-binding duplicates a committed booking after a lost acknowledgement', async t => {
  const send = await fixture(t, 'lost-binding');
  await send(create, { fault: 'after' });
  const second = { ...first, id: 'P2' };
  assert.deepEqual(await send(), [201, second, 'false', null]);
  assert.deepEqual(await send(audit), journal({
    bookings: [first, second], heldUnits: 4, events: ['held:P1', 'held:P2']
  }));
});

test('Invalid fixture mode is rejected before listening', async () => {
  await assert.rejects(startMock('unknown'), /Unknown mock mode/);
});
