#!/usr/bin/env node
// Responsive control panel for the Data Entry Agent (works on phone and laptop).
//   node src/dashboard.mjs            -> http://localhost:3030
// On a VPS: DASHBOARD_HOST=0.0.0.0 DASHBOARD_TOKEN=some-long-secret node src/dashboard.mjs
import http from 'node:http';
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIGS = path.join(ROOT, 'configs');
const DATA = path.join(ROOT, 'data');
const PORT = Number(process.env.DASHBOARD_PORT ?? 3030);
const HOST = process.env.DASHBOARD_HOST ?? '127.0.0.1';
const TOKEN = process.env.DASHBOARD_TOKEN ?? '';
if (!['127.0.0.1', 'localhost', '::1'].includes(HOST) && TOKEN.length < 12) {
  console.error('Refusing to listen on a public address without DASHBOARD_TOKEN (12+ characters).');
  process.exit(1);
}

const runs = new Map(); // job -> { proc, log: [], waiting, startedAt, args }

async function readJson(f) { return JSON.parse(await fs.readFile(f, 'utf8')); }
const safeName = n => /^[\w.-]+$/.test(n) && !n.startsWith('.') ? n : null;

async function jobInfo(file) {
  const cfgPath = path.join(CONFIGS, file);
  const cfg = await readJson(cfgPath);
  const name = cfg.name ?? path.basename(file, '.json');
  const out = cfg.output ?? {};
  const progressFile = path.resolve(CONFIGS, out.progressFile ?? `../runs/${name}/progress.json`);
  const reportFile = path.resolve(CONFIGS, out.reportFile ?? `../runs/${name}/report.csv`);
  let rows = {};
  try { rows = (await readJson(progressFile)).rows ?? {}; } catch {}
  const vals = Object.entries(rows);
  const r = runs.get(file);
  return {
    file, name, mode: cfg.mode === 'api' ? 'API' : 'Browser',
    source: cfg.source?.type + (cfg.source?.path ? ` · ${path.basename(cfg.source.path)}` : cfg.source?.url ? ' · Google Sheet' : ''),
    done: vals.filter(([, v]) => v.status === 'done').length,
    failed: vals.filter(([, v]) => v.status === 'failed').map(([k, v]) => ({ key: k, error: v.error })),
    hasReport: fss.existsSync(reportFile),
    running: !!r?.proc, waiting: !!r?.waiting,
    log: r?.log.slice(-80) ?? [],
  };
}

