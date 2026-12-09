#!/usr/bin/env bash
# Controls for feed-rebuild-request.sh. A stub `gh` stands in for GitHub, so every path is exercised
# without dispatching anything: the thing this script must never do is fire a second rebuild beside one
# that is already running, and the thing it must never do is fail a release because it could not ask.
#
#   1 no run in flight        -> dispatched, and the workflow was asked exactly once
#   2 a run already running   -> already-running, and the workflow was NOT asked
#   3 the run list fails      -> refused:could-not-list-runs, and the workflow was NOT asked
#   4 the dispatch fails      -> refused:dispatch-failed, and the script still exits 0
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
script="$here/feed-rebuild-request.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin"
log="$tmp/calls.log"

cat > "$tmp/bin/gh" <<'STUB'
#!/usr/bin/env bash
echo "gh $*" >> "$GH_STUB_LOG"
case "$1 $2" in
  "run list")
    case "${GH_STUB_MODE}" in
      running) printf '[{"status":"in_progress","createdAt":"2026-12-09T09:00:00Z"}]' ;;
      listfail) echo "HTTP 403: Resource not accessible by integration" >&2; exit 1 ;;
      *) printf '[{"status":"completed","createdAt":"2026-12-09T07:15:00Z"}]' ;;
    esac ;;
  "workflow run")
    case "${GH_STUB_MODE}" in
      dispatchfail) echo "could not create workflow dispatch event: HTTP 403" >&2; exit 1 ;;
      *) echo "Created workflow_dispatch event"; exit 0 ;;
    esac ;;
  *) exit 0 ;;
esac
STUB
chmod +x "$tmp/bin/gh"

fails=0
run_case() {
  local name=$1 mode=$2 want_outcome=$3 want_dispatched=$4
  : > "$log"
  out=$(PATH="$tmp/bin:$PATH" GH_STUB_LOG="$log" GH_STUB_MODE="$mode" bash "$script")
  code=$?
  got=$(printf '%s\n' "$out" | sed -n 's/^FEED_REBUILD_OUTCOME=//p')
  dispatched=$(grep -c 'gh workflow run' "$log" || true)
  at=$(printf '%s\n' "$out" | sed -n 's/^FEED_REBUILD_AT=//p')
  ok=1
  [ "$code" = "0" ] || { echo "  exit code $code, must be 0 on every path"; ok=0; }
  [ "$got" = "$want_outcome" ] || { echo "  outcome $got, wanted $want_outcome"; ok=0; }
  [ "$dispatched" = "$want_dispatched" ] || { echo "  dispatched $dispatched time(s), wanted $want_dispatched"; ok=0; }
  case "$at" in ????-??-??T??:??:??Z) ;; *) echo "  AT '$at' is not a UTC timestamp"; ok=0 ;; esac
  if [ "$ok" = "1" ]; then echo "ok   $name ($got, dispatched $dispatched)"; else echo "FAIL $name"; fails=$((fails+1)); fi
}

run_case "no run in flight is asked for a rebuild"        ""           dispatched                    1
run_case "a run already in flight is left alone"          running      already-running               0
run_case "a list it cannot read dispatches nothing"       listfail     refused:could-not-list-runs   0
run_case "a refused dispatch is a lag, not a failure"     dispatchfail refused:dispatch-failed        1

# And the one that matters most: the script must not be the thing that fails a release.
PATH="$tmp/bin:$PATH" GH_STUB_LOG="$log" GH_STUB_MODE=listfail bash "$script" >/dev/null 2>&1
[ $? = 0 ] || { echo "FAIL the script exits non-zero when it cannot list runs"; fails=$((fails+1)); }

if [ "$fails" -gt 0 ]; then echo "feed-rebuild-request: $fails control(s) failed"; exit 1; fi
echo "feed-rebuild-request: 4 controls pass, and no path fails a build"
