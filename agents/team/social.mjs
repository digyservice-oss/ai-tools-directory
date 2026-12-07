// 📣 Social Creator: one post a day about the hottest new GitHub AI repo,
// with a ready-to-post image card (QR included) and captions for every platform.
import { z } from 'zod';
import { ask, config, log, publish, readJSON, writeJSON, SITE_URL, today } from '../lib/core.mjs';
import { makeCard } from '../lib/card.mjs';

const Post = z.object({
  hook: z.string().describe('3-6 word attention line for the image, English'),
  x_post: z.string().describe('X/Twitter post, English, max 260 chars incl. link placeholder {LINK}'),
  instagram_caption: z.string().describe('Hinglish caption with 5-8 hashtags and "Link in bio"'),
  linkedin_post: z.string().describe('English, 3 short paragraphs, professional, with {LINK}'),
  whatsapp_telegram: z.string().describe('Hinglish, short, emoji ok, with {LINK}'),
  reel_script: z.string().describe('30-second Hinglish reel script: hook, 3 beats, call to action'),
});

export async function run() {
  const state = readJSON('growth/state.json', {});
  state.postedRepos ||= [];
  const repos = readJSON('data/github-qr.json', { repos: [] }).repos;
  const n = config.agents.social.postsPerRun || 1;
  const picks = repos.filter(r => !state.postedRepos.includes(r.full_name)).slice(0, n);
  if (!picks.length) return log('social', 'Nothing new to post');

  for (const r of picks) {
    const post = await ask({
      system: 'You are the Social Creator. You write scroll-stopping, honest posts about new AI projects. Clear benefit first, no hype words like "revolutionary", no false claims.',
      prompt: `Write today's "Viral AI repo of the day" posts about this GitHub project. Use only these facts:\n${JSON.stringify({ name: r.full_name, description: r.description, stars: r.stars, stars_per_day: r.stars_per_day, language: r.language, topics: r.topics, created: r.created_at.slice(0, 10) })}\nThe link {LINK} goes to our GitHub trending page.`,
      schema: Post,
    });
    const img = `public/social/${today()}-${r.full_name.replace('/', '__')}.png`;
    makeCard({ kicker: 'VIRAL AI REPO OF THE DAY', title: r.name, subtitle: `by ${r.owner}`, description: r.description || post.hook,
      stats: [{ value: r.stars.toLocaleString('en-US'), label: 'GitHub stars' }, { value: `+${Math.round(r.stars_per_day)}`, label: 'stars per day' }, { value: r.language || 'AI', label: 'language' }],
      qrFile: r.qr, footer: 'Scan to open on GitHub', outRel: img });
    const link = `${SITE_URL}/github-trending/`;
    const imgUrl = `${SITE_URL}/${img.replace(/^public\//, '')}`;
    const f = s => s.replaceAll('{LINK}', link);
    const text = `${f(post.whatsapp_telegram)}`;
    const full = `## WhatsApp / Telegram\n${text}\n\n## X\n${f(post.x_post)}\n\n## Instagram\n${post.instagram_caption}\n\n## LinkedIn\n${f(post.linkedin_post)}\n\n## Reel script\n${post.reel_script}\n\nImage: ${imgUrl}\nRepo: ${r.url}`;
    // The image goes live with the next site deploy, so channels get the draft text + image URL.
    await publish({ agent: 'social', kind: 'social', title: `Viral AI repo: ${r.full_name}`, text, draftText: full, image: imgUrl, platforms: { x: f(post.x_post), instagram: post.instagram_caption, linkedin: f(post.linkedin_post), whatsapp: text } });
    state.postedRepos.push(r.full_name);
  }
  state.postedRepos = state.postedRepos.slice(-500);
  writeJSON('growth/state.json', state);
}
