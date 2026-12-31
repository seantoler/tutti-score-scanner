// page-arrows.js — ‹ 3 of 12 ›: the two round buttons that go to the next or the previous page, and where one is. The viewer
// and Edit page have the same ones (Doop frames 4h and 8c to 8f); scanner.css says where they stand.
//
//   const arrows = pageArrows({ turnBy, signal });     turnBy(way): 1 the next page, -1 the previous one
//   arrows.previous, arrows.next, arrows.count         the three elements
//   arrows.show(number, total, { back, on })           which page it is; whether there is one to go to on either side

import { element } from './dom.js';

const SVG = 'http://www.w3.org/2000/svg';

function arrow(words, line) {
  const made = element('button', 'scanner-viewer-arrow');
  made.type = 'button';
  made.setAttribute('aria-label', words);
  const picture = document.createElementNS(SVG, 'svg');
  picture.setAttribute('viewBox', '0 0 24 24');
  picture.setAttribute('aria-hidden', 'true');
  picture.classList.add('scanner-viewer-chevron');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', line);
  picture.append(path);
  made.append(picture);
  return made;
}

export function pageArrows({ turnBy, signal }) {
  const previous = arrow('Previous page', 'm15 18-6-6 6-6');
  const next = arrow('Next page', 'm9 18 6-6-6-6');
  previous.classList.add('scanner-arrow-back');
  next.classList.add('scanner-arrow-on');
  previous.addEventListener('click', () => turnBy(-1), { signal });
  next.addEventListener('click', () => turnBy(1), { signal });
  // What is seen, and what is read out: always "Page 120 of 184", also where a phone held upright has no room for the word.
  const count = element('span', 'scanner-viewer-count'), seen = element('span'), numbers = element('span'), said = element('span', 'visually-hidden');
  seen.setAttribute('aria-hidden', 'true');
  seen.append(element('span', 'scanner-viewer-count-word', 'Page '), numbers);
  said.setAttribute('aria-live', 'polite');
  count.append(seen, said);
  return {
    previous,
    next,
    count,
    show(number, total, { back = number > 1, on = number < total } = {}) {
      const words = `${number} of ${total}`;
      if (numbers.textContent !== words) {
        numbers.textContent = words;
        said.textContent = `Page ${words}`;
      }
      previous.setAttribute('aria-disabled', String(!back));
      next.setAttribute('aria-disabled', String(!on));
    },
  };
}
