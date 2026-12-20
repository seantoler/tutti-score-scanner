// Tests for the choices the scanner keeps between visits (app/scanner/remembered.js), with a stand-in host
// that keeps files in memory. Run with:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recall, remember } from '../../app/scanner/remembered.js';

function standInHost() {
  const files = new Map();
  return { kept: files, files: { async get(key) { return files.get(key) || null; }, async put(key, blob) { files.set(key, blob); }, async remove(key) { files.delete(key); } } };
}

test('a choice not made yet comes back as what the caller says it should be', async () => {
  assert.equal(await recall(standInHost(), 'cameraAuto', true), true);
});

test('a choice that was kept comes back, also false, and other choices stay beside it', async () => {
  const host = standInHost();
  await remember(host, 'cameraAuto', false);
  await remember(host, 'pagesKind', 'bw');
  assert.equal(await recall(host, 'cameraAuto', true), false);
  assert.equal(await recall(host, 'pagesKind', 'gray'), 'bw');
  assert.equal(host.kept.size, 1, 'one small file holds them all');
});

test('two choices changed at once are both kept', async () => {
  const host = standInHost();
  await Promise.all([remember(host, 'a', 1), remember(host, 'b', 2)]);
  assert.equal(await recall(host, 'a', 0), 1); assert.equal(await recall(host, 'b', 0), 2);
});

test('a file that cannot be read, or a host that fails, never stops the app', async () => {
  const host = standInHost();
  host.kept.set('scanner-choices', new Blob(['not json']));
  assert.equal(await recall(host, 'cameraAuto', true), true);
  const broken = { files: { async get() { throw new Error('no storage'); }, async put() { throw new Error('no storage'); } } };
  assert.equal(await recall(broken, 'cameraAuto', true), true);
  await remember(broken, 'cameraAuto', false); // (does not throw)
});
