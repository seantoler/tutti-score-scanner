// cleaning-worker.js — cleans photos in the background, off the page's own
// thread, so the screens stay smooth while the engine works.
//
// It runs as a Web Worker (cleaner.js starts it) and does only image work:
// it never touches storage or the screen. Two kinds of message come in:
//
//   { type: 'clean', job, photo, pages, otherWidths, onePass, threads }
//       pages: 1 or 2 where the person said what the photo shows, one page or both pages of an open book; the photo is then
//       never split otherwise (engine/src/chosen-pages.js). Nothing: the photo itself is asked.
//       again: { corners, rotation } where the person set the page's corners or turned the photo (the viewer's Edit page): this
//       one page is cleaned, cut out along its corners (engine/src/given-corners.js), and nothing about the photo is asked.
//       onePass (for timing trials): show the model the page once, not also mirrored.
//       threads (for timing trials): how many threads the model is to use, where the page allows several.
//       hostModel: true when the host can run the flattening model itself (host-contract.js, flattenWith). The
//       worker then asks for it: { type: 'flatten', job, input } goes out, input being the model's picture as base64
//       text, and { type: 'flattened', job, answers, cores, phone } or { ..., problem } comes back. Where that fails, the model is
//       run here, as on the web.
//       photo: the photo's Blob; otherWidths: the sizes ({ Wr, pre, ct, cb })
//       of the piece's pages already cleaned, so the preview is sized like them.
//       → { type: 'progress', job, fraction }   now and then, 0 to 1
//       → { type: 'cleaned', job, pages: [{ side, error } or
//            { side, rotation, outline, data, preview }] }
//         rotation: how the photo is turned (degrees clockwise) to stand the way the page reads;
//         outline: the page's four corners in the photo as it was taken, as shares of its width and height;
//         plus timing: { total, read, readSteps, model, draw, engine, preview } in milliseconds (readSteps: readPhoto's steps; draw: the flat copy drawn after the
//         model has answered), usedModel, threads, native (true when the host ran the model), phone (what the host said of the phone then), paces (paces(), before and after the work), and the photo's own
//         size (photoWidth, photoHeight).
//         data: the cleaned page and its measurements (see pageData below),
//         its pixels squeezed (squeezed: true; about a fourteenth of their size, a page being mostly white) and
//         handed over without copying as an ArrayBuffer; a page with
//         printed color (a tinted box, a picture) also has colorRegions and
//         colorPixels, squeezed too, to be handed back with it for a preview or the PDF. They may come back as Blobs,
//         and unsqueezed: pages cleaned before Dec 31, 2026 were kept so;
//         preview: a PNG of the page as it will look in the PDF, small.
//
//   { type: 'warm', job, hostModel }   load the flattening model now (nothing to do with hostModel: the host has its own). Answer: { type: 'warmed', job, usedModel }.
//   { type: 'pdfPage', job, page, staffWidths, mode }
//       page: a cleaned page's data; staffWidths: the sizes of all the piece's cleaned pages; mode 'color' or 'bw'.
//       → { type: 'pdfPage', job, image }   the page as the PDF holds it (engine/src/pdf-file.js, page). One page at a time, so
//         that a long book never stands in memory whole; cleaner.js puts the file together.
//   { type: 'preview', job, page, staffWidths, shrink }
//       → { type: 'previewed', job, preview }   the page drawn again when the
//         piece's other pages change the shared staff width, or larger for the
//         viewer (shrink 2: 1350 × 1800 instead of 675 × 900; the other way round for a page of a sideways book).
//   { type: 'edit', job, page, staffWidths, strokes, quarters }
//       → { type: 'edited', job, data, preview }   the page with what was rubbed out gone (strokes: engine/src/rub-out.js), then
//         turned clockwise by that many quarters (exactly: nothing is redrawn), as a cleaned page's data and its new small preview.
//
// Every failure answers { type: 'failed', job, message }.
//
// The steps are the ones prototypes/score-flattener-phone.html uses (and
// CLAUDE.md's Engine API): find which way up the music is on a small copy,
// turn the full photo upright at about 4272 px tall, clean it, then draw
// each page at the size it will have in the PDF.
//
// When the page-flattening model's file is in app/models/ (see its README
// and docs/MODEL-FLATTENING.md), each page is first unrolled by the model
// and the engine then does the fine work. The model runs here, on the
// device, with the saved copy of ONNX Runtime Web in app/vendor/. Without
// the file, or if the model can't start, the engine works alone as before.

