#!/usr/bin/env bash
# Baut den gemeinsamen GiG-Server: GiG Games selbst, dazu GiG-Drift und GiG-Race frisch von GitHub.
# Render: Build Command "bash scripts/gig-build.sh", Start Command "node gig.js".
set -euo pipefail
npm ci --omit=dev
rm -rf apps && mkdir apps
for repo in GiG-Drift GiG-Race; do
  dir="apps/$(echo "$repo" | tr '[:upper:]' '[:lower:]')"
  git clone --depth 1 "https://github.com/Jonas-404x/$repo.git" "$dir"
  (cd "$dir" && npm ci --omit=dev)
  rm -rf "$dir/.git"
done
