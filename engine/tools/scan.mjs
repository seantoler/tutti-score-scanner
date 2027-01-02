#!/usr/bin/env node
// Command-line scanner: photos in, one PDF out. Mirrors what the app does in the browser.
//
//   node tools/scan.mjs --profile phone --out "Happy Holiday.pdf" photo1.jpg photo2.jpg ...
//   node tools/scan.mjs --profile scanner --skip 0 --out song.pdf spread1.png spread2.png
//
// Options
//   --profile phone|scanner   which tuning (default phone)
//   --out FILE.pdf            output file (default out.pdf)
//   --bw                      black and white at 600 dpi instead of greyscale at 300 dpi
//   --page 9x12               page size in inches (default 9x12; with --model a page wider than tall is set on 12x9, sheet-size.js)
//   --skip N[,N...]           leave out these pages, counted from 0 in output order
//   --pgm DIR                 also write each page as a .pgm image into DIR (for tests)
//   --time                    print how long each photo took
//   --report                  print one line per page: name and staves found (used by tools/check.mjs)
//   --flat                    the pictures are pages a flattening model has already unrolled and turned upright
//   --model FILE.onnx         flatten each page first with the Flattener model (dewarp.onnx), then let the staves do the fine work
//   --pages 1|2               with --model: what the person said each photo shows, one page or both pages of an open book (chosen-pages.js)
//   --corners x,y,x,y,...     with --model: the page's four corners in each photo, set by hand, as shares of the photo as the camera took it (given-corners.js)
//   --color                   a trial, with --model: keep printed tints and pictures in color (engine/src/color-layer.js); a finger or a
//                             clip is then told from print by coming in from the sheet's side. LOG=1 also prints what was found.
//                             KEEP_COLOR=1 in the environment does the same (for running the checks with it)
//
// With --model, the lens's length is read from the photo's own notes (EXIF: the length as on 35 mm film) and handed
// to the engine for the page model (engine/src/page-model.js); a photo without it is taken as 26 mm, the usual phone lens.
//
// With --model, for comparing (set in the environment): LOG=1 prints what the joint correction and the page model
// went by on each page; NO_CAMERA=1 leaves the page model out (the page as the joint correction leaves it); NO_WORDS=1 leaves the
// lines of words out (word-lines.js); NO_LEANS=1 leaves the letters' lean out (letter-lean.js); NO_SHEET=1 leaves the curled sheet out (sheet-model.js); NO_EDGES=1 leaves the paper's edges and fold out (sheet-edges.js); NO_JOINT=1 leaves the joint correction out (the page comes out as the model and the fine pass leave
// it: staff lines level, nothing stood upright); OLD_DRAW=1 also redraws from the model's flat copy, as before
// the page was drawn once from the photo; FULL_WORKING_COPY=1 cleans the working copy (the page
// drawn from the flat copy, only used for finding lines) in full, as it was until Dec 17, 2026; EACH_LINE_ALONE=1
// fits a staff's shape to its five traced lines without letting them outvote one that strayed (until Dec 18, 2026).
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { processImage, compose, composeColor, detectLayout, buildPdf, deflate, toBits600, DPI } from '../src/score-engine.js';
import { modelFlatten, cropPage, MODEL_INPUT } from '../src/model-flatten.js';
import { sheetFor, sheetOfPage } from '../src/sheet-size.js';
import { layoutAsChosen } from '../src/chosen-pages.js';
import { cornersOfMap, cutToCorners, turnedCorners } from '../src/given-corners.js';

const args = process.argv.slice(2), files = [];
const opt = { profile: 'phone', out: 'out.pdf', bw: false, page: '9x12', skip: [], pgm: null, time: false, report: false, flat: false, model: null };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--profile') opt.profile = args[++i];
  else if (a === '--out') opt.out = args[++i];
  else if (a === '--bw') opt.bw = true;
  else if (a === '--page') opt.page = args[++i];
  else if (a === '--skip') opt.skip = args[++i].split(',').map(Number);
  else if (a === '--pgm') opt.pgm = args[++i];
  else if (a === '--time') opt.time = true;
  else if (a === '--report') opt.report = true;
  else if (a === '--flat') opt.flat = true;
  else if (a === '--model') opt.model = args[++i];
  else if (a === '--pages') opt.pages = Number(args[++i]);
  else if (a === '--corners') opt.corners = args[++i].split(',').map(Number);
  else if (a === '--color') opt.color = true;
  else files.push(a);
}
if (!files.length) { console.error('Give one or more photos. See the top of this file for options.'); process.exit(1); }
const [pageW, pageH] = opt.page.split('x').map(Number), ownSize = args.includes('--page');

