// tools/phone-test.mjs — uses the Android test app on an emulated phone, and checks what only goes wrong there.
//
//   node tools/phone-test.mjs <the app's apk> <folder for pictures of the screen>
//
// GitHub runs it on every test build (.github/workflows/android-build.yml, "try-it"). It needs one Android
// device in reach of adb. The app is touched through Android itself (adb) where the touch matters, and looked
// at from inside through its web view's debugging door (test builds have one).
//
// Checked:
//   - New piece: the keyboard comes up and stays, takes what is typed, and the buttons come back once it goes
//     (Dec 22, 2026: it closed at once inside the Android app and nowhere else); the list of genres shows above it;
//   - the camera (ScannerCameraPlugin.kt): it opens; photos taken as fast as the button allows are all kept, in
//     order, upright; one taken just before Done is kept too; the page is looked for in its frames (the page-corner
//     model runs); the camera opens again afterwards;
//   - the viewer: a swipe turns the page and the strip comes to rest on one (the phone's own scrolling, viewer.js);
//     two fingers make a page larger, one then moves about it without turning it (pinch-zoom.js; these touches go in by the
//     debugging door, for adb has only one finger); the slider under it does the same (zoom-slider.js);
//   - Edit page: a finger rubs out a stroke, and moves a corner; the arrows go to another page and one Save keeps both; held sideways the
//     page has nearly the whole height and every button is on the screen; Back with something not saved asks first (edit-page.js);
//   - Download photos puts a piece's photos in the phone's Downloads folder;
//   - Download PDF of a book of 120 pages: the file is written page by page (newPdf in app/js/standalone-host.js) and is whole;
//     meanwhile the top bar says how far it is and the screen stays on, until all work is done (StayAwakePlugin.kt);
//   - Send test files opens the upload page and hands it the file (SendFilesPlugin.kt);
//   - the flattening model runs on the phone itself (FlattenerPlugin.kt): loaded, shown a picture, and answers for it and its
//     mirror image.

import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const [apk, pictures = 'phone-test'] = process.argv.slice(2);
const APP = 'io.github.seantoler.tuttiscorescanner.test';
const DOOR = 9333;

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const adb = (command) => execSync(`adb ${command}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const keyboardShown = () => /mInputShown=true/.test(adb('shell dumpsys input_method'));
let picture = 0;
const takePicture = (name) => adb(`exec-out screencap -p > ${pictures}/${++picture}-${name}.png`);

let failed = 0;
function check(what, isRight, details = '') {
  console.log(`${isRight ? '✓' : '✗'} ${what}${details ? ` (${details})` : ''}`);
  if (!isRight) failed += 1;
}

// Waits until the page says something is so; false when it never is.
async function until(expression, longest = 15000) {
  const end = Date.now() + longest;
  while (Date.now() < end) {
    if (await inPage(expression)) return true;
    await wait(50);
  }
  return false;
}

// --- The page inside the app ---------------------------------------------------------
let socket = null;
let asked = 0;
function ask(method, params) {
  return new Promise((resolve, reject) => {
    const id = ++asked;
    function answered(message) {
      const answer = JSON.parse(message.data);
      if (answer.id !== id) return;
      socket.removeEventListener('message', answered);
      if (answer.error) reject(new Error(`${answer.error.message} in: ${method}`));
      else resolve(answer.result || {});
    }
    socket.addEventListener('message', answered);
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function inPage(expression) {
  const { result, exceptionDetails } = await ask('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (exceptionDetails) throw new Error(`${exceptionDetails.exception?.description || exceptionDetails.text} in: ${expression}`);
  return result?.value;
}

// The door closed while the app was being used: it crashed, or Android ended it (Dec 30, 2026: the test then only stopped, saying nothing).
let finished = false;
function theAppIsGone() {
  if (finished) return;
  console.log('✗ the app went away while it was being used');
  for (const log of ['-b crash', '-s AndroidRuntime:E ActivityManager:I DEBUG:*']) console.log(adb(`logcat -d ${log}`).split('\n').slice(-60).join('\n'));
  takePicture('app-gone');
  process.exit(1);
}

async function openTheApp() {
  adb(`shell am start -W -n ${APP}/io.github.seantoler.tuttiscorescanner.MainActivity`);
  const appNow = () => adb(`shell "pidof ${APP} || true"`).trim();
  const begun = appNow();
  for (let tries = 0; tries < 40; tries += 1) {
    await wait(1000);
    try {
      adb(`forward tcp:${DOOR} localabstract:webview_devtools_remote_${adb(`shell pidof ${APP}`).trim()}`);
      const pages = await (await fetch(`http://127.0.0.1:${DOOR}/json`)).json();
      const page = pages.find((entry) => entry.type === 'page' && entry.url.includes('/app/'));
      if (!page) continue;
      socket = new WebSocket(page.webSocketDebuggerUrl);
      await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
      // A phone that has only just started up can draw the app anew a moment after it opened, and the door to the first page
      // closes (twice on Dec 31, 2026, the app itself running on): so the page has to stay for a while first.
      let closed = false;
      socket.addEventListener('close', () => { closed = true; });
      await wait(4000);
      if (begun && appNow() !== begun) theAppIsGone();
      if (closed) { console.log('(the page was drawn anew just after the app opened; connecting again)'); continue; }
      socket.addEventListener('close', theAppIsGone);
      const browser = (await (await fetch(`http://127.0.0.1:${DOOR}/json/version`)).json()).Browser;
      console.log(`Android ${adb('shell getprop ro.build.version.release').trim()}, web view ${browser}`);
      return;
    } catch {
      // (not ready yet)
    }
  }
  throw new Error('The app never opened its page.');
}

