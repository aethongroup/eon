#!/usr/bin/env bash
# Create a release if it is not there - idempotently, because the legs of one cut run at the same time.
#
# The race, measured on 2026-12-11: two legs of one release both ask whether the tag exists, both are told
# no, both create it, and the tag ends up carrying two releases - one with the assets and one empty. The
# first anyone learns is the asset count refusing the publish afterwards. LUCID lost a windows leg to it,
# EON lost v1.12.19 and v1.12.20, and the same empty twin turned up in the asset baseline as eight real
# files "appearing" on a published release.
#
# Sequencing the legs does not fix it: the legs are parallel by design and a queue is a new way to fail.
# What fixes it is making creation idempotent - ask, create, and if the create loses the race, treat the
# winner as the answer. The loser must not fail, and must not create a second object.
#
#   tools/release/ensure-release.sh <tag> [<repo>] -- <gh release create arguments...>
#
# Prints which of the three things happened: this run created it, it already existed, or another leg
# created it first. Exit 0 in all three. Exit 3 when the API could not be read at all, because a create
# we could not check for is how the twin is born.
set -uo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
EXISTS="$HERE/release-exists.sh"

if [ "${1:-}" = "--self-test" ]; then
  st=$(mktemp -d) || { echo "SELF-TEST: no temp dir, so no case was exercised"; exit 3; }
  trap 'rm -rf "$st"' EXIT
  mkdir -p "$st/bin"
  # A gh that models the race honestly: `release view` answers from a state file, `release create` takes
  # an atomic lock. Two concurrent creates therefore behave exactly as two legs do - one wins, the other
  # is told the tag already exists.
  cat > "$st/bin/gh" <<'STUB'
#!/usr/bin/env bash
set -u
STATE="${STATE:?}"
case "${1:-} ${2:-}" in
  "release view")
    if [ -f "$STATE/release" ]; then echo '{"tagName":"v1"}'; exit 0; fi
    echo "release not found" >&2; exit 1 ;;
  "release create")
    # mkdir is atomic: exactly one process can create the directory, the other sees it exists.
    if mkdir "$STATE/lock" 2>/dev/null; then
      sleep "${CREATE_DELAY:-0}"
      # The counter is the ground truth of how many creates actually happened, so a failure can say whether
      # the lock raced or the script mis-reported which leg created it. Two legs both claiming to have created
      # it, with a counter of one, is a reporting bug; a counter of two is a lock that did not hold.
      echo "create" >> "$STATE/creates"
      : > "$STATE/release"
      echo "created"
      exit 0
    fi
    # GitHub only says already_exists once the object is there: wait for the winner to finish, which is
    # what the API's ordering does for us in the real thing.
    for _ in 1 2 3 4 5 6 7 8 9 10; do [ -f "$STATE/release" ] && break; sleep 0.2; done
    echo "HTTP 422: Validation Failed - already_exists" >&2
    exit 1 ;;
  *) echo "stub gh: unhandled $*" >&2; exit 1 ;;
esac
STUB
  chmod +x "$st/bin/gh"
  export PATH="$st/bin:$PATH"

  # The proof the parent asked for: two creates at once must leave exactly one release and no empty twin.
  mkdir -p "$st/race"
  ( STATE="$st/race" CREATE_DELAY=1 bash "$0" v1 aethongroup/aethon-desktop -- --title "one" > "$st/a.out" 2>&1; echo $? > "$st/a.rc" ) &
  ( STATE="$st/race" CREATE_DELAY=1 bash "$0" v1 aethongroup/aethon-desktop -- --title "two" > "$st/b.out" 2>&1; echo $? > "$st/b.rc" ) &
  wait
  bad=0
  for side in a b; do
    rc=$(cat "$st/$side.rc" 2>/dev/null || echo 99)
    if [ "$rc" != "0" ]; then bad=$((bad+1)); echo "SELF-TEST FAIL concurrent-$side: exit $rc, wanted 0"; sed 's/^/    /' "$st/$side.out"; fi
  done
  created=$(grep -l 'created by this run' "$st/a.out" "$st/b.out" 2>/dev/null | wc -l)
