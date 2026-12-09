#!/usr/bin/env python3
"""Fail when a required input that arrives empty is quietly turned into a default.

The rule, in one line: an input a check depends on either arrives, or the check stops and says so.

On 2026-12-09 the EON manifest gate carried `PRIVATE_NS=${PRIVATE_NS:-com.aethon.eon.}` and then
`grep -v "^${PRIVATE_NS}"`. Blank the variable and the filter becomes `grep -v "^"`, which drops every
permission before the "extra" comparison - so a build carrying the camera would have compared a clean
sheet and passed. That is worse than a missing check: the fallback inverts it. The same shape sat in
`run.sh` (no APK reached `adb install`, which then reported that the APK did not install) and in two
web harnesses whose BASE defaulted to the live site, so a run with BASE unset measured production while
claiming to measure the app.

This check is deliberately narrow. It flags a fallback on a variable that then

  * feeds a comparison,
  * becomes a grep pattern or a regex,
  * builds an expected or allowed list,
  * or is a host, URL, path or device target the caller should have named,

and it flags a fallback whose default is a live host whatever else it does. It leaves alone the ones
that are genuinely optional: SDK and tool paths, ports, timings, counts, evidence directories. Those
have a right default and a wrong one that fails closed.

An exception is a decision someone wrote down, not a marker someone typed: a comment on the line or
within three lines above it that starts `defaulted-input-ok:` and gives a reason. A marker with nothing
after it is itself reported.

Usage:
  python3 tools/ci/lint-defaulted-inputs.py              # check the repo
  python3 tools/ci/lint-defaulted-inputs.py --self-test  # prove it still catches planted cases
  python3 tools/ci/lint-defaulted-inputs.py --prove      # the three real regressions, by line
"""
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TARGETS = ['**/*.sh', '**/*.bash', '**/*.yml', '**/*.yaml', '**/*.mjs', '**/*.js']
SKIP_DIRS = {'node_modules', '.git', 'public', 'dist', 'build', 'workflows-archive', 'fixtures',
             'coverage', '.next', 'vendor'}
EXC_PATH = os.path.join(ROOT, 'tools/ci/defaulted-inputs-exceptions.json')
MARKER = 'defaulted-input-ok:'
MARKER_REASON = 12          # characters after the marker before an excuse counts as written down
LOOKAHEAD = 3

SH = re.compile(r'\$\{([A-Za-z_][A-Za-z0-9_]*)(:?[-=])([^}]*)\}')
JS = re.compile(r'process\.env\.([A-Za-z0-9_]+)\s*(?:\|\||\?\?)\s*([^;\n]+)')

# Names whose default is a tool location, a duration, a count, a port or an evidence directory. These
# are optional by nature: a wrong value fails the gate rather than passing it.
OPTIONAL = re.compile(
    r'^(ANDROID_HOME|ANDROID_SDK_ROOT|SDK|JAVA_HOME|AAPT|AAPT2|ADB|CHROME|CHROMIUM|BT|GRADLE|'
    r'PATH|HOME|TMPDIR|LANG|LC_ALL|TZ|'
    r'PORT|.*_PORT|SECS?|.*_SECS?|WAIT|.*_WAIT|TIMEOUT|.*_TIMEOUT|DELAY|.*_MS|ATTEMPTS|RETRIES|'
    r'WINDOW|FRAMES|N|MAX|.*_MAX|SLEEP|RECORD_S|SIZE|.*_SIZE|DENSITY|.*_DENSITY|'
    r'EV|OUT|WORK|WORKDIR|DIR|.*_DIR|W|LOG|.*_LOG|TAG|LABEL|ATTEMPT)$')

# A default that names a machine someone else runs: the case that matters most, because a check that
# defaults to production measures production while claiming to measure the app.
HOST = re.compile(r'(?:[a-z][a-z0-9+.\-]*://)([A-Za-z0-9.\-]+)|'
                  r'\b((?:[a-z0-9\-]+\.)+(?:dev|com|net|org|io|app|group|ai|co|me|sh|xyz))\b')
LOCAL_HOST = re.compile(r'^(localhost|127\.|0\.0\.0\.0|\[::1\]|::1|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)')

MESSAGE = re.compile(r'^\s*(echo|printf|fail|pass|note|warn|say|log|error|console\.(log|error|warn))\b')
GREP = re.compile(r'\bgrep\b')
COMPARE = re.compile(r'(\[\s|\s\]|\[\[|\bcase\s|\bif\s|\bwhile\s|!=|==|-eq|-ne|-lt|-le|-gt|-ge)')
LISTY = re.compile(r'(\bcomm\b|sort\s+-u|\bfor\s+\w+\s+in\s|printf\s+\'%s\\n\'|EXPECTED|ALLOWED|REQUIRED|KEYS)')
TARGET = re.compile(r'(\badb\s+install\b|\bam\s+start\b|--pkg\b|\binstall\b|\bcd\b|\bcp\b|\bmv\b|\bpush\b|'
                    r'\bwrangler\b|\bcurl\b|\bpages\s+deploy\b|--url\b|\bnode\s|\bbash\s)')


