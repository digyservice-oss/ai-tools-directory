import * as api from './store.js';
import {
  $, $$, esc, todayISO, addDays, addYears, daysBetween, fmtDate, fmtINR, normMobile, validMobile, validEmail, fmtMobile,
  policyState, stateChip, STATE_LABEL, daysToBirthday, relDays, fillTemplate, waLink, DEFAULT_TPL, debounce, parseAnyDate,
  toCSV, parseCSV, download, POLICY_TYPES, PAY_MODES, INSURERS, isMotor, commAmount, commDate, fyOf, fyMonth
} from './utils.js';
import { initClaims, viewClaims, viewClaimForm, refreshClaims } from './claims.js';

const C = window.PD_CONFIG || {};
const S = { session: null, profile: null, policies: [], offline: false, cachedAt: null, shell: false, list: { q: '', type: '', state: '', sort: 'end' }, installEvt: null };
const EXPIRED_DAYS = 90;

// ---------- icons ----------
const I = {
  home: '<path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  wa: '<path d="M3 21l1.6-4.7A8.5 8.5 0 1 1 8 19.6z"/><path d="M9 9.5c.3 2.2 2.3 4.3 4.5 4.7l1.2-1.1 1.8.8c-.2 1-1 1.8-2.1 1.8C11 15.7 8.3 13 8.3 9.6c0-1.1.8-1.9 1.8-2.1l.8 1.8z"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  download: '<path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v3h16v-3"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  rupee: '<path d="M6 4h12M6 9h12M14.5 4c3 0 4 2.5 4 5s-2 5-5 5H6l9 7"/>',
  queue: '<path d="M4 6h16M4 12h10M4 18h7M17 15l4 3-4 3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  claim: '<path d="M9 3h6l1 2h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h3z"/><path d="M9 12l2 2 4-4"/>',
  tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>'
};
const ic = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`;

// ---------- small UI helpers ----------
let toastT;
function toast(msg, ms = 2800) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), ms); }
function modal(html) {
  const w = document.createElement('div'); w.className = 'modal';
  w.innerHTML = `<div class="box" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(w);
  const close = () => w.remove();
  w.addEventListener('click', (e) => { if (e.target === w || e.target.closest('[data-close]')) close(); });
  return { el: w, close };
}
function ask(msg, ok = 'Yes', danger = false) {
  return new Promise((res) => {
    const m = modal(`<p style="margin-top:0">${esc(msg)}</p><div class="row" style="justify-content:flex-end"><button class="btn" data-no>No</button><button class="btn ${danger ? 'danger' : 'primary'}" data-yes>${esc(ok)}</button></div>`);
    m.el.querySelector('[data-yes]').onclick = () => { m.close(); res(true); };
    m.el.querySelector('[data-no]').onclick = () => { m.close(); res(false); };
    m.el.addEventListener('click', (e) => { if (e.target === m.el) res(false); });
  });
}
const today = () => todayISO();
const win = () => S.profile?.renewal_window || 30;
const planActive = () => !!S.profile && S.profile.valid_until >= today();
const canWrite = () => planActive() && !S.offline;
const go = (h) => { if (location.hash === h) route(); else location.hash = h; };
function busy(btn, on, label) { if (!btn) return; if (on) { btn.dataset.l = btn.innerHTML; btn.disabled = true; btn.textContent = label || 'Saving…'; } else { btn.disabled = false; btn.innerHTML = btn.dataset.l || btn.innerHTML; } }

// ---------- boot ----------
async function boot() {
  initClaims({ S, banners, canWrite: () => canWrite(), go, ic, toast, ask, busy });
  registerSW();
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); S.installEvt = e; $$('[data-install]').forEach((b) => (b.hidden = false)); });
  window.addEventListener('appinstalled', () => { S.installEvt = null; $$('[data-install]').forEach((b) => (b.hidden = true)); toast('PolicyDesk is installed'); });
  window.addEventListener('online', () => { if (S.shell && S.offline) reload(); if (S.shell) api.scheduleSync(300); });
  window.addEventListener('offline', () => { if (S.shell) toast('You are offline. Your data is safe on this device.'); });
  window.addEventListener('pd-sync', (e) => syncChip(e.detail));
  window.addEventListener('hashchange', route);
  document.addEventListener('click', (e) => { if (e.target.closest('[data-dsync]')) driveSync(true); });
  const m = api.mode();
  if (!m) return renderSetup();
  if (m === 'cloud') {
    if (!api.initCloud()) return renderSetup();
    api.cloud.onAuth((ev, s) => {
      if (ev === 'PASSWORD_RECOVERY') { S.session = s; renderAuth('reset'); }
      if (ev === 'SIGNED_OUT') { S.session = null; S.shell = false; S.profile = null; S.policies = []; renderAuth('login'); }
    });
    try { S.session = await api.cloud.getSession(); } catch { S.session = null; }
    if (/type=recovery/.test(location.hash)) return;
    if (!S.session) return renderAuth('login');
    api.setUser(S.session.user.id);
  }
  if (m !== 'cloud' && localStorage.getItem('pd-signedout')) return renderSignedOut();
  if (localStorage.getItem('pd-pin')) return renderLock();
  await startApp();
}
function renderSignedOut() {
  S.shell = false;
  const drive = api.mode() === 'drive'; const pin = !!localStorage.getItem('pd-pin');
  $('#app').innerHTML = `<div class="auth"><div class="box"><div class="logo"><img src="icons/icon-192.png" alt="">PolicyDesk</div>
   <h1 style="margin:8px 0 4px">You are signed out</h1>
   <p class="small muted" style="margin:0 0 14px">Your data is still saved on this device${drive ? ' and in your Google Drive' : ''}.${pin ? ' You will need your PIN to sign in again.' : ' Tip: set an app PIN in Settings so only you can open PolicyDesk.'}</p>
   <button class="btn primary block" id="sin">Sign in again</button></div></div>`;
  $('#sin').onclick = () => { localStorage.removeItem('pd-signedout'); if (pin) renderLock(); else startApp(); };
}

async function startApp() {
  $('#app').innerHTML = '<div class="spinner"></div>';
  try { await reload(false); } catch (e) {
    $('#app').innerHTML = `<div class="auth"><div class="box"><h1>Could not load data</h1><p>${esc(api.friendly(e))}</p><button class="btn primary block" id="retry">Try again</button>${api.isCloud() ? '<p><button class="linkbtn" id="lo">Logout</button></p>' : ''}</div></div>`;
    $('#retry').onclick = startApp; if ($('#lo')) $('#lo').onclick = () => api.cloud.signOut();
    return;
  }
  if (api.mode() === 'local' || api.mode() === 'drive') {
    const pr = S.profile || {};
    if (!pr.full_name) return renderProfileSetup();
  }
  renderShell();
  route();
  if (api.mode() === 'drive') driveSync(false);
}
async function driveSync(interactive) {
  try {
    if (interactive && !api.drive.hasToken()) await api.drive.connect('');
    const r = await api.syncNow();
    if (r.changed) await reload();
    if (interactive) toast('Synced with Google Drive');
  } catch (e) { if (interactive) toast(api.friendly(e)); }
}
function syncChip(st) {
  const c = $('#sync'); if (!c) return;
  c.hidden = api.mode() !== 'drive';
  const t = { idle: 'Drive', syncing: 'Sync…', ok: 'Synced ✓', needauth: 'Connect Drive', error: 'Sync pending' }[st.status] || 'Drive';
  c.textContent = t; c.title = st.error || (st.at ? 'Last sync: ' + new Date(st.at).toLocaleString('en-IN') : '');
}

// ---------- first-run setup: where will the data live? ----------
function renderSetup(step = 'choose', msg = '') {
  S.shell = false;
  const drv = api.driveAvailable();
  const cfg = api.cloudConfig() || {};
  let body = '';
  if (step === 'choose') body = `
    <h1 style="margin:8px 0 4px">Where should your data be stored?</h1><p class="small muted" style="margin:0 0 12px">Choose one. You can change it later from Settings after taking a backup.</p>
    <div class="grid">
      <button class="card" data-pick="drive" style="text-align:left;cursor:pointer" ${drv ? '' : 'disabled'}><b>☁️ My Google Drive</b><div class="small muted">Data on this device and in your own Google Drive. Use the same Google account on phone and laptop to see the same data. ${drv ? '' : '<br><span style="color:var(--bad)">Google Drive is not set up in this copy yet.</span>'}</div></button>
      <button class="card" data-pick="cloud" style="text-align:left;cursor:pointer"><b>🗄️ My own cloud (Supabase)</b><div class="small muted">Your agency's own online database. Email and password login, many agents together, each agent's data kept separate.</div></button>
      <button class="card" data-pick="local" style="text-align:left;cursor:pointer"><b>📱 This device only</b><div class="small muted">Works without internet. Data stays only on this phone or computer. You need to keep your own backup file.</div></button>
    </div>`;
  if (step === 'cloud') body = `
    <h1 style="margin:8px 0 4px">Connect your own cloud</h1>
    <p class="small muted">Create a project on Supabase (free), run the PolicyDesk setup SQL in it, then enter these two values from Project Settings → API.</p>
    <form id="cf" class="grid" novalidate><label class="f">Project URL<input class="i" name="url" placeholder="https://xxxx.supabase.co" value="${esc(cfg.url || '')}" autocomplete="off"></label>
    <label class="f">Anon public key<textarea class="i" name="key" rows="3" autocomplete="off">${esc(cfg.key || '')}</textarea></label>
    <button class="btn primary block" type="submit">Connect</button><button type="button" class="linkbtn" data-back>← Back</button></form>`;
  $('#app').innerHTML = `<div class="auth"><div class="box"><div class="logo"><img src="icons/icon-192.png" alt="">PolicyDesk</div>
    <div class="ferr" id="serr" role="alert">${esc(msg)}</div>${body}</div></div>`;
  $$('[data-back]').forEach((b) => (b.onclick = () => renderSetup()));
  $$('[data-pick]').forEach((b) => (b.onclick = async () => {
    const m = b.dataset.pick;
    if (m === 'local') { api.setMode('local'); return startApp(); }
    if (m === 'cloud') return renderSetup('cloud');
    if (m === 'drive') {
      b.disabled = true; $('#serr').textContent = '';
      try { await api.drive.connect('consent'); api.setMode('drive'); await api.syncNow(); await startApp(); }
      catch (e) { b.disabled = false; $('#serr').textContent = api.friendly(e); }
    }
  }));
  if ($('#cf')) $('#cf').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const btn = e.target.querySelector('[type=submit]');
    busy(btn, true, 'Checking…');
    try { await api.connectCloud(f.url, f.key); location.reload(); } catch (ex) { busy(btn, false); $('#serr').textContent = api.friendly(ex); }
  };
}
function renderProfileSetup() {
  S.shell = false;
  $('#app').innerHTML = `<div class="auth"><div class="box"><div class="logo"><img src="icons/icon-192.png" alt="">PolicyDesk</div>
   <form id="psf" class="grid" novalidate><h1 style="margin:8px 0 0">Your details</h1><p class="small muted" style="margin:0">These appear under your name at the end of WhatsApp messages.</p><div class="ferr" id="perr2" role="alert"></div>
   <label class="f">Your name <span class="req">*</span><input class="i" name="full_name" required autocomplete="name"></label>
   <label class="f">Agency / firm name<input class="i" name="agency_name"></label>
   <label class="f">Mobile <span class="req">*</span><div class="prefix"><span>+91</span><input class="i" name="phone" inputmode="tel" maxlength="16" placeholder="10 digits"></div></label>
   <button class="btn primary block" type="submit">Start (7 days free)</button></form></div></div>`;
  $('#psf').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); f.phone = normMobile(f.phone); f.full_name = f.full_name.trim();
    if (!f.full_name) return ($('#perr2').textContent = 'Please enter your name.');
    if (!validMobile(f.phone)) return ($('#perr2').textContent = 'Mobile number must be 10 digits, starting with 6, 7, 8 or 9.');
    await api.updateProfile({ ...f, agency_name: f.agency_name.trim() }); await startApp();
  };
}
// ---------- optional PIN lock (device / Drive mode) ----------
const pinHash = async (pin) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('pd-pin:' + pin)))].map((b) => b.toString(16).padStart(2, '0')).join('');
function renderLock() {
  $('#app').innerHTML = `<div class="auth"><div class="box"><div class="logo"><img src="icons/icon-192.png" alt="">PolicyDesk</div>
   <form id="lk" class="grid" novalidate><h1 style="margin:8px 0 0">Enter PIN</h1><div class="ferr" id="lerr" role="alert"></div>
   <input class="i" name="pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" aria-label="PIN" style="font-size:24px;letter-spacing:8px;text-align:center">
   <button class="btn primary block" type="submit">Unlock</button></form></div></div>`;
  $('#lk [name=pin]').focus();
  $('#lk').onsubmit = async (e) => {
    e.preventDefault();
    if ((await pinHash(e.target.pin.value)) === localStorage.getItem('pd-pin')) return startApp();
    $('#lerr').textContent = 'Wrong PIN.'; e.target.pin.value = '';
  };
}

