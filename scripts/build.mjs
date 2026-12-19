// Static site builder: reads site.config.json + data/*.json and writes HTML to dist/.
// Everything visible (name, logo, colours, fonts, announcement bar, header menu, footer,
// home page text, tools, categories, agent collections, courses) comes from those files,
// which can be edited in the admin panel at /admin/ or directly on GitHub.
// Run: node scripts/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { labelledQrSvg } from './lib/qr.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
// A short fingerprint of each asset, so browsers fetch the new CSS/JS after every change (Hostinger caches them for a day).
const ver = (f) => { try { return crypto.createHash('md5').update(fs.readFileSync(path.join(ROOT, 'public', f))).digest('hex').slice(0, 8); } catch { return '1'; } };
const DIST = path.join(ROOT, 'dist');
const BASE = (process.env.BASE_PATH || '').replace(/\/$/, ''); // e.g. "/ai-tools-directory"
const SITE_URL = (process.env.SITE_URL || '').replace(/\/$/, '');
const read = (f, fallback) => { const p = path.join(ROOT, f); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : fallback; };

const cfg = read('site.config.json');
const cats = read('data/categories.json').categories;
const tools = read('data/tools.json').tools.map((t, i) => ({ ...t, tags: t.tags || [], _i: i }));
const gh = read('data/github-qr.json', { repos: [] });
const repos = gh.repos || [];
const up = read('data/github-uploads.json', { repos: [] });
const uploads = up.repos || [];
const collections = read('data/agent-collections.json', { collections: [] }).collections;
const learn = read('data/learn.json', { items: [] });
const catBySlug = Object.fromEntries(cats.map(c => [c.slug, c]));
const toolBySlug = Object.fromEntries(tools.map(t => [t.slug, t]));
const guideDir = path.join(ROOT, 'data', 'guides');
const guides = fs.existsSync(guideDir) ? fs.readdirSync(guideDir).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(guideDir, f), 'utf8'))).sort((a, b) => (b.date || '').localeCompare(a.date || '')) : [];
const C = cfg.community || {};
const socials = [['whatsapp', 'WhatsApp'], ['telegram', 'Telegram'], ['instagram', 'Instagram'], ['x', 'X'], ['linkedin', 'LinkedIn'], ['youtube', 'YouTube']].filter(([k]) => C[k]);

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const u = p => (/^(https?:|mailto:|#)/.test(p) ? p : `${BASE}${p}`);
const abs = p => `${SITE_URL}${u(p)}`;
const PRICING = { free: 'Free', freemium: 'Freemium', paid: 'Paid' };
const isAgent = t => t.category === 'ai-assistants-agents' || t.tags.includes('agent');
const domain = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const favicon = t => t.logo ? u(t.logo) : `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain(t.url))}&sz=128`;
const paras = s => esc(s).split(/\n\s*\n|\n/).filter(Boolean).map(p => `<p>${p}</p>`).join('');
const S = cfg.sections || {};
const H = cfg.hero || {};
const cssColor = v => (/^[#a-zA-Z0-9(),.%\s-]+$/.test(String(v)) ? v : 'inherit');
const rank = t => (t.featured ? 4 : 0) + (t.popular ? 2 : 0);
const byRank = (a, b) => rank(b) - rank(a) || a.name.localeCompare(b.name);
const byNew = (a, b) => (b.added || '').localeCompare(a.added || '') || b._i - a._i;
const fmt = n => Number(n || 0).toLocaleString('en-US');
const day = iso => (iso ? String(iso).slice(0, 10) : '');
const daysAgo = iso => { const d = Math.floor((Date.now() - Date.parse(iso)) / 864e5); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`; };
const countIn = slug => tools.filter(t => t.category === slug).length;
const catColor = c => cssColor(c?.color || 'var(--primary)');

function write(rel, html) {
  const file = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
}

// ---------- Theme (light + dark), fonts ----------
const themeOf = t => Object.entries(t || {}).filter(([, v]) => typeof v === 'string').map(([k, v]) => `--${k.replace(/[^a-z0-9]/gi, '').replace(/[A-Z]/g, m => '-' + m.toLowerCase())}:${cssColor(v)}`).join(';');
const T = cfg.theme || {};
const lightVars = themeOf(T.light || T), darkVars = themeOf(T.dark || T.light || T);
const F = { display: 'Bricolage Grotesque', serif: 'Instrument Serif', body: 'Inter', ...(cfg.fonts || {}) };
const fontName = s => String(s).replace(/[^A-Za-z0-9 ]/g, '');
const fontUrl = `https://fonts.googleapis.com/css2?family=${fontName(F.display).replace(/ /g, '+')}:wght@500;700;800&family=${fontName(F.serif).replace(/ /g, '+')}:ital@0;1&family=${fontName(F.body).replace(/ /g, '+')}:wght@400;500;600&display=swap`;
const brand = () => `<span class="logo-mark" aria-hidden="true">${esc(cfg.logoEmoji || '🧩')}</span><span class="logo-word">${esc(cfg.logoText || cfg.name)}${cfg.logoAccent ? `<em>${esc(cfg.logoAccent)}</em>` : ''}</span>`;

function navHtml(active) {
  return (cfg.nav || []).map(n => {
    const on = n.href === active || (n.children || []).some(c => c.href === active) ? ' on' : '';
    if (n.mega) {
      return `<div class="nav-item has-menu${on}"><a href="${esc(u(n.href))}" class="nav-link">${esc(n.label)} <i class="chev"></i></a>
<div class="menu mega"><div class="mega-grid">${cats.map(c => `<a href="${u(`/category/${c.slug}/`)}" style="--cc:${catColor(c)}"><span class="mi">${c.icon}</span><span><b>${esc(c.name)}</b><small>${countIn(c.slug)} tools</small></span></a>`).join('')}</div><a class="mega-all" href="${esc(u(n.href))}">All categories →</a></div></div>`;
    }
    if (n.children?.length) {
      return `<div class="nav-item has-menu${on}"><a href="${esc(u(n.href))}" class="nav-link">${esc(n.label)} <i class="chev"></i></a>
<div class="menu">${n.children.map(c => `<a href="${esc(u(c.href))}">${esc(c.label)}</a>`).join('')}</div></div>`;
    }
    return `<div class="nav-item${on}"><a href="${esc(u(n.href))}" class="nav-link">${esc(n.label)}</a></div>`;
  }).join('');
}

function layout({ title, desc, body, active = '', canonical = '', jsonld = null }) {
  const A = cfg.announcement || {};
  const fullTitle = title ? `${title} | ${cfg.name}` : `${cfg.name}: ${cfg.tagline}`;
  return `<!DOCTYPE html>
<html lang="en" data-mode="${esc(cfg.defaultMode || 'light')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(desc || cfg.description)}">
<meta property="og:title" content="${esc(title || cfg.name)}">
<meta property="og:description" content="${esc(desc || cfg.description)}">
<meta property="og:site_name" content="${esc(cfg.name)}">
${canonical && SITE_URL ? `<link rel="canonical" href="${esc(abs(canonical))}">` : ''}
<meta name="theme-color" content="${esc(cssColor((T.light || T).bg || '#f6f1e7'))}">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>${esc(cfg.logoEmoji || '🧩')}</text></svg>">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="${esc(fontUrl)}" rel="stylesheet">
<link rel="stylesheet" href="${u('/css/style.css')}?v=${ver('css/style.css')}">
<style>:root{${lightVars};--font-display:'${fontName(F.display)}',system-ui,sans-serif;--font-serif:'${fontName(F.serif)}',Georgia,serif;--font-body:'${fontName(F.body)}',system-ui,sans-serif}html[data-theme=dark]{${darkVars}}</style>
<script>window.BASE=${JSON.stringify(BASE)};(function(){var m=localStorage.getItem('mode')||document.documentElement.dataset.mode;if(m==='auto')m=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=m;})();</script>
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body id="top">
<div class="grain" aria-hidden="true"></div>
<div class="progress" aria-hidden="true"></div>
${A.show && A.text ? `<div class="announce"><div class="wrap"><span class="pulse"></span>${esc(A.text)}${A.href ? ` <a href="${esc(u(A.href))}">${esc(A.linkLabel || 'Learn more')} →</a>` : ''}</div></div>` : ''}
<header class="topbar">
  <div class="wrap topbar-in">
    <a class="logo" href="${u('/')}" aria-label="${esc(cfg.name)} home">${brand()}</a>
    <nav class="nav" id="nav" aria-label="Main">${navHtml(active)}
      ${cfg.headerCta ? `<a class="btn sm nav-cta-mobile" href="${esc(u(cfg.headerCta.href))}">${esc(cfg.headerCta.label)}</a>` : ''}
    </nav>
    <div class="top-actions">
      <form class="nav-search" action="${u('/search/')}" role="search"><input name="q" placeholder="Search ${tools.length}+ tools" aria-label="Search tools"><kbd>/</kbd></form>
      <a class="icon-btn search-btn" href="${u('/search/')}" aria-label="Search tools">⌕</a>
      <button class="icon-btn mode-btn" type="button" aria-label="Switch light or dark mode"><span class="sun">☀</span><span class="moon">☾</span></button>
      ${cfg.headerCta ? `<a class="btn sm cta" href="${esc(u(cfg.headerCta.href))}">${esc(cfg.headerCta.label)}</a>` : ''}
      <button class="icon-btn menu-btn" type="button" aria-label="Open menu" aria-expanded="false"><span></span><span></span><span></span></button>
    </div>
  </div>
</header>
<main>${body}</main>
<footer class="footer">
  <div class="wrap footer-in">
    <div class="f-brand"><a class="logo" href="${u('/')}">${brand()}</a><p>${esc(cfg.footer?.about || cfg.tagline)}</p>
      ${socials.length ? `<div class="f-social">${socials.map(([k, l]) => `<a href="${esc(C[k])}" target="_blank" rel="noopener">${l}</a>`).join('')}</div>` : ''}
    </div>
    ${(cfg.footer?.columns || []).map(col => `<div class="f-col"><h4>${esc(col.title)}</h4>${(col.links || []).map(l => `<a href="${esc(u(l.href))}">${esc(l.label)}</a>`).join('')}</div>`).join('')}
  </div>
  ${cfg.footer?.bigWordmark ? `<div class="wordmark" aria-hidden="true">${esc(cfg.logoText || cfg.name)}<em>${esc(cfg.logoAccent || '')}</em></div>` : ''}
  <div class="wrap copy"><span>© ${new Date().getFullYear()} ${esc(cfg.footer?.copyright || cfg.name)}</span><a href="#top" class="to-top">Back to top ↑</a></div>
</footer>
<script src="${u('/js/app.js')}?v=${ver('js/app.js')}" defer></script>
</body>
</html>`;
}

// ---------- Building blocks ----------
const badge = t => `<span class="badge b-${esc(t.pricing)}">${PRICING[t.pricing] || esc(t.pricing)}</span>`;
const logoBox = (t, size = 40) => `<span class="logo-box" style="--s:${size}px" data-l="${esc(t.name[0])}"><img src="${esc(favicon(t))}" alt="" loading="lazy" width="${size}" height="${size}" onerror="this.remove()"></span>`;
function card(t) {
  const c = catBySlug[t.category];
  return `<a class="card tool-card reveal" href="${u(`/tool/${t.slug}/`)}" style="--cc:${catColor(c)}" data-pricing="${esc(t.pricing)}" data-cat="${esc(t.category)}" data-popular="${t.popular ? 1 : 0}" data-featured="${t.featured ? 1 : 0}" data-name="${esc(t.name.toLowerCase())}" data-added="${esc((t.added || '') + String(t._i).padStart(5, '0'))}" data-rank="${rank(t)}">
  <div class="tc-head">${logoBox(t)}<div class="tc-title"><h3>${esc(t.name)}</h3><small>${esc(domain(t.url))}</small></div>${t.featured ? '<span class="flag is-pick" title="Editor\'s pick">★</span>' : t.popular ? '<span class="flag is-hot" title="Popular">🔥</span>' : ''}</div>
  <p>${esc(t.short)}</p>
  <div class="tc-foot">${badge(t)}${c ? `<span class="cat"><i></i>${esc(c.name)}</span>` : ''}<span class="go" aria-hidden="true">↗</span></div>
</a>`;
}
const grid = list => `<div class="grid">${list.map(card).join('')}</div>`;
const filterBar = ({ cats: withCats = false, chips = true } = {}) => `<div class="filters" id="filters">
  ${chips ? `<div class="chips">${[['all', 'All'], ['free', 'Free'], ['freemium', 'Freemium'], ['paid', 'Paid'], ['popular', '🔥 Popular'], ['featured', '★ Picks']].map(([k, l]) => `<button type="button" data-f="${k}"${k === 'all' ? ' class="on"' : ''}>${l}</button>`).join('')}</div>` : '<div></div>'}
  <div class="filter-right">
    ${withCats ? `<select id="cat-filter" aria-label="Category"><option value="">All categories</option>${cats.map(c => `<option value="${c.slug}">${esc(c.name)}</option>`).join('')}</select>` : ''}
    <select id="sort" aria-label="Sort"><option value="rank">Best first</option><option value="az">A to Z</option><option value="new">Newest</option></select>
    <span class="count" id="count"></span>
  </div>
</div>`;
const head = (title, link, label = 'View all', sub = '') => `<div class="sec-head reveal"><div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${link ? `<a class="more" href="${u(link)}">${label} <span>→</span></a>` : ''}</div>`;
const pageHead = (title, sub, crumbs = '') => `<div class="page-head reveal">${crumbs ? `<p class="crumbs">${crumbs}</p>` : ''}<h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div>`;
const crumb = (href, label) => `<a href="${u(href)}">${esc(label)}</a> <span>/</span> `;

const joinBox = () => (socials.length || C.newsletterUrl) ? `<section class="wrap sec"><div class="join reveal"><div><h2>${esc(C.title)}</h2><p>${esc(C.text)}</p></div><div class="join-links">${C.newsletterUrl ? `<a class="btn" href="${esc(C.newsletterUrl)}" target="_blank" rel="noopener">📩 Get the newsletter</a>` : ''}${socials.map(([k, l]) => `<a class="btn ghost" href="${esc(C[k])}" target="_blank" rel="noopener">${l}</a>`).join('')}</div></div></section>` : '';
const ctaBox = () => `<section class="wrap sec"><div class="cta reveal"><div><h2>${esc(S.ctaTitle)}</h2><p>${esc(S.ctaText)}</p></div><a class="btn big" href="${u('/submit/')}">${esc(S.ctaButton || 'Submit')} →</a></div></section>`;

function agentsIn(cl) { return tools.filter(t => cl.tags.some(g => t.tags.includes(g))).sort(byRank); }
function learnCard(it) { return `<a class="card learn-card reveal" href="${esc(it.url)}" target="_blank" rel="noopener"><span class="lc-type">${esc(it.type)} · ${esc(it.level)}</span><h3>${esc(it.title)}</h3><small>by ${esc(it.by)}</small><p>${esc(it.desc)}</p><span class="go">↗</span></a>`; }
function guideCard(g) { return `<a class="card cat-card reveal" href="${u(`/guides/${g.slug}/`)}"><b>${esc(g.title)}</b><p>${esc(g.meta_description)}</p><small>${esc(g.date)} · ${g.picks.length} tools →</small></a>`; }
const collCard = cl => `<a class="coll reveal" href="${u(`/agents/${cl.slug}/`)}"><span class="ci">${cl.icon}</span><b>${esc(cl.name)}</b><p>${esc(cl.desc)}</p><small>${agentsIn(cl).length} tools →</small></a>`;

function repoCard(r) {
  return `<article class="card repo-card reveal" data-name="${esc((r.full_name + ' ' + (r.description || '')).toLowerCase())}">
  <a class="repo-banner" href="${esc(r.url)}" target="_blank" rel="noopener" aria-label="Open ${esc(r.full_name)} on GitHub">
    <span class="banner-fallback">${esc(r.name)}</span><img src="https://opengraph.githubassets.com/1/${esc(r.full_name)}" alt="" loading="lazy" width="600" height="300" onerror="this.remove()">
    ${r.viral ? '<span class="hot">🔥 Viral</span>' : ''}
  </a>
  <div class="repo-body">
    <div class="repo-top"><img src="${esc(r.avatar)}&s=80" alt="" width="36" height="36" loading="lazy"><div><h3><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.name)}</a></h3><small>by ${esc(r.owner)}</small></div></div>
    <p>${esc(r.description || 'No description')}</p>
    <div class="meta"><span>⭐ ${fmt(r.stars)}</span><span>📈 ${r.stars_per_day}/day</span>${r.language ? `<span>${esc(r.language)}</span>` : ''}<span>${esc(day(r.created_at))}</span></div>
    <div class="repo-actions">
      <a class="btn sm" href="${esc(r.url)}" target="_blank" rel="noopener">Open ↗</a>
      <button type="button" class="btn sm ghost share" data-url="${esc(r.url)}" data-title="${esc(r.full_name)}">Share</button>
      <a class="qr-mini" href="${u(`/qr/${r.qr}`)}" download="${esc(r.qr)}" title="Download QR code"><img src="${u(`/qr/${r.qr}`)}" alt="QR code for ${esc(r.full_name)}" width="56" height="56" loading="lazy"><span>QR ⬇</span></a>
    </div>
  </div>
</article>`;
}

function uploadCard(r) {
  return `<article class="card upload-card reveal" data-name="${esc((r.full_name + ' ' + (r.description || '')).toLowerCase())}">
  <a class="upload-img" href="${esc(r.url)}" target="_blank" rel="noopener" aria-label="Open ${esc(r.full_name)} on GitHub"><img src="${u(`/hub/cards/${r.card}`)}" alt="Share image for ${esc(r.name)} with its QR code" loading="lazy" width="1200" height="630"></a>
  <div class="repo-body">
    <h3><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.name)}</a></h3>
    <p>${esc(r.description || 'New on GitHub')}</p>
    <div class="meta">${r.language ? `<span>${esc(r.language)}</span>` : ''}<span>Updated ${esc(daysAgo(r.pushed_at))}</span>${r.release ? `<span>Release ${esc(r.release.tag)}</span>` : ''}${r.stars ? `<span>⭐ ${fmt(r.stars)}</span>` : ''}</div>
    <div class="repo-actions">
      <a class="btn sm" href="${esc(r.url)}" target="_blank" rel="noopener">GitHub ↗</a>
      ${r.live_url ? `<a class="btn sm ghost" href="${esc(r.live_url)}" target="_blank" rel="noopener">Live site ↗</a>` : ''}
      <a class="btn sm ghost" href="${u(`/hub/qr/${r.qr_png}`)}" download="${esc(r.qr_png)}">QR ⬇</a>
      <a class="btn sm ghost" href="${u(`/hub/cards/${r.card}`)}" download="${esc(r.name)}-card.png">Image ⬇</a>
      <button type="button" class="btn sm ghost share" data-url="${esc(r.url)}" data-title="${esc(r.name)}">Share</button>
    </div>
  </div>
</article>`;
}
const budgetPicker = () => `<div class="budget" role="radiogroup" aria-label="${esc(H.budgetLabel || 'Budget')}"><span>${esc(H.budgetLabel || 'Budget')}:</span>${[['', 'Any'], ['free', 'Free'], ['freemium', 'Freemium'], ['paid', 'Paid']].map(([v, l], i) => `<label><input type="radio" name="p" value="${v}"${i === 0 ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>`;

// ---------- Start ----------
fs.rmSync(DIST, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'public'), DIST, { recursive: true });
const pages = [];
const page = (rel, opts) => { const p = '/' + rel.replace(/index\.html$/, ''); write(rel, layout({ canonical: p, ...opts })); if (!rel.startsWith('404')) pages.push(p); };
const redirect = (rel, to) => write(rel, `<!DOCTYPE html><meta http-equiv="refresh" content="0;url=${u(to)}"><link rel="canonical" href="${u(to)}">`);

// ---------- Home ----------
const featured = tools.filter(t => t.featured).sort(byRank);
const popular = tools.filter(t => t.popular && !t.featured).sort(byRank).slice(0, 8);
const latest = [...tools].sort(byNew).slice(0, 8);
const words = (H.rotatingWords || []).filter(Boolean);
page('index.html', {
  active: '/', jsonld: SITE_URL ? { '@context': 'https://schema.org', '@type': 'WebSite', name: cfg.name, url: abs('/'), potentialAction: { '@type': 'SearchAction', target: `${abs('/search/')}?q={q}`, 'query-input': 'required name=q' } } : null, body: `
<section class="hero">
  <div class="blobs" aria-hidden="true"><i></i><i></i><i></i></div>
  <div class="wrap hero-in">
    <p class="kicker reveal"><span class="dot"></span>${esc(H.kicker)}</p>
    <h1 class="reveal">${esc(H.titleBefore)}<br><span class="rotator" data-words="${esc(JSON.stringify(words))}"><span class="rot-text">${esc(words[0] || '')}</span><span class="caret" aria-hidden="true"></span></span></h1>
    <p class="sub reveal">${esc(H.subtitle)}</p>
    <form class="finder reveal" action="${u('/search/')}" role="search">
      <div class="finder-row"><span class="si" aria-hidden="true">⌕</span><input name="q" placeholder="${esc(H.searchPlaceholder)}" aria-label="What do you need AI to do?"><button class="btn">${esc(H.searchButton || 'Search')}</button></div>
      ${budgetPicker()}
    </form>
    <div class="stats reveal"><div><b data-count="${tools.length}">${tools.length}</b><span>AI tools</span></div><div><b data-count="${cats.length}">${cats.length}</b><span>categories</span></div><div><b data-count="${repos.length + uploads.length}">${repos.length + uploads.length}</b><span>GitHub repos with QR</span></div></div>
  </div>
  <div class="marquee" aria-hidden="true">
    ${[0, 1].map(row => `<div class="mq-track${row ? ' rev' : ''}">${[...cats, ...cats].map((c, i) => `<a tabindex="-1" href="${u(`/category/${c.slug}/`)}" style="--cc:${catColor(c)}"${(i + row) % 2 ? '' : ' class="alt"'}>${c.icon} ${esc((i + row) % 2 ? (c.intent || c.name) : c.name)}</a>`).join('')}</div>`).join('')}
  </div>
</section>
<section class="wrap sec">${head(esc(S.jobs || 'Categories'), '/categories/', 'All categories')}
  <div class="bento">${cats.map((c, i) => { const top = tools.filter(t => t.category === c.slug).sort(byRank).slice(0, 4); return `<a class="bento-item reveal${[0, 5, 10, 11].includes(i) && cats.length === 12 ? ' wide' : ''}" style="--cc:${catColor(c)};--i:${i}" href="${u(`/category/${c.slug}/`)}"><span class="bi-icon">${c.icon}</span><b>${esc(c.intent || c.name)}</b><small>${esc(c.name)} · ${countIn(c.slug)} tools</small><span class="bi-logos">${top.map(t => logoBox(t, 26)).join('')}</span><span class="bi-go">→</span></a>`; }).join('')}</div>
</section>
${featured.length ? `<section class="wrap sec">${head('★ ' + esc(S.featured || 'Featured'), '/tools/featured/')}${grid(featured.slice(0, 8))}</section>` : ''}
<section class="band"><div class="wrap sec">${head('🤖 ' + esc(S.agents || 'AI agents'), '/agents/', 'All agents')}
  <div class="coll-grid">${collections.map(collCard).join('')}</div>
</div></section>
${uploads.length ? `<section class="wrap sec">${head('📦 ' + esc(S.uploads || 'Our uploads'), '/github/uploads/', 'All uploads', 'Every new upload gets its own QR code and share image, automatically.')}<div class="upload-grid">${uploads.slice(0, 3).map(uploadCard).join('')}</div></section>` : ''}
${repos.length ? `<section class="wrap sec">${head('🚀 ' + esc(S.github || 'Trending on GitHub'), '/github-trending/', `See all ${repos.length}`)}<div class="repo-grid">${repos.slice(0, 3).map(repoCard).join('')}</div></section>` : ''}
<section class="wrap sec">${head('🔥 ' + esc(S.popular || 'Popular'), '/tools/popular/')}${grid(popular)}</section>
<section class="wrap sec">${head('🆕 ' + esc(S.latest || 'Recently added'), '/tools/new/')}${grid(latest)}</section>
${learn.items.length ? `<section class="wrap sec">${head('🎓 ' + esc(S.learn || 'Learn AI'), '/learn/', 'All free courses')}<div class="learn-grid">${learn.items.slice(0, 4).map(learnCard).join('')}</div></section>` : ''}
${joinBox()}
${ctaBox()}
`});

// ---------- Tools (all + price/popular/featured/new views) ----------
const toolViews = [
  ['', 'All AI tools', 'All tools', `Every tool we list, ${tools.length} and counting. Filter by price, category or what's popular.`, tools, null],
  ['free', 'Free AI tools', 'Free', 'Tools you can use without paying anything.', tools.filter(t => t.pricing === 'free'), 'free'],
  ['freemium', 'Freemium AI tools', 'Freemium', 'Start free, pay only if you need more.', tools.filter(t => t.pricing === 'freemium'), 'freemium'],
  ['paid', 'Paid AI tools', 'Paid', 'Paid tools, many with a free trial.', tools.filter(t => t.pricing === 'paid'), 'paid'],
  ['popular', 'Popular AI tools', 'Popular', 'The tools most people reach for first.', tools.filter(t => t.popular || t.featured), 'popular'],
  ['featured', 'Editor\'s picks', 'Picks', 'Our favourite tools in each area, tried and recommended.', tools.filter(t => t.featured), 'featured'],
  ['new', 'Just added', 'New', 'The newest tools on the site.', [...tools].sort(byNew).slice(0, 60), 'new'],
];
for (const [slug, title, tab, sub, list, kind] of toolViews) {
  const tabs = `<div class="tabs">${toolViews.map(([s, , tb, , l]) => `<a href="${u(`/tools/${s ? s + '/' : ''}`)}"${s === slug ? ' class="on"' : ''}>${esc(tb)} <small>${l.length}</small></a>`).join('')}</div>`;
  page(`tools/${slug ? slug + '/' : ''}index.html`, {
    title, desc: sub, active: slug ? `/tools/${slug}/` : '/tools/', body: `
<section class="wrap sec">${pageHead(esc(title), esc(sub), slug ? crumb('/tools/', 'Tools') + esc(title) : '')}${tabs}${filterBar({ cats: true, chips: !kind })}${grid(kind === 'new' ? list : [...list].sort(byRank))}</section>`
  });
}

// ---------- Categories ----------
page('categories/index.html', {
  title: 'AI tool categories', desc: 'Browse AI tools by the job you want done.', active: '/categories/', body: `
<section class="wrap sec">${pageHead('All categories', 'Pick what you want to get done.')}
<div class="cat-grid">${cats.map(c => { const top = tools.filter(t => t.category === c.slug).sort(byRank).slice(0, 5); return `<a class="card cat-card reveal" style="--cc:${catColor(c)}" href="${u(`/category/${c.slug}/`)}"><span class="ci">${c.icon}</span><b>${esc(c.name)}</b><p>${esc(c.desc)}</p><span class="bi-logos">${top.map(t => logoBox(t, 24)).join('')}</span><small>${countIn(c.slug)} tools →</small></a>`; }).join('')}</div></section>`
});
redirect('tools/all-categories/index.html', '/categories/');
for (const c of cats) {
  const list = tools.filter(t => t.category === c.slug).sort(byRank);
  const others = cats.filter(x => x.slug !== c.slug);
  page(`category/${c.slug}/index.html`, {
    title: `Best ${c.name} AI tools`, desc: c.desc, active: '/categories/', body: `
<section class="cat-hero" style="--cc:${catColor(c)}"><div class="wrap">${pageHead(`<span class="ci">${c.icon}</span> ${esc(c.name)}`, `${esc(c.desc)} <b>${list.length} tools.</b>`, crumb('/categories/', 'Categories') + esc(c.name))}</div></section>
<section class="wrap sec">${filterBar()}${list.length ? grid(list) : `<p class="empty">No tools yet. <a href="${u('/submit/')}">Submit one</a>.</p>`}</section>
<section class="wrap sec">${head('Explore other categories')}<div class="chip-cloud">${others.map(o => `<a style="--cc:${catColor(o)}" href="${u(`/category/${o.slug}/`)}">${o.icon} ${esc(o.name)} <small>${countIn(o.slug)}</small></a>`).join('')}</div></section>`
  });
}

// ---------- Tool detail (with a QR code of the tool link) ----------
for (const t of tools) {
  const c = catBySlug[t.category];
  const overlap = x => x.tags.filter(g => t.tags.includes(g)).length;
  const related = tools.filter(x => x.category === t.category && x.slug !== t.slug).sort((a, b) => overlap(b) - overlap(a) || byRank(a, b)).slice(0, 4);
  const qrFile = `tool-qr/${t.slug}.svg`;
  write(qrFile, await labelledQrSvg(t.url, t.name));
  page(`tool/${t.slug}/index.html`, {
    title: `${t.name}: what it does, pricing and alternatives`, desc: t.short, active: '/tools/',
    jsonld: { '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: t.name, url: t.url, applicationCategory: c?.name, description: t.short }, body: `
<section class="wrap sec">
  <p class="crumbs">${crumb('/tools/', 'Tools')}${c ? crumb(`/category/${c.slug}/`, c.name) : ''}${esc(t.name)}</p>
  <div class="detail" style="--cc:${catColor(c)}">
    <div class="detail-main reveal">
      <div class="tc-head big">${logoBox(t, 72)}<div><h1>${esc(t.name)}</h1><p class="dom">${esc(domain(t.url))}</p></div></div>
      <p class="lead">${esc(t.short)}</p>
      ${t.image ? `<img class="shot" src="${esc(u(t.image))}" alt="${esc(t.name)} screenshot">` : ''}
      ${t.description ? `<div class="prose">${paras(t.description)}</div>` : ''}
      ${t.tags.length ? `<h2 class="mini-h">Good for</h2><div class="tags">${t.tags.map(g => `<a class="tag" href="${u(`/search/?q=${encodeURIComponent(g.replace(/-/g, ' '))}`)}">#${esc(g)}</a>`).join('')}</div>` : ''}
    </div>
    <aside class="card detail-side reveal">
      <a class="btn full big" href="${esc(t.url)}" target="_blank" rel="noopener nofollow">Visit ${esc(t.name)} ↗</a>
      <dl><dt>Pricing</dt><dd>${badge(t)}</dd>
      <dt>Category</dt><dd>${c ? `<a href="${u(`/category/${c.slug}/`)}">${c.icon} ${esc(c.name)}</a>` : '-'}</dd>
      ${t.popular ? '<dt>Status</dt><dd>🔥 Popular</dd>' : ''}${t.featured ? '<dt>Pick</dt><dd>★ Editor\'s pick</dd>' : ''}
      ${t.github ? `<dt>Open source</dt><dd><a href="https://github.com/${esc(t.github)}" target="_blank" rel="noopener">GitHub${t.stars ? ` ⭐ ${fmt(t.stars)}` : ''} ↗</a></dd>` : ''}
      <dt>Listed</dt><dd>${esc(t.added || '')}</dd></dl>
      <div class="qr-box"><img src="${u('/' + qrFile)}" alt="QR code that opens ${esc(t.name)}" width="120" height="129" loading="lazy"><div><b>Open on your phone</b><small>Scan it, or save it to share.</small><a class="btn sm ghost" href="${u('/' + qrFile)}" download="${esc(t.slug)}-qr.svg">Download QR</a><button type="button" class="btn sm ghost share" data-url="${esc(t.url)}" data-title="${esc(t.name)}">Share</button></div></div>
      <p class="fine">Prices and features change. Check the official site before you pay.</p>
    </aside>
  </div>
</section>
${related.length ? `<section class="wrap sec">${head(`Alternatives to ${esc(t.name)}`, c ? `/category/${c.slug}/` : '', `More in ${c ? esc(c.name) : ''}`)}${grid(related)}</section>` : ''}`
  });
}

// ---------- Agents ----------
const allAgents = tools.filter(isAgent).sort(byRank);
page('agents/index.html', {
  title: 'AI agents', desc: 'AI agents that research, code, find leads, automate and act for you.', active: '/agents/', body: `
<section class="wrap sec">${pageHead('🤖 AI agents', 'Agents go beyond chat: they plan, use tools and finish multi-step jobs on their own. Start with the job you want off your plate.')}
<div class="coll-grid">${collections.map(collCard).join('')}</div></section>
<section class="wrap sec">${head(`All agents and assistants <small class="muted">${allAgents.length}</small>`)}${filterBar()}${grid(allAgents)}</section>`
});
for (const cl of collections) {
  const list = agentsIn(cl);
  page(`agents/${cl.slug}/index.html`, {
    title: cl.name, desc: cl.desc, active: '/agents/', body: `
<section class="wrap sec">${pageHead(`${cl.icon} ${esc(cl.name)}`, esc(cl.desc), crumb('/agents/', 'AI agents') + esc(cl.name))}
<div class="tabs">${collections.map(o => `<a href="${u(`/agents/${o.slug}/`)}"${o.slug === cl.slug ? ' class="on"' : ''}>${o.icon} ${esc(o.name.replace(/ agents$/, ''))}</a>`).join('')}</div>
${filterBar()}${list.length ? grid(list) : '<p class="empty">No agents here yet.</p>'}</section>`
  });
}

// ---------- Search ----------
page('search/index.html', {
  title: 'Find your AI tool', body: `
<section class="wrap sec">${pageHead('Find your match', 'Describe the job in your own words. Pick a budget if you have one.')}
<form class="finder left" id="search-form" role="search">
  <div class="finder-row"><span class="si" aria-hidden="true">⌕</span><input id="q" name="q" placeholder="${esc(H.searchPlaceholder)}" autofocus aria-label="Search"><button class="btn">${esc(H.searchButton || 'Search')}</button></div>
  ${budgetPicker()}
</form>
<p class="count" id="search-info"></p><div class="grid" id="results"></div></section>
<script>window.TOOLS=${JSON.stringify(tools.map(t => ({ slug: t.slug, name: t.name, short: t.short, pricing: t.pricing, tags: t.tags, popular: t.popular, featured: t.featured, dom: domain(t.url), catName: catBySlug[t.category]?.name, cc: catBySlug[t.category]?.color, intent: catBySlug[t.category]?.intent, fav: favicon(t) }))).replace(/</g, '\\u003c')};window.SOFTWARE=${JSON.stringify(read('public/software/apps.json', []).map(a => ({ name: a.name, line: a.line, price: a.price, price_note: a.price_note, badge: a.badge, icon: a.icon, hay: [a.name, a.line, a.id, 'software', 'our software', 'install', 'download', ...(a.keywords || [])].join(' ').toLowerCase() }))).replace(/</g, '\\u003c')};</script>`
});

// ---------- GitHub Hub ----------
const discovered = tools.filter(t => t.source === 'github-discovery').sort(byNew);
const disc = read('data/github-discovery.json', {});
const watched = (cfg.githubHub?.watch || []).filter(Boolean);
page('github/index.html', {
  title: 'GitHub Hub', desc: 'New AI projects from GitHub and our own uploads, each with a link, a QR code and a share image.', active: '/github/', body: `
<section class="wrap sec">${pageHead('🐙 GitHub Hub', 'Two live feeds that update on their own every hour. Every repo gets a QR code named after it, plus a link you can share.')}
<div class="hub-stats reveal"><div><b>${uploads.length}</b><span>our uploads</span></div><div><b>${repos.length}</b><span>viral AI repos</span></div><div><b>${esc(up.updated ? daysAgo(up.updated) : gh.updated ? daysAgo(gh.updated) : 'soon')}</b><span>last change</span></div></div>
<div class="how reveal"><h2>How it works</h2><ol>
  <li><b>Something new lands on GitHub.</b> A new public repo, a push or a release on ${watched.length ? watched.map(w => `<a href="https://github.com/${esc(w)}" target="_blank" rel="noopener">${esc(w)}</a>`).join(', ') : 'the accounts we watch'}.</li>
  <li><b>Every hour</b> a GitHub Action checks for it.</li>
  <li><b>It makes a QR code</b> named after the repository, and a share image with the name, description, link and QR.</li>
  <li><b>The site updates itself.</b> The new card appears here, ready to download or share.</li></ol></div>
</section>
<section class="wrap sec">${head('📦 ' + esc(S.uploads || 'Our uploads'), '/github/uploads/', 'All uploads')}${uploads.length ? `<div class="upload-grid">${uploads.slice(0, 6).map(uploadCard).join('')}</div>` : `<p class="empty">No public repos found yet on the watched accounts. Make a repo public, or add accounts in the site settings, and it shows up here within the hour.</p>`}</section>
<section class="wrap sec">${head('🧭 New AI tools found on GitHub', '/github/new-tools/', 'All found tools', 'Checked every day: real, active, open-source tools only, sorted into the right category.')}${discovered.length ? grid(discovered.slice(0, 8)) : '<p class="empty">The first daily search has not added a tool yet.</p>'}</section>
${repos.length ? `<section class="wrap sec">${head('🚀 Viral on GitHub', '/github-trending/', `All ${repos.length}`)}<div class="repo-grid">${repos.slice(0, 6).map(repoCard).join('')}</div></section>` : ''}`
});
page('github/new-tools/index.html', {
  title: 'New AI tools found on GitHub', active: '/github/new-tools/', desc: 'Free, open-source AI tools found on GitHub every day, checked for spam and sorted by category.', body: `
<section class="wrap sec">${pageHead('🧭 New AI tools found on GitHub', `Every day we search GitHub for new AI tools, skip spam, lists, courses and research code, and add the useful ones here and to their category. All are free and open source.${disc.lastRun ? ` Last search: ${esc(disc.lastRun.at.slice(0, 10))}, ${disc.lastRun.searched} repos looked at.` : ''}`, crumb('/github/', 'GitHub Hub') + 'New tools')}
${discovered.length ? filterBar({ cats: true }) + grid(discovered) : '<p class="empty">The first daily search has not added a tool yet.</p>'}</section>`
});
page('github/uploads/index.html', {
  title: 'Our GitHub uploads with QR codes', active: '/github/uploads/', desc: 'Every new upload on our GitHub, with its link, a QR code named after the repo and a share image.', body: `
<section class="wrap sec">${pageHead('📦 Our GitHub uploads', `Each public repo gets a QR code named after it and a ready-to-post image. Updated automatically every hour. Last change: ${up.updated ? esc(up.updated.replace('T', ' ').slice(0, 16)) + ' UTC' : 'not yet'}.`, crumb('/github/', 'GitHub Hub') + 'Uploads')}
<div class="repo-tools"><input class="filter-input" id="repo-filter" placeholder="Filter uploads..." aria-label="Filter uploads"><span class="count">${uploads.length} repos</span></div>
${uploads.length ? `<div class="upload-grid">${uploads.map(uploadCard).join('')}</div>` : '<p class="empty">No public repos found yet on the watched accounts.</p>'}</section>`
});
page('github-trending/index.html', {
  title: 'Trending AI repos on GitHub', active: '/github-trending/',
  desc: 'New AI repositories on GitHub that are going viral, updated every hour, each with a link and a QR code.', body: `
<section class="wrap sec">${pageHead('🚀 Going viral on GitHub', 'Updated every hour, automatically. New AI repos (ai, llm, agents, chatgpt, machine-learning) from the last 30 days with 100+ stars or stars climbing fast. Tap a card to open it, or grab its QR code.', crumb('/github/', 'GitHub Hub') + 'Viral')}
<div class="repo-tools"><input class="filter-input" id="repo-filter" placeholder="Filter repos..." aria-label="Filter repos"><span class="count">Last update: ${gh.updated ? esc(gh.updated.replace('T', ' ').slice(0, 16)) + ' UTC' : 'not yet'} · ${repos.length} repos</span></div>
${repos.length ? `<h2 class="list-title">🏆 Top 10 right now</h2><div class="repo-grid">${repos.slice(0, 10).map(repoCard).join('')}</div>` : '<p class="empty">The first scan has not run yet.</p>'}
${repos.length > 10 ? `<h2 class="list-title">More new AI repos <small>${repos.length - 10}</small></h2><div class="repo-grid">${repos.slice(10).map(repoCard).join('')}</div>` : ''}
</section>`
});
redirect('github-qr/index.html', '/github-trending/');

// ---------- Leaderboard ----------
const board = [...tools].sort(byRank).slice(0, 50);
page('leaderboard/index.html', {
  title: 'AI tools leaderboard', desc: 'Our editors\' top 50 AI tools and the fastest-rising AI repos on GitHub.', active: '/leaderboard/', body: `
<section class="wrap sec">${pageHead('🏆 Leaderboard', 'Our editors\' top 50 tools right now, and the AI repos gaining stars fastest on GitHub.')}
<div class="boards">
  <div class="board reveal"><h2>Top 50 AI tools <small>editors' ranking</small></h2><ol>${board.map((t, i) => `<li><span class="pos">${i + 1}</span>${logoBox(t, 28)}<a href="${u(`/tool/${t.slug}/`)}"><b>${esc(t.name)}</b><small>${esc(catBySlug[t.category]?.name || '')}</small></a>${badge(t)}</li>`).join('')}</ol></div>
  <div class="board reveal"><h2>Fastest-rising on GitHub <small>stars per day</small></h2>${repos.length ? `<ol>${repos.slice(0, 25).map((r, i) => `<li><span class="pos">${i + 1}</span><img src="${esc(r.avatar)}&s=56" alt="" width="28" height="28" loading="lazy"><a href="${esc(r.url)}" target="_blank" rel="noopener"><b>${esc(r.name)}</b><small>${esc(r.owner)}</small></a><span class="badge b-free">${r.stars_per_day}/day</span></li>`).join('')}</ol>` : '<p class="empty">Waiting for the first scan.</p>'}</div>
</div></section>`
});

// ---------- Learn (free courses) ----------
page('learn/index.html', {
  title: 'Learn AI for free', desc: learn.intro, active: '/learn/', body: `
<section class="wrap sec">${pageHead('🎓 Learn AI for free', esc(learn.intro))}<div class="learn-grid">${learn.items.map(learnCard).join('')}</div></section>
${guides.length ? `<section class="wrap sec">${head('📚 Our guides', '/guides/', 'All guides')}<div class="cat-grid">${guides.slice(0, 3).map(guideCard).join('')}</div></section>` : ''}`
});

// ---------- Guides / articles (written weekly by the SEO agent) ----------
page('guides/index.html', {
  title: 'Articles and guides', active: '/guides/', desc: 'Plain-English guides and comparisons to help you pick the right AI tool.', body: `
<section class="wrap sec">${pageHead('📚 Articles & guides', 'Plain-English guides and comparisons to help you choose.')}
${guides.length ? `<div class="cat-grid">${guides.map(guideCard).join('')}</div>` : `<p class="empty">The first guide is on its way. Meanwhile, try our <a href="${u('/learn/')}">free AI courses</a>.</p>`}</section>`
});
for (const g of guides) {
  const picks = g.picks.filter(x => toolBySlug[x.tool_slug]);
  page(`guides/${g.slug}/index.html`, {
    title: g.title, desc: g.meta_description, active: '/guides/',
    jsonld: { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: g.faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }, body: `
<section class="wrap sec narrow guide">${pageHead(esc(g.title), `Updated ${esc(g.date)}`, crumb('/guides/', 'Guides') + esc(g.title))}
<div class="prose">${paras(g.intro)}</div>
<ol class="toc">${picks.map((x, i) => `<li><a href="#pick-${i + 1}">${esc(toolBySlug[x.tool_slug].name)}</a>: ${esc(x.best_for)}</li>`).join('')}</ol>
${picks.map((x, i) => { const t = toolBySlug[x.tool_slug]; return `<div class="card pick reveal" id="pick-${i + 1}"><div class="tc-head">${logoBox(t)}<div class="tc-title"><h2>${i + 1}. ${esc(x.heading)}</h2><small>${badge(t)} · Best for: ${esc(x.best_for)}</small></div></div><div class="prose">${paras(x.why)}</div><a class="btn sm" href="${u(`/tool/${t.slug}/`)}">See ${esc(t.name)} →</a></div>`; }).join('')}
<h2>How to choose</h2><div class="prose">${paras(g.comparison_note)}</div>
<h2>FAQ</h2>${g.faq.map(f => `<details class="faq"><summary>${esc(f.q)}</summary><div class="prose">${paras(f.a)}</div></details>`).join('')}
</section>`
  });
}

// ---------- Community ----------
const repoUrl = `https://github.com/${cfg.githubRepo}`;
page('community/index.html', {
  title: 'Community', active: '/community/', desc: C.text, body: `
<section class="wrap sec">${pageHead('👋 Community', 'Follow along, share a tool you love, or help us keep the list honest.')}
<div class="coll-grid">
  <a class="coll reveal" href="${u('/submit/')}"><span class="ci">➕</span><b>Submit a tool</b><p>Made or found a great AI tool? Send it in. Approved tools go live within minutes.</p><small>Submit →</small></a>
  <a class="coll reveal" href="${u('/github/')}"><span class="ci">🐙</span><b>GitHub Hub</b><p>See new AI repos and our latest uploads, each with a QR code you can share.</p><small>Open the hub →</small></a>
  <a class="coll reveal" href="${u('/badge/')}"><span class="ci">🏅</span><b>Featured badge</b><p>Listed here? Add our badge to your site or README.</p><small>Get the badge →</small></a>
  <a class="coll reveal" href="${u('/contact/')}"><span class="ci">✉️</span><b>Spotted a mistake?</b><p>Prices and features change. Tell us and we will fix the listing.</p><small>Contact us →</small></a>
</div></section>
${joinBox()}`
});

// ---------- Submit ----------
page('submit/index.html', {
  title: 'Submit an AI tool', active: '/submit/', body: `
<section class="wrap sec narrow">${pageHead('Submit an AI tool', 'Tell us about your tool. Once an admin approves it, it goes live automatically within a few minutes.')}
<form class="card form" id="submit-form">
  <label>Tool name<input name="name" required></label>
  <label>Website URL<input name="url" type="url" required placeholder="https://"></label>
  <div class="form-row"><label>Category<select name="category">${cats.map(c => `<option value="${c.slug}">${esc(c.name)}</option>`).join('')}</select></label>
  <label>Pricing<select name="pricing"><option value="free">Free</option><option value="freemium" selected>Freemium</option><option value="paid">Paid</option></select></label></div>
  <label>Short description (one line)<input name="short" maxlength="140" required></label>
  <label>Tags (comma separated)<input name="tags" placeholder="video, editing, agent"></label>
  <button class="btn">Continue to submit</button>
  <p class="hint">You'll finish on GitHub, where submissions are reviewed.</p>
</form></section>
<script>window.ISSUE_URL=${JSON.stringify(`${repoUrl}/issues/new`)};</script>`
});

// ---------- Contact ----------
const CT = cfg.contact || {};
page('contact/index.html', {
  title: CT.title || 'Contact', active: '/contact/', body: `
<section class="wrap sec narrow">${pageHead(esc(CT.title || 'Contact'), esc(CT.text || ''))}
<div class="coll-grid two">
  ${CT.email ? `<a class="coll reveal" href="mailto:${esc(CT.email)}"><span class="ci">✉️</span><b>Email</b><p>${esc(CT.email)}</p><small>Write to us →</small></a>` : ''}
  ${CT.whatsapp ? `<a class="coll reveal" href="${esc(CT.whatsapp)}" target="_blank" rel="noopener"><span class="ci">💬</span><b>WhatsApp</b><p>Chat with us on WhatsApp.</p><small>Open chat →</small></a>` : ''}
  ${CT.useGithubIssues !== false ? `<a class="coll reveal" href="${esc(`${repoUrl}/issues/new?title=${encodeURIComponent('Contact: ')}`)}" target="_blank" rel="noopener"><span class="ci">🐙</span><b>Message on GitHub</b><p>Open a note on our GitHub. Best for corrections and tool updates.</p><small>Open GitHub →</small></a>` : ''}
  <a class="coll reveal" href="${u('/submit/')}"><span class="ci">➕</span><b>Add a tool</b><p>Use the submit form to list a new AI tool.</p><small>Submit →</small></a>
</div></section>`
});

// ---------- Badge for makers ----------
const badgeUrl = abs('/badge/featured.svg'), badgeLink = abs('/');
page('badge/index.html', {
  title: `Featured on ${cfg.name} badge`, body: `
<section class="wrap sec narrow">${pageHead('Got listed? Show it off', `If your tool or repo is on ${esc(cfg.name)}, add this badge to your website or GitHub README.`)}
<p><img src="${u('/badge/featured.svg')}" alt="Featured on ${esc(cfg.name)}" width="220" height="44"></p>
<h3>Markdown (GitHub README)</h3><pre class="code">[![Featured on ${esc(cfg.name)}](${esc(badgeUrl)})](${esc(badgeLink)})</pre>
<h3>HTML</h3><pre class="code">${esc(`<a href="${badgeLink}"><img src="${badgeUrl}" alt="Featured on ${cfg.name}" width="220" height="44"></a>`)}</pre>
</section>`
});

// ---------- About, privacy, 404 ----------
page('about/index.html', { title: cfg.about?.title || 'About', body: `<section class="wrap sec narrow">${pageHead(esc(cfg.about?.title || 'About'))}<div class="prose big">${paras(cfg.about?.text || cfg.description)}</div><div class="stats left"><div><b>${tools.length}</b><span>AI tools</span></div><div><b>${cats.length}</b><span>categories</span></div><div><b>${collections.length}</b><span>agent collections</span></div></div></section>` });
page('privacy/index.html', { title: cfg.privacy?.title || 'Privacy', body: `<section class="wrap sec narrow">${pageHead(esc(cfg.privacy?.title || 'Privacy'))}<div class="prose">${paras(cfg.privacy?.text || '')}</div></section>` });
page('404.html', { title: 'Page not found', body: `<section class="wrap sec narrow">${pageHead('No match here', `<a href="${u('/')}">Go home</a> or <a href="${u('/search/')}">search for a tool</a>.`)}</section>` });

// ---------- Sitemap + robots ----------
fs.writeFileSync(path.join(DIST, 'sitemap.txt'), pages.map(p => abs(p)).join('\n') + '\n');
fs.writeFileSync(path.join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map(p => `<url><loc>${esc(abs(p))}</loc></url>`).join('\n')}\n</urlset>\n`);
fs.writeFileSync(path.join(DIST, 'robots.txt'), `User-agent: *\nDisallow: ${u('/admin/')}\n${SITE_URL ? `Sitemap: ${abs('/sitemap.xml')}\n` : ''}`);
console.log(`Built ${pages.length} pages and ${tools.length} tool QR codes into dist/ (base "${BASE || '/'}")`);
