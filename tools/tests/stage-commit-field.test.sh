#!/usr/bin/env bash
# The commit field the deploy writes into the copy it ships: named, NOT NAMED, and refused when lost.
set -uo pipefail
cd "$(dirname "$0")/../.." || exit 1
TOOL="tools/stage-commit-field.mjs"
DIR=$(mktemp -d); trap 'rm -rf "$DIR"' EXIT
fails=0

doc() { printf '{"product":"eon","version":"1.12.35","build":"6eca25e7","fingerprint":"6eca25e7"}\n' > "$1"; }
expect_rc() { # name want_rc got_rc
  if [ "$3" -ne "$2" ]; then echo "FAIL: $1 (want rc $2, got $3)"; fails=$((fails+1)); else echo "pass: $1"; fi
}

# 1. a named commit is written, and the rest of the document is untouched
doc "$DIR/a.json"
node "$TOOL" --write "$DIR/a.json" deadbeefcafe >/dev/null 2>&1; expect_rc "named commit written" 0 $?
node "$TOOL" --check "$DIR/a.json" >/dev/null 2>&1; expect_rc "named commit passes the check" 0 $?
if [ "$(node -p "require('$DIR/a.json').source_commit")" = "deadbeefcafe" ] \
   && [ "$(node -p "require('$DIR/a.json').build")" = "6eca25e7" ]; then
  echo "pass: the field is the commit and the build is unchanged"
else
  echo "FAIL: the write changed more than source_commit"; fails=$((fails+1))
fi

# 2. a commit that cannot be named says NOT NAMED, never an empty string
doc "$DIR/b.json"
node "$TOOL" --write "$DIR/b.json" "" >/dev/null 2>&1; expect_rc "empty commit is written" 0 $?
if [ "$(node -p "require('$DIR/b.json').source_commit")" = "NOT NAMED" ]; then
  echo "pass: an unnamed commit reads NOT NAMED"
else
  echo "FAIL: an unnamed commit did not read NOT NAMED"; fails=$((fails+1))
fi

# 3. a document with no field is refused, not published
doc "$DIR/c.json"
node "$TOOL" --check "$DIR/c.json" >/dev/null 2>&1; expect_rc "a document without the field is refused" 1 $?

# 4. so is a document whose field is blank
doc "$DIR/d.json"
printf '{"product":"eon","version":"1.12.35","source_commit":"  "}\n' > "$DIR/d.json"
node "$TOOL" --check "$DIR/d.json" >/dev/null 2>&1; expect_rc "a blank field is refused" 1 $?

# 5. and a document that is not JSON is refused rather than half-written
printf 'not json\n' > "$DIR/e.json"
node "$TOOL" --write "$DIR/e.json" deadbeef >/dev/null 2>&1; expect_rc "unreadable version.json is refused" 1 $?

if [ "$fails" -ne 0 ]; then echo "$fails case(s) failed"; exit 1; fi
echo "all stage-commit-field cases pass"
