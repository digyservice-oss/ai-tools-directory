// Static site builder: reads site.config.json + data/*.json and writes HTML to dist/.
// Everything visible (name, menu, footer, hero text, colours, tools, categories) comes from
// those files, which can be edited in the admin panel at /admin/.
// Run: node scripts/build.mjs
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIST = path.join(ROOT, 'dist');
const BASE = (process.env.BASE_PATH || '').replace(/\/$/, ''); // e.g. "/ai-tools-directory"
const read = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));

const cfg = read('site.config.json');
const cats = read('data/categories.json').categories;
const tools = read('data/tools.json').tools.map(t => ({ ...t, tags: t.tags || [] }));
const gh = read('data/github-qr.json');
const repos = gh.repos || [];
const catBySlug = Object.fromEntries(cats.map(c => [c.slug, c]));
const toolBySlug = Object.fromEntries(tools.map(t => [t.slug, t]));
const guideDir = path.join(ROOT, 'data', 'guides');
const guides = fs.existsSync(guideDir) ? fs.readdirSync(guideDir).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(guideDir, f), 'utf8'))).sort((a, b) => (b.date || '').localeCompare(a.date || '')) : [];
const C = cfg.community || {};
const socials = [['whatsapp', 'WhatsApp'], ['telegram', 'Telegram'], ['instagram', 'Instagram'], ['x', 'X'], ['linkedin', 'LinkedIn'], ['youtube', 'YouTube']].filter(([k]) => C[k]);

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const u = p => (/^(https?:|mailto:|#)/.test(p) ? p : `${BASE}${p}`);
const PRICING = { free: 'Free', freemium: 'Freemium', paid: 'Paid' };
const isAgent = t => t.category === 'ai-assistants-agents' || t.tags.includes('agent');
const domain = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const favicon = t => t.logo || `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain(t.url))}&sz=128`;
const paras = s => esc(s).split(/\n\s*\n|\n/).filter(Boolean).map(p => `<p>${p}</p>`).join('');
const S = cfg.sections || {};
const theme = cfg.theme || {};
const cssColor = v => (/^[#a-zA-Z0-9(),.%\s-]+$/.test(String(v)) ? v : 'inherit');

function write(rel, html) {
  const file = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
}

function layout({ title, desc, body, active = '' }) {
  const vars = Object.entries(theme).map(([k, v]) => `--${k.replace(/[^a-z0-9-]/gi, '')}:${cssColor(v)}`).join(';');
  const nav = cfg.nav || [];
  const mark = esc(cfg.logoEmoji || '🎯');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title ? `${title} | ${cfg.name}` : `${cfg.name}: ${cfg.tagline}`)}</title>
<meta name="description" content="${esc(desc || cfg.description)}">
<meta property="og:title" content="${esc(title || cfg.name)}">
<meta property="og:description" content="${esc(desc || cfg.description)}">
<meta name="theme-color" content="${esc(cssColor(theme.bg || '#0a0b14'))}">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>${mark}</text></svg>">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${u('/css/style.css')}">
<style>:root{${vars}}</style>
<script>window.BASE=${JSON.stringify(BASE)};</script>
</head>
<body>
<div class="aurora" aria-hidden="true"><i></i><i></i><i></i></div>
<header class="topbar">
  <div class="wrap topbar-in">
    <a class="logo" href="${u('/')}"><span class="logo-mark">${mark}</span>${esc(cfg.name)}</a>
    <nav class="nav" id="nav">
      ${nav.map(n => `<a href="${esc(u(n.href))}"${n.href === active ? ' class="active"' : ''}>${esc(n.label)}</a>`).join('')}
    </nav>
    <form class="nav-search" action="${u('/search/')}"><input name="q" placeholder="Search tools..." aria-label="Search"><kbd>/</kbd></form>
    <button class="menu-btn" aria-label="Menu" onclick="document.body.classList.toggle('nav-open')"><span></span><span></span><span></span></button>
  </div>
</header>
<main>${body}</main>
<footer class="footer">
  <div class="wrap footer-in">
    <div class="f-brand"><a class="logo" href="${u('/')}"><span class="logo-mark">${mark}</span>${esc(cfg.name)}</a><p>${esc(cfg.footer?.about || cfg.tagline)}</p>${socials.length ? `<div class="f-social">${socials.map(([k, l]) => `<a href="${esc(C[k])}" target="_blank" rel="noopener">${l}</a>`).join('')}</div>` : ''}</div>
    ${(cfg.footer?.columns || []).map(col => `<div><h4>${esc(col.title)}</h4>${(col.links || []).map(l => `<a href="${esc(u(l.href))}">${esc(l.label)}</a>`).join('')}</div>`).join('')}
  </div>
  <div class="wrap copy">© ${new Date().getFullYear()} ${esc(cfg.footer?.copyright || cfg.name)}</div>
</footer>
<script src="${u('/js/app.js')}"></script>
</body>
</html>`;
}

const badge = t => `<span class="badge b-${esc(t.pricing)}">${PRICING[t.pricing] || esc(t.pricing)}</span>`;
function card(t) {
  const c = catBySlug[t.category];
  return `<a class="card tool-card reveal" href="${u(`/tool/${t.slug}/`)}" data-pricing="${esc(t.pricing)}" data-popular="${t.popular ? 1 : 0}" data-featured="${t.featured ? 1 : 0}">
  <div class="tc-head"><span class="logo-box" data-l="${esc(t.name[0])}"><img src="${esc(favicon(t))}" alt="" loading="lazy" width="36" height="36" onerror="this.remove()"></span><div class="tc-title"><h3>${esc(t.name)}</h3><small>${esc(domain(t.url))}</small></div>${t.featured ? '<span class="star" title="Editor\'s pick">★</span>' : t.popular ? '<span class="fire" title="Popular">🔥</span>' : ''}</div>
  <p>${esc(t.short)}</p>
  <div class="tc-foot">${badge(t)}${c ? `<span class="cat">${c.icon} ${esc(c.name)}</span>` : ''}<span class="go">→</span></div>
</a>`;
}
const grid = list => `<div class="grid">${list.map(card).join('')}</div>`;
const filterBar = () => `<div class="filters" id="filters">
  ${[['all', 'All'], ['free', 'Free'], ['freemium', 'Freemium'], ['paid', 'Paid'], ['popular', '🔥 Popular'], ['featured', '★ Featured']]
    .map(([k, l]) => `<button data-f="${k}"${k === 'all' ? ' class="on"' : ''}>${l}</button>`).join('')}
  <span class="count" id="count"></span>
</div>`;
const head = (title, link, label = 'View all') => `<div class="sec-head reveal"><h2>${title}</h2>${link ? `<a href="${u(link)}">${label} →</a>` : ''}</div>`;

const joinBox = () => (socials.length || C.newsletterUrl) ? `<section class="wrap sec"><div class="join reveal"><div><h2>${esc(C.title)}</h2><p>${esc(C.text)}</p></div><div class="join-links">${C.newsletterUrl ? `<a class="btn" href="${esc(C.newsletterUrl)}" target="_blank" rel="noopener">📩 Get the newsletter</a>` : ''}${socials.map(([k, l]) => `<a class="btn ghost" href="${esc(C[k])}" target="_blank" rel="noopener">${l}</a>`).join('')}</div></div></section>` : '';

function repoCard(r) {
  return `<article class="card repo-card reveal" data-name="${esc((r.full_name + ' ' + (r.description || '')).toLowerCase())}">
  <a class="repo-banner" href="${esc(r.url)}" target="_blank" rel="noopener" aria-label="Open ${esc(r.full_name)} on GitHub">
    <span class="banner-fallback">${esc(r.name)}</span><img src="https://opengraph.githubassets.com/1/${esc(r.full_name)}" alt="" loading="lazy" width="600" height="300" onerror="this.remove()">
    ${r.viral ? '<span class="hot">🔥 Viral</span>' : ''}
  </a>
  <div class="repo-body">
    <div class="repo-top"><img src="${esc(r.avatar)}&s=80" alt="" width="36" height="36" loading="lazy"><div><h3><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.name)}</a></h3><small>by ${esc(r.owner)}</small></div></div>
    <p>${esc(r.description || 'No description')}</p>
    <div class="meta"><span>⭐ ${r.stars.toLocaleString('en-US')}</span><span>📈 ${r.stars_per_day}/day</span>${r.language ? `<span>💻 ${esc(r.language)}</span>` : ''}<span>🗓 ${esc(r.created_at.slice(0, 10))}</span></div>
    <div class="repo-actions">
      <a class="btn sm" href="${esc(r.url)}" target="_blank" rel="noopener">Open on GitHub ↗</a>
      <button class="btn sm ghost share" data-url="${esc(r.url)}" data-title="${esc(r.full_name)}">Share</button>
      <a class="qr-mini" href="${u(`/qr/${r.qr}`)}" download="${esc(r.qr)}" title="Download QR code"><img src="${u(`/qr/${r.qr}`)}" alt="QR code for ${esc(r.full_name)}" width="56" height="56" loading="lazy"><span>QR ⬇</span></a>
    </div>
  </div>
</article>`;
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'public'), DIST, { recursive: true });

// ---------- Home ----------
const H = cfg.hero || {};
const featured = tools.filter(t => t.featured);
const popular = tools.filter(t => t.popular && !t.featured).slice(0, 8);
const latest = [...tools].sort((a, b) => (b.added || '').localeCompare(a.added || '')).slice(0, 8);
write('index.html', layout({
  active: '/', body: `
<section class="hero"><div class="wrap">
  <a class="pill" href="${u('/github-trending/')}"><span class="dot"></span>${esc(H.badge)} →</a>
  <h1>${esc(H.titleBefore)} <span class="grad">${esc(H.titleHighlight)}</span> ${esc(H.titleAfter)}</h1>
  <p class="sub">${esc(H.subtitle)}</p>
  <form class="hero-search" action="${u('/search/')}"><span class="si">⌕</span><input name="q" placeholder="${esc(H.searchPlaceholder)}" aria-label="Search tools"><button>${esc(H.searchButton || 'Search')}</button></form>
  <div class="stats"><span><b data-count="${tools.length}">${tools.length}</b> tools</span><span><b data-count="${cats.length}">${cats.length}</b> categories</span><span><b data-count="${repos.length}">${repos.length}</b> trending GitHub repos</span></div>
</div>
${repos.length ? `<div class="ticker" aria-label="Trending on GitHub"><div class="ticker-track">${[...repos.slice(0, 20), ...repos.slice(0, 20)].map(r => `<a href="${esc(r.url)}" target="_blank" rel="noopener">🔥 ${esc(r.full_name)} <b>⭐ ${r.stars.toLocaleString('en-US')}</b></a>`).join('')}</div></div>` : ''}
</section>
<section class="wrap sec">${head(esc(S.intents || 'Categories'), '/categories/', 'All categories')}
  <div class="intent-grid">${cats.map((c, i) => `<a class="intent reveal" style="--i:${i}" href="${u(`/category/${c.slug}/`)}"><span class="ci">${c.icon}</span><span><b>${esc(c.intent || c.name)}</b><small>${esc(c.name)} · ${tools.filter(t => t.category === c.slug).length} tools</small></span></a>`).join('')}</div>
</section>
<section class="wrap sec">${head('★ ' + esc(S.featured || 'Featured'), '/tools/?f=featured')}${grid(featured)}</section>
${repos.length ? `<section class="wrap sec">${head('🚀 ' + esc(S.github || 'Trending on GitHub'), '/github-trending/', `See all ${repos.length}`)}<div class="repo-grid">${repos.slice(0, 3).map(repoCard).join('')}</div></section>` : ''}
<section class="wrap sec">${head('🔥 ' + esc(S.popular || 'Popular'), '/tools/?f=popular')}${grid(popular)}</section>
<section class="wrap sec">${head('🆕 ' + esc(S.latest || 'Recently added'), '/tools/')}${grid(latest)}</section>
${joinBox()}
<section class="wrap sec"><div class="cta reveal"><h2>${esc(S.ctaTitle)}</h2><p>${esc(S.ctaText)}</p><a class="btn" href="${u('/submit/')}">${esc(S.ctaButton || 'Submit')}</a></div></section>
`}));

// ---------- All tools ----------
write('tools/index.html', layout({
  title: 'All AI Tools', active: '/tools/', body: `
<section class="wrap sec page-head"><h1>All AI tools</h1><p class="sub">Filter by price, or see what's popular and featured.</p>${filterBar()}${grid([...tools].sort((a, b) => (b.featured - a.featured) || (b.popular - a.popular) || a.name.localeCompare(b.name)))}</section>`
}));

