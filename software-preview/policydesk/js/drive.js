// Google Drive sync: the agent's own Google Drive keeps a copy of all data, so phone and laptop
// (same Google account) see the same policies. Only files this app creates are visible to it (drive.file).
import * as L from './local.js';

const C = window.PD_CONFIG || {};
const API = C.DRIVE_API || 'https://www.googleapis.com/drive/v3';
const UP = C.DRIVE_UPLOAD || 'https://www.googleapis.com/upload/drive/v3';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER = 'PolicyDesk';
const DATAFILE = 'policydesk-data.json';
const TK = 'pd-gtoken';

export const available = () => !!C.GOOGLE_CLIENT_ID;
let tokenClient = null; let pending = null;

function loadGIS() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = ok; s.onerror = () => no(new Error('Could not connect to Google. Please check your internet.'));
    document.head.appendChild(s);
  });
}
function saved() { try { const t = JSON.parse(localStorage.getItem(TK) || 'null'); return t && t.exp > Date.now() + 60000 ? t : null; } catch { return null; } }
export const hasToken = () => !!saved();

// Must be called from a tap/click the first time (Google opens a sign-in window).
export async function connect(prompt = '') {
  await loadGIS();
  const hint = await L.getMeta('drive_email');
  if (!tokenClient) {
    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: C.GOOGLE_CLIENT_ID, scope: SCOPE,
      callback: (r) => {
        const p = pending; pending = null; if (!p) return;
        if (r.error) return p.no(new Error(r.error === 'access_denied' ? 'Google Drive permission was not granted.' : 'Google sign-in did not complete.'));
        localStorage.setItem(TK, JSON.stringify({ t: r.access_token, exp: Date.now() + (r.expires_in || 3600) * 1000 }));
        p.ok(r.access_token);
      },
      error_callback: (e) => { const p = pending; pending = null; p && p.no(new Error(e?.type === 'popup_closed' ? 'The Google window was closed.' : 'Google sign-in did not complete.')); }
    });
  }
  const tok = await new Promise((ok, no) => { pending = { ok, no }; tokenClient.requestAccessToken({ prompt, login_hint: hint || undefined }); });
  if (!hint) {
    try { const me = await gfetch(`${API}/about?fields=user(emailAddress)`); const j = await me.json(); await L.setMeta('drive_email', j.user?.emailAddress || ''); } catch { /* optional */ }
  }
  return tok;
}
export async function disconnect() {
  const t = saved(); localStorage.removeItem(TK);
  if (t && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(t.t, () => {});
  for (const k of ['drive_folder', 'drive_file', 'drive_email', 'last_sync']) await L.setMeta(k, null);
}

async function gfetch(url, opt = {}) {
  const t = saved(); if (!t) { const e = new Error('Please reconnect to Google Drive.'); e.needAuth = true; throw e; }
  const r = await fetch(url, { ...opt, headers: { ...(opt.headers || {}), Authorization: 'Bearer ' + t.t } });
  if (r.status === 401) { localStorage.removeItem(TK); const e = new Error('Please reconnect to Google Drive.'); e.needAuth = true; throw e; }
  if (!r.ok) throw new Error('Google Drive error ' + r.status);
  return r;
}
const q = (s) => encodeURIComponent(s);
async function findOne(query) {
  const r = await gfetch(`${API}/files?q=${q(query + ' and trashed=false')}&fields=${q('files(id,name,modifiedTime)')}&spaces=drive&pageSize=10`);
  const j = await r.json(); return j.files?.[0] || null;
}
async function multipart(meta, body, type, method = 'POST', id = '') {
  const b = 'pd' + Math.random().toString(36).slice(2);
  const pre = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${type}\r\n\r\n`;
  const blob = new Blob([pre, body, `\r\n--${b}--`]);
  const r = await gfetch(`${UP}/files${id ? '/' + id : ''}?uploadType=multipart&fields=id`, { method, headers: { 'Content-Type': `multipart/related; boundary=${b}` }, body: blob });
  return (await r.json()).id;
}
async function folderId() {
  let id = await L.getMeta('drive_folder');
  if (id) return id;
  const f = await findOne(`name='${FOLDER}' and mimeType='application/vnd.google-apps.folder'`);
  if (f) id = f.id;
  else {
    const r = await gfetch(`${API}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: FOLDER, mimeType: 'application/vnd.google-apps.folder' }) });
    id = (await r.json()).id;
  }
  await L.setMeta('drive_folder', id); return id;
}

let running = null;
// Pull Drive copy, merge, push docs + merged copy. Returns { changed } or throws (needAuth when token missing).
export function sync() {
  if (!running) running = doSync().finally(() => { running = null; });
  return running;
}
async function doSync() {
  if (!saved()) { const e = new Error('Please connect to Google Drive.'); e.needAuth = true; throw e; }
  const folder = await folderId();
  let fileId = await L.getMeta('drive_file');
  if (!fileId) { const f = await findOne(`name='${DATAFILE}' and '${folder}' in parents`); fileId = f?.id || null; }
  let changed = false;
  if (fileId) {
    try { const r = await gfetch(`${API}/files/${fileId}?alt=media`); changed = await L.merge(await r.json()); }
    catch (e) { if (e.needAuth) throw e; if (!/404/.test(e.message)) throw e; fileId = null; }
  }
  for (const d of await L.allDocs()) {
    if (!d.deleted && d.blob && !d.remote) {
      const rid = await multipart({ name: d.name || 'policy-copy', parents: [folder] }, d.blob, d.type || 'application/octet-stream');
      await L.putDoc({ ...d, remote: rid });
    } else if (d.deleted && d.remote) {
      await gfetch(`${API}/files/${d.remote}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) }).catch(() => {});
      await L.putDoc({ ...d, remote: null });
    }
  }
  const snap = JSON.stringify(await L.snapshot());
  if (fileId) await gfetch(`${UP}/files/${fileId}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: snap });
  else fileId = await multipart({ name: DATAFILE, parents: [folder], mimeType: 'application/json' }, snap, 'application/json');
  await L.setMeta('drive_file', fileId);
  await L.setMeta('last_sync', new Date().toISOString());
  return { changed };
}
export async function fetchDoc(remoteId) {
  const r = await gfetch(`${API}/files/${remoteId}?alt=media`);
  return r.blob();
}
