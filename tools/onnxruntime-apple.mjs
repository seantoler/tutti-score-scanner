// tools/onnxruntime-apple.mjs — fetches ONNX Runtime for the iPhone and iPad app: what runs the page-corner model there.
//
//   node tools/onnxruntime-apple.mjs        puts ios/App/onnxruntime.xcframework in place (git-ignored)
//
// It is Microsoft's own file, from Microsoft's package on NuGet (139 MB, signed by Microsoft Corporation: checked with
// `dotnet nuget verify` on Dec 24, 2026), the same version as the Android app's (android/variables.gradle). Its Swift package
// and its place on GitHub were taken down in November 2026; copies by others exist, and none of them is used here. The
// file must be exactly the one that was checked, by its fingerprint below. This is only for building the app: the app
// itself fetches nothing.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const VERSION = '1.28.0';
const FINGERPRINT = '769d1d3ea8ab6cd69f737c9dd4d4462aa4ad0ccfa106eaf506efc40d7bead5db';   // SHA-256
const ADDRESS = `https://api.nuget.org/v3-flatcontainer/microsoft.ml.onnxruntime/${VERSION}/microsoft.ml.onnxruntime.${VERSION}.nupkg`;

const root = path.resolve(import.meta.dirname, '..');
const place = path.join(root, 'ios/App/onnxruntime.xcframework');
const plist = path.join(place, 'ios-arm64/onnxruntime.framework/Info.plist');

const android = readFileSync(path.join(root, 'android/variables.gradle'), 'utf8').match(/onnxRuntimeVersion = '([^']+)'/)[1];
if (android !== VERSION) throw new Error(`The Android app uses ONNX Runtime ${android} and this one ${VERSION}: they should be the same.`);

// The whole file. A connection that breaks off is tried again, a few seconds later (Dec 25, 2026: one did, on GitHub's Mac).
async function fetched(address, tries = 4) {
  try {
    const answer = await fetch(address);
    if (!answer.ok) throw new Error(`NuGet answered ${answer.status}.`);
    return Buffer.from(await answer.arrayBuffer());
  } catch (error) {
    if (tries <= 1) throw error;
    console.log(`Trying again: ${error.message}`);
    await new Promise((resolve) => setTimeout(resolve, 5000));
    return fetched(address, tries - 1);
  }
}

if (existsSync(plist) && readFileSync(plist, 'utf8').includes(`<string>${VERSION}</string>`)) {
  console.log(`ONNX Runtime ${VERSION} is in place.`);
} else {
  const file = await fetched(ADDRESS);
  const fingerprint = createHash('sha256').update(file).digest('hex');
  if (fingerprint !== FINGERPRINT) throw new Error(`This is not the file that was checked: its fingerprint is ${fingerprint}.`);
  const room = mkdtempSync(path.join(tmpdir(), 'onnxruntime-'));
  try {
    writeFileSync(path.join(room, 'package.zip'), file);
    execFileSync('unzip', ['-q', 'package.zip', 'runtimes/ios/native/onnxruntime.xcframework.zip'], { cwd: room });
    rmSync(place, { recursive: true, force: true });
    execFileSync('unzip', ['-q', path.join(room, 'runtimes/ios/native/onnxruntime.xcframework.zip'), '-d', path.dirname(place)]);
  } finally {
    rmSync(room, { recursive: true, force: true });
  }
  console.log(`ONNX Runtime ${VERSION} is now in ${path.relative(root, place)}.`);
}
