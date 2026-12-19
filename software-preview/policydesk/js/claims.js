// Claims register: list, type-wise view, charts, add/edit form.
import * as api from './store.js';
import { $, $$, esc, todayISO, fmtDate, fmtINR, normMobile, validMobile, INSURERS, POLICY_TYPES, toCSV, download } from './utils.js';

export const CLAIM_TYPES = [['cashless', 'Cashless'], ['reimbursement', 'Reimbursement'], ['prepost', 'Pre/Post hospitalisation']];
export const CLAIM_STATUS = [['passed', 'Passed', '✓'], ['pending', 'Pending', '⏳'], ['rejected', 'Rejected', '✕']];
const typeLabel = (k) => (CLAIM_TYPES.find((t) => t[0] === k) || [, k || '–'])[1];
const st = (k) => CLAIM_STATUS.find((s) => s[0] === k) || CLAIM_STATUS[1];
const statusChip = (k) => { const [key, label, icon] = st(k); return `<span class="chip cl-${key}"><span aria-hidden="true">${icon}</span> ${label}</span>`; };
const amt = (c) => Number(c.claim_amount) || 0;
const paid = (c) => (c.status === 'passed' ? Number(c.approved_amount ?? c.claim_amount) || 0 : 0);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

let H = null; // helpers from main.js
export function initClaims(h) { H = h; }

async function load() {
  try { H.S.claims = await api.listClaims(); H.S.claimsErr = ''; }
  catch (e) { H.S.claimsErr = e.noTable ? e.message : api.friendly(e); H.S.claims = H.S.claims || []; }
  return H.S.claims;
}
export async function refreshClaims() { return load(); }

// ---------- charts (plain HTML bars, values always shown as text) ----------
function hbars(rows, opt = {}) {
  const max = Math.max(1, ...rows.map((r) => r.v));
  if (!rows.length) return '<div class="muted small">No data yet.</div>';
  return `<div class="hb">${rows.map((r) => `<div class="hb-row" title="${esc(r.label)}: ${esc(r.text)}">
    <div class="hb-l">${esc(r.label)}</div>
    <div class="hb-t"><div class="hb-b" style="--w:${Math.max(2, (r.v / max) * 100).toFixed(1)}%"></div></div>
    <div class="hb-v">${esc(r.text)}</div></div>`).join('')}</div>${opt.note ? `<div class="small muted" style="margin-top:6px">${opt.note}</div>` : ''}`;
}
function vbars(rows) {
  const max = Math.max(1, ...rows.map((r) => r.v));
  return `<div class="vb" role="img" aria-label="Claim amount by month">${rows.map((r) => `<div class="vb-c" title="${esc(r.label)}: ${esc(r.text)}">
    <div class="vb-v">${r.v ? esc(r.short) : ''}</div><div class="vb-t"><div class="vb-b" style="--h:${r.v ? Math.max(3, (r.v / max) * 100).toFixed(1) : 0}%"></div></div><div class="vb-l">${esc(r.label)}</div></div>`).join('')}</div>`;
}
function statusBar(list) {
  const n = list.length || 1;
  const parts = CLAIM_STATUS.map(([k, l, i]) => { const r = list.filter((c) => c.status === k); return { k, l, i, n: r.length, a: r.reduce((s, c) => s + amt(c), 0) }; });
  return `<div class="sbar" role="img" aria-label="${parts.map((p) => `${p.l} ${p.n}`).join(', ')}">${parts.filter((p) => p.n).map((p) => `<div class="sbar-s cl-${p.k}" style="--w:${((p.n / n) * 100).toFixed(2)}%" title="${p.l}: ${p.n} claims, ${fmtINR(p.a)}"></div>`).join('')}</div>
  <div class="slegend">${parts.map((p) => `<div><span class="sw cl-${p.k}"></span><b>${p.i} ${p.l}</b> <span class="muted">${p.n} · ${fmtINR(p.a)}</span></div>`).join('')}</div>`;
}
const short = (n) => (n >= 1e7 ? (n / 1e7).toFixed(1).replace(/\.0$/, '') + 'Cr' : n >= 1e5 ? (n / 1e5).toFixed(1).replace(/\.0$/, '') + 'L' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(Math.round(n)));