import { processImage, compose, composeColor, composeTintsAsPaper, detectLayout, downscale, deflate, toBits600, DPI } from '../../engine/src/score-engine.js';
import { packRegions, unpackRegions, downscaleColor } from '../../engine/src/color-layer.js';
import { turnedByQuarters, asWholeSheet } from '../../engine/src/turn-page.js';
import { modelFlatten, cropPage, MODEL_INPUT } from '../../engine/src/model-flatten.js';
import { smallSums } from '../../engine/src/compiled-passes.js';
import { sheetFor, sheetOfPage } from '../../engine/src/sheet-size.js';
import { layoutAsChosen } from '../../engine/src/chosen-pages.js';
import { cornersOfMap, cutToCorners, turnedCorners } from '../../engine/src/given-corners.js';
import { rubbedOut } from '../../engine/src/rub-out.js';
import { sharedStaffWidth, PAGE_WIDTH_INCHES, PAGE_HEIGHT_INCHES } from './staff-width.js';

// The sheet a cleaned page is set on, in pixels: upright, or on its side for a page of a sideways book (sheet-size.js).
function sheetPixels(page) {
  const { pageW, pageH } = sheetOfPage(page);
  return [Math.round(pageW * DPI), Math.round(pageH * DPI)];
}

const PREVIEW_SHRINK = 4;            // 2700 × 3600 drawn as 675 × 900
const LAYOUT_COPY_SIDE = 1600;       // the small copy used to find the page(s)
const UPRIGHT_HEIGHT = 4272;         // the height the engine is tuned for
const IOS_MOST_PIXELS = 16e6;        // iOS Safari draws nothing on a canvas over about 16.7 million pixels

const MODEL_FILE = new URL('../models/flattener-dewarp.onnx', import.meta.url);
const RUNTIME_FOLDER = new URL('../vendor/onnxruntime/', import.meta.url);

// How many processor cores the model may use at once. More than one needs the page to be "cross-origin
// isolated", which the service worker sees to from the second visit on (service-worker.js); the Android app
// has no service worker, so it stays at one. At most MOST_THREADS: a phone has a few fast cores and several
// slow ones, and the slow ones hold the fast ones back. Safari stays at one until it has been tried on the
// iPad (a model that cannot start there would leave every page waiting).
const MOST_THREADS = 4;
const THREADS_START_WITHIN = 30000; // a start with several threads that takes longer than this is given up
function threadsFor(asked) {
  if (!self.crossOriginIsolated) return 1;
  const agent = self.navigator.userAgent || '';
  const safari = /AppleWebKit/.test(agent) && !/Chrome|Chromium|Edg\//.test(agent);
  if (safari && !asked) return 1;
  const cores = self.navigator.hardwareConcurrency || 1;
  return Math.max(1, Math.min(asked || MOST_THREADS, cores));
}

// Starts the model with a number of threads. `copy` names a fresh copy of the runtime, because one that
// failed to start with several threads cannot be started again with one.
async function startModel(bytes, threads, copy) {
  const ort = await import(new URL(`ort.wasm.min.mjs${copy}`, RUNTIME_FOLDER).href);
  ort.env.wasm.wasmPaths = RUNTIME_FOLDER.href;
  ort.env.wasm.numThreads = threads;
  const session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
  const inputName = session.inputNames[0];
  const outputName = session.outputNames[0];
  const infer = async (input) => {
    const tensor = new ort.Tensor('float32', input, [1, 3, MODEL_INPUT.height, MODEL_INPUT.width]);
    return (await session.run({ [inputName]: tensor }))[outputName].data;
  };
  infer.threads = ort.env.wasm.numThreads || 1; // (the runtime lowers it to 1 by itself where threads are not allowed)
  return infer;
}

