// One door to the data, whichever place the client chose:
//   local = only this device, drive = this device + client's Google Drive, cloud = client's own Supabase
import * as L from './local.js';
import * as D from './drive.js';
import * as CL from './cloud.js';
import * as LIC from './license.js';

const MK = 'pd-mode', CK = 'pd-cloud';
export const mode = () => localStorage.getItem(MK);
export const driveAvailable = D.available;
export const drive = D;
export const cloud = CL;
export function setMode(m) { localStorage.setItem(MK, m); }
export function cloudConfig() { try { return JSON.parse(localStorage.getItem(CK) || 'null') || (window.PD_CONFIG?.CLOUD_URL ? { url: window.PD_CONFIG.CLOUD_URL, key: window.PD_CONFIG.CLOUD_KEY } : null); } catch { return null; } }
export async function connectCloud(url, key) {
  url = url.trim().replace(/\/+$/, ''); key = key.trim();
  if (!/^https?:\/\/[^ ]+$/.test(url) || key.length < 20) throw new Error('Enter a valid Supabase Project URL and anon key.');
  await CL.probe(url, key);
  localStorage.setItem(CK, JSON.stringify({ url, key })); setMode('cloud'); CL.init(url, key);
}
export function initCloud() { const c = cloudConfig(); if (c) CL.init(c.url, c.key); return !!c; }
export const isCloud = () => mode() === 'cloud';

export function friendly(err) {
  if (!err) return 'Something went wrong.';
  const m = err.message || String(err);
  if (!navigator.onLine || /Failed to fetch|NetworkError|Load failed/i.test(m)) return 'No internet connection. Please connect and try again.';
  if (err.code === '42501' || /row-level security|permission denied/i.test(m)) return 'This action is not allowed.';
  if (/Invalid login credentials/i.test(m)) return 'Incorrect email or password.';
  if (/already registered|already exists/i.test(m)) return 'An account with this email already exists. Please log in.';
  if (/at least 6/i.test(m)) return 'Password must be at least 6 characters.';
  if (/mobile_check/i.test(m)) return 'Mobile number must be 10 digits, starting with 6, 7, 8 or 9.';
  if (/exceeded the maximum allowed size|too large/i.test(m)) return 'The file is larger than 5 MB.';
  if (/QuotaExceeded/i.test(m)) return 'This device is out of storage space.';
  return m;
}

// ---------- sync (Drive) ----------
let syncT = null;
export const syncState = { status: 'idle', at: null, error: null };
function emit() { window.dispatchEvent(new CustomEvent('pd-sync', { detail: { ...syncState } })); }
export function scheduleSync(ms = 1500) {
  if (mode() !== 'drive') return;
  clearTimeout(syncT); syncT = setTimeout(() => syncNow().catch(() => {}), ms);
}
export async function syncNow() {
  if (mode() !== 'drive') return { changed: false };
  syncState.status = 'syncing'; emit();
  try {
    const r = await D.sync(); syncState.status = 'ok'; syncState.at = new Date().toISOString(); syncState.error = null; emit(); return r;
  } catch (e) {
    syncState.status = e.needAuth ? 'needauth' : 'error'; syncState.error = friendly(e); emit(); throw e;
  }
}
const after = (x) => { scheduleSync(); return x; };

// ---------- cloud offline cache ----------
let uid = null;
const ck = () => `pd-cache-${uid}`;
export function setUser(id) { uid = id; CL.setUser(id); }
function saveCache(o) { try { localStorage.setItem(ck(), JSON.stringify({ at: Date.now(), ...o })); } catch { /* full */ } }
function readCache() { try { return JSON.parse(localStorage.getItem(ck()) || 'null'); } catch { return null; } }

// ---------- profile + license ----------
async function withPlan(prof) {
  const first = isCloud() ? (prof.created_at || '').slice(0, 10) || null : await L.firstRun();
  const today = window.__PD_TODAY || new Date().toISOString().slice(0, 10);
  return { ...prof, ...(await LIC.state(prof.license_code, first, today)) };
}
export const checkLicense = LIC.check;

export async function loadAll() {
  if (isCloud()) {
    try {
      const [policies, prof] = await Promise.all([CL.listPolicies(), CL.getProfile()]);
      saveCache({ policies, profile: prof });
      return { policies, profile: await withPlan(prof), offline: false };
    } catch (e) {
      const c = readCache();
      if (c && (!navigator.onLine || /fetch|network|load failed/i.test(e.message || ''))) return { policies: c.policies, profile: await withPlan(c.profile), offline: true, cachedAt: c.at };
      throw e;
    }
  }
  await L.firstRun();
  return { policies: await L.listPolicies(), profile: await withPlan(await L.getProfile()), offline: false };
}
export async function updateProfile(f) {
  const p = isCloud() ? await CL.saveProfile(f) : after(await L.saveProfile(f));
  return withPlan(p);
}

