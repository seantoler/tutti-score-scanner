// sync-design.mjs — copies Tutti Studio's design system into the scanner, unchanged.
//
// Tutti Studio's static/css/site.css is the master copy of the Tutti look:
// its colors, fonts, spacing, the three kinds of button, cards, chips,
// toasts and question dialogs. The scanner must look exactly the same, so
// instead of retyping those rules (and slowly drifting away from them),
// this script cuts them out of site.css word for word and writes them to
// app/css/tutti-design.css. It also copies the four font files.
//
// Run it from the scanner's folder, with a copy of tutti-studio beside it:
//   node tools/sync-design.mjs ../tutti-studio          writes the files
//   node tools/sync-design.mjs ../tutti-studio --check  only says whether they still match
//
// Inside Tutti Studio itself none of this is loaded: site.css is already on
// the page, and the scanner's own styles (app/css/scanner.css) use the same
// variable names, so the module looks right in both places.

import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const scannerFolder = join(dirname(fileURLToPath(import.meta.url)), '..');
const outputFile = join(scannerFolder, 'app/css/tutti-design.css');
const fontFolder = join(scannerFolder, 'app/fonts');

const studioFolder = process.argv[2];
const checkOnly = process.argv.includes('--check');
if (!studioFolder || !existsSync(join(studioFolder, 'static/css/site.css'))) {
  console.error('Give the path of a tutti-studio checkout, for example: node tools/sync-design.mjs ../tutti-studio');
  process.exit(2);
}

// Whole sections of site.css, by the name in their "/* --- Name ---" heading.
// Each runs up to the next such heading.
// "Messages" and "The card:" are Tutti's toasts since step 1.71 (the scanner
// always shows them as the card: it has no status line in its top bar).
const SECTIONS = ['Themes', 'Design values', 'Fonts', 'Page basics', 'Messages', 'The card:', 'Forms', 'Hover and press'];

// Single rules from elsewhere in site.css. "first" is the rule's first line
// exactly as written there; "blocks" is how many top-level rules to take from
// it (a rule and the ones right after it that belong with it). The comment
// just above the first rule comes too.
const RULES = [
  { name: 'Cards', first: '.card {', blocks: 1 },
  { name: 'Cards never grow wider than the screen', first: '.card {', occurrence: 2, blocks: 1 },
  { name: 'Muted text', first: '.muted {', blocks: 1 },
  { name: 'Outlined buttons', first: '.button-quiet {', blocks: 4 },
  { name: 'Chips', first: '.chip {', blocks: 2 },
  { name: 'Choice dialogs and the drawn ×', first: '.choice-dialog {', blocks: 8 },
  { name: 'A row of buttons, and dialogs\' buttons on a phone', first: '.form-actions,', blocks: 4 },
  { name: 'Red buttons and links', first: '.danger-link {', blocks: 2 },
  { name: 'Question dialogs', first: '.recorder-confirm,', blocks: 3 },
  { name: 'Menu lists and items', first: '.menu-list {', blocks: 6 },
  { name: 'A menu\'s heading', first: '.menu-heading {', blocks: 1 },
  { name: 'A menu\'s ✓', first: '.menu-check {', blocks: 1 },
  { name: 'Menus opened by chips and ⋯', first: '.chip-menu {', blocks: 1 },
  { name: 'A menu kept inside the window', first: '@position-try --menu-at-window-right {', blocks: 1 },
  { name: 'The Lessons list\'s filter buttons', first: '.list-filter-buttons {', blocks: 6 },
  { name: 'The filter chips and Clear all', first: '.filter-chips {', blocks: 5 },
  { name: 'A filter menu\'s items', first: '.filter-menu .menu-item {', blocks: 1 },
  { name: 'Menu checkboxes', first: '.menu-tick {', blocks: 4 },
  { name: 'A message\'s ×', first: ':is(.bar-dismiss, .toasts .message-dismiss) {', blocks: 3 },
  { name: 'Icons', first: '.icon {', blocks: 2 },
  { name: 'The top bar', first: '.top-bar {', blocks: 3 },
  { name: 'The top bar\'s title', first: '.top-bar-title {', blocks: 1 },
  { name: 'The Theme button (a sun or a moon)', first: '.theme-toggle {', blocks: 8 },
  { name: 'The top bar\'s status line (the scanner\'s "Cleaning 2 of 3")', first: '.top-bar-status {', blocks: 25 },
  { name: 'The status line\'s "+1" and its list', first: '.bar-work-more {', blocks: 7 },
  { name: 'The status line standing still under reduced motion', first: '@media (prefers-reduced-motion: reduce) {', blocks: 1 },
];

// Icons copied from Tutti Studio's templates/icons/ (Lucide, ISC license).
const ICON_FILES = ['sun.svg', 'moon.svg', 'LICENSE'];

const FONT_FILES = [
  'Besley-SemiBold.woff2', 'Besley-SemiBoldItalic.woff2',
  'LibreFranklin-wght.woff2', 'LibreFranklin-Italic-wght.woff2',
  'Besley-OFL.txt', 'LibreFranklin-OFL.txt', 'README.md',
];

