#!/usr/bin/env bash
# Ask the download feed to rebuild itself, at most once, and say what happened.
#
# Why this exists: the desktop release used to wait for a feed rebuild that a cron was supposed to
# produce. That cron is `*/15 * * * *` and its last three runs were 07:15Z, 05:29Z and 03:55Z - GitHub
# throttles schedules on a quiet repository - so a release published at 09:08Z waited for a rebuild that
# could be two hours away, and the route check failed with "the routes still do not offer 1.12.11" while
# the build, the upload and the release were all correct.
#
# So the build asks for the rebuild it needs instead of waiting for one to happen. Three rules:
#   - never two at once: if a feed run is already queued or running, this reports that and dispatches
#     nothing (feed-freshness also serialises itself on a concurrency group, so a race is harmless);
#   - never fail the build: a rebuild that could not be requested is a lag, not a broken release. Every
#     path exits 0 and the outcome is printed;
#   - always say what happened: OUTCOME, AT and DETAIL go to $GITHUB_ENV so the route check's failure
#     message can name the attempt, its time and what it last read, instead of leaving the next person
#     to look in the wrong place.
#
# Usage: bash tools/release/feed-rebuild-request.sh            (prints KEY=VALUE lines)
#        FEED_REPO=owner/repo FEED_WORKFLOW=file.yml bash ...
set -uo pipefail

REPO=${FEED_REPO:-aethongroup/aethon-desktop}
WORKFLOW=${FEED_WORKFLOW:-feed-freshness.yml}
AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)

say() { printf '%s\n' "$@"; }

# A run counts as busy while it is anywhere between being queued and being finished. `waiting` and
# `pending` are older spellings GitHub has used in the status field; treating them as free would
# dispatch a second run beside a queued one.
BUSY_FILTER='[.[] | select(.status == "queued" or .status == "in_progress" or .status == "requested" or .status == "waiting" or .status == "pending")] | length'

runs=$(gh run list --repo "$REPO" --workflow "$WORKFLOW" --limit 20 --json status,createdAt 2>&1)
if [ $? -ne 0 ]; then
  reason=$(printf '%s' "$runs" | tr '\n' ' ' | cut -c1-160)
  say "FEED_REBUILD_OUTCOME=refused:could-not-list-runs" "FEED_REBUILD_AT=$AT" "FEED_REBUILD_DETAIL=$reason"
  exit 0
fi

busy=$(printf '%s' "$runs" | jq -r "$BUSY_FILTER" 2>/dev/null)
case "$busy" in
  ''|*[!0-9]*) busy=0 ;;
esac

if [ "$busy" -gt 0 ]; then
  say "FEED_REBUILD_OUTCOME=already-running" "FEED_REBUILD_AT=$AT" \
      "FEED_REBUILD_DETAIL=$busy feed run(s) already queued or running in $REPO"
  exit 0
fi

out=$(gh workflow run "$WORKFLOW" --repo "$REPO" 2>&1)
if [ $? -ne 0 ]; then
  reason=$(printf '%s' "$out" | tr '\n' ' ' | cut -c1-160)
  say "FEED_REBUILD_OUTCOME=refused:dispatch-failed" "FEED_REBUILD_AT=$AT" "FEED_REBUILD_DETAIL=$reason"
  exit 0
fi

say "FEED_REBUILD_OUTCOME=dispatched" "FEED_REBUILD_AT=$AT" "FEED_REBUILD_DETAIL=$WORKFLOW in $REPO"
exit 0
