// screens/edit-page.js — a piece's pages changed by hand (#/piece/<id>/edit/<page number>), Doop frames 8 to 8f. The viewer's ⋯ opens it.
//
// Three things can be done, one tab each:
//   Corners   the photo, with a round handle on each corner of the page. A finger on a handle, or a fingertip beside it, moves that
//             corner along with it: taken hold of beside the handle, it doesn't hide the spot it is after. Anywhere else a
//             finger moves the page while it is large. Save has the page cleaned again, cut out along the corners.
//   Rotate    each tap on the tab turns the page a quarter to the right.
//   Eraser    the cleaned page. A finger rubs marks out down to white paper. Four sizes, each shown by a dot as large as it is.
// Each has its own Undo, Redo and Reset (undo-steps.js): Reset goes back to how that tool stood when the page was opened.
// Two fingers, or the slider under the page as in the viewer, make the picture larger on every tab (pinch-zoom.js, zoom-slider.js): then
// corners and marks can be hit exactly.
//
// The arrows ‹ › (or the arrow keys) go to the next page, with the same tool; pages still waiting to be cleaned are passed over.
// What was done stays on every page, and one Save keeps it all (Sean, Dec 31, 2026). Only the page on screen has its pictures.
//
// Nothing is changed before Save. Then a cleaned page is rubbed out and turned at once (cleaner.editPage), or, where the
// corners were moved, waits to be cleaned again and stays as it was until that is done (cleaner.cleanAgain). Leaving with
// something done and not saved, by Cancel, a link or Back (a swipe from the screen's edge is Back on Android, and marks often lie
// at a page's edge), asks first: Discard, or Keep editing, which leaves everything as it stood (Doop frame 9; Sean, Dec 30, 2026).
//
// A page that couldn't be cleaned has no Eraser: its corners are what may help it.

import { element, button, icon } from '../dom.js';
import { goTo } from '../router.js';
import { isWaiting } from '../cleaner.js';
import { uprightPhotos } from '../upright-photos.js';
import { MOST, pinchZoom } from '../pinch-zoom.js';
import { zoomSlider } from '../zoom-slider.js';
import { undoSteps } from '../undo-steps.js';
import { pageArrows } from '../page-arrows.js';
import { cleanAgainWords, discardWords, nextToEdit } from '../page-edits.js';
import { isPage, turnedCorners } from '../../../engine/src/given-corners.js';

const TOOLS = [
  { tool: 'corners', words: 'Corners', iconName: 'corners', does: 'Drag a round handle to the page’s corner.' },
  { tool: 'rotate', words: 'Rotate', iconName: 'turn', does: 'Each tap on Rotate is a quarter turn.' },
  { tool: 'eraser', words: 'Eraser', iconName: 'eraser' },
];
const CORNER_NAMES = ['Top left', 'Top right', 'Bottom right', 'Bottom left'];
const NUDGE = 0.002;             // an arrow key moves a corner this share of the photo
const INSET = 0.05;              // where nothing says where the page is, the corners begin this far inside the photo
const GUESS_SIDE = 448;          // pixels: the small picture the page-corner model looks at
const GUESS_SURE = 0.5;          // how sure it must be of a page
const GUESS_WITHIN = 5000;       // milliseconds
const SIZES = [                  // the eraser, in the screen's pixels across
  { across: 8, words: 'Smallest size' }, { across: 16, words: 'Small size' }, { across: 28, words: 'Medium size' }, { across: 40, words: 'Large size' },
];
const UNITS = 1000;              // the drawings over the picture are this many units wide
const POINTS_APART = 0.15;       // of the eraser's width: closer points of a stroke say nothing new
const LARGE_AFTER = 300;         // milliseconds a page stays before its large picture is asked for (its small preview shows at once)
// How finely a picture is drawn: a page's small preview; large enough for the screen; with every dot, for looking closely.
const SMALL = 0, LARGE = 1, WHOLE = 2;

let across = 28;                 // the eraser's size, kept while the app is open
let cameFromViewer = false;      // the viewer opened this screen: leaving is a step back to it

export function openEditPage(pieceId, number) {
  cameFromViewer = true;
  goTo(`/piece/${encodeURIComponent(pieceId)}/edit/${number}`);
}

const SVG = 'http://www.w3.org/2000/svg';
function drawing(name, className) {
  const made = document.createElementNS(SVG, name);
  if (className) made.setAttribute('class', className);
  return made;
}

