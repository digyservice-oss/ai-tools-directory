// GitHub tool discovery: finds new AI tool repos across GitHub, keeps the useful ones,
// puts each in the right category and adds it to data/tools.json.
// Settings: site.config.json > githubDiscovery. Memory of what was checked: data/github-discovery.json.
//
// Steps
//  1. Search GitHub by topic for young repos (created in the last `createdWithinDays`) with
//     `minStars`+ stars that were pushed in the last `activeWithinDays`. No forks, archived or template repos.
//  2. Filter out spam and non-tools: block words (jailbreak, cracked, vpn, awesome lists, courses...),
//     no or non-English description, no README, owner account younger than `minOwnerAgeDays`,
//     too few forks for the stars (bought stars), repo names that copy a tool we already list.
//  3. Rank by stars per day and keep the best `maxNewPerRun`.
//  4. Category + tags from topics and description. Listing text is written fresh:
//     by Claude when ANTHROPIC_API_KEY is set (it also drops anything that is not a usable tool),
//     otherwise from a plain template built from facts (kind of tool, language, stars).
//  5. Clean-up: listed GitHub tools whose repo was deleted, archived or idle for `dropIdleDays` are removed.
// Run: GITHUB_TOKEN=... node scripts/discover-tools.mjs [--dry-run]
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const P = f => path.join(ROOT, f);
const readJSON = (f, fb) => { try { return JSON.parse(fs.readFileSync(P(f), 'utf8')); } catch (e) { if (fb !== undefined) return fb; throw e; } };
const DRY = process.argv.includes('--dry-run');
const cfg = readJSON('site.config.json');
const D = {
  enabled: true,
  topics: ['ai-tools', 'ai-agent', 'ai-agents', 'llm', 'generative-ai', 'rag', 'ai-assistant', 'chatgpt', 'text-to-speech', 'image-generation', 'mcp-server', 'local-llm', 'video-generation', 'speech-to-text'],
  minStars: 150, createdWithinDays: 120, activeWithinDays: 21, minOwnerAgeDays: 90, minForkRatio: 0.03,
  maxNewPerRun: 6, dropIdleDays: 180,
  blockWords: ['jailbreak', 'uncensored', 'crack', 'keygen', 'cheat', 'nsfw', 'porn', 'nude', 'deepnude', 'undress', 'vpn', 'airdrop', 'casino', 'betting', 'awesome', 'tutorial', 'course', 'roadmap', 'interview', 'leetcode', 'homework', 'cookbook', 'book', 'survey', 'benchmark', 'dataset', 'free-premium', 'unlimited-free', 'bypass'],
  blockRepos: [],
  ...(cfg.githubDiscovery || {}),
};
if (!D.enabled) { console.log('GitHub discovery is switched off in site.config.json'); process.exit(0); }

