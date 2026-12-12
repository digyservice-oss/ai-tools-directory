#!/usr/bin/env node
// Data Entry Agent: reads rows (CSV / Excel / Google Sheet) and fills them into a web form, one by one.
//   node src/agent.mjs --config configs/demo-csv.json [--headless] [--limit 5] [--retry-failed] [--reset] [--dry-run] [--only KEY]
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { loadRows } from './sources.mjs';
import { Progress } from './progress.mjs';
import { runStep, checkSuccess } from './actions.mjs';

function parseArgs(argv) {
  const a = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (!t.startsWith('--')) { a._.push(t); continue; }
    const k = t.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--') && ['config', 'limit', 'only', 'slow-mo'].includes(k)) { a[k] = next; i++; }
    else a[k] = true;
  }
  return a;
}

const args = parseArgs(process.argv.slice(2));
if (args.help || !(args.config || args._[0])) {
  console.log(`Data Entry Agent

Usage: node src/agent.mjs --config <file.json> [options]

  --headless       run without showing the browser
  --headed         always show the browser (overrides config)
  --limit N        only enter N rows this run
  --only KEY       only the row whose key column equals KEY
  --retry-failed   try rows that failed earlier again
  --reset          forget progress and start from row 1
  --dry-run        read data and print every step, but fill nothing
  --slow-mo MS     slow every browser action down (to watch it)
`);
  process.exit(args.help ? 0 : 1);
}

// secrets (passwords, API tokens) live in a .env file next to package.json, never in the config
for (const envFile of [path.resolve('.env'), new URL('../.env', import.meta.url).pathname]) {
  try {
    for (const line of (await fs.readFile(envFile, 'utf8')).split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][\w]*)\s*=\s*(.*?)\s*$/);
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  } catch { /* no .env */ }
}

const configPath = path.resolve(args.config || args._[0]);
const baseDir = path.dirname(configPath);
const cfg = JSON.parse(await fs.readFile(configPath, 'utf8'));
const jobName = cfg.name ?? path.basename(configPath, '.json');
const out = cfg.output ?? {};
const progressFile = path.resolve(baseDir, out.progressFile ?? `../runs/${jobName}/progress.json`);
const reportFile = path.resolve(baseDir, out.reportFile ?? `../runs/${jobName}/report.csv`);
const screenshotsDir = path.resolve(baseDir, out.screenshotsDir ?? `../runs/${jobName}/screenshots`);
const logFile = path.resolve(baseDir, out.logFile ?? `../runs/${jobName}/agent.log`);
await fs.mkdir(screenshotsDir, { recursive: true });

const logLines = [];
const log = msg => { console.log(msg); logLines.push(`[${new Date().toISOString()}] ${msg}`); };
const flushLog = () => fs.appendFile(logFile, logLines.splice(0).join('\n') + '\n').catch(() => {});

// ---------- 1. read data ----------
log(`▶ Job "${jobName}"`);
const rows = await loadRows(cfg.source, baseDir);
log(`  Read ${rows.length} rows from ${cfg.source.type} source`);
if (!rows.length) { log('  Nothing to do.'); process.exit(0); }

const keyCol = cfg.keyColumn;
if (keyCol && !(keyCol in rows[0])) throw new Error(`keyColumn "${keyCol}" not in data. Columns: ${Object.keys(rows[0]).join(', ')}`);
const keyOf = (r, i) => (keyCol ? String(r[keyCol]) : `row-${(i ?? rows.indexOf(r)) + 2}`); // row-2 = first data row in Excel
const keys = rows.map((r, i) => keyOf(r, i));
const dupes = keys.filter((k, i) => keys.indexOf(k) !== i);
if (dupes.length) log(`  ⚠ Duplicate keys in "${keyCol}": ${[...new Set(dupes)].join(', ')} (only the first of each will be entered)`);

