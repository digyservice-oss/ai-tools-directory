// 🧠 Jarvis (team lead): checks the roadmap, reads what every agent did this week,
// updates task status, and writes a weekly report with the next actions for you.
import { z } from 'zod';
import { ask, log, publish, readJSON, recentLogs, writeJSON, writeText, today } from '../lib/core.mjs';

const Report = z.object({
  summary: z.string().describe('3-4 lines, Hinglish, what happened this week'),
  wins: z.array(z.string()), problems: z.array(z.string()),
  task_updates: z.array(z.object({ id: z.string(), status: z.enum(['todo', 'doing', 'done', 'blocked']), note: z.string() })),
  your_actions: z.array(z.string()).describe('max 5 things the human owner should do next week, most important first, Hinglish'),
  agent_changes: z.array(z.string()).describe('suggested tweaks to agent settings, if any'),
});

export async function run() {
  const roadmap = readJSON('growth/roadmap.json');
  const logs = recentLogs(7);
  const metrics = {
    tools: readJSON('data/tools.json').tools.length,
    trending_repos: readJSON('data/github-qr.json', { repos: [] }).repos.length,
    guides: (await import('node:fs')).readdirSync(new URL('../../data/guides/', import.meta.url)).filter(f => f.endsWith('.json')).length,
    posts_this_week: logs.filter(l => l.agent === 'social' && l.message.startsWith('Published')).length,
    errors_this_week: logs.filter(l => l.level === 'error').length,
  };
  const r = await ask({
    system: 'You are Jarvis, the team lead of a small AI growth team (Tool Scout, Social Creator, SEO Writer, Newsletter Editor, Outreach Manager). You keep the owner focused on what moves traffic. Be direct and brief.',
    prompt: `Roadmap: ${JSON.stringify(roadmap)}\nThis week's metrics: ${JSON.stringify(metrics)}\nActivity log (last 7 days): ${JSON.stringify(logs.slice(-200))}\nUpdate task statuses only for task ids that exist. Human-owned tasks stay todo unless the log shows proof.`,
    schema: Report, effort: 'high',
  });
  const ids = new Map(roadmap.phases.flatMap(ph => ph.tasks).map(t => [t.id, t]));
  for (const u of r.task_updates) { const t = ids.get(u.id); if (t && !(t.owner === 'human' && u.status === 'done')) { t.status = u.status; t.note = u.note; } }
  roadmap.lastReview = today();
  writeJSON('growth/roadmap.json', roadmap);
  const md = `# Jarvis weekly report: ${today()}\n\n${r.summary}\n\n**Numbers:** ${metrics.tools} tools · ${metrics.trending_repos} trending repos · ${metrics.guides} guides · ${metrics.posts_this_week} posts this week\n\n## ✅ Wins\n${r.wins.map(x => `- ${x}`).join('\n') || '-'}\n\n## ⚠️ Problems\n${r.problems.map(x => `- ${x}`).join('\n') || '-'}\n\n## 👉 Aapke liye agle kaam\n${r.your_actions.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n\n## 🔧 Agent tweaks\n${r.agent_changes.map(x => `- ${x}`).join('\n') || '-'}\n`;
  writeText(`growth/reports/${today()}.md`, md);
  await publish({ agent: 'jarvis', kind: 'report', title: `Weekly report ${today()}`, text: md });
  log('jarvis', 'Weekly report written', { file: `growth/reports/${today()}.md` });
}
