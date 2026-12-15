#!/usr/bin/env bash
# Proves the deploy check on a host we control, including the one failure it exists for.
#
# The failure is a deploy started from the wrong directory: the static files go up, no Functions bundle
# does, and Pages answers every /api/* path with the site's shell and a 200. The site looks alive. So the
# shell case has to fail this check, and it has to say why - otherwise the check is a green that means
# nothing, which is what it was before.
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/.." && pwd)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
PORT=${PORT:-8791}

cat > "$WORK/serve.py" <<'PY'
import http.server, json, os, sys
mode = sys.argv[2]
BUILD = json.load(open(os.path.join(sys.argv[3], 'VERSION.json')))
html = ('<!doctype html><html><head><meta name="build" content="%s">'
        '<meta name="fingerprint" content="e5412794"></head><body>EON</body></html>') % BUILD['build']
sw = "var CACHE='eon-%s-312eddc0';" % BUILD['build']
version = json.dumps({"product": "eon", "version": BUILD['product'], "build": BUILD['build'],
                      "fingerprint": "e5412794", "cache": "eon-%s-312eddc0" % BUILD['build']})
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def _send(self, body, ctype):
        b = body.encode()
        self.send_response(200); self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        p = self.path.split('?')[0]
        if p == '/': return self._send(html, 'text/html')
        if p == '/sw.js': return self._send(sw, 'application/javascript')
        if p == '/version.json': return self._send(version, 'application/json')
        if p == '/api/health':
            if mode == 'shell': return self._send(html, 'text/html')
            return self._send(json.dumps({"build": BUILD['build'], "version": BUILD['product']}), 'application/json')
        if p == '/api/version':
            if mode == 'shell': return self._send(html, 'text/html')
            return self._send(json.dumps({"version": BUILD['product'], "build": BUILD['build']}), 'application/json')
        self.send_response(404); self.end_headers()
http.server.HTTPServer(('127.0.0.1', int(sys.argv[1])), H).serve_forever()
PY

run() { # mode expected-rc
  python3 "$WORK/serve.py" "$PORT" "$1" "$ROOT" & srv=$!
  sleep 1
  out=$(node "$ROOT/tools/check-deploy-eon.mjs" "http://127.0.0.1:$PORT" --wait 2 2>&1); rc=$?
  kill $srv 2>/dev/null; wait $srv 2>/dev/null
  if [ "$rc" = "$2" ]; then printf 'ok   %-46s rc=%s\n' "$3" "$rc"
  else printf 'FAIL %-46s rc=%s (want %s)\n     %s\n' "$3" "$rc" "$2" "$(printf '%s' "$out" | grep -E 'api endpoint|STALE|OK:' | head -2 | tr '\n' ' ')"; fail=1; fi
  printf '%s' "$out" | grep -E "api endpoint" | head -1
}
fail=0
run good  0 "a real deploy passes"
run shell 1 "no Functions bundle (the shell) fails"
[ "$fail" = 0 ] && echo "check-deploy: both cases behave - a host that answers /api with the shell cannot pass"
exit "$fail"
