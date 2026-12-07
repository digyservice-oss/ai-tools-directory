// 🔭 Tool Scout: finds new AI tools people can use and adds them to the directory.
// Sources: Hugging Face trending Spaces + the GitHub trending feed. Claude checks each
// candidate, keeps only real end-user tools, and writes a clean listing.
import { z } from 'zod';
import { ask, config, log, readJSON, writeJSON, slugify, today } from '../lib/core.mjs';

const Pick = z.object({
  tools: z.array(z.object({
    candidate_id: z.string().describe('id of the candidate this listing is based on'),
    name: z.string(), url: z.string(),
    category: z.enum(['ai-assistants-agents', 'writing', 'design', 'video', 'voice-music', 'coding', 'business', 'finance', 'health', 'education', 'lifestyle', 'other']),
    pricing: z.enum(['free', 'freemium', 'paid']),
    short: z.string().describe('one plain sentence, max 110 characters, what it does for the user'),
    tags: z.array(z.string()).describe('3-5 lowercase tags'),
  })),
  skipped: z.array(z.object({ candidate_id: z.string(), reason: z.string() })),
});

async function huggingFaceSpaces() {
  try {
    const r = await fetch('https://huggingface.co/api/spaces?sort=trendingScore&direction=-1&limit=40&full=false');
    if (!r.ok) return [];
    return (await r.json()).map(s => ({ id: `hf:${s.id}`, name: s.id.split('/')[1], url: `https://huggingface.co/spaces/${s.id}`, about: [s.cardData?.title, s.cardData?.short_description].filter(Boolean).join(' - '), likes: s.likes, source: 'Hugging Face Space' }));
  } catch { return []; }
}

export async function run() {
  const db = readJSON('data/tools.json');
  const known = new Set(db.tools.flatMap(t => [t.slug, t.url.replace(/\/$/, '').toLowerCase()]));
  const gh = readJSON('data/github-qr.json', { repos: [] }).repos.slice(0, 30).map(r => ({ id: `gh:${r.full_name}`, name: r.name, url: r.url, about: r.description, stars: r.stars, source: 'GitHub repo' }));
  const candidates = [...(await huggingFaceSpaces()), ...gh].filter(c => !known.has(c.url.toLowerCase()) && !known.has(slugify(c.name)));
  if (!candidates.length) return log('scout', 'No new candidates today');

  const max = config.agents.scout.maxNewToolsPerRun || 5;
  const out = await ask({
    system: 'You are the Tool Scout. You pick AI tools that ordinary people (creators, students, marketers, developers) can actually open and use today, and write short, honest directory listings.',
    prompt: `Pick at most ${max} candidates that are genuinely useful, working AI tools for end users. Skip: libraries without a usable app, research code, datasets, model weights, spam, clones, VPN/proxy, crypto/gambling, adult content, anything unclear. Use the candidate URL as the listing URL. Hugging Face Spaces are free to use; GitHub projects are free (open source).\n\nCandidates (JSON):\n${JSON.stringify(candidates.slice(0, 70))}`,
    schema: Pick,
  });

  const byId = new Map(candidates.map(c => [c.id, c]));
  let added = 0;
  for (const t of out.tools.slice(0, max)) {
    const c = byId.get(t.candidate_id); if (!c) continue;
    const slug = slugify(t.name);
    if (known.has(slug)) continue;
    db.tools.push({ slug, name: t.name, url: c.url, category: t.category, pricing: t.pricing, popular: false, featured: false, short: t.short.slice(0, 140), tags: t.tags.slice(0, 5).map(s => s.toLowerCase()), added: today(), source: 'scout-agent' });
    known.add(slug); added++;
  }
  if (added) writeJSON('data/tools.json', db);
  log('scout', `Added ${added} new tools (checked ${candidates.length} candidates)`, { added, total: db.tools.length });
}
