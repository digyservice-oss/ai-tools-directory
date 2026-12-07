// Scans all of GitHub for new, fast-rising AI repos and makes a QR code for each.
// Rules: topic in TOPICS, created in the last DAYS days, and either
// MIN_STARS+ stars or growing at VIRAL_PER_DAY+ stars per day.
// Output: data/github-qr.json and public/qr/<owner>__<repo>.svg
// Run: GITHUB_TOKEN=... node scripts/scan-github.mjs
import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const TOPICS = ['ai', 'llm', 'agents', 'chatgpt', 'machine-learning'];
const DAYS = 30, MIN_STARS = 100, VIRAL_PER_DAY = 15, VIRAL_FLOOR = 30, MAX_REPOS = 100;

const token = process.env.GITHUB_TOKEN;
const since = new Date(Date.now() - DAYS * 864e5).toISOString().slice(0, 10);
const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'ai-tools-directory-scanner', ...(token ? { Authorization: `Bearer ${token}` } : {}) };

async function search(q, page) {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=100&page=${page}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers });
    if (res.ok) return (await res.json()).items || [];
    if (res.status === 403 || res.status === 429) { await new Promise(r => setTimeout(r, 15000)); continue; }
    throw new Error(`GitHub search failed ${res.status}: ${await res.text()}`);
  }
  return [];
}

const found = new Map();
for (const topic of TOPICS) {
  // stars:>=VIRAL_FLOOR catches young repos that are growing fast but are still under MIN_STARS.
  const q = `topic:${topic} created:>=${since} stars:>=${VIRAL_FLOOR} fork:false archived:false`;
  for (let page = 1; page <= 3; page++) {
    const items = await search(q, page);
    for (const r of items) found.set(r.full_name.toLowerCase(), r);
    if (items.length < 100) break;
  }
}

const now = Date.now();
const repos = [...found.values()].map(r => {
  const ageDays = Math.max((now - Date.parse(r.created_at)) / 864e5, 1);
  const perDay = Math.round((r.stargazers_count / ageDays) * 10) / 10;
  return {
    full_name: r.full_name, name: r.name, owner: r.owner.login, avatar: `${r.owner.avatar_url}${r.owner.avatar_url.includes('?') ? '' : '?v=4'}`,
    url: r.html_url, description: (r.description || '').slice(0, 220), language: r.language,
    topics: r.topics || [], stars: r.stargazers_count, stars_per_day: perDay,
    created_at: r.created_at, viral: perDay >= VIRAL_PER_DAY,
    qr: `${r.full_name.replace('/', '__').replace(/[^A-Za-z0-9._-]/g, '_')}.svg`,
  };
}).filter(r => r.stars >= MIN_STARS || r.viral)
  .sort((a, b) => b.stars_per_day - a.stars_per_day)
  .slice(0, MAX_REPOS);

const qrDir = path.join(ROOT, 'public', 'qr');
fs.mkdirSync(qrDir, { recursive: true });
const keep = new Set(repos.map(r => r.qr));
let made = 0;
for (const r of repos) {
  const file = path.join(qrDir, r.qr);
  if (fs.existsSync(file)) continue; // QR for a repo URL never changes
  const svg = await QRCode.toString(r.url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: { dark: '#111827', light: '#ffffff' } });
  // Label the QR with the repo name so a saved/printed QR is self-describing.
  const labelled = svg.replace(/<svg([^>]*)viewBox="0 0 (\d+) (\d+)"([^>]*)>/, (m, a, w, h, b) => {
    const H = Number(h) + 6;
    return `<svg${a}viewBox="0 0 ${w} ${H}"${b}><rect width="${w}" height="${H}" fill="#fff"/>`;
  }).replace('</svg>', `<text x="50%" y="${'__Y__'}" font-family="Arial,sans-serif" font-size="${Math.min(2.2, 60 / Math.max(r.full_name.length, 1)).toFixed(2)}" text-anchor="middle" fill="#111827">${r.full_name.replace(/[<&>]/g, '')}</text></svg>`);
  const vb = labelled.match(/viewBox="0 0 \d+ (\d+)"/);
  fs.writeFileSync(file, labelled.replace('__Y__', vb ? String(Number(vb[1]) - 2.5) : '95%'));
  made++;
}
// Drop QR files for repos that aged out of the 30-day window.
for (const f of fs.readdirSync(qrDir)) if (f.endsWith('.svg') && !keep.has(f)) fs.unlinkSync(path.join(qrDir, f));

fs.writeFileSync(path.join(ROOT, 'data', 'github-qr.json'), JSON.stringify({ updated: new Date().toISOString(), rules: { topics: TOPICS, days: DAYS, min_stars: MIN_STARS, viral_stars_per_day: VIRAL_PER_DAY }, repos }, null, 2) + '\n');
console.log(`Scanned ${found.size} candidates, kept ${repos.length}, new QR codes: ${made}`);
