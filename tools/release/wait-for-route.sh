#!/usr/bin/env bash
# Wait for the static feed to offer a version on every route named, and ask for a rebuild instead of
# hoping for one.
#
# The feed is static: it names the builds that existed when its directory was generated. The workflow
# that regenerates it is on a 15 minute cron that GitHub actually fires every 1.5 to 2 hours on a quiet
# repository, so waiting for it is waiting for an unknown thing. Between two rounds of polling this asks
# the feed to rebuild itself (feed-rebuild-request.sh, idempotent, never fails the build), which turns
# "wait for a rebuild that may be two hours away" into "wait for the rebuild this build caused".
#
# Every failure line names what was read, per route, and whether a rebuild was requested, when and with
# what outcome - so the next person reads one block instead of going looking in the wrong place.
#
# Usage: bash tools/release/wait-for-route.sh <version> <os> [os...]
#   FEED_BASE=https://datum-dl.pages.dev  ATTEMPTS_PER_ROUND=15  SLEEP_SECONDS=20  ROUNDS=2
set -uo pipefail

VERSION=${1:?usage: wait-for-route.sh <version> <os> [os...]}
shift
[ $# -gt 0 ] || { echo "usage: wait-for-route.sh <version> <os> [os...]"; exit 2; }
ROUTES=("$@")
# No default host. A check that defaults to the live feed measures production when someone meant a
# staging one, and says nothing about it; naming the feed is the caller's job.
BASE=${FEED_BASE:?FEED_BASE is not set - name the feed this check should read}
ATTEMPTS=${ATTEMPTS_PER_ROUND:-15}
SLEEP=${SLEEP_SECONDS:-20}
# defaulted-input-ok: a retry count, not a measurement - two rounds of polling with one rebuild request between them
ROUNDS=${ROUNDS:-2}
HERE=$(cd "$(dirname "$0")" && pwd)

rebuild_outcome=""
rebuild_at="never"

declare -A last
all_offer() {
  local os feed ok=1
  for os in "${ROUTES[@]}"; do
    # ?refresh=1 is the feed's own cache-buster: the edge cache is 5 minutes, so a correct upload can
    # read stale for a few minutes and that must not be reported as a broken build.
    feed=$(curl -s --max-time 20 "$BASE/version/eon/$os?refresh=1")
    last[$os]=$feed
    printf '%s\n' "$feed" | grep -q "\"version\": \"$VERSION\"" || ok=0
  done
  [ "$ok" = "1" ]
}

for round in $(seq 1 "$ROUNDS"); do
  for i in $(seq 1 "$ATTEMPTS"); do
    if all_offer; then
      for os in "${ROUTES[@]}"; do printf -- '--- %s\n%s\n' "$os" "${last[$os]}"; done
      echo "the routes offer $VERSION for: ${ROUTES[*]}"
      if [ -n "$rebuild_outcome" ]; then
        echo "feed rebuild was requested first: $rebuild_outcome at $rebuild_at"
      fi
      exit 0
    fi
    echo "round $round attempt $i: not yet"
    [ "$SLEEP" = "0" ] || sleep "$SLEEP"
  done
  if [ "$round" != "$ROUNDS" ]; then
    # Ask for the rebuild this build needs, unless one is already running. The script never fails.
    out=$(bash "$HERE/feed-rebuild-request.sh" 2>&1)
    rebuild_outcome=$(printf '%s\n' "$out" | sed -n 's/^FEED_REBUILD_OUTCOME=//p')
    rebuild_at=$(printf '%s\n' "$out" | sed -n 's/^FEED_REBUILD_AT=//p')
    detail=$(printf '%s\n' "$out" | sed -n 's/^FEED_REBUILD_DETAIL=//p')
    echo "asked the feed to rebuild: $rebuild_outcome at $rebuild_at (${detail:-no detail})"
    # $GITHUB_ENV, when this runs in a workflow, so a later step can see it too.
    if [ -n "${GITHUB_ENV:-}" ]; then
      printf 'FEED_REBUILD_OUTCOME=%s\nFEED_REBUILD_AT=%s\nFEED_REBUILD_DETAIL=%s\n' \
        "$rebuild_outcome" "$rebuild_at" "${detail:-}" >> "$GITHUB_ENV"
    fi
  fi
done

for os in "${ROUTES[@]}"; do printf -- '--- %s (last read)\n%s\n' "$os" "${last[$os]:-}"; done
echo "the routes still do not offer $VERSION for: ${ROUTES[*]}"
echo "feed rebuild: ${rebuild_outcome:-none} at $rebuild_at"
echo "a rebuild that could not be requested or that has not landed yet is a lag, not a broken build:"
echo "the artifacts above are uploaded and the release names them; the feed is behind them."
exit 1