async function reload(rerender = true) {
  const r = await api.loadAll();
  S.policies = r.policies || []; S.profile = r.profile; S.offline = r.offline; S.cachedAt = r.cachedAt;
  await refreshClaims().catch(() => {});
  if (rerender && S.shell) { renderShell(); route(); }
}
function upsertLocal(p) { const i = S.policies.findIndex((x) => x.id === p.id); if (i >= 0) S.policies[i] = p; else S.policies.push(p); }

function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw && nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          const t = $('#toast'); t.innerHTML = 'A new version is available. <button class="linkbtn" style="color:#9cc3ff" id="upd">Refresh</button>'; t.hidden = false;
          $('#upd').onclick = () => location.reload();
        }
      });
    });
  }).catch(() => {});
}


// ---------- auth screens ----------
function renderAuth(mode) {
  S.shell = false;
  const title = { login: 'Log in', signup: 'Create a new account', forgot: 'Forgot password?', reset: 'Set a new password' }[mode];
  let form = '';
  if (mode === 'login') form = `
    <label class="f">Email<input class="i" type="email" name="email" autocomplete="email" required></label>
    <label class="f">Password<input class="i" type="password" name="password" autocomplete="current-password" required minlength="6"></label>
    <button class="btn primary block" type="submit">Log in</button>
    <div class="row between"><button type="button" class="linkbtn" data-m="forgot">Forgot password?</button><button type="button" class="linkbtn" data-m="signup">New account</button></div>
    <button type="button" class="linkbtn small" id="chg">Change data location</button>`;
  if (mode === 'signup') form = `
    <label class="f">Your name <span class="req">*</span><input class="i" name="full_name" required autocomplete="name"></label>
    <label class="f">Agency / firm name<input class="i" name="agency_name"></label>
    <label class="f">Mobile <span class="req">*</span><div class="prefix"><span>+91</span><input class="i" name="phone" inputmode="numeric" maxlength="10" required placeholder="10 digits"></div></label>
    <label class="f">Email <span class="req">*</span><input class="i" type="email" name="email" required autocomplete="email"></label>
    <label class="f">Password <span class="req">*</span><input class="i" type="password" name="password" required minlength="6" autocomplete="new-password" placeholder="At least 6 characters"></label>
    <button class="btn primary block" type="submit">Create account</button>
    <button type="button" class="linkbtn" data-m="login">Already have an account? Log in</button>`;
  if (mode === 'forgot') form = `
    <label class="f">Email<input class="i" type="email" name="email" required></label>
    <button class="btn primary block" type="submit">Send reset link</button>
    <button type="button" class="linkbtn" data-m="login">Back to login</button>`;
  if (mode === 'reset') form = `
    <label class="f">New password<input class="i" type="password" name="password" required minlength="6" autocomplete="new-password"></label>
    <button class="btn primary block" type="submit">Save password</button>`;
  $('#app').innerHTML = `<div class="auth"><div class="box">
    <div class="logo"><img src="icons/icon-192.png" alt="">PolicyDesk</div>
    <div class="muted small">Policy register for insurance agents: renewals, expired policy follow-ups, birthday wishes</div>
    <form id="af" novalidate><h1 style="margin:6px 0 0">${title}</h1><div class="ferr" id="aerr" role="alert"></div>${form}</form>
  </div></div>`;
  $$('[data-m]').forEach((b) => (b.onclick = () => renderAuth(b.dataset.m)));
  if ($('#chg')) $('#chg').onclick = () => { localStorage.removeItem('pd-mode'); renderSetup(); };
  $('#af').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target)); const err = $('#aerr'); err.textContent = '';
    const btn = e.target.querySelector('[type=submit]');
    if (f.email !== undefined && !validEmail((f.email || '').trim())) return (err.textContent = 'Please enter a valid email.');
    if (f.password !== undefined && (f.password || '').length < 6) return (err.textContent = 'Password must be at least 6 characters.');
    busy(btn, true, 'Please wait…');
    try {
      if (mode === 'login') { const d = await api.cloud.signIn(f.email.trim(), f.password); S.session = d.session; api.setUser(d.session.user.id); history.replaceState(null, '', location.pathname + '#/'); await startApp(); }
      if (mode === 'signup') {
        const ph = normMobile(f.phone);
        if (!f.full_name.trim()) throw new Error('Please enter your name.');
        if (!validMobile(ph)) throw new Error('Mobile number must be 10 digits, starting with 6, 7, 8 or 9.');
        const d = await api.cloud.signUp(f.email.trim(), f.password, { full_name: f.full_name.trim(), agency_name: f.agency_name.trim(), phone: ph });
        if (d.session) { S.session = d.session; api.setUser(d.session.user.id); await startApp(); }
        else { renderAuth('login'); $('#aerr').style.color = 'var(--ok)'; $('#aerr').textContent = 'Account created. Open the link in your email to confirm it, then log in.'; }
      }
      if (mode === 'forgot') { await api.cloud.sendReset(f.email.trim()); err.style.color = 'var(--ok)'; err.textContent = 'If this email is registered, a reset link has been sent. Check your inbox (and spam).'; busy(btn, false); }
      if (mode === 'reset') { await api.cloud.setPassword(f.password); api.setUser(S.session.user.id); history.replaceState(null, '', location.pathname + '#/'); toast('Password changed'); await startApp(); }
    } catch (ex) { err.style.color = ''; err.textContent = api.friendly(ex); busy(btn, false); }
  };
}

// ---------- shell ----------
const NAV = [['#/', 'home', 'Home'], ['#/policies', 'list', 'Policies'], ['#/add', 'plus', 'Add'], ['#/reminders', 'bell', 'Reminders'], ['#/settings', 'gear', 'Settings']];
function renderShell() {
  S.shell = true;
  const p = S.profile || {};
  const left = daysBetween(today(), p.valid_until || today());
  const badge = p.plan === 'trial' ? `Trial: ${Math.max(left, 0)} days left` : '';
  $('#app').innerHTML = `
  <header class="topbar">
    <div class="brand"><img src="icons/icon-192.png" alt=""><span>${esc(p.agency_name || 'PolicyDesk')}</span></div>
    <button class="chip" id="sync" hidden style="cursor:pointer">Drive</button>
    ${badge ? `<span class="chip">${badge}</span>` : ''}
    <button class="iconbtn" data-install hidden title="Install app" aria-label="Install app">${ic('download')}</button>
  </header>
  <div class="layout">
    <nav class="side" aria-label="Menu">${NAV.slice(0, 3).map(([h, i, t]) => `<a href="${h}" data-nav="${h}">${ic(i)}<span>${t === 'Add' ? 'Add policy' : t}</span></a>`).join('')}
      <div class="side-h">Policy types</div>
      ${POLICY_TYPES.map((t) => { const n = S.policies.filter((p) => p.policy_type === t).length; return `<a href="#/policies?type=${encodeURIComponent(t)}" class="sub" data-ptype="${esc(t)}"><span class="dot" aria-hidden="true"></span><span>${t}</span>${n ? `<span class="cnt">${n}</span>` : ''}</a>`; }).join('')}
      <div class="side-sep"></div>
      <a href="#/reminders" data-nav="#/reminders">${ic('bell')}<span>Reminders</span></a>
      <a href="#/claims" data-nav="#/claims">${ic('claim')}<span>Claims</span></a>
      <a href="#/commission" data-nav="#/commission">${ic('rupee')}<span>Commission</span></a>
      <a href="#/privacy" data-nav="#/privacy">${ic('shield')}<span>Privacy</span></a>
      <a href="#/disclaimer" data-nav="#/disclaimer">${ic('info')}<span>Disclaimer</span></a>
      <a href="#/settings" data-nav="#/settings">${ic('gear')}<span>Settings</span></a>
      <a href="#/logout" id="lo2">${ic('logout')}<span>Sign out</span></a></nav>
    <main id="view" tabindex="-1"></main>
  </div>
  <nav class="bottomnav" aria-label="Menu">${NAV.map(([h, i, t]) => h === '#/add' ? `<a href="${h}" class="add" data-nav="${h}"><span class="plus">${ic(i)}</span><span class="sr">Add policy</span></a>` : `<a href="${h}" data-nav="${h}">${ic(i)}<span>${t}</span></a>`).join('')}</nav>`;
  $$('[data-install]').forEach((b) => { b.hidden = !S.installEvt; b.onclick = doInstall; });
  if ($('#lo2')) $('#lo2').onclick = (e) => { e.preventDefault(); logout(); };
  $('#sync').onclick = () => driveSync(true);
  syncChip(api.syncState);
}
async function logout() {
  if (!api.isCloud()) {
    if (!(await ask(`Sign out of PolicyDesk on this device? Your data stays saved${api.mode() === 'drive' ? ' here and in Google Drive' : ' here'}.`, 'Sign out'))) return;
    localStorage.setItem('pd-signedout', '1');
    if (api.mode() === 'drive') localStorage.removeItem('pd-gtoken');
    S.shell = false; history.replaceState(null, '', location.pathname + '#/'); return renderSignedOut();
  }
  if (await ask('Do you want to sign out?', 'Sign out')) { localStorage.removeItem(`pd-cache-${S.session?.user?.id}`); await api.cloud.signOut(); }
}

function banners() {
  let h = '';
  if (S.offline) h += `<div class="banner warn">You are offline. Showing the last saved data${S.cachedAt ? ` (${new Date(S.cachedAt).toLocaleString('en-IN')})` : ''}. Changes can be made once you are back online.</div>`;
  const p = S.profile; if (!p) return h;
  const left = daysBetween(today(), p.valid_until);
  const sup = ` <a href="#/settings">Get a license</a>`;
  if (p.plan === 'lifetime') { /* never ends */ } else if (left < 0) h += `<div class="banner bad"><b>Your ${p.plan === 'trial' ? 'free trial' : 'license'} ended on ${fmtDate(p.valid_until)}.</b> Your data is safe and stays visible, but you cannot add or edit policies. Enter a license code in Settings.${sup}</div>`;
  else if (left <= 5) h += `<div class="banner warn">Your ${p.plan === 'trial' ? 'free trial' : 'license'} ends ${left === 0 ? 'today' : 'in ' + left + (left === 1 ? ' day' : ' days')} (${fmtDate(p.valid_until)}). Enter a license code in Settings.${sup}</div>`;
  if (api.mode() === 'drive' && !api.drive.hasToken()) h += `<div class="banner info">To sync with Google Drive, <button class="linkbtn" data-dsync>tap here</button> once. Until then, your data is safe on this device.</div>`;
  return h;
}

