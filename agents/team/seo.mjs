// 🔍 SEO Writer: one helpful guide or comparison page a week, built only from tools in our directory.
import { z } from 'zod';
import { ask, config, log, readJSON, writeJSON, slugify, today } from '../lib/core.mjs';

const Guide = z.object({
  title: z.string(), meta_description: z.string().describe('max 155 chars'),
  intro: z.string().describe('2 short paragraphs'),
  picks: z.array(z.object({ tool_slug: z.string(), heading: z.string(), why: z.string().describe('2-3 sentences: who it is for and why'), best_for: z.string() })).describe('3-10 tools from the list only'),
  comparison_note: z.string().describe('1 paragraph on how to choose'),
  faq: z.array(z.object({ q: z.string(), a: z.string() })).describe('3-5 questions people search for'),
});

export async function run() {
  const topics = readJSON('growth/seo-topics.json', { queue: [], done: [] });
  const tools = readJSON('data/tools.json').tools;
  const n = config.agents.seo.guidesPerRun || 1;
  for (let i = 0; i < n && topics.queue.length; i++) {
    const topic = topics.queue.shift();
    const g = await ask({
      system: 'You are the SEO Writer. You write genuinely useful, skimmable buyer guides in plain English for people choosing AI tools. Never mention tools that are not in the list. Never invent prices or features beyond the listing.',
      prompt: `Write a guide page for the search topic: "${topic}".\nOnly use tools from this list (use their slug):\n${JSON.stringify(tools.map(t => ({ slug: t.slug, name: t.name, category: t.category, pricing: t.pricing, short: t.short, tags: t.tags })))}`,
      schema: Guide, effort: 'high',
    });
    const valid = new Set(tools.map(t => t.slug));
    g.picks = g.picks.filter(x => valid.has(x.tool_slug));
    if (g.picks.length < 2) { log('seo', `Skipped "${topic}": not enough matching tools yet`); topics.queue.push(topic); continue; }
    const slug = slugify(topic);
    writeJSON(`data/guides/${slug}.json`, { slug, topic, date: today(), ...g });
    topics.done.push(topic);
    log('seo', `Published guide: ${g.title}`, { slug });
  }
  writeJSON('growth/seo-topics.json', topics);
}
