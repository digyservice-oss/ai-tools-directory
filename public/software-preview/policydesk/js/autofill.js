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
export async function pdfText(file, doc, cells) {
  doc = doc || await pdfDoc(file);
  let out = '';
  for (let i = 1; i <= Math.min(doc.numPages, 6); i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    let lastY = null;
    for (const it of tc.items) {
      if (typeof it.str !== 'string') continue;
      const y = it.transform ? Math.round(it.transform[5]) : null;
      out += (lastY !== null && y !== lastY ? '\n' : ' ') + it.str;
      lastY = y;
      if (cells && it.str.trim() && it.transform) cells.push({ s: it.str.trim(), x: it.transform[4], y: it.transform[5], w: it.width || it.str.length * 5, p: i });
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
    const cells = [];
    const t = await pdfText(file, doc, cells);
    if (t.replace(/\s/g, '').length >= 40) return { text: t, how: 'pdf', cells };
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
const AMT = String.raw`(?:₹|Rs\.?|INR)?[ \t]*([\d,]+(?:\.\d{1,2})?)`;
const num = (s) => { const n = Number(String(s).replace(/[₹,\s]|Rs\.?|INR/g, '')); return isFinite(n) && n > 0 ? n : null; };
const AMT_ONLY = /^(?:₹|Rs\.?|INR)?\s*\d[\d,]*(?:\.\d{1,2})?$/;
// A value written with X's (98XXXXXX41, IXXXXXXX9@GMAIL.COM) is hidden by the insurer. Leave such fields empty.
const masked = (v) => /[xX*]{3,}/.test(v || '');
// Words that are headings or column names, never a person's name.
const NOT_NAME = /^(details?|name|relation(ship)?|age|address|nominee|appointee|share|percentage|n\/?a|nil|none|not applicable)$/i;
const tidy = (v) => String(v || '').replace(/\s+/g, ' ').replace(/^[\s:,\-]+|[\s:,\-]+$/g, '');
const title = (v) => v.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const STATES = ['Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Orissa', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Delhi', 'New Delhi', 'Jammu and Kashmir', 'Jammu & Kashmir', 'Ladakh', 'Chandigarh', 'Puducherry', 'Pondicherry', 'India'];
const stateRx = new RegExp('\\b(?:' + STATES.map((x) => x.replace(/&/g, '&').replace(/ /g, '\\s+')).join('|') + ')\\b(?:\\s*\\(\\d{1,2}\\))?', 'gi');

// The value written after "Label:" on the same line, up to the next "Other label:" or the line end.
function labelValue(t, labelRx) {
  const rx = new RegExp(String.raw`(?:^|[^A-Za-z])(?:${labelRx})[ \t]*[:\-.][ \t]*([^\n]*)`, 'i');
  const m = rx.exec(t); if (!m) return null;
  let v = m[1];
  const stop = /\s+(?:[A-Z][A-Za-z.\/&]*(?:\s+(?:of|the|[A-Z][A-Za-z.\/&]*)){0,5})\s*:/.exec(v);
  if (stop) v = v.slice(0, stop.index);
  v = tidy(v);
  return v || null;
}
// Reads a table: finds the column heading and returns the value written under it.
function colValue(cells, headRx, okRx, rowY) {
  if (!cells || !cells.length) return null;
  for (const h of cells.filter((c) => headRx.test(c.s))) {
    const hx1 = h.x - 12, hx2 = h.x + Math.max(h.w, 24) + 12, hc = h.x + Math.max(h.w, 24) / 2;
    let c = cells.filter((v) => v.p === h.p && v.y < h.y - 2 && h.y - v.y < 320 && v !== h && okRx.test(v.s) && v.x < hx2 && v.x + v.w > hx1);
    if (rowY != null) c = c.filter((v) => Math.abs(v.y - rowY) < 4);
    if (!c.length) continue;
    const top = Math.max(...c.map((v) => v.y));
    c = c.filter((v) => top - v.y < 3).sort((a, b) => Math.abs(a.x + a.w / 2 - hc) - Math.abs(b.x + b.w / 2 - hc));
    return c[0].s;
  }
  return null;
}

export function guessFields(text, cells) {
  const g = {};
  const t = text;
  // Times like 00:00 or 23:59 Hrs sit between "From" and the date; drop them for date reading.
  const td = t.replace(/\b\d{1,2}[:;]\d{2}(?:[:;]\d{2})?(?:\s*(?:hrs?|hours|am|pm)\b)?/gi, ' ');
  let m, v;

  // Policy number (not the previous policy's number)
  for (const x of t.matchAll(/(previous|prev\.?|old|expiring|earlier)?[ \t]*(?:policy|certificate)(?:\s*\/\s*certificate)?\s*(?:no|number|#)\.?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\/\-]{5,})/gi)) {
    if (!x[1] && /\d/.test(x[2])) { g.policy_no = x[2]; break; }
  }
  // Customer name
  if ((m = /(?:name\s*of\s*(?:the\s*)?(?:insured|proposer|policy\s*holder|policyholder)(?:\s*\/\s*(?:policy\s*holder|policyholder|proposer|insured))?|insured\s*name|proposer\s*name|policy\s*holder(?:\s*name)?|customer\s*name|insured\s*person(?:'s)?\s*name|name\s*of\s*(?:the\s*)?life\s*assured)[ \t]*[:\-]?[ \t]*(?:Mr\.?|Mrs\.?|Ms\.?|Miss|Shri|Smt\.?|Dr\.?)?[ \t]*([A-Za-z][A-Za-z .]{2,40}?)(?=\s{2,}|\n|$|\s+(?:address|policy|mobile|dob|date|gstin))/i.exec(t)) && !NOT_NAME.test(m[1].trim())) g.holder_name = tidy(m[1]);
  if (!g.holder_name && (m = /(?:^|\n)[ \t]*To,?[ \t]*\n[ \t]*(?:Mr\.?|Mrs\.?|Ms\.?|Miss|Shri|Smt\.?|Dr\.?|M\/s\.?)[ \t]*([A-Za-z][A-Za-z .]{2,40}?)[ \t]*(?:\n|$)/i.exec(t))) g.holder_name = tidy(m[1]);

  // Dates
  const per = new RegExp(String.raw`(?:policy\s*period|period\s*of\s*(?:insurance|cover)|cover\s*period|insurance\s*period)[^0-9]{0,45}${DATE}[^0-9]{1,30}${DATE}`, 'i').exec(td);
  if (per) { g.start_date = parseAnyDate(per[1].replace(/\s+/g, ' ')); g.end_date = parseAnyDate(per[2].replace(/\s+/g, ' ')); }
  const start = new RegExp(String.raw`(?:\bfrom\b|start\s*date|commencement(?:\s*date)?|risk\s*start|valid\s*from)[^0-9]{0,25}${DATE}`, 'i').exec(td);
  const end = new RegExp(String.raw`(?:\bto\b|expiry(?:\s*date)?|end\s*date|till|upto|valid\s*(?:till|upto)|risk\s*end)[^0-9]{0,25}${DATE}`, 'i').exec(td);
  if (start && !g.start_date) g.start_date = parseAnyDate(start[1].replace(/\s+/g, ' '));
  if (end && !g.end_date) g.end_date = parseAnyDate(end[1].replace(/\s+/g, ' '));
  if (!g.end_date) {
    const all = [...td.matchAll(new RegExp(DATE, 'g'))].map((x) => parseAnyDate(x[1])).filter(Boolean);
    for (let i = 0; i < all.length - 1 && !g.end_date; i++) {
      const d = (new Date(all[i + 1]) - new Date(all[i])) / 864e5;
      if (d >= 330 && d <= 370) { g.start_date = g.start_date || all[i]; g.end_date = all[i + 1]; }
    }
  }
  if (g.start_date && g.end_date && g.end_date < g.start_date) delete g.end_date;

  // Premium: "Total premium" first, on the same line or under its column in a table.
  if ((m = new RegExp(String.raw`(?:total\s*premium|gross\s*premium|final\s*premium|premium\s*(?:amount|payable|paid))(?:[ \t]*\(.*?\))?[ \t]*[:\-]?[ \t]*${AMT}`, 'i').exec(t)) && num(m[1]) > 1) g.premium = num(m[1]);
  if (!g.premium && (v = colValue(cells, /total\s*prem/i, AMT_ONLY))) g.premium = num(v);
  if (!g.premium && (m = new RegExp(String.raw`(?<![a-z]\s?)premium(?:[ \t]*\(.*?\))?[ \t]*[:\-][ \t]*${AMT}`, 'i').exec(t)) && num(m[1]) > 1) g.premium = num(m[1]);

  // Sum insured: always the BASE sum insured. Bonus, inflation and NCB columns are never used.
  const SI_MIN = 10000;
  const bad = /(cumulative|bonus|inflation|super\s*ncb|ncb|recharge|restore|top[\s-]?up|additional)[^\n]{0,20}$/i;
  const siOk = (n) => n && n >= SI_MIN;
  if ((m = new RegExp(String.raw`base\s*sum\s*(?:insured|assured)(?:[ \t]*\(.*?\))?[ \t]*[:\-]?[ \t]*${AMT}`, 'i').exec(t)) && siOk(num(m[1]))) g.sum_insured = num(m[1]);
  if (!g.sum_insured && (v = colValue(cells, /base\s*sum|^base$/i, AMT_ONLY)) && siOk(num(v))) g.sum_insured = num(v);
  if (!g.sum_insured && (m = /base\s*sum\s*(?:insured|assured)/i.exec(t))) {
    // Text-only fallback: the first large amount after the heading (dates and ages are skipped).
    const after = t.slice(m.index, m.index + 1500).split(/nominee/i)[0];
    for (const x of after.matchAll(/(?:^|[\s|])((?:₹|Rs\.?)?\s*\d[\d,]{4,}(?:\.\d{1,2})?)(?=[\s|]|$)/g)) { if (siOk(num(x[1]))) { g.sum_insured = num(x[1]); break; } }
  }
  if (!g.sum_insured) {
    for (const x of t.matchAll(new RegExp(String.raw`(sum\s*insured|sum\s*assured|insured\s*declared\s*value|\bIDV\b)(?:[ \t]*\(.*?\))?[ \t]*[:\-]?[ \t]*${AMT}`, 'gi'))) {
      if (bad.test(t.slice(Math.max(0, x.index - 30), x.index))) continue;
      if (siOk(num(x[2]))) { g.sum_insured = num(x[2]); break; }
    }
  }
  if (!g.sum_insured && (v = colValue((cells || []).filter((c) => !bad.test(c.s)), /sum\s*(insured|assured)|\bIDV\b/i, AMT_ONLY)) && siOk(num(v))) g.sum_insured = num(v);

  if ((m = /\b([A-Z]{2}[\s-]?\d{1,2}[\s-]?[A-Z]{1,3}[\s-]?\d{4})\b/.exec(t))) g.vehicle_no = m[1].replace(/[\s-]/g, '').toUpperCase();

  // Mobile: only the customer's number on the same line as its label, never an intermediary's or a hidden one.
  for (const x of t.matchAll(/(intermediary|agent|broker|branch|toll|customer\s*care|helpline|call\s*cent(?:er|re))?[^\n]{0,25}?(?:mobile|mob|phone|contact|cell)[ \t]*(?:no\.?|number)?[ \t]*[:\-.]?[ \t]*([+\dXx*][\dXx* \-]{8,15})/gi)) {
    if (x[1]) continue;
    if (masked(x[2])) break;
    const mo = normMobile(x[2]); if (validMobile(mo)) { g.mobile = mo; } break;
  }
  // Email: the customer's own email next to an "Email" label. Company, insurer, intermediary and hidden emails are left out.
  const COMPANY_MAIL = /^(care|customer|customercare|support|help|helpdesk|info|contact|service|services|grievance|grievances|noreply|no-reply|claims?|health|motor|policy|renewals?|cs|admin|mail|enquiry|query)[\w.-]*@/i;
  const insurerMail = (e) => /@(?:[\w-]+\.)*(?:[\w-]*(?:insurance|assurance|general|lombard|ergo|allianz|tokio|bupa|digit|acko|zurich|kotak|tata|sbi|hdfc|icici|bajaj|reliance|chola|iffco|sompo|sundaram|liberty|magma|shriram|star|care|niva|manipal|lic|max|metlife|aegon|edelweiss|futuregenerali|generali|united|oriental|newindia|nationalinsurance)[\w-]*)\.(?:com|in|co\.in|net)$/i.test(e);
  let emailSeen = false;
  for (const x of t.matchAll(/(intermediary|agent|broker|branch|sales|servicing|company|insurer)?[^\n]{0,25}?e-?mail(?:\s*(?:id|address))?[ \t]*[:\-]?[ \t]*([^\s@]+@[\w.-]+\.[A-Za-z]{2,})/gi)) {
    if (x[1]) continue;
    emailSeen = true;
    const e = x[2].replace(/[.,;]+$/, '');
    if (!masked(e) && !COMPANY_MAIL.test(e) && !insurerMail(e)) g.email = e.toLowerCase();
    break;
  }
  if (!emailSeen && !/e-?mail/i.test(t)) {
    const all = [...t.matchAll(/[\w.+-]+@[\w-]+\.[\w.]{2,}/g)].map((x) => x[0].replace(/[.,;]+$/, '')).filter((e) => !masked(e) && !COMPANY_MAIL.test(e) && !insurerMail(e));
    if (all.length === 1) g.email = all[0].toLowerCase();
  }

  // Date of birth: on a label, or the "Self" row of the insured persons table.
  if ((m = new RegExp(String.raw`(?:date\s*of\s*birth|\bDOB\b)[ \t]*[:\-]?[ \t]*${DATE}`, 'i').exec(t))) g.dob = parseAnyDate(m[1]);
  if (!g.dob && cells) {
    const self = cells.find((c) => /^self$/i.test(c.s));
    if (self && (v = colValue(cells, /\bDOB\b|date\s*of\s*birth/i, /^\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{4}$/, self.y))) g.dob = parseAnyDate(v);
  }

  // Nominee: a real name only, never a heading such as "Nominee Details".
  if ((m = /nominee(?:\s*name)?[ \t]*[:\-][ \t]*(?:Mr\.?|Mrs\.?|Ms\.?|Shri|Smt\.?)?[ \t]*([A-Za-z][A-Za-z .]{2,40}?)(?=\s{2,}|\n|$|\s+(?:relation|age|share|\d))/i.exec(t)) && !NOT_NAME.test(m[1].trim())) g.nominee = tidy(m[1]);
  if (!g.nominee && (v = colValue(cells, /nominee\s*name|name\s*of\s*(?:the\s*)?nominee/i, /^[A-Za-z][A-Za-z .]{2,40}$/)) && !NOT_NAME.test(v)) g.nominee = tidy(v);

  // Plan / product: what is written against "Plan name", "Product name" and "Policy category".
  const plan = [labelValue(t, String.raw`plan\s*name|product\s*name|name\s*of\s*(?:the\s*)?(?:plan|product)`), labelValue(t, String.raw`(?:policy|product|plan)\s*category|plan\s*type|cover\s*type`)]
    .filter((x) => x && !/^(n\/?a|nil|none)$/i.test(x) && x.length <= 60);
  if (plan.length) g.plan_name = [...new Set(plan)].join(' - ');

  // Address and city of the customer.
  let addr = labelValue(t.replace(/[ \t]+(?:District|Dist\.?)[ \t]*:/gi, ' District '), String.raw`(?:correspondence|communication|mailing|permanent|residential|registered)?\s*address(?:\s*of\s*(?:the\s*)?(?:policy\s*holder|policyholder|proposer|insured))?`);
  if (!addr && (m = /(?:^|\n)[ \t]*To,?[ \t]*\n[^\n]+\n((?:[^\n]+\n){1,4})/i.exec(t))) addr = tidy(m[1].split(/\n/).filter((l) => l.trim() && !/^(ref|date|dear|sub|subject|policy|mobile|phone|email)\b/i.test(l.trim())).join(', '));
  if (addr && addr.length > 6 && !masked(addr)) {
    g.address = addr.replace(/\s*,?\s*India\.?$/i, '').replace(/\(\d{1,2}\)/g, '').replace(/\s+,/g, ',').trim();
    let city = null;
    if ((m = /District\s*[:\-]?\s*([A-Za-z][A-Za-z ]{2,40})/i.exec(addr))) city = m[1].replace(stateRx, '').trim().split(/\s{2,}/)[0];
    if (!city && (m = /([A-Za-z][A-Za-z ]{2,30}?)\s*[-,]?\s*\d{6}\b/.exec(addr))) city = m[1].replace(stateRx, '').trim().split(/[,\s]+/).pop();
    if (!city && (m = /,\s*([A-Za-z][A-Za-z ]{2,30})\s*,\s*(?:[A-Za-z ]+)$/.exec(addr))) city = m[1];
    if (city && city.length >= 3) g.city = title(city.trim());
  }
  if (!g.city && (m = /(?:^|\n)[^\n]*?\bcity[ \t]*[:\-][ \t]*([A-Za-z][A-Za-z ]{2,30})/i.exec(t))) g.city = title(tidy(m[1]));

  // Insurer
  const rx = (n) => new RegExp('\\b' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
  const ins = [...INSURERS].sort((a, b) => b.length - a.length).find((n) => rx(n).test(t) || rx(n.replace(/ (General|Life|Insurance)$/, '')).test(t) && n.replace(/ (General|Life|Insurance)$/, '').length > 4);
  if (ins) g.insurer = ins;
  if (/two[\s-]?wheeler|motor\s*cycle|scooter|bike/i.test(t)) g.policy_type = 'Motor - Two Wheeler';
  else if (/private\s*car|car\s*(package|policy)|motor/i.test(t)) g.policy_type = 'Motor - Car';
  else if (/mediclaim|health|hospitali[sz]ation/i.test(t)) g.policy_type = 'Health';
  else if (/term\s*(life|plan|insurance)/i.test(t)) g.policy_type = 'Term Life';
  else if (/life\s*assured|life\s*insurance/i.test(t)) g.policy_type = 'Life';
  else if (/travel/i.test(t)) g.policy_type = 'Travel';
  Object.keys(g).forEach((k) => (g[k] === null || g[k] === '' || g[k] === undefined || Number.isNaN(g[k])) && delete g[k]);
  return g;
}
