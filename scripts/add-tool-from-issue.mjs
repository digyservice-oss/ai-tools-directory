// Adds a tool to data/tools.json from an approved "Submit an AI tool" issue.
// Reads the issue body from the ISSUE_BODY env var (GitHub issue form format).
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const body = process.env.ISSUE_BODY || '';
const field = label => {
  const m = body.match(new RegExp(`### ${label}\\s*\\n+([\\s\\S]*?)(?=\\n### |$)`));
  const v = m ? m[1].trim() : '';
  return v === '_No response_' ? '' : v;
};
const cats = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/categories.json'), 'utf8')).categories.map(c => c.slug);
const file = path.join(ROOT, 'data/tools.json');
const db = JSON.parse(fs.readFileSync(file, 'utf8')); const tools = db.tools;
const name = field('Tool name'), url = field('Website URL');
let category = field('Category').toLowerCase().trim(), pricing = field('Pricing').toLowerCase().trim();
if (!name || !/^https?:\/\//.test(url)) { console.error('Missing name or valid URL'); process.exit(1); }
if (!cats.includes(category)) category = 'other';
if (!['free', 'freemium', 'paid'].includes(pricing)) pricing = 'freemium';
const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
if (tools.some(t => t.slug === slug)) { console.log(`Tool "${slug}" already exists, skipping`); process.exit(0); }
tools.push({ slug, name, url, category, pricing, popular: false, featured: false,
  short: field('Short description').slice(0, 160), tags: field('Tags').split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
  added: new Date().toISOString().slice(0, 10) });
fs.writeFileSync(file, JSON.stringify(db, null, 2) + '\n');
console.log(`Added ${name}`);
