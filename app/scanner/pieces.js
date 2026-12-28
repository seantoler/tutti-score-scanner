// pieces.js — what a piece is, and the plain rules for finding and sorting them.
//
// A piece is one copy of some music you scanned: one song, movement or
// étude from one book. Only the title is required; everything else is
// optional, so anyone can organize as much or as little as they like.
//
//   {
//     id, title,
//     work,          the musical, opera, sonata or set it comes from ("The Little Mermaid")
//     composers,     ["Noel Regney", "Gloria Shayne"], one name each
//     composer,      the same names as one line ("Noel Regney and Gloria Shayne"), kept for
//                    searching and for pieces saved before Composers held several names
//     book,          the book it was scanned from ("Singer's Musical Theatre Anthology, Soprano Vol. 5")
//     bookPages,     its page numbers in that book ("112–117")
//     key,           "F major"
//     voiceType,     "Soprano"
//     instruments,   ["Voice", "Piano"]
//     arrangement,   "Sax quartet (SATB)"
//     pages,         [{ id, photoKey, cleanKey, previewKey, turn, ... }] in order; keys name
//                    files kept by the host (cleaner.js says what a cleaned page holds)
//     addedAt, updatedAt   ISO dates
//   }
//
// Nothing here touches storage or the page: the screens ask the host for
// the pieces and use these rules on them.

export const SORTS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'title', label: 'Title A–Z' },
  { value: 'work', label: 'Work A–Z' },
  { value: 'book', label: 'Book A–Z' },
];
export const DEFAULT_SORT = 'newest';

// The filters the Library offers, in the order of their buttons (after Sort).
export const FILTERS = [
  { field: 'work', label: 'Work', none: 'No works yet.' },
  { field: 'book', label: 'Book', none: 'No books yet.' },
  { field: 'instrument', label: 'Instrument', none: 'No instruments yet.' },
];

function clean(text) {
  return (text || '').trim();
}

// A piece's values for one filter (a piece can have several instruments).
function valuesOf(piece, field) {
  if (field === 'instrument') return (piece.instruments || []).map(clean).filter(Boolean);
  const value = clean(piece[field]);
  return value ? [value] : [];
}

// Every value of one filter in the library, with how many pieces have it,
// in A–Z order: what a filter's menu lists.
export function choicesFor(pieces, field) {
  const counts = new Map();
  for (const piece of pieces) {
    for (const value of valuesOf(piece, field)) {
      counts.set(value, (counts.get(value) || 0) + 1);
    }
  }
  const choices = Array.from(counts, ([value, count]) => ({ value, count }));
  choices.sort((first, second) => compareWords(first.value, second.value));
  return choices;
}

// Compares two names the way a person would: "étude" with "etude", 2 before 10.
export function compareWords(first, second) {
  return first.localeCompare(second, 'en-US', { sensitivity: 'base', numeric: true });
}

