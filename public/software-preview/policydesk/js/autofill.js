// Reads a policy document (PDF, photo, scan, Word, text) in the browser and guesses the form fields. The file is never uploaded for reading.
import { parseAnyDate, INSURERS, normMobile, validMobile } from './utils.js';

// PDFs with text are read directly. Photos and scanned PDFs are read with OCR (Tesseract), loaded on first use.
// Files never leave the device: only the reading library is downloaded.
let pdfjs;
async function lib() {
  if (!pdfjs) {
    pdfjs = await import('./vendor/pdf.min.js');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.js', import.meta.url).href;
  }
  return pdfjs;
}
const OCR_LIB = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
let ocrWorker = null;
function loadScript(src) {
  return new Promise((ok, no) => { if (window.Tesseract) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('ocr-load')); document.head.appendChild(s); });
}
async function ocr(images, onStep) {
  onStep && onStep('Loading the text reader (first time only)…');
  await loadScript(OCR_LIB);
  if (!ocrWorker) ocrWorker = await window.Tesseract.createWorker('eng', 1, { logger: (m) => { if (m.status === 'recognizing text' && onStep) onStep(`Reading text… ${Math.round(m.progress * 100)}%`); } });
  let out = '';
  for (const img of images) { const r = await ocrWorker.recognize(img); out += r.data.text + '\n'; }
  return out;
}
// Downscale big phone photos so OCR stays quick.
async function imageToCanvas(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 2200 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close && bmp.close();
  return c;
}
async function pdfDoc(file) { const p = await lib(); return p.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise; }
export async function pdfText(file, doc) {
  doc = doc || await pdfDoc(file);
  let out = '';
  for (let i = 1; i <= Math.min(doc.numPages, 4); i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    let lastY = null;
    for (const it of tc.items) {
      const y = it.transform ? Math.round(it.transform[5]) : null;
      out += (lastY !== null && y !== lastY ? '\n' : ' ') + it.str;
      lastY = y;
    }
    out += '\n';
  }
  return out.replace(/[ \t]+/g, ' ');
}
async function pdfPagesAsImages(doc, max = 2) {
  const out = [];
  for (let i = 1; i <= Math.min(doc.numPages, max); i++) {
    const page = await doc.getPage(i); const vp = page.getViewport({ scale: 2 });
    const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; out.push(c);
  }
  return out;
}
// Minimal .docx reader: finds word/document.xml in the zip and strips the tags.
async function docxText(file) {
  const buf = new Uint8Array(await file.arrayBuffer()); const dv = new DataView(buf.buffer);
  let eocd = -1; for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('docx');
  let p = dv.getUint32(eocd + 16, true); const n = dv.getUint16(eocd + 10, true);
  for (let k = 0; k < n; k++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nlen));
    if (name === 'word/document.xml') {
      const ds = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
      let data = buf.subarray(ds, ds + csize);
      if (method === 8) data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      const xml = new TextDecoder().decode(data);
      return xml.replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, ' ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
    }
    p += 46 + nlen + xlen + clen;
  }
  throw new Error('docx');
}
// Read any supported document. Returns { text, how } or throws an Error whose message explains what happened.
export async function readDocument(file, onStep) {
  const name = (file.name || '').toLowerCase(); const type = file.type || '';
  if (type === 'application/pdf' || name.endsWith('.pdf')) {
    onStep && onStep('Reading the PDF…');
    let doc;
    try { doc = await pdfDoc(file); } catch (e) { const err = new Error(/password/i.test(e?.name + e?.message) ? 'This PDF is password-protected, so it cannot be read.' : 'This PDF could not be opened.'); throw err; }
    const t = await pdfText(file, doc);
    if (t.replace(/\s/g, '').length >= 40) return { text: t, how: 'pdf' };
    onStep && onStep('This looks like a scanned PDF. Reading it with OCR…');
    return { text: await ocr(await pdfPagesAsImages(doc), onStep), how: 'ocr' };
  }
  if (type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp)$/.test(name)) {
    onStep && onStep('Reading the photo…');
    let c; try { c = await imageToCanvas(file); } catch { throw new Error('This image format cannot be read here. Please use JPG or PNG.'); }
    return { text: await ocr([c], onStep), how: 'ocr' };
  }
  if (name.endsWith('.docx')) { onStep && onStep('Reading the Word file…'); return { text: await docxText(file), how: 'docx' }; }
  if (/^text\//.test(type) || /\.(txt|csv|html?|xml|json)$/.test(name)) return { text: (await file.text()).replace(/<[^>]+>/g, ' '), how: 'text' };
  throw new Error('Details can be read from PDF, photo (JPG/PNG), Word (.docx) or text files.');
}

const DATE = String.raw`(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}[\s\-]?[A-Za-z]{3,9}[\s\-,]*\d{4})`;
const AMT = String.raw`(?:₹|Rs\.?|INR)?\s*([\d,]+(?:\.\d{1,2})?)`;
const num = (s) => { const n = Number(String(s).replace(/,/g, '')); return isFinite(n) && n > 0 ? n : null; };