// ---------- Categories ----------
write('categories/index.html', layout({
  title: 'AI Tool Categories', active: '/categories/', body: `
<section class="wrap sec page-head"><h1>Categories</h1><p class="sub">Pick what you want to get done.</p>
<div class="cat-grid">${cats.map(c => `<a class="card cat-card reveal" href="${u(`/category/${c.slug}/`)}"><span class="ci">${c.icon}</span><b>${esc(c.name)}</b><p>${esc(c.desc)}</p><small>${tools.filter(t => t.category === c.slug).length} tools →</small></a>`).join('')}</div></section>`
}));
for (const c of cats) {
  const list = tools.filter(t => t.category === c.slug);
  write(`category/${c.slug}/index.html`, layout({
    title: `Best ${c.name} AI Tools`, desc: c.desc, active: '/categories/', body: `
<section class="wrap sec page-head"><p class="crumbs"><a href="${u('/categories/')}">Categories</a> / ${esc(c.name)}</p><h1><span class="ci">${c.icon}</span> ${esc(c.name)}</h1><p class="sub">${esc(c.desc)}</p>
${filterBar()}${list.length ? grid(list) : `<p class="empty">No tools yet. <a href="${u('/submit/')}">Submit one</a>.</p>`}</section>`
  }));
}

// ---------- Tool detail ----------
for (const t of tools) {
  const c = catBySlug[t.category];
  const related = tools.filter(x => x.category === t.category && x.slug !== t.slug).slice(0, 4);
  write(`tool/${t.slug}/index.html`, layout({
    title: `${t.name}: features, pricing and alternatives`, desc: t.short, active: '/tools/', body: `
<section class="wrap sec">
  <p class="crumbs"><a href="${u('/tools/')}">Tools</a> / ${c ? `<a href="${u(`/category/${c.slug}/`)}">${esc(c.name)}</a> / ` : ''}${esc(t.name)}</p>
  <div class="detail">
    <div class="detail-main">
      <div class="tc-head big"><span class="logo-box" data-l="${esc(t.name[0])}"><img src="${esc(favicon(t))}" alt="" width="64" height="64" onerror="this.remove()"></span><div><h1>${esc(t.name)}</h1><p class="dom">${esc(domain(t.url))}</p></div></div>
      <p class="lead">${esc(t.short)}</p>
      ${t.image ? `<img class="shot" src="${esc(u(t.image))}" alt="${esc(t.name)} screenshot">` : ''}
      ${t.description ? `<div class="prose">${paras(t.description)}</div>` : ''}
      <div class="tags">${t.tags.map(g => `<a class="tag" href="${u(`/search/?q=${encodeURIComponent(g)}`)}">#${esc(g)}</a>`).join('')}</div>
    </div>
    <aside class="card detail-side">
      <a class="btn full" href="${esc(t.url)}" target="_blank" rel="noopener nofollow">Visit ${esc(t.name)} ↗</a>
      <dl><dt>Pricing</dt><dd>${badge(t)}</dd>
      <dt>Category</dt><dd>${c ? `<a href="${u(`/category/${c.slug}/`)}">${c.icon} ${esc(c.name)}</a>` : '-'}</dd>
      ${t.popular ? '<dt>Status</dt><dd>🔥 Popular</dd>' : ''}${t.featured ? '<dt>Pick</dt><dd>★ Editor\'s pick</dd>' : ''}
      <dt>Added</dt><dd>${esc(t.added || '')}</dd></dl>
    </aside>
  </div>
</section>
${related.length ? `<section class="wrap sec">${head(`Alternatives to ${esc(t.name)}`)}${grid(related)}</section>` : ''}`
  }));
}

// ---------- Agents ----------
write('agents/index.html', layout({
  title: 'AI Agents', desc: 'Autonomous AI agents that research, code, automate and act for you.', active: '/agents/', body: `
<section class="wrap sec page-head"><h1>🤖 AI agents</h1><p class="sub">Agents go beyond chat: they plan, use tools and finish multi-step tasks on their own.</p>${filterBar()}${grid(tools.filter(isAgent))}</section>`
}));

// ---------- Search ----------
write('search/index.html', layout({
  title: 'Search AI tools', body: `
<section class="wrap sec page-head"><h1>Find your match</h1>
<form class="hero-search left" id="search-form"><span class="si">⌕</span><input id="q" name="q" placeholder="${esc(H.searchPlaceholder)}" autofocus><button>${esc(H.searchButton || 'Search')}</button></form>
<p class="count" id="search-info"></p><div class="grid" id="results"></div></section>
<script>window.TOOLS=${JSON.stringify(tools.map(t => ({ slug: t.slug, name: t.name, short: t.short, pricing: t.pricing, tags: t.tags, popular: t.popular, featured: t.featured, dom: domain(t.url), catName: catBySlug[t.category]?.name, icon: catBySlug[t.category]?.icon, intent: catBySlug[t.category]?.intent, fav: favicon(t) }))).replace(/</g, '\\u003c')};</script>`
}));

// ---------- GitHub trending (auto-updated hourly) ----------
write('github-trending/index.html', layout({
  title: 'Trending AI repos on GitHub', active: '/github-trending/',
  desc: 'New AI repositories on GitHub that are going viral, updated every hour, each with a link and a QR code.', body: `
<section class="wrap sec page-head"><h1>🚀 Going viral on GitHub</h1>
<p class="sub">Updated every hour, automatically. The top 10 first, then up to 100 related new AI repos (ai, llm, agents, chatgpt, machine-learning) from the last 30 days with 100+ stars or stars climbing fast. Tap a card to open it, or grab its QR code.</p>
<div class="repo-tools"><input class="filter-input" id="repo-filter" placeholder="Filter repos..."><span class="count">Last update: ${gh.updated ? esc(gh.updated.replace('T', ' ').slice(0, 16)) + ' UTC' : 'not yet'} · ${repos.length} repos</span></div>
${repos.length ? `<h2 class="list-title">🏆 Top 10 right now</h2><div class="repo-grid">${repos.slice(0, 10).map(repoCard).join('')}</div>` : '<p class="empty">The first scan has not run yet.</p>'}
${repos.length > 10 ? `<h2 class="list-title">🔗 More related AI repos <small>${repos.length - 10} more</small></h2><div class="repo-grid">${repos.slice(10).map(repoCard).join('')}</div>` : ''}
</section>`
}));
// Old URL kept working
write('github-qr/index.html', `<!DOCTYPE html><meta http-equiv="refresh" content="0;url=${u('/github-trending/')}"><link rel="canonical" href="${u('/github-trending/')}">`);

// ---------- Submit ----------
const issueUrl = `https://github.com/${cfg.githubRepo}/issues/new`;
write('submit/index.html', layout({
  title: 'Submit an AI tool', active: '/submit/', body: `
<section class="wrap sec page-head narrow"><h1>Submit an AI tool</h1>
<p class="sub">Tell us about your tool. Once an admin approves it, it goes live automatically within a few minutes.</p>
<form class="card form" id="submit-form">
  <label>Tool name<input name="name" required></label>
  <label>Website URL<input name="url" type="url" required placeholder="https://"></label>
  <label>Category<select name="category">${cats.map(c => `<option value="${c.slug}">${esc(c.name)}</option>`).join('')}</select></label>
  <label>Pricing<select name="pricing"><option value="free">Free</option><option value="freemium" selected>Freemium</option><option value="paid">Paid</option></select></label>
  <label>Short description (one line)<input name="short" maxlength="140" required></label>
  <label>Tags (comma separated)<input name="tags" placeholder="video, editing, agent"></label>
  <button class="btn">Continue to submit</button>
  <p class="hint">You'll finish on GitHub, where submissions are reviewed.</p>
</form></section>
<script>window.ISSUE_URL=${JSON.stringify(issueUrl)};</script>`
}));

// ---------- Guides (written weekly by the SEO agent) ----------
write('guides/index.html', layout({
  title: 'AI Tool Guides', active: '/guides/', desc: 'Plain-English guides and comparisons to help you pick the right AI tool.', body: `
<section class="wrap sec page-head"><h1>📚 Guides</h1><p class="sub">Plain-English guides and comparisons to help you choose.</p>
${guides.length ? `<div class="cat-grid">${guides.map(g => `<a class="card cat-card reveal" href="${u(`/guides/${g.slug}/`)}"><b>${esc(g.title)}</b><p>${esc(g.meta_description)}</p><small>${esc(g.date)} · ${g.picks.length} tools →</small></a>`).join('')}</div>` : '<p class="empty">The first guide is on its way.</p>'}</section>`
}));
for (const g of guides) {
  const picks = g.picks.filter(x => toolBySlug[x.tool_slug]);
  write(`guides/${g.slug}/index.html`, layout({
    title: g.title, desc: g.meta_description, active: '/guides/', body: `
<section class="wrap sec page-head narrow guide"><p class="crumbs"><a href="${u('/guides/')}">Guides</a> / ${esc(g.title)}</p><h1>${esc(g.title)}</h1><p class="count">Updated ${esc(g.date)}</p>
<div class="prose">${paras(g.intro)}</div>
<ol class="toc">${picks.map((x, i) => `<li><a href="#pick-${i + 1}">${esc(toolBySlug[x.tool_slug].name)}</a>: ${esc(x.best_for)}</li>`).join('')}</ol>
${picks.map((x, i) => { const t = toolBySlug[x.tool_slug]; return `<div class="card pick reveal" id="pick-${i + 1}"><div class="tc-head"><span class="logo-box" data-l="${esc(t.name[0])}"><img src="${esc(favicon(t))}" alt="" width="36" height="36" onerror="this.remove()"></span><div class="tc-title"><h2>${i + 1}. ${esc(x.heading)}</h2><small>${badge(t)} · Best for: ${esc(x.best_for)}</small></div></div><div class="prose">${paras(x.why)}</div><a class="btn sm" href="${u(`/tool/${t.slug}/`)}">See ${esc(t.name)} →</a></div>`; }).join('')}
<h2>How to choose</h2><div class="prose">${paras(g.comparison_note)}</div>
<h2>FAQ</h2>${g.faq.map(f => `<details class="faq"><summary>${esc(f.q)}</summary><div class="prose">${paras(f.a)}</div></details>`).join('')}
</section>
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: g.faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }).replace(/</g, '\\u003c')}</script>`
  }));
}

// ---------- Featured badge for makers ----------
const badgeUrl = `${process.env.SITE_URL || ''}${u('/badge/featured.svg')}`;
const badgeLink = `${process.env.SITE_URL || ''}${u('/')}`;
write('badge/index.html', layout({
  title: `Featured on ${cfg.name} badge`, body: `
<section class="wrap sec page-head narrow"><h1>Got featured? Show it off</h1><p class="sub">If your tool or repo is listed on ${esc(cfg.name)}, add this badge to your website or GitHub README.</p>
<p><img src="${u('/badge/featured.svg')}" alt="Featured on ${esc(cfg.name)}" width="220" height="44"></p>
<h3>Markdown (GitHub README)</h3><pre class="code">[![Featured on ${esc(cfg.name)}](${esc(badgeUrl)})](${esc(badgeLink)})</pre>
<h3>HTML</h3><pre class="code">${esc(`<a href="${badgeLink}"><img src="${badgeUrl}" alt="Featured on ${cfg.name}" width="220" height="44"></a>`)}</pre>
</section>`
}));

// ---------- About + 404 ----------
write('about/index.html', layout({
  title: cfg.about?.title || 'About', body: `<section class="wrap sec page-head narrow"><h1>${esc(cfg.about?.title || 'About')}</h1><div class="prose">${paras(cfg.about?.text || cfg.description)}</div></section>`
}));
write('404.html', layout({ title: 'Page not found', body: `<section class="wrap sec page-head narrow"><h1>No match here</h1><p class="sub"><a href="${u('/')}">Go home</a> or <a href="${u('/tools/')}">browse all tools</a>.</p></section>` }));

// ---------- Sitemap ----------
const pages = ['/', '/tools/', '/categories/', '/agents/', '/github-trending/', '/guides/', '/submit/', '/about/', '/badge/', ...guides.map(g => `/guides/${g.slug}/`),
  ...cats.map(c => `/category/${c.slug}/`), ...tools.map(t => `/tool/${t.slug}/`)];
write('sitemap.txt', pages.map(p => (process.env.SITE_URL || '') + u(p)).join('\n') + '\n');
console.log(`Built ${pages.length + 2} pages into dist/ (base "${BASE || '/'}")`);
