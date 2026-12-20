(function () {
  const B = window.BASE || '';
  const root = document.documentElement;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Light / dark switch (remembered on this device)
  document.querySelector('.mode-btn')?.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next; localStorage.setItem('mode', next);
  });

  // Mobile menu + dropdowns on touch
  const menuBtn = document.querySelector('.menu-btn');
  menuBtn?.addEventListener('click', () => { root.style.setProperty('--nav-top', document.querySelector('.topbar').getBoundingClientRect().bottom + 'px'); const open = document.body.classList.toggle('nav-open'); menuBtn.setAttribute('aria-expanded', open); });
  // Touch screens (phones, tablets, "desktop site" mode): a tap on the name (Tools, Categories, ...) opens that page,
  // a tap on the arrow next to it opens or closes its list.
  const touch = matchMedia('(hover: none), (pointer: coarse)').matches || 'ontouchstart' in window;
  document.querySelectorAll('.has-menu > .nav-link').forEach(a => a.addEventListener('click', e => {
    if (innerWidth > 960 && !touch) return;
    const r = a.getBoundingClientRect();
    if (!(e.target.closest('.chev') || e.clientX > r.right - 44)) return;
    e.preventDefault();
    const item = a.parentElement, open = !item.classList.contains('open');
    document.querySelectorAll('.has-menu.open').forEach(o => o.classList.remove('open'));
    if (open) item.classList.add('open'); else a.blur();
    a.setAttribute('aria-expanded', open);
  }));
  document.addEventListener('click', e => { if (!e.target.closest('.has-menu')) document.querySelectorAll('.has-menu.open').forEach(o => { o.classList.remove('open'); o.querySelector('.nav-link')?.setAttribute('aria-expanded', 'false'); }); });

  // Sticky header shadow + reading progress bar
  const bar = document.querySelector('.topbar'), prog = document.querySelector('.progress');
  const onScroll = () => {
    bar?.classList.toggle('scrolled', scrollY > 8);
    const h = document.documentElement.scrollHeight - innerHeight;
    prog?.style.setProperty('--p', h > 0 ? Math.min(1, scrollY / h) : 0);
  };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  // Scroll reveal
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -40px 0px' }) : null;
  document.querySelectorAll('.reveal').forEach(el => io ? io.observe(el) : el.classList.add('in'));

  // Spotlight that follows the mouse on cards
  document.addEventListener('pointermove', e => {
    const c = e.target.closest && e.target.closest('.card'); if (!c) return;
    const r = c.getBoundingClientRect(); c.style.setProperty('--mx', (e.clientX - r.left) + 'px'); c.style.setProperty('--my', (e.clientY - r.top) + 'px');
  });

  // Typewriter for the hero ("I need an AI that can ...")
  const rot = document.querySelector('.rotator');
  if (rot && !reduce) {
    let words = []; try { words = JSON.parse(rot.dataset.words || '[]'); } catch {}
    const out = rot.querySelector('.rot-text');
    if (words.length > 1) {
      let w = 0, i = words[0].length, del = true;
      const tick = () => {
        const word = words[w];
        if (del) { i--; out.textContent = word.slice(0, i); if (i <= 0) { del = false; w = (w + 1) % words.length; } setTimeout(tick, 35); }
        else { i++; out.textContent = words[w].slice(0, i); if (i >= words[w].length) { del = true; setTimeout(tick, 1900); } else setTimeout(tick, 60); }
      };
      setTimeout(tick, 2200);
    }
  }

  // Count-up stats
  document.querySelectorAll('[data-count]').forEach(el => {
    const n = +el.dataset.count; if (!n || reduce) return; let i = 0; const step = Math.max(1, Math.ceil(n / 40));
    const t = setInterval(() => { i = Math.min(n, i + step); el.textContent = i + (i === n && n > 20 ? '+' : ''); if (i === n) clearInterval(t); }, 25);
  });

  // "/" focuses search
  document.addEventListener('keydown', e => {
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { const i = document.querySelector('.finder input[name=q], .nav-search input'); if (i) { e.preventDefault(); i.focus(); } }
    if (e.key === 'Escape') document.body.classList.remove('nav-open');
  });

  // Listing filters: price chips, category select, sort
  const fbar = document.getElementById('filters');
  if (fbar) {
    const gridEl = fbar.nextElementSibling?.classList.contains('grid') ? fbar.nextElementSibling : document.querySelector('.grid');
    const cards = [...gridEl.querySelectorAll('.tool-card')];
    const count = document.getElementById('count'), catSel = document.getElementById('cat-filter'), sortSel = document.getElementById('sort');
    let f = 'all';
    const apply = () => {
      let n = 0; const cat = catSel?.value || '';
      fbar.querySelectorAll('.chips button').forEach(b => b.classList.toggle('on', b.dataset.f === f));
      cards.forEach(c => {
        const okF = f === 'all' || c.dataset.pricing === f || (f === 'popular' && (c.dataset.popular === '1' || c.dataset.featured === '1')) || (f === 'featured' && c.dataset.featured === '1');
        const show = okF && (!cat || c.dataset.cat === cat);
        c.style.display = show ? '' : 'none'; if (show) { n++; c.classList.add('in'); }
      });
      const s = sortSel?.value || 'rank';
      if (sortSel && sortSel.dataset.touched) {
        const sorted = [...cards].sort((a, b) => s === 'az' ? a.dataset.name.localeCompare(b.dataset.name) : s === 'new' ? (b.dataset.added || '').localeCompare(a.dataset.added || '') : (+b.dataset.rank - +a.dataset.rank) || a.dataset.name.localeCompare(b.dataset.name));
        sorted.forEach(c => gridEl.appendChild(c));
      }
      if (count) count.textContent = n + ' tools';
      const p = new URLSearchParams(); if (f !== 'all') p.set('f', f); if (cat) p.set('cat', cat); if (s !== 'rank') p.set('sort', s);
      history.replaceState(null, '', p.toString() ? '?' + p : location.pathname);
    };
    fbar.addEventListener('click', e => { const b = e.target.closest('.chips button'); if (!b) return; f = b.dataset.f; apply(); });
    catSel?.addEventListener('change', apply);
    sortSel?.addEventListener('change', () => { sortSel.dataset.touched = 1; apply(); });
    const q = new URLSearchParams(location.search);
    f = q.get('f') || q.get('pricing') || 'all';
    if (catSel && q.get('cat')) catSel.value = q.get('cat');
    if (sortSel && q.get('sort')) { sortSel.value = q.get('sort'); sortSel.dataset.touched = 1; }
    apply();
  }

  // Search page: plain-language matching with a budget filter
  if (window.TOOLS) {
    const form = document.getElementById('search-form'), input = document.getElementById('q'), out = document.getElementById('results'), info = document.getElementById('search-info');
    const STOP = new Set(['a', 'an', 'the', 'to', 'for', 'of', 'and', 'my', 'me', 'i', 'want', 'need', 'make', 'from', 'with', 'in', 'on', 'tool', 'tools', 'ai', 'that', 'can', 'do', 'help', 'app', 'best', 'free', 'some', 'into', 'turn', 'get']);
    const budget = () => form.querySelector('input[name=p]:checked')?.value || '';
    const run = () => {
      const q = input.value, p = budget();
      const terms = q.toLowerCase().split(/[^a-z0-9+#.-]+/).filter(w => w && !STOP.has(w));
      const scored = window.TOOLS.filter(t => !p || t.pricing === p).map(t => {
        const hay = [t.name, t.short, t.catName, t.intent, ...(t.tags || [])].join(' ').toLowerCase();
        let s = 0, hit = 0;
        for (const w of terms) {
          const stem = w.length > 4 ? w.replace(/(ing|ers|er|es|s)$/, '') : w;
          if (!hay.includes(stem)) continue; hit++;
          if (t.name.toLowerCase().includes(stem)) s += 5; if ((t.tags || []).some(g => g.includes(stem))) s += 3; if ((t.intent || '').toLowerCase().includes(stem)) s += 2; s += 1;
        }
        if (terms.length && !hit) return null;
        return { t, s: s + hit * 3 + (t.popular ? 1 : 0) + (t.featured ? 1.5 : 0), hit };
      }).filter(Boolean).sort((a, b) => b.s - a.s);
      const top = scored[0]?.s || 1;
      info.textContent = terms.length ? `${scored.length} tools match "${q}"${p ? ` (${p})` : ''}` : `All ${scored.length} ${p || ''} tools`;
      // Our own software (from /software/apps.json) comes first when the words fit.
      const soft = (window.SOFTWARE || []).filter(a => terms.length && terms.some(w => { const stem = w.length > 4 ? w.replace(/(ing|ers|er|es|s)$/, '') : w; return a.hay.includes(stem); }));
      const softHtml = soft.map(a => `<a class="card tool-card in" style="--cc:var(--primary)" href="${B}/software/"><div class="tc-head"><span class="logo-box" data-l="${esc(a.name[0])}"><img src="${esc(B + '/software/' + a.icon)}" alt="" width="40" height="40" onerror="this.remove()"></span><div class="tc-title"><h3>${esc(a.name)}</h3><small>Our software</small></div><span class="badge b-free">${esc(a.badge || 'Ours')}</span></div><p>${esc(a.line)}</p><div class="tc-foot">${a.price ? `<span class="badge b-paid">${esc(a.price)} ${esc(a.price_note || '')}</span>` : ''}<span class="cat"><i></i>Software</span><span class="go">↗</span></div></a>`).join('');
      if (soft.length) info.textContent = `${soft.length} of our software + ` + info.textContent;
      out.innerHTML = softHtml + scored.map(({ t, s }) => `<a class="card tool-card in" style="--cc:${esc(t.cc || 'var(--primary)')}" href="${B}/tool/${t.slug}/"><div class="tc-head"><span class="logo-box" data-l="${esc(t.name[0])}"><img src="${esc(t.fav)}" alt="" width="40" height="40" onerror="this.remove()"></span><div class="tc-title"><h3>${esc(t.name)}</h3><small>${esc(t.dom)}</small></div>${terms.length ? `<span class="badge b-free" title="How well it matches your words">${Math.max(35, Math.round(100 * s / top))}% fit</span>` : ''}</div><p>${esc(t.short)}</p><div class="tc-foot"><span class="badge b-${esc(t.pricing)}">${esc(t.pricing[0].toUpperCase() + t.pricing.slice(1))}</span><span class="cat"><i></i>${esc(t.catName || '')}</span><span class="go">↗</span></div></a>`).join('') || (softHtml ? '' : '<p class="empty">No match yet. Try other words, like "video", "logo" or "emails".</p>');
    };
    const q0 = new URLSearchParams(location.search);
    input.value = q0.get('q') || '';
    const pv = q0.get('p') || ''; const r = form.querySelector(`input[name=p][value="${pv}"]`); if (r) r.checked = true;
    run();
    input.addEventListener('input', run);
    form.addEventListener('change', run);
    form.addEventListener('submit', e => { e.preventDefault(); const p = new URLSearchParams({ q: input.value }); if (budget()) p.set('p', budget()); history.replaceState(null, '', '?' + p); run(); });
  }

  // Repo / upload filter
  const rf = document.getElementById('repo-filter');
  if (rf) rf.addEventListener('input', () => { const v = rf.value.toLowerCase(); document.querySelectorAll('.repo-card, .upload-card').forEach(c => { const s = c.dataset.name.includes(v); c.style.display = s ? '' : 'none'; if (s) c.classList.add('in'); }); });

  // Share (phone share sheet, or copy the link)
  document.addEventListener('click', async e => {
    const b = e.target.closest('.share'); if (!b) return;
    const data = { title: b.dataset.title, url: b.dataset.url };
    try { if (navigator.share) await navigator.share(data); else { await navigator.clipboard.writeText(data.url); const t = b.textContent; b.textContent = 'Link copied ✓'; setTimeout(() => b.textContent = t, 1500); } } catch {}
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