// The function that runs the model, or null when there is no model file or
// it can't start here. Worked out the first time a photo is cleaned. A load that fails (a dropped
// connection the first time, or too little memory for a moment) is tried again with the next photo,
// up to MOST_LOAD_TRIES times in all, so one bad moment doesn't leave every later page without the
// model (audit A3, Dec 22, 2026).
//   askedThreads   for timing trials (?threads=2): how many threads to use, where the page allows more than one
const MOST_LOAD_TRIES = 3;
let modelReady = null;
let failedLoads = 0;
function loadModel(askedThreads) {
  if (!modelReady) {
    modelReady = (async () => {
      const found = await fetch(MODEL_FILE);
      if (!found.ok) return null;
      const bytes = new Uint8Array(await found.arrayBuffer());
      const threads = threadsFor(askedThreads);
      if (threads > 1) {
        // Several threads: if that fails or hangs, one thread, as before.
        const slow = new Promise((resolve) => { setTimeout(() => resolve(null), THREADS_START_WITHIN); });
        const started = await Promise.race([startModel(bytes, threads, '').catch(() => null), slow]);
        if (started) return started;
        return startModel(bytes, 1, '?single');
      }
      return startModel(bytes, 1, '');
    })().catch(() => null).then((infer) => {
      if (!infer) {
        failedLoads += 1;
        if (failedLoads < MOST_LOAD_TRIES) modelReady = null; // (tried again next time)
      }
      return infer;
    });
  }
  return modelReady;
}

// The model as the host runs it (hostModel): the picture goes out as base64 text, since that is how it has to cross into native
// code, and the answers for it and for its mirror image come back the same way.
const hostAnswers = new Map();   // job → { resolve, reject }
let hostModelFailed = false;     // once it has, the model is run here for as long as this worker lives
function hostInfer(job) {
  const infer = async () => { throw new Error('the host’s model answers for the page and its mirror image together'); };
  infer.both = async (input) => {
    const answered = new Promise((resolve, reject) => { hostAnswers.set(job, { resolve, reject }); });
    postMessage({ type: 'flatten', job, input: toBase64(new Uint8Array(input.buffer, input.byteOffset, input.byteLength)) });
    const { answers, cores, phone } = await answered;
    infer.threads = cores;
    infer.phone = phone;
    const text = atob(answers);
    const bytes = new Uint8Array(text.length);
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = text.charCodeAt(index);
    const numbers = new Float32Array(bytes.buffer);
    return [numbers.subarray(0, numbers.length / 2), numbers.subarray(numbers.length / 2)];
  };
  infer.threads = 0;
  infer.native = true;
  return infer;
}
function toBase64(bytes) {
  const parts = [];
  for (let start = 0; start < bytes.length; start += 24576) parts.push(btoa(String.fromCharCode(...bytes.subarray(start, start + 24576))));
  return parts.join('');
}

// True when a canvas came back empty (every pixel see-through): what iOS
// Safari gives for a canvas past its limit instead of an error.
function isBlank(rgba, width, height) {
  for (let row = 1; row < 8; row += 1) {
    const y = Math.floor((height * row) / 8);
    for (let column = 1; column < 8; column += 1) {
      const x = Math.floor((width * column) / 8);
      if (rgba[(y * width + x) * 4 + 3] !== 0) return false;
    }
  }
  return true;
}

// How much a photo is scaled so that it stands about 4272 px tall, given its height once upright.
function uprightScale(height) {
  return Math.min(1.6, Math.max(0.6, UPRIGHT_HEIGHT / height));
}
// The photo (its file, or already opened) at another size, or null where the browser can't make it.
function scaledCopy(photo, width, height, scale) {
  return createImageBitmap(photo, { resizeWidth: Math.round(width * scale), resizeHeight: Math.round(height * scale), resizeQuality: 'high' }).catch(() => null);
}