// Whether the app keeps the screen on, as Android describes its window (the flags are on the line with fl=). This test looks into
// the app through the web view's door for developers, and a web view keeps the screen on by itself while that door is open
// (found Dec 31, 2026). So the door is closed for a moment; the page runs on meanwhile.
async function keepsTheScreenOn() {
  const { url } = socket;
  socket.removeEventListener('close', theAppIsGone);
  socket.close();
  await wait(2000);
  const windows = adb('shell dumpsys window windows').split(/(?=Window #)/).filter((part) => part.slice(0, 200).includes(`${APP}/`));
  socket = new WebSocket(url);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('The door to the page didn’t open again.')); });
  socket.addEventListener('close', theAppIsGone);
  return windows.some((part) => /^.*fl=.*KEEP_SCREEN_ON/m.test(part));
}

// Taps the middle of something on the page with a real touch.
async function tap(selector, holdFor = 0) {
  const [x, y, ratio] = await inPage(`(() => { const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2, devicePixelRatio]; })()`);
  const place = `${Math.round(x * ratio)} ${Math.round(y * ratio)}`;
  adb(holdFor ? `shell input swipe ${place} ${place} ${holdFor}` : `shell input tap ${place}`);
}

// --- The checks ------------------------------------------------------------------------
async function tryTheKeyboard() {
  await inPage(`location.hash = '#/new'`);
  await until(`document.querySelector('.scanner-piece-form input')`);
  await wait(1000);
  await tap('.scanner-piece-form input');
  await wait(4000);
  check('New piece: the keyboard comes up and stays', keyboardShown() && await inPage(`document.activeElement.tagName === 'INPUT'`));
  adb('shell input text Test');
  await wait(1000);
  const typed = await inPage(`document.querySelector('.scanner-piece-form input').value`);
  check('what is typed is in the box', typed === 'Test', JSON.stringify(typed));
  takePicture('keyboard');
  adb('shell input keyevent KEYCODE_BACK');
  await wait(1500);
  check('the keyboard put away brings the buttons back', !keyboardShown() && await inPage(`getComputedStyle(document.querySelector('.scanner-bottom-bar')).display !== 'none'`));

  // Genres is the last box and has the longest list: with the keyboard up, its first names must still show between the two.
  await inPage(`document.querySelector('input[id^="scanner-genres"]').scrollIntoView({ block: 'center' })`);
  await wait(500);
  await tap('input[id^="scanner-genres"]');
  await wait(4000);
  const genresSeen = await inPage(`(() => { const seen = window.visualViewport; return Array.from(document.querySelectorAll('.scanner-suggestions:not([hidden]) [role="option"]')).filter((row) => { const box = row.getBoundingClientRect(); return box.top >= seen.offsetTop && box.bottom <= seen.offsetTop + seen.height; }).length; })()`);
  check('the Genres box shows its list above the keyboard', keyboardShown() && genresSeen >= 3, `${genresSeen} names in sight`);
  takePicture('genres');
  adb('shell input keyevent KEYCODE_BACK');
  await wait(1500);
}

const SHUTTER_READY = `(() => { const shutter = document.querySelector('.scanner-shutter'); return Boolean(shutter && !shutter.hasAttribute('aria-disabled')); })()`;

// The newest piece's photos, read from the app's own storage: how many, their sizes, and each one's kept time.
const PHOTOS = `(async () => {
  const database = await new Promise((resolve) => { const opening = indexedDB.open('tutti-score-scanner'); opening.onsuccess = () => resolve(opening.result); });
  const all = (store, what) => new Promise((resolve) => { const asking = database.transaction(store).objectStore(store)[what[0]](...what.slice(1)); asking.onsuccess = () => resolve(asking.result); });
  const piece = (await all('pieces', ['getAll'])).sort((first, second) => first.addedAt < second.addedAt ? 1 : -1)[0];
  const photos = [];
  for (const page of piece.pages) {
    const kept = await all('files', ['get', page.photoKey]);
    const blob = kept instanceof Blob ? kept : kept.blob || kept.data;
    const seen = await createImageBitmap(blob);
    photos.push({ width: seen.width, height: seen.height, bytes: blob.size, taken: page.taken || null, takenAt: Number(/photo-(\\d+)/.exec(blob.name || '')?.[1] || 0) });
  }
  database.close();
  return photos;
})()`;

async function openTheCamera() {
  const opened = await until(`document.querySelector('.scanner-camera-native')`) && await until(SHUTTER_READY);
  await wait(4000);
  return opened;
}

// Presses the round button and waits until the touch has come and gone. (On a slow emulated phone a touch can take longer to
// arrive than a fixed wait allows. Dec 23, 2026: Done came first, and there was no fourth photo to keep. Dec 24: the second
// touch came while the button was still busy with the first, which it rightly passes over. It waits for the touch, not for a
// click: a touch held for half a second or more gets no click, on a slow emulator without anyone meaning it to be long.)
async function pressTheShutter(holdFor = 0) {
  await inPage(`globalThis.shutterPressed = false; document.querySelector('.scanner-shutter').addEventListener('pointerup', () => { globalThis.shutterPressed = true; }, { capture: true, once: true })`);
  await tap('.scanner-shutter', holdFor);
  return until(`globalThis.shutterPressed === true`);
}

