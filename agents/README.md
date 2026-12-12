# 🤖 RightToolFor.Me growth agent team

Six Claude-powered agents that run the growth roadmap (`growth/roadmap.json`) on autopilot.

| Agent | When | What it does | Output |
|---|---|---|---|
| 🧠 **Jarvis** (team lead) | Mondays | Reads the roadmap + what every agent did, updates task status, writes your weekly to-do list | `growth/reports/`, Telegram DM |
| 🔭 **Tool Scout** | Daily | Finds new AI tools (Hugging Face trending + GitHub feed), adds up to 5 clean listings | `data/tools.json` (live on site) |
| 📣 **Social Creator** | Daily | "Viral AI repo of the day": 1080×1080 image card with QR + captions for X, Instagram, LinkedIn, WhatsApp/Telegram + a Hinglish reel script | `public/social/`, `growth/outbox/`, Telegram channel |
| 🔍 **SEO Writer** | Mondays | One guide/comparison page from the topic queue, using only tools in the directory | `data/guides/` → `/guides/` pages |
| 📰 **Newsletter Editor** | Mondays | Weekly digest: top 10 repos + new tools + new guides | `growth/newsletters/`, Buttondown (optional) |
| 🤝 **Outreach Manager** | Mondays | Drafts "you're featured" notes for makers (with the badge) + Product Hunt / Show HN / Reddit launch kit | `growth/outreach/` (you send these) |

**Auto mode** (`autoMode: true` in `growth/agents.config.json`, editable in `/admin/` → Growth agents): agents publish to the site and to any channel you've connected without asking. Outreach to other people is always a draft for you to send, so nobody gets spammed in your name.

Model: Claude Opus 5.5 (`claude-opus-5-5`) with server-side refusal fallback. Change `model` / `effort` in the config.

## Turn it on (GitHub Actions, now)
1. Get a Claude API key: https://platform.claude.com/settings/keys
2. Repo → Settings → Secrets and variables → Actions → **New repository secret** `ANTHROPIC_API_KEY`.
3. Optional channels:
   - Telegram: secret `TELEGRAM_BOT_TOKEN` (from @BotFather), variable `TELEGRAM_CHAT_ID` (e.g. `@righttoolforme`, bot must be channel admin), variable `TELEGRAM_ADMIN_CHAT_ID` (your own chat id, for Jarvis reports).
   - Instagram / X / LinkedIn / WhatsApp: secret `PUBLISH_WEBHOOK_URL` pointing to an n8n / Make / Zapier webhook. It receives `{agent, kind, title, text, platforms:{x, instagram, linkedin, whatsapp}, image}` and posts it.
   - Newsletter: secret `BUTTONDOWN_API_KEY` (issues are saved as drafts there).
   - Variable `SITE_URL` once you have a custom domain.
4. Actions → **Growth agent team** → Run workflow → `all` to test.

## Move to Jarvis VPS (later)
```bash
git clone git@github.com:digyservice-oss/ai-tools-directory.git && cd ai-tools-directory
cp .env.example .env && nano .env          # add ANTHROPIC_API_KEY etc.
npm ci && agents/jarvis-run.sh all          # test once
crontab -e
# 9:00 AM IST daily and 10:00 AM IST Mondays (server in UTC):
30 3 * * *  /path/ai-tools-directory/agents/jarvis-run.sh daily  >> /var/log/righttoolforme.log 2>&1
30 4 * * 1  /path/ai-tools-directory/agents/jarvis-run.sh weekly >> /var/log/righttoolforme.log 2>&1
```
The server needs push access (a deploy key with write access). Then disable the **Growth agent team** workflow in GitHub so the agents don't run twice. The hourly GitHub scan + site deploy keep running on GitHub.
