// tools/iphone-test.mjs — uses the iPhone and iPad app on a pretend iPhone or iPad (a Mac only).
//
//   node tools/iphone-test.mjs iPhone start        starts the device and leaves it starting (it takes some minutes)
//   node tools/iphone-test.mjs iPhone <a photo for its photo library and its pretend camera> <a photo of an open book> <folder for pictures of the screens>
//                              (or iPad)
//
// GitHub runs it on every pull request (.github/workflows/ios-build.yml), after the app and its test are built into
// ios/App/build. What the test does is in ios/App/AppTests/ScannerTest.swift.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';

const [kind, photo, book, pictures] = process.argv.slice(2);
const run = (command, ...words) => execFileSync(command, words, { encoding: 'utf8', maxBuffer: 1e9 });

// The newest plain iPhone or iPad among the Mac's pretend devices, on the newest iOS that has one.
const { devices } = JSON.parse(run('xcrun', 'simctl', 'list', 'devices', 'available', '-j'));
const systems = Object.keys(devices).filter((name) => name.includes('.iOS-'))
  .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
const plain = kind === 'iPad' ? /^iPad \(/ : /^iPhone \d+$/;
const pick = (system) => devices[system].filter((device) => plain.test(device.name))
  .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })).pop();
const newest = systems.find(pick);
if (!newest) {
  console.log(`This Mac has no plain ${kind}. It has:`);
  for (const system of Object.keys(devices)) console.log(`  ${system}: ${devices[system].map((device) => device.name).join(', ') || 'nothing'}`);
  process.exit(1);
}
const device = pick(newest);

if (photo === 'start') {
  run('xcrun', 'simctl', 'boot', device.udid);
  process.exit(0);
}

console.log(`${device.name}, ${newest.split('.').pop()}`);
run('xcrun', 'simctl', 'bootstatus', device.udid, '-b');
run('xcrun', 'simctl', 'addmedia', device.udid, photo);
const result = path.resolve('test.xcresult');
const test = spawnSync('xcodebuild', ['test-without-building', '-project', 'ios/App/App.xcodeproj', '-scheme', 'App',
  '-derivedDataPath', 'ios/App/build', '-destination', `id=${device.udid}`, '-resultBundlePath', result],
// (xcodebuild hands what is called TEST_RUNNER_… on to the test: the pictures that the pretend camera films)
{ encoding: 'utf8', maxBuffer: 1e9, env: { ...process.env, TEST_RUNNER_PRETEND_CAMERA: path.resolve(photo), TEST_RUNNER_PRETEND_BOOK: path.resolve(book) } });
const said = `${test.stdout}${test.stderr}`;
console.log(test.status === 0 ? said.split('\n').filter((line) => /^(FOUND|MEASURED)/.test(line)).join('\n') : said.slice(-30000));

// The flattening model must have been run by the device itself (FlattenerPlugin.swift says so in the system's log): when it
// can't be, the web view does it, several times slower, and the page still comes out right.
const log = run('xcrun', 'simctl', 'spawn', device.udid, 'log', 'show', '--last', '1h', '--style', 'compact', '--predicate', 'category == "flattener"');
const flattened = log.split('\n').filter((line) => /flattening model|Flattened a page/i.test(line));
console.log(flattened.slice(-12).join('\n') || 'The flattening model was not run by the device itself.');
// Why a test failed, once more at the end: the long log above is cut short, and has lost it before (Dec 29, 2026).
for (const line of said.split('\n')) if (/\.swift:\d+: error: /.test(line) || (test.status !== 0 && line.startsWith('MEASURED'))) console.log(line.replace(/^\S*\//, ''));
const passed = test.status === 0 && flattened.some((line) => line.includes('Flattened a page'));
console.log(passed ? `✓ ${kind}` : `✗ ${kind}`);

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
process.exit(passed ? 0 : 1);