// Held sideways, each button turns where it stands and the screen itself stays upright (Doop frame 7h). Laid flat, the phone
// is still held that way, though gravity no longer says so. Ends upright: the photos after it must be too (checked there).
async function tryHoldingItSideways() {
  const stands = `(() => { const done = document.querySelector('.scanner-camera-done').getBoundingClientRect(), shutter = document.querySelector('.scanner-shutter').getBoundingClientRect(); return { held: document.documentElement.getAttribute('data-camera-held'), doneStands: done.height > done.width, doneIsRight: done.left > shutter.right, screenUpright: innerHeight > innerWidth }; })()`;
  const heldAs = (way) => until(`document.documentElement.getAttribute('data-camera-held') === ${JSON.stringify(way)}`, 20000);
  for (const [name, gravity, way] of [['its left side', '9.81:0:0', 'left'], ['its right side', '-9.81:0:0', 'right']]) {
    adb(`emu sensor set acceleration ${gravity}`);
    // (the turn takes 0.2 s, and an overloaded emulated phone much longer)
    const noticed = await heldAs(way) && await until(`(${stands}).doneStands`, 20000);
    const now = await inPage(stands);
    check(`held on ${name}, the buttons turn where they stand and the screen doesn't`, noticed && now.doneStands && now.doneIsRight && now.screenUpright, JSON.stringify(now));
    takePicture(`camera-held-${way}`);
  }
  adb('emu sensor set acceleration 0:0:9.81');
  await wait(3000);
  check('laid flat above the page, it is still held that way', (await inPage(stands)).held === 'right');
  adb('emu sensor set acceleration 0:9.81:0');
  check('upright again, the buttons are too', await heldAs(null) && await until(`!(${stands}).doneStands`, 20000));
}

// Two pages of an open book (Doop frame 7k): the phone is to be held sideways, and then the fold brought to the dashed line.
// (The emulated camera shows no book: that both pages are found is tried on the pretend iPhone, and by hand.)
async function tryTwoPages() {
  const says = (words) => until(`document.querySelector('.scanner-camera-message').textContent === ${JSON.stringify(words)}`, 30000);
  const said = () => inPage(`document.querySelector('.scanner-camera-message').textContent`);
  const lineShown = `getComputedStyle(document.querySelector('.scanner-camera-fold')).display !== 'none'`;
  await inPage(`document.querySelector('.scanner-camera-pages button:last-child').click()`);
  check('two pages: an upright phone is to be turned sideways', await says('Turn sideways for two pages') && !await inPage(lineShown), await said());
  adb('emu sensor set acceleration 9.81:0:0');
  check('held sideways, it asks for the fold, and shows the line for it', await says('Line up the fold with the dashed line') && await inPage(lineShown), await said());
  takePicture('camera-two-pages');
  await inPage(`document.querySelector('.scanner-camera-pages button:first-child').click()`);
  check('one page again: it looks for a page', await says('Looking for the page…') && !await inPage(lineShown), await said());
  adb('emu sensor set acceleration 0:9.81:0');
  await until(`!document.documentElement.hasAttribute('data-camera-held')`, 20000);
}

async function tryTheCamera() {
  adb(`shell pm grant ${APP} android.permission.CAMERA`);
  check('before the camera the screen may go to sleep', !await keepsTheScreenOn());
  await inPage(`document.querySelector('.scanner-bottom-bar .scanner-pill').click()`);
  check('the camera opens', await openTheCamera());
  check('and the screen is kept on while it is open', await keepsTheScreenOn());
  // (the emulated camera shows a room without a page: Auto has nothing to take, and says what it is looking for)
  check('Auto is on, and the camera says that it is looking for a page', await until(`document.querySelector('.scanner-camera-auto').getAttribute('aria-label') === 'Auto: on' && document.querySelector('.scanner-camera-message').textContent === 'Looking for the page…'`, 30000),
    await inPage(`document.querySelector('.scanner-camera-auto').getAttribute('aria-label') + ' / ' + document.querySelector('.scanner-camera-message').textContent`));
  check('four corner marks stand on the picture, not filled while there is no page', await inPage(`document.querySelectorAll('.scanner-camera-mark').length === 4 && document.querySelector('.scanner-camera-frame').dataset.fills === 'no'`));
  await tryHoldingItSideways();
  await tryTwoPages();
  // Flat above the page, then tilted: the pictures show the level guide's one cross, then two (its right side and
  // its top lifted: the moving cross goes left and down).
  adb('emu sensor set acceleration 0:0:9.81');
  await wait(4000);
  takePicture('camera-level');
  adb('emu sensor set acceleration 0.9:1.7:9.6');
  await wait(4000);
  takePicture('camera-tilted');
  console.log(`  gravity: ${/gravity[^\n]*/i.exec(adb('emu sensor get acceleration'))?.[0] || adb('emu sensor get acceleration').trim().split('\n')[0]}`);

  // The second is a slow press, held for more than a second: it is a photo like the others (app/scanner/when-lifted.js).
  let arrived = 0;
  for (const holdFor of [0, 1200, 0]) {
    if (await until(SHUTTER_READY) && await pressTheShutter(holdFor)) arrived += 1;
  }
  check('three touches on the round button arrive', arrived === 3, `${arrived} of 3`);
  const three = await until(`/^3 pages/.test(document.querySelector('.scanner-camera-count').textContent)`, 60000);
  check('three photos taken quickly, one with a long press, are three pages', three, await inPage(`document.querySelector('.scanner-camera-count').textContent`));
  takePicture('three-photos');
  // How the looking for the page went, as each page keeps it for the test log (the last photo may still be being written).
  let looks = null;
  for (let tries = 0; tries < 30 && !looks; tries += 1) {
    looks = (await inPage(PHOTOS)).at(-1)?.taken?.looks || null;
    if (!looks) await wait(1000);
  }
  // (the emulated camera shows no page; that the looking runs at all, model and frames together, can only be seen here)
  check('the camera\'s frames are looked at for the page', looks?.perSecond > 0, JSON.stringify(looks));
  check('the outline\'s sums are done in C (QuickOutline.java), not by the slower Java', looks?.inC === true);
  // Auto off is remembered (checked when the camera opens again).
  await inPage(`document.querySelector('.scanner-camera-auto').click()`);
  // One more, and Done at once: as soon as the button has felt the touch.
  await until(SHUTTER_READY);
  check('the fourth photo\'s touch arrives', await pressTheShutter());
  await inPage(`document.querySelector('.scanner-camera-done').click()`);
  // (the emulator writes a photo slowly: it is given a minute to arrive)
  let photos = [];
  for (const end = Date.now() + 60000; photos.length < 4 && Date.now() < end;) {
    await wait(1000);
    photos = await inPage(PHOTOS);
  }
  takePicture('after-done');
  check('every photo is kept, the one taken just before Done too', photos.length === 4, `${photos.length} of 4: ${photos.map((photo) => `${photo.width} × ${photo.height}, ${Math.round(photo.bytes / 1024)} KB`).join('; ')}`);
  check('in the order they were taken', photos.every((photo, index) => index === 0 || photo.takenAt >= photos[index - 1].takenAt));
  check('each page keeps its shot\'s times, for the test log', photos.every(({ taken, height }) => taken && taken.height === height && taken.ready > 0 && taken.kept >= taken.ready && taken.focusWait >= 0), JSON.stringify(photos[0]?.taken));
  check('upright, though the phone was held sideways before', photos.every((photo) => photo.height > photo.width));
  check('the page is back to its own background', await inPage(`!document.documentElement.hasAttribute('data-native-camera')`));

  await inPage(`location.hash = location.hash.replace(/\\/camera.*$/, '') + '/camera'`);
  check('the camera opens again', await openTheCamera());
  check('Auto is still off', await inPage(`document.querySelector('.scanner-camera-auto').getAttribute('aria-label') === 'Auto: off'`));
  takePicture('camera-again');
  await inPage(`document.querySelector('.scanner-camera-done').click()`);
}

