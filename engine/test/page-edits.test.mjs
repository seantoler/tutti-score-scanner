// page-edits.test.mjs — Edit page from page to page: which one the arrows go to, and what the questions say (app/scanner/page-edits.js).  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanAgainWords, discardWords, nextToEdit } from '../../app/scanner/page-edits.js';

const waits = (page) => page === 'waits';

test('the arrows go to the nearest page that can be edited, passing over those still waiting', () => {
  const pages = ['clean', 'waits', 'waits', 'clean', 'clean', 'waits'];
  assert.equal(nextToEdit(pages, 1, 1, waits), 4);
  assert.equal(nextToEdit(pages, 4, 1, waits), 5);
  assert.equal(nextToEdit(pages, 4, -1, waits), 1);
  assert.equal(nextToEdit(pages, 1, -1, waits), 0, 'nothing before the first page');
  assert.equal(nextToEdit(pages, 5, 1, waits), 0, 'only waiting pages are left');
});

test('the question before changes are thrown away says which pages they are on', () => {
  assert.equal(discardWords([3], 3), 'Discard your changes to this page?');
  assert.equal(discardWords([3], 5), 'Discard your changes to page 3?');
  assert.equal(discardWords([1, 3, 9], 3), 'Discard your changes to 3 pages?');
});

test('the question before pages are cleaned again names those where something was erased', () => {
  assert.deepEqual(cleanAgainWords([2], 2), { title: 'Clean the page again?', text: 'Anything you erased on this page will come back.' });
  assert.deepEqual(cleanAgainWords([2], 4), { title: 'Clean page 2 again?', text: 'Anything you erased on page 2 will come back.' });
  assert.deepEqual(cleanAgainWords([2, 5, 9], 4), { title: 'Clean 3 pages again?', text: 'Anything you erased on pages 2, 5 and 9 will come back.' });
});
