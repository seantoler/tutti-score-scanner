// pinch-zoom.js — looking closely at a page in the viewer with two fingers, as in a phone's own photo app (Sean, Dec 28, 2026).
//
// Two fingers make the page larger and move it, always keeping the spot between them where it was on the paper. Fingers that only
// move the page never stay quite as far apart, so its size is left alone until they clearly spread or close (spreading, below). Once they
// are lifted, one finger moves about the page: that is the device's own scrolling, so it glides on and slows down as
// everything else there does. A double tap goes close to the spot tapped, and another one back to the whole page.
// The slider under the page (zoom-slider.js) does the same about the middle of what is seen. While a page is large, a finger never turns to the next one by mistake.
//
//   const zoom = pinchZoom({ strip, pageNow, begin, close, shown, signal, doubleTap });
//       strip      the viewer's strip of pages (its data-held stops it while a page is large or two fingers are down)
//       pageNow()  → { holder, image } of the page on screen, or null when it can't be zoomed now
//       begin()    two fingers came down, a double tap, or the slider moved: the strip is brought to rest on that page
//       close()    the page is now shown larger than the screen's own size of it: a sharper picture is worth getting
//       shown(scale)   how large the page is now, told at every change
//       doubleTap  false where one finger has work of its own (Edit page): two fingers alone then change the size
//   zoom.reset()       back to the whole page, at once
//   zoom.to(scale)     so large, at once: the slider is being moved
//   zoom.step(way)     a step larger (1) or smaller (-1)
//
// While fingers are down, the picture is moved and stretched where it is drawn (--zoom-scale, --zoom-x, --zoom-y). At rest it
// is really that large (--zoom) and lies in its holder, which scrolls. scanner.css has the rules for both.
//
// A view is { scale, x, y }: how large the page is, 1 being the whole page on the screen, and how far its middle lies
// from the middle of the holder, in the screen's pixels.

export const MOST = 5;           // times the whole page: a note's head is then about as large as a fingertip on a phone
const LEAST = 0.8;               // pinched smaller than the whole page, it gives a little, and springs back
const CLOSE = 2.5;               // where a double tap goes
const STEP = 1.5;                // times larger or smaller, one tap on a magnifying glass
const HARDLY = 1.03;             // as good as the whole page
const TAP_MOVES = 10;            // pixels: a finger that moves farther doesn't tap
const TAP_LASTS = 300;           // milliseconds, at most, and as long between the two taps
const TAPS_APART = 40;           // pixels, at most, between the two taps
const STILL = 300;               // milliseconds without the slider moving after which the page comes to rest
const SETTLES = 220;             // milliseconds: a little longer than scanner.css takes (--scanner-zoom-time)

// A listener that may say no to the web view's own scrolling makes each swipe wait for its answer. Android's web view waits for a
// fifth of a second at most and then scrolls by itself. Apple's waits as long as it takes, and a swipe made while a page's
// picture was being unpacked was lost (the pretend iPad, Dec 28, 2026). There the listeners only listen: touch-action, the
// strip's data-held and overscroll-behavior (scanner.css) keep the web view still while two fingers are down.
const MAY_SAY_NO = typeof window !== 'undefined' && !('ongesturestart' in window);

// Two fingers that move the page together don't keep their distance: on Sean's recordings (Pixel 6, Dec 28 and 29, 2026) it wandered by up
// to 15 in 100, trembled by half of one in 100 from one frame to the next, and swung with the hand when it went quickly to and fro.
// The page's size followed all of it, and the page shook. So its size is held until the fingers clearly spread or close: by so much,
// and also by enough for the way they went meanwhile, since fingers that move the page go far and spread little. It is held again as soon
// as they only move the page. In between it follows them, evened out: a slow change is trembling mostly, a quick one is meant.
const WANDERS = 0.12;            // of the distance they began with, up or down...
const WANDERS_AT_LEAST = 12;     // ...and pixels, for fingers close together
const SPREADS = 0.6;             // pixels farther apart for each pixel they went: from here on they are taken to mean the size...
const ONLY_MOVES = 0.3;          // ...and below this only the place
const HAND_TREMBLES = 0.04;      // seconds over which the way they went is evened out, or their trembling would count as a way
const SLOW = 1.5;                // how quickly the size follows (Hz): fingers nearly still...
const QUICKER = 6;               // ...and so much more for each time e they spread within a second
const SPEED = 2;                 // how quickly it believes a new speed (Hz)