// The piece's pages, large: a slow swipe goes to the next page, a quick one glides on, and the strip always comes to rest on
// a page. (The pages may still be cleaning: their photos are shown then, and swiping works the same.)
async function tryTheViewer() {
  await wait(1500);
  await inPage(`location.hash = location.hash.replace(/\\/(camera|view).*$/, '') + '/view/1'`);
  check('the viewer opens', await until(`Boolean(document.querySelector('.scanner-viewer-place'))`, 30000));
  await wait(1500);
  const [width, height] = await inPage('[innerWidth * devicePixelRatio, innerHeight * devicePixelRatio]');
  await inPage(`document.querySelector('.scanner-viewer-strip').addEventListener('touchmove', () => { window.scannerMoves = (window.scannerMoves || 0) + 1; }, { passive: true })`);
  const swipe = async (from, to, time) => {
    adb(`shell input swipe ${Math.round(from * width)} ${Math.round(height / 2)} ${Math.round(to * width)} ${Math.round(height / 2)} ${time}`);
    await wait(2500);
    return inPage(`(() => {
      const strip = document.querySelector('.scanner-viewer-strip'), places = [...document.querySelectorAll('.scanner-viewer-place')];
      const page = 1 + places.findIndex((place) => Math.abs(place.offsetLeft - strip.scrollLeft) < 2);
      return { page, at: Math.round(strip.scrollLeft), moves: window.scannerMoves, told: document.querySelector('.scanner-viewer-count').textContent, address: location.hash.split('/').pop() };
    })()`);
  };
  const agree = ({ page, told, address }) => page > 0 && told.startsWith(`Page ${page} of`) && Number(address) === page;
  let slow = await swipe(0.85, 0.2, 500);
  if (slow.page === 1) {
    // (an overloaded emulated phone handed on 4 of a swipe's movements, and the page sprang back: Dec 26, 2026)
    console.log('  the slow swipe was lost; swiping again');
    slow = await swipe(0.85, 0.2, 500);
  }
  // (an overloaded emulated phone hands on few of a swipe's movements, and the page then glides one farther: Dec 25, 2026)
  check('a swipe turns the page and rests on one', slow.page > 1 && agree(slow), JSON.stringify(slow));
  // (not quicker than this: a slow emulated phone handed a swipe of 90 ms to the page as no movement at all)
  let quick = await swipe(0.85, 0.2, 200);
  for (let more = 0; more < 2 && quick.page === slow.page; more += 1) {
    // (an overloaded emulated phone can lose most of so short a swipe: Dec 25, 2026)
    console.log('  the quick swipe was lost; swiping again');
    quick = await swipe(0.85, 0.2, 200);
  }
  check('a quick swipe glides on and rests on a page', quick.page > 2 && agree(quick), JSON.stringify(quick));
  const back = await swipe(0.2, 0.85, 500);
  check('and back again', back.page < quick.page && back.page > 0 && agree(back), JSON.stringify(back));
  takePicture('viewer');
}

