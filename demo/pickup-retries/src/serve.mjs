import { startMock } from './fixture.mjs';

const mode = process.argv[2] || 'reference';
const server = await startMock(mode, 18765);
console.log('ChangeProof local pickup fixture (' + mode + '): http://127.0.0.1:' + server.port);
console.log('Press Ctrl+C to stop and discard all synthetic data.');
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close());
}