const progress = await new Progress(progressFile).load();
if (args.reset) { progress.data.rows = {}; await progress.save(); log('  Progress reset.'); }

// ---------- 2. validate required columns before opening the browser ----------
const required = cfg.required ?? [];
for (const [i, r] of rows.entries()) {
  const missing = required.filter(c => String(r[c] ?? '').trim() === '');
  if (missing.length && progress.status(keyOf(r, i)) !== 'done') {
    await progress.mark(keyOf(r, i), 'failed', { error: `Missing required: ${missing.join(', ')}`, attempts: 0 });
  }
}

// ---------- 3. decide which rows to run ----------
const seen = new Set();
let queue = rows.map((r, i) => ({ row: r, key: keyOf(r, i) })).filter(({ key }) => {
  if (seen.has(key)) return false; seen.add(key);
  const st = progress.status(key);
  if (args.only) return key === String(args.only);
  if (st === 'done') return false;
  if (st === 'failed') {
    const e = progress.data.rows[key]?.error ?? '';
    if (e.startsWith('Missing required')) return false; // fix the data first
    return !!args['retry-failed'];
  }
  return true;
});
if (args.limit) queue = queue.slice(0, Number(args.limit));
const before = progress.summary([...new Set(keys)]);
log(`  Status before run: ${before.done} done, ${before.failed} failed, ${before.pending} pending. Running ${queue.length} now.`);
if (!queue.length) {
  await progress.writeReport(reportFile, rows, r => keyOf(r));
  log(`  Nothing pending. ${before.failed ? 'Use --retry-failed to try failed rows again. ' : ''}Report: ${reportFile}`);
  await flushLog();
  process.exit(0);
}

// ---------- 4. browser (skipped in API mode: Tally / Zoho / webhooks need no browser) ----------
const b = cfg.browser ?? {};
const allSteps = [...(cfg.login?.steps ?? []), ...(cfg.perRow?.steps ?? cfg.steps ?? [])];
const needsBrowser = cfg.mode !== 'api' && allSteps.some(s => s.action !== 'http');
const headless = args.headed ? false : (args.headless ?? b.headless ?? false);
const launchOpts = {
  headless,
  slowMo: Number(args['slow-mo'] ?? b.slowMo ?? 0),
  executablePath: b.executablePath ?? process.env.CHROMIUM_PATH ?? undefined,
};
let context, browser, page;
if (!needsBrowser) { /* API only */ }
else if (b.userDataDir) {
  // keeps cookies between runs, so a portal you logged into once stays logged in
  context = await chromium.launchPersistentContext(path.resolve(baseDir, b.userDataDir), { ...launchOpts, viewport: b.viewport ?? { width: 1280, height: 900 } });
} else {
  browser = await chromium.launch(launchOpts);
  context = await browser.newContext({ viewport: b.viewport ?? { width: 1280, height: 900 } });
}
if (context) {
  page = context.pages()[0] ?? await context.newPage();
  page.on('dialog', d => { log(`    ℹ page dialog: ${d.message()}`); d.accept().catch(() => {}); });
}
const closeAll = async () => { await context?.close(); await browser?.close(); };
const shot = async file => { if (page) await page.screenshot({ path: file, fullPage: true }).catch(() => {}); };

const ctx = {
  baseDir, screenshotsDir, headless, log, env: cfg.env ?? {},
  dryRun: !!args['dry-run'], stepTimeout: cfg.stepTimeout ?? 10000,
};

let stopping = false;
process.on('SIGINT', () => { if (stopping) process.exit(130); stopping = true; log('\n  ⏹ Stopping after the current row… (Ctrl+C again to quit now)'); });