export function guessFields(text) {
  const g = {};
  const t = text;
  let m;
  if ((m = new RegExp(String.raw`(?:policy|certificate)(?:\s*\/\s*certificate)?\s*(?:no|number|#)\.?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\/\-]{5,})`, 'i').exec(t))) g.policy_no = m[1];
  if ((m = /(?:name\s*of\s*(?:the\s*)?(?:insured|proposer|policy\s*holder)|insured\s*name|proposer\s*name|policy\s*holder(?:\s*name)?|customer\s*name|insured\s*person(?:'s)?\s*name|name\s*of\s*(?:the\s*)?life\s*assured)\s*[:\-]?\s*(?:Mr\.?|Mrs\.?|Ms\.?|Shri|Smt\.?)?\s*([A-Za-z][A-Za-z .]{2,40}?)(?=\s{2,}|\n|$|\s+(?:address|policy|mobile|dob|date))/i.exec(t))) g.holder_name = m[1].trim().replace(/\s+/g, ' ');
  // period
  const per = new RegExp(String.raw`(?:policy\s*period|period\s*of\s*(?:insurance|cover)|cover\s*period)[^0-9]{0,30}${DATE}[^0-9]{1,25}${DATE}`, 'i').exec(t);
  if (per) { g.start_date = parseAnyDate(per[1].replace(/\s+/g, ' ')); g.end_date = parseAnyDate(per[2].replace(/\s+/g, ' ')); }
  const start = new RegExp(String.raw`(?:from|start\s*date|commencement(?:\s*date)?|period\s*of\s*insurance|risk\s*start|valid\s*from)[^0-9A-Za-z]{0,6}(?:date)?[^0-9]{0,20}${DATE}`, 'i').exec(t);
  const end = new RegExp(String.raw`(?:\bto\b|expiry(?:\s*date)?|end\s*date|till|upto|valid\s*(?:till|upto)|risk\s*end)[^0-9]{0,20}${DATE}`, 'i').exec(t);
  if (start && !g.start_date) g.start_date = parseAnyDate(start[1].replace(/\s+/g, ' '));
  if (end && !g.end_date) g.end_date = parseAnyDate(end[1].replace(/\s+/g, ' '));
  if (!g.end_date) {
    const all = [...t.matchAll(new RegExp(DATE, 'g'))].map((x) => parseAnyDate(x[1])).filter(Boolean);
    for (let i = 0; i < all.length - 1 && !g.end_date; i++) {
      const a = new Date(all[i]), b = new Date(all[i + 1]); const d = (b - a) / 864e5;
      if (d >= 330 && d <= 370) { g.start_date = g.start_date || all[i]; g.end_date = all[i + 1]; }
    }
  }
  if (g.start_date && g.end_date && g.end_date < g.start_date) delete g.end_date;
  if ((m = new RegExp(String.raw`(?:total\s*premium|gross\s*premium|premium\s*(?:amount|payable|paid)?|final\s*premium)(?:\s*\(.*?\))?\s*[:\-]?\s*${AMT}`, 'i').exec(t))) g.premium = num(m[1]);
  if ((m = new RegExp(String.raw`(?:sum\s*insured|sum\s*assured|insured\s*declared\s*value|\bIDV\b)(?:\s*\(.*?\))?\s*[:\-]?\s*${AMT}`, 'i').exec(t))) g.sum_insured = num(m[1]);
  if ((m = /\b([A-Z]{2}[\s-]?\d{1,2}[\s-]?[A-Z]{1,3}[\s-]?\d{4})\b/.exec(t))) g.vehicle_no = m[1].replace(/[\s-]/g, '').toUpperCase();
  if ((m = /(?:mobile|mob|phone|contact|cell)\s*(?:no\.?|number)?\s*[:\-]?\s*((?:\+?91[\s-]?)?[6-9]\d{4}\s?\d{5})/i.exec(t))) { const mo = normMobile(m[1]); if (validMobile(mo)) g.mobile = mo; }
  if ((m = /[\w.+-]+@[\w-]+\.[\w.]{2,}/.exec(t))) g.email = m[0];
  if ((m = new RegExp(String.raw`(?:date\s*of\s*birth|\bDOB\b)\s*[:\-]?\s*${DATE}`, 'i').exec(t))) g.dob = parseAnyDate(m[1]);
  if ((m = /nominee(?:\s*name)?\s*[:\-]?\s*([A-Za-z][A-Za-z .]{2,40}?)(?=\s{2,}|\n|$|\s+(?:relation|age))/i.exec(t))) g.nominee = m[1].trim();
  const rx = (n) => new RegExp('\\b' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
  const ins = [...INSURERS].sort((a, b) => b.length - a.length).find((n) => rx(n).test(t) || rx(n.replace(/ (General|Life|Insurance)$/, '')).test(t) && n.replace(/ (General|Life|Insurance)$/, '').length > 4);
  if (ins) g.insurer = ins;
  if (/two[\s-]?wheeler|motor\s*cycle|scooter|bike/i.test(t)) g.policy_type = 'Motor - Two Wheeler';
  else if (/private\s*car|car\s*(package|policy)|motor/i.test(t)) g.policy_type = 'Motor - Car';
  else if (/mediclaim|health|hospitali[sz]ation/i.test(t)) g.policy_type = 'Health';
  else if (/term\s*(life|plan|insurance)/i.test(t)) g.policy_type = 'Term Life';
  else if (/life\s*assured|life\s*insurance/i.test(t)) g.policy_type = 'Life';
  else if (/travel/i.test(t)) g.policy_type = 'Travel';
  Object.keys(g).forEach((k) => (g[k] === null || g[k] === '' || g[k] === undefined) && delete g[k]);
  return g;
}
