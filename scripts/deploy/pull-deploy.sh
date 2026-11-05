#!/usr/bin/env bash
# Sour Buy pull-based deploy for the Lightsail box. A systemd timer runs this every 2 minutes.
#
# Why pull instead of push: GitHub never needs a key to your server and port 22 can stay closed to the
# world. The box asks GitHub "anything new on main?" with its read-only deploy key, and that's it.
#
# Each deploy builds into a fresh release folder while the live site keeps serving, then flips a symlink
# and restarts. If the new build fails, nothing changes. If it starts but fails its health check, the
# previous release comes straight back.
#
#   Logs:          journalctl -u sourbuy-deploy -n 50 --no-pager
#   Deploy now:    sudo systemctl start sourbuy-deploy
#   Force rebuild: bash ~/sourbuy/scripts/deploy/pull-deploy.sh --force
set -euo pipefail

# Run from a private copy: the git reset below rewrites this very file, and bash reads scripts as it goes.
if [ "${SB_DEPLOY_COPY:-}" != 1 ]; then
  tmp=$(mktemp --suffix=.sh /tmp/sourbuy-deploy.XXXXXX)
  cp "$0" "$tmp"
  SB_DEPLOY_COPY=1 exec bash "$tmp" "$@"
fi
trap 'rm -f "$0"' EXIT

HOME_DIR=${SB_HOME:-/home/ubuntu}      # overridable for testing
REPO=$HOME_DIR/sourbuy                 # git checkout (deploy key) + .env.production
RELEASES=$HOME_DIR/sourbuy-releases
CURRENT=$HOME_DIR/sourbuy-current      # symlink the service runs from
KEEP=3

exec 9>/tmp/sourbuy-deploy.lock
flock -n 9 || { echo "another deploy is running"; exit 0; }

cd "$REPO"
git fetch --quiet origin main
TARGET=$(git rev-parse origin/main)
LIVE=$(cat "$CURRENT/.release-sha" 2>/dev/null || echo none)
FAILED_MARK=$RELEASES/.failed-sha
mkdir -p "$RELEASES"
if [ "${1:-}" != "--force" ]; then
  [ "$TARGET" = "$LIVE" ] && exit 0
  # A commit that already failed isn't retried every 2 minutes; the next push (or --force) tries again.
  [ "$TARGET" = "$(cat "$FAILED_MARK" 2>/dev/null)" ] && exit 0
fi

# Keep the checkout itself current too, so this script and its systemd units update with main.
# (.env.production is untracked, so a hard reset never touches it.)
git reset --quiet --hard "$TARGET"

SHORT=${TARGET:0:12}
DIR=$RELEASES/$SHORT
echo "deploying $SHORT (live: ${LIVE:0:12})"
rm -rf "$DIR"
mkdir -p "$DIR"
git archive "$TARGET" | tar -x -C "$DIR"
cp "$REPO/.env.production" "$DIR/.env.production"
chmod 600 "$DIR/.env.production"

# Reuse the live release's dependencies when they were installed from this exact package.json.
# The stamp records what node_modules was really installed from; comparing against the checkout's
# package.json would be wrong, because the git reset above already updated it.
# cp -al makes hard links: instant, and no extra disk, because both releases point at the same files.
STAMP=node_modules/.sourbuy-package.json
SRC=$(readlink -f "$CURRENT" 2>/dev/null || true)
if [ -n "$SRC" ] && [ -f "$SRC/$STAMP" ] && cmp -s "$SRC/$STAMP" "$DIR/package.json"; then
  cp -al "$SRC/node_modules" "$DIR/node_modules"
  [ -d "$SRC/.next/cache" ] && mkdir -p "$DIR/.next" && cp -a "$SRC/.next/cache" "$DIR/.next/cache"
else
  echo "installing dependencies (package.json changed or first deploy)"
  (cd "$DIR" && npm install --include=dev --no-audit --no-fund --loglevel=error)
  cp "$DIR/package.json" "$DIR/$STAMP"
fi

if ! (cd "$DIR" && NODE_OPTIONS=--max-old-space-size=900 npm run build >"$DIR/build.log" 2>&1); then
  echo "BUILD FAILED for $SHORT — the live site is untouched. Last lines:"
  tail -n 25 "$DIR/build.log"
  rm -rf "$DIR"
  echo "$TARGET" > "$FAILED_MARK"
  exit 1
fi
echo "$TARGET" > "$DIR/.release-sha"

PREV=$(readlink -f "$CURRENT" 2>/dev/null || true)
ln -sfn "$DIR" "$CURRENT.tmp" && mv -Tf "$CURRENT.tmp" "$CURRENT"
sudo systemctl restart sourbuy

ok=0
for _ in $(seq 1 30); do
  if curl -fsS -m 3 http://127.0.0.1:3000/api/health >/dev/null 2>&1; then ok=1; break; fi
  sleep 2
done
if [ "$ok" != 1 ]; then
  echo "HEALTH CHECK FAILED for $SHORT — rolling back"
  echo "$TARGET" > "$FAILED_MARK"
  if [ -n "$PREV" ] && [ -d "$PREV" ] && [ "$PREV" != "$DIR" ]; then
    ln -sfn "$PREV" "$CURRENT.tmp" && mv -Tf "$CURRENT.tmp" "$CURRENT"
    sudo systemctl restart sourbuy
  fi
  exit 1
fi

# Tidy up: keep the newest few releases for instant rollback.
ls -1dt "$RELEASES"/*/ 2>/dev/null | tail -n +$((KEEP + 1)) | while read -r old; do
  [ "$(readlink -f "$old")" = "$(readlink -f "$CURRENT")" ] || rm -rf "$old"
done
rm -f "$FAILED_MARK"
echo "live: $SHORT"