// ---------- list page ----------
export async function viewClaims(v) {
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  const type = qs.get('type') || ''; const sf = qs.get('status') || '';
  v.innerHTML = `${H.banners()}<div class="spinner"></div>`;
  const all = await load();
  if (!location.hash.startsWith('#/claims')) return;
  const inType = all.filter((c) => !type || c.claim_type === type);
  const list = inType.filter((c) => !sf || c.status === sf).sort((a, b) => (b.claim_date || '').localeCompare(a.claim_date || ''));
  const w = H.canWrite() && !H.S.claimsErr;
  const tot = (arr, f = amt) => arr.reduce((s, c) => s + f(c), 0);
  const cnt = (k) => inType.filter((c) => c.status === k);
  const t = todayISO(); const months = [];
  for (let i = 5; i >= 0; i--) { const d = new Date(t.slice(0, 7) + '-01T00:00:00'); d.setMonth(d.getMonth() - i); months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); }
  const byMonth = months.map((m) => { const r = inType.filter((c) => (c.claim_date || c.created_at || '').slice(0, 7) === m); const s = tot(r); return { label: MON[+m.slice(5) - 1], v: s, short: '₹' + short(s), text: `${r.length} claims, ${fmtINR(s)}` }; });
  const comp = {}; inType.forEach((c) => { const k = c.insurer || 'No company entered'; comp[k] = comp[k] || { v: 0, n: 0 }; comp[k].v += amt(c); comp[k].n++; });
  const compRows = Object.entries(comp).sort((a, b) => b[1].v - a[1].v);
  const top = compRows.slice(0, 6).map(([k, r]) => ({ label: k, v: r.v, text: `${fmtINR(r.v)} · ${r.n}` }));
  const typeRows = CLAIM_TYPES.map(([k, l]) => { const r = all.filter((c) => c.claim_type === k); return { label: l, v: tot(r), text: `${fmtINR(tot(r))} · ${r.length}` }; });
  const tabs = [['', 'All claims', all.length], ...CLAIM_TYPES.map(([k, l]) => [k, l, all.filter((c) => c.claim_type === k).length])];
  const link = (o) => { const p = new URLSearchParams(); const ty = 'type' in o ? o.type : type; const s2 = 'status' in o ? o.status : sf; if (ty) p.set('type', ty); if (s2) p.set('status', s2); const q = p.toString(); return '#/claims' + (q ? '?' + q : ''); };
  v.innerHTML = `${H.banners()}<div class="row between"><h1>Claims</h1>
    <div class="row">${w ? `<a class="btn primary sm" href="#/claims/new">${H.ic('plus')} Add claim</a>` : ''}<button class="btn sm" id="clexp">${H.ic('download')} CSV</button></div></div>
  ${H.S.claimsErr ? `<div class="banner warn">${esc(H.S.claimsErr)}</div>` : ''}
  <div class="tabs" role="tablist" aria-label="Claim type">${tabs.map(([k, l, n]) => `<a role="tab" class="${k === type ? 'on' : ''}" href="${link({ type: k, status: '' })}" data-ct="${k}">${l}<span class="n">${n}</span></a>`).join('')}</div>
  <div class="stats cstats">
    <a class="stat" href="${link({ status: '' })}"><b>${inType.length}</b><small>${type ? typeLabel(type) : 'Total'} claims · ${fmtINR(tot(inType))}</small></a>
    <a class="stat ok" href="${link({ status: 'passed' })}"><b>${cnt('passed').length}</b><small>✓ Passed · ${fmtINR(tot(cnt('passed'), paid))}</small></a>
    <a class="stat due" href="${link({ status: 'pending' })}"><b>${cnt('pending').length}</b><small>⏳ Pending · ${fmtINR(tot(cnt('pending')))}</small></a>
    <a class="stat exp" href="${link({ status: 'rejected' })}"><b>${cnt('rejected').length}</b><small>✕ Rejected · ${fmtINR(tot(cnt('rejected')))}</small></a>
  </div>
  ${all.length ? `<div class="cgrid">
    <div class="card"><h3 class="ch">Claims by status</h3>${statusBar(inType)}</div>
    ${type ? '' : `<div class="card"><h3 class="ch">Claim amount by type</h3>${hbars(typeRows)}</div>`}
    <div class="card"><h3 class="ch">Claim amount by month</h3>${vbars(byMonth)}</div>
    <div class="card"><h3 class="ch">Claim amount by company</h3>${hbars(top, { note: compRows.length > 6 ? `Top 6 of ${compRows.length} companies.` : '' })}</div>
  </div>` : ''}
  <div class="row between" style="margin-top:18px"><h2 style="margin:0">${type ? typeLabel(type) : 'All'} claims${sf ? ' · ' + st(sf)[1] : ''} <span class="muted small">(${list.length})</span></h2>
    <div class="chipsrow">${[['', 'All'], ...CLAIM_STATUS].map(([k, l]) => `<a class="fchip ${k === sf ? 'on' : ''}" href="${link({ status: k })}">${l}</a>`).join('')}</div></div>
  ${list.length ? `<div class="card scrollx ctable"><table class="t"><tr><th>Client name</th><th>Insurance company</th><th>Premium</th><th>Claim amount</th><th>Status</th><th>Type</th><th>Date</th></tr>
    ${list.map((c) => `<tr data-cl="${c.id}" tabindex="0" style="cursor:pointer"><td><b>${esc(c.client_name)}</b>${c.policy_no ? `<div class="small muted">#${esc(c.policy_no)}</div>` : ''}</td><td>${esc(c.insurer || '–')}</td><td>${fmtINR(c.premium)}</td><td>${fmtINR(c.claim_amount)}${c.status === 'passed' && c.approved_amount != null && Number(c.approved_amount) !== amt(c) ? `<div class="small muted">Passed ${fmtINR(c.approved_amount)}</div>` : ''}</td><td>${statusChip(c.status)}</td><td>${typeLabel(c.claim_type)}</td><td>${c.claim_date ? fmtDate(c.claim_date) : '–'}</td></tr>`).join('')}</table></div>
    <div class="ccards">${list.map((c) => `<a class="pitem" href="#/claims/edit/${c.id}"><div style="min-width:0"><div class="nm">${esc(c.client_name)}</div><div class="meta">${esc(c.insurer || 'No company')} · ${typeLabel(c.claim_type)}</div><div class="meta">Premium ${fmtINR(c.premium)}${c.claim_date ? ' · ' + fmtDate(c.claim_date) : ''}</div></div>
      <div class="right">${statusChip(c.status)}<span class="small"><b>${fmtINR(c.claim_amount)}</b></span></div></a>`).join('')}</div>`
    : `<div class="card empty">${all.length ? 'No claims match this view.' : `<p><b>No claims yet.</b></p><p>Add a claim to track its status, or open a policy and tap "Add claim".</p>${w ? `<a class="btn primary" href="#/claims/new">${H.ic('plus')} Add claim</a>` : ''}`}</div>`}`;
  $$('[data-cl]', v).forEach((r) => { r.onclick = () => H.go('#/claims/edit/' + r.dataset.cl); r.onkeydown = (e) => { if (e.key === 'Enter') r.click(); }; });
  $('#clexp').onclick = () => download(`policydesk-claims-${t}.csv`, toCSV(list, [
    { label: 'Client name', get: (c) => c.client_name }, { label: 'Mobile', get: (c) => c.mobile }, { label: 'Insurance company', get: (c) => c.insurer }, { label: 'Policy no', get: (c) => c.policy_no },
    { label: 'Premium', get: (c) => c.premium }, { label: 'Claim type', get: (c) => typeLabel(c.claim_type) }, { label: 'Claim amount', get: (c) => c.claim_amount },
    { label: 'Passed amount', get: (c) => (c.status === 'passed' ? paid(c) : '') }, { label: 'Status', get: (c) => st(c.status)[1] }, { label: 'Claim date', get: (c) => c.claim_date },
    { label: 'Claim no', get: (c) => c.claim_no }, { label: 'Hospital', get: (c) => c.hospital }, { label: 'Notes', get: (c) => c.notes }]));
}

// ---------- add / edit form ----------
export async function viewClaimForm(v, id) {
  if (!H.canWrite()) { v.innerHTML = `${H.banners()}<div class="card empty">${H.S.offline ? 'You can add or edit claims once you are back online.' : 'Your plan has ended, so claims cannot be added or edited right now.'}</div>`; return; }
  const all = H.S.claims || await load();
  const old = id ? all.find((c) => c.id === id) : null;
  if (id && !old) { v.innerHTML = '<p>Claim not found.</p><a href="#/claims">Back</a>'; return; }
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  const fromPol = qs.get('policy') ? H.S.policies.find((p) => p.id === qs.get('policy')) : null;
  const c = old ? { ...old } : { claim_type: qs.get('type') || 'cashless', status: 'pending', claim_date: todayISO(), ...(fromPol ? polFields(fromPol) : {}) };
  const val = (k) => esc(c[k] ?? '');
  const names = [...new Map(H.S.policies.map((p) => [p.holder_name.trim().toLowerCase(), p])).values()];
  v.innerHTML = `${H.banners()}
  <div class="row" style="gap:6px;margin-bottom:6px"><a class="iconbtn" href="#/claims" aria-label="Back">${H.ic('back')}</a><span class="muted small">Claims</span></div>
  <h1>${old ? 'Edit claim' : 'New claim'}</h1>
  <form id="cf2" class="grid" novalidate>
   <div class="card"><fieldset><legend>Client and policy</legend><div class="fgrid">
     <label class="f full">Client name <span class="req">*</span><input class="i" name="client_name" list="cln" value="${val('client_name')}" autocomplete="off" placeholder="Start typing to pick a saved customer"><datalist id="cln">${names.map((p) => `<option value="${esc(p.holder_name)}">${esc([p.policy_type, p.insurer, p.policy_no].filter(Boolean).join(' · '))}</option>`).join('')}</datalist></label>
     <label class="f">Mobile<div class="prefix"><span>+91</span><input class="i" name="mobile" inputmode="tel" maxlength="16" placeholder="10 digits" value="${val('mobile')}"></div></label>
     <label class="f">Insurance company<input class="i" name="insurer" list="ins2" value="${val('insurer')}"><datalist id="ins2">${INSURERS.map((x) => `<option value="${x}">`).join('')}</datalist></label>
     <label class="f">Policy number<input class="i" name="policy_no" value="${val('policy_no')}" autocomplete="off"></label>
     <label class="f">Policy type<select class="i" name="policy_type"><option value=""></option>${POLICY_TYPES.map((x) => `<option ${x === c.policy_type ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
     <label class="f">Premium (₹)<input class="i" name="premium" inputmode="decimal" value="${val('premium')}" placeholder="0"></label>
   </div></fieldset></div>
   <div class="card"><fieldset><legend>Claim</legend><div class="fgrid">
     <label class="f">Claim type <span class="req">*</span><select class="i" name="claim_type">${CLAIM_TYPES.map(([k, l]) => `<option value="${k}" ${k === c.claim_type ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
     <label class="f">Status <span class="req">*</span><select class="i" name="status">${CLAIM_STATUS.map(([k, l]) => `<option value="${k}" ${k === c.status ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
     <label class="f">Claim amount (₹) <span class="req">*</span><input class="i" name="claim_amount" inputmode="decimal" value="${val('claim_amount')}" placeholder="0"></label>
     <label class="f" id="apw">Passed amount (₹)<input class="i" name="approved_amount" inputmode="decimal" value="${val('approved_amount')}" placeholder="Blank = full claim amount"></label>
     <label class="f">Claim date<input class="i" name="claim_date" type="date" value="${val('claim_date')}"></label>
     <label class="f">Claim number<input class="i" name="claim_no" value="${val('claim_no')}" autocomplete="off"></label>
     <label class="f full">Hospital<input class="i" name="hospital" value="${val('hospital')}"></label>
     <label class="f full">Notes<textarea class="i" name="notes" placeholder="For example: documents sent to TPA on 12 Dec">${val('notes')}</textarea></label>
   </div></fieldset></div>
   <div class="ferr" id="cerr" role="alert"></div>
   <div class="formbar">${old ? '<button type="button" class="btn danger" id="cdel">Delete</button>' : ''}<a class="btn" href="#/claims">Cancel</a><button class="btn primary" type="submit">Save claim</button></div>
  </form>`;
  const f = $('#cf2');
  const showAp = () => ($('#apw').hidden = f.status.value !== 'passed'); f.status.onchange = showAp; showAp();
  let linked = old?.policy_id || fromPol?.id || null;
  f.client_name.onchange = () => {
    const p = H.S.policies.find((x) => x.holder_name.trim().toLowerCase() === f.client_name.value.trim().toLowerCase());
    if (!p) { linked = null; return; }
    linked = p.id; const pf = polFields(p);
    for (const k of ['mobile', 'insurer', 'policy_no', 'policy_type', 'premium']) if (!f.elements[k].value && pf[k] != null) f.elements[k].value = pf[k];
  };
  if ($('#cdel')) $('#cdel').onclick = async () => {
    if (!(await H.ask(`Delete the claim of ${old.client_name}? This cannot be undone.`, 'Delete', true))) return;
    try { await api.deleteClaim(old.id); H.S.claims = (H.S.claims || []).filter((x) => x.id !== old.id); H.toast('Claim deleted'); H.go('#/claims'); } catch (e) { H.toast(api.friendly(e)); }
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const err = $('#cerr'); err.textContent = ''; $$('.i.err', f).forEach((x) => x.classList.remove('err'));
    const d = Object.fromEntries(new FormData(f));
    const bad = (n, m) => { f.elements[n].classList.add('err'); f.elements[n].focus(); err.textContent = m; };
    d.client_name = d.client_name.trim().replace(/\s+/g, ' ');
    if (!d.client_name) return bad('client_name', 'Please enter the client name.');
    d.mobile = normMobile(d.mobile); if (d.mobile && !validMobile(d.mobile)) return bad('mobile', 'Mobile must be 10 digits and start with 6, 7, 8 or 9.');
    for (const k of ['premium', 'claim_amount', 'approved_amount']) {
      d[k] = String(d[k] || '').replace(/[₹,\s]/g, '');
      if (d[k] && !(Number(d[k]) >= 0)) return bad(k, 'Enter numbers only, for example 45000.');
      d[k] = d[k] === '' ? null : Number(d[k]);
    }
    if (d.claim_amount === null) return bad('claim_amount', 'Please enter the claim amount.');
    if (d.status !== 'passed') d.approved_amount = null;
    if (d.approved_amount !== null && d.approved_amount > d.claim_amount) return bad('approved_amount', 'Passed amount cannot be more than the claim amount.');
    d.policy_id = linked; if (!d.policy_type) d.policy_type = null; if (!d.claim_date) d.claim_date = null;
    const btn = f.querySelector('[type=submit]'); H.busy(btn, true);
    try {
      const r = old ? await api.updateClaim(old.id, d) : await api.createClaim(d);
      const L = H.S.claims || []; const i = L.findIndex((x) => x.id === r.id); if (i >= 0) L[i] = r; else L.push(r); H.S.claims = L;
      H.toast('Claim saved'); H.go('#/claims' + (r.claim_type ? '?type=' + r.claim_type : ''));
    } catch (ex) { err.textContent = api.friendly(ex); H.busy(btn, false); }
  };
}
function polFields(p) { return { client_name: p.holder_name, mobile: p.mobile || '', insurer: p.insurer || '', policy_no: p.policy_no || '', policy_type: p.policy_type || '', premium: p.premium ?? '', policy_id: p.id }; }