// ---------- 5. login once ----------
if (cfg.login?.steps?.length) {
  log('  Login steps…');
  try {
    // already logged in from last time (browser.userDataDir keeps the session)? then skip login
    let skip = false;
    if (page && cfg.login.alreadyLoggedIn?.url) {
      await runStep(page, { action: 'goto', url: cfg.login.alreadyLoggedIn.url }, {}, { ...ctx, rowKey: 'login', captured: {} });
      skip = await page.locator(cfg.login.alreadyLoggedIn.selector).first().isVisible({ timeout: 3000 }).catch(() => false);
      if (skip) log('  Already logged in, skipping login.');
    }
    if (!skip) for (const s of cfg.login.steps) await runStep(page, s, {}, { ...ctx, rowKey: 'login', captured: {} });
    if (!skip && cfg.login.success && page) await checkSuccess(page, cfg.login.success, {}, ctx);
  } catch (e) {
    log(`  ✖ Login failed: ${e.message.split('\n')[0]}`);
    await shot(path.join(screenshotsDir, 'login-failed.png'));
    await closeAll(); await flushLog();
    process.exit(2);
  }
}

// ---------- 6. enter every row ----------
const retries = cfg.retries ?? 2;
const steps = cfg.perRow?.steps ?? cfg.steps ?? [];
if (!steps.length) throw new Error('config.perRow.steps is empty: tell the agent which fields to fill');
let n = 0, ok = 0, bad = 0;
for (const { row, key } of queue) {
  if (stopping) break;
  n++;
  log(`\n  [${n}/${queue.length}] ${key}`);
  let lastErr;
  for (let attempt = 1; attempt <= retries + 1; attempt++) {
    const captured = {};
    try {
      for (const s of steps) await runStep(page, s, row, { ...ctx, rowKey: key, captured });
      if (!ctx.dryRun && page) await checkSuccess(page, cfg.perRow?.success ?? cfg.success, row, ctx);
      const attempts = (progress.data.rows[key]?.attempts ?? 0) + 1;
      if (!ctx.dryRun) await progress.mark(key, 'done', { attempts, error: '', result: Object.values(captured).join(' | ') });
      log(`    ✔ ${ctx.dryRun ? 'dry run ok' : 'done'}${Object.keys(captured).length ? ` (${Object.entries(captured).map(([k, v]) => `${k}: ${v}`).join(', ')})` : ''}`);
      lastErr = null; ok++;
      break;
    } catch (e) {
      lastErr = e;
      const msg = e.message.split('\n')[0];
      log(`    ✖ attempt ${attempt}/${retries + 1}: ${msg}`);
      await shot(path.join(screenshotsDir, `${String(key).replace(/[^\w.-]+/g, '_')}-attempt${attempt}.png`));
      if (e.formRejected) break;
      if (e.message.includes('not found in data') || e.message.includes('Unknown action') || e.message.includes('needs a visible browser')) break; // config mistake: retry won't help
      if (attempt <= retries) await new Promise(r => setTimeout(r, 1500 * attempt));
    }
  }
  if (lastErr) {
    bad++;
    if (ctx.dryRun) continue;
    const attempts = (progress.data.rows[key]?.attempts ?? 0) + 1;
    await progress.mark(key, 'failed', { attempts, error: lastErr.message.split('\n')[0].slice(0, 300) });
  }
  if (cfg.delayBetweenRowsMs) await new Promise(r => setTimeout(r, cfg.delayBetweenRowsMs));
  await flushLog();
}

await closeAll();

// ---------- 7. report ----------
await progress.writeReport(reportFile, rows, r => keyOf(r));
const after = progress.summary([...new Set(keys)]);
log(`\n■ This run: ${ok} ${ctx.dryRun ? 'checked' : 'entered'}, ${bad} failed.`);
log(`  Overall: ${after.done} done, ${after.failed} failed, ${after.pending} pending (of ${after.total}).`);
log(`  Report: ${path.relative(process.cwd(), reportFile)}`);
if (after.failed) log(`  Screenshots of failures: ${path.relative(process.cwd(), screenshotsDir)}  ·  rerun with --retry-failed after fixing`);
await flushLog();
process.exit(bad && !ok ? 1 : 0);