// ---------- router ----------
async function route() {
  if (!S.shell) return;
  const h = (location.hash || '#/').split('?')[0];
  const [, a, b] = h.split('/');
  const qtype = a === 'policies' ? new URLSearchParams(location.hash.split('?')[1] || '').get('type') : null;
  $$('[data-nav]').forEach((n) => n.classList.toggle('on', (n.dataset.nav === (a ? `#/${a}` : '#/') && !(qtype && a === 'policies')) || (a === 'p' && n.dataset.nav === '#/policies')));
  $$('[data-ptype]').forEach((n) => n.classList.toggle('on', !!qtype && n.dataset.ptype === qtype));
  const v = $('#view');
  window.scrollTo(0, 0);
  if (a === 'logout') { history.replaceState(null, '', '#/'); return logout(); }
  if (!a) return viewHome(v);
  if (a === 'policies') return viewList(v);
  if (a === 'p' && b) return viewDetail(v, b);
  if (a === 'add') return viewForm(v, null, 'add');
  if (a === 'edit' && b) return viewForm(v, b, 'edit');
  if (a === 'renew' && b) return viewForm(v, b, 'renew');
  if (a === 'reminders') return viewReminders(v);
  if (a === 'commission') return viewCommission(v);
  if (a === 'claims' && b === 'new') return viewClaimForm(v, null);
  if (a === 'claims' && b === 'edit') return viewClaimForm(v, h.split('/')[3]);
  if (a === 'claims') return viewClaims(v);
  if (a === 'settings') return viewSettings(v);
  if (a === 'lock') { history.replaceState(null, '', '#/'); return logout(); }
  if (a === 'privacy') return viewPrivacy(v);
  if (a === 'disclaimer') return viewDisclaimer(v);
  if (a === 'reset') return renderAuth('reset');
  v.innerHTML = '<p>Page not found.</p>';
}

// ---------- reminder logic ----------
function buckets() {
  const t = today(); const w = win();
  const live = S.policies.filter((p) => p.status === 'active');
  const due = [], expired = [], bdays = [], fups = [];
  for (const p of live) {
    if (p.end_date) {
      const d = daysBetween(t, p.end_date);
      if (d >= 0 && d <= w) due.push({ p, d });
      else if (d < 0 && d >= -EXPIRED_DAYS) expired.push({ p, d });
    }
    if (p.followup_date && p.followup_date <= t) fups.push({ p, d: daysBetween(t, p.followup_date) });
  }
  const seen = new Set();
  for (const p of S.policies) {
    if (!p.dob || p.status === 'cancelled') continue;
    const key = (p.mobile || p.holder_name.toLowerCase()) + p.dob;
    if (seen.has(key)) continue;
    const d = daysToBirthday(p.dob, t);
    if (d !== null && d <= 7) { seen.add(key); bdays.push({ p, d }); }
  }
  due.sort((x, y) => x.d - y.d); expired.sort((x, y) => y.d - x.d); bdays.sort((x, y) => x.d - y.d); fups.sort((x, y) => x.d - y.d);
  return { due, expired, bdays, fups };
}
function msgFor(p, kind) {
  const prof = S.profile || {};
  const d = p.end_date ? daysBetween(today(), p.end_date) : null;
  const vars = {
    name: p.holder_name, policy_no: p.policy_no || '', insurer: p.insurer || '', type: p.policy_type || '', end_date: fmtDate(p.end_date),
    days: d ?? '', days_text: d === null ? '' : d === 0 ? 'today is the last day' : d > 0 ? `${d} days left` : `${-d} days ago`,
    premium: p.premium ? fmtINR(p.premium) : '', sum_insured: p.sum_insured ? fmtINR(p.sum_insured) : '', vehicle_no: p.vehicle_no || '',
    agent_name: prof.full_name || '', agent_phone: prof.phone ? '+91 ' + prof.phone : '', agency: prof.agency_name || ''
  };
  const tpl = kind === 'birthday' ? (prof.wa_birthday_tpl || DEFAULT_TPL.birthday) : kind === 'expired' ? (prof.wa_expired_tpl || DEFAULT_TPL.expired) : (prof.wa_renewal_tpl || DEFAULT_TPL.renewal);
  return fillTemplate(tpl, vars).replace(/\(\)\s?/g, '').replace(/\s{2,}/g, ' ').replace(/\s+([.,])/g, '$1').trim();
}
function kindFor(p) { const s = policyState(p, today(), win()); return s === 'expired' ? 'expired' : 'renewal'; }
function waBtn(p, kind, small = true) {
  if (!p.mobile) return '';
  return `<a class="btn wa ${small ? 'sm' : ''}" href="${waLink(p.mobile, msgFor(p, kind))}" target="_blank" rel="noopener" data-wa="${p.id}" data-kind="${kind}">${ic('wa')} WhatsApp</a>`;
}
function callBtn(p, small = true) { return p.mobile ? `<a class="btn ${small ? 'sm' : ''}" href="tel:+91${p.mobile}">${ic('phone')} Call</a>` : ''; }
function bindWa(root) {
  $$('[data-wa]', root).forEach((a) => a.addEventListener('click', () => {
    const p = S.policies.find((x) => x.id === a.dataset.wa);
    if (!p || !canWrite()) return;
    const label = { renewal: 'Renewal reminder sent on WhatsApp', expired: 'Expired policy follow-up sent on WhatsApp', birthday: 'Birthday wish sent on WhatsApp' }[a.dataset.kind] || 'WhatsApp message sent';
    api.addFollowup(p.id, label, p.followup_date && p.followup_date > today() ? p.followup_date : null)
      .then(() => { p.last_note = label; }).catch(() => {});
  }));
}

// ---------- Home ----------
function viewHome(v) {
  const t = today(); const b = buckets();
  const active = S.policies.filter((p) => p.status === 'active' && (!p.end_date || p.end_date >= t));
  const customers = new Set(S.policies.map((p) => p.mobile || p.holder_name.trim().toLowerCase())).size;
  const duePremium = b.due.reduce((s, x) => s + (Number(x.p.premium) || 0), 0);
  const bToday = b.bdays.filter((x) => x.d === 0).length;
  const commPending = S.policies.filter((p) => p.commission_status !== 'received').reduce((s2, p) => s2 + (commAmount(p) || 0), 0);
  const name = (S.profile?.full_name || '').split(' ')[0];
  const todo = [...b.fups.map((x) => ({ ...x, k: 'fup' })), ...b.due.filter((x) => x.d <= 7).map((x) => ({ ...x, k: 'due' })), ...b.bdays.filter((x) => x.d === 0).map((x) => ({ ...x, k: 'bday' })), ...b.expired.slice(0, 3).map((x) => ({ ...x, k: 'exp' }))].slice(0, 6);
  v.innerHTML = `${banners()}
  <h1>Hello${name ? ', ' + esc(name) : ''}</h1>
  <div class="stats">
    <a class="stat ok" href="#/policies" data-st=""><b>${active.length}</b><small>Active policies</small></a>
    <a class="stat due" href="#/reminders"><b>${b.due.length}</b><small>Renewals in ${win()} days</small></a>
    <a class="stat exp" href="#/reminders?t=expired"><b>${b.expired.length}</b><small>Expired, follow-up</small></a>
    <a class="stat bd" href="#/reminders?t=bdays"><b>${bToday}</b><small>Birthdays today</small></a>
    <a class="stat" href="#/reminders"><b>${fmtINR(duePremium)}</b><small>Renewal premium (${win()} days)</small></a>
    <a class="stat" href="#/commission"><b>${fmtINR(commPending)}</b><small>Commission pending</small></a>
    <a class="stat" href="#/claims?status=pending"><b>${(S.claims || []).filter((c) => c.status === 'pending').length}</b><small>Claims pending</small></a>
    <a class="stat" href="#/claims"><b>${(S.claims || []).length}</b><small>All claims</small></a>
  </div>
  <h2>Today's tasks</h2>
  ${S.policies.length === 0 ? `<div class="card empty"><p><b>No policies yet.</b></p><p>Add your first policy, or import all your policies at once from Excel/CSV.</p>
     <div class="row" style="justify-content:center"><a class="btn primary" href="#/add">${ic('plus')} Add policy</a><a class="btn" href="#/settings">Excel/CSV import</a></div></div>`
    : todo.length ? `<div class="grid">${todo.map(remItem).join('')}</div><p><a href="#/reminders">See all reminders →</a></p>` : '<div class="card empty">Nothing pending today. 👍</div>'}`;
  bindRem(v);
}

