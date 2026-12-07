// 📰 Newsletter Editor: weekly digest of the top GitHub AI repos and new tools.
import { z } from 'zod';
import { ask, log, publish, readJSON, writeText, SITE_URL, today } from '../lib/core.mjs';

const Issue = z.object({ subject: z.string(), preheader: z.string(), intro: z.string(), repo_blurbs: z.array(z.object({ full_name: z.string(), blurb: z.string() })), tool_blurbs: z.array(z.object({ slug: z.string(), blurb: z.string() })), outro: z.string() });

export async function run() {
  const repos = readJSON('data/github-qr.json', { repos: [] }).repos.slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const tools = readJSON('data/tools.json').tools.filter(t => (t.added || '') >= weekAgo).slice(0, 8);
  const guides = (await import('node:fs')).readdirSync(new URL('../../data/guides/', import.meta.url)).filter(f => f.endsWith('.json')).map(f => readJSON(`data/guides/${f}`)).filter(g => g.date >= weekAgo);
  const n = await ask({
    system: 'You are the Newsletter Editor. You write a warm, quick-to-read weekly email in simple English that busy people actually open.',
    prompt: `Write this week's issue. One-line blurb (max 25 words) for each repo and tool.\nTop GitHub AI repos: ${JSON.stringify(repos.map(r => ({ full_name: r.full_name, description: r.description, stars: r.stars, stars_per_day: r.stars_per_day })))}\nNew tools: ${JSON.stringify(tools.map(t => ({ slug: t.slug, name: t.name, short: t.short, pricing: t.pricing })))}`,
    schema: Issue,
  });
  const rm = new Map(repos.map(r => [r.full_name, r])), tm = new Map(tools.map(t => [t.slug, t]));
  const md = `# ${n.subject}\n_${n.preheader}_\n\n${n.intro}\n\n## 🚀 Top AI repos on GitHub this week\n${n.repo_blurbs.filter(b => rm.has(b.full_name)).map((b, i) => `${i + 1}. **[${b.full_name}](${rm.get(b.full_name).url})** (⭐ ${rm.get(b.full_name).stars.toLocaleString('en-US')}): ${b.blurb}`).join('\n')}\n\n${n.tool_blurbs.length ? `## 🆕 New on ${SITE_URL.replace(/^https?:\/\//, '')}\n${n.tool_blurbs.filter(b => tm.has(b.slug)).map(b => `- **[${tm.get(b.slug).name}](${SITE_URL}/tool/${b.slug}/)**: ${b.blurb}`).join('\n')}\n\n` : ''}${guides.length ? `## 📚 New guides\n${guides.map(g => `- [${g.title}](${SITE_URL}/guides/${g.slug}/)`).join('\n')}\n\n` : ''}${n.outro}\n\n[See all trending repos](${SITE_URL}/github-trending/)\n`;
  const file = `growth/newsletters/${today()}.md`;
  writeText(file, md);
  // Optional: send through Buttondown (set BUTTONDOWN_API_KEY). Saved as a draft there unless NEWSLETTER_SEND=1.
  if (process.env.BUTTONDOWN_API_KEY) {
    const r = await fetch('https://api.buttondown.com/v1/emails', { method: 'POST', headers: { Authorization: `Token ${process.env.BUTTONDOWN_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ subject: n.subject, body: md, status: process.env.NEWSLETTER_SEND === '1' ? 'about_to_send' : 'draft' }) });
    log('newsletter', `Buttondown ${r.ok ? 'ok' : 'failed ' + r.status}`);
  }
  await publish({ agent: 'newsletter', kind: 'newsletter', title: n.subject, text: md });
  log('newsletter', `Wrote issue: ${n.subject}`, { file });
}
