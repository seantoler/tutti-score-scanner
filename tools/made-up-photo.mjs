// tools/made-up-photo.mjs — writes a made-up photo of a sheet of staves as a .png, for trying the app where a real
// photo can't be used (the iPhone and iPad test on GitHub: .github/workflows/ios-build.yml).
//
//   node tools/made-up-photo.mjs photo.png        one page
//   node tools/made-up-photo.mjs book.png book    an open book, both its pages, as a phone held with its top to the left films
//                                                 it: the book lies on its side in the picture
//
// Real photos are copyrighted music and never go on GitHub; this is the page the engine's own tests draw.

import { writeFile } from 'node:fs/promises';
import { crc32, deflateSync } from 'node:zlib';
import { fakePhoto, turnClockwise } from '../engine/test/fake-music.mjs';

// An open book on a dark table: two pages cut from made-up photos of one page, and the shadow where they meet.
function openBook() {
  const width = 4272, height = 3204, pageWide = 1720, pageHigh = 2450, tall = Math.round(pageHigh / 0.88), wide = Math.round(pageWide / 0.8);
  const rgba = new Uint8Array(width * height * 4).fill(255), left = width / 2 - pageWide, top = (height - pageHigh) / 2;
  for (let at = 0; at < rgba.length; at += 4) rgba[at] = rgba[at + 1] = rgba[at + 2] = 60;
  for (const [side, staves] of [[0, 8], [1, 7]]) {
    const page = fakePhoto({ width: wide, height: tall, staves, shading: 0.05 });
    const fromX = Math.round(wide * 0.1), fromY = Math.round(tall * 0.06);
    for (let y = 0; y < pageHigh; y += 1) for (let x = 0; x < pageWide; x += 1) {
      const from = 4 * ((fromY + y) * wide + fromX + x), across = left + side * pageWide + x, to = 4 * ((top + y) * width + across);
      const light = 1 - 0.35 * Math.exp(-(((across - width / 2) / 30) ** 2));
      for (let color = 0; color < 3; color += 1) rgba[to + color] = page.rgba[from + color] * light;
    }
  }
  return turnClockwise({ rgba, width, height });
}

// (tilted no more than this: its lines, thinner than print, break into steps, and at 0.01 the page was taken for two)
const { rgba, width, height } = process.argv[3] === 'book' ? openBook() : fakePhoto({ staves: 10, tilt: 0.005 });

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