// ---------- Policies list ----------
let shown = 50;
function viewList(v) {
  shown = 50;
  const L = S.list;
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  if (qs.has('s')) L.state = qs.get('s');
  L.type = qs.get('type') || '';
  v.innerHTML = `${banners()}<div class="row between"><h1>${L.type ? esc(L.type) + ' policies' : 'Policies'} <span class="muted small" id="cnt"></span></h1>
   <a class="btn primary sm" href="#/add">${ic('plus')} Add</a></div>
  <div class="toolbar">
    <label class="search"><span class="sr">Search</span>${ic('search')}<input class="i" id="q" type="search" placeholder="Name, mobile, policy no, vehicle no…" value="${esc(L.q)}"></label>
    <select class="i" id="ft" aria-label="Type"><option value="">All types</option>${POLICY_TYPES.map((t) => `<option ${L.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
    <select class="i" id="fs" aria-label="Status"><option value="">All statuses</option>${['active', 'due', 'expired', 'renewed', 'lost'].map((s) => `<option value="${s}" ${L.state === s ? 'selected' : ''}>${STATE_LABEL[s]}</option>`).join('')}</select>
    <select class="i" id="so" aria-label="Sort"><option value="end" ${L.sort === 'end' ? 'selected' : ''}>End date (soonest first)</option><option value="name" ${L.sort === 'name' ? 'selected' : ''}>Name A-Z</option><option value="new" ${L.sort === 'new' ? 'selected' : ''}>Recently added</option><option value="premium" ${L.sort === 'premium' ? 'selected' : ''}>Premium (highest first)</option></select>
  </div>
  <div class="chipsrow typechips" aria-label="Policy types"><a class="fchip ${L.type ? '' : 'on'}" href="#/policies">All</a>${POLICY_TYPES.filter((t) => S.policies.some((p) => p.policy_type === t)).map((t) => `<a class="fchip ${L.type === t ? 'on' : ''}" href="#/policies?type=${encodeURIComponent(t)}">${t}</a>`).join('')}</div>
  <div class="plist" id="pl"></div><div id="more"></div>`;
  const draw = () => {
    const rows = filterList();
    $('#cnt').textContent = `(${rows.length})`;
    const pl = $('#pl');
    if (!rows.length) { pl.innerHTML = `<div class="card empty">${S.policies.length ? 'No policies match this search.' : 'No policies yet.'}</div>`; $('#more').innerHTML = ''; return; }
    pl.innerHTML = rows.slice(0, shown).map(listItem).join('');
    $('#more').innerHTML = rows.length > shown ? `<button class="btn block" id="lm">Show more (${rows.length - shown})</button>` : '';
    if ($('#lm')) $('#lm').onclick = () => { shown += 50; draw(); };
  };
  $('#q').oninput = debounce((e) => { L.q = e.target.value; shown = 50; draw(); }, 150);
  $('#ft').onchange = (e) => go(e.target.value ? '#/policies?type=' + encodeURIComponent(e.target.value) : '#/policies');
  $('#fs').onchange = (e) => { L.state = e.target.value; shown = 50; draw(); };
  $('#so').onchange = (e) => { L.sort = e.target.value; draw(); };
  draw();
}
function filterList() {
  const L = S.list; const t = today(); const w = win();
  const q = L.q.trim().toLowerCase(); const qd = q.replace(/\D/g, '');
  const qn = q.replace(/[\s-]/g, '');
  let rows = S.policies.filter((p) => {
    if (L.type && p.policy_type !== L.type) return false;
    if (L.state && policyState(p, t, w) !== L.state) return false;
    if (!q) return true;
    const hay = [p.holder_name, p.policy_no, p.insurer, p.plan_name, p.email, p.city, p.nominee, p.policy_type].join(' ').toLowerCase();
    if (q.split(/\s+/).every((w2) => hay.includes(w2))) return true;
    if (qd.length >= 3 && (p.mobile || '').includes(qd)) return true;
    if (qn.length >= 3 && (p.vehicle_no || '').toLowerCase().includes(qn)) return true;
    if (qn.length >= 3 && (p.policy_no || '').toLowerCase().replace(/[\s-]/g, '').includes(qn)) return true;
    return false;
  });
  const by = { end: (a, b) => (a.end_date || '9999').localeCompare(b.end_date || '9999'), name: (a, b) => a.holder_name.localeCompare(b.holder_name), new: (a, b) => (b.created_at || '').localeCompare(a.created_at || ''), premium: (a, b) => (Number(b.premium) || 0) - (Number(a.premium) || 0) }[L.sort];
  return rows.sort(by);
}
function listItem(p) {
  const d = p.end_date ? daysBetween(today(), p.end_date) : null;
  return `<a class="pitem" href="#/p/${p.id}">
    <div style="min-width:0"><div class="nm">${esc(p.holder_name)}</div>
      <div class="meta">${esc(p.policy_type)}${p.insurer ? ' · ' + esc(p.insurer) : ''}${p.vehicle_no ? ' · ' + esc(p.vehicle_no) : ''}</div>
      <div class="meta">${p.mobile ? fmtMobile(p.mobile) : 'No mobile'}${p.policy_no ? ' · #' + esc(p.policy_no) : ''}</div></div>
    <div class="right">${stateChip(p, today(), win())}<span class="small">${p.end_date ? fmtDate(p.end_date) : ''}</span>
      ${d !== null && p.status === 'active' && d >= -EXPIRED_DAYS && d <= win() ? `<span class="small muted">${relDays(d)}</span>` : ''}${p.premium ? `<span class="small">${fmtINR(p.premium)}</span>` : ''}</div></a>`;
}

// ---------- Detail ----------
async function viewDetail(v, id) {
  const p = S.policies.find((x) => x.id === id);
  if (!p) { v.innerHTML = `<p>Policy not found.</p><a href="#/policies">Back</a>`; return; }
  const st = policyState(p, today(), win());
  const d = p.end_date ? daysBetween(today(), p.end_date) : null;
  const others = p.mobile ? S.policies.filter((x) => x.mobile === p.mobile && x.id !== p.id) : [];
  const row = (k, val) => val ? `<div><dt>${k}</dt><dd>${val}</dd></div>` : '';
  const w = canWrite();
  v.innerHTML = `${banners()}
  <div class="row" style="gap:6px;margin-bottom:6px"><a class="iconbtn" href="#/policies" aria-label="Back">${ic('back')}</a><span class="muted small">Policies</span></div>
  <div class="row between"><h1 style="margin:0">${esc(p.holder_name)}</h1>${stateChip(p, today(), win())}</div>
  <p class="muted" style="margin:4px 0 12px">${esc(p.policy_type)}${p.insurer ? ' · ' + esc(p.insurer) : ''}${d !== null && p.status === 'active' ? ` · ${d >= 0 ? 'Renewal ' + relDays(d) : 'Expired ' + relDays(d)}` : ''}</p>
  <div class="actions">
    ${waBtn(p, kindFor(p), false)}${callBtn(p, false)}
    ${p.email ? `<a class="btn" href="mailto:${esc(p.email)}?subject=${encodeURIComponent('Policy ' + (p.policy_no || '') + ' renewal')}&body=${encodeURIComponent(msgFor(p, kindFor(p)))}">Email</a>` : ''}
    ${w ? `<a class="btn" href="#/edit/${p.id}">Edit</a>` : ''}
    ${w && p.status === 'active' ? `<a class="btn primary" href="#/renew/${p.id}">Renew</a>` : ''}
    ${w && p.status === 'active' && (st === 'expired' || st === 'due') ? `<button class="btn" id="lost">Mark as lost</button>` : ''}
    ${w && (p.status === 'lost' || p.status === 'cancelled') ? `<button class="btn" id="react">Make active again</button>` : ''}
    ${p.doc_path ? `<button class="btn" id="doc">View policy copy</button>` : ''}
    ${w && commAmount(p) && p.commission_status !== 'received' ? `<button class="btn" id="cmok">Commission received</button>` : ''}
    ${w ? `<a class="btn" href="#/claims/new?policy=${p.id}">${ic('claim')} Add claim</a>` : ''}
  </div>
  <div class="card" style="margin-top:12px"><dl class="dl">
    ${row('Mobile', p.mobile ? `<a href="tel:+91${p.mobile}">${fmtMobile(p.mobile)}</a>` : '')}${row('Email', esc(p.email || ''))}
    ${row('Policy no', esc(p.policy_no || ''))}${row('Plan', esc(p.plan_name || ''))}${row('Vehicle no', esc(p.vehicle_no || ''))}
    ${row('Start date', p.start_date ? fmtDate(p.start_date) : '')}${row('End date', p.end_date ? fmtDate(p.end_date) : '')}
    ${row('Premium', p.premium ? fmtINR(p.premium) + ' (' + esc(p.payment_mode) + ')' : '')}${row('Sum insured', p.sum_insured ? fmtINR(p.sum_insured) : '')}
    ${row('Commission', commAmount(p) ? `${fmtINR(commAmount(p))}${p.commission_rate ? ' (' + esc(p.commission_rate) + '%)' : ''} · ${p.commission_status === 'received' ? 'received' + (p.commission_received_on ? ' ' + fmtDate(p.commission_received_on) : '') : 'pending'}` : '')}
    ${row('Date of birth', p.dob ? fmtDate(p.dob) : '')}${row('Nominee', esc(p.nominee || ''))}${row('City', esc(p.city || ''))}${row('Address', esc(p.address || ''))}
    ${row('Next follow-up', p.followup_date ? fmtDate(p.followup_date) : '')}${row('Notes', esc(p.notes || ''))}
  </dl></div>
  ${others.length ? `<h2>Other policies of this customer</h2><div class="plist">${others.map(listItem).join('')}</div>` : ''}
  <h2>Follow-up notes</h2>
  ${w ? `<form class="card grid" id="ff"><label class="f">What was discussed?<textarea class="i" name="note" required placeholder="For example: customer will pay on the 5th"></textarea></label>
    <div class="row"><label class="f" style="flex:1">Next follow-up date<input class="i" type="date" name="next" min="${today()}"></label><button class="btn primary" type="submit" style="align-self:flex-end">Save note</button></div></form>` : ''}
  <div class="timeline" id="fl"><div class="spinner"></div></div>
  ${w ? `<p style="margin-top:22px"><button class="btn danger" id="del">Delete policy</button></p>` : ''}`;
  bindWa(v);
  if ($('#doc')) $('#doc').onclick = async () => { try { const u = await api.docUrl(p.doc_path); window.open(u, '_blank', u.startsWith('blob:') ? '' : 'noopener'); } catch (e) { toast(api.friendly(e)); } };
  if ($('#lost')) $('#lost').onclick = async () => { if (!(await ask('Mark this policy as "Lost"? (The customer did not renew)', 'Mark as lost'))) return; await setStatus(p, 'lost'); };
  if ($('#react')) $('#react').onclick = () => setStatus(p, 'active');
  if ($('#cmok')) $('#cmok').onclick = () => markComm(p);
  if ($('#del')) $('#del').onclick = async () => {
    if (!(await ask(`Delete ${p.holder_name}'s policy permanently? This cannot be undone.`, 'Delete', true))) return;
    try { await api.deletePolicy(p); S.policies = S.policies.filter((x) => x.id !== p.id); toast('Policy deleted'); go('#/policies'); } catch (e) { toast(api.friendly(e)); }
  };
  if ($('#ff')) $('#ff').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const btn = e.target.querySelector('button');
    if (!f.note.trim()) return; busy(btn, true);
    try { await api.addFollowup(p.id, f.note.trim(), f.next); p.followup_date = f.next || null; toast('Note saved'); viewDetail(v, id); } catch (ex) { toast(api.friendly(ex)); busy(btn, false); }
  };
  try {
    const list = S.offline ? [] : await api.listFollowups(p.id);
    if (!$('#fl')) return;
    $('#fl').innerHTML = list.length ? list.map((n) => `<div class="t"><div>${esc(n.note)}</div><div class="small muted">${new Date(n.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}${n.next_date ? ' · next: ' + fmtDate(n.next_date) : ''}</div></div>`).join('') : '<div class="muted small">No notes yet.</div>';
  } catch { if ($('#fl')) $('#fl').innerHTML = '<div class="muted small">Could not load notes.</div>'; }
}
async function setStatus(p, status) {
  try { const r = await api.updatePolicy(p.id, { status }); upsertLocal(r); toast(status === 'lost' ? 'Marked as lost' : 'Policy is active again'); route(); } catch (e) { toast(api.friendly(e)); }
}

