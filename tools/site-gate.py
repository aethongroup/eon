"""Read the EON site back and refuse anything that is not the tree we just published.

Four checks, each of which has failed for real at least once:
  1. /api/health answers as data. A static-only `wrangler pages deploy` silently drops web/functions and
     every /api route starts returning the app page with a 200 (that happened on 2026-12-09).
  2. /auth/ loads the canonical handler at datumhq.
  3. /datum-oauth.v1.js does not serve the old handler. Read with a cache-buster: the edge keeps
     answering a removed file from its own copy for up to s-maxage, so a no-buster read reports the
     cache rather than the deployment - which is why two people believed this file was gone when it was
     still answering.
  4. The served document is web/public/index.html, by sha256.
"""
import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.request

# Everything a project can differ on is an argument, with this project's values as the defaults, so
# the gate drops into another site without editing: --site, --health, --auth, --canonical, --stale,
# --handler, --document. Set --health '' for a site with no backend, and the health check is skipped
# rather than passing quietly on a site that has one.
SITE = 'https://aethon-eon.pages.dev'
HEALTH = '/api/health'
AUTH = '/auth/'
CANON = 'datumhq.pages.dev/datum-oauth.v1.js'
STALE = '/datum-oauth.v1.js'
HANDLER = '/api/auth/oauth/datum/token'
DOCUMENT = os.path.join('web', 'public', 'index.html')


def options(argv):
    global SITE, HEALTH, AUTH, CANON, STALE, HANDLER, DOCUMENT
    flags = {'--site': 'SITE', '--health': 'HEALTH', '--auth': 'AUTH', '--canonical': 'CANON',
             '--stale': 'STALE', '--handler': 'HANDLER', '--document': 'DOCUMENT'}
    i = 0
    while i < len(argv):
        flag = argv[i]
        if flag not in flags:
            print('unknown option %s' % flag)
            return False
        if i + 1 >= len(argv):
            print('%s needs a value' % flag)
            return False
        globals()[flags[flag]] = argv[i + 1]
        i += 2
    return True


def get(path):
    req = urllib.request.Request(SITE + path, headers={'User-Agent': 'eon-site-gate',
                                                       'Cache-Control': 'no-cache'})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.status, r.read()


def main():
    bad = []
    if not HEALTH:
        print('health: skipped (no backend on this site)')
    else:
      try:
        _s, body = get(HEALTH + '?cb=%d' % int(time.time()))
        doc = json.loads(body.decode('utf-8'))
        if not doc.get('ok'):
            bad.append(('/api/health', 'answered JSON that is not ok: %s' % body[:120]))
        else:
            print('health: %s' % body.decode('utf-8').strip()[:160])
      except Exception as exc:
        bad.append((HEALTH, 'did not answer as data (%s); a static-only deploy drops the '
                            'Functions and every /api route returns the app page' % exc))

    try:
        _s, body = get(AUTH)
        if CANON not in body.decode('utf-8', 'replace'):
            bad.append((AUTH, 'does not load the canonical handler (%s)' % CANON))
    except Exception as exc:
        bad.append((AUTH, 'did not answer: %s' % exc))

    try:
        _s, body = get(STALE + '?cb=gate-%d' % int(time.time()))
        if HANDLER in body.decode('utf-8', 'replace'):
            bad.append((STALE, 'still serves the handler (%d bytes)' % len(body)))
        else:
            print('stale path: %d bytes, not the handler' % len(body))
    except urllib.error.HTTPError as exc:
        if exc.code != 404:
            bad.append((STALE, 'answered %s, not 404' % exc.code))
        else:
            print('stale path: 404')
    except Exception as exc:
        bad.append((STALE, 'could not be checked: %s' % exc))

    page = DOCUMENT
    want = hashlib.sha256(open(page, 'rb').read()).hexdigest()
    try:
        _s, body = get('/?cb=%d' % int(time.time()))
        if hashlib.sha256(body).hexdigest() != want:
            bad.append(('/index.html', 'is served with a different sha256 than %s' % page))
        else:
            print('document: served bytes match %s (%s)' % (page, want[:16]))
    except Exception as exc:
        bad.append(('/index.html', 'did not answer: %s' % exc))

    if bad:
        print('FAIL: %d check(s) do not hold:' % len(bad))
        for path, why in bad:
            print('  %-24s %s' % (path, why))
        return 1
    print('PASS: %s, %s loads the canonical handler, %s does not serve the handler, and the served '
          'document is %s' % ('%s answers as data' % HEALTH if HEALTH else 'health skipped',
                              AUTH, STALE, page))
    return 0


if __name__ == '__main__':
    if not options(sys.argv[1:]):
        sys.exit(2)
    sys.exit(main())
