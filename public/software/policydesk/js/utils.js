// Small helpers shared by every screen.
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const pad = (n) => String(n).padStart(2, '0');
export function toISO(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function todayISO() { return window.__PD_TODAY || toISO(new Date()); }
export function parseISO(s) { if (!s) return null; const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); }
export function addDays(iso, n) { const d = parseISO(iso); d.setDate(d.getDate() + n); return toISO(d); }
export function addYears(iso, n) { const d = parseISO(iso); d.setFullYear(d.getFullYear() + n); return toISO(d); }
export function daysBetween(a, b) { return Math.round((parseISO(b) - parseISO(a)) / 86400000); }
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtDate(iso) { if (!iso) return '–'; const d = parseISO(iso); return `${pad(d.getDate())} ${MON[d.getMonth()]} ${d.getFullYear()}`; }
export function fmtINR(n) {
  if (n === null || n === undefined || n === '' || isNaN(n)) return '–';
  return '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

// Indian mobile: keep 10 digits, drop +91 / 0 prefix
export function normMobile(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d;
}
export const validMobile = (m) => /^[6-9]\d{9}$/.test(m);
export const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
export function fmtMobile(m) { return m ? `+91 ${m.slice(0, 5)} ${m.slice(5)}` : '–'; }

// Where a policy stands today
export function policyState(p, today = todayISO(), windowDays = 30) {
  if (p.status && p.status !== 'active') return p.status;
  if (!p.end_date) return 'active';
  const d = daysBetween(today, p.end_date);
  if (d < 0) return 'expired';
  if (d <= windowDays) return 'due';
  return 'active';
}
export const STATE_LABEL = { active: 'Active', due: 'Renewal due', expired: 'Expired', renewed: 'Renewed', lost: 'Lost', cancelled: 'Cancelled' };
export function stateChip(p, today, w) { const s = policyState(p, today, w); return `<span class="chip ${s}">${STATE_LABEL[s]}</span>`; }

export function daysToBirthday(dob, today = todayISO()) {
  if (!dob) return null;
  const t = parseISO(today); const b = parseISO(dob);
  let next = new Date(t.getFullYear(), b.getMonth(), b.getDate());
  if (b.getMonth() === 1 && b.getDate() === 29 && next.getMonth() !== 1) next = new Date(t.getFullYear(), 1, 28);
  if (next < t) next = new Date(t.getFullYear() + 1, b.getMonth(), b.getDate());
  return Math.round((next - t) / 86400000);
}

export function relDays(n) {
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

export function fillTemplate(tpl, vars) { return String(tpl || '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? '')); }
export function waLink(mobile, text) { return `https://wa.me/91${mobile}?text=${encodeURIComponent(text)}`; }

export const DEFAULT_TPL = {
  renewal: 'Namaste {name} ji, aapki {insurer} {type} policy ({policy_no}) {end_date} ko khatam ho rahi hai ({days_text}). Premium: {premium}. Renewal ke liye isi number par reply karein. – {agent_name}, {agency} {agent_phone}',
  expired: 'Namaste {name} ji, aapki {insurer} {type} policy ({policy_no}) {end_date} ko expire ho chuki hai. Bina cover ke nuksaan ho sakta hai, aaj hi renew karwa lein. Main madad kar dunga. – {agent_name} {agent_phone}',
  birthday: 'Janamdin ki hardik shubhkamnayein {name} ji! Aapka naya saal swasth aur khushiyon bhara ho. – {agent_name}, {agency}'
};

export function debounce(fn, ms = 200) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

// Parse many Indian date styles into YYYY-MM-DD
export function parseAnyDate(s) {
  if (!s) return '';
  s = String(s).trim();
  let m;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  if ((m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/.exec(s))) {
    let y = +m[3]; if (y < 100) y += 2000;
    const d = +m[1], mo = +m[2];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
    return `${y}-${pad(mo)}-${pad(d)}`;
  }
  if ((m = /^(\d{1,2})[\s\-\/]*([A-Za-z]{3,9})[\s\-\/,]*(\d{4})$/.exec(s))) {
    const mo = MON.findIndex((x) => x.toLowerCase() === m[2].slice(0, 3).toLowerCase());
    if (mo < 0) return '';
    return `${m[3]}-${pad(mo + 1)}-${pad(m[1])}`;
  }
  return '';
}

// CSV (Excel friendly)
export function toCSV(rows, cols) {
  const q = (v) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\ufeff' + [cols.map((c) => q(c.label)).join(','), ...rows.map((r) => cols.map((c) => q(c.get(r))).join(','))].join('\r\n');
}
export function parseCSV(text) {
  text = text.replace(/^\ufeff/, '');
  const rows = []; let row = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}
export function download(name, content, type = 'text/csv;charset=utf-8') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

export const POLICY_TYPES = ['Health', 'Motor - Car', 'Motor - Two Wheeler', 'Motor - Commercial', 'Life', 'Term Life', 'Personal Accident', 'Travel', 'Home', 'Shop / Fire', 'Other'];
export const PAY_MODES = ['Yearly', 'Half-yearly', 'Quarterly', 'Monthly', 'Single'];
export const INSURERS = ['LIC', 'HDFC Life', 'ICICI Prudential Life', 'SBI Life', 'Axis Max Life', 'Bajaj Allianz Life', 'Tata AIA Life', 'Kotak Life', 'PNB MetLife', 'Aditya Birla Sun Life', 'Canara HSBC Life', 'New India Assurance', 'United India Insurance', 'National Insurance', 'Oriental Insurance', 'ICICI Lombard', 'HDFC ERGO', 'Bajaj Allianz General', 'Tata AIG', 'SBI General', 'Reliance General', 'Go Digit', 'Acko', 'Zuno General', 'Chola MS', 'IFFCO Tokio', 'Future Generali', 'Royal Sundaram', 'Universal Sompo', 'Liberty General', 'Magma General', 'Shriram General', 'Kotak General', 'Star Health', 'Care Health', 'Niva Bupa', 'Aditya Birla Health', 'ManipalCigna', 'Galaxy Health', 'Narayana Health'];
export const isMotor = (t) => /^Motor/.test(t || '');

// Commission: amount typed, else premium x %
export function commAmount(p) {
  if (p.commission_amount !== null && p.commission_amount !== undefined && p.commission_amount !== '' && !isNaN(p.commission_amount)) return Number(p.commission_amount);
  if (p.premium && p.commission_rate) return Math.round(Number(p.premium) * Number(p.commission_rate)) / 100;
  return null;
}
export const commDate = (p) => p.start_date || p.end_date || (p.created_at || '').slice(0, 10) || todayISO();
// Indian financial year: April to March. Returns the starting year (2026 for Apr 2026 - Mar 2027).
export function fyOf(iso) { const [y, m] = iso.split('-').map(Number); return m >= 4 ? y : y - 1; }
export function fyMonth(iso) { const m = +iso.slice(5, 7); return (m + 8) % 12; }