// Two fingers make the page on screen larger; one finger then moves about it, and the strip stays on that page; two fingers
// brought together show the whole page again.
async function tryLookingClosely() {
  const touch = (type, ...places) => ask('Input.dispatchTouchEvent', { type, touchPoints: places.map(([x, y], id) => ({ x, y, id })) });
  const seen = () => inPage(`(() => {
    const strip = document.querySelector('.scanner-viewer-strip');
    const place = [...document.querySelectorAll('.scanner-viewer-place')].find((each) => Math.abs(each.offsetLeft - strip.scrollLeft) < 2);
    const picture = place && place.querySelector('img').getBoundingClientRect(), room = strip.getBoundingClientRect();
    return { strip: Math.round(strip.scrollLeft), wide: picture ? Math.round(picture.width) : 0, left: picture ? Math.round(picture.left) : 0, x: room.x + room.width / 2, y: room.y + room.height / 2 };
  })()`);
  const whole = await seen(), { x, y } = whole;
  async function pinch(from, to) {
    await touch('touchStart', [x - from, y], [x + from, y]);
    for (let step = 1; step <= 8; step += 1) {
      const apart = from + (to - from) * step / 8;
      await touch('touchMove', [x - apart, y], [x + apart, y]);
    }
    await touch('touchEnd');
    await wait(1500);
    return seen();
  }
  const large = await pinch(40, 120);
  check('two fingers make the page larger', large.wide > 2.2 * whole.wide && large.strip === whole.strip, JSON.stringify({ whole, large }));
  takePicture('viewer-close');
  await touch('touchStart', [x + 100, y]);
  for (let step = 1; step <= 8; step += 1) await touch('touchMove', [x + 100 - 25 * step, y]);
  await touch('touchEnd');
  await wait(2000);
  const moved = await seen();
  check('one finger then moves about the page, and doesn’t turn it', moved.left < large.left - 50 && moved.wide === large.wide && moved.strip === whole.strip, JSON.stringify(moved));
  const again = await pinch(140, 30);
  check('brought together, they show the whole page again', again.wide === whole.wide && again.strip === whole.strip, JSON.stringify(again));
  // (a finger of adb's own on the slider's knob, from its start to a little past its middle)
  const [left, middle, long, ratio] = await inPage(`(() => { const box = document.querySelector('.scanner-zoom-slider').getBoundingClientRect(); return [box.x + 22, box.y + box.height / 2, box.width - 44, devicePixelRatio]; })()`);
  adb(`shell input swipe ${Math.round(left * ratio)} ${Math.round(middle * ratio)} ${Math.round((left + 0.6 * long) * ratio)} ${Math.round(middle * ratio)} 800`);
  await wait(2000);
  const slid = await seen(), number = await inPage(`document.querySelector('.scanner-zoom-number').textContent`);
  check('the slider makes the page larger, and says by how much', slid.wide > 1.4 * whole.wide && slid.strip === whole.strip && Math.abs(slid.wide / whole.wide - parseFloat(number)) < 0.1, `${number} ${JSON.stringify(slid)}`);
  takePicture('viewer-slider');
  await tap('.scanner-viewer-tab[data-kind="photo"]');
  await wait(1500);
  check('the other tab shows the whole page', await inPage(`document.querySelector('.scanner-zoom-number').textContent`) === '1×');
}

