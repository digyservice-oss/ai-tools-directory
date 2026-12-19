// Reads a policy PDF in the browser and guesses the form fields. Nothing is sent anywhere.
import { parseAnyDate, INSURERS, normMobile, validMobile } from './utils.js';

let pdfjs;
async function lib() {
  if (!pdfjs) {
    pdfjs = await import('./vendor/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href;
  }
  return pdfjs;
}

export async function pdfText(file) {
  const p = await lib();
  const doc = await p.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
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

const DATE = String.raw`(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}[\s\-]?[A-Za-z]{3,9}[\s\-,]*\d{4})`;
const AMT = String.raw`(?:₹|Rs\.?|INR)?\s*([\d,]+(?:\.\d{1,2})?)`;
const num = (s) => { const n = Number(String(s).replace(/,/g, '')); return isFinite(n) && n > 0 ? n : null; };

export function guessFields(text) {
  const g = {};
  const t = text;
  let m;
  if ((m = new RegExp(String.raw`policy\s*(?:no|number|#)\.?\s*[:\-]?\s*([A-Z0-9][A-Z0-9\/\-]{5,})`, 'i').exec(t))) g.policy_no = m[1];
  if ((m = /(?:name\s*of\s*(?:the\s*)?(?:insured|proposer|policy\s*holder)|insured\s*name|proposer\s*name|policy\s*holder(?:\s*name)?|customer\s*name)\s*[:\-]?\s*(?:Mr\.?|Mrs\.?|Ms\.?|Shri|Smt\.?)?\s*([A-Za-z][A-Za-z .]{2,40}?)(?=\s{2,}|\n|$|\s+(?:address|policy|mobile|dob|date))/i.exec(t))) g.holder_name = m[1].trim().replace(/\s+/g, ' ');
  // period
  const start = new RegExp(String.raw`(?:from|start\s*date|commencement(?:\s*date)?|period\s*of\s*insurance|risk\s*start|valid\s*from)[^0-9A-Za-z]{0,6}(?:date)?[^0-9]{0,20}${DATE}`, 'i').exec(t);
  const end = new RegExp(String.raw`(?:\bto\b|expiry(?:\s*date)?|end\s*date|till|upto|valid\s*(?:till|upto)|risk\s*end)[^0-9]{0,20}${DATE}`, 'i').exec(t);
  if (start) g.start_date = parseAnyDate(start[1].replace(/\s+/g, ' '));
  if (end) g.end_date = parseAnyDate(end[1].replace(/\s+/g, ' '));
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
  if ((m = /(?:mobile|phone|contact)\s*(?:no\.?|number)?\s*[:\-]?\s*((?:\+?91[\s-]?)?[6-9]\d{4}\s?\d{5})/i.exec(t))) { const mo = normMobile(m[1]); if (validMobile(mo)) g.mobile = mo; }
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
