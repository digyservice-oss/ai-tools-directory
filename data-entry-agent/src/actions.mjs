// Step runner: turns one config step + one data row into Playwright actions.
import path from 'node:path';
import readline from 'node:readline/promises';

const TRUTHY = new Set(['1', 'y', 'yes', 'true', 'haan', 'ha', 'han', 'x', '✓', 'on', 'checked']);

function formatDate(value, fmt) {
  const s = String(value).trim();
  let y, m, d;
  let mt;
  if ((mt = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) [, y, m, d] = mt;          // 2026-12-31
  else if ((mt = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) [, d, m, y] = mt; // 31/12/2026 (Indian style)
  else return s;
  const p = n => String(n).padStart(2, '0');
  return fmt.replace('YYYY', y).replace('MM', p(m)).replace('DD', p(d));
}

const FILTERS = {
  upper: v => v.toUpperCase(),
  lower: v => v.toLowerCase(),
  trim: v => v.trim(),
  digits: v => v.replace(/\D/g, ''),
  title: v => v.toLowerCase().replace(/\b\w/g, c => c.toUpperCase()),
  date: (v, arg) => formatDate(v, arg || 'YYYY-MM-DD'),
  default: (v, arg) => (v === '' ? arg ?? '' : v),
  xml: v => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;'),
  json: v => JSON.stringify(v).slice(1, -1),
  number: v => v.replace(/[^\d.-]/g, ''),
};

/** Render every string inside an object / array (for JSON API bodies). */
export function renderDeep(obj, row, env) {
  if (typeof obj === 'string') return render(obj, row, env);
  if (Array.isArray(obj)) return obj.map(x => renderDeep(x, row, env));
  if (obj && typeof obj === 'object') return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, renderDeep(v, row, env)]));
  return obj;
}

function pick(obj, dotted) {
  return dotted.split('.').reduce((o, k) => (o == null ? o : o[/^\d+$/.test(k) ? Number(k) : k]), obj);
}

/** API step: send one row to an ERP / CRM / any HTTP endpoint (Tally XML, Zoho REST, webhook…). */
async function httpStep(step, row, ctx) {
  const url = render(step.url, row, ctx.env);
  const headers = renderDeep(step.headers ?? {}, row, ctx.env);
  let body;
  if (step.bodyFile) {
    const fs = await import('node:fs/promises');
    body = render(await fs.readFile(path.resolve(ctx.baseDir, step.bodyFile), 'utf8'), row, ctx.env);
  } else if (typeof step.body === 'string') body = render(step.body, row, ctx.env);
  else if (step.body) { body = JSON.stringify(renderDeep(step.body, row, ctx.env)); headers['Content-Type'] ??= 'application/json'; }
  if (step.bodyType === 'xml') headers['Content-Type'] ??= 'text/xml; charset=utf-8';
  if (step.bodyType === 'form' && step.body && typeof step.body === 'object') {
    body = new URLSearchParams(renderDeep(step.body, row, ctx.env)).toString();
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
  }
  if (ctx.dryRun) { ctx.log(`      ${step.method ?? 'POST'} ${url}\n      ${String(body ?? '').slice(0, 400)}`); return; }
  const res = await fetch(url, { method: step.method ?? 'POST', headers, body, signal: AbortSignal.timeout(step.timeout ?? 30000) });
  const text = await res.text();
  const okStatus = step.expectStatus ? [].concat(step.expectStatus).includes(res.status) : res.ok;
  if (!okStatus) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
  for (const bad of [].concat(step.failIfContains ?? [])) if (text.includes(bad)) throw new Error(`Response says error: ${text.slice(0, 200)}`);
  for (const re of [].concat(step.failIfMatches ?? [])) if (new RegExp(re).test(text)) throw new Error(`Response says error: ${(text.match(/<LINEERROR>([^<]*)/) ?? [])[1] ?? text.slice(0, 200)}`);
  for (const good of [].concat(step.expectContains ?? [])) if (!text.includes(render(good, row))) throw new Error(`Expected "${good}" in response: ${text.slice(0, 200)}`);
  for (const c of [].concat(step.capture ?? [])) {
    let v;
    if (c.jsonPath) { try { v = pick(JSON.parse(text), c.jsonPath); } catch { v = undefined; } }
    else if (c.regex) v = (text.match(new RegExp(c.regex)) ?? [])[1];
    if (v !== undefined) ctx.captured[c.as ?? 'result'] = typeof v === 'object' ? JSON.stringify(v) : String(v);
  }
}