// ---------- Add / Edit / Renew form ----------
function viewForm(v, id, mode) {
  if (!canWrite()) { v.innerHTML = `${banners()}<div class="card empty">${S.offline ? 'You can add or edit policies once you are back online.' : 'Your plan has ended, so policies cannot be added or edited right now.'}</div>`; return; }
  const old = id ? S.policies.find((x) => x.id === id) : null;
  if (id && !old) { v.innerHTML = '<p>Policy not found.</p>'; return; }
  let p = old ? { ...old } : { policy_type: 'Health', payment_mode: 'Yearly' };
  if (mode === 'renew') {
    const ns = old.end_date ? addDays(old.end_date, 1) : today();
    p = { ...old, start_date: ns, end_date: addDays(addYears(ns, 1), -1), doc_path: null, followup_date: null, notes: '', status: 'active', commission_amount: null, commission_status: 'pending', commission_received_on: null };
  }
  const title = { add: 'New policy', edit: 'Edit policy', renew: 'Renew policy' }[mode];
  const val = (k) => esc(p[k] ?? '');
  const opt = (arr, cur) => arr.map((x) => `<option ${x === cur ? 'selected' : ''}>${x}</option>`).join('');
  v.innerHTML = `
  <div class="row" style="gap:6px;margin-bottom:6px"><a class="iconbtn" href="${old ? '#/p/' + old.id : '#/policies'}" aria-label="Back">${ic('back')}</a></div>
  <h1>${title}</h1>
  ${mode === 'renew' ? `<div class="banner info">The old policy (${fmtDate(old.start_date)} – ${fmtDate(old.end_date)}) will be marked "Renewed" and this will be saved as a new entry. Please check the new dates, premium and policy number.</div>` : ''}
  <form id="pf" novalidate class="grid">
   <div class="card"><fieldset><legend>Policy document (PDF, photo, scan, Word)</legend>
     <div class="drop"><input type="file" id="file" accept="application/pdf,image/*,.docx,.txt" aria-label="Policy copy"><div class="small muted" id="fmsg">Choose a PDF, photo, scan or Word file. Details fill in automatically. Max 10 MB.</div>
     ${p.doc_path ? '<div class="small">A copy is already saved. Choosing a new file will replace it.</div>' : ''}</div></fieldset></div>
   <div class="card"><fieldset><legend>Customer</legend><div class="fgrid">
     <label class="f full">Customer name <span class="req">*</span><input class="i" name="holder_name" value="${val('holder_name')}" required autocomplete="off"></label>
     <label class="f">Mobile (WhatsApp)<div class="prefix"><span>+91</span><input class="i" name="mobile" inputmode="tel" maxlength="16" placeholder="10 digits" value="${val('mobile')}"></div></label>
     <label class="f">Email<input class="i" name="email" type="email" inputmode="email" value="${val('email')}"></label>
     <label class="f">Date of birth<input class="i" name="dob" type="date" value="${val('dob')}" max="${today()}"></label>
     <label class="f">City<input class="i" name="city" value="${val('city')}"></label>
     <label class="f full">Address<input class="i" name="address" value="${val('address')}"></label>
     <label class="f">Nominee<input class="i" name="nominee" value="${val('nominee')}"></label>
   </div></fieldset></div>
   <div class="card"><fieldset><legend>Policy</legend><div class="fgrid">
     <label class="f">Type <span class="req">*</span><select class="i" name="policy_type">${opt(POLICY_TYPES, p.policy_type)}</select></label>
     <label class="f">Insurance company<input class="i" name="insurer" list="ins" value="${val('insurer')}" placeholder="For example: Star Health"><datalist id="ins">${INSURERS.map((x) => `<option value="${x}">`).join('')}</datalist></label>
     <label class="f">Policy number<input class="i" name="policy_no" value="${val('policy_no')}" autocomplete="off"></label>
     <label class="f">Plan / product<input class="i" name="plan_name" value="${val('plan_name')}"></label>
     <label class="f" id="vehw">Vehicle no<input class="i" name="vehicle_no" value="${val('vehicle_no')}" placeholder="DL01AB1234" style="text-transform:uppercase"></label>
     <label class="f">Start date<input class="i" name="start_date" type="date" value="${val('start_date')}"></label>
     <label class="f">End / renewal date <span class="req">*</span><input class="i" name="end_date" type="date" value="${val('end_date')}" required></label>
     <label class="f">Premium (₹)<input class="i" name="premium" inputmode="decimal" value="${val('premium')}" placeholder="0"></label>
     <label class="f">Sum insured / IDV (₹)<input class="i" name="sum_insured" inputmode="decimal" value="${val('sum_insured')}" placeholder="0"></label>
     <label class="f">Premium mode<select class="i" name="payment_mode">${opt(PAY_MODES, p.payment_mode)}</select></label>
     <label class="f">Commission %<input class="i" name="commission_rate" inputmode="decimal" value="${val('commission_rate')}" placeholder="For example 15"></label>
     <label class="f">Commission (₹)<input class="i" name="commission_amount" inputmode="decimal" value="${val('commission_amount')}" placeholder="Blank = premium × %"></label>
     <label class="f">Commission received?<select class="i" name="commission_status"><option value="pending" ${p.commission_status !== 'received' ? 'selected' : ''}>Pending</option><option value="received" ${p.commission_status === 'received' ? 'selected' : ''}>Received</option></select></label>
     <label class="f">Commission received on<input class="i" name="commission_received_on" type="date" value="${val('commission_received_on')}"></label>
     <label class="f full">Notes<textarea class="i" name="notes">${val('notes')}</textarea></label>
   </div></fieldset></div>
   <div class="ferr" id="perr" role="alert"></div>
   <div class="formbar"><a class="btn" href="${old ? '#/p/' + old.id : '#/policies'}">Cancel</a><button class="btn primary" type="submit">${mode === 'renew' ? 'Save renewal' : 'Save'}</button></div>
  </form>`;
  const f = $('#pf');
  const typeSel = f.policy_type; const vw = $('#vehw');
  let typeTouched = false; const showVeh = () => (vw.hidden = !isMotor(typeSel.value)); typeSel.onchange = () => { typeTouched = true; showVeh(); }; showVeh();
  f.start_date.onchange = () => { if (f.start_date.value && !f.end_date.value) f.end_date.value = addDays(addYears(f.start_date.value, 1), -1); };
  let file = null;
  $('#file').onchange = async (e) => {
    file = e.target.files[0] || null; const msg = $('#fmsg');
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { msg.textContent = 'The file is larger than 10 MB. Please choose a smaller file.'; file = null; e.target.value = ''; return; }
    const step = (t) => { msg.textContent = t; };
    step('Reading the document…');
    try {
      const { readDocument, guessFields } = await import('./autofill.js');
      const { text, how, cells } = await readDocument(file, step);
      const g = guessFields(text, cells);
      const filled = [];
      for (const [k, v2] of Object.entries(g)) {
        const el = f.elements[k]; if (!el) continue;
        if (k === 'policy_type') { if (mode === 'add' && !typeTouched) { el.value = v2; el.classList.add('filled'); filled.push(k); } continue; }
        if (el.value && el.value !== '0') continue;
        el.value = v2; el.classList.add('filled'); filled.push(k);
      }
      showVeh();
      msg.textContent = filled.length ? `${filled.length} details were filled from the ${how === 'ocr' ? 'scanned document' : 'document'}. Please check them once, then Save. The file is saved with the policy.`
        : 'No details could be read from this document. Please fill them in by hand. The file is still saved with the policy.';
    } catch (ex) {
      msg.textContent = (ex && ex.message === 'ocr-load' ? 'The text reader could not load. Please check your internet and choose the file again.' : (ex && ex.message && !/^[a-z-]+$/.test(ex.message) ? ex.message : 'Could not read this document.')) + ' The file will still be saved with the policy.';
    }
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const err = $('#perr'); err.textContent = ''; $$('.i.err', f).forEach((x) => x.classList.remove('err'));
    const data = Object.fromEntries(new FormData(f));
    const bad = (name, msg) => { f.elements[name].classList.add('err'); f.elements[name].focus(); err.textContent = msg; };
    data.holder_name = data.holder_name.trim().replace(/\s+/g, ' ');
    if (!data.holder_name) return bad('holder_name', 'Please enter the customer name.');
    data.mobile = normMobile(data.mobile);
    if (data.mobile && !validMobile(data.mobile)) return bad('mobile', 'Mobile must be 10 digits and start with 6, 7, 8 or 9.');
    data.email = data.email.trim();
    if (data.email && !validEmail(data.email)) return bad('email', 'This email does not look valid.');
    if (!data.end_date) return bad('end_date', 'End / renewal date is required. Reminders are based on it.');
    if (data.start_date && data.end_date < data.start_date) return bad('end_date', 'End date cannot be before the start date.');
    for (const k of ['premium', 'sum_insured', 'commission_rate', 'commission_amount']) {
      data[k] = String(data[k] || '').replace(/[₹,%\s]/g, '');
      if (data[k] && !(Number(data[k]) >= 0)) return bad(k, 'Enter numbers only, for example 12500.');
      data[k] = data[k] === '' ? null : Number(data[k]);
    }
    if (data.commission_rate !== null && data.commission_rate > 100) return bad('commission_rate', 'Commission % cannot be more than 100.');
    if (data.commission_status === 'received' && !data.commission_received_on) data.commission_received_on = today();
    if (data.commission_status !== 'received') data.commission_received_on = '';
    data.vehicle_no = isMotor(data.policy_type) ? data.vehicle_no.replace(/[\s-]/g, '').toUpperCase() : '';
    if (data.policy_no) {
      data.policy_no = data.policy_no.trim();
      const dup = S.policies.find((x) => x.policy_no && x.policy_no.toLowerCase() === data.policy_no.toLowerCase() && x.id !== old?.id && !(mode === 'renew' && x.id === old?.id));
      if (dup && mode !== 'renew' && !(await ask(`Policy no ${data.policy_no} is already saved for ${dup.holder_name}. Save anyway?`, 'Save'))) return;
    }
    const btn = f.querySelector('[type=submit]'); busy(btn, true);
    try {
      let newDoc = null;
      if (file) newDoc = await api.uploadDoc(file);
      if (mode === 'edit') {
        if (newDoc) data.doc_path = newDoc;
        const r = await api.updatePolicy(old.id, data);
        if (newDoc && old.doc_path) api.removeDoc(old.doc_path).catch(() => {});
        upsertLocal(r); toast('Policy saved'); go('#/p/' + r.id);
      } else {
        data.status = 'active';
        if (newDoc) data.doc_path = newDoc;
        if (mode === 'renew') data.renewed_from = old.id;
        const r = await api.createPolicy(data); upsertLocal(r);
        if (mode === 'renew') { const o = await api.updatePolicy(old.id, { status: 'renewed' }); upsertLocal(o); await api.addFollowup(old.id, `Renewed, new end date ${fmtDate(r.end_date)}`, null).catch(() => {}); }
        toast(mode === 'renew' ? 'Renewal saved' : 'Policy saved'); go('#/p/' + r.id);
      }
    } catch (ex) { err.textContent = api.friendly(ex); busy(btn, false); }
  };
}