// The photo's pixels, turned upright and scaled for the engine. steps: how long each part took, in milliseconds, for the test log
// (open: opening the file; turn: working out which way up it is and which pages it shows; full: the copy the engine works on).
async function readPhoto(photo, pages, again) {
  const began = performance.now();
  const opened = await createImageBitmap(photo);
  const isOpen = performance.now(), steps = { open: isOpen - began, turn: 0, full: 0 };
  const upright = async (...asked) => { const from = performance.now(), read = await uprightPhoto(photo, ...asked); steps.turn = from - isOpen; steps.full = performance.now() - from; return { ...read, steps }; };
  const fullWidth = opened.width;
  const fullHeight = opened.height;
  if (again) {   // (the person has said all there is to ask)
    opened.close();
    return upright(fullWidth, fullHeight, { rot: again.rotation || 0, parts: [[0, 1]], only: true }, () => null);
  }
  // A tall photo nearly always is the right way up, so its full-size copy is begun at once, in the background, while
  // the small copy is looked at. A wide one is as likely a page lying on its side as two pages side by side, and the
  // two need different sizes: the photo is kept open and its one copy made below, once it is known which.
  const wide = fullWidth > fullHeight;
  const early = wide ? null : scaledCopy(photo, fullWidth, fullHeight, uprightScale(fullHeight));

  // 1. A small copy, to work out which way up the music is and where the page(s) are.
  const shrink = LAYOUT_COPY_SIDE / Math.max(fullWidth, fullHeight);
  const smallWidth = Math.round(fullWidth * shrink);
  const smallHeight = Math.round(fullHeight * shrink);
  const smallBitmap = await createImageBitmap(opened, { resizeWidth: smallWidth, resizeHeight: smallHeight, resizeQuality: 'high' });
  const smallCanvas = new OffscreenCanvas(smallWidth, smallHeight);
  const smallContext = smallCanvas.getContext('2d', { willReadFrequently: true });
  smallContext.drawImage(smallBitmap, 0, 0);
  smallBitmap.close();
  if (!wide) opened.close();
  const small = smallContext.getImageData(0, 0, smallWidth, smallHeight).data;
  const layout = layoutAsChosen(detectLayout(small, smallWidth, smallHeight), pages, small, smallWidth, smallHeight);

  // 2. The full photo.
  return upright(fullWidth, fullHeight, layout, async (scale, turnedSideways) => {
    const begun = await (wide ? scaledCopy(opened, fullWidth, fullHeight, scale) : early);
    if (wide) opened.close();
    else if (turnedSideways && begun) { begun.close(); return null; }
    return begun;
  });
}

// The full photo, turned upright, scaled so the page is about 4272 px tall.
//   copyAt(scale, turnedSideways)   its copy at that size where one was begun already, or null
async function uprightPhoto(photo, fullWidth, fullHeight, layout, copyAt) {
  const turnedSideways = layout.rot === 90 || layout.rot === 270;
  const uprightHeight = turnedSideways ? fullWidth : fullHeight;
  let scale = uprightScale(uprightHeight);
  let begun = await copyAt(scale, turnedSideways);   // (null where it failed, or once it has been used)
  // The engine is tuned for this size, so it is kept wherever the browser
  // allows it. Where it doesn't (iOS Safari's canvas limit), the canvas
  // comes back blank or throws: try again at a size it allows.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const drawWidth = Math.round(fullWidth * scale);
    const drawHeight = Math.round(fullHeight * scale);
    const width = turnedSideways ? drawHeight : drawWidth;
    const height = turnedSideways ? drawWidth : drawHeight;
    try {
      const bitmap = begun || await createImageBitmap(photo, { resizeWidth: drawWidth, resizeHeight: drawHeight, resizeQuality: 'high' });
      begun = null;
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.imageSmoothingEnabled = false;   // (drawn at its own size, only turned: every pixel lands on one of the canvas's, and smoothing would only take time)
      context.translate(width / 2, height / 2);
      context.rotate((layout.rot * Math.PI) / 180);
      context.drawImage(bitmap, -drawWidth / 2, -drawHeight / 2);
      bitmap.close();
      const rgba = context.getImageData(0, 0, width, height).data;
      if (isBlank(rgba, width, height)) throw new Error('blank canvas');
      return { rgba, width, height, layout, photoWidth: fullWidth, photoHeight: fullHeight };
    } catch {
      const pixels = fullWidth * fullHeight * scale * scale;
      scale *= pixels > IOS_MOST_PIXELS ? Math.sqrt(IOS_MOST_PIXELS / pixels) * 0.98 : 0.85;
    }
  }
  throw new Error('This photo is too large for this browser.');
}

// What is kept of a cleaned page: its pixels and the measurements compose() needs. A page with
// printed color also keeps where its colored places are (colorRegions, a short list) and their
// pixels (colorPixels): engine/src/color-layer.js.
function pageData(page) {
  const data = {
    pixels: page.buf.buffer,
    W: page.W, H: page.H, X0: page.X0, Wr: page.Wr,
    top: page.top, bot: page.bot, ct: page.ct, cb: page.cb,
    how: page.how, staves: page.staves, pre: page.pre, once: page.once,
  };
  if (page.color && page.color.regions.length) {
    const packed = packRegions(page.color.regions);
    data.colorRegions = packed.list;
    data.colorPixels = packed.bytes.buffer;
  }
  return data;
}

