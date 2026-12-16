#!/usr/bin/env node
// Regression check on the test pieces. Photos are NOT in the repo (they are copyrighted music):
// put them in ../test-photos/<set>/ as listed in ../test-photos/README.md, then run:  npm run check
// It processes each set, compares the staves found per page with the counts below (all staves on the
// page, checked by eye in Nov 2026), and prints the time per photo. Look at the PDFs in ../out/ too.
//
//   npm run check:model   the same photos through the model step first (needs models/flattener-dewarp.onnx,
//                         see ../docs/MODEL-FLATTENING.md). The staves counted are those the fine pass traced;
//                         a page passes when none is refused and each count is within one of the list,
//                         because a staff it does not trace is still drawn, flattened by the model alone.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const sets = [
  { set: 'happy-holiday-phone', profile: 'phone', staves: [11, 12, 12] }, // page 2 was listed as 11 until Nov 30, 2026: it has 4 systems of 3 staves
  { set: 'happy-holiday-scanner', profile: 'scanner', skip: '0', staves: [11, 12, 12] },
  { set: 'christmas-phone', profile: 'phone', staves: [11, 12, 9] }, // page 3's last system is split in two short halves, too short to count; they still show in the PDF
  { set: 'christmas-scanner', profile: 'scanner', skip: '0', staves: [11, 10, 9] },
  { set: 'small-13-phone', profile: 'phone', staves: [11, 11] }, // page 2 was listed as 10 until Nov 30, 2026: it has 7 + 4 staves
  { set: 'small-13-scanner', profile: 'scanner', staves: [11, 10] },
  // Added Nov 30, 2026: harder phone photos (the next page showing, fingers, a spread shot upside down,
  // a page shot sideways). Counts checked by Sean.
  { set: 'deck-the-hall-phone', profile: 'phone', staves: [8] },
  { set: 'do-you-hear-phone', profile: 'phone', staves: [11, 12, 12] },
  { set: 'let-it-snow-phone', profile: 'phone', staves: [8] },
  { set: 'little-christmas-phone', profile: 'phone', staves: [8] },
  { set: 'rubank-16-phone', profile: 'phone', staves: [12] },
  { set: 'rubank-17-phone', profile: 'phone', staves: [11] },
  // With the model step, only 10 of page 2's 12 staves were traced (Dec 7, 2026) until the model's grid was
  // joined with smooth curves (Dec 16, 2026, engine plan Milestone 1); since then all 12 are.
  { set: 'rubank-8-phone', profile: 'phone', staves: [12, 12] },
  // Added Dec 7, 2026: taken in the app under a desk lamp, with glare and a hand beside the page. Model step
  // only. Counts confirmed by Sean; page 2 is whole, with 10 of 12 traced.
  { set: 'white-christmas-phone', profile: 'phone', modelOnly: true, staves: [11, 12, 12, 12], modelStaves: [11, 10, 12, 12] },
  // The same four pages taken again in the app the same day, fingers holding the top edge.
  { set: 'white-christmas-v2-phone', profile: 'phone', modelOnly: true, staves: [11, 12, 12, 12], modelStaves: [11, 10, 12, 12] },
];
const model = process.argv.includes('--model') ? path.join(root, 'engine/models/flattener-dewarp.onnx') : null;
if (model && !fs.existsSync(model)) { console.log('No model file at engine/models/flattener-dewarp.onnx. See docs/MODEL-FLATTENING.md.'); process.exit(1); }
fs.mkdirSync(path.join(root, 'out'), { recursive: true });
let bad = 0, ran = 0;
for (const t of sets) {
  const dir = path.join(root, 'test-photos', t.set);
  if (model ? t.profile !== 'phone' : t.modelOnly) continue;
  if (!fs.existsSync(dir)) { console.log(`- ${t.set}: no photos, skipped`); continue; }
  const photos = fs.readdirSync(dir).filter(f => /\.(jpe?g|png)$/i.test(f)).sort().map(f => path.join(dir, f));
  const a = ['--max-old-space-size=8000', path.join(root, 'engine/tools/scan.mjs'), '--profile', t.profile, '--report', '--time', '--out', path.join(root, 'out', t.set + (model ? '-model' : '') + '.pdf')];
  if (model) a.push('--model', model);
  if (t.skip) a.push('--skip', t.skip);
  const out = execFileSync(process.execPath, [...a, ...photos], { encoding: 'utf8' });
  const got = [...out.matchAll(/staves=(\d+)/g)].map(m => +m[1]);
  const times = [...out.matchAll(/: ([\d.]+) s/g)].map(m => +m[1]);
  const want = (model && t.modelStaves) || t.staves;
  const ok = model ? got.length === want.length && got.every((n, i) => Math.abs(n - want[i]) <= 1) : JSON.stringify(got) === JSON.stringify(t.staves); ran++;
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} ${t.set}: staves ${got.join(',')}${ok ? '' : ` (expected ${want.join(',')})`}, ${times.map(s => s.toFixed(1) + ' s').join(' ')}`);
}
console.log(ran ? `${ran - bad}/${ran} sets as expected` : 'No test photos found.');
process.exit(bad ? 1 : 0);
