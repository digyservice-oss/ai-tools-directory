// GitHub Hub: watches the accounts in site.config.json > githubHub.watch (and extraRepos).
// Whenever a repo is created or something new is pushed or released, it makes:
//   public/hub/qr/<repo-name>.png   QR code of the repo link, named after the repo, label printed under it
//   public/hub/qr/<repo-name>.svg   same QR as a vector (print quality)
//   public/hub/cards/<repo-name>.png  1200x630 share image with name, description, link and QR
// and lists everything in data/github-uploads.json, which the site shows at /github/uploads/.
// Only public repos are listed. Run: GITHUB_TOKEN=... node scripts/scan-uploads.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { labelledQrSvg, svgToPng, shareCardSvg } from './lib/qr.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const cfg = read('site.config.json');
const hub = { watch: [], extraRepos: [], includeForks: false, maxRepos: 60, newDays: 7, ...(cfg.githubHub || {}) };
const OUT = path.join(ROOT, 'data', 'github-uploads.json');
const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { repos: [] };
const prevBy = Object.fromEntries((prev.repos || []).map(r => [r.full_name.toLowerCase(), r]));

const token = process.env.GITHUB_TOKEN;
const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'tools-hub-uploads', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
async function gh(p, { allow404 = false } = {}) {
  for (let i = 0; i < 3; i++) {
    const res = await fetch(`https://api.github.com/${p}`, { headers });
    if (res.ok) return res.json();
    if (res.status === 404 && allow404) return null;
    if (res.status === 403 || res.status === 429) { await new Promise(r => setTimeout(r, 10000)); continue; }
    throw new Error(`GitHub ${p} failed ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  return null;
}

const found = new Map();
for (const owner of hub.watch.filter(Boolean)) {
  for (let page = 1; page <= 3; page++) {
    const list = await gh(`users/${encodeURIComponent(owner)}/repos?type=owner&sort=pushed&per_page=100&page=${page}`, { allow404: true });
    if (!list) { console.warn(`Account not found: ${owner}`); break; }
    for (const r of list) found.set(r.full_name.toLowerCase(), r);
    if (list.length < 100) break;
  }
}
for (const full of hub.extraRepos.filter(Boolean)) {
  const r = await gh(`repos/${full}`, { allow404: true });
  if (r) found.set(r.full_name.toLowerCase(), r); else console.warn(`Repo not found: ${full}`);
}

const picked = [...found.values()]
  .filter(r => !r.private && !r.archived && (hub.includeForks || !r.fork))
  .sort((a, b) => Date.parse(b.pushed_at) - Date.parse(a.pushed_at))
  .slice(0, hub.maxRepos);

// File name = the repository name. Only if two watched accounts have a repo with the same name
// does the owner get added in front, so files never overwrite each other.
const nameCount = {};
for (const r of picked) nameCount[r.name.toLowerCase()] = (nameCount[r.name.toLowerCase()] || 0) + 1;
const safe = s => s.replace(/[^A-Za-z0-9._-]/g, '_');
const keyOf = r => safe(nameCount[r.name.toLowerCase()] > 1 ? `${r.owner.login}__${r.name}` : r.name);

const qrDir = path.join(ROOT, 'public', 'hub', 'qr'), cardDir = path.join(ROOT, 'public', 'hub', 'cards');
fs.mkdirSync(qrDir, { recursive: true }); fs.mkdirSync(cardDir, { recursive: true });
const theme = cfg.theme?.dark || cfg.theme || {};
const now = Date.now();
let made = 0;
const repos = [];
for (const r of picked) {
  const key = keyOf(r);
  const release = await gh(`repos/${r.full_name}/releases/latest`, { allow404: true });
  const pagesUrl = r.has_pages ? (r.name.toLowerCase() === `${r.owner.login.toLowerCase()}.github.io` ? `https://${r.owner.login.toLowerCase()}.github.io/` : `https://${r.owner.login.toLowerCase()}.github.io/${r.name}/`) : '';
  const liveUrl = /^https?:\/\//.test(r.homepage || '') ? r.homepage : pagesUrl;
  const item = {
    full_name: r.full_name, name: r.name, owner: r.owner.login, avatar: r.owner.avatar_url,
    url: r.html_url, live_url: liveUrl || '', description: (r.description || '').slice(0, 220),
    language: r.language, stars: r.stargazers_count, topics: r.topics || [],
    created_at: r.created_at, pushed_at: r.pushed_at,
    release: release ? { tag: release.tag_name, name: release.name || release.tag_name, url: release.html_url, published_at: release.published_at } : null,
    first_seen: prevBy[r.full_name.toLowerCase()]?.first_seen || new Date().toISOString(),
    qr_png: `${key}.png`, qr_svg: `${key}.svg`, card: `${key}.png`,
  };
  item.is_new = (now - Date.parse(item.pushed_at)) / 864e5 <= hub.newDays;
  item.sig = crypto.createHash('sha1').update(JSON.stringify([item.url, item.name, item.description, item.pushed_at, item.release?.tag, item.live_url, item.language, cfg.name, theme])).digest('hex').slice(0, 12);

  const files = [path.join(qrDir, item.qr_png), path.join(qrDir, item.qr_svg), path.join(cardDir, item.card)];
  if (prevBy[r.full_name.toLowerCase()]?.sig !== item.sig || !files.every(f => fs.existsSync(f))) {
    const qrSvg = await labelledQrSvg(item.url, item.name);
    fs.writeFileSync(files[1], qrSvg);
    fs.writeFileSync(files[0], svgToPng(qrSvg, 800));
    const kicker = item.release && (now - Date.parse(item.release.published_at)) / 864e5 <= hub.newDays ? `NEW RELEASE ${item.release.tag}` : item.is_new ? 'NEW UPLOAD' : 'ON GITHUB';
    const card = await shareCardSvg({
      kicker, title: item.name, owner: item.owner, description: item.description, link: item.url, siteName: cfg.name, theme,
      meta: [item.language, item.stars ? `${item.stars} stars` : '', `updated ${item.pushed_at.slice(0, 10)}`],
    });
    fs.writeFileSync(files[2], svgToPng(card, 1200));
    made++;
  }
  repos.push(item);
}

// Remove images for repos that are no longer listed (deleted, made private, or past maxRepos).
const keepQr = new Set(repos.flatMap(r => [r.qr_png, r.qr_svg])), keepCard = new Set(repos.map(r => r.card));
for (const f of fs.readdirSync(qrDir)) if (!keepQr.has(f) && f !== '.gitkeep') fs.unlinkSync(path.join(qrDir, f));
for (const f of fs.readdirSync(cardDir)) if (!keepCard.has(f) && f !== '.gitkeep') fs.unlinkSync(path.join(cardDir, f));

const changed = JSON.stringify(repos.map(r => r.sig)) !== JSON.stringify((prev.repos || []).map(r => r.sig));
fs.writeFileSync(OUT, JSON.stringify({ updated: changed || !prev.updated ? new Date().toISOString() : prev.updated, watch: hub.watch, extraRepos: hub.extraRepos, repos }, null, 2) + '\n');
console.log(`Watched ${hub.watch.join(', ') || '(none)'}: ${repos.length} public repos listed, ${made} new or updated QR codes and cards`);
