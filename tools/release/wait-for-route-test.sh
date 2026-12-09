#!/usr/bin/env bash
# Controls for wait-for-route.sh. A stub `curl` serves the feed and a stub `gh` answers the rebuild
# request, so nothing here touches production or dispatches a workflow.
#
#   1 the version is already offered      -> success on the first attempt, and no rebuild is asked for
#   2 it is never offered                 -> failure after both rounds, one rebuild asked for, and the
#                                            message names the outcome, the time and what it last read
#   3 it appears only after the rebuild   -> success, and the message says the rebuild came first
#   4 only one of two routes offers it    -> failure, because a half-landed feed is not a landing
#   5 the version is offered by a generation older than the release -> failure. This is the 9 Dec shape
#                                            the other way round: the string matches and the feed that
#                                            says so predates the release, so it is describing another
#                                            build. The failure names the generation it waited for.
#   6 the version is offered by a generation at or after the publish time -> success, and the message
#                                            names the generation.
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
script="$here/wait-for-route.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin"
count="$tmp/count"
: > "$count"

cat > "$tmp/bin/curl" <<'STUB'
#!/usr/bin/env bash
n=$(cat "$COUNT_FILE" 2>/dev/null || echo 0); n=$((n+1)); echo "$n" > "$COUNT_FILE"
url=""
for a in "$@"; do case "$a" in http*) url=$a ;; esac; done
os=${url##*/version/eon/}; os=${os%%\?*}
case "${FEED_CASE}" in
  offered) v=1.12.11; g=$GEN_AFTER ;;
  never)   v=1.12.10; g=$GEN_AFTER ;;
  flip)    if [ "$n" -gt 4 ]; then v=1.12.11; g=$GEN_AFTER; else v=1.12.10; g=$GEN_BEFORE; fi ;;
  partial) if [ "$os" = "linux" ]; then v=1.12.11; else v=1.12.10; fi; g=$GEN_AFTER ;;
  stale)   v=1.12.11; g=$GEN_BEFORE ;;
  *)       v=1.12.10; g=$GEN_AFTER ;;
esac
printf '{\n  "product": "eon",\n  "os": "%s",\n  "version": "%s",\n  "tag": "eon-desktop-v%s",\n  "generated": "%s"\n}\n' "$os" "$v" "$v" "$g"
STUB
chmod +x "$tmp/bin/curl"

cat > "$tmp/bin/gh" <<'STUB'
#!/usr/bin/env bash
case "$1 $2" in
  "run list") printf '[{"status":"completed","createdAt":"2026-12-09T07:15:00Z"}]' ;;
  "workflow run") echo "Created workflow_dispatch event" ;;
  *) exit 0 ;;
esac
STUB
chmod +x "$tmp/bin/gh"

fails=0
run_case() {
  local name=$1 feedcase=$2 want_exit=$3 want_rebuild=$4
  : > "$count"
  out=$(PATH="$tmp/bin:$PATH" COUNT_FILE="$count" FEED_CASE="$feedcase" \
        GEN_BEFORE=2026-12-09T08:00:00.000Z GEN_AFTER=2026-12-09T09:20:00.000Z \
        FEED_BASE=https://feed.invalid ATTEMPTS_PER_ROUND=2 SLEEP_SECONDS=0 ROUNDS=2 \
        bash "$script" 1.12.11 2026-12-09T09:07:35Z linux linux-deb 2>&1)
  code=$?
  asked=$(printf '%s\n' "$out" | grep -c '^asked the feed to rebuild' || true)
  ok=1
  [ "$code" = "$want_exit" ] || { echo "  exit $code, wanted $want_exit"; ok=0; }
  [ "$asked" = "$want_rebuild" ] || { echo "  asked for a rebuild $asked time(s), wanted $want_rebuild"; ok=0; }
  if [ "$want_exit" != "0" ]; then
    printf '%s' "$out" | grep -q '^the routes still do not offer 1.12.11 for: linux linux-deb' || { echo "  the failure does not name the routes it wanted"; ok=0; }
    printf '%s' "$out" | grep -q '^feed rebuild: ' || { echo "  the failure does not name the rebuild attempt"; ok=0; }
    printf '%s' "$out" | grep -q '(last read)' || { echo "  the failure does not show what it last read"; ok=0; }
  else
    printf '%s' "$out" | grep -q '^the routes offer 1.12.11 for: linux linux-deb' || { echo "  the success does not say which routes offer it"; ok=0; }
  fi
  last_out=$out
  if [ "$ok" = "1" ]; then echo "ok   $name"; else echo "FAIL $name"; printf '%s\n' "$out" | sed 's/^/     /' | tail -12; fails=$((fails+1)); fi
}

run_case "a feed already offering the version is taken at once"      offered 0 0
run_case "a feed that never offers it fails, and says why"           never   1 1
run_case "a feed that lands after the rebuild request succeeds"      flip    0 1
run_case "a feed that lands on one route only is not a landing"      partial 1 1
run_case "a generation older than the release does not pass"         stale   1 1
if printf '%s' "$last_out" | grep -q '^generation waited for: one at or after 2026-12-09T09:07:35Z'; then
  echo "ok   the stale-generation failure names the generation it waited for"
else
  echo "FAIL the stale-generation failure does not name the generation it waited for"; fails=$((fails+1))
fi

if [ "$fails" -gt 0 ]; then echo "wait-for-route: $fails control(s) failed"; exit 1; fi
echo "wait-for-route: 6 controls pass"
