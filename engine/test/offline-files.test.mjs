// offline-files.test.mjs: every file the cleaning worker needs is on the service worker's list of files kept at once, so that the
// web app can clean a photo offline after a single visit (app/service-worker.js).  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const APP = new URL('../../app/', import.meta.url);

// The file and all that it imports, and what those import, as addresses.
function neededBy(file, found = new Set()) {
  if (found.has(file.href)) return found;
  found.add(file.href);
  for (const [, address] of readFileSync(file, 'utf8').matchAll(/^(?:import|export)\b[^;]*?from '(\.[^']+)'/gm)) neededBy(new URL(address, file), found);
  return found;
}

test('the files of the cleaning worker and the engine are all kept for offline use', () => {
  const list = readFileSync(new URL('service-worker.js', APP), 'utf8').match(/KEEP_AT_ONCE = \[([^\]]*)\]/)[1];
  const kept = new Set([...list.matchAll(/'([^']+)'/g)].map(([, address]) => new URL(address, APP).href));
  const needed = neededBy(new URL('scanner/cleaning-worker.js', APP));
  assert.ok(needed.size > 25, `only ${needed.size} files were found`);
  assert.deepEqual([...needed].filter((file) => !kept.has(file)), []);
});
