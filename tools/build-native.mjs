// tools/build-native.mjs — puts the web app together for the native apps (npm run android, npm run ios).
//
// The web app is the app/ folder, but it also loads the engine from ../engine/src/. Capacitor
// serves one folder as the app's whole site, so this copies both into native-www/ the way
// GitHub Pages sees them (app/ and engine/src/ side by side) with a front door that goes to
// app/, as the site's own index.html does. Nothing else is changed in the copies.
//
// One file is not a plain copy: app/js/test-files-link.js gets the upload page's address for "Send test files" from the
// environment (TEST_FILES_LINK, a secret on GitHub), which the public code doesn't have.
//
// native-www/ is made fresh each time and is git-ignored. Then `npx cap sync android` (or `ios`)
// copies it into the Android (or Apple) project.

import { cp, mkdir, rm, writeFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.join(root, 'native-www');

await rm(out, { recursive: true, force: true });
await mkdir(path.join(out, 'engine'), { recursive: true });
await cp(path.join(root, 'app'), path.join(out, 'app'), { recursive: true });
await cp(path.join(root, 'engine', 'src'), path.join(out, 'engine', 'src'), { recursive: true });
// The address names app/index.html in full: inside a native app, Capacitor answers any address
// without a file name (such as app/) with this front door again, so app/ alone went nowhere.
await writeFile(path.join(out, 'index.html'), `<!doctype html>
<!-- The native app's front door: the app lives in app/index.html. -->
<html lang="en"><head><meta charset="utf-8"><title>Tutti Score Scanner</title>
<script>location.replace('app/index.html' + location.hash);</script>
<meta http-equiv="refresh" content="0; url=app/index.html"></head>
<body><p><a href="app/index.html">Open Tutti Score Scanner</a></p></body></html>
`);

const link = (process.env.TEST_FILES_LINK || '').trim();
if (link) {
  // (said without the address: this is read in GitHub's logs, by anyone)
  if (!URL.canParse(link) || !['https:', 'data:'].includes(new URL(link).protocol)) throw new Error('TEST_FILES_LINK is not an https address.');
  await writeFile(path.join(out, 'app', 'js', 'test-files-link.js'), `// (written by tools/build-native.mjs)\nexport const TEST_FILES_LINK = ${JSON.stringify(link)};\n`);
}
console.log(link ? '“Send test files” has its upload page.' : 'TEST_FILES_LINK isn’t set: the Export menu offers “Save photos and PDF together” instead of “Send test files”.');

try {
  await access(path.join(out, 'app', 'models', 'flattener-dewarp.onnx'));
} catch {
  console.warn('Warning: app/models/flattener-dewarp.onnx is missing; the app will clean pages without the model step.');
}
console.log('Made native-www/ (app/ and engine/src/) for the native apps.');
