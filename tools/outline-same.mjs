// tools/outline-same.mjs — checks that the outline's C follows the page exactly as its Java does.
//
//   node tools/outline-same.mjs                 on made-up frames (GitHub runs this: .github/workflows/engine-tests.yml)
//   node tools/outline-same.mjs frames.bin      on frames of your own, written as writeFrames below writes them
//
// The outline's code exists twice, in Java (android/app/src/main/java/…) and in C (ios/App/App/Outline/). The iPhone and iPad app
// uses the C; the Android app too, through a bridge (android/app/src/main/cpp/, QuickOutline.java), with the Java to fall back on. This gives
// the Java, the C and the C through the bridge the same frames and compares every answer of every step: the small pictures, the page's outline from the page finder's answer, the page's edges, the calmed outline, where it
// is drawn between looks, when a photo takes itself, and the two pages of an open book. Needs Java's compiler and a C compiler.

import { execFileSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, readdirSync, realpathSync, rmSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const java = path.join(root, 'android/app/src/main/java/io/github/seantoler/tuttiscorescanner');
const swift = path.join(root, 'ios/App/App/Outline');
const AS_GOOD_AS_SAME = 0.0002;   // of the picture: a twentieth of a pixel. (On one computer they are equal to the last digit.)

// --- Made-up frames ------------------------------------------------------------------------------
//
// A page with a title and staves on a table, seen by a camera that moves: it slides, turns, comes closer, leaves the picture
// on one side; its top edge curls; a hand comes in; it lies beside a facing page, the fold dark or hardly
// to be seen; it nearly reaches the picture's rim. Each scene is a clip of its own.

const SCENES = [
  { name: 'a page held still', turn: 0, move: () => ({ size: 1.38 }) },
  { name: 'a page too small for the picture', turn: 0, move: () => ({}) },
  { name: 'sliding', turn: 90, move: (t) => ({ x: 40 * Math.sin(5 * t) }) },
  { name: 'turning', turn: 180, move: (t) => ({ angle: 0.9 * t }) },
  { name: 'curled, coming closer', turn: 270, move: (t) => ({ curl: 14, size: 1.25 + 0.25 * t }) },
  { name: 'out of the picture', turn: 0, move: (t) => ({ x: 90 * t }) },
  { name: 'a hand on it', turn: 90, move: (t) => ({ hand: 60 * t, angle: 0.1, size: 1.3 }) },
  { name: 'an open book', turn: 0, move: (t) => ({ facing: true, x: -40, curl: 6, angle: 0.05 * t }) },
  { name: 'on a pale table', turn: 0, move: (t) => ({ table: 214 - 8 * t, curl: 8, x: 20 * t }) },
  { name: 'a book on a pale table, off the picture', turn: 0, move: (t) => ({ table: 205, facing: true, x: -60 - 40 * t, angle: -0.06 }) },
  { name: 'an open book in flat light', turn: 0, move: (t) => ({ facing: true, valley: 12, x: 20 + 10 * t }) },
  { name: 'the two pages of an open book', turn: 0, wide: 640, high: 480, move: (t) => ({ facing: true, x: -150 + 12 * Math.sin(4 * t), curl: 5, angle: 0.03 * t }) },
  { name: 'two pages in flat light, on a strip of mat', turn: 90, wide: 640, high: 480, move: (t) => ({ facing: true, valley: 14, x: -158 + 6 * t, size: 0.95, strip: 8 }) },
  { name: 'close to the rim of the picture', turn: 90, move: (t) => ({ x: 78 + 14 * t }) },
];
const FRAMES = 24;
const PLACES = 112;   // the page finder's answer: so many across and down

// The same "random" numbers every time.
let seed = 7;
function chance() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}

// (a chance of its own, so that the pictures stay as they were)
let otherSeed = 11;
function unevenness() {
  otherSeed = (otherSeed * 16807) % 2147483647;
  return otherSeed / 2147483647;
}

