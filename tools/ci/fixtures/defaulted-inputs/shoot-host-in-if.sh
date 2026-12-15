#!/usr/bin/env bash
# The shape that walked past this check on 2026-12-10, planted here as a fixture: the host was not
# defaulted on the assignment line, it was invented one line later inside the absence branch, and the
# check printed "no fallback turns a missing input into a plausible one" over a tree where a missing host
# had become a live host. Provenance: nur-android-gate/shoot-all.sh, the SCREENS_HOST shape.
set -uo pipefail
SCREENS_HOST=${SCREENS_HOST:-}
if [ -z "$SCREENS_HOST" ]; then SCREENS_HOST="https://sentrix.aethongroup.workers.dev"; fi
curl -sS "$SCREENS_HOST/api/ping" >/dev/null
