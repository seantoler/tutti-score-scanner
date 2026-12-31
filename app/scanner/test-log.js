// test-log.js — the "Test log.txt" that goes into the .zip of "Send test files" (Sean, Dec 22,
// 2026: so nobody has to take pictures of the screen for the times). One part for the app and the device, then
// one for each photo: when it was taken and how long the camera took, and how long the cleaning took.
//
// The times are kept with each page as it is made: page.taken (screens/camera.js) and page.cleaning
// (cleaner.js). They are numbers about the work, never about the person, and like everything else they stay on
// the device until someone saves the .zip.

const seconds = (milliseconds, places = 1) => `${(milliseconds / 1000).toFixed(places)} s`;

// "2026-12-22 17:19:27.4", in the device's own time.
function clock(date) {
  const two = (number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}.${Math.floor(date.getMilliseconds() / 100)}`;
}

function takenLines(taken) {
  if (!taken) return ['  Taken: not with this app\'s camera (or before the app kept times)'];
  const how = taken.byItself === undefined ? '' : taken.byItself ? ', by itself (Auto)' : ', with the round button';
  const lines = [`  Taken: ${clock(new Date(taken.at))}${how}`];
  if (taken.ready !== undefined) {
    const waited = taken.focusWait > 0 ? `, of which ${seconds(taken.focusWait, 2)} waiting for the lens` : '';
    lines.push(`  Camera: ready again after ${seconds(taken.ready, 2)}${waited}; photo kept after ${seconds(taken.kept, 2)}`);
  }
  if (taken.looks) lines.push(`  Outline: ${taken.looks.perSecond.toFixed(1)} looks a second, ${taken.looks.milliseconds.toFixed(0)} ms each${taken.looks.model ? ` (${taken.looks.model.toFixed(0)} of them the model)` : ''}${taken.looks.inC === undefined ? '' : taken.looks.inC ? ', in C' : ', in Java'}${taken.looks.found ? '' : '; no page found at that moment'}${taken.looks.turning === undefined ? '' : `; the device turning ${(taken.looks.turning * 180 / Math.PI).toFixed(1)}° a second`}`);
  return lines;
}

function cleaningLines(page) {
  if (!page.cleaning) return [page.cleanKey ? '  Cleaning: done before the app kept times' : '  Cleaning: not cleaned yet'];
  const { startedAt, total, read, readSteps, model, draw, engine, preview, threads, usedModel, native, phone, cameraOpen, paces, compiledPaces, during } = page.cleaning;
  const lines = [`  Cleaning: ${seconds(total)}${cameraOpen ? ', begun while the camera was open' : ''}`];
  const cores = threads === 1 ? '1 processor core' : `${threads} processor cores`;
  lines.push(`    reading the photo ${seconds(read)}${readSteps ? ` (opening it ${seconds(readSteps.open)}, which way up it is ${seconds(readSteps.turn)}, its full copy ${seconds(readSteps.full)})` : ''}, ${usedModel ? `flattening model ${seconds(model)} on ${cores}${native ? ', run by the device itself' : ''}` : 'no flattening model (it couldn\'t be loaded)'}, ${draw === undefined ? '' : `drawing it flat ${seconds(draw)}, `}engine ${seconds(engine)}, small picture ${seconds(preview)}`);
  if (phone && phone.heat !== undefined) lines.push(`    the device: battery saver ${phone.powerSaver ? 'on' : 'off'}, heat ${phone.heat} (0 is cool, 6 the most)`);
  if (paces) lines.push(`    the same small sums took ${paces.map((pace) => pace.toFixed(0)).join(' ms before the engine and ')} ms after it${compiledPaces ? ` (compiled: ${compiledPaces.map((pace) => pace.toFixed(0)).join(' and ')} ms)` : ''}${during ? `, and ${during.pace.toFixed(0)} ms in the app itself` : ''}`);
  if (during) {
    const kinds = (during.clocks || []).map(({ now, allowed, most }) => `${now} of ${most}${allowed < most ? ` (held to ${allowed})` : ''}`);
    lines.push(`    in the middle of the engine's work: ${kinds.length ? `cores at ${kinds.join(', ')} MHz` : 'the phone doesn\'t say how fast its cores go'}${during.warmth === undefined ? '' : `, warmth ${during.warmth.toFixed(2)} (1: it holds itself back)`}`);
  }
  if (page.taken) lines.push(`    begun ${seconds(Math.max(0, new Date(startedAt) - new Date(page.taken.at)))} after the photo was taken`);
  return lines;
}

/* The log's text.
 *   piece    the piece, with its pages
 *   photos   [{ key, name, bytes, width, height }]: the photos as they are in the .zip, in its order
 *   about    what the host says of itself (host-contract.js, about()), or null
 */
export function testLog({ piece, photos, about = null, now = new Date() }) {
  const lines = ['Tutti Score Scanner: test log', `Saved: ${clock(now)}`, `Piece: ${piece.title || '(no title)'}`];
  if (about) {
    if (about.app) lines.push(`App: ${about.app}`);
    if (about.device) lines.push(`Device: ${about.device}`);
  }
  const cleaned = [];
  photos.forEach((photo) => {
    const pages = (piece.pages || []).filter((page) => page.photoKey === photo.key);
    const numbers = pages.map((page) => piece.pages.indexOf(page) + 1);
    const size = photo.width ? `${photo.width} × ${photo.height}, ` : '';
    lines.push('', `${photo.name} (page ${numbers.join(' and ')}): ${size}${(photo.bytes / 1e6).toFixed(1)} MB`);
    lines.push(...takenLines(pages[0].taken), ...cleaningLines(pages[0]));
    for (const page of pages) if (page.failed) lines.push(`  Not cleaned: ${page.failed}`);
    if (pages[0].cleaning) cleaned.push(pages[0].cleaning.total);
  });
  if (cleaned.length > 1) {
    const sum = cleaned.reduce((first, second) => first + second, 0);
    // (from the first begun to the last done, without the waits between; two cleaned at once share their time)
    const spans = photos.map((photo) => (piece.pages || []).find((page) => page.photoKey === photo.key)).filter((page) => page && page.cleaning)
      .map(({ cleaning }) => [Date.parse(cleaning.startedAt), Date.parse(cleaning.startedAt) + cleaning.total]).sort((first, second) => first[0] - second[0]);
    let worked = 0, until = 0;
    for (const [from, to] of spans) { worked += Math.max(0, to - Math.max(from, until)); until = Math.max(until, to); }
    lines.push('', `All ${cleaned.length} photos: ${seconds(sum)} of cleaning, ${seconds(sum / cleaned.length)} each on average (${seconds(Math.min(...cleaned))} to ${seconds(Math.max(...cleaned))})`);
    if (worked < 0.95 * sum) lines.push(`Some were cleaned two at once: done in ${seconds(worked)}, a photo every ${seconds(worked / cleaned.length)}`);
  }
  return `${lines.join('\r\n')}\r\n`;
}
