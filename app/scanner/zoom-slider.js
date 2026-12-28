// zoom-slider.js — the slider under the page in the viewer that says and sets how large the page is shown (Doop frame 4g; Sean,
// Dec 28, 2026). It works beside the two fingers and the double tap of pinch-zoom.js, and moves along with them.
//
//   const slider = zoomSlider({ most, to, step, signal });
//       most        the largest: so many times the whole page, 1 being the whole page
//       to(scale)   the slider was moved: show the page so large
//       step(way)   a magnifying glass was tapped: 1 a step larger, -1 a step smaller
//   slider.root          the row: smaller, the slider, larger, and the number ("2.5×")
//   slider.show(scale)   the page is so large now
//
// The same distance on the slider always makes the page larger by the same factor, so from 1 to 2 it goes as far as from 2 to 4.

import { element, icon } from './dom.js';

const FINENESS = 0.005;          // of the slider's length

export function shareOf(scale, most) {
  return Math.min(1, Math.max(0, Math.log(scale) / Math.log(most)));
}
export function scaleAt(share, most) {
  return most ** share;
}
// "1", "2.5": one place after the point, and none where it is 0.
export function inWords(scale) {
  return String(Math.round(scale * 10) / 10);
}

export function zoomSlider({ most, to, step, signal }) {
  const root = element('div', 'scanner-zoom');
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', 'Magnification');

  function glass(iconName, words, way) {
    const made = element('button', 'scanner-zoom-glass');
    made.type = 'button';
    made.setAttribute('aria-label', words);
    made.title = words;
    made.append(icon(iconName));
    made.addEventListener('click', () => step(way), { signal });
    return made;
  }
  const smaller = glass('zoom-out', 'Smaller', -1);
  const larger = glass('zoom-in', 'Larger', 1);

  const slider = element('input', 'scanner-zoom-slider');
  slider.type = 'range';
  slider.min = '0';
  slider.max = '1';
  slider.step = String(FINENESS);
  slider.setAttribute('aria-label', 'Magnification');
  const number = element('span', 'scanner-zoom-number');
  number.setAttribute('aria-hidden', 'true');   // (the slider says it)
  root.append(smaller, slider, larger, number);

  function show(scale) {
    const share = shareOf(scale, most), words = inWords(Math.max(1, scale));
    // (left alone while it is what set the page's size, or it would tremble under the finger)
    if (Math.abs(Number(slider.value) - share) > FINENESS) slider.value = String(share);
    slider.style.setProperty('--zoom-share', share);
    slider.setAttribute('aria-valuetext', words === '1' ? 'The whole page' : `${words} times`);
    number.textContent = `${words}×`;
    smaller.setAttribute('aria-disabled', String(share === 0));
    larger.setAttribute('aria-disabled', String(share === 1));
  }

  slider.addEventListener('input', () => to(scaleAt(Number(slider.value), most)), { signal });
  slider.value = '0';
  show(1);
  return { root, show };
}
