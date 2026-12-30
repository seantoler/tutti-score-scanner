// test-files-link.test.mjs: the address "Send test files" sends to is never in the public code (app/js/test-files-link.js); it is a
// GitHub secret, written only into the native apps as they are built (tools/build-native.mjs).  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEST_FILES_LINK } from '../../app/js/test-files-link.js';

test('the upload page’s address is not in the code', () => {
  assert.equal(TEST_FILES_LINK, '');
});
