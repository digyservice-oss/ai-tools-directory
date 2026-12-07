#!/usr/bin/env bash
# Runs the growth agent team on your own server (Jarvis VPS) and pushes the results.
# Usage: agents/jarvis-run.sh daily|weekly|<agent>
set -euo pipefail
cd "$(dirname "$0")/.."
git pull --rebase --quiet
npm ci --silent
node --env-file=.env agents/run.mjs "${1:-daily}"
git add -A data growth public/social
if ! git diff --cached --quiet; then
  git commit -m "Growth agents (Jarvis): ${1:-daily}" --quiet
  git pull --rebase --quiet && git push --quiet
fi
