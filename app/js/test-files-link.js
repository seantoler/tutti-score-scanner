// test-files-link.js — where "Send test files" sends to (Dec 30, 2026): the address of Sean's upload page.
//
// It is empty here, in the public code, and on the website, on purpose: with the address in the open, anyone could fill the
// folder behind it. tools/build-native.mjs writes the real one into the Android and the iPhone and iPad app as they are
// built, from GitHub's secret TEST_FILES_LINK (docs/ANDROID.md, "Send test files").
// While it is empty, the Export menu offers "Save photos and PDF together" instead.

export const TEST_FILES_LINK = '';
