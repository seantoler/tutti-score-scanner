// common-choices.js — suggestions offered even before the library has any.
//
// Keys, voice types and instruments have a small, well-known set of names,
// so New piece suggests them from the start (Doop frame 2: "every box
// suggests"). What the library already uses comes first, with its count;
// these fill in after. Works, composers and books come only from the library.

const NOTES = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb'];

export const COMMON_KEYS = [
  ...NOTES.map((note) => `${note} major`),
  ...['A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'D', 'G', 'C', 'F', 'Bb', 'Eb', 'Ab'].map((note) => `${note} minor`),
];

export const COMMON_VOICE_TYPES = [
  'Soprano', 'Mezzo-soprano', 'Alto', 'Tenor', 'Baritone', 'Bass',
  'High voice', 'Medium high voice', 'Medium voice', 'Medium low voice', 'Low voice', 'Original key',
];

export const COMMON_INSTRUMENTS = [
  'Voice', 'Piano', 'Alto sax', 'Tenor sax', 'Soprano sax', 'Baritone sax', 'Flute', 'Clarinet',
  'Trumpet', 'Trombone', 'Violin', 'Viola', 'Cello', 'Guitar', 'Bass', 'Drums',
];

// The library's own values first (with counts), then common names not used yet.
export function withCommon(fromLibrary, common) {
  const merged = fromLibrary.slice();
  const known = new Set(fromLibrary.map((choice) => choice.value.toLowerCase()));
  for (const name of common) {
    if (!known.has(name.toLowerCase())) merged.push({ value: name });
  }
  return merged;
}
