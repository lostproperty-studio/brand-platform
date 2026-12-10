// A PDF made of whole-page pictures: one JPEG per page, each filling a page of the given size (in points). Written by
// hand so the PDF editor can download its slides without a PDF library: a catalog, a page tree, and for each page
// the page, its drawing instructions and its picture, then the table of where each of those starts.

export type PdfPage = { jpeg: Uint8Array; width: number; height: number };

const enc = new TextEncoder();

/** A title for the PDF's properties, in UTF-16 so any client name survives */
function textString(s: string) {
  let hex = 'FEFF';
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c > 0xffff) { const v = c - 0x10000; hex += (0xd800 + (v >> 10)).toString(16).padStart(4, '0') + (0xdc00 + (v & 0x3ff)).toString(16).padStart(4, '0'); }
    else hex += c.toString(16).padStart(4, '0');
  }
  return `<${hex.toUpperCase()}>`;
}

export function pdfFromJpegs(pages: PdfPage[], size: { w: number; h: number } = { w: 1152, h: 648 }, title?: string): Uint8Array {
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (b: Uint8Array) => { parts.push(b); length += b.length; };
  const text = (s: string) => push(enc.encode(s));
  const obj = (n: number, body: string, stream?: Uint8Array) => {
    offsets[n] = length;
    text(`${n} 0 obj\n${body}\n`);
    if (stream) { text('stream\n'); push(stream); text('\nendstream\n'); }
    text('endobj\n');
  };

  // %PDF header, then a comment line of high bytes so tools treat the file as binary
  text('%PDF-1.4\n'); push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  const first = 4; // 1 catalog, 2 pages, 3 info; each page takes three objects from 4
  const kids = pages.map((_, i) => `${first + i * 3} 0 R`).join(' ');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  obj(3, `<< /Producer (Lost Property brand platform)${title ? ` /Title ${textString(title)}` : ''} >>`);
  const W = +size.w.toFixed(2), H = +size.h.toFixed(2);
  pages.forEach((p, i) => {
    const n = first + i * 3;
    const draw = enc.encode(`q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`);
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
    obj(n + 1, `<< /Length ${draw.length} >>`, draw);
    obj(n + 2, `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>`, p.jpeg);
  });
  const count = first + pages.length * 3;
  const xref = length;
  text(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let n = 1; n < count; n++) text(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`);
  text(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const b of parts) { out.set(b, at); at += b.length; }
  return out;
}