// ---------- Reminders ----------
function remItem(x) {
  const { p, d } = x; const k = x.k;
  const kind = k === 'bday' || k === 'bdays' ? 'birthday' : k === 'exp' || k === 'expired' ? 'expired' : 'renewal';
  let head;
  if (kind === 'birthday') head = `🎂 Birthday ${d === 0 ? '<b>today</b>' : relDays(d)}`;
  else if (k === 'fup' || k === 'fups') head = `Follow-up ${d === 0 ? 'today' : 'due: ' + relDays(d)}`;
  else if (kind === 'expired') head = `<span style="color:var(--bad)">Expired ${relDays(daysBetween(today(), p.end_date))}</span> (${fmtDate(p.end_date)})`;
  else head = `Renewal <b>${relDays(daysBetween(today(), p.end_date))}</b> (${fmtDate(p.end_date)})`;
  const w = canWrite();
  return `<div class="ritem"><div class="row between" style="align-items:flex-start"><div style="min-width:0"><a href="#/p/${p.id}" style="font-weight:700;color:inherit">${esc(p.holder_name)}</a>
      <div class="small muted">${esc(p.policy_type)}${p.insurer ? ' · ' + esc(p.insurer) : ''}${p.premium && kind !== 'birthday' ? ' · ' + fmtINR(p.premium) : ''}${p.mobile ? '' : ' · no mobile'}</div></div><div class="small" style="text-align:right">${head}</div></div>
    <div class="btns">${waBtn(p, kind)}${callBtn(p)}${w && kind !== 'birthday' ? `<button class="btn sm" data-note="${p.id}">Note / later</button><a class="btn sm" href="#/renew/${p.id}">Renewed</a>` : ''}${w && kind === 'expired' ? `<button class="btn sm" data-lost="${p.id}">Lost</button>` : ''}</div></div>`;
}
function bindRem(root) {
  bindWa(root);
  $$('[data-note]', root).forEach((b) => (b.onclick = () => noteModal(S.policies.find((x) => x.id === b.dataset.note))));
  $$('[data-lost]', root).forEach((b) => (b.onclick = async () => { const p = S.policies.find((x) => x.id === b.dataset.lost); if (await ask(`Mark ${p.holder_name}'s policy as "Lost"?`, 'Mark as lost')) setStatus(p, 'lost'); }));
}
function noteModal(p) {
  const m = modal(`<h2 style="margin-top:0">${esc(p.holder_name)}: follow-up</h2><form class="grid" id="nf">
    <label class="f">What was discussed?<textarea class="i" name="note" required placeholder="For example: call again in 2 days"></textarea></label>
    <div class="row">${[1, 3, 7].map((n) => `<button type="button" class="btn sm" data-d="${n}">In ${n} ${n === 1 ? 'day' : 'days'}</button>`).join('')}</div>
    <label class="f">Next follow-up date<input class="i" type="date" name="next" min="${today()}" value="${addDays(today(), 3)}"></label>
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`);
  $$('[data-d]', m.el).forEach((b) => (b.onclick = () => ($('[name=next]', m.el).value = addDays(today(), +b.dataset.d))));
  $('#nf', m.el).onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    if (!f.note.trim()) return;
    try { await api.addFollowup(p.id, f.note.trim(), f.next); p.followup_date = f.next || null; m.close(); toast('Follow-up saved'); route(); } catch (ex) { toast(api.friendly(ex)); }
  };
}
function viewReminders(v) {
  const b = buckets();
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  const tab = qs.get('t') || 'due';
  const tabs = [['due', `Renewals (${win()} days)`, b.due], ['expired', 'Expired follow-up', b.expired], ['bdays', 'Birthdays', b.bdays], ['fups', 'Follow-ups today', b.fups]];
  const cur = tabs.find((t) => t[0] === tab) || tabs[0];
  let body;
  if (!cur[2].length) body = `<div class="card empty">${{ due: `No renewals in the next ${win()} days.`, expired: `No unrenewed policies expired in the last ${EXPIRED_DAYS} days.`, bdays: 'No birthdays in the next 7 days.', fups: 'No follow-ups due today.' }[cur[0]]}</div>`;
  else if (cur[0] === 'due') {
    const grp = [['Today / within 7 days', (x) => x.d <= 7], ['8–15 days', (x) => x.d > 7 && x.d <= 15], [`16–${win()} days`, (x) => x.d > 15]];
    body = grp.map(([t, fn]) => { const r = cur[2].filter(fn); return r.length ? `<h2>${t} <span class="muted small">(${r.length})</span></h2><div class="grid">${r.map((x) => remItem({ ...x, k: 'due' })).join('')}</div>` : ''; }).join('');
  } else body = `<div class="grid">${cur[2].map((x) => remItem({ ...x, k: cur[0] })).join('')}</div>`;
  v.innerHTML = `${banners()}<h1>Reminders</h1>
  <div class="tabs" role="tablist">${tabs.map(([k, t, arr]) => `<button role="tab" class="${k === cur[0] ? 'on' : ''}" data-t="${k}">${t}<span class="n">${arr.length}</span></button>`).join('')}</div>
  <p class="small muted" style="margin-top:0">Tap the WhatsApp button and the message opens ready to go, just press Send. Each reminder you send is added to the policy's notes.</p>
  ${cur[2].filter((x) => x.p.mobile).length > 1 ? `<button class="btn primary block" id="bulk" style="margin-bottom:12px">${ic('queue')} Send to all, one by one (${cur[2].filter((x) => x.p.mobile).length})</button>` : ''}
  ${body}`;
  if ($('#bulk')) $('#bulk').onclick = () => sendQueue(cur[2].filter((x) => x.p.mobile).map((x) => x.p), cur[0] === 'bdays' ? 'birthday' : cur[0] === 'expired' ? 'expired' : null);
  $$('[data-t]', v).forEach((bt) => (bt.onclick = () => go('#/reminders?t=' + bt.dataset.t)));
  bindRem(v);
}

// ---------- WhatsApp one-by-one queue ----------
// Browsers allow one WhatsApp window per tap, so the agent taps once per customer and the next one comes up.
function sendQueue(list, kindAll) {
  let i = 0; let sent = 0;
  const m = modal('<div id="qbox"></div>');
  const draw = () => {
    if (i >= list.length) { $('#qbox', m.el).innerHTML = `<h2 style="margin-top:0">All done 👍</h2><p>${sent} reminders were opened in WhatsApp.</p><div class="row" style="justify-content:flex-end"><button class="btn primary" data-close>Close</button></div>`; return; }
    const p = list[i]; const kind = kindAll || kindFor(p); const msg = msgFor(p, kind);
    $('#qbox', m.el).innerHTML = `<div class="row between"><h2 style="margin:0">${i + 1} / ${list.length}</h2><button class="iconbtn" data-close aria-label="Close">✕</button></div>
      <p style="margin:8px 0 4px"><b>${esc(p.holder_name)}</b> · ${fmtMobile(p.mobile)}</p>
      <div class="card small" style="white-space:pre-wrap;background:#f6faf7">${esc(msg)}</div>
      <div class="row" style="margin-top:12px"><a class="btn wa" style="flex:1" id="qsend" href="${waLink(p.mobile, msg)}" target="_blank" rel="noopener" data-wa="${p.id}" data-kind="${kind}">${ic('wa')} Open WhatsApp</a><button class="btn" id="qskip">Skip</button></div>
      <p class="small muted">Press Send in WhatsApp and come back here. The next customer will appear automatically.</p>`;
    bindWa($('#qbox', m.el));
    $('#qsend', m.el).addEventListener('click', () => { sent++; i++; setTimeout(draw, 300); });
    $('#qskip', m.el).onclick = () => { i++; draw(); };
  };
  draw();
}