export function editPageScreen({ host, address, signal, cleaner }) {
  const pieceId = address.id;
  let number = Math.max(1, parseInt(address.subId, 10) || 1);
  const viewerPath = () => `/piece/${encodeURIComponent(pieceId)}/view/${number}`;
  const ownPath = () => `/piece/${encodeURIComponent(pieceId)}/edit/${number}`;
  let piece = null;
  let tool = 'corners';
  // The pages opened here, by their ids, and the one on screen: { page, done, pictures, asked, addresses }.
  const edits = new Map();
  let edit = null;
  let finished = false;          // saved, canceled or discarded

  function editOf(page) {
    if (!edits.has(page.id)) {
      edits.set(page.id, {
        page,
        // What was done with each tool. Corners and strokes are kept as the page lay when it was opened, whichever way it is turned since.
        done: {
          corners: null,           // [x, y, x, y, ...] as shares of the photo; null until they are known
          rotate: undoSteps(0),    // quarter turns to the right, 0 to 3
          eraser: undoSteps([]),   // strokes on the sheet: engine/src/rub-out.js
        },
        pictures: { clean: null, photo: null },   // as the page was opened: { image, dots (how finely it was drawn) }
        asked: new Set(),          // the pictures asked for
        addresses: [],
      });
    }
    return edits.get(page.id);
  }
  // A page left keeps what was done to it, not its pictures: a book's would fill the device's memory.
  function letPicturesGo(its) {
    its.pictures = { clean: null, photo: null };
    its.asked.clear();
    for (const made of its.addresses.splice(0)) URL.revokeObjectURL(made);
  }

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
  function stepButton(iconName, words) {
    const made = element('button', 'scanner-edit-step');
    made.type = 'button';
    made.setAttribute('aria-label', words);
    made.title = words;
    made.append(icon(iconName));
    return made;
  }
  const undo = stepButton('undo', 'Undo');
  const redo = stepButton('redo', 'Redo');
  const reset = button('outlined', 'Reset');
  reset.classList.add('scanner-bar-button');
  const sizes = element('div', 'scanner-edit-sizes');
  sizes.setAttribute('role', 'radiogroup');
  sizes.setAttribute('aria-label', 'Size of the eraser');
  const dots = SIZES.map((size) => {
    const dot = element('button', 'scanner-edit-dot');
    dot.type = 'button';
    dot.setAttribute('role', 'radio');
    dot.setAttribute('aria-label', size.words);
    dot.style.setProperty('--dot', size.across);
    dot.addEventListener('click', () => { across = size.across; showSize(); }, { signal });
    sizes.append(dot);
    return dot;
  });
  function showSize() {
    dots.forEach((dot, index) => dot.setAttribute('aria-checked', String(SIZES[index].across === across)));
  }
  showSize();
  const steps = element('div', 'scanner-edit-steps');
  steps.append(undo, redo);
  row.append(steps, does, sizes, reset);

  const slider = zoomSlider({ most: MOST, to: (scale) => zoom.to(scale), step: (way) => zoom.step(way), signal });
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
  cancel.classList.add('scanner-bar-button', 'scanner-edit-cancel');
  const save = button('filled', 'Save');
  save.classList.add('scanner-bar-button', 'scanner-edit-save');
  const arrows = pageArrows({ turnBy, signal });
  root.append(stage, row, tabs, slider.root, cancel, arrows.previous, arrows.count, arrows.next, save);

  // --- The picture: the photo for the corners, otherwise the cleaned page ---------------------
  const photos = uprightPhotos(host.files, signal);
  const canErase = (page = edit.page) => Boolean(page.clean && page.cleanKey && !page.failed);
  const kindNow = () => (tool === 'corners' || !canErase() ? 'photo' : 'clean');
  let painted = '';

  // A finer picture takes the place of a coarser one, never the other way round.
  async function take(its, kind, dots, pictureAddress) {
    const image = new Image();
    image.src = pictureAddress;
    await image.decode();
    const { pictures } = its;
    if (signal.aborted || its !== edit || (pictures[kind] && pictures[kind].dots >= dots)) return;
    pictures[kind] = { image, dots };
    if (kind === kindNow()) paint();
    if (kind === 'photo') askNeighbors();
  }
  // Answers the picture's address, or null (its page was left while it was made).
  async function made(its, kind, dots) {
    const { page } = its;
    if (kind === 'photo') return dots === WHOLE ? photos.askWhole(page) : photos.ask(page);
    const blob = dots === SMALL ? await host.files.get(page.previewKey) : await cleaner.pagePicture(piece, page, { whole: dots === WHOLE });
    if (!blob || its !== edit || signal.aborted) return null;
    const pictureAddress = URL.createObjectURL(blob);
    its.addresses.push(pictureAddress);
    return pictureAddress;
  }
  function get(kind, dots) {
    const its = edit, what = `${kind} ${dots}`;
    if (its.asked.has(what)) return;
    its.asked.add(what);
    made(its, kind, dots).then((pictureAddress) => (pictureAddress ? take(its, kind, dots, pictureAddress) : its.asked.delete(what))).catch((error) => {
      if (its !== edit || signal.aborted) return;
      console.error('The picture couldn’t be shown:', error);
      its.asked.delete(what);    // (tried again the next time)
      if (!its.pictures[kind] && kind === kindNow()) note.textContent = 'The picture couldn’t be shown. Go back and try again.';
    });
  }
  // The photos of the pages on either side, so that they are there when an arrow is tapped.
  const neighbors = () => [1, -1].map((way) => nextToEdit(piece.pages, number, way, isWaiting)).filter(Boolean).map((at) => piece.pages[at - 1]);
  function askNeighbors() {
    for (const page of neighbors()) photos.ask(page);
  }

  // Draws the picture on its canvas, turned as far as the taps on Rotate say.
  function paint() {
    const kind = kindNow(), picture = edit.pictures[kind], { done } = edit;
    paper.hidden = !picture;
    note.hidden = Boolean(picture);
    if (!picture) return;
    const turns = done.rotate.now, { image, dots } = picture, now = `${edit.page.id} ${kind} ${dots} ${turns}`;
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
    sizes.hidden = !erasing;
    get(kind, kind === 'clean' ? SMALL : LARGE);
    drawAll();
  }

  function drawAll() {
    paint();
    drawCorners();
    drawStrokes();
    showSteps();
  }

  function showSteps() {
    const its = edit.done[tool];
    undo.setAttribute('aria-disabled', String(!its || !its.canUndo));
    redo.setAttribute('aria-disabled', String(!its || !its.canRedo));
    reset.setAttribute('aria-disabled', String(!its || !its.isChanged));
  }
  function goThrough(way) {
    if (!edit || !edit.done[tool] || saving) return;
    edit.done[tool][way]();
    if (tool === 'rotate') zoom.reset();
    drawAll();
  }
  undo.addEventListener('click', () => goThrough('undo'), { signal });
  redo.addEventListener('click', () => goThrough('redo'), { signal });
  reset.addEventListener('click', () => goThrough('reset'), { signal });

  function choose(wanted) {
    if (!edit || saving || (wanted === 'eraser' && !canErase())) return;
    if (wanted === tool && wanted !== 'rotate') return;   // (the page stays as large as it is)
    zoom.reset();
    if (wanted === 'rotate') edit.done.rotate.add((edit.done.rotate.now + 1) % 4);
    tool = wanted;
    show();
  }

  // --- From page to page -------------------------------------------------------------------
  let rest = 0;
  function showPage(wanted) {
    letGo(false);
    zoom.reset();
    if (edit) letPicturesGo(edit);
    number = wanted;
    edit = editOf(piece.pages[number - 1]);
    tabOf.get('eraser').setAttribute('aria-disabled', String(!canErase()));
    if (tool === 'eraser' && !canErase()) tool = 'corners';
    note.textContent = 'Getting the page…';
    document.title = `Edit page ${number} · ${piece.title} · Tutti Score Scanner`;
    goTo(ownPath(), null, { replace: true });
    showNumber();
    photos.order([edit.page, ...neighbors()]);
    show();
    if (!edit.done.corners) findCorners(edit);
    clearTimeout(rest);
    rest = setTimeout(() => { if (canErase()) get('clean', LARGE); }, LARGE_AFTER);
  }
  signal.addEventListener('abort', () => clearTimeout(rest));

  function showNumber() {
    const { pages } = piece;
    arrows.show(number, pages.length, { back: nextToEdit(pages, number, -1, isWaiting) > 0, on: nextToEdit(pages, number, 1, isWaiting) > 0 });
    // Where the count has no room (a very small phone) or no place (an iPad held upright), the link at the top says it.
    const counted = getComputedStyle(arrows.count).display !== 'none';
    if (host.showBack) host.showBack({ label: `Page ${number}${counted ? '' : ` of ${pages.length}`}`, address: `#${viewerPath()}` });
  }

  function turnBy(way) {
    if (!edit || saving) return;
    const wanted = nextToEdit(piece.pages, number, way, isWaiting);
    if (wanted) showPage(wanted);
  }
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    if (event.target.closest && event.target.closest('input, dialog, .scanner-edit-corner')) return;
    event.preventDefault();
    turnBy(event.key === 'ArrowLeft' ? -1 : 1);
  }, { signal });

  // A page that was waiting has been cleaned: it can be edited now.
  signal.addEventListener('abort', cleaner.subscribe((status, change) => {
    if (signal.aborted || saving || change.pieceId !== pieceId || !change.pageChanged) return;
    host.library.get(pieceId).then((found) => {
      if (!found || signal.aborted || saving || !edit) return;
      const at = (found.pages || []).findIndex((page) => page.id === edit.page.id);
      if (at < 0) return;
      piece = found;
      number = at + 1;
      showNumber();
    });
  }));

  // --- Corners -----------------------------------------------------------------------------
  let dragged = null;            // the corners while a finger is moving one, as they are kept
  // As the photo is shown now.
  const cornersNow = () => turnedCorners(dragged || edit.done.corners.now, edit.done.rotate.now);

  function drawCorners() {
    const shown = tool === 'corners' && Boolean(edit.done.corners);
    outline.toggleAttribute('data-hidden', !shown);
    for (const handle of handles) handle.hidden = !shown;
    if (!shown) return;
    const corners = cornersNow();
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

  // The corners with one of them moved to a place on the photo as it is shown, no farther than the photo goes; null where that would
  // lead across the page.
  function withCornerAt(index, x, y) {
    const wanted = cornersNow();
    wanted[2 * index] = Math.min(1, Math.max(0, x));
    wanted[2 * index + 1] = Math.min(1, Math.max(0, y));
    return isPage(wanted) ? turnedCorners(wanted, -edit.done.rotate.now) : null;
  }

  function nudge(event, index) {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!way || !edit || !edit.done.corners || saving) return;
    event.preventDefault();
    const corners = cornersNow(), wanted = withCornerAt(index, corners[2 * index] + way[0] * NUDGE, corners[2 * index + 1] + way[1] * NUDGE);
    if (wanted) edit.done.corners.add(wanted);
    drawCorners();
    showSteps();
  }

  // Where the corners begin: as they were set before, or where the page was found when it was cleaned. A page cleaned before
  // the app kept that: its half of an open book, or what the page-corner model says, or a little inside the photo.
  async function findCorners(its) {
    const { page } = its;
    const known = page.corners || page.outline;
    let found = known ? turnedCorners(known, (page.rotation || 0) / 90) : null;
    if (!found) {
      const [from, to] = page.side === 'left' ? [INSET, 0.5] : page.side === 'right' ? [0.5, 1 - INSET] : [INSET, 1 - INSET];
      found = [from, INSET, to, INSET, to, 1 - INSET, from, 1 - INSET];
      if (from + to === 1) {
        const seen = await askCornerModel(page).catch(() => null);
        if (!seen && its !== edit) return;   // (the page was left before its photo was there: looked for again the next time)
        found = seen || found;
      }
    }
    if (signal.aborted || its.done.corners) return;
    its.done.corners = undoSteps(found);
    if (its !== edit) return;
    drawCorners();
    showSteps();
  }
  async function askCornerModel(page) {
    const pictureAddress = await photos.ask(page);
    if (!pictureAddress) return null;
    const image = new Image();
    image.src = pictureAddress;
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
  // One stroke as a line over the page, the way it is turned now. (Its width is a share of the sheet's width as it was opened, which is
  // its height once it is turned.)
  function lineOf({ points, wide }) {
    const turns = edit.done.rotate.now, high = canvas.height / canvas.width, line = drawing('polyline');
    line.setAttribute('points', turnedCorners(points, turns).map((share, k) => (k % 2 ? share * high : share) * UNITS).join(' '));
    line.setAttribute('stroke-width', wide * (turns % 2 ? high : 1) * UNITS);
    return line;
  }
  function drawStrokes() {
    rubbed.toggleAttribute('data-hidden', kindNow() !== 'clean');
    rubbed.replaceChildren(...edit.done.eraser.now.map(lineOf));
  }

  function showRing(x, y) {
    const box = stage.getBoundingClientRect();
    ring.style.setProperty('--ring-x', x - box.left);
    ring.style.setProperty('--ring-y', y - box.top);
    ring.style.setProperty('--ring-size', across);
    ring.hidden = false;
  }

  // --- One finger: a corner or the eraser. A second one ends it (the two then make the page larger) ----------------
  // { id, x, y, box, index, from } for a corner; { id, x, y, box, stroke, line } for the eraser. x, y: where the finger came down, or where
  // the stroke has its last point; box: where the picture lies on the screen.
  let held = null;

  function letGo(keep) {
    if (!held) return;
    if (keep && held.stroke) edit.done.eraser.add([...edit.done.eraser.now, held.stroke]);
    if (keep && dragged) edit.done.corners.add(dragged);
    held = null;
    dragged = null;
    ring.hidden = true;
    drawCorners();
    drawStrokes();
    showSteps();
  }

  // A place on the screen, on the sheet as it was opened.
  const onTheSheet = (box, x, y) => turnedCorners([(x - box.left) / box.width, (y - box.top) / box.height], -edit.done.rotate.now);

  function addPoint(x, y) {
    const { box, stroke } = held;
    held.x = x;
    held.y = y;
    stroke.points.push(...onTheSheet(box, x, y));
    const line = lineOf(stroke);
    if (held.line) held.line.replaceWith(line); else rubbed.append(line);
    held.line = line;
  }

  stage.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary) { letGo(false); return; }
    if (event.button !== 0 || paper.hidden || saving) return;
    const box = paper.getBoundingClientRect(), finger = { id: event.pointerId, x: event.clientX, y: event.clientY, box };
    if (tool === 'corners') {
      const index = handles.indexOf(event.target);
      if (index < 0) return;     // (beside the handles the page is the device's own to scroll)
      const corners = cornersNow();
      held = { ...finger, index, from: [corners[2 * index], corners[2 * index + 1]] };
    } else if (tool === 'eraser') {
      held = { ...finger, stroke: { points: [], wide: across / (edit.done.rotate.now % 2 ? box.height : box.width) } };
      addPoint(event.clientX, event.clientY);
      showRing(event.clientX, event.clientY);
    } else return;
    stage.setPointerCapture(event.pointerId);
  }, { signal });

  stage.addEventListener('pointermove', (event) => {
    if (!held || event.pointerId !== held.id) return;
    const { box, from, index } = held, x = event.clientX, y = event.clientY;
    if (from) {
      const wanted = withCornerAt(index, from[0] + (x - held.x) / box.width, from[1] + (y - held.y) / box.height);
      if (wanted) { dragged = wanted; drawCorners(); }
      return;
    }
    showRing(x, y);
    if (Math.hypot(x - held.x, y - held.y) >= across * POINTS_APART) addPoint(x, y);
  }, { signal });
  stage.addEventListener('pointerup', (event) => { if (held && event.pointerId === held.id) letGo(true); }, { signal });
  stage.addEventListener('pointercancel', (event) => { if (held && event.pointerId === held.id) letGo(false); }, { signal });

  const zoom = pinchZoom({
    strip: stage,
    signal,
    doubleTap: false,
    pageNow: () => (paper.hidden ? null : { holder: place, image: paper }),
    begin: () => letGo(false),
    close: () => get(kindNow(), WHOLE),
    shown: (scale) => slider.show(scale),
  });
  let stageSize = '';
  const sizeWatcher = new ResizeObserver(() => {
    const now = `${stage.clientWidth} ${stage.clientHeight}`;
    if (now === stageSize) return;
    stageSize = now;
    letGo(false);
    zoom.reset();
    if (edit) showNumber();
  });
  sizeWatcher.observe(stage);

  // --- Save and Cancel -----------------------------------------------------------------------
  let saving = false;
  const isMoved = ({ done }) => Boolean(done.corners) && done.corners.isChanged;
  const isChanged = (its) => isMoved(its) || its.done.rotate.isChanged || its.done.eraser.isChanged;
  const changed = () => [...edits.values()].filter(isChanged);
  const numberOf = (its) => piece.pages.findIndex((page) => page.id === its.page.id) + 1;
  const numbersOf = (some) => some.map(numberOf).sort((one, other) => one - other);

  // To the viewer, on the page that was on screen here.
  function leave() {
    finished = true;
    if (!cameFromViewer) { goTo(viewerPath(), null, { replace: true }); return; }
    const path = viewerPath();
    window.addEventListener('hashchange', () => goTo(path, null, { replace: true }), { once: true });
    window.history.back();
  }

  // Something was done that Save hasn't kept: the question comes first. go() leaves, once the answer is Discard.
  let asking = false;
  const hasUnsaved = () => !finished && !saving && changed().length > 0;
  async function askBefore(go) {
    if (asking) return;
    asking = true;
    const sure = await host.ask({ title: discardWords(numbersOf(changed()), number), text: 'They haven’t been saved.', action: 'Discard', other: 'Keep editing', danger: true });
    asking = false;
    if (!sure || signal.aborted) return;
    finished = true;
    go();
  }
  // Back: the address is another one already. This page's own is put back, and Discard then goes where Back led.
  function holds() {
    if (!hasUnsaved()) return false;
    letGo(false);
    window.history.pushState(null, '', `#${ownPath()}`);
    askBefore(() => (cameFromViewer ? leave() : window.history.back()));
    return true;
  }
  // A link: "← Page 2", or the line in the top bar that says what is being cleaned.
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.defaultPrevented || !hasUnsaved()) return;
    event.preventDefault();
    const { hash } = link;
    askBefore(() => (hash === `#${viewerPath()}` ? leave() : goTo(hash.slice(1))));
  }, { signal });

  // Answers false when there is nothing to change yet: the page is being cleaned.
  function keepOne(its) {
    const { page, done } = its, opened = page.rotation || 0, turns = done.rotate.now, rotation = (opened + 90 * turns) % 360;
    if (isMoved(its)) return cleaner.cleanAgain(pieceId, page.id, { rotation, corners: turnedCorners(done.corners.now, 4 - opened / 90) });
    if (!canErase(page)) return cleaner.cleanAgain(pieceId, page.id, { rotation });
    return cleaner.editPage(pieceId, page.id, { strokes: done.eraser.now, quarters: turns });
  }

  async function keep() {
    if (!edit || saving) return;
    const keeping = changed();
    if (keeping.length === 0) { leave(); return; }
    const losing = keeping.filter((its) => isMoved(its) && (its.done.eraser.now.length > 0 || its.page.erased));
    if (losing.length > 0) {
      const sure = await host.ask({ ...cleanAgainWords(numbersOf(losing), number), action: 'Clean again', other: 'Not now' });
      if (!sure || signal.aborted) return;
    }
    letGo(false);
    showSaving(true);
    const busy = [];               // (pages that were being cleaned)
    let now = null;
    try {
      // (all of them, also when the screen is left in the middle; the pages to be cleaned again come last: nothing then runs beside the others' work)
      for (now of keeping.sort((one, other) => Number(isMoved(one)) - Number(isMoved(other)))) {
        if (!await keepOne(now)) busy.push(now);
        edits.delete(now.page.id);
      }
      if (busy.length > 0) host.toast({ kind: 'error', text: busy.length === 1 ? `Page ${numberOf(busy[0])} is being cleaned, so it couldn’t be changed. Try again once it’s done.` : 'Some pages are being cleaned, so they couldn’t be changed. Try again once they’re done.' });
      if (!signal.aborted) leave();
    } catch (error) {
      console.error('The page couldn’t be saved:', error);
      host.toast({ kind: 'error', text: 'The changes couldn’t be saved. There may not be enough room on this device. Try again.' });
      // What was kept is kept; the page that couldn't be is shown, with what was done to it.
      piece = await host.library.get(pieceId) || piece;
      if (signal.aborted) return;
      showSaving(false);
      showPage(numberOf(now));
    }
  }
  function showSaving(on) {
    saving = on;
    save.textContent = on ? 'Saving…' : 'Save';
    root.toggleAttribute('data-saving', on);
    for (const each of [save, cancel]) each.setAttribute('aria-disabled', String(on));
  }
  save.addEventListener('click', keep, { signal });
  cancel.addEventListener('click', () => { if (saving) return; if (hasUnsaved()) askBefore(leave); else leave(); }, { signal });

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
    showPage(number);
  });

  // The address changed to another page of the piece (its own arrows, or a link): shown here.
  function update(newAddress) {
    if (newAddress.sub !== 'edit' || newAddress.id !== pieceId) return false;
    const wanted = Math.max(1, parseInt(newAddress.subId, 10) || 1);
    if (edit && !saving && wanted !== number && piece.pages[wanted - 1] && !isWaiting(piece.pages[wanted - 1])) showPage(wanted);
    return true;
  }

  return {
    root,
    title: 'Edit page',
    back: { label: `Page ${number}`, address: `#${viewerPath()}` },
    pieceId,
    update,
    holds,
    destroy() {
      sizeWatcher.disconnect();
      cameFromViewer = false;
      for (const its of edits.values()) letPicturesGo(its);
    },
  };
}
