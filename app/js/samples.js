// samples.js — made-up pieces for trying the Library before scanning works.
//
// Only for the stand-alone app while it is being built. Open the app with
// ?samples at the end of its address (http://localhost:8080/app/?samples)
// to add these to an empty library; ?samples=clear takes them away again.
// They have no pictures: their pages show as blank paper. Every sample is
// marked sample: true, so clearing never touches a real piece.

const SAMPLES = [
  { title: 'Part of Your World', work: 'The Little Mermaid', composer: 'Alan Menken', book: 'Singer\'s Musical Theatre Anthology, Soprano Vol. 5', bookPages: '112–117', key: 'F major', voiceType: 'Soprano', instruments: ['Voice', 'Piano'], genres: ['Musical theatre', 'Disney'], pages: 6, daysAgo: 1 },
  { title: 'Part of Your World', work: 'The Little Mermaid', composer: 'Alan Menken', book: 'The Little Mermaid, vocal score', bookPages: '22–29', key: 'Bb major', voiceType: 'Original key', instruments: ['Voice', 'Piano'], genres: ['Musical theatre', 'Disney'], pages: 8, daysAgo: 2 },
  { title: 'Part of Your World (reprise)', work: 'The Little Mermaid', composer: 'Alan Menken', book: 'The Little Mermaid, vocal score', bookPages: '41–42', key: 'Bb major', voiceType: 'Original key', instruments: ['Voice', 'Piano'], genres: ['Musical theatre', 'Disney'], pages: 2, daysAgo: 2 },
  { title: 'Sonatina in C, Op. 36 No. 1: I. Allegro', work: 'Six Sonatinas, Op. 36', composer: 'Muzio Clementi', book: 'Piano Adventures 3A', key: 'C major', instruments: ['Piano'], genres: ['Classical'], pages: 3, daysAgo: 3 },
  { title: 'In the Mood', composer: 'Joe Garland', book: 'Hal Leonard Sax Quartet Series', key: 'Ab major', instruments: ['Alto sax', 'Tenor sax', 'Baritone sax'], arrangement: 'Sax quartet (SATB)', genres: ['Big band', 'Swing'], pages: 5, daysAgo: 5 },
  { title: 'Till There Was You', work: 'The Music Man', composer: 'Meredith Willson', book: 'The Music Man, vocal selections', key: 'Eb major', instruments: ['Voice', 'Piano'], genres: ['Musical theatre'], pages: 4, daysAgo: 8 },
  { title: 'Lip slur warm-ups', pages: 1, daysAgo: 9 },
  { title: 'Caro mio ben', composer: 'Giuseppe Giordani', book: '24 Italian Songs and Arias', key: 'D major', voiceType: 'Medium high voice', instruments: ['Voice', 'Piano'], genres: ['Art song', 'Classical'], pages: 2, daysAgo: 12 },
  { title: 'Étude No. 13', composer: 'J. L. Small', book: '27 Melodious and Rhythmical Exercises', instruments: ['Alto sax'], genres: ['Études'], pages: 2, daysAgo: 20 },
];

function daysAgoDate(days) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

export async function loadSamplesIfAsked(host) {
  const asked = new URLSearchParams(window.location.search).get('samples');
  if (asked === null) return;
  const pieces = await host.library.list();

  if (asked === 'clear') {
    for (const piece of pieces) {
      if (piece.sample) await host.library.remove(piece.id);
    }
    host.toast({ kind: 'success', text: 'Sample pieces removed.' });
    return;
  }

  // Already there (the address still says ?samples after a reload): nothing to do.
  if (pieces.some((piece) => piece.sample)) return;
  if (pieces.length > 0) {
    host.toast({ kind: 'info', text: 'Samples are only added to an empty library.' });
    return;
  }
  for (const sample of SAMPLES) {
    const pages = [];
    for (let number = 1; number <= sample.pages; number += 1) pages.push({ id: `sample-${number}` });
    const date = daysAgoDate(sample.daysAgo);
    await host.library.save({
      ...sample,
      instruments: sample.instruments || [],
      pages,
      sample: true,
      addedAt: date,
      updatedAt: date,
    });
  }
  host.toast({ kind: 'success', text: `${SAMPLES.length} sample pieces added.` });
}
