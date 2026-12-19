// License codes: made by the seller with tools/license-maker.html, checked here with the public key.
// Code format: <base64url JSON payload>.<base64url ECDSA P-256 signature>
const C = window.PD_CONFIG || {};
export const TRIAL_DAYS = 7;
const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));

let keyP = null;
function key() {
  if (!keyP) {
    const jwk = C.LICENSE_PUBLIC_KEY;
    keyP = jwk ? crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']) : Promise.resolve(null);
  }
  return keyP;
}
// Returns { ok, name, phone, plan, until } or { ok:false, why }
export async function check(code) {
  try {
    code = String(code || '').trim().replace(/\s+/g, '');
    const [p, s] = code.split('.'); if (!p || !s) return { ok: false, why: 'The code is incomplete.' };
    const k = await key(); if (!k) return { ok: false, why: 'No license key is set in the app.' };
    const good = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, b64(s), b64(p));
    if (!good) return { ok: false, why: 'This license code is not valid.' };
    const d = JSON.parse(new TextDecoder().decode(b64(p)));
    const plan = d.p || 'yearly';
    return { ok: true, name: d.n || '', phone: d.m || '', plan, until: plan === 'lifetime' ? '9999-12-31' : d.u };
  } catch { return { ok: false, why: 'This license code is not valid.' }; }
}
// Plan state shown in the app: trial from first use, or the license
export async function state(licenseCode, firstRun, today) {
  const trialEnd = addDays(firstRun || today, TRIAL_DAYS);
  if (licenseCode) {
    const r = await check(licenseCode);
    if (r.ok) return { plan: r.plan, valid_until: r.until, licensed_to: r.name };
  }
  return { plan: 'trial', valid_until: trialEnd };
}
function addDays(iso, n) { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
