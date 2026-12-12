// Checks that every tool URL in data/tools.json still opens. Prints a Markdown report.
// Many sites block bots (403/429), so those count as "probably fine"; only dead hosts,
// 404/410 and 5xx errors are listed as broken. Run: node scripts/check-links.mjs
import fs from 'node:fs';
const tools = JSON.parse(fs.readFileSync(new URL('../data/tools.json', import.meta.url))).tools;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';
async function check(url) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const res = await fetch(url, { method, redirect: 'follow', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
      if (res.status < 400 || [401, 403, 429].includes(res.status)) return { ok: true, status: res.status };
      if (method === 'GET') return { ok: false, status: res.status };
    } catch (e) { if (method === 'GET') return { ok: false, status: e.cause?.code || e.name }; }
  }
}
const broken = [];
for (let i = 0; i < tools.length; i += 10) {
  const batch = tools.slice(i, i + 10);
  const res = await Promise.all(batch.map(t => check(t.url)));
  res.forEach((r, j) => { if (!r.ok) broken.push({ ...batch[j], status: r.status }); });
}
console.log(`## Tool link check\n\nChecked ${tools.length} tools. ${broken.length ? `${broken.length} look broken:` : 'All links look fine.'}\n`);
if (broken.length) console.log('| Tool | URL | Result |\n|---|---|---|\n' + broken.map(t => `| ${t.name} | ${t.url} | ${t.status} |`).join('\n'));