// ---------- policies ----------
const B = () => (isCloud() ? CL : L);
export const createPolicy = async (o) => after(await B().createPolicy(o));
export const updatePolicy = async (id, o) => after(await B().updatePolicy(id, o));
export const bulkInsert = async (rows, cb) => after(await B().bulkInsert(rows, cb));
export const listFollowups = (pid) => B().listFollowups(pid);
export const addFollowup = async (pid, n, d) => after(await B().addFollowup(pid, n, d));
export async function deletePolicy(p) {
  if (isCloud()) return CL.deletePolicy(p);
  await L.deletePolicy(p); if (p.doc_path) await L.removeDoc(p.doc_path); scheduleSync();
}

// ---------- claims ----------
export async function listClaims() {
  if (!isCloud()) return L.listClaims();
  try { const c = await CL.listClaims(); try { localStorage.setItem(ck() + '-claims', JSON.stringify(c)); } catch { /* full */ } return c; }
  catch (e) { if (e.noTable) throw e; const c = JSON.parse(localStorage.getItem(ck() + '-claims') || 'null'); if (c) return c; throw e; }
}
export const createClaim = async (o) => after(await B().createClaim(o));
export const updateClaim = async (id, o) => after(await B().updateClaim(id, o));
export const deleteClaim = async (id) => after(await B().deleteClaim(id));

// ---------- policy copies ----------
export async function uploadDoc(file) {
  if (file.size > 10 * 1024 * 1024) throw new Error('The file is larger than 10 MB.');
  if (isCloud()) return CL.uploadDoc(file);
  return after(await L.saveDocBlob(file));
}
export async function docUrl(ref) {
  if (isCloud()) return CL.docUrl(ref);
  const d = await L.getDoc(ref);
  if (!d || d.deleted) throw new Error('Policy copy not found.');
  if (d.blob) return URL.createObjectURL(d.blob);
  if (d.remote && mode() === 'drive') { const blob = await D.fetchDoc(d.remote); await L.putDoc({ ...d, blob }); return URL.createObjectURL(blob); }
  throw new Error('This copy is on another device. It will appear after Google Drive syncs.');
}
export async function removeDoc(ref) { if (!ref) return; if (isCloud()) return CL.removeDoc(ref); await L.removeDoc(ref); scheduleSync(); }

// ---------- backup / restore ----------
const toDataURL = (blob) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
export async function backup() {
  if (isCloud()) return { app: 'PolicyDesk', version: 2, saved_at: new Date().toISOString(), from: 'cloud', profile: await CL.getProfile(), policies: await CL.listPolicies(), followups: [], claims: await CL.listClaims().catch(() => []), docs: [] };
  const s = await L.snapshot(); let size = 0;
  for (const d of s.docs) {
    const full = await L.getDoc(d.id);
    if (full?.blob && size + full.blob.size < 40 * 1024 * 1024) { d.data = await toDataURL(full.blob); size += full.blob.size; }
  }
  return s;
}
export async function restore(json) {
  if (!json || json.app !== 'PolicyDesk') throw new Error('This is not a PolicyDesk backup file.');
  if (isCloud()) {
    const have = new Set((await CL.listPolicies()).map((p) => p.id));
    const rows = (json.policies || []).filter((p) => !p.deleted && !have.has(p.id)).map(({ id, agent_id, doc_path, renewed_from, ...r }) => r);
    const added = (await CL.bulkInsert(rows)).length;
    const haveC = new Set((await CL.listClaims().catch(() => [])).map((c) => c.id));
    for (const c of (json.claims || []).filter((x) => !x.deleted && !haveC.has(x.id))) { const { id, agent_id, policy_id, created_at, updated_at, ...r } = c; await CL.createClaim(r).catch(() => {}); }
    return { added };
  }
  const before = (await L.listPolicies()).length;
  await L.merge(json);
  for (const d of json.docs || []) if (d.data) { const blob = await (await fetch(d.data)).blob(); const cur = await L.getDoc(d.id); await L.putDoc({ ...(cur || d), data: undefined, blob }); }
  scheduleSync();
  return { added: (await L.listPolicies()).length - before };
}
export async function resetDevice() { localStorage.removeItem(MK); localStorage.removeItem(CK); localStorage.removeItem('pd-gtoken'); localStorage.removeItem('pd-pin'); await L.wipe(); }