// The lens's length as on 35 mm film (mm), from the photo's own notes (EXIF tag A405 hex), or undefined when it is not there.
function lensOf(exif) {
  if (!exif) return undefined;
  const start = exif.indexOf('Exif') === 0 ? 6 : 0;
  if (exif.length < start + 8) return undefined;
  const little = exif.toString('latin1', start, start + 2) === 'II';
  const u16 = at => (start + at + 2 <= exif.length ? (little ? exif.readUInt16LE(start + at) : exif.readUInt16BE(start + at)) : 0);
  const u32 = at => (start + at + 4 <= exif.length ? (little ? exif.readUInt32LE(start + at) : exif.readUInt32BE(start + at)) : 0);
  // one list of notes: each entry is a tag, a kind, a count and a value (12 bytes)
  const valueOf = (list, tag) => { for (let k = 0, count = u16(list); k < count; k++) { const entry = list + 2 + 12 * k; if (u16(entry) === tag) return u16(entry + 2) === 3 ? u16(entry + 8) : u32(entry + 8); } return 0; };
  const cameraNotes = valueOf(u32(4), 0x8769);   // the camera's own list hangs off the first one
  return (cameraNotes && valueOf(cameraNotes, 0xA405)) || undefined;
}

async function rgbaOf(img) { const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data: new Uint8Array(data), w: info.width, h: info.height }; }