// Edit page (app/scanner/screens/edit-page.js), on two made-up pages that are clean already: a finger rubs out a stroke and Save keeps it;
// a finger beside a corner moves it, and Cancel keeps nothing.
const MADE_UP_PAGE = `(async () => {
  const wide = 2700, high = 3600, pixels = new Uint8Array(wide * high).fill(255);
  for (let y = 300; y < 3300; y += 1) if (y % 100 < 40) pixels.fill(20, y * wide + 200, y * wide + 2500);
  const canvas = new OffscreenCanvas(675, 900), pen = canvas.getContext('2d');
  pen.fillStyle = 'white'; pen.fillRect(0, 0, 675, 900); pen.fillStyle = 'black';
  for (let y = 75; y < 825; y += 25) pen.fillRect(50, y, 575, 10);
  const picture = await canvas.convertToBlob({ type: 'image/png' });
  const page = { id: 'page', photoKey: 'made-photo', cleanKey: 'made-clean', previewKey: 'made-preview', previewWidth: 2300, side: 'single', part: 0, rotation: 0, outline: [0.1, 0.1, 0.9, 0.1, 0.9, 0.9, 0.1, 0.9],
    clean: { W: wide, H: high, X0: 200, Wr: 2300, top: true, bot: true, ct: 300, cb: 3300, how: 'paper', staves: 0, pre: true, once: true } };
  const second = { ...page, id: 'second', photoKey: 'made-photo-2', cleanKey: 'made-clean-2', previewKey: 'made-preview-2' };
  const database = await new Promise((resolve) => { const opening = indexedDB.open('tutti-score-scanner'); opening.onsuccess = () => resolve(opening.result); });
  const work = database.transaction(['pieces', 'files'], 'readwrite');
  work.objectStore('pieces').put({ id: 'made-up', title: 'Made up', pages: [page, second], addedAt: '2020-01-01T00:00:00.000Z', updatedAt: '2020-01-01T00:00:00.000Z' });
  for (const [key, blob] of [['made-photo', picture], ['made-clean', new Blob([pixels])], ['made-preview', picture]]) for (const its of [key, key + '-2']) work.objectStore('files').put(blob, its);
  await new Promise((resolve) => { work.oncomplete = resolve; });
  database.close();
  return true;
})()`;
// The made-up page as it is kept now, and its pixels' brightness at three places.
const MADE_UP_NOW = `(async () => {
  const database = await new Promise((resolve) => { const opening = indexedDB.open('tutti-score-scanner'); opening.onsuccess = () => resolve(opening.result); });
  const get = (store, key) => new Promise((resolve) => { const asking = database.transaction(store).objectStore(store).get(key); asking.onsuccess = () => resolve(asking.result); });
  const [page, second] = (await get('pieces', 'made-up')).pages, kept = await get('files', page.cleanKey);
  const pixels = new Uint8Array(await new Response(page.clean.squeezed ? kept.stream().pipeThrough(new DecompressionStream('deflate')) : kept).arrayBuffer());
  database.close();
  return { secondTurned: second.rotation, erased: Boolean(page.erased), corners: page.corners || page.again || null, middle: pixels[1820 * 2700 + 1350], above: pixels[620 * 2700 + 1350], beside: pixels[1820 * 2700 + 300] };
})()`;
async function tryEditPage() {
  await inPage(MADE_UP_PAGE);
  await inPage(`location.hash = '#/piece/made-up/view/1'`);
  await wait(2000);
  async function openIt() {
    await tap('.scanner-viewer-more');
    await wait(1000);
    await tap('.scanner-viewer-menu .menu-item');
    const opened = await until(`Boolean(document.querySelector('.scanner-edit-paper:not([hidden])'))`, 30000);
    await wait(1000);
    return opened;
  }
  check('Edit page opens from the page’s ⋯', await openIt());
  takePicture('edit-corners');
  await tap('.scanner-edit-tab:nth-child(3)');
  // (the cleaned page is drawn while the photos from before are being cleaned: here that can take a while)
  check('the Eraser shows the cleaned page', await until(`Boolean(document.querySelector('.scanner-edit[data-tool="eraser"] .scanner-edit-paper:not([hidden])'))`, 60000));
  await wait(1000);
  const paper = `(() => { const box = document.querySelector('.scanner-edit-paper').getBoundingClientRect(); return [box.x, box.y, box.width, box.height, devicePixelRatio]; })()`;
  const [left, top, wide, high, ratio] = await inPage(paper);
  const swipe = (from, to) => adb(`shell input swipe ${[left + from[0] * wide, top + from[1] * high, left + to[0] * wide, top + to[1] * high].map((at) => Math.round(at * ratio)).join(' ')} 700`);
  swipe([0.4, 0.5055], [0.6, 0.5055]);
  await wait(1500);
  check('a finger rubs out a stroke', await inPage(`document.querySelectorAll('.scanner-edit-rubbed polyline').length`) === 1);
  takePicture('edit-eraser');
  // The second page, turned; back on the first its stroke is still there.
  const strokes = `document.querySelectorAll('.scanner-edit-rubbed polyline').length`;
  await tap('.scanner-arrow-on');
  check('the arrow goes to the next page, as it is', await until(`location.hash === '#/piece/made-up/edit/2' && Boolean(document.querySelector('.scanner-edit-paper:not([hidden])')) && ${strokes} === 0`, 30000));
  await tap('.scanner-edit-tab:nth-child(2)');
  await wait(500);
  await tap('.scanner-arrow-back');
  check('what was done to the first page is still there', await until(`location.hash === '#/piece/made-up/edit/1' && ${strokes} === 1`, 30000));
  // Held sideways.
  adb('shell settings put system accelerometer_rotation 0');
  adb('shell settings put system user_rotation 1');
  await until('innerWidth > innerHeight');
  await wait(1500);
  const sideways = await inPage(`(() => {
    const box = document.querySelector('.scanner-edit-paper').getBoundingClientRect();
    const outside = [...document.querySelectorAll('.scanner-edit button:not(.scanner-edit-corner)')].filter((button) => {
      const its = button.getBoundingClientRect();
      return its.width > 0 && (its.left < 0 || its.top < 0 || its.right > innerWidth + 1 || its.bottom > innerHeight + 1);
    }).map((button) => button.className);
    return { window: [innerWidth, innerHeight], page: Math.round(100 * box.height / innerHeight), outside };
  })()`);
  check('held sideways, the page has most of the height and every button is on the screen', sideways.window[0] > sideways.window[1] && sideways.page > 75 && sideways.outside.length === 0, JSON.stringify(sideways));
  takePicture('edit-sideways');
  adb('shell settings put system user_rotation 0');
  await until('innerHeight > innerWidth');
  await wait(1500);
  check('turning the phone loses nothing', await inPage(strokes) === 1);
  await tap('.scanner-edit-save');
  await until(`Boolean(document.querySelector('.scanner-viewer-strip'))`, 60000);
  await wait(1000);
  const rubbed = await inPage(MADE_UP_NOW);
  check('one Save keeps the first page without it, the rest as it was, and the second turned', rubbed.secondTurned === 90 && rubbed.erased && rubbed.middle === 255 && rubbed.above === 20 && rubbed.beside === 20, JSON.stringify(rubbed));
  await openIt();
  const cornerAt = () => inPage(`[...document.querySelectorAll('.scanner-edit-corner')].map((corner) => { const box = corner.getBoundingClientRect(); return [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)]; })`);
  const before = await cornerAt();
  swipe([0.4, 0.3], [0.5, 0.4]);      // (nowhere near a corner)
  await wait(1500);
  check('a finger away from the corners moves none', JSON.stringify(await cornerAt()) === JSON.stringify(before));
  swipe([0.15, 0.13], [0.25, 0.18]);  // (a fingertip beside the upper left corner)
  await wait(1500);
  const after = await cornerAt();
  check('a finger beside a corner moves that one', after[0][0] > before[0][0] + 10 && after[0][1] > before[0][1] + 5 && JSON.stringify(after.slice(1)) === JSON.stringify(before.slice(1)), JSON.stringify({ before, after }));
  await tap('.scanner-edit-step[aria-label="Undo"]');
  await wait(500);
  check('Undo puts it back', JSON.stringify(await cornerAt()) === JSON.stringify(before));
  await tap('.scanner-edit-step[aria-label="Redo"]');
  await wait(500);
  check('and Redo moves it again', JSON.stringify(await cornerAt()) === JSON.stringify(after));
  // Leaving with a change not saved asks first; Android's own Back too, as a swipe from the screen's edge is.
  const question = `document.querySelector('#question-dialog').open && document.querySelector('[data-question-title]').textContent`;
  adb('shell input keyevent KEYCODE_BACK');
  check('Back asks before it discards what was done', await until(`${question} === 'Discard your changes to this page?'`), await inPage(question));
  takePicture('edit-discard');
  await tap('[data-question-cancel]');
  await wait(500);
  check('Keep editing leaves everything as it stood', JSON.stringify(await cornerAt()) === JSON.stringify(after) && await inPage(`location.hash`) === '#/piece/made-up/edit/1', await inPage(`location.hash`));
  await tap('.scanner-edit-cancel');
  await until(`${question} === 'Discard your changes to this page?'`);
  await tap('[data-question-action]');
  await until(`Boolean(document.querySelector('.scanner-viewer-strip'))`, 30000);
  check('Discard keeps nothing', (await inPage(MADE_UP_NOW)).corners === null);
}

