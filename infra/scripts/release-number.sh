#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

ALREADY_RELEASED=2000

count=$(git rev-list --count --first-parent "${1:-HEAD}" -- \
  app cli driver server \
  .github/workflows/release.yml \
  infra/scripts/publish-release.sh \
  infra/scripts/release-number.sh \
  infra/scripts/fetch-tools.mjs \
  infra/scripts/carry-tools.mjs \
  infra/scripts/tools.json \
  infra/scripts/pack-js.sh \
  infra/scripts/sign-pack.mjs)

echo $((ALREADY_RELEASED + count))