// Once in a while the phone tells one place of the fingers that can't be, and the right one again a hundredth of a second later: on the
// recording of Dec 29 the page flashed from 2.1 times to 1.7 and back. So a leap counts only once a second report agrees.
const LEAPS = 0.25;              // farther apart or closer by this from one report to the next (as a logarithm: by 28 in 100)

const between = (least, value, most) => Math.min(most, Math.max(least, value));

// The view with no bare ground inside the page's own edges: a page larger than the holder covers it, a smaller one lies in its middle.
export function withinReach({ scale, x, y }, page, holder) {
  const farX = Math.max(0, (page.width * scale - holder.width) / 2), farY = Math.max(0, (page.height * scale - holder.height) / 2);
  return { scale, x: between(-farX, x, farX), y: between(-farY, y, farY) };
}

// The view after what lay at `from` has gone to `to` and the page has become `scale` large. (Places: from the holder's middle.)
export function movedTo(view, from, to, scale) {
  const larger = scale / view.scale;
  return { scale, x: to.x - (from.x - view.x) * larger, y: to.y - (from.y - view.y) * larger };
}

// How much larger two fingers want the page, from where they came down.
//   const larger = spreading({ at, apart }, time);     at: the middle between them, { x, y }; pixels and milliseconds
//   larger({ at, apart }, time)                        → 1.4
export function spreading(began, beganTime) {
  const enoughFor = (apart) => Math.max(WANDERS * apart, WANDERS_AT_LEAST);
  let enough = enoughFor(began.apart);
  let held = true;
  let from = began.apart;        // the distance theirs is measured against. It forgets where it was as they go their way
  let middle = began.at;         // where they are, evened out
  let size = 0, base = 0;        // (as logarithms: twice as far is always as much) the size held, and the distance from which on it counts
  let steady = 0, last = 0, speed = 0, lastTime = beganTime;
  return ({ at, apart }, time) => {
    const seconds = Math.max(0.001, (time - lastTime) / 1000), now = Math.log(apart);
    lastTime = time;
    const follows = 1 - Math.exp(-seconds / HAND_TREMBLES), next = { x: middle.x + follows * (at.x - middle.x), y: middle.y + follows * (at.y - middle.y) };
    const went = Math.hypot(next.x - middle.x, next.y - middle.y);
    middle = next;
    from += (apart - from) * (1 - Math.exp(-went * SPREADS / enough));
    const spread = apart - from;
    if (held) {
      if (Math.abs(spread) < enough) return Math.exp(size);
      held = false;
      base = Math.log(from + Math.sign(spread) * enough);
      steady = base;
      last = base;
      speed = 0;
    }
    const share = (hertz) => 1 / (1 + 1 / (2 * Math.PI * hertz * seconds));
    speed += share(SPEED) * ((now - last) / seconds - speed);
    last = now;
    steady += share(SLOW + QUICKER * Math.abs(speed)) * (now - steady);
    const larger = Math.exp(size + steady - base);
    if (Math.abs(spread) < enough * ONLY_MOVES / SPREADS) {
      held = true;
      size += steady - base;
      from = apart;
      enough = enoughFor(apart);
    }
    return larger;
  };
}

// Whether to pass over a report: leaping(apart) → (apart) => true for the first one of a leap.
export function leaping(beganApart) {
  let last = beganApart, passed = false;
  return (apart) => {
    passed = !passed && Math.abs(Math.log(apart / last)) > LEAPS;
    if (!passed) last = apart;
    return passed;
  };
}

