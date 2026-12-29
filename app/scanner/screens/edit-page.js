// screens/edit-page.js — one page changed by hand (#/piece/<id>/edit/<page number>), Doop frame 8. The viewer's ⋯ opens it.
//
// Three things can be done, one tab each:
//   Corners   the photo, with a round handle on each corner of the page. A finger anywhere moves the nearest corner along with
//             it, so the finger never hides the spot it is after; where the page is large and no corner can be seen, it moves the
//             page. Save has the page cleaned again, cut out along the corners.
//   Rotate    each tap on the tab turns the page a quarter to the right.
//   Eraser    the cleaned page. A finger rubs marks out down to white paper; Undo brings back the last stroke.
// Two fingers make the picture larger and move it on every tab (pinch-zoom.js): then corners and marks can be hit exactly.
//
// Nothing is changed before Save. Then the cleaned page is rubbed out and turned at once (cleaner.editPage), or, where the
// corners were moved, waits to be cleaned again and stays as it was until that is done (cleaner.cleanAgain). Cancel keeps
// nothing. Leaving any other way (a swipe from the screen's edge is Back on Android, and marks often lie at a page's edge) keeps
// what was done until Edit page is opened for that page again.
//
// A page that couldn't be cleaned has no Eraser: its corners are what may help it.

import { element, button, icon } from '../dom.js';
import { goTo } from '../router.js';
import { isWaiting } from '../cleaner.js';
import { uprightPhotos } from '../upright-photos.js';
import { pinchZoom } from '../pinch-zoom.js';
import { sheetOfPage } from '../../../engine/src/sheet-size.js';
import { isPage, turnedCorners } from '../../../engine/src/given-corners.js';

const TOOLS = [
  { tool: 'corners', words: 'Corners', iconName: 'corners', does: 'Drag a corner to where the page ends. The page is cleaned again when you save.' },
  { tool: 'rotate', words: 'Rotate', iconName: 'turn', does: 'Each tap on Rotate turns the page a quarter to the right.' },
  { tool: 'eraser', words: 'Eraser', iconName: 'eraser' },
];
const CORNER_NAMES = ['Top left', 'Top right', 'Bottom right', 'Bottom left'];
const NUDGE = 0.002;             // an arrow key moves a corner this share of the photo
const INSET = 0.05;              // where nothing says where the page is, the corners begin this far inside the photo
const GUESS_SIDE = 448;          // pixels: the small picture the page-corner model looks at
const GUESS_SURE = 0.5;          // how sure it must be of a page
const GUESS_WITHIN = 5000;       // milliseconds
const SMALLEST = 6;              // the eraser, in the screen's pixels across...
const LARGEST = 90;
const FINENESS = 0.005;          // ...and its slider's steps, as a share of its length
const UNITS = 1000;              // the drawings over the picture are this many units wide
const POINTS_APART = 0.15;       // of the eraser's width: closer points of a stroke say nothing new

const sizeAt = (share) => SMALLEST * (LARGEST / SMALLEST) ** share;

// Kept while the app is open: the eraser's size (at first 30 pixels across, as in the Doop frame), and what was left without Save or Cancel.
let sizeShare = Math.log(30 / SMALLEST) / Math.log(LARGEST / SMALLEST);
let leftBehind = null;           // { pageId, cleanKey, tool, turns, corners, strokes }
let cameFromViewer = '';         // the address of the page the viewer opened

export function openEditPage(pieceId, number) {
  const path = `/piece/${encodeURIComponent(pieceId)}/edit/${number}`;
  cameFromViewer = `#${path}`;
  goTo(path);
}

const SVG = 'http://www.w3.org/2000/svg';
function drawing(name, className) {
  const made = document.createElementNS(SVG, name);
  if (className) made.setAttribute('class', className);
  return made;
}

