// page-corner-worker.js — finds the page's four corners in the camera's small picture with the page-corner
// model (app/models/README.md), for the camera screen's outline. A trial: only started with ?pagemodel.
//
// It runs as a Web Worker (screens/camera.js starts it), off the page's own thread, on one core, so the camera stays
// smooth and the cleaning of photos is not held up. It never touches storage or the screen.
//
//   { type: 'look', look, rgba, width, height }   a small camera picture (rgba: an ArrayBuffer, handed over)
//       → { type: 'corners', look, corners: [[x, y] × 4] (top left, top right, bottom right, bottom left, as
//           fractions of the picture), score (0–1: how sure the model is that a page is there), ms }
//   Every failure answers { type: 'failed', look, message }; when the model can't start, every look does.

const MODEL_FILE = new URL('../models/page-corners.ort', import.meta.url);
const RUNTIME_FOLDER = new URL('../vendor/onnxruntime/', import.meta.url);
const SIDE = 224;                                  // the model looks at the picture squeezed to 224 × 224
const MEAN = [0.485, 0.456, 0.406], SPREAD = [0.229, 0.224, 0.225];   // how the model wants its colors given

let ready = null;
function start() {
  if (!ready) {
    ready = (async () => {
      const ort = await import(new URL('ort.wasm.min.mjs', RUNTIME_FOLDER).href);
      ort.env.wasm.wasmPaths = RUNTIME_FOLDER.href;
      ort.env.wasm.numThreads = 1;
      const found = await fetch(MODEL_FILE);
      if (!found.ok) throw new Error('The page-corner model is not there.');
      const session = await ort.InferenceSession.create(new Uint8Array(await found.arrayBuffer()), { executionProviders: ['wasm'] });
      return { ort, session };
    })();
  }
  return ready;
}

// The picture squeezed to SIDE × SIDE (each new pixel the mean of the pixels it covers), its colors as the model wants them.
function modelInput(rgba, width, height) {
  const input = new Float32Array(SIDE * SIDE * 3);
  for (let y = 0; y < SIDE; y++) {
    const y0 = Math.floor(y * height / SIDE), y1 = Math.max(y0 + 1, Math.floor((y + 1) * height / SIDE));
    for (let x = 0; x < SIDE; x++) {
      const x0 = Math.floor(x * width / SIDE), x1 = Math.max(x0 + 1, Math.floor((x + 1) * width / SIDE));
      let r = 0, g = 0, b = 0, count = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const i = (yy * width + xx) * 4; r += rgba[i]; g += rgba[i + 1]; b += rgba[i + 2]; count++; }
      const o = (y * SIDE + x) * 3;
      input[o] = (r / count / 255 - MEAN[0]) / SPREAD[0];
      input[o + 1] = (g / count / 255 - MEAN[1]) / SPREAD[1];
      input[o + 2] = (b / count / 255 - MEAN[2]) / SPREAD[2];
    }
  }
  return input;
}

self.onmessage = async (event) => {
  const { type, look, rgba, width, height } = event.data;
  if (type !== 'look') return;
  try {
    const { ort, session } = await start();
    const began = performance.now();
    const answer = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', modelInput(new Uint8Array(rgba), width, height), [1, SIDE, SIDE, 3]) });
    const c = answer.coords.data, score = 1 / (1 + Math.exp(-answer.score_logit.data[0]));
    self.postMessage({ type: 'corners', look, corners: [[c[0], c[1]], [c[2], c[3]], [c[4], c[5]], [c[6], c[7]]], score, ms: performance.now() - began });
  } catch (error) {
    self.postMessage({ type: 'failed', look, message: String(error && error.message || error) });
  }
};
