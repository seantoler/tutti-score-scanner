// tools/made-up-photo.mjs — writes a made-up photo of a sheet of staves as a .png, for trying the app where a real
// photo can't be used (the iPhone and iPad test on GitHub: .github/workflows/ios-build.yml).
//
//   node tools/made-up-photo.mjs photo.png
//
// Real photos are copyrighted music and never go on GitHub; this is the page the engine's own tests draw.

import { writeFile } from 'node:fs/promises';
import { crc32, deflateSync } from 'node:zlib';
import { fakePhoto } from '../engine/test/fake-music.mjs';

// (tilted no more than this: its lines, thinner than print, break into steps, and at 0.01 the page was taken for two)
const { rgba, width, height } = fakePhoto({ staves: 10, tilt: 0.005 });

// One part of a .png file: its length, its name, what it holds, and its check number.
function part(name, bytes) {
  const named = Buffer.concat([Buffer.from(name, 'latin1'), bytes]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(bytes.length);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(crc32(named));
  return Buffer.concat([length, named, check]);
}

const header = Buffer.alloc(13);
header.writeUInt32BE(width, 0);
header.writeUInt32BE(height, 4);
header.set([8, 6, 0, 0, 0], 8);   // 8 bits a color, red-green-blue-opacity
const rows = Buffer.alloc((width * 4 + 1) * height);   // each row starts with a 0: written as it is
for (let y = 0; y < height; y += 1) rows.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);

await writeFile(process.argv[2], Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  part('IHDR', header), part('IDAT', deflateSync(rows)), part('IEND', Buffer.alloc(0)),
]));
console.log(`Made ${process.argv[2]} (${width} x ${height}).`);