const siteCss = readFileSync(join(studioFolder, 'static/css/site.css'), 'utf8');
const lines = siteCss.split('\n');

function isSectionHeading(line) {
  return line.startsWith('/* --- ');
}

function sectionText(name) {
  const start = lines.findIndex((line) => line.startsWith(`/* --- ${name} `));
  if (start === -1) throw new Error(`site.css has no section called "${name}"`);
  let end = start + 1;
  while (end < lines.length && !isSectionHeading(lines[end])) end += 1;
  return lines.slice(start, end).join('\n').trimEnd();
}

// Counts { and } outside comments, to find where a rule ends.
function braceChange(line, state) {
  let change = 0;
  for (let i = 0; i < line.length; i += 1) {
    const pair = line.slice(i, i + 2);
    if (state.inComment) {
      if (pair === '*/') { state.inComment = false; i += 1; }
    } else if (pair === '/*') {
      state.inComment = true; i += 1;
    } else if (line[i] === '{') {
      change += 1;
    } else if (line[i] === '}') {
      change -= 1;
    }
  }
  return change;
}

function ruleText(rule) {
  const wanted = rule.occurrence || 1;
  let found = 0;
  let start = -1;
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index] === rule.first) {
      found += 1;
      if (found === wanted) { start = index; break; }
    }
  }
  if (start === -1) throw new Error(`site.css no longer has the rule starting "${rule.first}" (${rule.name})`);

  // The comment right above it (it may be a few lines long).
  let commentStart = start;
  if (lines[start - 1] && lines[start - 1].trimEnd().endsWith('*/')) {
    commentStart = start - 1;
    while (commentStart > 0 && !lines[commentStart].trimStart().startsWith('/*')) commentStart -= 1;
  }

  // Take whole top-level rules, skipping the blank lines and comments between them.
  const state = { inComment: false };
  let depth = 0;
  let blocksTaken = 0;
  let index = start;
  let sawBrace = false;
  for (; index < lines.length; index += 1) {
    depth += braceChange(lines[index], state);
    if (lines[index].includes('{')) sawBrace = true;
    if (sawBrace && depth === 0 && !state.inComment) {
      blocksTaken += 1;
      sawBrace = false;
      if (blocksTaken === rule.blocks) break;
    }
  }
  return lines.slice(commentStart, index + 1).join('\n');
}

function studioCommit() {
  try {
    return execFileSync('git', ['-C', studioFolder, 'log', '-1', '--format=%h (%cs)'], { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown commit';
  }
}

const parts = [
  `/* tutti-design.css — Tutti Studio's design system, copied word for word.

   MADE BY A SCRIPT: don't edit this file. Every rule below is cut,
   unchanged, from tutti-studio's static/css/site.css by
   tools/sync-design.mjs (from tutti-studio ${studioCommit()}).
   To pick up a change made in Tutti Studio, run
     npm run sync-design
   and commit what it changes. npm run check-design says whether this file
   still matches site.css.

   It is loaded only by the stand-alone app (app/index.html). Inside Tutti
   Studio the page already has site.css, so the scanner module loads only
   its own app/css/scanner.css, which uses these same variables. Some rules
   below name parts of Tutti Studio the scanner doesn't have (the recorder,
   the lesson tabs); they are harmless here and keep the copy exact. */`,
];

for (const name of SECTIONS) {
  parts.push(sectionText(name));
}
for (const rule of RULES) {
  parts.push(`/* --- From site.css: ${rule.name} --- */\n\n${ruleText(rule)}`);
}

const output = parts.join('\n\n') + '\n';

if (checkOnly) {
  let same = existsSync(outputFile) && readFileSync(outputFile, 'utf8').replace(/from tutti-studio .*?\)/, '') === output.replace(/from tutti-studio .*?\)/, '');
  for (const file of FONT_FILES) {
    const copy = join(fontFolder, file);
    if (!existsSync(copy) || !readFileSync(copy).equals(readFileSync(join(studioFolder, 'static/fonts', file)))) {
      console.log(`app/fonts/${file} differs from Tutti Studio's.`);
      same = false;
    }
  }
  for (const file of ICON_FILES) {
    const copy = join(scannerFolder, 'app/icons', file);
    if (!existsSync(copy) || !readFileSync(copy).equals(readFileSync(join(studioFolder, 'templates/icons', file)))) {
      console.log(`app/icons/${file} differs from Tutti Studio's.`);
      same = false;
    }
  }
  console.log(same ? 'The scanner\'s design files match Tutti Studio.' : 'Out of date: run npm run sync-design.');
  process.exit(same ? 0 : 1);
}

writeFileSync(outputFile, output);
for (const file of FONT_FILES) {
  copyFileSync(join(studioFolder, 'static/fonts', file), join(fontFolder, file));
}
for (const file of ICON_FILES) {
  copyFileSync(join(studioFolder, 'templates/icons', file), join(scannerFolder, 'app/icons', file));
}
console.log(`Wrote app/css/tutti-design.css (${output.split('\n').length} lines), copied ${FONT_FILES.length} font files and ${ICON_FILES.length} icons.`);
