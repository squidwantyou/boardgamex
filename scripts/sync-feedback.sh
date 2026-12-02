#!/usr/bin/env bash
# Run from the BGX host. Seasons feedback belongs only to the Seasons repository.
set -euo pipefail
export PATH="${BGX_NODE_BIN:-/home/squid/.nvm/versions/node/v22.23.5/bin}:$PATH"
NODE="$(command -v node)"
ROOT="${BGX_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
cd "$ROOT"
exec 9>/tmp/seasons-feedback-sync.lock
flock -n 9 || exit 0
export SEASONS_REPO
SEASONS_REPO="$(node scripts/feedback-paths.mjs seasons)"
DB="${DB_PATH:-/var/lib/bgx/bgx.db}"

sync_game() {
  local game="$1" repo="$2" file="$3"
  if [ "$(git -C "$repo" branch --show-current)" != main ]; then
    echo "Skip $game: target must be on main, not detached or on a development branch." >&2
    return 1
  fi
  if [ -n "$(git -C "$repo" status --porcelain -- "$file")" ]; then
    echo "Skip $game: feedback has uncommitted changes; review them first." >&2
    return 1
  fi
  if [ -n "$(git -C "$repo" diff --cached --name-only)" ]; then
    echo "Skip $game: another change is staged; do not mix it into an automatic commit." >&2
    return 1
  fi
  sudo -n env SEASONS_REPO="$SEASONS_REPO" "$NODE" --experimental-sqlite "$ROOT/scripts/export-seasons-feedback.mjs" \
    --game="$game" "$DB" "$repo/$file"
  if [ -n "$(git -C "$repo" status --porcelain -- "$file")" ]; then
    # Triage is reviewed manually; cron must not commit another collaborator's edits.
    git -C "$repo" add -- "$file"
    git -C "$repo" commit --only -m "docs: sync $game player feedback" -- "$file"
  fi
  git -C "$repo" push origin HEAD:main
}

sync_game seasons "$SEASONS_REPO" docs/games/seasons-feedback.md
BGX_REPO="$(node scripts/feedback-paths.mjs bgx)"
sync_game bgx "$BGX_REPO" docs/bgx-feedback.md
