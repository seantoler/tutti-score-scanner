// Tests for the cleaning worker's model loading (app/scanner/cleaning-worker.js): a load that fails is tried
// again with the next photo, up to three times in all (audit A3). No model is run: the stand-in for the
// browser's fetch answers "not found", so the worker never gets as far as starting the model. Run with:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

test('a model that fails to load is tried again, three times at most', async () => {
  let asked = 0;
  const answers = [];
  globalThis.self = { navigator: { userAgent: 'test', hardwareConcurrency: 1 }, crossOriginIsolated: false };
  globalThis.postMessage = (message) => answers.push(message);
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { asked += 1; return { ok: false }; };
  try {
    await import('../../app/scanner/cleaning-worker.js');
    for (let job = 1; job <= 5; job++) {
      globalThis.self.onmessage({ data: { type: 'warm', job } });
      await wait(5);
    }
    assert.equal(answers.filter((message) => message.type === 'warmed').length, 5, 'every ask is answered');
    assert.ok(answers.every((message) => message.usedModel === false), 'without the model each time');
    assert.equal(asked, 3, 'the model file was asked for three times, then no more');
  } finally {
    globalThis.fetch = realFetch;
    delete globalThis.self; delete globalThis.postMessage;
  }
});
