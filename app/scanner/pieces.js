// pieces.js — what a piece is, and the plain rules for finding and sorting them.
//
// A piece is one copy of some music you scanned: one song, movement or
// étude from one book. Only the title is required; everything else is
// optional, so anyone can organize as much or as little as they like.
//
//   {
//     id, title,
//     work,          the musical, opera, sonata or set it comes from ("The Little Mermaid")
//     composer,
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
export function valuesOf(piece, field) {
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
    piece.title, piece.work, piece.composer, piece.book, piece.arrangement,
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

function joined(parts) {
  return parts.map(clean).filter(Boolean).join(' · ');
}

// The library row's lines under the title; an empty line is left out.
export function rowLines(piece) {
  const pageCount = (piece.pages || []).length;
  // A page with its photo but no clean copy yet (and no failure) is still being cleaned.
  const waiting = (piece.pages || []).filter((page) => page.photoKey && !page.cleanKey && !page.failed).length;
  return {
    workLine: joined([piece.work, piece.composer]),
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