function startRun(file, opts) {
  const prev = runs.get(file);
  if (prev?.proc) throw new Error('Already running');
  const args = [path.join(ROOT, 'src/agent.mjs'), '--config', path.join(CONFIGS, file)];
  if (opts.headless) args.push('--headless');
  if (opts.dryRun) args.push('--dry-run');
  if (opts.retryFailed) args.push('--retry-failed');
  if (opts.reset) args.push('--reset');
  if (opts.limit) args.push('--limit', String(Number(opts.limit)));
  const proc = spawn(process.execPath, args, { cwd: ROOT, env: process.env, stdio: ['pipe', 'pipe', 'pipe'] });
  const run = { proc, log: [], waiting: false, startedAt: Date.now() };
  runs.set(file, run);
  const onData = d => {
    for (const line of d.toString().split('\n')) {
      if (!line.trim()) continue;
      run.log.push(line);
      if (line.includes('⏸')) run.waiting = true;
    }
    if (run.log.length > 2000) run.log.splice(0, run.log.length - 2000);
  };
  proc.stdout.on('data', onData);
  proc.stderr.on('data', onData);
  proc.on('close', code => { run.log.push(`— finished (exit ${code}) —`); run.proc = null; run.waiting = false; });
}

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function authed(req, url) {
  if (!TOKEN) return true;
  const given = req.headers['x-token'] ?? url.searchParams.get('token') ?? '';
  const a = Buffer.from(String(given)), b = Buffer.from(TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function body(req, limit = 20 * 1024 * 1024) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw new Error('File too large'); chunks.push(c); }
  return Buffer.concat(chunks);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/') return send(res, 200, PAGE, 'text/html; charset=utf-8');
    if (!authed(req, url)) return send(res, 401, { error: 'Wrong or missing token' });

    if (url.pathname === '/api/jobs' && req.method === 'GET') {
      const files = (await fs.readdir(CONFIGS)).filter(f => f.endsWith('.json') && !f.startsWith('_'));
      return send(res, 200, await Promise.all(files.map(f => jobInfo(f).catch(e => ({ file: f, name: f, error: e.message })))));
    }
    const m = url.pathname.match(/^\/api\/jobs\/([^/]+)\/(run|stop|continue|report|upload)$/);
    if (m) {
      const file = safeName(decodeURIComponent(m[1]));
      if (!file || !fss.existsSync(path.join(CONFIGS, file))) return send(res, 404, { error: 'No such job' });
      const action = m[2];
      if (action === 'run' && req.method === 'POST') { startRun(file, JSON.parse((await body(req, 10000)).toString() || '{}')); return send(res, 200, { ok: true }); }
      if (action === 'stop' && req.method === 'POST') { runs.get(file)?.proc?.kill('SIGINT'); return send(res, 200, { ok: true }); }
      if (action === 'continue' && req.method === 'POST') {
        const r = runs.get(file); if (r?.proc) { r.proc.stdin.write('\n'); r.waiting = false; }
        return send(res, 200, { ok: true });
      }
      if (action === 'report' && req.method === 'GET') {
        const cfg = await readJson(path.join(CONFIGS, file));
        const name = cfg.name ?? path.basename(file, '.json');
        const rep = path.resolve(CONFIGS, cfg.output?.reportFile ?? `../runs/${name}/report.csv`);
        res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}-report.csv"` });
        return fss.createReadStream(rep).on('error', () => res.end()).pipe(res);
      }
      if (action === 'upload' && req.method === 'POST') {
        // replace this job's data file with a new CSV / Excel upload
        const orig = String(req.headers['x-filename'] ?? '');
        const ext = path.extname(orig).toLowerCase();
        if (!['.csv', '.xlsx'].includes(ext)) return send(res, 400, { error: 'Only .csv or .xlsx files' });
        const buf = await body(req);
        await fs.mkdir(DATA, { recursive: true });
        const cfgPath = path.join(CONFIGS, file);
        const cfg = await readJson(cfgPath);
        const dest = path.join(DATA, `${path.basename(file, '.json')}${ext}`);
        await fs.writeFile(dest, buf);
        cfg.source = { ...cfg.source, type: ext === '.csv' ? 'csv' : 'excel', path: path.relative(CONFIGS, dest) };
        delete cfg.source.url;
        if (ext === '.csv') delete cfg.source.sheet;
        await fs.writeFile(cfgPath, JSON.stringify(cfg, null, 2));
        return send(res, 200, { ok: true, saved: path.relative(ROOT, dest) });
      }
    }
    send(res, 404, { error: 'Not found' });
  } catch (e) { send(res, 500, { error: e.message }); }
});

