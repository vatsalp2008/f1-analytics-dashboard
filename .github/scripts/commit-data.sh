#!/usr/bin/env bash
# Commits and pushes what the exporters changed in the site's data, and tells the rest of the workflow if they did.
# Used by .github/workflows/race-weekend.yml: commit-data.sh "Data: what it is"
set -euo pipefail

git add frontend/public/data backtest_results
if git diff --cached --quiet; then
  echo "Nothing new."
  exit 0
fi
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git commit --message "$1 ($(date -u +%Y-%m-%d))"
for pause in 5 15 0; do # someone else can push at the same moment
  if git pull --quiet --rebase && git push --quiet; then
    echo "changed=true" >> "$GITHUB_OUTPUT"
    exit 0
  fi
  sleep "$pause"
done
echo "::error::The new data couldn't be pushed"
exit 1