function frame(scene, n) {
  const time = n / 15;
  const { x = 0, angle = 0, size = 1, curl = 0, hand = 0, facing = false, valley = 60, table = 0, strip = 0 } = scene.move(time);
  const sideways = scene.turn === 90 || scene.turn === 270;
  const { wide = 480, high = 640 } = scene;   // upright; the camera gives it turned
  const cos = Math.cos(angle) / size;
  const sin = Math.sin(angle) / size;
  const shade = (px, py) => {
    // where on the paper this pixel looks: the page is 300 x 400, its middle at 0, 0
    const dx = px - wide / 2 - x;
    const dy = py - high / 2;
    const u = dx * cos + dy * sin;
    const v = dy * cos - dx * sin + curl * Math.cos((Math.PI * dx * cos) / 300);
    if (hand && py > high - 150 - hand && px > 120 && px < 200) return [190, 140, 120];
    const across = facing && u > 150 && u < 440;
    // (strip: a dark mat that shows this far past the page's foot, on a lighter table)
    if (strip && v > 200 + strip) return [170, 150, 60];
    if (Math.abs(v) > 200 || (Math.abs(u) > 150 && !across)) return table ? [table, table - 2, table - 6] : [70, 55, 45];
    const fold = facing ? valley * Math.exp(-(((u - 150) / 5) ** 2)) : 0;
    const title = v > -180 && v < -165 && Math.abs(u) < 70 && Math.floor(u / 5) % 2 === 0;
    const staff = v > -140 && (v + 140) % 60 < 25 && (v + 140) % 6 < 1.2 && Math.abs(u) < 130;
    const paper = (title || staff ? 50 : 225) - fold;
    return [paper, paper - 3, paper - 10];
  };
  const upright = new Uint8Array(4 * wide * high);
  for (let py = 0; py < high; py += 1) {
    for (let px = 0; px < wide; px += 1) {
      const grain = 6 * (chance() - 0.5);
      const color = shade(px, py);
      const at = 4 * (py * wide + px);
      for (let k = 0; k < 3; k += 1) upright[at + k] = Math.max(0, Math.min(255, color[k] + grain));
    }
  }
  // turned as the camera holds it: `turn` degrees clockwise set it upright again
  const w = sideways ? high : wide;
  const h = sideways ? wide : high;
  const pixels = new Uint8Array(4 * w * h);
  for (let r = 0; r < h; r += 1) {
    for (let c = 0; c < w; c += 1) {
      const across = scene.turn === 90 || scene.turn === 180 ? h - 1 - r : r;
      const along = scene.turn === 180 || scene.turn === 270 ? w - 1 - c : c;
      const from = 4 * (sideways ? along * wide + across : across * wide + along);
      pixels.set(upright.subarray(from, from + 4), 4 * (r * w + c));
    }
  }
  // the model's corners in each half of the picture: those of the page there
  const halves = [[-150, 150, 0], [150, 440, 0.425]].flatMap(([left, right, from]) => [[left, -200], [right, -200], [right, 200], [left, 200]].flatMap(([u, v]) => {
    const px = u * Math.cos(angle) * size - v * Math.sin(angle) * size + wide / 2 + x + 8 * (chance() - 0.5);
    const py = u * Math.sin(angle) * size + v * Math.cos(angle) * size + high / 2 + 8 * (chance() - 0.5);
    return [Math.max(0, Math.min(1, (px / wide - from) / 0.575)), Math.max(0, Math.min(1, py / high))];
  }));
  // the model's corners: the page's own, a few pixels off; now and then it sees none, or a corner that is badly wrong
  const corners = [[-150, -200], [150, -200], [150, 200], [-150, 200]].flatMap(([u, v]) => {
    const wrong = n % 11 === 7 && u > 0 && v > 0 ? -90 : 0;
    const px = (u + wrong) * Math.cos(angle) * size - v * Math.sin(angle) * size + wide / 2 + x + 8 * (chance() - 0.5);
    const py = (u + wrong) * Math.sin(angle) * size + v * Math.cos(angle) * size + high / 2 + 8 * (chance() - 0.5);
    return [Math.max(0, Math.min(1, px / wide)), Math.max(0, Math.min(1, py / high))];
  });
  // the page finder's answer: how far inside the page each place is, in pixels, a little uneven; where the hand lies it is not the page;
  // now and then there is a hole in it, or it sees no page
  const sure = n % 9 !== 5;
  const places = new Float32Array(PLACES * PLACES);
  for (let r = 0; r < PLACES; r += 1) {
    for (let c = 0; c < PLACES; c += 1) {
      const px = ((c + 0.5) / PLACES) * wide;
      const py = ((r + 0.5) / PLACES) * high;
      const dx = px - wide / 2 - x;
      const dy = py - high / 2;
      const u = dx * cos + dy * sin;
      const v = dy * cos - dx * sin + curl * Math.cos((Math.PI * dx * cos) / 300);
      const inside = size * Math.min(150 - Math.abs(u), 200 - Math.abs(v));
      const away = (hand && py > high - 150 - hand && px > 120 && px < 200) || (n % 7 === 3 && Math.hypot(u, v) < 30);
      places[r * PLACES + c] = (sure && !away ? Math.max(-8, Math.min(8, inside / 3)) : -6) + 0.4 * (unevenness() - 0.5);
    }
  }
  return { time: 100 + time, wide: w, high: h, turn: scene.turn, sure, afresh: n === 0, corners, halves, places, pixels };
}

