import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import fs from 'fs';
// Every text item of a lectionary PDF with its page, x, y and width, as JSON: node items.mjs <pdf> <out.json>
const doc = await getDocument({ data: new Uint8Array(fs.readFileSync(process.argv[2])) }).promise;
const out = [];
for (let p = 1; p <= doc.numPages; p++) {
  const page = await doc.getPage(p);
  const tc = await page.getTextContent();
  for (const it of tc.items) if (it.str.trim()) out.push({ p, x: Math.round(it.transform[4]), y: Math.round(it.transform[5]), w: Math.round(it.width), s: it.str });
}
fs.writeFileSync(process.argv[3], JSON.stringify(out));
console.log(out.length);
