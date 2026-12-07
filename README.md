# MatchMyAI: AI tools directory

Static AI tools directory, built with plain Node (no framework) and hosted free on GitHub Pages.

## What's inside
- **Pages:** home, all tools (Free / Freemium / Paid / Popular / Featured filters), 12 category pages, a page per tool, AI agents, search, GitHub trending, submit, about.
- **GitHub trending (auto, hourly):** `scripts/scan-github.mjs` searches all of GitHub for repos with topics `ai, llm, agents, chatgpt, machine-learning`, created in the last 30 days, with 100+ stars or 15+ stars/day (viral). Each repo gets an image card, a link and a QR code (`public/qr/<owner>__<repo>.svg`, labelled with the repo name). Repos older than 30 days drop off by themselves.
- **Admin panel:** `/admin/` on the live site (Sveltia CMS). Edit tools, categories, site name, colours, header menu, footer, home page text and about page. Saving commits to this repo and the site rebuilds in about 2 minutes.
- **Tool submissions:** the Submit page opens a pre-filled GitHub issue. Add the `approved` label to the issue and the tool is added and published automatically.

## Admin login (one-time setup)
1. Create a fine-grained GitHub token: https://github.com/settings/personal-access-tokens/new
   - Repository access: only `ai-tools-directory`
   - Permissions: **Contents: Read and write**
2. Open `https://<your-site>/admin/`, choose **Sign in with token**, paste the token.

## Where things live
| What | File |
|---|---|
| Site name, colours, menu, footer, hero text | `site.config.json` |
| Tools | `data/tools.json` |
| Categories | `data/categories.json` |
| GitHub trending data (auto) | `data/github-qr.json` |
| Page templates | `scripts/build.mjs` |
| Styles / effects | `public/css/style.css`, `public/js/app.js` |

## Run locally
```bash
npm install
npm run scan     # optional: refresh GitHub trending (set GITHUB_TOKEN for higher limits)
npm run build    # writes dist/
npx serve dist
```

## Automation
`.github/workflows/site.yml` runs on every push and every hour: scan GitHub → commit new data/QR codes → build → deploy to GitHub Pages.
`.github/workflows/add-tool.yml` adds approved tool submissions.

## 🤖 Growth agent team
Six Claude agents (Jarvis lead, Tool Scout, Social Creator, SEO Writer, Newsletter Editor, Outreach Manager) run the growth roadmap on autopilot. Setup, channels and moving them to your own server: [agents/README.md](agents/README.md).
