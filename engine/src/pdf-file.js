// pdf-file.js — writes the PDF file itself: its pages (each one picture), its document properties and its table of contents
// for programs. No library: a PDF of pictures is a short list of numbered objects and a table saying where each begins.
//
// pdfInPieces gives the file a piece at a time, so that a book of 200 pages never stands in memory whole: each page's bytes
// can be put away (in a file, on a phone) before the next page is drawn. buildPdf gives a short one whole. Both write the
// same bytes.

// A PDF text string: plain ASCII in (parentheses), anything else as UTF-16 in <hex> with its byte-order mark.
function pdfText(text) {
  const value = String(text);
  if (/^[\x20-\x7e]*$/.test(value)) return `(${value.replace(/[\\()]/g, (mark) => `\\${mark}`)})`;
  let hex = 'FEFF';
  for (let i = 0; i < value.length; i++) hex += value.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase();
  return `<${hex}>`;
}

// The PDF's document properties, as other apps show them (title, author, subject, keywords).
// info: { title, authors, subjects, keywords, codes, custom, creator, created (Date) }; empty ones are left out.
//   authors, subjects, keywords   lists of text; no text may hold a comma, which parts them in the file
//   betweenAuthors   what parts the authors in the file, where it isn't a comma and a space
//   codes     special keywords meant for programs ("keysf:-1"): with the keywords here, left out of pdfXmp
//   custom    { Name: text }: properties with names of their own (letters only)
function pdfInfo(info) {
  const rows = [];
  const add = (name, value) => { if (value) rows.push(`/${name} ${pdfText(value)}`); };
  const list = (values) => (values || []).join(', ');
  add('Title', info.title); add('Author', (info.authors || []).join(info.betweenAuthors || ', ')); add('Subject', list(info.subjects));
  add('Keywords', list([...(info.keywords || []), ...(info.codes || [])])); add('Creator', info.creator);
  for (const [name, value] of Object.entries(info.custom || {})) add(name, value);
  if (info.created instanceof Date && !isNaN(info.created)) {
    const d = info.created, two = (n) => String(n).padStart(2, '0');
    rows.push(`/CreationDate (D:${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}${two(d.getUTCHours())}${two(d.getUTCMinutes())}${two(d.getUTCSeconds())}Z)`);
  }
  return `<< ${rows.join(' ')} >>`;
}

// The same properties a second time, as the block of XML (an "XMP packet") that newer apps read before the ones
// above, or instead of them: MobileSheets finds the custom ones here, under Adobe's name for them, pdfx.
function pdfXmp(info) {
  // (XML allows no control characters; a space is the first that is not one)
  const text = (value) => Array.from(String(value)).filter((letter) => letter >= ' ').join('').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const rows = [];
  const add = (tag, value) => { if (value) rows.push(`<${tag}>${text(value)}</${tag}>`); };
  const inOneLanguage = (tag, value) => { if (value) rows.push(`<${tag}><rdf:Alt><rdf:li xml:lang="x-default">${text(value)}</rdf:li></rdf:Alt></${tag}>`); };
  const list = (tag, kind, values) => { if (values && values.length) rows.push(`<${tag}><rdf:${kind}>${values.map((value) => `<rdf:li>${text(value)}</rdf:li>`).join('')}</rdf:${kind}></${tag}>`); };
  inOneLanguage('dc:title', info.title);
  list('dc:creator', 'Seq', info.authors);
  inOneLanguage('dc:description', (info.subjects || []).join(', '));   // (what a PDF calls its Subject)
  list('dc:subject', 'Bag', info.keywords);
  add('pdf:Keywords', (info.keywords || []).join(', '));
  add('xmp:CreatorTool', info.creator);
  if (info.created instanceof Date && !isNaN(info.created)) add('xmp:CreateDate', info.created.toISOString().replace(/\.\d+Z$/, 'Z'));
  for (const [name, value] of Object.entries(info.custom || {})) add(`pdfx:${name}`, value);
  return `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:pdfx="http://ns.adobe.com/pdfx/1.3/" xmlns:xmp="http://ns.adobe.com/xap/1.0/">
${rows.join('\n')}
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="r"?>`;
}

