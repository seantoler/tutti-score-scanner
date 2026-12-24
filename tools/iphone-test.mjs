// tools/iphone-test.mjs — uses the iPhone and iPad app on a pretend iPhone, then on a pretend iPad (a Mac only).
//
//   node tools/iphone-test.mjs start        starts both devices and leaves them starting (it takes some minutes)
//   node tools/iphone-test.mjs <a photo to put in the photo library> <folder for pictures of the screens>
//
// GitHub runs it on every pull request (.github/workflows/ios-build.yml), after the app and its test are built into
// ios/App/build. What the test does is in ios/App/AppTests/ScannerTest.swift.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, renameSync } from 'node:fs';
import path from 'node:path';

const [photo, pictures] = process.argv.slice(2);
const run = (command, ...words) => execFileSync(command, words, { encoding: 'utf8', maxBuffer: 1e9 });

// The newest plain iPhone and iPad among the Mac's pretend devices, on its newest iOS.
const { devices } = JSON.parse(run('xcrun', 'simctl', 'list', 'devices', 'available', '-j'));
const newest = Object.keys(devices).filter((name) => name.includes('.iOS-') && devices[name].length > 0)
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).pop();
const pick = (pattern) => devices[newest].filter((device) => pattern.test(device.name))
  .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })).pop();
const chosen = [pick(/^iPhone \d+$/), pick(/^iPad \(/) || pick(/^iPad/)];

if (photo === 'start') {
  for (const device of chosen) run('xcrun', 'simctl', 'boot', device.udid);
  process.exit(0);
}

let failed = 0;
for (const device of chosen) {
  const kind = device.name.startsWith('iPad') ? 'iPad' : 'iPhone';
  console.log(`\n--- ${device.name}, ${newest.split('.').pop()} ---`);
  run('xcrun', 'simctl', 'bootstatus', device.udid, '-b');
  run('xcrun', 'simctl', 'addmedia', device.udid, photo);
  const result = path.resolve(`${kind}.xcresult`);
  const test = spawnSync('xcodebuild', ['test-without-building', '-project', 'ios/App/App.xcodeproj', '-scheme', 'App',
    '-derivedDataPath', 'ios/App/build', '-destination', `id=${device.udid}`, '-resultBundlePath', result], { encoding: 'utf8', maxBuffer: 1e9 });
  const said = `${test.stdout}${test.stderr}`;
  console.log(test.status === 0 ? `✓ ${kind}` : `✗ ${kind}`);
  console.log(test.status === 0 ? said.split('\n').filter((line) => /^(FOUND|MEASURED|PHOTOS)/.test(line)).join('\n') : said.slice(-30000));
  if (test.status !== 0) failed += 1;

  // The pictures out of the test's result, under the names the test gave them.
  const folder = path.join(pictures, kind);
  mkdirSync(folder, { recursive: true });
  run('xcrun', 'xcresulttool', 'export', 'attachments', '--path', result, '--output-path', folder);
  for (const entry of JSON.parse(readFileSync(path.join(folder, 'manifest.json'), 'utf8'))) {
    for (const { exportedFileName, suggestedHumanReadableName } of entry.attachments) {
      renameSync(path.join(folder, exportedFileName), path.join(folder, suggestedHumanReadableName.replace(/_\d+_[0-9A-F-]+(?=\.\w+$)/, '').replace(/["<>|*?:]/g, '')));
    }
  }
  console.log(readdirSync(folder).join('\n'));
  run('xcrun', 'simctl', 'shutdown', device.udid);
}
process.exit(failed ? 1 : 0);