// ---------- Commission ----------
async function markComm(p) {
  try { const r = await api.updatePolicy(p.id, { commission_status: 'received', commission_received_on: today() }); upsertLocal(r); toast('Commission marked as received'); route(); } catch (e) { toast(api.friendly(e)); }
}
const MONTHS = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'];
function viewCommission(v) {
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  const curFY = fyOf(today());
  const fy = +(qs.get('fy') || curFY);
  const rows = S.policies.filter((p) => commAmount(p) && fyOf(commDate(p)) === fy);
  const fys = [...new Set([curFY, ...S.policies.filter((p) => commAmount(p)).map((p) => fyOf(commDate(p)))])].sort((a, b) => b - a);
  const sum = (arr, f = () => true) => arr.filter(f).reduce((s2, p) => s2 + commAmount(p), 0);
  const rec = (p) => p.commission_status === 'received';
  const byMonth = MONTHS.map((mname, mi) => { const r = rows.filter((p) => fyMonth(commDate(p)) === mi); return { mname, total: sum(r), got: sum(r, rec), n: r.length }; });
  const ins = {}; rows.forEach((p) => { const k = p.insurer || 'No company entered'; ins[k] = ins[k] || { total: 0, got: 0, n: 0 }; ins[k].total += commAmount(p); ins[k].n++; if (rec(p)) ins[k].got += commAmount(p); });
  const pend = rows.filter((p) => !rec(p)).sort((a, b) => commDate(a).localeCompare(commDate(b)));
  const w = canWrite();
  v.innerHTML = `${banners()}<div class="row between"><h1>Commission</h1>
    <select class="i" id="fy" style="width:auto" aria-label="Financial year">${fys.map((y) => `<option value="${y}" ${y === fy ? 'selected' : ''}>FY ${y}-${String(y + 1).slice(2)}</option>`).join('')}</select></div>
  <div class="stats" style="grid-template-columns:repeat(3,minmax(0,1fr))">
    <div class="stat"><b>${fmtINR(sum(rows))}</b><small>Total commission</small></div>
    <div class="stat ok"><b>${fmtINR(sum(rows, rec))}</b><small>Received</small></div>
    <div class="stat due"><b>${fmtINR(sum(rows, (p) => !rec(p)))}</b><small>Pending</small></div>
  </div>
  ${rows.length ? '' : `<div class="card empty" style="margin-top:12px">No commission has been entered for any policy this year. Edit a policy and fill in "Commission %" or "Commission (₹)".</div>`}
  <h2>Pending commission <span class="muted small">(${pend.length})</span></h2>
  <div class="grid">${pend.slice(0, 100).map((p) => `<div class="ritem"><div class="row between"><div style="min-width:0"><a href="#/p/${p.id}" style="font-weight:700;color:inherit">${esc(p.holder_name)}</a><div class="small muted">${esc(p.insurer || '')} · ${esc(p.policy_type)} · ${fmtDate(commDate(p))}</div></div><b>${fmtINR(commAmount(p))}</b></div>${w ? `<div class="btns"><button class="btn sm" data-cm="${p.id}">Received</button></div>` : ''}</div>`).join('') || '<div class="muted small">All commission has been received.</div>'}</div>
  <h2>By month</h2>
  <div class="card scrollx"><table class="t"><tr><th>Month</th><th>Policies</th><th>Total</th><th>Received</th><th>Pending</th></tr>
    ${byMonth.map((r) => `<tr><td>${r.mname}</td><td>${r.n}</td><td>${fmtINR(r.total)}</td><td>${fmtINR(r.got)}</td><td>${fmtINR(r.total - r.got)}</td></tr>`).join('')}</table></div>
  <h2>By company</h2>
  <div class="card scrollx"><table class="t" id="instab"><tr><th>Company</th><th>Policies</th><th>Total</th><th>Received</th><th>Pending</th></tr>
    ${Object.entries(ins).sort((a, b) => b[1].total - a[1].total).map(([k, r]) => `<tr><td>${esc(k)}</td><td>${r.n}</td><td>${fmtINR(r.total)}</td><td>${fmtINR(r.got)}</td><td>${fmtINR(r.total - r.got)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">–</td></tr>'}</table></div>
  <p><button class="btn" id="cexp">${ic('download')} Download commission Excel (CSV)</button></p>
  <p class="small muted">Commission is counted in the financial year (April–March) of the policy's start date (or end date).</p>`;
  $('#fy').onchange = (e) => go('#/commission?fy=' + e.target.value);
  $$('[data-cm]', v).forEach((b) => (b.onclick = () => markComm(S.policies.find((x) => x.id === b.dataset.cm))));
  $('#cexp').onclick = () => download(`policydesk-commission-FY${fy}-${String(fy + 1).slice(2)}.csv`, toCSV(rows, [
    { label: 'Customer name', get: (r) => r.holder_name }, { label: 'Insurer', get: (r) => r.insurer }, { label: 'Policy type', get: (r) => r.policy_type },
    { label: 'Policy no', get: (r) => r.policy_no }, { label: 'Start date', get: (r) => r.start_date }, { label: 'Premium', get: (r) => r.premium },
    { label: 'Commission %', get: (r) => r.commission_rate }, { label: 'Commission amount', get: (r) => commAmount(r) },
    { label: 'Status', get: (r) => (rec(r) ? 'Received' : 'Pending') }, { label: 'Received on', get: (r) => r.commission_received_on }]));
}

// ---------- Settings ----------
const EXPORT_COLS = [
  ['Customer name', 'holder_name'], ['Mobile', 'mobile'], ['Email', 'email'], ['Date of birth', 'dob'], ['City', 'city'], ['Address', 'address'],
  ['Policy type', 'policy_type'], ['Insurer', 'insurer'], ['Policy no', 'policy_no'], ['Plan', 'plan_name'], ['Vehicle no', 'vehicle_no'],
  ['Start date', 'start_date'], ['End date', 'end_date'], ['Premium', 'premium'], ['Sum insured', 'sum_insured'], ['Premium mode', 'payment_mode'],
  ['Nominee', 'nominee'], ['Commission %', 'commission_rate'], ['Commission amount', 'commission_amount'], ['Commission status', 'commission_status'], ['Status', 'status'], ['Notes', 'notes']
];
const IMPORT_ALIASES = {
  holder_name: ['customer name', 'name', 'holder name', 'policy holder', 'insured name', 'customer', 'client name'],
  mobile: ['mobile', 'mobile no', 'phone', 'phone no', 'contact', 'whatsapp', 'mobile number'],
  email: ['email', 'email id', 'mail'], dob: ['date of birth', 'dob', 'birthday', 'birth date'], city: ['city'], address: ['address'],
  policy_type: ['policy type', 'type', 'product type', 'line of business'], insurer: ['insurer', 'company', 'insurance company', 'insurer name'],
  policy_no: ['policy no', 'policy number', 'policy no.', 'policy'], plan_name: ['plan', 'plan name', 'product'], vehicle_no: ['vehicle no', 'registration no', 'reg no', 'vehicle number', 'registration'],
  start_date: ['start date', 'start', 'from', 'risk start date', 'issue date'], end_date: ['end date', 'expiry date', 'expiry', 'renewal date', 'due date', 'to', 'end'],
  premium: ['premium', 'premium amount', 'total premium'], sum_insured: ['sum insured', 'sum assured', 'idv', 'cover'], payment_mode: ['premium mode', 'mode', 'payment mode'],
  nominee: ['nominee'], notes: ['notes', 'remarks', 'remark'],
  commission_rate: ['commission %', 'commission rate', 'comm %', 'commission percent'], commission_amount: ['commission amount', 'commission', 'comm amount'], commission_status: ['commission status']
};
function viewSettings(v) {
  const p = S.profile || {}; const w = !S.offline;
  const left = daysBetween(today(), p.valid_until);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const md = api.mode();
  const where = { local: '📱 This device only', drive: '☁️ This device + Google Drive', cloud: '🗄️ My own cloud (Supabase)' }[md];
  v.innerHTML = `${banners()}<h1>Settings</h1>
  <div class="card" id="licard"><div><b>${{ trial: 'Free trial', yearly: 'Yearly license', lifetime: 'Lifetime license' }[p.plan] || 'License'}:</b> ${p.plan === 'lifetime' ? 'never expires ✔' : left >= 0 ? `until ${fmtDate(p.valid_until)} (${left} ${left === 1 ? 'day' : 'days'} left)` : `<span style="color:var(--bad)">ended on ${fmtDate(p.valid_until)}</span>`}${p.licensed_to ? ` · ${esc(p.licensed_to)}` : ''}</div>
   ${p.plan === 'lifetime' ? '' : `<h3 style="margin:14px 0 8px;font-size:15px">Get a license</h3>
   <div class="grid" style="grid-template-columns:minmax(0,1fr);max-width:320px">${[['lifetime', 'Lifetime', 'One-time payment, yours forever']].map(([k, t, d]) => `<div class="card" style="text-align:center;padding:12px" data-plan="${k}"><div class="small muted">${t}</div><div style="font-size:22px;font-weight:800">${fmtINR((C.PRICES || {})[k])}</div><div class="small muted">${d}</div>
     ${C.SELLER_WHATSAPP ? `<a class="btn wa sm block" style="margin-top:8px" target="_blank" rel="noopener" href="${waLink(C.SELLER_WHATSAPP, `Hello, I would like to buy the PolicyDesk ${t} license (${fmtINR((C.PRICES || {})[k])}). Name: ${p.full_name || ''}, Mobile: ${p.phone || ''}`)}">${ic('wa')} Get license</a>` : ''}</div>`).join('')}</div>
   <p class="small muted" style="margin:8px 0 0">After payment you will receive a license code on WhatsApp. Paste it below.</p>`}
   <form id="lic" class="row" style="margin-top:10px" novalidate><input class="i" name="code" placeholder="Paste your license code here" style="flex:1;min-width:200px" autocomplete="off"><button class="btn primary">Activate license</button></form></div>

  <h2>Data location</h2>
  <div class="card grid"><div><b>${where}</b>${md === 'cloud' ? `<div class="small muted">Login: ${esc(S.session?.user?.email || '')}</div>` : ''}</div>
   ${md === 'drive' ? `<div class="small muted" id="dinfo">Google account: <span id="dmail">…</span> · Last sync: <span id="dlast">…</span></div>
     <div class="row"><button class="btn primary" id="dsn">Sync now</button><button class="btn" id="doff">Turn off Drive (device only)</button></div>` : ''}
   ${md === 'local' ? `<p class="small muted" style="margin:0">If the phone is lost or its data is cleared, your data will be lost. Connect Google Drive or download a backup file every week.</p>
     ${api.driveAvailable() ? '<div><button class="btn primary" id="don">Connect Google Drive</button></div>' : ''}` : ''}
   <div class="row"><button class="btn" id="bak">${ic('download')} Download backup file</button><label class="btn" style="cursor:pointer">Restore from backup<input type="file" id="rst" accept=".json,application/json" hidden></label></div>
   ${md !== 'cloud' ? `<div class="row"><button class="btn" id="pin">${localStorage.getItem('pd-pin') ? 'Change / remove PIN' : 'Set an app PIN'}</button></div>` : ''}
  </div>

  <h2>Install the app</h2>
  <div class="card">${standalone ? 'PolicyDesk is installed as an app on this device. ✔' : `<p style="margin-top:0">Install PolicyDesk as an app on your phone or computer. The icon appears on your home screen or desktop and opens without the browser.</p>
   <button class="btn primary" data-install ${S.installEvt ? '' : 'hidden'}>${ic('download')} Install</button>
   <button class="btn" id="howinst">How to install</button>`}</div>

  <h2>My profile</h2>
  <form class="card grid" id="prof"><div class="fgrid">
    <label class="f">Name<input class="i" name="full_name" value="${esc(p.full_name || '')}"></label>
    <label class="f">Agency / firm<input class="i" name="agency_name" value="${esc(p.agency_name || '')}"></label>
    <label class="f">Mobile<div class="prefix"><span>+91</span><input class="i" name="phone" inputmode="numeric" maxlength="10" value="${esc(p.phone || '')}"></div></label>
    <label class="f">City<input class="i" name="city" value="${esc(p.city || '')}"></label>
    <label class="f">Licence / agent code<input class="i" name="licence_code" value="${esc(p.licence_code || '')}"></label>
    <label class="f">Start renewal reminders this many days before<select class="i" name="renewal_window">${[15, 30, 45, 60].map((n) => `<option value="${n}" ${n === win() ? 'selected' : ''}>${n} days</option>`).join('')}</select></label>
  </div><div><button class="btn primary" ${w ? '' : 'disabled'}>Save profile</button></div></form>

  <h2>WhatsApp messages</h2>
  <form class="card grid" id="tpl">
    <p class="small muted" style="margin:0">These words are filled in automatically: {name} {policy_no} {insurer} {type} {end_date} {days_text} {premium} {sum_insured} {vehicle_no} {agent_name} {agent_phone} {agency}</p>
    <label class="f">Renewal reminder<textarea class="i" name="wa_renewal_tpl" rows="4">${esc(p.wa_renewal_tpl || DEFAULT_TPL.renewal)}</textarea></label>
    <label class="f">Expired policy follow-up<textarea class="i" name="wa_expired_tpl" rows="4">${esc(p.wa_expired_tpl || DEFAULT_TPL.expired)}</textarea></label>
    <label class="f">Birthday wish<textarea class="i" name="wa_birthday_tpl" rows="3">${esc(p.wa_birthday_tpl || DEFAULT_TPL.birthday)}</textarea></label>
    <div class="row"><button class="btn primary" ${w ? '' : 'disabled'}>Save messages</button><button type="button" class="btn" id="tdef">Restore defaults</button></div></form>

  <h2>Data: Excel / backup</h2>
  <div class="card grid">
    <div class="row"><button class="btn" id="exp">${ic('download')} Download Excel (CSV)</button></div>
    <div><b>Import from Excel/CSV</b><p class="small muted" style="margin:4px 0">Save your Excel sheet as "CSV" and choose it here. The first row must have the column names (Customer name, Mobile, End date…).
      <button class="linkbtn" id="tmpl">Download sample file</button></p>
    <input type="file" id="imp" accept=".csv,text/csv" ${canWrite() ? '' : 'disabled'} aria-label="CSV import"></div></div>

  <h2>Account</h2>
  <div class="card row">${md === 'cloud' ? `<button class="btn" id="cpw" ${w ? '' : 'disabled'}>Change password</button><button class="btn" id="lo">${ic('logout')} Sign out</button>` : `<button class="btn" id="lo">${ic('logout')} Sign out</button><button class="btn danger" id="wipe">Remove PolicyDesk from this device</button>`}</div>
  <p class="small muted" style="text-align:center;margin-top:18px">PolicyDesk v2 · <a href="#/privacy">Privacy</a> · <a href="#/disclaimer">Disclaimer</a></p>`;
  $$('[data-install]', v).forEach((b) => (b.onclick = doInstall));
  if ($('#howinst')) $('#howinst').onclick = installHelp;
  if ($('#lo')) $('#lo').onclick = logout;
  $('#lic').onsubmit = async (e) => {
    e.preventDefault(); const code = e.target.code.value.trim(); if (!code) return;
    const r = await api.checkLicense(code);
    if (!r.ok) return toast(r.why, 4000);
    if (r.until < today()) return toast(`This license ended on ${fmtDate(r.until)}.`, 4000);
    try { S.profile = await api.updateProfile({ license_code: code }); toast(r.plan === 'lifetime' ? 'Lifetime license activated' : `License activated until ${fmtDate(r.until)}`); renderShell(); route(); } catch (ex) { toast(api.friendly(ex)); }
  };
  if ($('#dsn')) $('#dsn').onclick = () => driveSync(true).then(() => viewSettings(v));
  if ($('#dmail')) (async () => { const L = await import('./local.js'); const em = (await L.getMeta('drive_email')) || '–'; const ls = await L.getMeta('last_sync'); if (!$('#dmail')) return; $('#dmail').textContent = em; $('#dlast').textContent = ls ? new Date(ls).toLocaleString('en-IN') : 'not yet'; })();
  if ($('#doff')) $('#doff').onclick = async () => {
    if (!(await ask('Turn off Google Drive sync? Your data stays on this device and the copy in Drive stays as it is.', 'Turn off'))) return;
    await api.drive.disconnect(); api.setMode('local'); toast('Data is now on this device only'); renderShell(); route();
  };
  if ($('#don')) $('#don').onclick = async () => {
    try { await api.drive.connect('consent'); api.setMode('drive'); await api.syncNow(); await reload(); toast('Google Drive connected and data synced'); } catch (ex) { toast(api.friendly(ex)); }
  };
  $('#rst').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (!(await ask(`Add backup (${(j.policies || []).filter((x) => !x.deleted).length} policies, ${fmtDate((j.saved_at || '').slice(0, 10))}) to this app? Policies already here will not be removed.`, 'Restore'))) return;
      const r = await api.restore(j); await reload(); toast(`Restore complete (${r.added} new policies)`);
    } catch (ex) { toast(ex instanceof SyntaxError ? 'This backup file is not valid.' : api.friendly(ex), 4000); }
  };
  if ($('#pin')) $('#pin').onclick = () => {
    const m = modal(`<h2 style="margin-top:0">App PIN</h2><p class="small muted">This PIN will be asked when the app opens. Leave it blank and save to remove the PIN.</p><form class="grid" id="pf2"><input class="i" name="pin" type="password" inputmode="numeric" maxlength="6" placeholder="4-6 digits" aria-label="New PIN"><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div></form>`);
    $('#pf2', m.el).onsubmit = async (e) => {
      e.preventDefault(); const pin = e.target.pin.value.trim();
      if (pin && !/^\d{4,6}$/.test(pin)) return toast('PIN must be 4 to 6 digits.');
      if (pin) localStorage.setItem('pd-pin', await pinHash(pin)); else localStorage.removeItem('pd-pin');
      m.close(); toast(pin ? 'PIN set' : 'PIN removed'); renderShell(); route();
    };
  };
  if ($('#wipe')) $('#wipe').onclick = async () => {
    if (!(await ask('All PolicyDesk data will be removed from this device. Have you downloaded a backup first?', 'Remove', true))) return;
    if (!(await ask('Are you sure? This cannot be undone' + (api.mode() === 'drive' ? ' (the Google Drive copy will remain).' : '.'), 'Yes, remove', true))) return;
    await api.resetDevice(); location.hash = '#/'; location.reload();
  };
  $('#prof').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const btn = e.target.querySelector('button');
    f.phone = normMobile(f.phone); if (f.phone && !validMobile(f.phone)) return toast('Mobile must be 10 digits.');
    f.renewal_window = +f.renewal_window;
    busy(btn, true);
    try { S.profile = await api.updateProfile(f); toast('Profile saved'); renderShell(); route(); } catch (ex) { toast(api.friendly(ex)); busy(btn, false); }
  };
  $('#tpl').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const btn = e.target.querySelector('button');
    busy(btn, true);
    try { S.profile = await api.updateProfile(f); toast('Messages saved'); busy(btn, false); } catch (ex) { toast(api.friendly(ex)); busy(btn, false); }
  };
  $('#tdef').onclick = () => { const f = $('#tpl'); f.wa_renewal_tpl.value = DEFAULT_TPL.renewal; f.wa_expired_tpl.value = DEFAULT_TPL.expired; f.wa_birthday_tpl.value = DEFAULT_TPL.birthday; };
  $('#exp').onclick = () => download(`policydesk-${today()}.csv`, toCSV(S.policies, EXPORT_COLS.map(([label, k]) => ({ label, get: (r) => r[k] }))));
  $('#bak').onclick = async () => { const b = await api.backup(); download(`policydesk-backup-${today()}.json`, JSON.stringify(b), 'application/json'); };
  $('#tmpl').onclick = () => download('policydesk-sample.csv', toCSV([{ holder_name: 'Ramesh Kumar', mobile: '9876543210', email: 'ramesh@example.com', dob: '15/08/1985', city: 'Delhi', policy_type: 'Health', insurer: 'Star Health', policy_no: 'P/123/456', start_date: '01/01/2026', end_date: '31/12/2026', premium: '18500', sum_insured: '500000', payment_mode: 'Yearly' }], EXPORT_COLS.filter(([, k]) => k !== 'status').map(([label, k]) => ({ label, get: (r) => r[k] }))));
  $('#imp').onchange = (e) => e.target.files[0] && importCSV(e.target.files[0], e.target);
  if ($('#cpw')) $('#cpw').onclick = () => {
    const m = modal(`<h2 style="margin-top:0">Change password</h2><form class="grid" id="pw"><label class="f">New password<input class="i" type="password" name="p" minlength="6" required autocomplete="new-password"></label><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div></form>`);
    $('#pw', m.el).onsubmit = async (e) => { e.preventDefault(); const pw = e.target.p.value; if (pw.length < 6) return toast('At least 6 characters'); try { await api.cloud.setPassword(pw); m.close(); toast('Password changed'); } catch (ex) { toast(api.friendly(ex)); } };
  };
}

