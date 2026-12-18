// zip.test.mjs — the app's .zip writer (app/scanner/zip.js), which puts a piece's photos and its PDF in one
// file when testing. Made-up bytes only.  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { zipOf, crc32 } from '../../app/scanner/zip.js';

const bytesOf = (length, seed) => Uint8Array.from({ length }, (_, i) => (i * 31 + seed * 17 + (i >> 8)) & 0xff);

// Reads a .zip the way an unpacking program does: the closing record, then the list, then each file.
function unpack(zip) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength), decoder = new TextDecoder();
  const end = zip.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50, 'the closing record is the last 22 bytes');
  const count = view.getUint16(end + 10, true), listSize = view.getUint32(end + 12, true); let at = view.getUint32(end + 16, true);
  assert.equal(at + listSize, end, 'the list ends where the closing record begins');
  const files = [];
  for (let n = 0; n < count; n++) {
    assert.equal(view.getUint32(at, true), 0x02014b50);
    const crc = view.getUint32(at + 16, true), size = view.getUint32(at + 24, true), nameLength = view.getUint16(at + 28, true), offset = view.getUint32(at + 42, true);
    const name = decoder.decode(zip.subarray(at + 46, at + 46 + nameLength));
    assert.equal(view.getUint32(offset, true), 0x04034b50, `${name}: its heading is where the list says`);
    assert.equal(view.getUint32(offset + 14, true), crc); assert.equal(view.getUint32(offset + 18, true), size);
    const headingName = view.getUint16(offset + 26, true), start = offset + 30 + headingName + view.getUint16(offset + 28, true);
    files.push({ name, crc, bytes: zip.subarray(start, start + size) });
    at += 46 + nameLength;
  }
  return files;
}

test('the check number is the one every .zip program uses', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const bytes = bytesOf(5000, 3);
  assert.equal(crc32(bytes), zlib.crc32(bytes));
  assert.equal(crc32(new Uint8Array(0)), 0);
});

test('what goes in comes out: names, order, every byte, and the check numbers', () => {
  const files = [
    { name: 'When I Get My Name in Lights photo 1.jpg', bytes: bytesOf(70000, 1) },
    { name: 'When I Get My Name in Lights photo 2.jpg', bytes: bytesOf(1234, 2) },
    { name: 'Für Elise – Beethoven.pdf', bytes: bytesOf(40000, 3) },
    { name: 'empty.txt', bytes: new Uint8Array(0) },
  ];
  const unpacked = unpack(zipOf(files, new Date(2026, 11, 18, 3, 30, 10)));
  assert.deepEqual(unpacked.map(file => file.name), files.map(file => file.name));
  unpacked.forEach((file, i) => { assert.deepEqual(file.bytes, files[i].bytes, file.name); assert.equal(file.crc, zlib.crc32(files[i].bytes)); });
});

test('two files of one name do not hide each other, and a name cannot leave its folder', () => {
  const names = unpack(zipOf([{ name: 'page.jpg', bytes: bytesOf(10, 1) }, { name: 'page.jpg', bytes: bytesOf(10, 2) }, { name: 'Page.JPG', bytes: bytesOf(10, 3) }, { name: '../up/there.jpg', bytes: bytesOf(10, 4) }])).map(file => file.name);
  assert.equal(new Set(names.map(name => name.toLowerCase())).size, 4, names.join(' | '));
  assert.ok(names.every(name => !/[\\/]/.test(name)), names.join(' | '));
});

test('a real unpacking program agrees (where one is at hand)', (t) => {
  let python = null;
  for (const name of ['python3', 'python']) { try { execFileSync(name, ['--version'], { stdio: 'ignore' }); python = name; break; } catch { /* not here */ } }
  if (!python) { t.skip('no Python on this computer'); return; }
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-test-')), file = path.join(folder, 'test.zip');
  const files = [{ name: 'photo 1.jpg', bytes: bytesOf(30000, 5) }, { name: 'Für Elise.pdf', bytes: bytesOf(9000, 6) }];
  fs.writeFileSync(file, zipOf(files));
  const said = execFileSync(python, ['-c', 'import sys, zipfile, json\nz = zipfile.ZipFile(sys.argv[1])\nprint(json.dumps({"bad": z.testzip(), "files": [[i.filename, i.file_size] for i in z.infolist()]}))', file], { encoding: 'utf8' });
  fs.rmSync(folder, { recursive: true });
  assert.deepEqual(JSON.parse(said), { bad: null, files: files.map(f => [f.name, f.bytes.length]) });
});