/** "{{First Name}} {{Last Name|upper}}" -> filled text. Unknown columns throw so typos are caught early. */
export function render(template, row, env = {}) {
  if (template == null) return '';
  return String(template).replace(/\{\{\s*([^}|]+?)\s*((?:\|[^}]+)?)\}\}/g, (_, col, pipes) => {
    let v;
    if (col.startsWith('env.')) v = process.env[col.slice(4)] ?? env[col.slice(4)] ?? '';
    else if (col in row) v = String(row[col] ?? '');
    else throw new Error(`Column "${col}" not found in data. Columns: ${Object.keys(row).join(', ')}`);
    for (const p of pipes.split('|').filter(Boolean)) {
      const [name, ...rest] = p.split(':');
      const f = FILTERS[name.trim()];
      if (!f) throw new Error(`Unknown filter "${name}"`);
      v = f(v, rest.join(':'));
    }
    return v;
  });
}

/** Find the field: by CSS/Playwright selector, label text, placeholder, name attribute, or visible text. */
export function locate(page, step, row) {
  const scope = step.frame ? page.frameLocator(step.frame) : page;
  if (step.selector) return scope.locator(render(step.selector, row)).first();
  if (step.label) return scope.getByLabel(render(step.label, row), { exact: step.exact ?? false }).first();
  if (step.placeholder) return scope.getByPlaceholder(render(step.placeholder, row)).first();
  if (step.name) return scope.locator(`[name="${render(step.name, row)}"]`).first();
  if (step.text) return scope.getByText(render(step.text, row), { exact: step.exact ?? false }).first();
  if (step.role) return scope.getByRole(step.role, { name: render(step.roleName ?? '', row) || undefined }).first();
  throw new Error(`Step "${step.action}" needs selector / label / placeholder / name / text / role`);
}

function conditionMet(step, row) {
  const c = step.onlyIf;
  if (!c) return true;
  const v = String(row[c.column] ?? '');
  if ('equals' in c) return v.toLowerCase() === String(c.equals).toLowerCase();
  if ('notEmpty' in c) return c.notEmpty ? v.trim() !== '' : v.trim() === '';
  if ('in' in c) return c.in.map(x => String(x).toLowerCase()).includes(v.toLowerCase());
  return true;
}

