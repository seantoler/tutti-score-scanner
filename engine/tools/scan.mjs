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
//   --page 9x12               page size in inches (default 9x12)
//   --skip N[,N...]           leave out these pages, counted from 0 in output order
//   --pgm DIR                 also write each page as a .pgm image into DIR (for tests)
//   --time                    print how long each photo took
//   --report                  print one line per page: name and staves found (used by tools/check.mjs)
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { processImage, compose, detectLayout, buildPdf, deflate, toBits600, DPI } from '../src/score-engine.js';

const args = process.argv.slice(2), files = [];
const opt = { profile: 'phone', out: 'out.pdf', bw: false, page: '9x12', skip: [], pgm: null, time: false, report: false };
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
  else files.push(a);
}
if (!files.length) { console.error('Give one or more photos. See the top of this file for options.'); process.exit(1); }
const [pageW, pageH] = opt.page.split('x').map(Number);

async function rgbaOf(img) { const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data: new Uint8Array(data), w: info.width, h: info.height }; }

const pages = [];
for (const f of files) {
  const t0 = Date.now();
  const base = sharp(f).rotate(); // apply the camera's orientation tag, as browsers do
  const meta = await sharp(await base.clone().toBuffer()).metadata();
  let rot = 0, parts;
  if (opt.profile === 'phone') {
    // small preview: which way up, and where the page(s) are
    const ps = 1600 / Math.max(meta.width, meta.height);
    const pv = await rgbaOf(base.clone().resize(Math.round(meta.width * ps), Math.round(meta.height * ps)));
    const lay = detectLayout(pv.data, pv.w, pv.h);
    rot = lay.rot; parts = lay.parts;
  }
  const quarter = rot === 90 || rot === 270, Hu = quarter ? meta.width : meta.height;
  const s = Math.min(1.6, Math.max(0.6, 4272 / Hu));
  const full = await rgbaOf(base.clone().rotate(rot).resize(Math.round((quarter ? meta.height : meta.width) * s), Math.round(Hu * s), { kernel: 'lanczos3' }));
  const out = processImage(full.data, full.w, full.h, { layout: 'auto', eraseColor: true, pageW, pageH, parts, profile: opt.profile });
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
const PW = Math.round(pageW * DPI), PH = Math.round(pageH * DPI), imgs = [];
if (opt.pgm) fs.mkdirSync(opt.pgm, { recursive: true });
for (const k of keep) {
  const c = compose(k.pg, PW, PH, staffPx);
  if (opt.pgm) fs.writeFileSync(path.join(opt.pgm, k.name + '.pgm'), Buffer.concat([Buffer.from(`P5 ${PW} ${PH} 255\n`), Buffer.from(c)]));
  if (opt.bw) { const b = toBits600(c, PW, PH); imgs.push({ data: await deflate(b.data), w: b.w, h: b.h, bpc: 1 }); }
  else imgs.push({ data: await deflate(c), w: PW, h: PH, bpc: 8 });
}
fs.writeFileSync(opt.out, await buildPdf(imgs, pageW, pageH));
console.log(`${keep.length} page${keep.length === 1 ? '' : 's'} → ${opt.out}`);
