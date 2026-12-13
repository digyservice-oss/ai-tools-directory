# RightToolFor.Me: AI tools hub

"Tell us the job. Walk away with the right AI tool." A static AI tools directory built with plain Node (no framework), hosted free on GitHub Pages, with a GitHub Hub that makes a QR code for every new upload.

## What's inside
- **300+ AI tools** in 12 categories, each with its own page, pricing label, alternatives and a QR code of the tool link. All descriptions are our own words.
- **Pages:** home, all tools (+ Free, Freemium, Paid, Popular, Editor's picks, Just added), all categories + 12 category pages, AI agents + 7 agent collections (research, leads & sales, coding, automation, support, browser, content), search with a budget filter and "% fit", GitHub Hub, our uploads, viral on GitHub, leaderboard, free AI courses, articles & guides, community, submit, contact, about, privacy, featured badge, 404, sitemap.
- **Design:** warm paper light mode and a deep green dark mode (visitors switch with the ☀/☾ button), typing hero ("I need an AI that can …"), budget picker, scrolling category marquee, bento category grid, mouse spotlight on cards, scroll reveal, reading progress bar, big outlined footer wordmark.

## Edit anything (no code)
Open `/admin/` on the live site (Sveltia CMS) and sign in with a GitHub token (see below). Saving commits to this repo and the site rebuilds in about 2 minutes. Or edit the files on GitHub directly.

| What | Where |
|---|---|
| Site name, logo text, emoji, tagline | `site.config.json` > name, logoText, logoAccent, logoEmoji |
| **Header menu** (links + dropdowns + big categories menu) | `site.config.json` > `nav` (each item can have `children`; `mega: true` shows all categories) |
| Header button (Submit a tool) | `site.config.json` > `headerCta` |
| Top announcement strip | `site.config.json` > `announcement` |
| **Footer** (about text, link columns, copyright, big wordmark) | `site.config.json` > `footer` |
| Colours for light and dark mode | `site.config.json` > `theme.light` / `theme.dark` |
| Fonts (any Google Font name) | `site.config.json` > `fonts` |
| Home hero text and typing words | `site.config.json` > `hero` |
| Section titles, about, contact, privacy text | `site.config.json` |
| Tools | `data/tools.json` |
| Categories (name, icon, colour) | `data/categories.json` |
| Agent collections | `data/agent-collections.json` |
| Free courses (Learn page) | `data/learn.json` |
| Page templates / styles / effects | `scripts/build.mjs`, `public/css/style.css`, `public/js/app.js` |

### Admin login (one-time setup)
1. Create a fine-grained GitHub token: https://github.com/settings/personal-access-tokens/new
   - Repository access: only `ai-tools-directory`
   - Permissions: **Contents: Read and write**
2. Open `https://<your-site>/admin/`, choose **Sign in with token**, paste the token.

## GitHub Hub: QR code for every new upload
`scripts/scan-uploads.mjs` runs every hour (in `.github/workflows/site.yml`). It looks at every **public** repo on the accounts in `site.config.json` > `githubHub.watch` (default: `digyservice-oss`) plus any `extraRepos`. When a repo is new, or has a new push or release, it makes:
- `public/hub/qr/<repo-name>.png` and `.svg`: a QR code of the repo link, **named after the repository**, with the name printed under it
- `public/hub/cards/<repo-name>.png`: a 1200x630 share image with the name, description, link and QR
- an entry in `data/github-uploads.json`

Then the site rebuilds and the card appears on `/github/uploads/` and the home page. Private repos are skipped (their link would not open for visitors).

**Instant updates (optional):** to update within a minute instead of within the hour, another repo can send a `new-upload` event. Add a secret `HUB_TOKEN` (fine-grained token with *Contents: read and write* on `ai-tools-directory`) to that repo and this workflow to it:
```yaml
on: { push: { branches: [main] }, release: { types: [published] } }
jobs:
  ping:
    runs-on: ubuntu-latest
    steps:
      - run: gh api repos/digyservice-oss/ai-tools-directory/dispatches -f event_type=new-upload
        env: { GH_TOKEN: "${{ secrets.HUB_TOKEN }}" }
```

**Viral on GitHub:** `scripts/scan-github.mjs` also runs hourly and lists new AI repos (topics ai, llm, agents, chatgpt, machine-learning, last 30 days, 100+ stars or 15+ stars/day), each with a QR code in `public/qr/`.

## Daily discovery of new AI tools on GitHub
`scripts/discover-tools.mjs` runs every day (`.github/workflows/discover-tools.yml`, 7:15 AM IST, or by hand from the Actions tab). It:
1. Searches GitHub by topic (ai-agent, llm, rag, text-to-speech, mcp-server and more) for repos created in the last 120 days, updated in the last 21 days, with 150+ stars. No forks, archived or template repos.
2. Skips spam and non-tools: block words (jailbreak, cracked, vpn, awesome lists, courses, datasets...), research code, no English description, no real README, owner accounts younger than 90 days, too few forks for the stars (bought stars), names that copy a tool we already list.
3. Ranks the rest by stars per day and adds up to 6 a day to `data/tools.json`, in the right category, marked Free and open source, with the GitHub link and star count.
4. Removes earlier GitHub finds whose repo was deleted, archived, made private or not updated for 180 days.

Listings are written fresh. With an `ANTHROPIC_API_KEY` repository secret, Claude also reviews each find (drops anything that is not a usable tool) and writes the one-line description; without it, a plain description is built from facts (kind of tool, language, stars). What was checked and why anything was skipped is in `data/github-discovery.json`. All limits are in `site.config.json` > `githubDiscovery` and the admin panel. Found tools show on `/github/new-tools/`, the GitHub Hub, their category and "Just added".

## Going live
1. Make the repo public (GitHub Pages on a private repo needs a paid plan).
2. Settings > Pages > Source: **GitHub Actions**.
3. Run the "Scan GitHub and deploy site" workflow once (Actions tab). Until Pages is on, the hourly scans still run and only the deploy step is skipped.
4. Optional: set a repository variable `SITE_URL` if you use a custom domain.

## Hostinger copy (tools.zapplink.in)

Every site build also makes a copy for the address in `site.config.json > hostingerMirror`
(or the admin panel's "Hostinger copy" setting) and pushes it to the `hostinger-site` branch.
Hostinger's Git auto-deploy for the subdomain pulls that branch on every push, so new tools and
QR codes reach the Hostinger copy by themselves. No FTP password or GitHub secret is used.
Switch it off with `"enabled": false`.

## Run locally
```bash
npm install
npm run scan     # optional: refresh GitHub trending (set GITHUB_TOKEN for higher limits)
node scripts/scan-uploads.mjs   # optional: refresh our uploads + QR codes
npm run build    # writes dist/
npx serve dist
```

## Other automation
- `.github/workflows/add-tool.yml`: add the `approved` label to a "Submit an AI tool" issue and the tool is published.
- `.github/workflows/link-check.yml`: every Sunday, checks every tool link and lists broken ones in the run summary.
- `.github/workflows/growth-agents.yml`: the growth agent team, see [agents/README.md](agents/README.md).
- `data-entry-agent/`: separate tool that types rows from CSV / Excel / Google Sheet into any web form, govt portal, Tally or Zoho CRM, with a phone-friendly dashboard. See [data-entry-agent/README.md](data-entry-agent/README.md).
