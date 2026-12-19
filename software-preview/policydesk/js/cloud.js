// "Own cloud" mode: the client's OWN Supabase project (URL + key entered by the client).
const BUCKET = 'policy-docs';
const FIELDS = ['holder_name', 'mobile', 'email', 'dob', 'city', 'address', 'policy_no', 'policy_type', 'insurer', 'plan_name', 'vehicle_no',
  'sum_insured', 'premium', 'payment_mode', 'start_date', 'end_date', 'nominee', 'notes', 'status', 'followup_date', 'renewed_from', 'doc_path',
  'commission_rate', 'commission_amount', 'commission_status', 'commission_received_on'];
const PROFILE = ['full_name', 'agency_name', 'phone', 'city', 'licence_code', 'renewal_window', 'wa_renewal_tpl', 'wa_expired_tpl', 'wa_birthday_tpl', 'license_code'];

export let sb = null; let uid = null;
export function init(url, key) {
  sb = window.supabase.createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'pd-auth' } });
  return sb;
}
export function setUser(id) { uid = id; }
const pick = (o, keys) => { const r = {}; for (const k of keys) if (k in o) r[k] = o[k] === '' ? null : o[k]; return r; };
const must = ({ data, error }) => { if (error) throw error; return data; };

// test that the URL/key work and the tables exist
export async function probe(url, key) {
  const c = window.supabase.createClient(url, key, { auth: { persistSession: false } });
  const { error } = await c.from('policies').select('id').limit(1);
  if (error && !/JWT|permission|row-level/i.test(error.message)) throw new Error(/relation|does not exist|schema cache/i.test(error.message) ? 'PolicyDesk tables were not found in the database. Run schema.sql first.' : error.message);
}

export async function getSession() { const { data } = await sb.auth.getSession(); return data.session; }
export const onAuth = (cb) => sb.auth.onAuthStateChange(cb);
export async function signIn(email, password) { return must(await sb.auth.signInWithPassword({ email, password })); }
export async function signUp(email, password, meta) { return must(await sb.auth.signUp({ email, password, options: { data: meta, emailRedirectTo: location.origin + location.pathname } })); }
export async function signOut() { await sb.auth.signOut(); }
export async function sendReset(email) { must(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname + '#/reset' })); }
export async function setPassword(password) { must(await sb.auth.updateUser({ password })); }

export async function getProfile() { return must(await sb.from('agents').select('*').eq('id', uid).single()); }
export async function saveProfile(f) { return must(await sb.from('agents').update(pick(f, PROFILE)).eq('id', uid).select().single()); }
export async function listPolicies() { return must(await sb.from('policies').select('*').order('end_date', { ascending: true, nullsFirst: false })); }
export async function createPolicy(o) { return must(await sb.from('policies').insert(pick(o, FIELDS)).select().single()); }
export async function updatePolicy(id, o) { return must(await sb.from('policies').update(pick(o, FIELDS)).eq('id', id).select().single()); }
export async function deletePolicy(p) {
  must(await sb.from('policies').delete().eq('id', p.id));
  if (p.doc_path) await sb.storage.from(BUCKET).remove([p.doc_path]).catch(() => {});
}
export async function bulkInsert(rows, onProgress) {
  const out = [];
  for (let i = 0; i < rows.length; i += 200) {
    out.push(...must(await sb.from('policies').insert(rows.slice(i, i + 200).map((r) => pick(r, FIELDS))).select()));
    onProgress && onProgress(out.length);
  }
  return out;
}
export async function listFollowups(pid) { return must(await sb.from('followups').select('*').eq('policy_id', pid).order('created_at', { ascending: false })); }
export async function addFollowup(pid, note, next) {
  const f = must(await sb.from('followups').insert({ policy_id: pid, note, next_date: next || null }).select().single());
  await updatePolicy(pid, { followup_date: next || null });
  return f;
}
export async function uploadDoc(file) {
  const path = `${uid}/${crypto.randomUUID()}-${file.name.replace(/[^\w.\-]+/g, '_').slice(-60)}`;
  must(await sb.storage.from(BUCKET).upload(path, await file.arrayBuffer(), { contentType: file.type || 'application/octet-stream', upsert: false }));
  return path;
}
export async function docUrl(path) { return must(await sb.storage.from(BUCKET).createSignedUrl(path, 600)).signedUrl; }
export async function removeDoc(path) { if (path) await sb.storage.from(BUCKET).remove([path]); }
