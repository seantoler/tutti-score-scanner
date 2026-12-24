// tools/iphone-test.mjs — uses the iPhone and iPad app on a pretend iPhone or iPad (a Mac only).
//
//   node tools/iphone-test.mjs iPhone start        starts the device and leaves it starting (it takes some minutes)
//   node tools/iphone-test.mjs iPhone <a photo for its photo library and its pretend camera> <folder for pictures of the screens>
//                              (or iPad)
//
// GitHub runs it on every pull request (.github/workflows/ios-build.yml), after the app and its test are built into
// ios/App/build. What the test does is in ios/App/AppTests/ScannerTest.swift.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';

const [kind, photo, pictures] = process.argv.slice(2);
const run = (command, ...words) => execFileSync(command, words, { encoding: 'utf8', maxBuffer: 1e9 });

// The newest plain iPhone or iPad among the Mac's pretend devices, on its newest iOS.
const { devices } = JSON.parse(run('xcrun', 'simctl', 'list', 'devices', 'available', '-j'));
const newest = Object.keys(devices).filter((name) => name.includes('.iOS-') && devices[name].length > 0)
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).pop();
const pick = (pattern) => devices[newest].filter((device) => pattern.test(device.name))
  .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })).pop();
const device = kind === 'iPad' ? pick(/^iPad \(/) : pick(/^iPhone \d+$/);

if (photo === 'start') {
  run('xcrun', 'simctl', 'boot', device.udid);
  process.exit(0);
}

console.log(`${device.name}, ${newest.split('.').pop()}`);
run('xcrun', 'simctl', 'bootstatus', device.udid, '-b');
run('xcrun', 'simctl', 'addmedia', device.udid, photo);
const result = path.resolve('test.xcresult');
const test = spawnSync('xcodebuild', ['test-without-building', '-project', 'ios/App/App.xcodeproj', '-scheme', 'App',
  '-derivedDataPath', 'ios/App/build', '-destination', `id=${device.udid}`, '-resultBundlePath', result, '-only-testing:AppTests/ScannerTest/testTheCameraFollowsThePageAndKeepsEveryPhoto'],
// (xcodebuild hands what is called TEST_RUNNER_… on to the test: the picture that the pretend camera films)
{ encoding: 'utf8', maxBuffer: 1e9, env: { ...process.env, TEST_RUNNER_PRETEND_CAMERA: path.resolve(photo) } });
const said = `${test.stdout}${test.stderr}`;
console.log(test.status === 0 ? said.split('\n').filter((line) => /^(FOUND|MEASURED)/.test(line)).join('\n') : said.slice(-30000));
console.log(test.status === 0 ? `✓ ${kind}` : `✗ ${kind}`);

// The pictures out of the test's result, under the names the test gave them.
mkdirSync(pictures, { recursive: true });
run('xcrun', 'xcresulttool', 'export', 'attachments', '--path', result, '--output-path', pictures);
for (const entry of JSON.parse(readFileSync(path.join(pictures, 'manifest.json'), 'utf8'))) {
  for (const { exportedFileName, suggestedHumanReadableName } of entry.attachments) {
    const name = suggestedHumanReadableName.replace(/_\d+_[0-9A-F-]+(?=\.\w+$)/, '').replace(/["<>|*?:]/g, '');
    if (name.endsWith('.png')) renameSync(path.join(pictures, exportedFileName), path.join(pictures, name));
    else rmSync(path.join(pictures, exportedFileName));   // (its own notes on each touch)
  }
}
process.exit(test.status === 0 ? 0 : 1);