// The flattening model, asked once as the cleaning worker asks it (a made-up picture: a bright page on a dark table), and the
// same picture and its mirror image shown to the web view's own copy of the model: the answers must agree.
const FLATTEN = `(async () => {
  const width = 488, height = 712, plane = width * height, picture = new Float32Array(3 * plane), mirror = new Float32Array(3 * plane);
  for (let i = 0; i < picture.length; i += 1) {
    const x = i % width, y = Math.floor((i % plane) / width);
    picture[i] = x > 60 + y / 20 && x < 430 && y > 50 && y < 660 ? (y % 40 < 2 ? 0.2 : 0.9) : 0.15;
  }
  for (let i = 0; i < picture.length; i += 1) mirror[i] = picture[i - (i % width) + width - 1 - (i % width)];
  const bytes = new Uint8Array(picture.buffer); let text = '';
  for (let i = 0; i < bytes.length; i += 24576) text += btoa(String.fromCharCode(...bytes.subarray(i, i + 24576)));
  const { answers, cores, milliseconds } = await window.Capacitor.nativePromise('Flattener', 'run', { input: text });
  const native = new Float32Array(Uint8Array.from(atob(answers), (letter) => letter.charCodeAt(0)).buffer);
  const folder = new URL('/app/vendor/onnxruntime/', location.href);
  const runtime = await import(new URL('ort.wasm.min.mjs', folder).href);
  runtime.env.wasm.wasmPaths = folder.href; runtime.env.wasm.numThreads = 1;
  const file = await (await fetch('/app/models/flattener-dewarp.onnx')).arrayBuffer();
  const session = await runtime.InferenceSession.create(new Uint8Array(file), { executionProviders: ['wasm'] });
  const began = performance.now(); let apart = 0, spread = 0;
  for (const [turn, shown] of [picture, mirror].entries()) {
    const answer = (await session.run({ [session.inputNames[0]]: new runtime.Tensor('float32', shown, [1, 3, height, width]) }))[session.outputNames[0]].data;
    for (let i = 0; i < answer.length; i += 1) { apart = Math.max(apart, Math.abs(answer[i] - native[turn * answer.length + i])); spread = Math.max(spread, Math.abs(answer[i])); }
  }
  return { count: native.length, apart, spread, cores, milliseconds, inWebView: Math.round(performance.now() - began) };
})()`;

// The Export menu: Download photos puts them in the phone's own Downloads folder, and the message stands clear of the buttons.
async function tryDownloadingPhotos() {
  await inPage(`location.hash = '#/piece/made-up'`);
  await until(`Boolean(document.querySelector('.scanner-page-tile'))`);
  await wait(1000);
  await tap('.scanner-export-button');
  await wait(1000);
  const marked = `[...document.querySelectorAll('.scanner-export-menu [aria-checked="true"]')].map((entry) => entry.textContent).join(' ')`;
  check('on Android the details are for MobileSheets until something else is chosen', await inPage(marked) === '✓Color ✓MobileSheets', await inPage(marked));
  takePicture('export-menu');
  await inPage(`[...document.querySelectorAll('.scanner-export-menu .menu-item')].find((entry) => entry.textContent === 'Download photos').click()`);
  check('Download photos says where they are', await until(`document.querySelector('.toast-success')?.textContent === '2 photos are in your Downloads folder.'`, 30000));
  check('and there it is', adb('shell ls /sdcard/Download').includes('Made up photo 1.jpg'));
  check('the message stands clear of the buttons', await inPage(`document.querySelector('.toast-stack').getBoundingClientRect().bottom <= document.querySelector('.scanner-export-button').getBoundingClientRect().top`));
  takePicture('photos-downloaded');
}

// A book of 120 pages (the two made-up ones, over and over), out as a PDF into the Downloads folder.
const LONG_BOOK = `(async () => {
  const database = await new Promise((resolve) => { const opening = indexedDB.open('tutti-score-scanner'); opening.onsuccess = () => resolve(opening.result); });
  const work = database.transaction('pieces', 'readwrite'), pieces = work.objectStore('pieces'), asking = pieces.get('made-up');
  asking.onsuccess = () => pieces.put({ ...asking.result, id: 'made-up-long', title: 'Made up long', pages: Array.from({ length: 120 }, (_, index) => ({ ...asking.result.pages[index % 2], id: 'long-' + index })) });
  await new Promise((resolve) => { work.oncomplete = resolve; });
  database.close();
  return true;
})()`;
async function tryALongBook() {
  await inPage(LONG_BOOK);
  await inPage(`location.hash = '#/piece/made-up-long'`);
  await until(`document.querySelectorAll('.scanner-page-tile').length === 120`);
  await wait(1000);
  await tap('.scanner-export-button');
  await wait(1000);
  const began = Date.now();
  await inPage(`[...document.querySelectorAll('.scanner-export-menu .menu-item')].find((entry) => entry.textContent === 'Download PDF').click()`);
  check('the top bar says how far it is', await until(`/Making PDF \\d+ of 120/.test(document.querySelector('[data-top-bar-status]')?.textContent)`, 60000), await inPage(`document.querySelector('[data-top-bar-status]')?.textContent`));
  check('and the screen is kept on meanwhile (StayAwakePlugin.kt)', await keepsTheScreenOn());
  takePicture('making-a-pdf');
  // (a message fades, so what it said is kept; the one about the photos may still be there)
  await until(`Boolean(window.longBookSaid = [...document.querySelectorAll('.toast-success, .toast-error')].map((toast) => toast.textContent).find((words) => /Made up long|couldn’t/.test(words)))`, 600000);
  const words = await inPage(`window.longBookSaid`);
  check('a book of 120 pages is made into a PDF', words === '“Made up long.pdf” is in your Downloads folder.', `${words} after ${Math.round((Date.now() - began) / 1000)} s`);
  await wait(1000);
  check('once it is made the line says no more of it', await inPage(`!document.querySelector('[data-top-bar-status]').textContent.includes('Making PDF')`));
  // (photos from before may still be being cleaned, and the screen stays on for those too)
  const allDone = await until(`!document.querySelector('[data-top-bar-status] .bar-work-running')`, 400000);
  await wait(1000);
  check('with nothing left to do the screen may go to sleep again', allDone && !await keepsTheScreenOn());
  const file = "'/sdcard/Download/Made up long.pdf'";
  const size = Number(adb(`shell "stat -c %s ${file}"`)), ending = adb(`shell "tail -c 40 ${file}"`), beginning = adb(`shell "head -c 4000 ${file} | strings"`);
  const table = Number(ending.match(/startxref\s+(\d+)\s+%%EOF/)?.[1]);
  const atTable = table ? adb(`shell "tail -c +${table + 1} ${file} | head -c 20 | strings"`) : '';
  check('and it is whole: its pages counted, and its table where the file says', beginning.includes('/Count 120 ') && atTable.startsWith('xref'), `${(size / 1e6).toFixed(1)} MB; table at ${table}`);
}

