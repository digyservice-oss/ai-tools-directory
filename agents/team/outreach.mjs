// 🤝 Outreach Manager: drafts friendly "you're featured" notes for makers + launch posts.
// It never sends messages to strangers by itself: you (or Jarvis, with your OK) send them.
import { z } from 'zod';
import { ask, config, log, readJSON, writeJSON, writeText, SITE_URL, today } from '../lib/core.mjs';

const Out = z.object({
  notes: z.array(z.object({ full_name: z.string(), channel: z.enum(['github_issue', 'x_reply', 'email']), message: z.string().describe('short, friendly, no ask for money; mention the badge snippet once') })),
  launch_posts: z.object({ product_hunt_tagline: z.string(), product_hunt_description: z.string(), show_hn_title: z.string(), show_hn_text: z.string(), reddit_title: z.string(), reddit_text: z.string() }),
});

export async function run() {
  const state = readJSON('growth/state.json', {});
  state.contacted ||= [];
  const max = config.agents.outreach.maxContactsPerRun || 10;
  const repos = readJSON('data/github-qr.json', { repos: [] }).repos.filter(r => !state.contacted.includes(r.full_name)).slice(0, max);
  const tools = readJSON('data/tools.json').tools.length;
  const badge = (name) => `[![Featured on ${readJSON('site.config.json').name}](${SITE_URL}/badge/featured.svg)](${SITE_URL}/github-trending/)`;
  const o = await ask({
    system: 'You are the Outreach Manager. You write short, genuine notes to open-source makers telling them their project is featured, and honest launch posts. No spam tone, no fake urgency.',
    prompt: `Makers to notify (their repo is in our hourly "Going viral on GitHub" list): ${JSON.stringify(repos.map(r => ({ full_name: r.full_name, description: r.description, stars: r.stars })))}\nBadge markdown they can add to their README: ${badge()}\nAlso draft launch posts for ${SITE_URL}: ${tools} AI tools, 12 categories, hourly GitHub AI trending feed with QR codes, free.`,
    schema: Out,
  });
  const md = `# Outreach drafts ${today()}\n\n> Review and send by hand (or approve them in Jarvis). Badge:\n> \`${badge()}\`\n\n${o.notes.map(n => `## ${n.full_name} (${n.channel})\nhttps://github.com/${n.full_name}\n\n${n.message}\n`).join('\n')}\n# Launch kit\n\n**Product Hunt tagline:** ${o.launch_posts.product_hunt_tagline}\n\n${o.launch_posts.product_hunt_description}\n\n**Show HN:** ${o.launch_posts.show_hn_title}\n\n${o.launch_posts.show_hn_text}\n\n**Reddit:** ${o.launch_posts.reddit_title}\n\n${o.launch_posts.reddit_text}\n`;
  writeText(`growth/outreach/${today()}.md`, md);
  state.contacted.push(...repos.map(r => r.full_name));
  state.contacted = state.contacted.slice(-1000);
  writeJSON('growth/state.json', state);
  log('outreach', `Drafted ${o.notes.length} maker notes + launch kit`, { file: `growth/outreach/${today()}.md` });
}
