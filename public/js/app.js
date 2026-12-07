(function () {
  const B = window.BASE || '';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Scroll reveal
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -40px 0px' }) : null;
  const observe = root => root.querySelectorAll('.reveal:not(.in)').forEach(el => io ? io.observe(el) : el.classList.add('in'));
  observe(document);

  // Mouse spotlight on cards
  document.addEventListener('pointermove', e => {
    const c = e.target.closest && e.target.closest('.card'); if (!c) return;
    const r = c.getBoundingClientRect(); c.style.setProperty('--mx', (e.clientX - r.left) + 'px'); c.style.setProperty('--my', (e.clientY - r.top) + 'px');
  });

  // Count-up stats
  document.querySelectorAll('[data-count]').forEach(el => {
    const n = +el.dataset.count; if (!n) return; let i = 0; const step = Math.max(1, Math.ceil(n / 40));
    const t = setInterval(() => { i = Math.min(n, i + step); el.textContent = i + (i === n && n > 20 ? '+' : ''); if (i === n) clearInterval(t); }, 25);
  });

  // "/" focuses search
  document.addEventListener('keydown', e => {
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { const i = document.querySelector('.hero-search input, .nav-search input'); if (i) { e.preventDefault(); i.focus(); } }
  });

  // Pricing / popular / featured filter chips
  const bar = document.getElementById('filters');
  if (bar) {
    const cards = [...document.querySelectorAll('.grid .tool-card')];
    const count = document.getElementById('count');
    const apply = f => {
      let n = 0;
      bar.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.f === f));
      cards.forEach(c => {
        const show = f === 'all' || c.dataset.pricing === f || (f === 'popular' && c.dataset.popular === '1') || (f === 'featured' && c.dataset.featured === '1');
        c.style.display = show ? '' : 'none'; if (show) { n++; c.classList.add('in'); }
      });
      count.textContent = n + ' tools';
    };
    bar.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; apply(b.dataset.f); history.replaceState(null, '', b.dataset.f === 'all' ? location.pathname : '?f=' + b.dataset.f); });
    const p = new URLSearchParams(location.search);
    apply(p.get('f') || p.get('pricing') || 'all');
  }

  // Search page
  if (window.TOOLS) {
    const input = document.getElementById('q'), out = document.getElementById('results'), info = document.getElementById('search-info');
    const STOP = new Set(['a', 'an', 'the', 'to', 'for', 'of', 'and', 'my', 'i', 'want', 'make', 'from', 'with', 'in', 'on', 'tool', 'tools', 'ai']);
    const run = q => {
      const terms = q.toLowerCase().split(/[^a-z0-9+#.-]+/).filter(w => w && !STOP.has(w));
      const scored = window.TOOLS.map(t => {
        const hay = [t.name, t.short, t.catName, t.intent, t.pricing, ...(t.tags || [])].join(' ').toLowerCase();
        let s = 0, hit = 0;
        for (const w of terms) {
          const stem = w.length > 4 ? w.replace(/(ing|es|s)$/, '') : w;
          if (!hay.includes(stem)) continue; hit++;
          if (t.name.toLowerCase().includes(stem)) s += 4; if ((t.tags || []).some(g => g.includes(stem))) s += 3; s += 1;
        }
        if (terms.length && !hit) return null;
        return { t, s: s + hit * 2 + (t.popular ? 1 : 0) + (t.featured ? 1 : 0) };
      }).filter(Boolean).sort((a, b) => b.s - a.s);
      info.textContent = terms.length ? `${scored.length} matches for "${q}"` : `All ${scored.length} tools`;
      out.innerHTML = scored.map(({ t }) => `<a class="card tool-card in" href="${B}/tool/${t.slug}/"><div class="tc-head"><span class="logo-box" data-l="${esc(t.name[0])}"><img src="${esc(t.fav)}" alt="" width="36" height="36" onerror="this.remove()"></span><div class="tc-title"><h3>${esc(t.name)}</h3><small>${esc(t.dom)}</small></div></div><p>${esc(t.short)}</p><div class="tc-foot"><span class="badge b-${esc(t.pricing)}">${esc(t.pricing)}</span><span class="cat">${t.icon || ''} ${esc(t.catName || '')}</span><span class="go">→</span></div></a>`).join('') || '<p class="empty">No match yet. Try other words, like "video" or "logo".</p>';
    };
    const q0 = new URLSearchParams(location.search).get('q') || '';
    input.value = q0; run(q0);
    input.addEventListener('input', () => run(input.value));
    document.getElementById('search-form').addEventListener('submit', e => { e.preventDefault(); history.replaceState(null, '', '?q=' + encodeURIComponent(input.value)); run(input.value); });
  }

  // GitHub repo filter
  const rf = document.getElementById('repo-filter');
  if (rf) rf.addEventListener('input', () => { const v = rf.value.toLowerCase(); document.querySelectorAll('.repo-card').forEach(c => { const s = c.dataset.name.includes(v); c.style.display = s ? '' : 'none'; if (s) c.classList.add('in'); }); });

  // Share (native share sheet on phones, copy link elsewhere)
  document.addEventListener('click', async e => {
    const b = e.target.closest('.share'); if (!b) return;
    const data = { title: b.dataset.title, url: b.dataset.url };
    try { if (navigator.share) await navigator.share(data); else { await navigator.clipboard.writeText(data.url); b.textContent = 'Link copied ✓'; setTimeout(() => b.textContent = 'Share', 1500); } } catch {}
  });

  // Submit form -> pre-filled GitHub issue
  const sf = document.getElementById('submit-form');
  if (sf) sf.addEventListener('submit', e => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(sf));
    const p = new URLSearchParams({ template: 'submit-tool.yml', title: 'Add tool: ' + d.name, name: d.name, url: d.url, category: d.category, pricing: d.pricing, short: d.short, tags: d.tags || '' });
    window.open(window.ISSUE_URL + '?' + p.toString(), '_blank', 'noopener');
  });
})();
