// Checks that every tool URL in data/tools.json still opens and still looks like a live product.
// Prints a Markdown report (for the run summary) and, with --json, one JSON line per tool.
// Many sites block bots (401/403/429), so those count as "blocked bot, probably fine".
// Flags: dead host, 404/410, 5xx, redirect to another domain, and pages that read like
// "shut down", "discontinued", "domain for sale". Run: node scripts/check-links.mjs [--json]
import fs from 'node:fs';
const tools = JSON.parse(fs.readFileSync(new URL('../data/tools.json', import.meta.url))).tools;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';
const host = u => { try { return new URL(u).hostname.replace(/^www\./, '').split('.').slice(-2).join('.'); } catch { return ''; } };
const DEAD_WORDS = /(shut(ting)? down|shutdown|discontinu|sunset|no longer (available|operating|supported|accepting|offered)|closing down|wind(ing)? down|end of life|we have closed|acquired by|domain (is )?for sale|buy this domain|may be for sale|parked free|hugedomains)/i;
async function check(t) {
  try {
    const res = await fetch(t.url, { redirect: 'follow', headers: { 'User-Agent': UA, Accept: 'text/html,*/*' }, signal: AbortSignal.timeout(25000) });
    const html = (await res.text().catch(() => '')).slice(0, 200000);
    const title = (html.match(/<title[^>]*>([^<]{0,140})/i) || [])[1]?.replace(/\s+/g, ' ').trim() || '';
    const moved = host(res.url) && host(res.url) !== host(t.url);
    const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const m = text.match(DEAD_WORDS); const dead = !!m; const snippet = m ? text.slice(Math.max(0, m.index - 90), m.index + 90) : '';
    let verdict = 'ok';
    if ([401, 403, 429].includes(res.status)) verdict = 'blocked-bot';
    else if (res.status >= 400) verdict = 'broken';
    else if (dead) verdict = 'maybe-dead';
    else if (moved) verdict = 'moved';
    return { status: res.status, final: res.url, title, verdict, snippet };
  } catch (e) { return { status: e.cause?.code || e.name, final: '', title: '', verdict: 'broken' }; }
}
const rows = [];
for (let i = 0; i < tools.length; i += 12) {
  const batch = tools.slice(i, i + 12);
  (await Promise.all(batch.map(check))).forEach((r, j) => rows.push({ slug: batch[j].slug, name: batch[j].name, url: batch[j].url, ...r }));
}
if (process.argv.includes('--json')) { for (const r of rows) console.log('LINKCHECK ' + JSON.stringify(r)); }
const bad = rows.filter(r => r.verdict !== 'ok');
const md = [`## Tool link check`, ``, `Checked ${rows.length} tools: ${rows.filter(r => r.verdict === 'ok').length} ok, ${bad.length} need a look.`, ``];
if (bad.length) md.push('| Tool | URL | Result | Status | Ends up at |', '|---|---|---|---|---|', ...bad.map(r => `| ${r.name} | ${r.url} | ${r.verdict} | ${r.status} | ${r.final} |`));
const out = md.join('\n') + '\n';
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, out); else console.log(out);
