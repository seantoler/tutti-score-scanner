// zip.js — several files put together in one .zip file, for handing a piece's photos and its
// PDF over in one go when testing (the Export menu's "Send test files" or "Save test files").
//
// The files are stored as they are, not squeezed: photos and PDFs are squeezed already. Plain
// JavaScript, no dependencies. Nothing here sends anything anywhere: it only builds the bytes.

// The check number (CRC-32) every .zip keeps for each file, so a damaged file is noticed.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let value = n;
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[n] = value >>> 0;
  }
  return table;
})();
export function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// A date in the two 16-bit numbers a .zip uses (to the nearest two seconds; years from 1980).
function zipDate(date) {
  const year = Math.max(1980, date.getFullYear());
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    day: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

/* Builds the .zip.
 *   files   [{ name, bytes (Uint8Array) }], in the order they should be listed. Two files of the
 *           same name would hide each other when unpacked, so a later one gets " (2)", " (3)"…
 *           before its ending.
 *   date    the date written on every file (default: now)
 * Returns the .zip's bytes (a Uint8Array).
 */
export function zipOf(files, date = new Date()) {
  const encoder = new TextEncoder(), { time, day } = zipDate(date), used = new Set();
  const entries = files.map((file) => {
    // a name stays in the .zip's own folder: no slashes, nor the other marks a file name may not have
    const clean = file.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'file', dot = clean.lastIndexOf('.');
    let name = clean;
    for (let copy = 2; used.has(name.toLowerCase()); copy++) name = dot > 0 ? `${clean.slice(0, dot)} (${copy})${clean.slice(dot)}` : `${clean} (${copy})`;
    used.add(name.toLowerCase());
    return { nameBytes: encoder.encode(name), bytes: file.bytes, crc: crc32(file.bytes) };
  });
  let size = 22; // the closing record
  for (const entry of entries) size += 30 + entry.nameBytes.length + entry.bytes.length + 46 + entry.nameBytes.length;
  const out = new Uint8Array(size), view = new DataView(out.buffer);
  let at = 0;
  // every file: a short heading, then the file itself
  for (const entry of entries) {
    entry.offset = at;
    view.setUint32(at, 0x04034b50, true);            // "a file follows"
    view.setUint16(at + 4, 20, true);                // the oldest kind of .zip is enough to read this
    view.setUint16(at + 6, 0x0800, true);            // the name is written in UTF-8
    view.setUint16(at + 8, 0, true);                 // stored, not squeezed
    view.setUint16(at + 10, time, true); view.setUint16(at + 12, day, true);
    view.setUint32(at + 14, entry.crc, true);
    view.setUint32(at + 18, entry.bytes.length, true); view.setUint32(at + 22, entry.bytes.length, true);
    view.setUint16(at + 26, entry.nameBytes.length, true); view.setUint16(at + 28, 0, true);
    out.set(entry.nameBytes, at + 30); out.set(entry.bytes, at + 30 + entry.nameBytes.length);
    at += 30 + entry.nameBytes.length + entry.bytes.length;
  }
  // the list of contents at the end, which is what an unpacking program reads first
  const listStart = at;
  for (const entry of entries) {
    view.setUint32(at, 0x02014b50, true);
    view.setUint16(at + 4, 20, true); view.setUint16(at + 6, 20, true);
    view.setUint16(at + 8, 0x0800, true); view.setUint16(at + 10, 0, true);
    view.setUint16(at + 12, time, true); view.setUint16(at + 14, day, true);
    view.setUint32(at + 16, entry.crc, true);
    view.setUint32(at + 20, entry.bytes.length, true); view.setUint32(at + 24, entry.bytes.length, true);
    view.setUint16(at + 28, entry.nameBytes.length, true);
    // (no extra field, no comment, one disk, no special attributes: all left at 0)
    view.setUint32(at + 42, entry.offset, true);
    out.set(entry.nameBytes, at + 46);
    at += 46 + entry.nameBytes.length;
  }
  view.setUint32(at, 0x06054b50, true);              // the closing record
  view.setUint16(at + 8, entries.length, true); view.setUint16(at + 10, entries.length, true);
  view.setUint32(at + 12, at - listStart, true); view.setUint32(at + 16, listStart, true);
  return out;
}