function writeFrames(file) {
  const to = openSync(file, 'w');
  const count = Buffer.alloc(4);
  count.writeInt32BE(SCENES.length * FRAMES);
  writeSync(to, count);
  for (const scene of SCENES) {
    for (let n = 0; n < FRAMES; n += 1) {
      const { time, wide, high, turn, sure, afresh, corners, halves, places, pixels } = frame(scene, n);
      const head = Buffer.alloc(8 + 5 * 4 + 24 * 4);
      head.writeDoubleBE(time, 0);
      [wide, high, turn, Number(sure), Number(afresh)].forEach((value, k) => head.writeInt32BE(value, 8 + 4 * k));
      [...corners, ...halves].forEach((value, k) => head.writeFloatBE(value, 28 + 4 * k));
      writeSync(to, head);
      const answer = Buffer.alloc(4 * places.length);
      places.forEach((value, k) => answer.writeFloatBE(value, 4 * k));
      writeSync(to, answer);
      writeSync(to, pixels);
    }
  }
  closeSync(to);
}

// --- The same settings ------------------------------------------------------------------------------
//
// Made-up frames don't reach every limit, so the numbers themselves are compared as well, by their names.

const PARTS = ['FrameReader', 'MarkedPage', 'PageOutline', 'PageKeeper', 'OutlineFollower', 'OutlineGlide', 'AutoShutter', 'TwoPages'];

