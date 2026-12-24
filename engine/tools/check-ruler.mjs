#!/usr/bin/env node
// Straightness check on the phone path (docs/ENGINE-PLAN.md, rule 7):  npm run check:ruler
//
// Runs the test songs that have the publisher's PDF through the engine (model step, fine pass, joint correction,
// the page drawn once from the photo), measures every finished page with the ruler (tools/ruler.py) against the
// PDF, and holds each page to the bar of the engine plan's Milestone 2. Needs, in ../test-photos/<set>/ (never in
// the repo: copyrighted music): the photos p1.jpg, p2.jpg, ... and truth.pdf, the publisher's pages in the same
// order. Also needs models/flattener-dewarp.onnx, Python 3 with numpy, opencv and pillow, and pdftoppm.
//
// A page passes (✓) when every number is within the bar. A miss that is known and written down below (with its
// cause, and how large it was when it was recorded) is shown as ~ and does not fail the check unless it has
// grown; any other miss (✗) does. Look at the report cards in ../out/ too.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
// The bar (docs/ENGINE-PLAN.md, section 1 and Milestone 2). [typical, worst]; null: not held.
// (margins: the worse of the left and the right margin, the ruler's two numbers.)
const BAR = { tilt: [0.15, 0.3], bend: [3, 5], jog: [null, 2], wobble: [null, 5], margins: [null, 8] };
const UNITS = { tilt: '°', bend: ' px', jog: ' px', wobble: '%', margins: ' px' };
const sets = [
  { set: 'itw5', name: 'Into the Woods', known: [] },
  {
    set: 'iktn5', name: 'I Know Things Now', known: [
      // Dec 16, 2026 (Milestone 2). One staff on each of two pages strays 0.85 to 0.95 px at one spot (the bar is
      // 0.83 px at this size); every other staff reads 0.9 to 4.6%. On page 5 a beam lies along the staff's top line
      // there and the ruler reads the beam. (A third page, 4, read 5.1% until the ruler was corrected on Dec 17: a
      // single stray reading at the very end of a staff line, which the ruler is meant to pass over.)
      { page: 1, key: 'wobble', upTo: 5.5 },
      { page: 5, key: 'wobble', upTo: 6.0 },
      // Dec 16, 2026. The first system of the song is set in. A system that is meant to be short is not moved (how
      // far it should be set in cannot be told from the page), and here it comes out set in 26 px less than printed.
      { page: 1, key: 'margins', upTo: 30 },
    ],
  },
  {
    set: 'iktn6', name: 'I Know Things Now v2 (Dec 16 photos)', known: [
      // Dec 16, 2026. The set-in first system again: 39 px less than printed.
      { page: 1, key: 'margins', upTo: 45 },
    ],
  },
  {
    set: 'itw6', name: 'Into the Woods v2 (Dec 17 photos, fingers at the binding)', known: [
      // Dec 17, 2026. The set-in first system: 9 px less than printed (as on I Know Things Now, less far out).
      { page: 1, key: 'margins', upTo: 12 },
    ],
  },
  {
    set: 'gtky1', name: 'Getting to Know You (Dec 17 photos, fingers at the binding)', known: [
      // Dec 17, 2026. One barline of the top system stands 2.1 px to the side in the vocal staff (the bar is 2);
      // the same in Sean's own run of these photos in the browser. Cause not yet looked into.
      { page: 3, key: 'jog', upTo: 2.6 },
      // Dec 23, 2026. A misreading: a slur's top lies along the fourth line of the lowest staff and the two are one stroke,
      // 1 px thicker, for about 25 px; the ruler takes its middle for the line's. The line itself is straight.
      { page: 2, key: 'wobble', upTo: 6.5 },
    ],
  },
];

const model = path.join(root, 'engine/models/flattener-dewarp.onnx');
if (!fs.existsSync(model)) { console.log('No model file at engine/models/flattener-dewarp.onnx. See docs/MODEL-FLATTENING.md.'); process.exit(1); }
fs.mkdirSync(path.join(root, 'out'), { recursive: true });
let bad = 0, known = 0, ran = 0;
for (const t of sets) {
  const dir = path.join(root, 'test-photos', t.set), truth = path.join(dir, 'truth.pdf');
  if (!fs.existsSync(truth)) { console.log(`- ${t.set}: no photos or no truth.pdf, skipped`); continue; }
  const photos = fs.readdirSync(dir).filter(f => /^p\d+\.(jpe?g|png)$/i.test(f)).sort((a, b) => parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10)).map(f => path.join(dir, f));
  const pdf = path.join(root, 'out', `${t.set}-ruler.pdf`), numbers = path.join(root, 'out', `${t.set}-ruler.json`), card = path.join(root, 'out', `${t.set}-report-card.pdf`);
  execFileSync(process.execPath, ['--max-old-space-size=8000', path.join(root, 'engine/tools/scan.mjs'), '--profile', 'phone', '--model', model, '--out', pdf, ...photos], { encoding: 'utf8' });
  execFileSync('python3', [path.join(root, 'engine/tools/ruler.py'), pdf, '--scan-name', 'Tutti', '--truth', truth, '--name', t.name, '--json', numbers, '--card', card], { encoding: 'utf8' });
  const pages = JSON.parse(fs.readFileSync(numbers, 'utf8')).Tutti;
  console.log(`${t.name} (${t.set}): ${pages.length} pages`);
  pages.forEach((page, index) => {
    const notes = []; let pageBad = false;
    for (const key of Object.keys(BAR)) {
      if (!page[key]) continue;
      const [typical, worst] = key === 'margins' ? [null, Math.max(...page[key])] : page[key], [typicalBar, worstBar] = BAR[key];
      const misses = (typicalBar !== null && typical > typicalBar) || (worst !== null && worst > worstBar);
      if (!misses) continue;
      const known = t.known.find(k => k.page === index + 1 && k.key === key);
      if (known && worst <= known.upTo) notes.push(`${key} ${worst.toFixed(2)}${UNITS[key]} (known miss)`);
      else { notes.push(`${key} ${typical === null ? '' : typical.toFixed(2) + ' / '}${worst.toFixed(2)}${UNITS[key]} MISSES THE BAR`); pageBad = true; }
    }
    if (pageBad) bad++; else if (notes.length) known++;
    ran++;
    console.log(`  ${pageBad ? '✗' : notes.length ? '~' : '✓'} page ${index + 1}: tilt ${page.tilt[0].toFixed(2)}° / ${page.tilt[1].toFixed(2)}°, bend ${page.bend[0].toFixed(1)} / ${page.bend[1].toFixed(1)} px, jog ${page.jog[1].toFixed(1)} px, wobble ${page.wobble[1].toFixed(1)}%, margins ${page.margins ? Math.max(...page.margins).toFixed(0) + ' px' : '–'}${notes.length ? '   ' + notes.join('; ') : ''}`);
  });
}
console.log(ran ? `${ran - bad - known}/${ran} pages within the bar, ${known} with a known miss (~), ${bad} with a new miss (✗)` : 'No test songs found.');
process.exit(bad ? 1 : 0);
