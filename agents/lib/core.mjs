// Shared helpers for the RightToolFor.Me growth agent team.
// Works the same on GitHub Actions and on your own server (Jarvis VPS).
import fs from 'node:fs';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
export const today = () => new Date().toISOString().slice(0, 10);
export const p = (...a) => path.join(ROOT, ...a);

export const readJSON = (rel, fallback) => {
  try { return JSON.parse(fs.readFileSync(p(rel), 'utf8')); } catch (e) { if (fallback !== undefined) return fallback; throw e; }
};
export const writeJSON = (rel, data) => { fs.mkdirSync(path.dirname(p(rel)), { recursive: true }); fs.writeFileSync(p(rel), JSON.stringify(data, null, 2) + '\n'); };
export const writeText = (rel, text) => { fs.mkdirSync(path.dirname(p(rel)), { recursive: true }); fs.writeFileSync(p(rel), text); };
export const slugify = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);

export const config = readJSON('growth/agents.config.json');
export const site = readJSON('site.config.json');
// Public URL of the site, used in posts and newsletters. Set SITE_URL on the server/Actions.
export const SITE_URL = (process.env.SITE_URL || `https://${site.githubRepo.split('/')[0]}.github.io/${site.githubRepo.split('/')[1]}`).replace(/\/$/, '');

// ---------- activity log (read by Jarvis) ----------
export function log(agent, message, extra = {}) {
  const line = { at: new Date().toISOString(), agent, message, ...extra };
  console.log(`[${agent}] ${message}`);
  fs.mkdirSync(p('growth/logs'), { recursive: true });
  fs.appendFileSync(p('growth/logs', `${today().slice(0, 7)}.jsonl`), JSON.stringify(line) + '\n');
}
export function recentLogs(days = 7) {
  const since = Date.now() - days * 864e5;
  const dir = p('growth/logs');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith('.jsonl')).sort().flatMap(f =>
    fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)))
    .filter(l => Date.parse(l.at) >= since);
}

// ---------- Claude ----------
let client;
export const hasLLM = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

/**
 * Ask Claude for a structured answer that matches a zod schema.
 * Uses Claude Opus 5.5 by default (change "model" in growth/agents.config.json or AGENT_MODEL),
 * with server-side refusal fallback turned on.
 */
export async function ask({ system, prompt, schema, effort, maxTokens = 16000 }) {
  if (globalThis.__agentMockAsk) return globalThis.__agentMockAsk({ system, prompt, schema }); // used by tests only
  if (!hasLLM()) throw new Error('ANTHROPIC_API_KEY is not set');
  client ||= new Anthropic();
  const res = await client.beta.messages.parse({
    model: process.env.AGENT_MODEL || config.model || 'claude-opus-5-5',
    max_tokens: maxTokens,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: effort || config.effort || 'medium', format: betaZodOutputFormat(schema) },
    system: `${system}\n\nYou work for ${site.name} (${SITE_URL}), an AI tools directory. Tagline: "${site.tagline}". Never invent facts, prices, numbers or links: use only the data you are given.`,
    messages: [{ role: 'user', content: prompt }],
  });
  if (res.stop_reason === 'refusal') throw new Error(`Claude declined: ${res.stop_details?.explanation || 'no reason given'}`);
  if (res.stop_reason === 'max_tokens') throw new Error('Answer was cut off (max_tokens)');
  if (!res.parsed_output) throw new Error('Could not parse structured answer');
  return res.parsed_output;
}

// ---------- publishing (optional channels; drafts are always saved) ----------
export async function publish({ agent, kind, text, image, title, draftText, platforms }) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const draft = `growth/outbox/${today()}/${agent}-${kind}-${stamp}.md`;
  writeText(draft, `# ${title || kind}\n\n${image ? `Image: ${image}\n\n` : ''}${draftText || text}\n`);
  const sent = [];
  if (!config.autoMode) { log(agent, `Draft saved (auto mode off): ${draft}`); return { draft, sent }; }

  // Telegram channel (free): set TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID (e.g. @righttoolforme)
  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID && ['social', 'report'].includes(kind)) {
    try {
      const base = `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}`;
      // Public posts go to the channel; reports only to the owner's private chat.
      const chat = kind === 'report' ? process.env.TELEGRAM_ADMIN_CHAT_ID : process.env.TELEGRAM_CHAT_ID;
      if (!chat) throw new Error('no chat id for ' + kind);
      const r = image && /^https?:/.test(image)
        ? await fetch(`${base}/sendPhoto`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, photo: image, caption: text.slice(0, 1000) }) })
        : await fetch(`${base}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text: text.slice(0, 4000) }) });
      if (r.ok) sent.push('telegram'); else log(agent, `Telegram failed: ${r.status}`);
    } catch (e) { log(agent, `Telegram error: ${e.message}`); }
  }
  // Any automation hub (n8n on Jarvis, Make, Zapier...): set PUBLISH_WEBHOOK_URL.
  // It receives JSON and can post to Instagram, X, LinkedIn, WhatsApp, email etc.
  if (process.env.PUBLISH_WEBHOOK_URL) {
    try {
      const r = await fetch(process.env.PUBLISH_WEBHOOK_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent, kind, title, text, platforms, draft: draftText || text, image, site: SITE_URL }) });
      if (r.ok) sent.push('webhook'); else log(agent, `Webhook failed: ${r.status}`);
    } catch (e) { log(agent, `Webhook error: ${e.message}`); }
  }
  log(agent, `Published ${kind}${sent.length ? ` to ${sent.join(', ')}` : ' as draft only (no channel keys set)'}`, { draft });
  return { draft, sent };
}