// Lowercase, with accents taken off, so "etude" finds "Étude".
function plain(text) {
  return clean(text).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// Does a piece match the search box? Every word typed must appear in its
// title, work, composer, book, arrangement, key, voice type or instruments.
export function matchesSearch(piece, search) {
  const words = plain(search).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = plain([
    piece.title, piece.work, ...composersOf(piece), piece.book, piece.arrangement,
    piece.key, piece.voiceType, ...(piece.instruments || []),
  ].join(' '));
  return words.every((word) => haystack.includes(word));
}

// Does a piece pass the chosen filters? Within one filter, any ticked value
// will do; across filters, all must hold (as Tutti Studio's Student ▾).
export function matchesFilters(piece, chosen) {
  for (const { field } of FILTERS) {
    const wanted = chosen[field] || [];
    if (wanted.length === 0) continue;
    const has = valuesOf(piece, field);
    if (!wanted.some((value) => has.includes(value))) return false;
  }
  return true;
}

function byText(field) {
  return (first, second) => {
    const firstText = clean(first[field]);
    const secondText = clean(second[field]);
    // Pieces with nothing in that field go after the others.
    if (!firstText && secondText) return 1;
    if (firstText && !secondText) return -1;
    return compareWords(firstText, secondText) || compareWords(first.title, second.title);
  };
}

export function sortPieces(pieces, sort) {
  const sorted = pieces.slice();
  if (sort === 'oldest') sorted.sort((first, second) => first.addedAt.localeCompare(second.addedAt));
  else if (sort === 'title') sorted.sort(byText('title'));
  else if (sort === 'work') sorted.sort(byText('work'));
  else if (sort === 'book') sorted.sort(byText('book'));
  else sorted.sort((first, second) => second.addedAt.localeCompare(first.addedAt));
  return sorted;
}

// A piece's composers, one name each. Pieces saved before Composers held several
// names have only the one line in composer; it becomes one name.
export function composersOf(piece) {
  if (Array.isArray(piece.composers)) return piece.composers.map(clean).filter(Boolean);
  const line = clean(piece.composer);
  return line ? [line] : [];
}

// Names as one line: "A", "A and B", "A, B and C".
export function namesAsLine(names) {
  const kept = names.map(clean).filter(Boolean);
  if (kept.length <= 1) return kept.join('');
  return `${kept.slice(0, -1).join(', ')} and ${kept[kept.length - 1]}`;
}

// A key as a file name shows it: "F major" → "F", "F minor" → "Fm", "Bb major" → "Bb".
// Anything else ("Original key") is left out of the name: returns ''.
export function keyForFileName(key) {
  const match = clean(key).replace(/♭/g, 'b').replace(/♯/g, '#')
    .match(/^([A-Ga-g])\s*([b#]?)\s*(major|maj|minor|min|m)?$/i);
  if (!match) return '';
  const note = match[1].toUpperCase() + match[2];
  const quality = (match[3] || 'major').toLowerCase();
  return quality.startsWith('maj') ? note : `${note}m`;
}

// A file name cut to a length Windows can still unpack and move about (Sean, Dec 20, 2026: File Explorer
// refused a .zip whose names ran to 190 letters; a whole path there may be 260). Cut at the end of a word
// where there is one in the last third, the ending (".pdf") kept, and nothing left dangling at the cut.
const SHORT_NAME = 60;
export function shortFileName(name, most = SHORT_NAME) {
  const dot = name.lastIndexOf('.');
  const ending = dot > 0 && name.length - dot <= 6 ? name.slice(dot) : '';
  const stem = ending ? name.slice(0, dot) : name;
  const room = Math.max(1, most - ending.length);
  if (stem.length <= room) return name;
  let cut = stem.slice(0, room);
  const space = cut.lastIndexOf(' ');
  if (stem[room] !== ' ' && space >= room * 2 / 3) cut = cut.slice(0, space);   // (not when the cut fell at a word's end)
  cut = cut.replace(/[\s.,;&(-]+$/, '');
  return `${cut || stem.slice(0, room)}${ending}`;
}

// The name a piece's PDF is saved and shared under (Sean, Dec 14, 2026):
//   Title (Key) - Work - Book, with the composers in place of Work and Book when it has neither.
//   "Maybe (Bb) - Annie - The Singer's Musical Theatre Anthology - Children's Edition.pdf"
// The marks file systems refuse are taken out.
export function exportFileName(piece, extension = 'pdf') {
  const safe = (text) => clean(text).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  const key = keyForFileName(piece.key);
  const title = safe(piece.title) || 'Sheet music';
  const parts = [key ? `${title} (${key})` : title];
  const work = safe(piece.work);
  const book = safe(piece.book);
  if (work) parts.push(work);
  if (book) parts.push(book);
  if (!work && !book) {
    const composers = safe(namesAsLine(composersOf(piece)));
    if (composers) parts.push(composers);
  }
  return `${parts.join(' - ')}.${extension}`;
}

// The details written into the PDF itself, as its document properties (Sean, Dec 14,
// 2026): apps that show a PDF's properties list them, as a music player shows an MP3's tags.
//   Title: the title. Author: the composers. Subject: the work.
//   Keywords: book and its pages, key, voice type, instruments, arrangement.
export function pdfProperties(piece) {
  const book = clean(piece.book);
  const bookPages = clean(piece.bookPages);
  const keywords = [
    book && bookPages ? `${book}, pp. ${bookPages}` : book || (bookPages ? `pp. ${bookPages}` : ''),
    piece.key, piece.voiceType, ...(piece.instruments || []), piece.arrangement,
  ].map(clean).filter(Boolean);
  return {
    title: clean(piece.title),
    author: namesAsLine(composersOf(piece)),
    subject: clean(piece.work),
    keywords: keywords.join('; '),
    creator: 'Tutti Score Scanner',
  };
}

function joined(parts) {
  return parts.map(clean).filter(Boolean).join(' · ');
}

// The library row's lines under the title; an empty line is left out.
export function rowLines(piece) {
  const pageCount = (piece.pages || []).length;
  // A page with its photo but no clean copy yet (and no failure) is still being cleaned.
  const waiting = (piece.pages || []).filter((page) => page.photoKey && !page.cleanKey && !page.failed).length;
  return {
    workLine: joined([piece.work, namesAsLine(composersOf(piece))]),
    bookLine: clean(piece.book),
    factsLine: joined([
      piece.key,
      piece.voiceType,
      piece.arrangement || (piece.instruments || []).join(', '),
      pageCount === 1 ? '1 page' : `${pageCount} pages`,
      waiting > 0 ? `${waiting} still cleaning` : '',
    ]),
  };
}

// Deletes one page from a piece (the piece's page and the viewer's "Delete page"): the piece is changed in
// one step (library.update), then the page's files go, except a photo still used by another page (a photo
// of an open book is shared by its two pages). Answers the piece as saved, or null when it is gone.
export async function removePage(host, pieceId, page) {
  const saved = await host.library.update(pieceId, (fresh) => ({ ...fresh, pages: (fresh.pages || []).filter((other) => other.id !== page.id) }));
  if (!saved) return null;
  const stillUsed = new Set(saved.pages.flatMap((other) => [other.photoKey, other.cleanKey, other.previewKey, other.retakeKey, other.colorKey]));
  for (const key of [page.photoKey, page.cleanKey, page.previewKey, page.retakeKey, page.colorKey]) {
    if (key && !stillUsed.has(key)) await host.files.remove(key).catch(() => {});
  }
  return saved;
}

// The two pages that were made from one photo, when this page is one of them: { first, second }, their places in the piece
// counted from 0, or null. A page being retaken is not: its new photo is of that page alone.
export function splitFromOnePhoto(piece, page) {
  const pages = (piece && piece.pages) || [];
  if (!page || !page.photoKey) return null;
  const both = pages.map((other, index) => ({ other, index })).filter(({ other }) => other.photoKey === page.photoKey);
  if (both.length !== 2 || both.some(({ other }) => other.retakeKey)) return null;
  return { first: both[0].index, second: both[1].index };
}

// Makes the two pages of one photo one page again (the viewer's "Undo the split", Doop frame 4f): the first of them waits to be
// cleaned anew, as one page this time (pages: 1), and the second goes, with what was made of both. The photo stays. Answers the piece as saved, or null when there was nothing to undo.
export async function undoSplit(host, pieceId, page) {
  let old = [];
  const saved = await host.library.update(pieceId, (fresh) => {
    const split = splitFromOnePhoto(fresh, (fresh.pages || []).find((other) => other.id === page.id));
    if (!split) return null;
    const pages = [...fresh.pages], first = pages[split.first];
    old = [first, pages[split.second]];
    pages[split.first] = { id: first.id, photoKey: first.photoKey, ...(first.taken ? { taken: first.taken } : {}), pages: 1 };
    pages.splice(split.second, 1);
    return { ...fresh, pages };
  });
  if (!saved || old.length === 0) return null;
  for (const made of old) for (const key of [made.cleanKey, made.previewKey, made.colorKey]) if (key) await host.files.remove(key).catch(() => {});
  return saved;
}
