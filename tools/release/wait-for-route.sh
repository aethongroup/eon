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
# The version string is not the whole question. On 9 Dec 2026 this script waited ten minutes for a feed
# that regenerates on a fifteen minute clock, so it was guaranteed to fail - and a check that cannot
# pass teaches everyone to ignore red. What it waits for now is a GENERATION: the feed's own `generated`
# timestamp has to be at or after the release's publish time, so a red means the feed really did not pick
# the release up, not that we were impatient.
#
# Usage: bash tools/release/wait-for-route.sh <version> <published-at> <os> [os...]
#   FEED_BASE=https://datum-dl.pages.dev  ATTEMPTS_PER_ROUND=15  SLEEP_SECONDS=20  ROUNDS=2
set -uo pipefail

VERSION=${1:?usage: wait-for-route.sh <version> <published-at> <os> [os...]}
PUBLISHED=${2:?usage: wait-for-route.sh <version> <published-at> <os> [os...]}
shift 2
[ $# -gt 0 ] || { echo "usage: wait-for-route.sh <version> <published-at> <os> [os...]"; exit 2; }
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
newest_gen=""
# Epoch seconds for an ISO-8601 instant. The feed writes milliseconds and the release feed does not, so
# compare the instants rather than the strings.
epoch() { date -u -d "$1" +%s 2>/dev/null || echo 0; }
all_offer() {
  local os feed ok=1 gen
  for os in "${ROUTES[@]}"; do
    # ?refresh=1 is the feed's own cache-buster: the edge cache is 5 minutes, so a correct upload can
    # read stale for a few minutes and that must not be reported as a broken build.
    feed=$(curl -s --max-time 20 "$BASE/version/eon/$os?refresh=1")
    last[$os]=$feed
    if ! printf '%s\n' "$feed" | grep -q "\"version\": \"$VERSION\""; then
      ok=0
      continue
    fi
    gen=$(printf '%s\n' "$feed" | sed -n 's/.*"generated": *"\([^"]*\)".*/\1/p' | head -1)
    # No default for newest_gen. It used to be "${newest_gen:-1970-01-01T00:00:00Z}", which made a route that
    # carries no readable stamp compare as older than every possible generation: the wait then either returned at
    # once or never, and neither of those said which. A missing value is not a date, and the epoch of "not set" is
    # not zero - it is a thing this cannot compare, which is said below rather than assumed.
    if [ -n "$gen" ]; then
      gen_s=$(epoch "$gen")
      if [ "$gen_s" = "0" ]; then
        echo "$os: the body's generated timestamp '$gen' cannot be read as a date, so this route's generation is not counted"
      elif [ -z "$newest_gen" ] || [ "$gen_s" -gt "$(epoch "$newest_gen")" ]; then
        newest_gen=$gen
      fi
    fi
    if [ -z "$gen" ]; then
      # A body with no generated timestamp cannot be dated, and an undateable body used to fail this
      # check forever: on 12 Dec the per-platform route stopped carrying the field when the branded host
      # began proxying the Worker's row, so every platform that polled after that change read "no
      # generation to wait for" about a release that was already published and served. The route's own
      # version is the answer when there is no generation to compare, and ?refresh=1 is what keeps a
      # five-minute edge cache from being reported as the feed's state.
      echo "$os: offers $VERSION; the body carries no generated timestamp, so the version it offers is the answer"
      continue
    fi
    if [ "$(epoch "$gen")" -lt "$(epoch "$PUBLISHED")" ]; then
      # The version string matching is not the landing: this body was generated before the release
      # existed, so it is describing some other build.
      echo "$os: offers $VERSION but the feed was generated at $gen, before this release was published at $PUBLISHED"
      ok=0
    fi
  done
  [ "$ok" = "1" ]
}

for round in $(seq 1 "$ROUNDS"); do
  for i in $(seq 1 "$ATTEMPTS"); do
    if all_offer; then
      for os in "${ROUTES[@]}"; do printf -- '--- %s\n%s\n' "$os" "${last[$os]}"; done
      echo "the routes offer $VERSION for: ${ROUTES[*]}"
      if [ -n "$newest_gen" ]; then
        echo "feed generation: $newest_gen, at or after the release's publish time $PUBLISHED"
      else
        echo "feed generation: not in the route body, so the version each route offers is what this judged"
      fi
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
if [ -n "$newest_gen" ]; then
  echo "generation waited for: one at or after $PUBLISHED (this release's publish time)"
  echo "newest generation seen: $newest_gen"
else
  echo "generation: the route body carries none, so this judged the version each route offers"
fi
echo "feed rebuild: ${rebuild_outcome:-none} at $rebuild_at"
echo "a rebuild that could not be requested or that has not landed yet is a lag, not a broken build:"
echo "the artifacts above are uploaded and the release names them; the feed is behind them."
exit 1