async function tryTheFlattener() {
  const found = await inPage(FLATTEN);
  // (1 is half the picture's width: 0.001 of that is a quarter of a pixel of the model's small picture)
  check('the flattening model runs on the phone itself, and answers as it does in the web view', found && found.count === 5580 && found.spread > 0.3 && found.apart < 0.001, JSON.stringify(found));
  const ready = await inPage(`window.Capacitor.nativePromise('Flattener', 'warm')`);
  check('the phone says whether it has room to clean two photos at once, and how fast it goes', Boolean(ready) && typeof ready.roomForTwo === 'boolean' && ready.pace > 0 && Array.isArray(ready.clocks), JSON.stringify(ready));
}

// "Send test files" (SendFilesPlugin.kt): the upload page opens over the app and is handed the file as soon as it asks for one.
// The page here is example.com with a file box put into it, never Sean's own: a test must not send him anything.
async function trySendingFiles() {
  await inPage(`(async () => {
    const { uri } = await window.Capacitor.nativePromise('Filesystem', 'writeFile', { path: 'Made up.zip', data: btoa('made up'), directory: 'CACHE' });
    window.fileSent = window.Capacitor.nativePromise('SendFiles', 'open', { uri, address: 'https://example.com/' }).then((answer) => JSON.stringify(answer), (error) => String(error.message));
    window.fileSent.then((answer) => { window.fileAnswer = answer; });
  })()`);
  const app = socket;
  let upload = null;
  for (let tries = 0; tries < 60 && !upload; tries += 1) {
    await wait(1000);
    upload = (await (await fetch(`http://127.0.0.1:${DOOR}/json`)).json()).find((entry) => entry.type === 'page' && URL.canParse(entry.url) && new URL(entry.url).hostname === 'example.com');
  }
  check('Send test files opens the upload page', Boolean(upload));
  if (!upload) return;
  socket = new WebSocket(upload.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  // (an empty page comes first, and says that it is complete too)
  await until(`location.hostname === 'example.com' && document.readyState === 'complete' && Boolean(document.body)`, 60000);
  check('the upload page can’t reach the scanner or the phone', await inPage(`typeof window.Capacitor === 'undefined' && typeof window.androidBridge === 'undefined'`));
  await inPage(`(() => { document.body.innerHTML = '<h1>Made-up upload page</h1><input type="file">'; document.querySelector('input').addEventListener('change', async (event) => { const [file] = event.target.files; window.got = file.name + ': ' + await file.text(); }); })()`);
  // (as a tap: a page may only ask for a file when the person has touched it)
  await ask('Runtime.evaluate', { expression: `document.querySelector('input').click()`, userGesture: true });
  await until(`Boolean(window.got)`);
  const got = await inPage(`window.got || 'nothing'`);
  check('and it gets the file, name and all, without looking for it', got === 'Made up.zip: made up', got);
  takePicture('send-test-files');
  socket.close();
  socket = app;
  // Close asks first, for an upload may still be going. (Its buttons are Android's own, and in capitals: found by their words.)
  const press = async (words) => {
    // (now and then Android ends this tool of its own, with its work done, and says that it failed: Dec 31, 2026)
    adb('shell "uiautomator dump /sdcard/screen.xml || true"');
    const places = [...adb('shell cat /sdcard/screen.xml').matchAll(/<node [^>]*>/g)].map(([node]) => node).filter((node) => node.toLowerCase().includes(`text="${words.toLowerCase()}"`));
    const [, left, top, right, bottom] = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(places.at(-1) || '') || [];
    if (left !== undefined) adb(`shell input tap ${(Number(left) + Number(right)) / 2} ${(Number(top) + Number(bottom)) / 2}`);
    await wait(2000);
    return left !== undefined;
  };
  check('Close asks whether the upload is done', await press('Close') && await press('Stay'));
  await press('Close');
  takePicture('send-test-files-close');
  await press('Close');
  check('closed, the app knows the page took the file', await until(`Boolean(window.fileAnswer)`) && await inPage('window.fileAnswer') === '{"given":true}', await inPage('window.fileAnswer'));
}

mkdirSync(pictures, { recursive: true });
try { adb(`uninstall ${APP}`); } catch { /* (it wasn't there) */ }
adb(`install -r ${apk}`);
adb('shell settings put secure show_ime_with_hard_keyboard 1');
await openTheApp();
await wait(3000);
await tryTheKeyboard();
await tryTheCamera();
await tryTheViewer();
await tryLookingClosely();
await tryEditPage();
await tryDownloadingPhotos();
await tryALongBook();
await tryTheFlattener();
await trySendingFiles();
finished = true;
socket.close();
// The app's icon, as Android shows it (its page in the Settings app).
adb(`shell am start -W -a android.settings.APPLICATION_DETAILS_SETTINGS -d package:${APP}`);
await wait(4000);
takePicture('icon');
try { console.log(adb('logcat -d -s ScannerCamera:* AndroidRuntime:E Capacitor/Console:E')); } catch { /* (no log) */ }
console.log(failed ? `${failed} not right.` : 'All right.');
process.exit(failed ? 1 : 0);
