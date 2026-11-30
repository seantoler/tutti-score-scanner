// dom.js — small helpers every screen uses to make page elements.
//
// Text is always set as text, never as HTML, so a piece's title can never
// break the page. Class names only: no colors or sizes are set here
// (Tutti's rule: styles live in the CSS, with Tutti's variables).

// Makes an element with a class and, if given, its text.
export function element(tag, className, text) {
  const made = document.createElement(tag);
  if (className) made.className = className;
  if (text !== undefined && text !== null) made.textContent = text;
  return made;
}

// Tutti's three kinds of button (Tutti Studio DECISIONS.md "Three kinds of
// button"): filled is a plain <button> with no class, outlined is
// .button-quiet, bare is .button-link; a red main button is .danger-button.
export function button(kind, text) {
  const classes = { filled: '', outlined: 'button-quiet', bare: 'button-link', danger: 'danger-button' };
  const made = element('button', classes[kind] || '', text);
  made.type = 'button';
  return made;
}

// A link that looks like a filled button with round ends: only for what
// starts something (New piece, Take photos), as Tutti's New lesson is.
export function pillLink(address, text) {
  const link = element('a', 'button scanner-pill', text);
  link.href = address;
  return link;
}

// Lucide icons (ISC license), drawn inline so they take the text's color.
const ICON_PATHS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
};

export function icon(name) {
  const holder = element('span', 'icon');
  holder.setAttribute('aria-hidden', 'true');
  holder.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[name]}</svg>`;
  return holder;
}

// "1 piece", "3 pieces": numbers written the American way (1,234).
export function countOf(count, one, many) {
  return `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;
}