# no-fail: grep -c exits 1 when it counts zero, and zero is the count this line wants - the number is read on the next line, so a swallow here hides nothing
# A missing counter file is not zero creates: it is no measurement at all. Defaulting it to 0 would put a
# number where the answer should be, so the absence is named and the comparison below fails with that name.
  if [ -f "$st/race/creates" ]; then
    actual=$(grep -c '^create$' "$st/race/creates" 2>/dev/null || true)
  else
    actual="no counter file"
  fi
  if [ "$created" != "1" ] || [ "$actual" != "1" ]; then
    bad=$((bad+1))
    echo "SELF-TEST FAIL concurrent: $created leg(s) said they created it and $actual create(s) actually happened, wanted 1 and 1"
    echo "    (a counter of 1 with two claims is the script mis-reporting; a counter of 2 is a lock that did not hold)"
    sed 's/^/    a: /' "$st/a.out"; sed 's/^/    b: /' "$st/b.out"
  else
    echo "PASS self-test: two concurrent creates -> one create actually happened, one leg says it did, and the other says another leg won"
  fi
  if [ -f "$st/race/release" ] && [ "$(ls "$st/race" | grep -c '^release$')" = "1" ]; then
    echo "PASS self-test: one release exists afterwards, not a twin"
  else
    bad=$((bad+1)); echo "SELF-TEST FAIL concurrent: the state does not show exactly one release"
  fi

  # The other two states, one at a time.
  mkdir -p "$st/exists"; : > "$st/exists/release"
  out=$(STATE="$st/exists" bash "$0" v1 aethongroup/aethon-desktop -- --title "x" 2>&1); rc=$?
  if [ "$rc" = 0 ] && printf '%s' "$out" | grep -q 'already existed'; then echo "PASS self-test: an existing release is not created again"; else bad=$((bad+1)); echo "SELF-TEST FAIL existing: rc=$rc :: $out"; fi

  mkdir -p "$st/blind"
  cat > "$st/bin/gh" <<'STUB2'
#!/usr/bin/env bash
echo "HTTP 403: API rate limit exceeded for installation" >&2
exit 1
STUB2
  chmod +x "$st/bin/gh"
  out=$(STATE="$st/blind" RELEASE_GUARD_TRIES=2 RELEASE_GUARD_DELAY=0 bash "$0" v1 aethongroup/aethon-desktop -- --title "x" 2>&1); rc=$?
  if [ "$rc" = 3 ] && printf '%s' "$out" | grep -q 'COULD-NOT-RUN'; then echo "PASS self-test: a 403 is could-not-run, and nothing is created"; else bad=$((bad+1)); echo "SELF-TEST FAIL blind: rc=$rc :: $out"; fi

  if [ "$bad" -ne 0 ]; then echo "SELF-TEST FAILED: $bad case(s) did not behave"; exit 1; fi
  echo "SELF-TEST PASS: two creates at once leave one release and no twin, an existing release is not recreated, and a 403 creates nothing"
  exit 0
fi

tag="${1:?usage: ensure-release.sh <tag> [<repo>] -- <gh release create arguments...>}"
shift
repo="${GITHUB_REPOSITORY:-aethongroup/aethon-desktop}"
if [ "${1:-}" = "--" ]; then
  shift
elif [ -n "${1:-}" ] && [ "${1#--}" = "$1" ]; then
  repo="$1"; shift
  [ "${1:-}" = "--" ] && shift
fi

[ -x "$EXISTS" ] || [ -f "$EXISTS" ] || { echo "COULD-NOT-RUN: $EXISTS is missing, so whether $tag exists is unknown and nothing was created"; exit 3; }

bash "$EXISTS" "$tag" "$repo" && rel=0 || rel=$?
case "$rel" in
  0) echo "release $tag already existed in $repo, so this run created nothing"; exit 0 ;;
  4) ;;   # absent: this run may create
  *) echo "COULD-NOT-RUN: could not read whether $tag exists in $repo, so nothing was created"; exit 3 ;;
esac

if out=$(gh release create "$tag" --repo "$repo" "$@" 2>&1); then
  printf '%s\n' "$out"
  echo "release $tag created by this run"
  exit 0
fi

# The create failed. Two possibilities, and they need different answers: another leg created it first
# (fine, and the common case), or the create is genuinely broken (not fine, and the reason must survive).
# A short re-check loop because the winner may still be committing the object when the loser is told no.
rel=1
for _ in 1 2 3; do
  bash "$EXISTS" "$tag" "$repo" && rel=0 || rel=$?
  [ "$rel" = 0 ] && break
  sleep 1
done
if [ "$rel" = 0 ]; then
  echo "another leg created $tag first (gh said: $(printf '%s' "$out" | tail -1)); this run created nothing and will not make a second"
  exit 0
fi
echo "FAIL: creating $tag in $repo failed and it does not exist now: $(printf '%s' "$out" | tail -1)"
exit 1