def files():
    out = []
    for pat in TARGETS:
        for p in glob.glob(os.path.join(ROOT, pat), recursive=True):
            rel = os.path.relpath(p, ROOT)
            if any(part in SKIP_DIRS for part in rel.split(os.sep)):
                continue
            out.append(p)
    return sorted(set(out))


def host_of(default):
    """The host a default points at, or None. A loopback default is a dev target, not production."""
    m = HOST.search(default)
    if not m:
        return None
    host = m.group(1) or m.group(2)
    if LOCAL_HOST.match(host or ''):
        return 'local'
    return host


def usage(lines, idx, var):
    """What the variable does after it is set: the categories this lint cares about."""
    uses = re.compile(r'\$\{?' + re.escape(var) + r'\b')
    found = []
    for j, line in enumerate(lines):
        if j == idx or line.lstrip().startswith('#'):
            continue
        if not uses.search(line):
            continue
        if GREP.search(line):
            found.append('a grep pattern')
        if COMPARE.search(line) and uses.search(line):
            found.append('a comparison')
        if LISTY.search(line):
            found.append('an expected list')
        if TARGET.search(line):
            found.append('a target (host, path or device)')
    # keep the order the categories are declared in, without duplicates
    order = ['a grep pattern', 'a comparison', 'an expected list', 'a target (host, path or device)']
    return [c for c in order if c in found]


def excused(lines, idx):
    """A written reason within three lines above, or on the line itself."""
    for j in range(max(0, idx - LOOKAHEAD), idx + 1):
        line = lines[j]
        pos = line.find(MARKER)
        if pos < 0:
            continue
        reason = line[pos + len(MARKER):].strip()
        if len(reason) >= MARKER_REASON:
            return reason
        return ''      # a marker with nothing behind it is not an excuse
    return None


def scan(path):
    rel = os.path.relpath(path, ROOT)
    try:
        lines = open(path, encoding='utf-8', errors='replace').read().split('\n')
    except OSError:
        return []
    hits = []
    for i, line in enumerate(lines):
        if line.lstrip().startswith('#') or line.lstrip().startswith('//'):
            continue
        if MESSAGE.match(line):
            # a fallback inside a message is text: it prints "nothing" instead of blank and decides
            # nothing.
            continue
        for m in list(SH.finditer(line)) + list(JS.finditer(line)):
            var, default = m.group(1), m.group(3) if m.re is SH else m.group(2)
            default = default.strip().strip('\'"')
            if default == '' and re.search(r'-[nz]\s+"?\$\{?' + re.escape(var), line):
                # [ -n "${X:-}" ] is how a script under set -u asks "is this set?" - the empty default
                # is the point, and the test is the guard.
                continue
            host = host_of(default)
            if host == 'local':
                continue
            if host:
                why = 'defaults to a host (%s)' % host
            elif OPTIONAL.match(var):
                continue
            else:
                cats = usage(lines, i, var)
                if not cats:
                    continue
                why = 'then feeds ' + ', '.join(cats[:2])
            reason = excused(lines, i)
            if reason:
                continue
            hits.append((rel, i + 1, var, default[:40], why, reason == ''))
    return hits


def report(hits, stream=sys.stdout):
    for rel, line, var, default, why, bare in hits:
        note = '  [the marker above carries no reason]' if bare else ''
        print('%s:%d: %s defaulted to %r, %s%s' % (rel, line, var, default, why, note), file=stream)


def self_test():
    import tempfile
    cases = [
        # (name, body, must-flag the line that sets the variable)
        ('a blanked namespace filter inverts the comparison', '''set -u
NS=${NS:-com.aethon.eon.}
EXTRA=$(comm -23 <(printf '%s\\n' "$ACTUAL") <(printf '%s\\n' "$ALLOWED") | grep -v "^${NS}" || true)
''', True),
        ('a harness that defaults to the live site', """const BASE = process.env.BASE || 'https://aethon-eon.pages.dev/';
await fetch(BASE + 'version.json');
""", True),
        ('no APK reaches adb install', '''APK=${APK:-$(ls ./*.apk 2>/dev/null | head -1)}
adb install "$APK" || fail "the APK did not install"
''', True),
        ('a comparison against a defaulted expectation', '''WANT=${WANT:-2.0}
if [ "${WANT}" != "$GOT" ]; then exit 1; fi
''', True),
        ('an expected list built from a default', '''EXPECTED=${EXPECTED:-android.permission.INTERNET}
ALLOWED=$(printf '%s\\n' $EXPECTED | sort -u)
''', True),
        ('a duration keeps its default', '''SECS=${SECS:-20}
timeout "$SECS" adb shell true
''', False),
        ('a tool path keeps its default', '''SDK=${ANDROID_HOME:-/home/sandbox/sdk}
"$SDK/build-tools/33.0.1/aapt2" dump permissions app.apk
''', False),
        ('a local host keeps its default', '''BASE=${BASE:-http://127.0.0.1:8899/}
node check.mjs --base "$BASE"
''', False),
        ('a written reason is an exception', '''# defaulted-input-ok: the plugin name is fixed by AndroidX and cannot be renamed by a caller
NS=${NS:-com.aethon.eon.}
grep -v "^${NS}" x
''', False),
        ('a marker with no reason is not', '''# defaulted-input-ok:
NS=${NS:-com.aethon.eon.}
grep -v "^${NS}" x
''', True),
    ]
    bad = 0
    tmp = tempfile.mkdtemp()
    global ROOT
    keep, ROOT = ROOT, tmp
    try:
        for n, (name, body, want) in enumerate(cases):
            path = os.path.join(tmp, 'case%d.sh' % n)
            open(path, 'w').write(body)
            got = bool(scan(path))
            if got == want:
                print('ok   %-52s %s' % (name, 'flagged' if want else 'left alone'))
            else:
                print('FAIL %-52s expected %s' % (name, 'flagged' if want else 'left alone'))
                report(scan(path))
                bad += 1
    finally:
        ROOT = keep
    print('defaulted-inputs: %d of %d planted cases behave' % (len(cases) - bad, len(cases)))
    return 1 if bad else 0