export function pinchZoom({ strip, pageNow, begin, close, shown, signal, doubleTap = true }) {
  let page = null;               // the page that is large, or has fingers on it: { holder, image, width, height } as the whole page
  let view = { scale: 1, x: 0, y: 0 };
  let start = null;              // what the fingers began with: { at, view, larger (spreading), leaps (leaping) }
  let settling = 0;
  let sliding = 0;               // the slider is moving the page: the timer that says it has stopped
  let tap = null;                // the last tap, or the finger that may become one: { x, y, at, down }

  const sizeOf = (holder) => ({ width: holder.clientWidth, height: holder.clientHeight });

  function take() {
    if (page) return true;
    begin();
    const now = pageNow();
    if (!now) return false;
    page = { ...now, width: now.image.offsetWidth, height: now.image.offsetHeight };
    view = { scale: 1, x: 0, y: 0 };
    return true;
  }

  // (scrolled back first: a holder that no longer scrolls would keep its place, and show it again later)
  function shrink(holder, image) {
    holder.scrollTo({ left: 0, top: 0, behavior: 'instant' });
    delete holder.dataset.zoomed;
    image.style.removeProperty('--zoom');
  }

  // The page as it lies in its scrolling holder, as a view; and drawn there again, for the fingers to move.
  function lift() {
    if (sliding) { clearTimeout(sliding); sliding = 0; return; }
    if (settling) { clearTimeout(settling); settling = 0; delete page.image.dataset.settling; return; }
    const { holder, image } = page, room = sizeOf(holder);
    if (holder.dataset.zoomed !== undefined) {
      const farX = (page.width * view.scale - room.width) / 2, farY = (page.height * view.scale - room.height) / 2;
      view = withinReach({ scale: view.scale, x: farX > 0 ? farX - holder.scrollLeft : 0, y: farY > 0 ? farY - holder.scrollTop : 0 }, page, room);
      shrink(holder, image);
    }
    strip.dataset.held = '';
    draw();
  }

  function draw() {
    const { style } = page.image;
    style.setProperty('--zoom-scale', view.scale);
    style.setProperty('--zoom-x', view.x);
    style.setProperty('--zoom-y', view.y);
    page.image.dataset.moving = '';
    shown(view.scale);
  }

  // The fingers are off: the page takes its new size and scrolls from where it lies, or is the whole page again.
  function layDown() {
    const { holder, image } = page;
    delete image.dataset.moving;
    delete image.dataset.settling;
    for (const name of ['--zoom-scale', '--zoom-x', '--zoom-y']) image.style.removeProperty(name);
    if (view.scale <= HARDLY) {
      delete strip.dataset.held;
      page = null;
      shown(1);
      return;
    }
    const room = sizeOf(holder);
    image.style.setProperty('--zoom', view.scale);
    holder.dataset.zoomed = '';
    holder.scrollTo({ left: Math.max(0, (page.width * view.scale - room.width) / 2 - view.x), top: Math.max(0, (page.height * view.scale - room.height) / 2 - view.y), behavior: 'instant' });
    close();
  }

  function glideTo(goal) {
    view = goal;
    void page.image.offsetWidth;   // (the place it glides from is drawn first)
    page.image.dataset.settling = '';
    draw();
    settling = setTimeout(() => { settling = 0; layDown(); }, SETTLES);
  }

  function reset() {
    start = null;
    if (!page) return;
    clearTimeout(settling);
    clearTimeout(sliding);
    settling = 0;
    sliding = 0;
    const { holder, image } = page;
    shrink(holder, image);
    view = { scale: 1, x: 0, y: 0 };
    layDown();
  }

  // --- The slider and its magnifying glasses: about the middle of what is seen ---
  const MIDDLE = { x: 0, y: 0 };
  const aboutTheMiddle = (scale) => withinReach(movedTo(view, MIDDLE, MIDDLE, scale), page, sizeOf(page.holder));

  function to(scale) {
    if (start) return;
    if (!take()) { shown(1); return; }
    lift();
    view = aboutTheMiddle(scale);
    draw();
    sliding = setTimeout(() => { sliding = 0; layDown(); }, STILL);
  }

  function step(way) {
    if (start || !take()) return;
    lift();
    const scale = between(1, way > 0 ? view.scale * STEP : view.scale / STEP, MOST);
    glideTo(aboutTheMiddle(scale <= HARDLY ? 1 : scale));
  }

  // --- Two fingers ---
  // Where the fingers are: the middle between them (or the one that is left), and how far apart.
  function fingers(touches) {
    const box = page.holder.getBoundingClientRect(), [one, other = one] = touches;
    return {
      at: { x: (one.clientX + other.clientX) / 2 - box.left - box.width / 2, y: (one.clientY + other.clientY) / 2 - box.top - box.height / 2 },
      apart: Math.max(1, Math.hypot(one.clientX - other.clientX, one.clientY - other.clientY)),
    };
  }

  function hold({ touches, timeStamp }) {
    const now = fingers(touches);
    start = { at: now.at, view, larger: spreading(now, timeStamp), leaps: leaping(now.apart) };
  }

  // (preventDefault keeps the web view from scrolling or zooming by itself; it may have begun to scroll already)
  const mine = (event) => { if (MAY_SAY_NO && event.cancelable) event.preventDefault(); };

  strip.addEventListener('touchstart', (event) => {
    if (event.touches.length < 2) return;
    mine(event);
    tap = null;
    if (!start) {
      if (!take()) return;
      lift();
    }
    hold(event);
  }, { signal, passive: !MAY_SAY_NO });

  strip.addEventListener('touchmove', (event) => {
    if (!start) return;
    mine(event);
    const now = fingers(event.touches);
    if (event.touches.length > 1 && start.leaps(now.apart)) return;
    const scale = event.touches.length < 2 ? start.view.scale : between(LEAST, start.view.scale * start.larger(now, event.timeStamp), MOST);
    view = withinReach(movedTo(start.view, start.at, now.at, scale), page, sizeOf(page.holder));
    draw();
  }, { signal, passive: !MAY_SAY_NO });

  // One finger lifted: the other goes on moving the page. Both: it comes to rest.
  function lifted(event) {
    if (!start) return;
    if (event.touches.length > 0) { hold(event); return; }
    start = null;
    if (view.scale < 1) glideTo({ scale: 1, x: 0, y: 0 }); else layDown();
  }
  strip.addEventListener('touchend', lifted, { signal });
  strip.addEventListener('touchcancel', lifted, { signal });

  // --- A double tap (or a double click) ---
  if (doubleTap) listenForTaps();
  function listenForTaps() {
    strip.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0) { tap = null; return; }
      const again = tap && !tap.down && event.timeStamp - tap.at < TAP_LASTS && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < TAPS_APART;
      tap = { x: event.clientX, y: event.clientY, at: event.timeStamp, down: true, again };
    }, { signal });
    strip.addEventListener('pointercancel', () => { tap = null; }, { signal });
    strip.addEventListener('pointerup', (event) => {
      const isTap = tap && tap.down && event.timeStamp - tap.at < TAP_LASTS && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < TAP_MOVES;
      const isSecond = isTap && tap.again;
      tap = isTap && !isSecond ? { x: event.clientX, y: event.clientY, at: event.timeStamp, down: false } : null;
      if (!isSecond || start || settling || !take()) return;
      const isLarge = view.scale > HARDLY;
      lift();
      const { at } = fingers([event]);
      glideTo(isLarge ? { scale: 1, x: 0, y: 0 } : withinReach(movedTo(view, at, at, CLOSE), page, sizeOf(page.holder)));
    }, { signal });
  }

  signal.addEventListener('abort', () => { clearTimeout(settling); clearTimeout(sliding); });
  return { reset, to, step };
}