async function importCSV(file, input) {
  const rows = parseCSV(await file.text());
  input.value = '';
  if (rows.length < 2) return toast('No data found in the file.');
  const head = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, ' '));
  const map = {};
  for (const [k, al] of Object.entries(IMPORT_ALIASES)) { const i = head.findIndex((h) => al.includes(h)); if (i >= 0) map[k] = i; }
  if (map.holder_name === undefined) return toast('"Customer name" (or "Name") column not found.');
  const good = [], bad = [];
  rows.slice(1).forEach((r, idx) => {
    const g = (k) => (map[k] === undefined ? '' : (r[map[k]] || '').trim());
    const o = {}; const why = [];
    o.holder_name = g('holder_name'); if (!o.holder_name) why.push('no name');
    o.mobile = normMobile(g('mobile')); if (o.mobile && !validMobile(o.mobile)) { why.push('invalid mobile'); }
    o.email = g('email'); if (o.email && !validEmail(o.email)) o.email = '';
    for (const k of ['dob', 'start_date', 'end_date']) { const raw = g(k); o[k] = parseAnyDate(raw); if (raw && !o[k]) why.push(k.replace('_', ' ') + ' not understood'); }
    if (o.start_date && o.end_date && o.end_date < o.start_date) why.push('end date before start date');
    for (const k of ['premium', 'sum_insured', 'commission_rate', 'commission_amount']) { const n = g(k).replace(/[₹,%\s]|rs\.?/gi, ''); o[k] = n && Number(n) >= 0 ? Number(n) : null; }
    o.commission_status = /rec|mil|paid|yes/i.test(g('commission_status')) ? 'received' : 'pending';
    const t = g('policy_type'); o.policy_type = POLICY_TYPES.find((x) => x.toLowerCase() === t.toLowerCase()) || (/car|motor|four/i.test(t) ? 'Motor - Car' : /bike|two|scooter/i.test(t) ? 'Motor - Two Wheeler' : /term/i.test(t) ? 'Term Life' : /life|lic/i.test(t) ? 'Life' : /health|medi/i.test(t) ? 'Health' : t ? 'Other' : 'Health');
    const pm = g('payment_mode'); o.payment_mode = PAY_MODES.find((x) => x.toLowerCase() === pm.toLowerCase()) || 'Yearly';
    for (const k of ['city', 'address', 'insurer', 'policy_no', 'plan_name', 'nominee', 'notes']) o[k] = g(k);
    o.vehicle_no = g('vehicle_no').replace(/[\s-]/g, '').toUpperCase();
    o.status = 'active';
    if (why.length) bad.push({ line: idx + 2, name: o.holder_name, why: why.join(', ') }); else good.push(o);
  });
  const m = modal(`<h2 style="margin-top:0">Import check</h2>
    <p><b>${good.length}</b> policies ready to import.${bad.length ? ` <b style="color:var(--bad)">${bad.length}</b> lines have errors and will be skipped:` : ''}</p>
    ${bad.length ? `<div class="scrollx" style="max-height:180px;overflow:auto"><table class="t"><tr><th>Line</th><th>Name</th><th>Error</th></tr>${bad.slice(0, 50).map((b) => `<tr><td>${b.line}</td><td>${esc(b.name)}</td><td>${esc(b.why)}</td></tr>`).join('')}</table></div>` : ''}
    <p class="small muted">Columns found: ${Object.keys(map).length}. Dates must be in dd/mm/yyyy or yyyy-mm-dd format.</p>
    <div class="row" style="justify-content:flex-end"><button class="btn" data-close>Cancel</button><button class="btn primary" id="go" ${good.length ? '' : 'disabled'}>Import ${good.length}</button></div>`);
  $('#go', m.el).onclick = async (e) => {
    const btn = e.target; busy(btn, true, 'Importing…');
    try { const out = await api.bulkInsert(good, (n) => (btn.textContent = `${n}/${good.length}…`)); out.forEach(upsertLocal); m.close(); toast(`${out.length} policies imported`); go('#/policies'); }
    catch (ex) { busy(btn, false); toast(api.friendly(ex), 5000); }
  };
}

// ---------- Privacy and disclaimer ----------
function viewPrivacy(v) {
  const seller = C.SELLER_NAME || 'PolicyDesk Support';
  v.innerHTML = `<div class="doc card"><h1>Privacy</h1><p class="small muted">How PolicyDesk handles the data you keep in it.</p>
  <h2>Where your data is stored</h2>
  <p>You choose this when you first open PolicyDesk, and you can see your choice in Settings under "Data location".</p>
  <ul><li><b>This device only:</b> policies, claims, notes and documents are saved in this browser on this device. Nothing is sent anywhere.</li>
  <li><b>My Google Drive:</b> the data is saved on this device and in a "PolicyDesk" folder in your own Google Drive. PolicyDesk only asks for access to the files it creates.</li>
  <li><b>My own cloud:</b> the data is saved in your agency's own Supabase project, under your login. Each agent sees only their own records.</li></ul>
  <p>${esc(seller)}, who provides PolicyDesk, has no server that receives your policies, customers, claims or documents, and cannot see them.</p>
  <h2>Reading documents</h2>
  <p>When you add a policy document, the details are read inside your browser. The document is not uploaded anywhere to be read. To read photos and scanned files, PolicyDesk downloads a text-reading library (Tesseract) from a public code server (jsDelivr) the first time. Only the library is downloaded; your document is not sent.</p>
  <h2>WhatsApp, calls and email</h2>
  <p>When you tap WhatsApp, Call or Email, PolicyDesk opens that app with the customer's number and the message filled in. Nothing is sent until you press Send there.</p>
  <h2>License</h2>
  <p>Your license code is checked inside the app. When you tap "Get license", WhatsApp opens with your name and mobile number in the message, and you decide whether to send it.</p>
  <h2>Your customers' data</h2>
  <p>You are responsible for collecting your customers' details lawfully, keeping them safe and having their consent before you message them. Use an app PIN and keep backups if you use "This device only".</p>
  <h2>Removing data</h2>
  <p>You can download a backup at any time from Settings. "Remove PolicyDesk from this device" deletes the data on this device. Data in your Google Drive or your own cloud stays there until you delete it.</p>
  <h2>Contact</h2><p>${C.SELLER_WHATSAPP ? `For questions, message ${esc(seller)} on WhatsApp at +91 ${esc(C.SELLER_WHATSAPP)}.` : `For questions, contact ${esc(seller)}.`}</p></div>`;
}
function viewDisclaimer(v) {
  v.innerHTML = `<div class="doc card"><h1>Disclaimer</h1>
  <ul><li>PolicyDesk is a record-keeping and reminder tool for insurance agents. It is not an insurance company, broker or advisor, and it does not sell, issue or service insurance.</li>
  <li>PolicyDesk is not connected to IRDAI or to any insurance company. Company names appear only so that you can record which insurer a policy or claim belongs to.</li>
  <li>Details filled in automatically from documents can be wrong or incomplete. Always check them against the original policy document before you save or rely on them.</li>
  <li>Renewal dates, premiums, commission and claim status in PolicyDesk are your own records. They are not fetched from insurers and may differ from the insurer's records.</li>
  <li>You are responsible for the messages you send to customers and for following the rules that apply to you as an insurance agent.</li>
  <li>In "This device only" mode, data can be lost if the device is lost or the browser data is cleared. Keep regular backups.</li>
  <li>PolicyDesk is provided as it is. ${esc(C.SELLER_NAME || 'PolicyDesk Support')} is not liable for losses caused by missed reminders, wrong entries or data loss.</li></ul></div>`;
}

// ---------- Install ----------
async function doInstall() {
  if (!S.installEvt) return installHelp();
  S.installEvt.prompt();
  const r = await S.installEvt.userChoice.catch(() => null);
  if (r && r.outcome === 'accepted') { S.installEvt = null; $$('[data-install]').forEach((b) => (b.hidden = true)); }
}
function installHelp() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  modal(`<h2 style="margin-top:0">How to install PolicyDesk</h2>
   ${ios ? '' : ''}<p><b>Android phone (Chrome):</b> top ⋮ menu → <b>Install app</b> / <b>Add to Home screen</b> → Install.</p>
   <p><b>iPhone (Safari):</b> Share ⬆️ button at the bottom → <b>Add to Home Screen</b> → Add.</p>
   <p><b>Laptop / desktop (Chrome or Edge):</b> install ⊕ icon at the right of the address bar → <b>Install</b>. The app appears in the Start menu and on the desktop.</p>
   <p class="small muted">After installing, PolicyDesk opens in its own window straight from the icon. With Google Drive or your own cloud, you see the same data on phone and laptop.</p>
   <div class="row" style="justify-content:flex-end"><button class="btn primary" data-close>OK</button></div>`);
}

boot();