export function editPageScreen({ host, address, signal, cleaner }) {
  const pieceId = address.id;
  const number = Math.max(1, parseInt(address.subId, 10) || 1);
  const viewerPath = `/piece/${encodeURIComponent(pieceId)}/view/${number}`;
  let piece = null;
  let page = null;
  let tool = 'corners';
  let turns = 0;                 // quarter turns to the right since the page was opened
  let corners = null;            // as the photo is shown now, or null until they are known
  let moved = false;             // the person has moved a corner
  let strokes = [];              // on the sheet as it is shown now: engine/src/rub-out.js
  let finished = false;          // saved or canceled
  const pictures = { clean: null, photo: null };   // as the page was opened: { image, dots (how finely it was drawn) }
  const addresses = [];

  // --- What the screen is made of ----------------------------------------------------------
  const root = element('div', 'scanner-edit');
  const stage = element('div', 'scanner-edit-stage');
  const place = element('div', 'scanner-viewer-place');
  const paper = element('div', 'scanner-viewer-picture scanner-edit-paper');
  paper.hidden = true;
  const canvas = element('canvas', 'scanner-edit-picture');
  canvas.setAttribute('role', 'img');
  const rubbed = drawing('svg', 'scanner-edit-rubbed');
  const outline = drawing('svg', 'scanner-edit-outline');
  outline.setAttribute('viewBox', `0 0 ${UNITS} ${UNITS}`);
  outline.setAttribute('preserveAspectRatio', 'none');
  const outlineLine = drawing('polygon');
  outline.append(outlineLine);
  const handles = CORNER_NAMES.map((name, index) => {
    const handle = element('button', 'scanner-edit-corner');
    handle.type = 'button';
    handle.setAttribute('aria-label', `${name} corner. Use the arrow keys to move it.`);
    handle.addEventListener('keydown', (event) => nudge(event, index), { signal });
    return handle;
  });
  paper.append(canvas, rubbed, outline, ...handles);
  place.append(paper);
  const ring = element('span', 'scanner-edit-ring');
  ring.hidden = true;
  const note = element('p', 'muted scanner-edit-coming', 'Getting the page…');
  stage.append(place, ring, note);

  const row = element('div', 'scanner-edit-row');
  const does = element('p', 'muted scanner-edit-does');
  const sizeLabel = element('label', 'scanner-edit-size', 'Size');
  sizeLabel.htmlFor = 'scanner-eraser-size';
  const size = element('input', 'scanner-zoom-slider');
  size.type = 'range';
  size.id = 'scanner-eraser-size';
  size.min = '0';
  size.max = '1';
  size.step = String(FINENESS);
  const undo = button('outlined', 'Undo');
  undo.classList.add('scanner-bar-button');
  row.append(does, sizeLabel, size, undo);

  const bar = element('div', 'scanner-edit-bar');
  const tabs = element('div', 'scanner-edit-tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'What to change');
  const tabOf = new Map(TOOLS.map(({ tool: its, words, iconName }) => {
    const tab = element('button', 'scanner-edit-tab');
    tab.type = 'button';
    tab.setAttribute('role', 'tab');
    tab.append(icon(iconName), element('span', '', words));
    tab.addEventListener('click', () => choose(its), { signal });
    tabs.append(tab);
    return [its, tab];
  }));
  const cancel = button('outlined', 'Cancel');
  cancel.classList.add('scanner-bar-button');
  const save = button('filled', 'Save');
  save.classList.add('scanner-bar-button');
  bar.append(tabs, cancel, save);
  root.append(stage, row, bar);

  // --- The picture: the photo for the corners, otherwise the cleaned page ---------------------
  const photos = uprightPhotos(host.files, signal);
  const canErase = () => Boolean(page.clean && page.cleanKey && !page.failed);
  const kindNow = () => (tool === 'corners' || !canErase() ? 'photo' : 'clean');
  let painted = '';

  // A finer picture takes the place of a coarser one, never the other way round.
  async function take(kind, dots, pictureAddress) {
    if (!pictureAddress || signal.aborted) return;
    const image = new Image();
    image.src = pictureAddress;
    await image.decode();
    if (signal.aborted || (pictures[kind] && pictures[kind].dots >= dots)) return;
    pictures[kind] = { image, dots };
    if (kind === kindNow()) paint();
  }
  function addressOf(blob) {
    if (!blob) return null;
    const made = URL.createObjectURL(blob);
    addresses.push(made);
    return made;
  }
  const FROM = {
    photo: [() => photos.ask(page), () => photos.askWhole(page)],
    clean: [async () => addressOf(await cleaner.pagePicture(piece, page)), async () => addressOf(await cleaner.pagePicture(piece, page, { whole: true }))],
  };
  const asked = new Set();
  function get(kind, dots) {
    const what = `${kind} ${dots}`;
    if (asked.has(what)) return;
    asked.add(what);
    FROM[kind][dots]().then((made) => take(kind, dots, made)).catch((error) => {
      console.error('The picture couldn’t be shown:', error);
      asked.delete(what);        // (tried again the next time)
      if (!pictures[kind] && kind === kindNow() && !signal.aborted) note.textContent = 'The picture couldn’t be shown. Go back and try again.';
    });
  }

  // Draws the picture on its canvas, turned as far as the taps on Rotate say.
  function paint() {
    const kind = kindNow(), picture = pictures[kind];
    paper.hidden = !picture;
    note.hidden = Boolean(picture);
    if (!picture) return;
    const { image, dots } = picture, now = `${kind} ${dots} ${turns}`;
    if (now === painted) return;
    painted = now;
    const wide = image.naturalWidth, high = image.naturalHeight, sideways = turns % 2 === 1;
    canvas.width = sideways ? high : wide;
    canvas.height = sideways ? wide : high;
    paper.style.setProperty('--page-shape', canvas.width / canvas.height);
    const pen = canvas.getContext('2d');
    pen.translate(canvas.width / 2, canvas.height / 2);
    pen.rotate(turns * Math.PI / 2);
    pen.drawImage(image, -wide / 2, -high / 2);
    rubbed.setAttribute('viewBox', `0 0 ${UNITS} ${UNITS * canvas.height / canvas.width}`);
  }

  function show() {
    const kind = kindNow();
    for (const [its, tab] of tabOf) tab.setAttribute('aria-selected', String(its === tool));
    root.dataset.tool = tool;
    canvas.setAttribute('aria-label', kind === 'photo' ? `Page ${number}, photo` : `Page ${number}, cleaned`);
    const erasing = tool === 'eraser';
    does.hidden = erasing;
    does.textContent = TOOLS.find((one) => one.tool === tool).does || '';
    for (const part of [sizeLabel, size, undo]) part.hidden = !erasing;
    undo.setAttribute('aria-disabled', String(strokes.length === 0));
    get(kind, 0);
    paint();
    drawCorners();
    drawStrokes();
  }

  function choose(wanted) {
    if (!page || (wanted === 'eraser' && !canErase())) return;
    zoom.reset();
    if (wanted === 'rotate') turn();
    tool = wanted;
    show();
  }

  function turn() {
    if (strokes.length > 0) {
      const shape = sheetShape();
      strokes = strokes.map((stroke) => turnedStroke(stroke, shape));
    }
    turns = (turns + 1) % 4;
    if (corners) corners = turnedCorners(corners, 1);
  }
  // The sheet's width over its height, as it lies now.
  function sheetShape() {
    const { pageW, pageH } = sheetOfPage(page.clean);
    return turns % 2 ? pageH / pageW : pageW / pageH;
  }
  // (an eraser's width is a share of the sheet's width, which is its height once it is turned)
  function turnedStroke({ points, wide }, shape) {
    return { points: turnedCorners(points, 1), wide: wide * shape };
  }

  // --- Corners -----------------------------------------------------------------------------
  function drawCorners() {
    const shown = tool === 'corners' && Boolean(corners);
    outline.toggleAttribute('data-hidden', !shown);
    for (const handle of handles) handle.hidden = !shown;
    if (!shown) return;
    outlineLine.setAttribute('points', corners.map((share) => share * UNITS).join(' '));
    // (the names go by where the corners are now, whichever way the page was turned)
    const order = [0, 1, 2, 3].sort((one, other) => corners[2 * one + 1] - corners[2 * other + 1]);
    const [upper, lower] = [order.slice(0, 2), order.slice(2)].map((two) => two.sort((one, other) => corners[2 * one] - corners[2 * other]));
    [upper[0], upper[1], lower[1], lower[0]].forEach((index, name) => {
      handles[index].setAttribute('aria-label', `${CORNER_NAMES[name]} corner. Use the arrow keys to move it.`);
    });
    handles.forEach((handle, index) => {
      handle.style.setProperty('--x', corners[2 * index]);
      handle.style.setProperty('--y', corners[2 * index + 1]);
    });
  }

  // A corner goes no farther than the photo, and never across the page.
  function moveCorner(index, x, y) {
    const wanted = [...corners];
    wanted[2 * index] = Math.min(1, Math.max(0, x));
    wanted[2 * index + 1] = Math.min(1, Math.max(0, y));
    if (!isPage(wanted)) return;
    corners = wanted;
    moved = true;
    drawCorners();
  }

  function nudge(event, index) {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!way || !corners) return;
    event.preventDefault();
    moveCorner(index, corners[2 * index] + way[0] * NUDGE, corners[2 * index + 1] + way[1] * NUDGE);
  }

  // Where the corners begin: as they were set before, or where the page was found when it was cleaned. A page cleaned before
  // the app kept that: its half of an open book, or what the page-corner model says, or a little inside the photo.
  async function findCorners() {
    const known = page.corners || page.outline;
    let found = known ? turnedCorners(known, (page.rotation || 0) / 90) : null;
    if (!found) {
      const [from, to] = page.side === 'left' ? [INSET, 0.5] : page.side === 'right' ? [0.5, 1 - INSET] : [INSET, 1 - INSET];
      found = [from, INSET, to, INSET, to, 1 - INSET, from, 1 - INSET];
      if (from + to === 1) found = await askCornerModel().catch(() => null) || found;
    }
    if (signal.aborted) return;
    corners = turnedCorners(found, turns);
    drawCorners();
  }
  async function askCornerModel() {
    const made = await photos.ask(page);
    if (!made) return null;
    const image = new Image();
    image.src = made;
    await image.decode();
    const scale = GUESS_SIDE / Math.max(image.naturalWidth, image.naturalHeight), small = document.createElement('canvas');
    small.width = Math.round(image.naturalWidth * scale);
    small.height = Math.round(image.naturalHeight * scale);
    const pen = small.getContext('2d', { willReadFrequently: true });
    pen.drawImage(image, 0, 0, small.width, small.height);
    const rgba = pen.getImageData(0, 0, small.width, small.height).data.buffer;
    const worker = new Worker(new URL('../page-corner-worker.js', import.meta.url), { type: 'module' });
    const answer = await new Promise((resolve) => {
      worker.onmessage = ({ data }) => resolve(data);
      worker.onerror = () => resolve({});
      setTimeout(() => resolve({}), GUESS_WITHIN);
      worker.postMessage({ type: 'look', look: 1, rgba, width: small.width, height: small.height }, [rgba]);
    });
    worker.terminate();
    if (answer.type !== 'corners' || answer.score < GUESS_SURE) return null;
    const found = answer.corners.flat().map((share) => Math.min(1, Math.max(0, share)));
    return isPage(found) ? found : null;
  }

  // --- Eraser ------------------------------------------------------------------------------
  function drawStrokes() {
    rubbed.toggleAttribute('data-hidden', kindNow() !== 'clean');
    const high = canvas.height / canvas.width;
    rubbed.replaceChildren(...strokes.map(({ points, wide }) => {
      const line = drawing('polyline');
      line.setAttribute('points', points.map((share, k) => (k % 2 ? share * high : share) * UNITS).join(' '));
      line.setAttribute('stroke-width', wide * UNITS);
      return line;
    }));
    undo.setAttribute('aria-disabled', String(strokes.length === 0));
  }

  function showRing(x, y) {
    const box = stage.getBoundingClientRect();
    ring.style.setProperty('--ring-x', x - box.left);
    ring.style.setProperty('--ring-y', y - box.top);
    ring.style.setProperty('--ring-size', sizeAt(sizeShare));
    ring.hidden = false;
  }

  let ringTimer = 0;
  function setSize(share) {
    sizeShare = share;
    size.value = String(share);
    size.style.setProperty('--zoom-share', share);
    size.setAttribute('aria-valuetext', `${Math.round(sizeAt(share))} dots across`);
  }
  size.addEventListener('input', () => {
    setSize(Number(size.value));
    // (its new size is shown in the middle of the page for a moment)
    const box = stage.getBoundingClientRect();
    showRing(box.left + box.width / 2, box.top + box.height / 2);
    clearTimeout(ringTimer);
    ringTimer = setTimeout(() => { ring.hidden = true; }, 600);
  }, { signal });
  setSize(sizeShare);

  undo.addEventListener('click', () => {
    strokes = strokes.slice(0, -1);
    drawStrokes();
  }, { signal });

  // --- One finger: a corner or the eraser. A second one ends it (the two then make the page larger) ----------------
  let held = null;               // { id, x, y, box, index, from } for a corner, { id, x, y, scrolled } for the page, { id, box } for a stroke

  function letGo(keep) {
    if (!held) return;
    if (!keep && held.before) {
      ({ corners, moved, strokes } = held.before);
      drawCorners();
      drawStrokes();
    }
    held = null;
    ring.hidden = true;
  }

  // Whether a corner is on the screen (box: where the picture lies there).
  function isSeen(index, box) {
    const seen = stage.getBoundingClientRect(), x = box.left + corners[2 * index] * box.width, y = box.top + corners[2 * index + 1] * box.height;
    return x >= seen.left && x <= seen.right && y >= seen.top && y <= seen.bottom;
  }

  stage.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary) { letGo(false); return; }
    if (event.button !== 0 || paper.hidden || saving) return;
    const box = paper.getBoundingClientRect(), before = { corners, moved, strokes };
    const at = [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height];
    if (tool === 'corners' && corners) {
      const away = (index) => Math.hypot((corners[2 * index] - at[0]) * box.width, (corners[2 * index + 1] - at[1]) * box.height);
      const index = [0, 1, 2, 3].sort((one, other) => away(one) - away(other))[0];
      held = isSeen(index, box)
        ? { id: event.pointerId, x: event.clientX, y: event.clientY, box, index, from: [corners[2 * index], corners[2 * index + 1]], before }
        : { id: event.pointerId, x: event.clientX, y: event.clientY, scrolled: [place.scrollLeft, place.scrollTop] };
    } else if (tool === 'eraser') {
      held = { id: event.pointerId, box, before };
      strokes = [...strokes, { points: at, wide: sizeAt(sizeShare) / box.width }];
      drawStrokes();
      showRing(event.clientX, event.clientY);
    } else return;
    stage.setPointerCapture(event.pointerId);
  }, { signal });

  stage.addEventListener('pointermove', (event) => {
    if (!held || event.pointerId !== held.id) return;
    const { box, scrolled } = held;
    if (scrolled) {
      place.scrollTo({ left: scrolled[0] - (event.clientX - held.x), top: scrolled[1] - (event.clientY - held.y), behavior: 'instant' });
      return;
    }
    if (held.from) {
      moveCorner(held.index, held.from[0] + (event.clientX - held.x) / box.width, held.from[1] + (event.clientY - held.y) / box.height);
      return;
    }
    const stroke = strokes[strokes.length - 1], { points, wide } = stroke;
    const x = (event.clientX - box.left) / box.width, y = (event.clientY - box.top) / box.height;
    showRing(event.clientX, event.clientY);
    if (Math.hypot(x - points[points.length - 2], (y - points[points.length - 1]) * box.height / box.width) < wide * POINTS_APART) return;
    strokes = [...strokes.slice(0, -1), { points: [...points, x, y], wide }];
    drawStrokes();
  }, { signal });
  stage.addEventListener('pointerup', (event) => { if (held && event.pointerId === held.id) letGo(true); }, { signal });
  stage.addEventListener('pointercancel', (event) => { if (held && event.pointerId === held.id) letGo(false); }, { signal });

  const zoom = pinchZoom({
    strip: stage,
    signal,
    doubleTap: false,
    pageNow: () => (paper.hidden ? null : { holder: place, image: paper }),
    begin: () => letGo(false),
    close: () => get(kindNow(), 1),
    shown: () => {},
  });
  let stageSize = '';
  const sizeWatcher = new ResizeObserver(() => {
    const now = `${stage.clientWidth} ${stage.clientHeight}`;
    if (now === stageSize) return;
    stageSize = now;
    letGo(false);
    zoom.reset();
  });
  sizeWatcher.observe(stage);

  // --- Save and Cancel -----------------------------------------------------------------------
  let saving = false;
  const isChanged = () => moved || turns !== 0 || strokes.length > 0;

  function leave() {
    finished = true;
    if (cameFromViewer === `#/piece/${encodeURIComponent(pieceId)}/edit/${number}`) {
      cameFromViewer = '';
      window.history.back();
    } else goTo(viewerPath, null, { replace: true });
  }

  async function keep() {
    if (!page || saving) return;
    if (!isChanged()) { leave(); return; }
    const rotation = ((page.rotation || 0) + 90 * turns) % 360, anew = moved || !canErase();
    if (moved && (strokes.length > 0 || page.erased)) {
      const sure = await host.ask({
        title: 'Clean the page again?',
        text: 'The page is cleaned again with its new corners, so what was erased comes back. You can erase it again afterwards.',
        action: 'Clean again',
      });
      if (!sure || signal.aborted) return;
    }
    saving = true;
    save.textContent = 'Saving…';
    save.setAttribute('aria-disabled', 'true');
    try {
      const done = anew
        ? await cleaner.cleanAgain(pieceId, page.id, { rotation, ...(moved ? { corners: turnedCorners(corners, 4 - rotation / 90) } : {}) })
        : await cleaner.editPage(pieceId, page.id, { strokes: strokesAsOpened(), quarters: turns });
      if (signal.aborted) return;
      if (!done) host.toast({ kind: 'error', text: 'This page is being cleaned, so it couldn’t be changed. Try again once it’s done.' });
      leave();
    } catch (error) {
      console.error('The page couldn’t be saved:', error);
      if (signal.aborted) return;
      host.toast({ kind: 'error', text: 'The changes couldn’t be saved. There may not be enough room on this device. Try again.' });
      saving = false;
      save.textContent = 'Save';
      save.removeAttribute('aria-disabled');
    }
  }
  // (the cleaner rubs out first and turns afterwards)
  function strokesAsOpened() {
    let back = strokes, shape = strokes.length > 0 ? sheetShape() : 1;
    for (let turn = turns; turn > 0 && turn < 4; turn += 1) { back = back.map((stroke) => turnedStroke(stroke, shape)); shape = 1 / shape; }
    return back;
  }
  save.addEventListener('click', keep, { signal });
  cancel.addEventListener('click', leave, { signal });

  host.library.get(pieceId).then((found) => {
    if (signal.aborted) return;
    const its = found && (found.pages || [])[number - 1];
    if (!its) { goTo('/library', null, { replace: true }); return; }
    if (isWaiting(its)) {
      host.toast({ kind: 'info', text: 'This page can be edited once it has been cleaned.' });
      leave();
      return;
    }
    piece = found;
    page = its;
    document.title = `Edit page ${number} · ${piece.title} · Tutti Score Scanner`;
    if (!canErase()) tabOf.get('eraser').setAttribute('aria-disabled', 'true');
    if (leftBehind && leftBehind.pageId === page.id && leftBehind.cleanKey === page.cleanKey) ({ tool, turns, corners, moved, strokes } = leftBehind);
    leftBehind = null;
    show();
    if (!corners) findCorners();
    if (canErase()) get('clean', 0);
  });

  return {
    root,
    title: 'Edit page',
    back: { label: `Page ${number}`, address: `#${viewerPath}` },
    pieceId,
    destroy() {
      sizeWatcher.disconnect();
      clearTimeout(ringTimer);
      if (page && !finished && !saving && isChanged()) {
        leftBehind = { pageId: page.id, cleanKey: page.cleanKey, tool, turns, corners, moved, strokes };
        host.toast({ kind: 'success', text: 'What you changed isn’t saved yet. Open Edit page again to go on.' });
      }
      for (const made of addresses) URL.revokeObjectURL(made);
    },
  };
}
