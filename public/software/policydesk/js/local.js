// Data kept on this device (IndexedDB). Used by "This device only" and "Google Drive" modes.
// Every record keeps updated_at, and deletes are kept as markers so Drive sync can merge devices.
const DB = 'policydesk', VER = 2;
let dbp;
function open() {
  if (!dbp) dbp = new Promise((ok, no) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const [n, k] of [['policies', 'id'], ['followups', 'id'], ['docs', 'id'], ['meta', 'k'], ['claims', 'id']]) if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: k });
    };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const d = await open();
  return new Promise((ok, no) => {
    const t = d.transaction(store, mode); const s = t.objectStore(store);
    let out; const r = fn(s); if (r) r.onsuccess = () => (out = r.result);
    t.oncomplete = () => ok(out); t.onerror = () => no(t.error); t.onabort = () => no(t.error);
  });
}
const all = (store) => tx(store, 'readonly', (s) => s.getAll());
const put = (store, v) => tx(store, 'readwrite', (s) => s.put(v));
const get = (store, k) => tx(store, 'readonly', (s) => s.get(k));
const del = (store, k) => tx(store, 'readwrite', (s) => s.delete(k));
const now = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();

export async function getMeta(k, def = null) { const r = await get('meta', k); return r ? r.v : def; }
export async function setMeta(k, v) { await put('meta', { k, v }); }

export async function getProfile() {
  return (await getMeta('profile')) || {};
}
export async function saveProfile(fields) {
  const p = { ...(await getProfile()), ...fields, updated_at: now() };
  await setMeta('profile', p); return p;
}
export async function firstRun() {
  let f = await getMeta('first_run');
  if (!f) { f = new Date().toISOString().slice(0, 10); await setMeta('first_run', f); }
  return f;
}

export async function listPolicies(withDeleted = false) {
  const r = await all('policies'); return withDeleted ? r : r.filter((p) => !p.deleted);
}
export async function createPolicy(obj) {
  const p = { status: 'active', payment_mode: 'Yearly', policy_type: 'Health', ...obj, id: uuid(), created_at: now(), updated_at: now() };
  await put('policies', p); return p;
}
export async function updatePolicy(id, obj) {
  const p = await get('policies', id); if (!p || p.deleted) throw new Error('Policy not found.');
  const n = { ...p, ...obj, id, updated_at: now() }; await put('policies', n); return n;
}
export async function deletePolicy(p) {
  await put('policies', { id: p.id, deleted: true, updated_at: now() });
  const fs = (await all('followups')).filter((f) => f.policy_id === p.id);
  for (const f of fs) await put('followups', { id: f.id, policy_id: p.id, deleted: true, updated_at: now() });
}
export async function bulkInsert(rows, onProgress) {
  const out = [];
  for (const r of rows) { out.push(await createPolicy(r)); if (out.length % 50 === 0 && onProgress) onProgress(out.length); }
  onProgress && onProgress(out.length); return out;
}
export async function listFollowups(policyId) {
  return (await all('followups')).filter((f) => f.policy_id === policyId && !f.deleted).sort((a, b) => b.created_at.localeCompare(a.created_at));
}
export async function addFollowup(policyId, note, nextDate) {
  const f = { id: uuid(), policy_id: policyId, note, next_date: nextDate || null, created_at: now(), updated_at: now() };
  await put('followups', f);
  await updatePolicy(policyId, { followup_date: nextDate || null });
  return f;
}

// Policy copies: blob stored here; Drive mode also keeps a copy in Drive
export async function saveDocBlob(file, remote = null) {
  const id = uuid();
  await put('docs', { id, name: file.name, type: file.type, blob: file, remote, updated_at: now() });
  return id;
}
export const getDoc = (id) => get('docs', id);
export const putDoc = (d) => put('docs', d);
export const allDocs = () => all('docs');
export async function removeDoc(id) { const d = await get('docs', id); if (d) await put('docs', { id, deleted: true, remote: d.remote, updated_at: now() }); }

// ---------- claims ----------
export async function listClaims(withDeleted = false) { const r = await all('claims'); return withDeleted ? r : r.filter((c) => !c.deleted); }
export async function createClaim(obj) { const c = { status: 'pending', claim_type: 'cashless', ...obj, id: uuid(), created_at: now(), updated_at: now() }; await put('claims', c); return c; }
export async function updateClaim(id, obj) {
  const c = await get('claims', id); if (!c || c.deleted) throw new Error('Claim not found.');
  const n = { ...c, ...obj, id, updated_at: now() }; await put('claims', n); return n;
}
export async function deleteClaim(id) { await put('claims', { id, deleted: true, updated_at: now() }); }

// ---------- whole-data export / merge (backup file and Drive sync) ----------
export async function snapshot() {
  return {
    app: 'PolicyDesk', version: 2, saved_at: now(),
    first_run: await getMeta('first_run'), profile: await getProfile(),
    policies: await listPolicies(true), followups: await all('followups'), claims: await all('claims'),
    docs: (await allDocs()).map(({ blob, ...d }) => d) // file bytes travel separately
  };
}
const newer = (a, b) => !a || (b && (b.updated_at || '') > (a.updated_at || ''));
// Merge another copy (Drive file or backup) into this device. Returns true if anything changed here.
export async function merge(remote) {
  if (!remote || remote.app !== 'PolicyDesk') throw new Error('This is not a PolicyDesk file.');
  let changed = false;
  for (const [store, list] of [['policies', remote.policies], ['followups', remote.followups], ['claims', remote.claims]]) {
    const mine = new Map((await all(store)).map((r) => [r.id, r]));
    for (const r of list || []) if (newer(mine.get(r.id), r)) { await put(store, r); changed = true; }
  }
  const myDocs = new Map((await allDocs()).map((d) => [d.id, d]));
  for (const d of remote.docs || []) {
    const m = myDocs.get(d.id);
    if (!m) { await put('docs', { ...d, blob: null }); changed = true; }
    else if (newer(m, d)) { await put('docs', { ...m, ...d, blob: d.deleted ? null : m.blob }); changed = true; }
  }
  const lp = await getProfile();
  if (remote.profile && newer(lp, remote.profile)) { await setMeta('profile', remote.profile); changed = true; }
  const fr = await getMeta('first_run');
  if (remote.first_run && (!fr || remote.first_run < fr)) { await setMeta('first_run', remote.first_run); changed = true; }
  return changed;
}
export async function wipe() {
  const d = await open(); d.close(); dbp = null;
  await new Promise((ok) => { const r = indexedDB.deleteDatabase(DB); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
}
