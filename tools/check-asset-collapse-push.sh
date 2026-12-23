#!/usr/bin/env bash
# The commit range this push added, checked for artwork that collapsed in one go.
#
# A push that creates a branch has no before; a force-push can name a commit this repository does not have.
# Neither is a pass and neither is a failure - they are "no range to look at", said out loud.
set -uo pipefail
# REQUIRED, NOT DEFAULTED. Measured 2026-12-23: BASE defaulted to '' and HEAD to `git rev-parse HEAD`, so a
# caller that passed neither was compared against an empty string and reported "no range" - a zero that reads
# as a pass. An input a script needs is either given or named as missing; a default turns the second case into
# the first and nobody can tell them apart afterwards. The three states are now distinct:
#   BASE unset        a caller forgot it                       -> COULD-NOT-RUN, exit 3
#   BASE empty        the event carries no before-commit       -> no range, said out loud, exit 0
#   BASE all zeros    the push created the branch              -> no range, said out loud, exit 0
if [ -z "${BASE+x}" ]; then
  echo "COULD-NOT-RUN: BASE is not set, so there is no commit range to examine and nothing was measured. Pass the before-commit the push names (all zeros when the push created the branch, empty when the event has none)."
  exit 3
fi
if [ -z "${HEAD+x}" ] || [ -z "$HEAD" ]; then
  echo "COULD-NOT-RUN: HEAD is not set to a commit, so the range has no end and nothing was measured. Pass the commit this push is at."
  exit 3
fi
case "$BASE" in
  "")
    echo "no range: this event carries no before-commit (a scheduled or dispatched run has none), so no commit was examined"
    exit 0 ;;
  0000000000000000000000000000000000000000)
    echo "no range: this push created the branch, so there is no before-commit to compare against"
    exit 0 ;;
esac
if ! git cat-file -e "${BASE}^{commit}" 2>/dev/null; then
  echo "no range: $BASE is not a commit in this clone, so no commit was examined"
  exit 0
fi
node "$(dirname "$0")/check-asset-collapse.mjs" --base "$BASE" --head "$HEAD"
