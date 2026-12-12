#!/usr/bin/env node
// RightToolFor.Me growth agent team runner.
//   node agents/run.mjs daily      -> scout + social
//   node agents/run.mjs weekly     -> seo + newsletter + outreach + jarvis
//   node agents/run.mjs <agent>    -> one agent: scout | social | seo | newsletter | outreach | jarvis
import { config, hasLLM, log } from './lib/core.mjs';

const TEAM = {
  scout: () => import('./team/scout.mjs'), social: () => import('./team/social.mjs'), seo: () => import('./team/seo.mjs'),
  newsletter: () => import('./team/newsletter.mjs'), outreach: () => import('./team/outreach.mjs'), jarvis: () => import('./team/jarvis.mjs'),
};
const GROUPS = { daily: ['scout', 'social'], weekly: ['seo', 'newsletter', 'outreach', 'jarvis'], all: Object.keys(TEAM) };

const arg = process.argv[2] || 'daily';
const names = GROUPS[arg] || (TEAM[arg] ? [arg] : null);
if (!names) { console.error(`Unknown: ${arg}. Use daily, weekly, all, or one of ${Object.keys(TEAM).join(', ')}`); process.exit(2); }
if (!hasLLM()) { console.log('ANTHROPIC_API_KEY is not set: agents are paused. Add it as a secret to turn them on.'); process.exit(0); }

let failed = 0;
for (const name of names) {
  if (config.agents[name]?.enabled === false) { log(name, 'Disabled in growth/agents.config.json'); continue; }
  try { await (await TEAM[name]()).run(); }
  catch (e) { failed++; log(name, `Failed: ${e.message}`, { level: 'error' }); }
}
process.exit(failed === names.length ? 1 : 0);
