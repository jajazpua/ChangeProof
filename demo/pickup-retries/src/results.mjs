import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

// Never silently fall back to an older passing run after a failed attempt.
export function resultDirectory(explicit) {
  if (explicit) return resolve(explicit);
  const last = readdirSync('results', { withFileTypes:true })
    .filter(e => e.isDirectory() && /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/.test(e.name))
    .map(e => e.name).sort().at(-1);
  if (!last) throw new Error('No run available. Run npm test first.');
  return resolve('results',last);
}