// The page as the engine knows it, from what was kept of it.
function pageFrom(data) {
  const page = { ...data, buf: new Uint8Array(data.pixels) };
  if (data.colorRegions && data.colorPixels) page.color = { regions: unpackRegions(data.colorRegions, new Uint8Array(data.colorPixels)) };
  return page;
}

// A page's data as it is kept: its pixels squeezed. (9.1 MB a page otherwise: a book of 184 pages took 1.7 GB of the phone.)
async function squeezed(data) {
  const kept = { ...data, squeezed: true, pixels: (await deflate(new Uint8Array(data.pixels))).buffer };
  if (data.colorPixels) kept.colorPixels = (await deflate(new Uint8Array(data.colorPixels))).buffer;
  return kept;
}

// A kept page's data with its pixels as they were, whether they come as Blobs or buffers, squeezed or not.
async function opened(data) {
  const open = (pixels) => {
    const kept = pixels instanceof Blob ? pixels : new Blob([pixels]);
    return data.squeezed ? new Response(kept.stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer() : kept.arrayBuffer();
  };
  const { squeezed: _wasSqueezed, ...page } = data;
  page.pixels = await open(data.pixels);
  if (data.colorPixels) page.colorPixels = await open(data.colorPixels);
  return page;
}

// The page as it will look in the PDF, small, as a PNG: in color where the page has printed color.
async function previewOf(data, staffWidth, shrink = PREVIEW_SHRINK) {
  const page = pageFrom(data);
  const [sheetWidth, sheetHeight] = sheetPixels(page);
  const full = compose(page, sheetWidth, sheetHeight, staffWidth);
  const inColor = composeColor(page, full, sheetWidth, sheetHeight);
  const small = inColor ? downscaleColor(inColor, sheetWidth, sheetHeight, shrink) : downscale(full, sheetWidth, sheetHeight, shrink);
  const canvas = new OffscreenCanvas(small.w, small.h);
  canvas.getContext('2d').putImageData(new ImageData(small.data, small.w, small.h), 0, 0);
  return canvas.convertToBlob({ type: 'image/png' });
}

const otherSide = (side) => (side === 'left' ? 'right' : 'left');

async function clean(message) {
  const { job } = message;
  const progress = (fraction) => postMessage({ type: 'progress', job, fraction });
  progress(0.05);
  const readStarted = performance.now();
  const { rgba, width, height, layout, photoWidth, photoHeight, steps: readSteps } = await readPhoto(message.photo, message.pages, message.again);
  const readTime = performance.now() - readStarted;
  progress(0.2);

  // keepColor: printed tints and pictures are kept in color (Sean, Dec 19, 2026: automatically). A finger
  // or a clip is then told from print by where it reaches: the sheet's side, or past the paper's edge or fold.
  const options = { profile: 'phone', eraseColor: true, keepColor: true, pageW: PAGE_WIDTH_INCHES, pageH: PAGE_HEIGHT_INCHES };
  if (message.again) options.wayUp = false;   // (the person saw which way up it stands)
  const corners = message.again && message.again.corners ? turnedCorners(message.again.corners, layout.rot / 90) : null;
  const pacesBefore = paces();
  const started = performance.now();
  let modelTime = 0;
  let drawTime = 0;
  let pages;
  let infer = message.hostModel && !hostModelFailed ? hostInfer(job) : await loadModel(message.threads);
  if (infer) {
    // The page unrolled by the model; where the host can't run it after all, by the model here.
    const flattened = async (crop, options) => {
      try {
        return await modelFlatten(crop.data, crop.w, crop.h, infer, options);
      } catch (error) {
        if (!infer.native) throw error;
        console.warn('The phone couldn’t run the flattening model itself:', error);
        hostModelFailed = true;
        infer = await loadModel(message.threads);
        if (!infer) throw error;
        return modelFlatten(crop.data, crop.w, crop.h, infer, options);
      }
    };
    // Each page: cut out of the photo, unrolled by the model, finished by the engine.
    pages = [];
    // (an open sideways book with both its pages whole in the photo has one part here: the model tells of the
    // second page as the first is done, and it is added to the list then)
    const parts = layout.parts.map((part) => ({ part }));
    for (let index = 0; index < parts.length; index += 1) {
      const { part, keep } = parts[index];
      const share = (step) => progress(0.2 + (0.7 * (index + step)) / parts.length);
      // A photo of one page goes to the model whole: the model finds the sheet itself, and a crop made
      // first can cut the page where a hand or a lamp's glare sits beside it. Only a two-page photo is split.
      // Where the person set the corners, everything outside them is left out.
      const crop = corners ? cutToCorners(rgba, width, height, corners) : layout.parts.length === 1 ? cropPage(rgba, width, height, [0, 1], 0) : cropPage(rgba, width, height, part);
      const modelStarted = performance.now();
      const timed = { outH: UPRIGHT_HEIGHT, mirrorToo: infer.native || !message.onePass, keep, whole: Boolean(corners), answered: () => { modelTime += performance.now() - modelStarted; } };
      const flat = await flattened(crop, timed);
      drawTime += performance.now() - modelStarted;
      share(0.4);
      // source: the engine works things out on the model's flat copy, then draws the page once from the upright photo
      const source = { rgba: crop.data, w: crop.w, h: crop.h, map: flat.map, fold: flat.fold, frame: { x: -crop.x0, y: -(crop.y0 || 0), w: width, h: height } };
      if (layout.only) flat.facing = null;   // (the person said which pages there are)
      if (flat.facing) parts.splice(index + 1, 0, { part, keep: flat.facing });
      const [page] = processImage(flat.data, flat.w, flat.h, { ...options, ...sheetFor(flat.w, flat.h), parts: [[0, 1]], preflattened: true, source });
      const outline = turnedCorners(cornersOfMap(flat.map, crop, width, height), 4 - layout.rot / 90);
      pages.push({ ...page, outline, side: keep || (flat.facing ? otherSide(flat.facing) : parts.length === 1 ? 'single' : index === 0 ? 'left' : 'right') });
      share(1);
    }
    // (the photo was upside down and the engine turned both its pages over: then left was right)
    if (pages.length > 1 && pages.every((page) => page.turnedOver)) for (const page of pages) page.side = otherSide(page.side);
    if (pages.length > 1) pages.sort((first, second) => first.side.localeCompare(second.side));   // left before right
    drawTime -= modelTime;
  } else {
    // The engine reports each stage; each report moves the bar a little toward 90%.
    let reports = 0;
    const cut = corners ? cutToCorners(rgba, width, height, corners) : { data: rgba, w: width, h: height };
    pages = processImage(cut.data, cut.w, cut.h, { ...options, layout: 'auto', parts: layout.parts }, () => {
      reports += 1;
      progress(Math.min(0.9, 0.2 + reports * 0.06));
    });
  }
  const workTime = performance.now() - started;
  const pacesAfter = paces();

  const cleanedWidths = pages.filter((page) => !page.error);
  const staffWidth = sharedStaffWidth([...message.otherWidths, ...cleanedWidths]);
  const answer = [];
  const handOver = [];
  for (const page of pages) {
    const rotation = (layout.rot + (page.turnedOver ? 180 : 0)) % 360;
    if (page.error) {
      answer.push({ side: page.side, rotation, outline: page.outline, error: page.error });
      continue;
    }
    const whole = pageData(page), preview = await previewOf(whole, staffWidth), data = await squeezed(whole);
    answer.push({ side: page.side, rotation, outline: page.outline, data, preview, staffWidth });
    handOver.push(data.pixels);
    if (data.colorPixels) handOver.push(data.colorPixels);
  }
  // How long each part took, for the ?timing message: reading the photo (opening it, turning it upright),
  // the model, the engine, and making the small picture of each page.
  const previewTime = performance.now() - started - workTime - pacesAfter.took;
  const timing = {
    total: readTime + workTime + previewTime, read: readTime, readSteps, model: modelTime, draw: drawTime, engine: workTime - modelTime - drawTime, preview: previewTime,
    usedModel: Boolean(infer), threads: infer ? infer.threads : 0, native: Boolean(infer && infer.native), phone: (infer && infer.phone) || null, paces: [pacesBefore.script, pacesAfter.script], compiledPaces: pacesBefore.compiled === null ? null : [pacesBefore.compiled, pacesAfter.compiled], photoWidth, photoHeight,
  };
  postMessage({ type: 'cleaned', job, pages: answer, timing }, handOver);
}

// How long the same few sums take at this moment, in milliseconds for 20 million rounds: how fast the device lets this worker go,
// for the test log. Done twice, in JavaScript (script) and by the engine's compiled code (compiled; null where there is none): a
// device that is slow at the one alone holds back JavaScript, one that is slow at both runs this worker on its slow cores. A quarter
// of the rounds is enough to tell. took: how long it all took. (The Android app does the same sums outside the web view: PhoneSpeed.kt.)
const PACE_ROUNDS = 5000000;
function paces() {
  const began = performance.now();
  let sum = 1;
  for (let round = 0; round < PACE_ROUNDS; round += 1) sum = (Math.imul(sum, 1103515245) + 12345 + (sum >>> 16)) | 0;
  const script = performance.now() - began + (sum === 0 ? 1e-9 : 0);   // (the sum is used, or the sums could be left out)
  const compiledBegan = performance.now();
  const compiled = smallSums(PACE_ROUNDS) === null ? null : performance.now() - compiledBegan;
  return { script: 4 * script, compiled: compiled === null ? null : 4 * compiled, took: performance.now() - began };
}

async function redraw(message) {
  const preview = await previewOf(await opened(message.page), sharedStaffWidth(message.staffWidths), message.shrink || PREVIEW_SHRINK);
  postMessage({ type: 'previewed', job: message.job, preview });
}

// A cleaned page with marks rubbed out, and turned clockwise by quarters (the viewer's Edit page). Answers as a cleaned page does: its data (pixels and
// colored places handed over) and a new preview.
async function edit(message) {
  let page = pageFrom(await opened(message.page));
  const [W, H] = sheetPixels(page);
  if (!page.pre) {   // (cleaned without the flattening model: taken as the sheet it stands on)
    page = asWholeSheet(page, { gray: compose(page, W, H, sharedStaffWidth(message.staffWidths)), W, H });
  }
  if (message.strokes.length > 0) page = rubbedOut(page, message.strokes, W, H);
  const whole = pageData(turnedByQuarters(page, message.quarters));
  const preview = await previewOf(whole, sharedStaffWidth(message.staffWidths)), data = await squeezed(whole);
  const handOver = [data.pixels];
  if (data.colorPixels) handOver.push(data.colorPixels);
  postMessage({ type: 'edited', job: message.job, data, preview }, handOver);
}

// One page of the piece's PDF, drawn at its full size, the staves the same width on every page.
//   mode 'color': 300 dpi with soft shading kept, and printed color where a page has it.
//   mode 'bw': 600 dpi, pure black and white (no color: a tinted box prints as white paper with its print).
async function pdfPage(message) {
  const page = pageFrom(await opened(message.page));
  const [sheetWidth, sheetHeight] = sheetPixels(page);
  const full = compose(page, sheetWidth, sheetHeight, sharedStaffWidth(message.staffWidths));
  const image = { w: sheetWidth, h: sheetHeight, bpc: 8, ...sheetOfPage(page) };
  if (message.mode === 'bw') {
    // (on a page with printed color, a tint counts as paper here, so a picture on a colored ground
    // prints as the picture and not as a black patch)
    const bits = toBits600(composeTintsAsPaper(page, full, sheetWidth, sheetHeight) || full, sheetWidth, sheetHeight);
    Object.assign(image, { w: bits.w, h: bits.h, bpc: 1, data: await deflate(bits.data) });
  } else {
    const inColor = composeColor(page, full, sheetWidth, sheetHeight);
    if (inColor) image.rgb = true;
    image.data = await deflate(inColor || full);
  }
  postMessage({ type: 'pdfPage', job: message.job, image }, [image.data.buffer]);
}

// Loads the model ahead of the first photo (the app asks as soon as it opens).
async function warm(message) {
  const ready = message.hostModel || Boolean(await loadModel(message.threads));
  postMessage({ type: 'warmed', job: message.job, usedModel: ready });
}

const WORK = { clean, preview: redraw, pdfPage, edit, warm };

// One message at a time, in the order they came.
let queue = Promise.resolve();

self.onmessage = (event) => {
  const message = event.data;
  // (the host's answer to a question asked in the middle of a page: it can't wait for its turn)
  if (message.type === 'flattened') {
    const waiting = hostAnswers.get(message.job);
    hostAnswers.delete(message.job);
    if (waiting && message.problem) waiting.reject(new Error(message.problem));
    else if (waiting) waiting.resolve(message);
    return;
  }
  queue = queue
    .then(() => WORK[message.type](message))
    .catch((error) => postMessage({ type: 'failed', job: message.job, message: String((error && error.message) || error) }));
};