server.listen(PORT, HOST, () => console.log(`Data Entry Agent dashboard: http://${HOST === '0.0.0.0' ? 'YOUR-SERVER-IP' : HOST}:${PORT}${TOKEN ? '  (token required)' : ''}`));

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Data Entry Agent</title>
<style>
:root{--bg:#f4f6fb;--card:#fff;--ink:#1c2333;--mut:#5b6478;--line:#e3e7ef;--pri:#1f5eff;--ok:#1a7f45;--bad:#b3261e;--warn:#9a6700}
@media(prefers-color-scheme:dark){:root{--bg:#0f1420;--card:#171e2d;--ink:#e8ecf4;--mut:#9aa4b8;--line:#263045;--pri:#6d93ff;--ok:#4cc38a;--bad:#ff8a80;--warn:#e3b341}}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--ink)}
header{padding:16px 20px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
h1{font-size:1.15rem;margin:0}main{max-width:1100px;margin:auto;padding:16px;display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(min(100%,480px),1fr))}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:12px;min-width:0}
.top{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}.name{font-weight:650;font-size:1.05rem;word-break:break-word}.meta{color:var(--mut);font-size:.85rem}
.badge{font-size:.75rem;padding:3px 8px;border-radius:99px;border:1px solid var(--line);white-space:nowrap}.run{color:var(--pri);border-color:var(--pri)}.wait{color:var(--warn);border-color:var(--warn)}
.stats{display:flex;gap:18px}.stats b{font-size:1.4rem;display:block;font-variant-numeric:tabular-nums}.ok{color:var(--ok)}.bad{color:var(--bad)}
.btns{display:flex;flex-wrap:wrap;gap:8px}button,.btn{font:inherit;font-size:.9rem;min-height:40px;padding:8px 14px;border-radius:9px;border:1px solid var(--line);background:transparent;color:var(--ink);cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}
button.pri{background:var(--pri);border-color:var(--pri);color:#fff}button:disabled{opacity:.45;cursor:not-allowed}button:focus-visible,.btn:focus-visible{outline:2px solid var(--pri);outline-offset:2px}
label.opt{display:flex;gap:6px;align-items:center;font-size:.85rem;color:var(--mut)}
pre{margin:0;background:var(--bg);border:1px solid var(--line);border-radius:9px;padding:10px;max-height:220px;overflow:auto;font-size:.78rem;white-space:pre-wrap;word-break:break-word}
details summary{cursor:pointer;color:var(--mut);font-size:.88rem}table{width:100%;border-collapse:collapse;font-size:.82rem}td{border-top:1px solid var(--line);padding:6px 4px;vertical-align:top;word-break:break-word}td:first-child{white-space:nowrap;padding-right:10px}
.alert{background:color-mix(in srgb,var(--warn) 15%,transparent);border:1px solid var(--warn);border-radius:9px;padding:10px;display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}
#tok{display:none;gap:8px}#tok input{font:inherit;padding:8px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--ink)}
@media (prefers-reduced-motion:no-preference){.card{transition:border-color .2s}}
</style></head><body>
<header><h1>Data Entry Agent</h1><div id="tok"><input id="tokv" type="password" placeholder="Access token" aria-label="Access token"><button onclick="saveTok()">Save</button></div></header>
<main id="jobs" aria-live="polite"></main>
<script>
let token = localStorage.getItem('dea-token') || '';
const H = () => ({ 'x-token': token });
function saveTok(){ token = document.getElementById('tokv').value; localStorage.setItem('dea-token', token); load(); }
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const open = new Set();
async function api(p, opts = {}) { const r = await fetch(p, { ...opts, headers: { ...H(), ...(opts.headers || {}) } }); if (r.status === 401) { document.getElementById('tok').style.display = 'flex'; throw new Error('token'); } const j = await r.json(); if (!r.ok) alert(j.error); return j; }
async function run(f, extra) {
  const c = document.querySelector('[data-f="' + CSS.escape(f) + '"]');
  const o = { headless: c.querySelector('.hl').checked, limit: c.querySelector('.lim').value || undefined, ...extra };
  if (o.reset && !confirm('Progress saaf ho jayegi aur sab rows dobara bhari jayengi. Pakka?')) return;
  await api('/api/jobs/' + encodeURIComponent(f) + '/run', { method: 'POST', body: JSON.stringify(o) }); load();
}
async function act(f, a) { await api('/api/jobs/' + encodeURIComponent(f) + '/' + a, { method: 'POST' }); load(); }
async function upload(f, input) {
  const file = input.files[0]; if (!file) return;
  const j = await api('/api/jobs/' + encodeURIComponent(f) + '/upload', { method: 'POST', body: file, headers: { 'x-filename': file.name } });
  if (j.ok) alert('Data file saved: ' + j.saved); load();
}
function card(j) {
  if (j.error) return '<section class="card"><div class="name">' + esc(j.file) + '</div><div class="bad">Config error: ' + esc(j.error) + '</div></section>';
  const f = esc(j.file), q = "'" + j.file.replace(/'/g, "\\\\'") + "'";
  return '<section class="card" data-f="' + f + '">' +
    '<div class="top"><div><div class="name">' + esc(j.name) + '</div><div class="meta">' + esc(j.mode) + ' · ' + esc(j.source) + '</div></div>' +
    (j.waiting ? '<span class="badge wait">Waiting for you</span>' : j.running ? '<span class="badge run">Running</span>' : '<span class="badge">Idle</span>') + '</div>' +
    (j.waiting ? '<div class="alert"><span>Browser mein manual step (captcha / OTP) poora karein, phir Continue dabayein.</span><button class="pri" onclick="act(' + q + ',\\'continue\\')">Continue</button></div>' : '') +
    '<div class="stats"><div><b class="ok">' + j.done + '</b><span class="meta">Done</span></div><div><b class="bad">' + j.failed.length + '</b><span class="meta">Failed</span></div></div>' +
    '<div class="btns">' +
      (j.running ? '<button onclick="act(' + q + ',\\'stop\\')">Stop</button>' :
      '<button class="pri" onclick="run(' + q + ',{})">Start</button><button onclick="run(' + q + ',{retryFailed:true})"' + (j.failed.length ? '' : ' disabled') + '>Retry failed</button>' +
      '<button onclick="run(' + q + ',{dryRun:true})">Test (dry run)</button><button onclick="run(' + q + ',{reset:true})">Start over</button>') +
      (j.hasReport ? '<a class="btn" href="/api/jobs/' + encodeURIComponent(j.file) + '/report?token=' + encodeURIComponent(token) + '">Report CSV</a>' : '') +
    '</div>' +
    '<div class="btns"><label class="opt"><input type="checkbox" class="hl"' + (j.mode === 'API' ? ' checked disabled' : '') + '> Browser chhupa ke chalao</label>' +
    '<label class="opt">Limit <input class="lim" type="number" min="1" style="width:70px" aria-label="Row limit"></label>' +
    '<label class="opt">Nayi data file <input type="file" accept=".csv,.xlsx" onchange="upload(' + q + ',this)"' + (j.running ? ' disabled' : '') + '></label></div>' +
    (j.failed.length ? '<details' + (open.has(j.file + 'f') ? ' open' : '') + ' ontoggle="tg(this,' + q + ',\\'f\\')"><summary>Failed rows (' + j.failed.length + ')</summary><table>' + j.failed.map(x => '<tr><td>' + esc(x.key) + '</td><td>' + esc(x.error) + '</td></tr>').join('') + '</table></details>' : '') +
    (j.log.length ? '<details' + (open.has(j.file + 'l') || j.running ? ' open' : '') + ' ontoggle="tg(this,' + q + ',\\'l\\')"><summary>Live log</summary><pre>' + esc(j.log.join('\\n')) + '</pre></details>' : '') +
  '</section>';
}
const opts = {};
document.addEventListener('change', e => { const c = e.target.closest('[data-f]'); if (!c) return; opts[c.dataset.f] = { hl: c.querySelector('.hl').checked, lim: c.querySelector('.lim').value }; });
function tg(el, f, k) { el.open ? open.add(f + k) : open.delete(f + k); }
async function load() {
  if (document.activeElement && document.activeElement.matches('input')) return; // don't redraw while typing
  try {
    const jobs = await api('/api/jobs');
    document.getElementById('jobs').innerHTML = jobs.map(card).join('') || '<p>configs/ folder mein koi job nahi mila.</p>';
    document.querySelectorAll('pre').forEach(p => p.scrollTop = p.scrollHeight);
    document.querySelectorAll('[data-f]').forEach(c => { const o = opts[c.dataset.f]; if (!o) return; const h = c.querySelector('.hl'); if (!h.disabled) h.checked = o.hl; c.querySelector('.lim').value = o.lim; });
  } catch {}
}
load(); setInterval(load, 2000);
</script></body></html>`;
