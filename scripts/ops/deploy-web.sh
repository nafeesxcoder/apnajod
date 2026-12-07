#!/usr/bin/env bash
# Publishes the website (apnajoda-web) to the web root. The app under /app is left alone.
#   bash scripts/ops/deploy-web.sh
# First run clones the website repo into ~/apnajoda-web; later runs pull it. The site is
# checked and built before anything is copied, so a failed build changes nothing live.
# A backup of the current web root (without /app) is kept in $HOME.
set -euo pipefail

main() {
  WEB_REPO="${WEB_REPO:-$HOME/apnajoda-web}"
  WEB_ROOT="${WEB_ROOT:-/var/www/milaan}"
  WEB_GIT="${WEB_GIT:-https://github.com/nafeesxcoder/apnajoda-web.git}"

  command -v rsync >/dev/null || { echo "!! rsync is needed: apt install rsync" >&2; exit 1; }

  if [ ! -d "$WEB_REPO/.git" ]; then
    echo "== Cloning website =="
    git clone "$WEB_GIT" "$WEB_REPO"
  fi

  cd "$WEB_REPO"
  echo "== Pulling website =="
  git pull --ff-only
  echo "Website commit: $(git rev-parse --short HEAD)"

  echo "== Installing =="
  pnpm install --no-frozen-lockfile

  echo "== Checking and building website =="
  if ! { npx tsc --noEmit && pnpm build; }; then
    echo "!! Website build failed. Nothing live was changed." >&2
    exit 1
  fi
  if [ ! -f out/index.html ]; then
    echo "!! The build did not produce out/index.html. Nothing live was changed." >&2
    exit 1
  fi

  echo "== Backing up current web root (without /app) =="
  BACKUP="$HOME/web-root-backup-$(date +%Y%m%d-%H%M%S).tgz"
  if [ -d "$WEB_ROOT" ]; then
    sudo tar -czf "$BACKUP" -C "$(dirname "$WEB_ROOT")" --exclude="$(basename "$WEB_ROOT")/app" "$(basename "$WEB_ROOT")"
    echo "Backup: $BACKUP"
  fi

  echo "== Publishing website to $WEB_ROOT (app/ is kept) =="
  sudo mkdir -p "$WEB_ROOT"
  # --exclude keeps the app's own folder: nothing in it is deleted or replaced.
  sudo rsync -a --delete --exclude='/app/' out/ "$WEB_ROOT"/

  if [ -f "$WEB_ROOT/app/index.html" ]; then
    echo "App still in $WEB_ROOT/app"
  else
    echo "!! $WEB_ROOT/app/index.html is missing. Run: bash scripts/ops/deploy.sh --frontend-only" >&2
  fi
  echo "== Done: website $(git rev-parse --short HEAD) is live in $WEB_ROOT =="
}

main "$@"
exit $?