function settingsApart() {
  const apart = [];
  let count = 0;
  for (const part of PARTS) {
    const settings = {};
    for (const [, list] of readFileSync(path.join(java, `${part}.java`), 'utf8').matchAll(/private static final (?:float|double|int) ([^;]+);/g)) {
      for (const [, name, value] of list.matchAll(/([A-Z_]+) = ([\d.]+)/g)) settings[name] = Number(value);
    }
    const own = {};
    for (const [, name, value] of readFileSync(path.join(swift, `${part}.c`), 'utf8').matchAll(/^#define ([A-Z_]+) ([\d.]+)f?(?:\s|$)/gm)) own[name] = Number(value);
    for (const name of new Set([...Object.keys(settings), ...Object.keys(own)])) {
      if (['SIDE', 'SEEN', 'POINTS'].includes(name)) continue;   // (names for counts that the other keeps elsewhere)
      count += 1;
      if (settings[name] !== own[name]) apart.push(`${part} ${name}: ${settings[name]} in Java, ${own[name]} in C`);
    }
  }
  console.log(`${count} settings compared.`);
  return apart;
}

// --- The answers -----------------------------------------------------------------------------------

// What each wrote for a frame: the gray picture's sum, the colors' sum, two outlines, then four drawn ones with "still moves",
// what stands in the way of a photo (AutoShutter) with how far its wait has come, and the two pages (TwoPages): left, right,
// both as one sheet, the fold, and whether it is lined up; last, the outline from the page finder's answer (MarkedPage).
const OUTLINE = 201;
const BEFORE_TWO = 2 + 2 * OUTLINE + 4 * (OUTLINE + 1) + 2;
const BEFORE_MARKED = BEFORE_TWO + 3 * OUTLINE + 3 + 1;
const PER_FRAME = BEFORE_MARKED + OUTLINE;

// Two files of answers held against each other: the frames in which they differ, and what was in the frames.
function compared(one, other) {
  if (one.length !== other.length) throw new Error('They didn’t answer as many times.');
  const count = one.length / 4 / PER_FRAME;
  let farthest = 0;
  let pages = 0;
  let photos = 0;
  let spreads = 0;
  let marked = 0;
  const said = new Set();
  const apart = [];
  for (let n = 0; n < count; n += 1) {
    const at = 4 * n * PER_FRAME;
    let same = one.readInt32BE(at) === other.readInt32BE(at) && Math.abs(one.readFloatBE(at + 4) - other.readFloatBE(at + 4)) < 0.01;
    for (let k = 0; k < 10; k += 1) {
      const start = at + 4 * (k === 9 ? BEFORE_MARKED : k < 6 ? 2 + k * OUTLINE + Math.max(0, k - 2) : BEFORE_TWO + (k - 6) * OUTLINE);
      if (one.readInt32BE(start) !== other.readInt32BE(start)) same = false;
      for (let p = 1; p < OUTLINE; p += 1) {
        const far = Math.abs(one.readFloatBE(start + 4 * p) - other.readFloatBE(start + 4 * p));
        farthest = Math.max(farthest, far);
        if (!(far <= AS_GOOD_AS_SAME)) same = false;
      }
      if (k === 0) pages += one.readInt32BE(start);
      if (k === 8) spreads += one.readInt32BE(start);
      if (k === 9) marked += one.readInt32BE(start);
    }
    const fold = at + 4 * (BEFORE_MARKED - 4);   // its two ends, how clear it is, and whether it is lined up
    for (let k = 0; k < 3; k += 1) if (Math.abs(one.readFloatBE(fold + 4 * k) - other.readFloatBE(fold + 4 * k)) > (k === 2 ? 0.01 : AS_GOOD_AS_SAME)) same = false;
    if (one.readInt32BE(fold + 12) !== other.readInt32BE(fold + 12)) same = false;
    const says = at + 4 * (BEFORE_TWO - 2);
    if (one.readInt32BE(says) !== other.readInt32BE(says) || Math.abs(one.readFloatBE(says + 4) - other.readFloatBE(says + 4)) > 0.001) same = false;
    if (one.readFloatBE(says + 4) >= 1) photos += 1;
    said.add(one.readInt32BE(says));
    if (!same) apart.push(n);
  }
  return { count, farthest, pages, photos, spreads, marked, said, apart };
}

// --- All over the same frames ------------------------------------------------------------------------

const room = mkdtempSync(path.join(tmpdir(), 'outline-same-'));
try {
  const frames = process.argv[2] || path.join(room, 'frames.bin');
  if (!process.argv[2]) writeFrames(frames);
  const run = (command, ...words) => execFileSync(command, words, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const answers = (name) => readFileSync(path.join(room, name));
  const files = [...PARTS, 'QuickOutline'].map((name) => path.join(java, `${name}.java`));
  run('javac', '-d', room, ...files, path.join(root, 'tools/outline-same/Same.java'));
  const sources = readdirSync(swift).filter((name) => name.endsWith('.c')).map((name) => path.join(swift, name));
  const compile = ['-std=c11', '-O2', '-Wall', '-Wextra', '-Werror', '-Wno-unknown-pragmas', `-I${swift}`];
  run('cc', ...compile, '-o', path.join(room, 'same'), path.join(root, 'tools/outline-same/same.c'), ...sources, '-lm');
  const [javaTime] = run('java', '-cp', room, 'Same', frames, path.join(room, 'java.bin')).split(' ');
  const appleTime = run(path.join(room, 'same'), frames, path.join(room, 'c.bin'));

  // The C as the Android app calls it, through its bridge (Java's own compiler lies beside the headers the bridge needs).
  const home = path.resolve(realpathSync(run('which', 'javac').trim()), '../../include');
  run('cc', ...compile, '-shared', '-fPIC', `-I${home}`, `-I${path.join(home, process.platform)}`, '-o', path.join(room, process.platform === 'darwin' ? 'liboutline.dylib' : 'liboutline.so'),
    path.join(root, 'android/app/src/main/cpp/outline_bridge.c'), ...sources, '-lm');
  const [bridgeTime, way] = run('java', '-Xcheck:jni', `-Djava.library.path=${room}`, '-cp', room, 'Same', frames, path.join(room, 'bridge.bin')).trim().split('\n').at(-1).split(' ');
  if (way !== 'C') throw new Error('The Android app’s bridge to the C couldn’t be loaded.');

  const apple = compared(answers('java.bin'), answers('c.bin'));
  const bridge = compared(answers('java.bin'), answers('bridge.bin'));
  const { count, pages, spreads, marked, photos, said } = apple;
  console.log(`${count} frames, a page found by its edges in ${pages} and from the page finder in ${marked}, two pages in ${spreads}, ${photos} photos took themselves, ${said.size} different answers; farthest apart: ${Math.max(apple.farthest, bridge.farthest)} of the picture. A look: ${javaTime} ms in Java, ${appleTime} ms in C, ${bridgeTime} ms in C called from Java.`);
  const named = (n) => (process.argv[2] ? `frame ${n}` : `“${SCENES[Math.floor(n / FRAMES)].name}” ${n % FRAMES}`);
  const settings = settingsApart();
  for (const line of settings) console.log(`✗ ${line}`);
  for (const [what, { apart }] of [['The C', apple], ['The C called from Java', bridge]]) {
    if (apart.length > 0) console.log(`✗ ${what} differs from the Java in ${apart.length} frames: ${apart.slice(0, 10).map(named).join(', ')}`);
  }
  const differ = apple.apart.length + bridge.apart.length + settings.length > 0;
  if (!differ) console.log('✓ The outline’s C, on the iPhone and iPad and as the Android app calls it, follows the page as its Java does.');
  process.exitCode = differ || pages < count / 2 || (!process.argv[2] && marked < count / 2) || photos === 0 || (!process.argv[2] && spreads < 1.5 * FRAMES) ? 1 : 0;
} finally {
  rmSync(room, { recursive: true, force: true });
}