// the model runs with onnxruntime-node here; the app will use onnxruntime-web with the same model file
let infer = null;
if (opt.model) {
  const ort = await import('onnxruntime-node');
  const session = await ort.InferenceSession.create(opt.model);
  infer = async input => (await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, MODEL_INPUT.height, MODEL_INPUT.width]) }))[session.outputNames[0]].data;
}
const pages = [];
for (const f of files) {
  const t0 = Date.now();
  const base = sharp(f).rotate(); // apply the camera's orientation tag, as browsers do
  const meta = await sharp(await base.clone().toBuffer()).metadata();
  const lens = infer ? lensOf((await sharp(f).metadata()).exif) : undefined;
  let rot = 0, parts, only = false;
  if (opt.flat) parts = [[0, 1]];
  else if (opt.profile === 'phone') {
    // small preview: which way up, and where the page(s) are
    const ps = 1600 / Math.max(meta.width, meta.height);
    const pv = await rgbaOf(base.clone().resize(Math.round(meta.width * ps), Math.round(meta.height * ps)));
    const lay = layoutAsChosen(detectLayout(pv.data, pv.w, pv.h), opt.pages, pv.data, pv.w, pv.h);
    ({ rot, parts, only = false } = lay);
    if (opt.corners) { parts = [[0, 1]]; only = true; }
  }
  const quarter = rot === 90 || rot === 270, Hu = quarter ? meta.width : meta.height;
  // With the model, the finished page is drawn once from this upright photo (processImage's `source`).
  // OLD_DRAW=1: the way it was before Milestone 1 (the page redrawn from the model's flat copy), to compare.
  const once = infer && !process.env.OLD_DRAW;
  const s = Math.min(1.6, Math.max(0.6, 4272 / Hu));
  const full = await rgbaOf(base.clone().rotate(rot).resize(Math.round((quarter ? meta.height : meta.width) * s), Math.round(Hu * s), { kernel: 'lanczos3' }));
  let out;
  if (infer) { // each page: cut out, flattened by the model, then finished by the engine
    out = [];
    const whole = parts.map(part => ({ part }));   // (an open sideways book, both pages whole: the second is added as the first is done)
    for (let i = 0; i < whole.length; i++) {
      const { part, keep, side } = whole[i];
      // one page in the photo: the model is shown the whole photo and finds the sheet itself (the layout's
      // own guess can cut a page short beside a hand); two pages: each is cut out for it
      const crop = opt.corners ? cutToCorners(full.data, full.w, full.h, turnedCorners(opt.corners, rot / 90)) : parts.length === 1 && !process.env.CROP1 ? cropPage(full.data, full.w, full.h, [0, 1], 0) : cropPage(full.data, full.w, full.h, part);
      const flat = await modelFlatten(crop.data, crop.w, crop.h, infer, { outH: 4272, mirrorToo: !process.env.ONE_PASS, keep, whole: !!opt.corners });
      if (only) flat.facing = null;   // (the person said which pages there are)
      if (flat.facing) whole.splice(i + 1, 0, { part, keep: flat.facing, side: flat.facing });
      // frame: where the whole photo lies in the cut-out's pixels (the middle of the whole photo is where the lens looked)
      const source = once ? { rgba: crop.data, w: crop.w, h: crop.h, map: flat.map, fold: flat.fold, frame: { x: -crop.x0, y: -(crop.y0 || 0), w: full.w, h: full.h } } : undefined;
      if (opt.report) console.log(`CORNERS ${path.basename(f)} ${turnedCorners(cornersOfMap(flat.map, crop, full.w, full.h), 4 - rot / 90).map(share => share.toFixed(4)).join(',')}`);
      // LOG=1 and NO_JOINT=1: see the top of this file
      const say = process.env.LOG ? text => { if (/correction|Finding barlines|Page model|Curled sheet|Paper's edges|Colored things|Tone:|Staves not|Shade in|upside down|Not staves|Staff lines/i.test(text)) console.log(`  ${path.basename(f)}: ${text}`); } : undefined;
      const [pg] = processImage(flat.data, flat.w, flat.h, { eraseColor: true, pageW, pageH, ...(ownSize ? {} : sheetFor(flat.w, flat.h)), parts: [[0, 1]], profile: opt.profile, preflattened: true, source, lens, camera: !process.env.NO_CAMERA, words: !process.env.NO_WORDS, leans: !process.env.NO_LEANS, sheet: !process.env.NO_SHEET, edges: !process.env.NO_EDGES, joint: !process.env.NO_JOINT, fullWorkingCopy: !!process.env.FULL_WORKING_COPY, eachLineAlone: !!process.env.EACH_LINE_ALONE, keepColor: !!(opt.color || process.env.KEEP_COLOR) }, say);
      // EDGES_DUMP=folder: the photo the page was drawn from (a quarter size, gray) and the paper's edges found in it, to look at
      if (process.env.EDGES_DUMP && source && pg.straightened && pg.straightened.paperEdges) {
        const q = 4, qw = Math.floor(source.w / q), qh = Math.floor(source.h / q), small = Buffer.alloc(qw * qh);
        for (let y = 0; y < qh; y++) for (let x = 0; x < qw; x++) { const o = ((y * q) * source.w + x * q) * 4; small[y * qw + x] = (source.rgba[o] + source.rgba[o + 1] + source.rgba[o + 2]) / 3; }
        const stem = path.join(process.env.EDGES_DUMP, `${path.basename(path.dirname(f))}-${path.basename(f, path.extname(f))}`);
        fs.writeFileSync(`${stem}.pgm`, Buffer.concat([Buffer.from(`P5 ${qw} ${qh} 255\n`), small]));
        fs.writeFileSync(`${stem}.json`, JSON.stringify({ q, edges: pg.straightened.paperEdges, endsAt: pg.straightened.sheet ? pg.straightened.sheet.endsAt : null }));
      }
      if (process.env.LOG) console.log(`  ${path.basename(f)}: lens ${lens || 'not in the photo\'s notes (26 taken)'}`);
      if (process.env.LOG && pg.color) for (const group of pg.color.found) console.log(`  ${path.basename(f)}: color ${group.print ? 'kept' : 'left'}: ${group.cells} cells at ${(group.box || []).join(',')}${group.step === undefined ? '' : `, step ${group.step.toFixed(2)}, color ${group.color.toFixed(3)}`}${group.touchesEdge ? ', at the edge' : ''}`);
      out.push({ ...pg, side: side || (flat.facing ? (flat.facing === 'left' ? 'right' : 'left') : parts.length === 1 ? 'single' : i ? 'right' : 'left') });
    }
    if (out.length > 1 && out.every(p => p.turnedOver)) for (const p of out) p.side = p.side === 'left' ? 'right' : 'left';   // (the photo was upside down: so were its two sides)
    if (out.length > 1) out.sort((a, b) => a.side.localeCompare(b.side));   // (left before right)
  } else out = processImage(full.data, full.w, full.h, { layout: 'auto', eraseColor: true, pageW, pageH, parts, profile: opt.profile, preflattened: opt.flat });
  for (const p of out) {
    if (p.error) console.log(`${path.basename(f)} (${p.side}): skipped, ${p.error}`);
    else pages.push({ name: `${path.basename(f, path.extname(f))}${p.side === 'single' ? '' : '-' + p.side}`, pg: p });
  }
  if (opt.time) console.log(`${path.basename(f)}: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
const keep = pages.filter((_, i) => !opt.skip.includes(i));
if (!keep.length) { console.error('No pages came out.'); process.exit(1); }
// all pages share one staff width so they line up when you turn pages (same rule as the app)
const ws = keep.map(k => k.pg.Wr).sort((a, b) => a - b);
const staffPx = Math.min(ws[Math.min(ws.length - 1, Math.floor(ws.length * 0.75))], (pageW - 0.5) * DPI);
if (opt.report) keep.forEach(k => console.log(`PAGE ${k.name} staves=${k.pg.staves}`));
const imgs = [];
if (opt.pgm) fs.mkdirSync(opt.pgm, { recursive: true });
for (const k of keep) {
  const sheet = ownSize || !k.pg.pre ? { pageW, pageH } : sheetOfPage(k.pg), PW = Math.round(sheet.pageW * DPI), PH = Math.round(sheet.pageH * DPI);
  const c = compose(k.pg, PW, PH, staffPx);
  if (opt.pgm) fs.writeFileSync(path.join(opt.pgm, k.name + '.pgm'), Buffer.concat([Buffer.from(`P5 ${PW} ${PH} 255\n`), Buffer.from(c)]));
  if (opt.bw) { const b = toBits600(c, PW, PH); imgs.push({ data: await deflate(b.data), w: b.w, h: b.h, bpc: 1, ...sheet }); }
  else { const inColor = composeColor(k.pg, c, PW, PH); imgs.push(inColor ? { data: await deflate(inColor), w: PW, h: PH, bpc: 8, rgb: true, ...sheet } : { data: await deflate(c), w: PW, h: PH, bpc: 8, ...sheet }); }
}
fs.writeFileSync(opt.out, await buildPdf(imgs, pageW, pageH));
console.log(`${keep.length} page${keep.length === 1 ? '' : 's'} → ${opt.out}`);