export async function runStep(page, step, row, ctx) {
  if (!conditionMet(step, row)) return;
  const timeout = step.timeout ?? ctx.stepTimeout;
  const value = 'value' in step ? render(step.value, row, ctx.env) : undefined;
  const skipEmpty = step.skipIfEmpty ?? true;
  const label = `${step.action} ${step.selector ?? step.label ?? step.placeholder ?? step.name ?? step.text ?? step.url ?? ''}`.trim();
  if (value === '' && skipEmpty && ['fill', 'type', 'select', 'radio', 'upload'].includes(step.action)) { ctx.log(`    · ${label} (empty, skipped)`); return; }
  ctx.log(`    · ${label}${value !== undefined ? ` = "${step.secret ? '••••' : value}"` : ''}`);
  if (step.action === 'http') return httpStep(step, row, ctx);
  if (ctx.dryRun && !(step.action === 'goto' || (step.action === 'wait' && step.ms))) return;

  switch (step.action) {
    case 'goto': {
      let url = render(step.url, row, ctx.env);
      if (/^\.{1,2}\//.test(url)) url = 'file://' + path.resolve(ctx.baseDir, url); // local demo pages
      await page.goto(url, { waitUntil: step.waitUntil ?? 'domcontentloaded', timeout });
      break;
    }
    case 'fill': {
      if (value === '' && skipEmpty) return;
      const el = locate(page, step, row);
      await el.fill(value, { timeout });
      break;
    }
    case 'type': { // types key by key, for forms that block paste or need keystrokes (autocomplete)
      if (value === '' && skipEmpty) return;
      const el = locate(page, step, row);
      await el.click({ timeout });
      if (step.clear !== false) await el.fill('', { timeout });
      await el.pressSequentially(value, { delay: step.delay ?? 40, timeout });
      break;
    }
    case 'select': {
      if (value === '' && skipEmpty) return;
      const el = locate(page, step, row);
      // match option value or visible text (case-insensitive), exact first, then partial
      await el.waitFor({ state: 'attached', timeout });
      const opts = await el.locator('option').evaluateAll(os => os.map(o => ({ value: o.value, label: o.textContent.trim() })));
      const v = value.toLowerCase();
      const hit = opts.find(o => o.value.toLowerCase() === v || o.label.toLowerCase() === v)
        ?? opts.find(o => o.value && o.label.toLowerCase().includes(v));
      if (!hit) throw new Error(`Option "${value}" not found. Options: ${opts.map(o => o.label).filter(Boolean).join(' | ')}`);
      await el.selectOption({ value: hit.value }, { timeout });
      break;
    }
    case 'check': { // value decides: yes/true/1/haan -> tick, anything else -> untick. No value -> always tick.
      const el = locate(page, step, row);
      const on = value === undefined ? true : TRUTHY.has(value.trim().toLowerCase());
      await el.setChecked(on, { timeout });
      break;
    }
    case 'radio': { // pick the radio whose value or label matches the cell
      if (value === '' && skipEmpty) return;
      const scope = step.frame ? page.frameLocator(step.frame) : page;
      const group = render(step.name ?? '', row);
      let el = scope.locator(`input[type=radio][name="${group}"][value="${value}" i]`);
      if (!(await el.count())) el = scope.getByRole('radio', { name: value, exact: false });
      await el.first().check({ timeout });
      break;
    }
    case 'click':
      await locate(page, step, row).click({ timeout });
      break;
    case 'press':
      if (step.selector || step.label || step.name) await locate(page, step, row).press(step.key, { timeout });
      else await page.keyboard.press(step.key);
      break;
    case 'upload': {
      if (value === '' && skipEmpty) return;
      const files = value.split(';').map(f => path.resolve(ctx.baseDir, f.trim()));
      await locate(page, step, row).setInputFiles(files, { timeout });
      break;
    }
    case 'wait':
      if (step.ms) await page.waitForTimeout(step.ms);
      else await locate(page, step, row).waitFor({ state: step.state ?? 'visible', timeout });
      break;
    case 'waitForUrl':
      await page.waitForURL(u => u.toString().includes(render(step.contains, row)), { timeout });
      break;
    case 'capture': { // read text from the page (e.g. reference / application number) into the report
      const txt = (await locate(page, step, row).innerText({ timeout })).trim();
      ctx.captured[step.as ?? 'result'] = step.regex ? (txt.match(new RegExp(step.regex)) ?? [txt])[1] ?? txt : txt;
      break;
    }
    case 'eval': // escape hatch: run your own JavaScript in the page (custom widgets, date pickers)
      await page.evaluate(new Function('row', render(step.script, row, ctx.env)), row);
      break;
    case 'screenshot':
      await page.screenshot({ path: path.join(ctx.screenshotsDir, `${ctx.rowKey}-${step.as ?? 'shot'}.png`), fullPage: true });
      break;
    case 'pause': { // human step: captcha, OTP, final review. Only possible with a visible browser.
      if (ctx.headless) throw new Error(`Manual step "${step.message ?? 'pause'}" needs a visible browser (run without --headless)`);
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      await rl.question(`\n  ⏸  ${render(step.message ?? 'Complete the manual step in the browser', row)}, then press Enter… `);
      rl.close();
      break;
    }
    default:
      throw new Error(`Unknown action "${step.action}"`);
  }
}

/** After submit: confirm the entry really went through. */
export async function checkSuccess(page, success, row, ctx) {
  if (!success) return;
  const timeout = success.timeout ?? 15000;
  const checks = [];
  if (success.selector) checks.push(page.locator(render(success.selector, row)).first().waitFor({ state: 'visible', timeout }));
  if (success.text) checks.push(page.getByText(render(success.text, row), { exact: false }).first().waitFor({ state: 'visible', timeout }));
  if (success.urlContains) checks.push(page.waitForURL(u => u.toString().includes(render(success.urlContains, row)), { timeout }));
  if (!checks.length) return;
  // fail fast if the form shows its own error message instead of the confirmation
  let errWatch;
  if (success.errorSelector) {
    errWatch = page.locator(success.errorSelector).filter({ hasText: /\S/ }).first()
      .waitFor({ state: 'visible', timeout }).then(() => { throw new Error('form error'); }, () => new Promise(() => {}));
  }
  try { await Promise.race([Promise.any(checks), ...(errWatch ? [errWatch] : [])]); }
  catch {
    // look for a visible error message to make the failure reason useful
    let reason = '';
    if (success.errorSelector) {
      const err = page.locator(success.errorSelector).first();
      if (await err.isVisible().catch(() => false)) reason = (await err.innerText()).trim();
    }
    const err = new Error(`Success check failed${reason ? `: ${reason}` : ' (no confirmation seen after submit)'}`);
    if (reason) err.formRejected = true; // the site itself said the data is wrong: retrying won't help
    throw err;
  }
}