const token = process.env.GITHUB_TOKEN;
const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'tools-hub-discovery', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function gh(p, { allow404 = false } = {}) {
  for (let i = 0; i < 3; i++) {
    const res = await fetch(`https://api.github.com/${p}`, { headers });
    if (res.ok) return res.json();
    if (res.status === 404 && allow404) return null;
    if (res.status === 403 || res.status === 429) { await sleep(20000); continue; }
    throw new Error(`GitHub ${p} failed ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  return null;
}

const day = d => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
const today = new Date().toISOString().slice(0, 10);
const slugify = s => String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const db = readJSON('data/tools.json');
const mem = readJSON('data/github-discovery.json', { updated: null, checked: {} });
const known = new Set(db.tools.flatMap(t => [t.slug, (t.url || '').replace(/\/$/, '').toLowerCase(), (t.github || '').toLowerCase()]).filter(Boolean));
const blockRe = new RegExp(`(^|[^a-z])(${D.blockWords.map(w => w.replace(/[^a-z0-9-]/gi, '')).join('|')})([^a-z]|$)`, 'i');
const reject = (r, reason) => { mem.checked[r.full_name.toLowerCase()] = { status: 'skipped', reason, at: today }; };

// ---------- 5. clean-up of GitHub tools we listed earlier ----------
let removed = [];
for (const t of db.tools.filter(t => t.source === 'github-discovery' && t.github)) {
  const r = await gh(`repos/${t.github}`, { allow404: true });
  const idle = r && (Date.now() - Date.parse(r.pushed_at)) / 864e5 > D.dropIdleDays;
  if (!r || r.archived || r.private || idle) removed.push({ slug: t.slug, why: !r ? 'repo gone' : r.archived ? 'archived' : r.private ? 'made private' : `no updates for ${D.dropIdleDays} days` });
  else t.stars = r.stargazers_count;
}
db.tools = db.tools.filter(t => !removed.some(x => x.slug === t.slug));

// ---------- 1. search ----------
const found = new Map();
for (const topic of D.topics) {
  const q = `topic:${topic} created:>=${day(D.createdWithinDays)} pushed:>=${day(D.activeWithinDays)} stars:>=${D.minStars} fork:false archived:false`;
  const res = await gh(`search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=50`);
  for (const r of res?.items || []) found.set(r.full_name.toLowerCase(), r);
  await sleep(2500); // stay well under the search rate limit
}

// ---------- 2. filter ----------
const latin = s => { const letters = (s.match(/\p{L}/gu) || []).length; return letters ? (s.match(/[A-Za-z]/g) || []).length / letters : 0; };
const ownerAge = {};
const candidates = [];
for (const r of [...found.values()].sort((a, b) => b.stargazers_count - a.stargazers_count)) {
  const key = r.full_name.toLowerCase();
  if (mem.checked[key] || D.blockRepos.map(x => x.toLowerCase()).includes(key)) continue;
  if (known.has(key) || known.has(r.html_url.toLowerCase()) || (r.homepage && known.has(r.homepage.replace(/\/$/, '').toLowerCase()))) continue;
  const text = `${r.name} ${r.description || ''} ${(r.topics || []).join(' ')}`;
  if (r.is_template) { reject(r, 'template repo'); continue; }
  if (blockRe.test(text.replace(/[-_]/g, ' ')) || blockRe.test(text)) { reject(r, 'block word'); continue; }
  if (/(official )?(code|implementation) (for|of) (the |our )?(paper|neurips|iclr|icml|cvpr|acl)/i.test(r.description || '')) { reject(r, 'research code'); continue; }
  if (!r.description || r.description.length < 25 || latin(r.description) < 0.7) { reject(r, 'no clear English description'); continue; }
  if (known.has(slugify(r.name))) { reject(r, 'name copies a listed tool'); continue; }
  if (r.forks_count / Math.max(r.stargazers_count, 1) < D.minForkRatio) { reject(r, 'too few forks for its stars'); continue; }
  candidates.push(r);
  if (candidates.length >= D.maxNewPerRun * 4) break;
}
const checked = [];
for (const r of candidates) {
  const owner = r.owner.login;
  if (!(owner in ownerAge)) { const u = await gh(`users/${owner}`, { allow404: true }); ownerAge[owner] = u ? (Date.now() - Date.parse(u.created_at)) / 864e5 : 0; }
  if (r.owner.type !== 'Organization' && ownerAge[owner] < D.minOwnerAgeDays) { reject(r, 'owner account too new'); continue; }
  const readme = await gh(`repos/${r.full_name}/readme`, { allow404: true });
  if (!readme || readme.size < 800) { reject(r, 'no real README'); continue; }
  const ageDays = Math.max(1, (Date.now() - Date.parse(r.created_at)) / 864e5);
  checked.push({ r, perDay: r.stargazers_count / ageDays });
}
checked.sort((a, b) => b.perDay - a.perDay);

// ---------- 4. category, tags and fresh listing text ----------
const CATS = [
  ['voice-music', ['tts', 'text-to-speech', 'speech', 'voice', 'audio', 'music', 'asr', 'whisper', 'transcription', 'speech-to-text', 'podcast', 'song']],
  ['video', ['video', 'ai-video', 'video-generation', 'animation', 'avatar', 'lipsync', 'subtitle', 'subtitles', 'clips', 'youtube']],
  ['design', ['image', 'images', 'diffusion', 'stable-diffusion', 'comfyui', 'design', 'svg', '3d', 'cad', 'photo', 'upscale', 'art', 'drawing', 'flux']],
  ['finance', ['finance', 'trading', 'stock', 'stocks', 'accounting', 'invoice', 'quant', 'investing', 'budget']],
  ['health', ['health', 'medical', 'fitness', 'mental-health', 'clinical', 'nutrition']],
  ['education', ['education', 'tutor', 'study', 'students', 'teacher', 'flashcards', 'quiz', 'research-assistant', 'arxiv']],
  ['writing', ['writing', 'writer', 'translation', 'translate', 'grammar', 'blog', 'copywriting', 'seo', 'markdown', 'novel']],
  ['business', ['automation', 'workflow', 'crm', 'sales', 'marketing', 'email', 'productivity', 'meeting', 'spreadsheet', 'data-analysis', 'scraping', 'scraper', 'excel', 'pdf', 'office']],
  ['coding', ['code', 'coding', 'ide', 'vscode', 'cli', 'devtools', 'developer-tools', 'sdk', 'framework', 'mcp', 'mcp-server', 'copilot', 'programming', 'terminal', 'coding-agent', 'claude-code', 'github']],
  ['ai-assistants-agents', ['agent', 'agents', 'ai-agent', 'ai-agents', 'assistant', 'ai-assistant', 'chatbot', 'autonomous', 'multi-agent', 'browser-use', 'computer-use', 'chat']],
];
// Kind of tool, per category: first entry whose keyword matches wins, else the category default.
const KIND = {
  'voice-music': [[['text-to-speech', 'tts'], 'text-to-speech tool'], [['speech-to-text', 'asr', 'transcription', 'whisper'], 'speech-to-text tool'], [['music', 'song'], 'AI music tool'], [[], 'AI voice and audio tool']],
  video: [[['avatar', 'lipsync'], 'AI avatar video tool'], [['subtitle', 'subtitles'], 'AI subtitle tool'], [[], 'AI video tool']],
  design: [[['3d', 'cad'], 'AI 3D modelling tool'], [['upscale'], 'AI image upscaler'], [['image-generation', 'stable-diffusion', 'diffusion', 'comfyui', 'flux'], 'image generation tool'], [[], 'AI design tool']],
  finance: [[['trading', 'quant'], 'AI trading research tool'], [['accounting', 'invoice'], 'AI accounting tool'], [[], 'AI finance tool']],
  health: [[[], 'AI health tool']],
  education: [[[], 'AI learning tool']],
  writing: [[['translation', 'translate'], 'AI translation tool'], [[], 'AI writing tool']],
  business: [[['scraping', 'scraper'], 'AI web scraping tool'], [['meeting'], 'AI meeting assistant'], [['automation', 'workflow'], 'AI automation tool'], [['pdf', 'office', 'excel', 'spreadsheet'], 'AI document tool'], [[], 'AI productivity tool']],
  coding: [[['coding-agent', 'claude-code'], 'AI coding agent'], [['mcp', 'mcp-server'], 'MCP server that plugs into AI assistants'], [['cli', 'terminal'], 'command-line AI tool'], [[], 'AI developer tool']],
  'ai-assistants-agents': [[['browser-use', 'computer-use'], 'agent that works in the browser for you'], [['rag'], 'tool for chatting with your own documents'], [['chatbot', 'ai-assistant', 'assistant'], 'AI assistant'], [[], 'AI agent']],
  lifestyle: [[[], 'AI lifestyle tool']],
  other: [[['local-llm', 'ollama'], 'tool for running AI models on your own computer'], [['rag'], 'tool for chatting with your own documents'], [[], 'open AI project']],
};
const words = r => new Set([...(r.topics || []), ...`${r.name} ${r.description}`.toLowerCase().split(/[^a-z0-9-]+/)]);
function categorize(r) {
  const topics = new Set(r.topics || []), w = words(r); let best = ['other', 0];
  for (const [slug, keys] of CATS) { const n = keys.reduce((s, k) => s + (topics.has(k) ? 2 : w.has(k) ? 1 : 0), 0); if (n > best[1]) best = [slug, n]; }
  return best[0];
}
const kindOf = (r, cat) => { const w = words(r); return (KIND[cat] || KIND.other).find(([keys]) => !keys.length || keys.some(k => w.has(k)))[1]; };
const ACR = new Set(['ai', 'mcp', 'llm', 'rag', 'tts', 'api', 'ui', 'pdf', 'gpt', 'cli', 'ocr', 'sql', 'seo', 'crm', '3d']);
const prettyName = n => (/[A-Z]/.test(n) ? n : n.split(/[-_]+/).map(x => ACR.has(x) ? x.toUpperCase() : x ? x[0].toUpperCase() + x.slice(1) : x).join(' ')).slice(0, 50);
const listingUrl = r => (/^https:\/\//.test(r.homepage || '') && !/github\.com\/[^/]+\/?$/.test(r.homepage) ? r.homepage.trim() : r.html_url);
const fmt = n => Number(n).toLocaleString('en-US');
function templateListing(r) {
  const category = categorize(r), kind = kindOf(r, category);
  return {
    name: prettyName(r.name),
    short: `A free, open-source ${kind}. ${r.language ? `Built in ${r.language}, with` : 'It has'} ${fmt(r.stargazers_count)} stars on GitHub.`.slice(0, 160),
    category,
    tags: [...new Set([...(r.topics || []).filter(t => t.length <= 20 && !blockRe.test(t)).slice(0, 4), 'open-source'])],
  };
}

let listings = checked.slice(0, D.maxNewPerRun * 2).map(({ r }) => ({ r, ...templateListing(r) }));
const hasLLM = Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
let llmNote = 'template text (no ANTHROPIC_API_KEY)';
if (hasLLM && listings.length) {
  try {
    const { z } = await import('zod');
    const { ask } = await import('../agents/lib/core.mjs');
    const Out = z.object({
      tools: z.array(z.object({
        full_name: z.string(), keep: z.boolean().describe('true only for a working tool or app a person can use today'),
        reason: z.string(), name: z.string(),
        category: z.enum(['ai-assistants-agents', 'writing', 'design', 'video', 'voice-music', 'coding', 'business', 'finance', 'health', 'education', 'lifestyle', 'other']),
        short: z.string().describe('one plain sentence in your own words, max 120 characters, what it does for the user'),
        tags: z.array(z.string()).describe('3-5 lowercase tags'),
      })),
    });
    const out = await ask({
      system: 'You review new GitHub repositories for an AI tools directory. Keep only working, usable AI tools or apps (not lists, courses, papers, research code without an app, clones of other products, or anything shady). Write each listing in your own words; never copy the repo description.',
      prompt: `Repositories (JSON):\n${JSON.stringify(listings.map(({ r }) => ({ full_name: r.full_name, description: r.description, topics: r.topics, language: r.language, stars: r.stargazers_count, homepage: r.homepage })))}`,
      schema: Out, effort: 'low', maxTokens: 6000,
    });
    const by = new Map(out.tools.map(t => [t.full_name.toLowerCase(), t]));
    listings = listings.flatMap(l => {
      const t = by.get(l.r.full_name.toLowerCase());
      if (!t) return [l];
      if (!t.keep) { reject(l.r, `reviewer: ${t.reason}`.slice(0, 120)); return []; }
      return [{ ...l, name: t.name.slice(0, 50), short: t.short.slice(0, 160), category: t.category, tags: [...new Set([...t.tags.slice(0, 5).map(s => s.toLowerCase()), 'open-source'])] }];
    });
    llmNote = 'reviewed and written by Claude';
  } catch (e) { console.warn(`Claude review skipped: ${e.message}`); }
}

// ---------- 3. add the best ones ----------
const added = [];
for (const l of listings) {
  if (added.length >= D.maxNewPerRun) break;
  let slug = slugify(l.name); if (known.has(slug)) slug = slugify(`${l.r.owner.login}-${l.r.name}`);
  if (known.has(slug)) continue;
  db.tools.push({ slug, name: l.name, url: listingUrl(l.r), category: l.category, pricing: 'free', popular: false, featured: false, short: l.short, tags: l.tags, added: today, source: 'github-discovery', github: l.r.full_name, stars: l.r.stargazers_count });
  known.add(slug);
  mem.checked[l.r.full_name.toLowerCase()] = { status: 'added', slug, at: today };
  added.push(`${l.name} (${l.r.full_name}, ${l.category})`);
}

// Forget skip decisions after 60 days so a repo can be looked at again once it has grown.
for (const [k, v] of Object.entries(mem.checked)) if (v.status === 'skipped' && (Date.now() - Date.parse(v.at)) / 864e5 > 60) delete mem.checked[k];
mem.updated = new Date().toISOString();
mem.lastRun = { at: mem.updated, searched: found.size, candidates: checked.length, added, removed, text: llmNote };
if (!DRY) {
  fs.writeFileSync(P('data/tools.json'), JSON.stringify(db, null, 2) + '\n');
  fs.writeFileSync(P('data/github-discovery.json'), JSON.stringify(mem, null, 2) + '\n');
}
console.log(`Searched ${found.size} repos, ${checked.length} passed the checks, added ${added.length}: ${added.join('; ') || 'none'}. Removed ${removed.length}: ${removed.map(x => `${x.slug} (${x.why})`).join('; ') || 'none'}. Text: ${llmNote}.${DRY ? ' (dry run, nothing saved)' : ''}`);