// A PDF as it grows. count: how many pages there will be; pageW, pageH: a page's usual size in inches; info: optional (pdfInfo).
//   begin()       → the bytes that stand before the pages
//   page(image)   → the next page's bytes. image: { data (deflated), w, h, bpc, rgb (true: three bytes a pixel), pageW, pageH (this
//                   page's own size in inches, where it isn't the usual one) }
//   end()         → what stands after them
// Each answers a list of Uint8Arrays, to be written one after another.
export function pdfInPieces({ count, pageW, pageH, info }) {
  const encoder = new TextEncoder(), begins = [];   // (begins: where each object begins, from the start of the file)
  let written = 0, parts = [], pagesDone = 0;
  const put = (text) => { const bytes = typeof text === 'string' ? encoder.encode(text) : text; parts.push(bytes); written += bytes.length; };
  const object = (number, body, stream) => {
    begins[number] = written;
    put(`${number} 0 obj\n${body}\n`);
    if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); }
    put('endobj\n');
  };
  const handOut = () => { const out = parts; parts = []; return out; };
  // Without info the file has nothing but its pages; with it, two more objects after them: the properties, named
  // in the trailer, and the same as XML, named in the catalog.
  const infoAt = 3 + count * 3, xmpAt = infoAt + 1;

  return {
    begin() {
      put('%PDF-1.4\n%\xC2\xB5\xC2\xB6\n');
      const pages = Array.from({ length: count }, (_, index) => `${3 + index * 3} 0 R`);
      object(1, `<< /Type /Catalog /Pages 2 0 R${info ? ` /Metadata ${xmpAt} 0 R` : ''} >>`);
      object(2, `<< /Type /Pages /Count ${count} /Kids [${pages.join(' ')}] >>`);
      return handOut();
    },

    page(image) {
      const at = 3 + pagesDone * 3, width = ((image.pageW || pageW) * 72).toFixed(2), height = ((image.pageH || pageH) * 72).toFixed(2);
      pagesDone += 1;
      if (pagesDone > count) throw new Error('More pages than the PDF was begun for.');
      const content = encoder.encode(`q ${width} 0 0 ${height} 0 0 cm /Im0 Do Q`);
      object(at, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im0 ${at + 2} 0 R >> >> /Contents ${at + 1} 0 R >>`);
      object(at + 1, `<< /Length ${content.length} >>`, content);
      object(at + 2, `<< /Type /XObject /Subtype /Image /Width ${image.w} /Height ${image.h} /ColorSpace ${image.rgb ? '/DeviceRGB' : '/DeviceGray'} /BitsPerComponent ${image.bpc} /Filter /FlateDecode /Length ${image.data.length} >>`, image.data);
      return handOut();
    },

    end() {
      if (pagesDone !== count) throw new Error('Fewer pages than the PDF was begun for.');
      if (info) {
        const xmp = encoder.encode(pdfXmp(info));
        object(infoAt, pdfInfo(info));
        object(xmpAt, `<< /Type /Metadata /Subtype /XML /Length ${xmp.length} >>`, xmp);
      }
      const total = info ? xmpAt + 1 : infoAt, tableAt = written;
      let table = `xref\n0 ${total}\n0000000000 65535 f \n`;
      for (let number = 1; number < total; number += 1) table += `${String(begins[number]).padStart(10, '0')} 00000 n \n`;
      put(`${table}trailer\n<< /Size ${total} /Root 1 0 R${info ? ` /Info ${infoAt} 0 R` : ''} >>\nstartxref\n${tableAt}\n%%EOF\n`);
      return handOut();
    },
  };
}

// The whole file at once, as one Uint8Array. images: a list of what page() above takes.
export async function buildPdf(images, pageW, pageH, info) {
  const file = pdfInPieces({ count: images.length, pageW, pageH, info });
  const parts = [...file.begin(), ...images.flatMap((image) => file.page(image)), ...file.end()];
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { whole.set(part, at); at += part.length; }
  return whole;
}