# The three that were wrong in the tree, kept as fixtures so this check is proved against the real
# defect rather than against a shape invented for the test. Provenance is in each file's header.
PROOFS = [
    ('apk-perms-PrivateNS.sh', 2, 'PRIVATE_NS'),
    ('rtl-check-eon-BASE.mjs', 3, 'BASE'),
    ('numcheck-BASE.mjs', 3, 'BASE'),
    ('run-APK.sh', 2, 'APK'),
]


def prove():
    bad = 0
    base = os.path.join(ROOT, 'tools/ci/fixtures/defaulted-inputs')
    for name, line, var in PROOFS:
        path = os.path.join(base, name)
        if not os.path.exists(path):
            print('FAIL %-34s fixture missing at %s' % (name, path))
            bad += 1
            continue
        hits = scan(path)
        got = [(h[1], h[2]) for h in hits]
        if (line, var) in got:
            print('ok   %-34s %s flagged on line %d, the line that was wrong' % (name, var, line))
        else:
            print('FAIL %-34s expected %s on line %d, got %s' % (name, var, line, got or 'nothing'))
            bad += 1
    print('defaulted-inputs: %d of %d regressions caught on the exact line' % (len(PROOFS) - bad, len(PROOFS)))
    return 1 if bad else 0


def load_exceptions():
    if not os.path.exists(EXC_PATH):
        return {}
    data = json.load(open(EXC_PATH))
    return {(e['file'], e['var']): e.get('reason', '') for e in data.get('entries', [])}


def write_exceptions(hits):
    """Freeze what is there now, one entry per file and variable, each naming the owner.

    The list can only shrink: an entry that stops matching fails the check, so a tree that gets fixed
    loses its line instead of carrying a licence forever.
    """
    entries = {}
    for rel, _line, var, _default, why, _bare in hits:
        entries.setdefault((rel, var), (rel.split('/')[0], why))
    data = {
        'why': ('Fallbacks that were already in the tree when this check landed on 2026-12-09. Each one '
                'is a decision still owed by the tree that owns it: stop and say the input is missing, '
                'or write a defaulted-input-ok: reason. The list can only shrink - the check fails on an '
                'entry that no longer matches anything.'),
        'entries': [{'file': f, 'var': v,
                     'reason': ('frozen 2026-12-09, and it defaults to a live host - the case that matters '
                                'most: %s owns this file and decides' % owner) if why.startswith('defaults to a host') else
                               'frozen 2026-12-09: %s owns this file and decides' % owner}
                    for (f, v), (owner, why) in sorted(entries.items())],
    }
    json.dump(data, open(EXC_PATH, 'w'), indent=1)
    open(EXC_PATH, 'a').write('\n')
    return len(data['entries'])


def main(argv):
    if '--self-test' in argv:
        return self_test()
    if '--prove' in argv:
        return prove()
    hits = []
    for path in files():
        hits.extend(scan(path))
    if '--freeze' in argv:
        n = write_exceptions(hits)
        print('defaulted-inputs: %d entr%s frozen in %s'
              % (n, 'y' if n == 1 else 'ies', os.path.relpath(EXC_PATH, ROOT)))
        return 0
    frozen = load_exceptions()
    fresh = [h for h in hits if (h[0], h[2]) not in frozen]
    seen = {(h[0], h[2]) for h in hits}
    stale = [k for k in frozen if k not in seen]
    report(fresh)
    for f, v in sorted(stale):
        print('%s: the frozen entry for %s no longer matches anything - delete it, the list only shrinks'
              % (f, v))
    if fresh or stale:
        print('\ndefaulted-inputs: %d new fallback(s), %d stale frozen entr%s, %d frozen.'
              % (len(fresh), len(stale), 'y' if len(stale) == 1 else 'ies', len(hits) - len(fresh)))
        print('Either stop and say the input is missing, or write "%s <reason>" above the line.'
              % MARKER)
        return 1
    print('defaulted-inputs: %d files, %d frozen, no fallback turns a missing input into a plausible one.'
          % (len(files()), len(frozen)))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
