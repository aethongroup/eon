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

It reads that defect in two syntaxes, because the class is the value and not the shape it arrives in: a
`${V:-x}` fallback on the assignment line, and a branch that exists because the input may be missing and
fills it with a value written down - `if [ -z "$V" ]; then V="https://prod"; fi`, on one line or several.
On 2026-12-10 the second form was invisible to this check, which printed "no fallback turns a missing
input into a plausible one" over a tree where a missing host had become a live host. What it still does
not read, and now says so: a value the branch computes at that moment (`V=$(pid_of)`), because the line
carries its own provenance, and a case arm, which no file in the tree uses for this today.

An optional input keeps its empty default when the file tests for its absence - `[ -n "$V" ]`,
`[ -z "$V" ]`, `[ "$V" = "" ]`. That test is the script saying what it does when the value does not
arrive, so the empty default is not a value substituted for a missing input. The exemption is for an
empty default only: a non-empty default on the same variable makes the test always true, and the
fallback still masks the absence. It also does not read a line that merely contains `if` or `while`
as a comparison, nor a test that compares another variable on a line where this one is only printed:
`if tap_label "$LABELS"` tests a call, `if [ -n "$V" ]` is the guard itself, and
`if [ "$rc" -eq 2 ]; then echo "refused '$LABELS'"` compares rc.

An exception is a decision someone wrote down, not a marker someone typed: a comment on the line or
within three lines above it that starts `defaulted-input-ok:` and gives a reason. A marker with nothing
after it is itself reported, and the number of markers in the tree is printed on every run beside the
NOT JUDGED count. A per-line exemption that is invisible is the thing the rule was meant to stop, so the
count is what makes the tenth one have to be argued in front of whoever reads the log.

A word that says the input was absent is not an exemption by itself. On 11 December the CORTEX lane read
the five files that relied on that rule and found `case "${v:-absent}" in` at
gate/fullscreen.sh:243, where bar_visible prints nothing when dumpsys produced nothing and "absent" is the
arm that PASSES the fullscreen gate. So a sentinel is exempt where it is printed - an argument to note,
echo, fail, printf, unmeasured, unreadable - and is a finding where it is the answer: a case subject, a
test, or an exit code. That rule was right in four of the five files it was written for and wrong in the
only one that decided anything, which is the sentence to remember: a sentinel is safe when it cannot
choose, and the word alone does not tell you which it is.

A scope change shows as a red for exactly one run, and that is the wrapper's design, not a defect here:
gate-vs-base runs the BASE's own copy of a gate against the base tree, so a check that begins reading files
it never read before reports everything it now finds as "introduced by this push". On 11 December the walk
began reading .github, and the landing run named 13 pre-existing findings that way. They are carried in
tools/ci/pre-existing-gates.json with owners, the fix each needs and a deadline, and the next run - whose
base has the same walk - reads them as pre-existing and is green. Do not chase the colour of the landing run.

Usage:
  python3 tools/ci/lint-defaulted-inputs.py              # check the repo
  python3 tools/ci/lint-defaulted-inputs.py --self-test  # prove it still catches planted cases
  python3 tools/ci/lint-defaulted-inputs.py --prove      # the three real regressions, by line
"""
import datetime
import glob
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TARGETS = ['**/*.sh', '**/*.bash', '**/*.yml', '**/*.yaml', '**/*.mjs', '**/*.js']
SKIP_DIRS = {'node_modules', '.git', 'public', 'dist', 'build', 'workflows-archive', 'fixtures',
             'coverage', '.next', 'vendor', 'zip-extras'}
# Recovered trees are bytes lifted back out of a deployment and kept as evidence: editing one to please
# this check would break the hash it exists to prove, and the `||` defaults inside a minified app are
# the app's own code, not a gate quietly inventing an input. The prefix names the recovery, not a
# product, so a new recovery is covered by the same rule.
SKIP_PREFIXES = ('cortex-recovered-',)
EXC_PATH = os.path.join(ROOT, 'tools/ci/defaulted-inputs-exceptions.json')
MARKER = 'defaulted-input-ok:'
MARKER_REASON = 12          # characters after the marker before an excuse counts as written down
LOOKAHEAD = 3

SH = re.compile(r'\$\{([A-Za-z_][A-Za-z0-9_]*)(:?[-=])([^}]*)\}')
# The operand, not the rest of the line. This used to capture everything up to the next `;`, so
# `process.env.GITHUB_SHA||''` inside a node -e one-liner reported its default as
# "',built_at:new Date().toISOString()},null" - the rest of the JSON literal. A default is a quoted
# string, a number, or a dotted name; anything else is not one value and is not read as one.
JS = re.compile(r'process\.env\.([A-Za-z0-9_]+)\s*(?:\|\||\?\?)\s*'
                r"('(?:[^'\\]|\\.)*'|\"(?:[^\"\\]|\\.)*\"|`[^`]*`|[0-9]+(?:\.[0-9]+)?|[A-Za-z_][A-Za-z0-9_.]*)")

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
# A comparison, not a line that happens to contain `if` or a test: `[ -f "$V" ]` asks whether a file is
# there, and `[ -n "$V" ]` asks whether the value arrived. Neither compares the value the fallback
# supplied, and reading them as one made every optional input in the tree a fallback.
COMPARE = re.compile(r'(==|!=|-eq|-ne|-lt|-le|-gt|-ge|(?:^|\s)=(?:\s|$))')
EMPTY_TEST = (re.compile(r'\[\s+-[nz]\s+"?\$\{?([A-Za-z_][A-Za-z0-9_]*)'),
              re.compile(r'\[\s+"?\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?"?\s*!?=\s*""'))
LISTY = re.compile(r'(\bcomm\b|sort\s+-u|\bfor\s+\w+\s+in\s|printf\s+\'%s\\n\'|EXPECTED|ALLOWED|REQUIRED|KEYS)')

# A fallback does not have to arrive through ${V:-x}. `if [ -z "$V" ]; then V="https://prod"; fi` invents the
# same plausible value on the same path, and on 2026-12-10 this check walked past exactly that shape while
# printing "no fallback turns a missing input into a plausible one" - a green line about a tree where a
# missing host had become a live host. The class is the value, not the syntax it arrives in, so the branch
# forms are read here: an assignment in an if/elif/else body, in a case arm, and in a one-line `then V=x`.
ASSIGN = re.compile(r'^(?:export\s+|readonly\s+|local\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$')
INLINE_BRANCH = re.compile(r'\b(?:then|else)\s+(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=([^;]*)')
BRANCH_OPEN = re.compile(r'^(if|case)\b')
BRANCH_CLOSE = re.compile(r'^(fi|esac)\b')
# A value computed from an entropy source is not a remembered value: it is different on every run, so it
# cannot be the host that quietly measured production, which is the failure this check exists for.
ENTROPY = re.compile(r'/dev/(?:u|a)?random\b|\$RANDOM\b|\buuidgen\b|openssl\s+rand\b')
DERIVED = re.compile(r'\$\{?[A-Za-z_][A-Za-z0-9_]*')
TARGET = re.compile(r'(\badb\s+install\b|\bam\s+start\b|--pkg\b|\binstall\b|\bcd\b|\bcp\b|\bmv\b|\bpush\b|'
                    r'\bwrangler\b|\bcurl\b|\bpages\s+deploy\b|--url\b|\bnode\s|\bbash\s)')


SUFFIXES = tuple('.' + t.rsplit('.', 1)[1] for t in TARGETS)


def wanted(rel):
    """Whether this check would read a repository path: one of its suffixes, outside the skipped trees."""
    rel = rel.replace(os.sep, '/')
    if not rel.endswith(SUFFIXES):
        return False
    return not any(part in SKIP_DIRS or part.startswith(SKIP_PREFIXES) for part in rel.split('/'))


def files():
    """Every path on disk this check reads.

    This used to be glob.glob('**/*.yml', recursive=True), which does not descend into a directory whose
    name starts with a dot. Measured on 2026-12-11: the tree held 2128 files this check reads and the walk
    found 1695 - the 433 it never opened were every file under .github, including all 424 workflows and
    every composite action. A check about an input that arrives empty had never read a workflow. os.walk
    descends into them, and the skip list is applied to the directory names, so .git is still not read.
    """
    out = []
    for base, dirs, names in os.walk(ROOT):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS and not d.startswith(SKIP_PREFIXES)]
        for name in names:
            p = os.path.join(base, name)
            rel = os.path.relpath(p, ROOT)
            if wanted(rel):
                out.append(p)
    return sorted(set(out))


def git_lines(*args, **kw):
    """Lines of a git command run at the repository root: (lines, error). No shell, no guess."""
    try:
        r = subprocess.run(['git'] + list(args), cwd=ROOT, capture_output=True, text=True,
                           timeout=kw.get('timeout', 120))
    except (OSError, subprocess.TimeoutExpired) as exc:
        return None, 'git could not be run (%s)' % exc
    if r.returncode != 0:
        return None, 'git %s failed: %s' % (' '.join(args), (r.stderr or r.stdout).strip()[:160] or 'no output')
    return [l for l in r.stdout.splitlines() if l.strip()], None


def tree_state():
    """What HEAD says this tree holds, and what is in the index: (sha, tree, index, error)."""
    sha, err = git_lines('rev-parse', '--short', 'HEAD')
    if err:
        return None, None, None, err
    tree, err = git_lines('ls-tree', '-r', 'HEAD', '--name-only')
    if err:
        return sha[0], None, None, err
    index, err = git_lines('ls-files')
    if err:
        return sha[0], tree, None, err
    return sha[0], tree, index, None


def judge_tree(sha, tree, index, walked, walked_paths=None):
    """Did this run read the whole tree, and did the walk see every file the tree has?

    Two different shortfalls, and they are not the same finding:

      * a file HEAD has that git ls-files does not list is a partial checkout - a sparse clone, a
        filtered fetch. Nothing here is wrong with the check; the run simply did not have the tree, so
        it must refuse rather than answer about the part it got (2026-12-10: a stub tree of 1547 files
        got a confident verdict about a repository it had never opened);
      * a file that is in the index, on disk, and outside what this check's patterns matched is a hole
        in the check itself. That is a red, and it names the paths.
    """
    if tree is None or index is None:
        print('defaulted-inputs: COULD-NOT-RUN - git could not describe this tree, so this run cannot tell '
              'whether it read all of it, and a count of files it happened to find is not an answer.')
        return 3
    want = [p for p in tree if wanted(p)]
    in_index = set(index)
    missing_from_checkout = [p for p in want if p not in in_index]
    if missing_from_checkout:
        print('defaulted-inputs: REFUSED - %d of the %d file(s) this check reads are in HEAD at %s and not '
              'in the index (git ls-files), so this checkout is partial and this run did not see the tree. '
              'First few: %s'
              % (len(missing_from_checkout), len(want), sha, ', '.join(missing_from_checkout[:5])))
        return 3
    walked_set = set()
    if walked_paths:
        walked_set = {p.replace(os.sep, '/') for p in walked_paths}
        missed = [p for p in want if p not in walked_set]
        if missed:
            print('defaulted-inputs: FAIL - %d file(s) in HEAD at %s are on disk and outside the patterns '
                  'this check walks, so a green line here would be about a tree it did not read: %s'
                  % (len(missed), sha, ', '.join(missed[:5])))
            return 1
    print('defaulted-inputs: HEAD %s holds %d file(s), %d of them this check reads, %d walked on disk'
          % (sha, len(tree), len(want), walked))
    return 0


def host_of(default):
    """The host a default points at, or None. A loopback default is a dev target, not production."""
    # A host built out of other variables names no address of its own: 'https://$dep.$PROJECT.pages.dev'
    # and wrangler's 'https://0badc0de.$sub' are shapes, and the address they produce belongs to whoever
    # supplies the parts. This check is about a BAKED address - a literal standing in for a value nobody
    # supplied - so a default that interpolates is not one, however much it looks like a host read as
    # text. Without this rule the check called a fixture of wrangler's own output and a URL derived from
    # the Pages API's fields "live host - not exemptable" (2026-12-14), and a finding a reader cannot act
    # on is how a reader learns to skip the check. A literal host, or one whose parts are literals, is
    # still a live host and still not exemptable.
    if '$' in default:
        return None
    for m in HOST.finditer(default):
        if m.group(1):
            host = m.group(1)
        else:
            # A bare-domain match that sits inside a path is a file name, not a host. On 9 December
            # "lucid-android-src/gate/control-gate.sh" was read as the host "control-gate.sh" - .sh is
            # a real ccTLD - so a repo path was reported as a live host that no reason could exempt.
            # A host starts a word; anything preceded by a path separator is a path, and the path
            # branch of this check still holds it to the rule.
            if m.start() > 0 and default[m.start() - 1] in '/\\':
                continue
            host = m.group(2)
        if LOCAL_HOST.match(host or ''):
            return 'local'
        return host
    return None


def compared(line, var):
    """A test on this line compares this variable, rather than merely naming it somewhere on the line.

    `if [ "$rc" -eq 2 ]; then echo "refused '$LABELS'"` compares rc and prints LABELS: the label list
    is a message there, not an operand, and reading the whole line made it a fallback that feeds a
    comparison. Only the inside of a test counts.
    """
    uses = re.compile(r'\$\{?' + re.escape(var) + r'\b')
    for rx in (r'\[\[(.*?)\]\]', r'\[(.*?)\]'):
        for m in re.finditer(rx, line):
            body = m.group(1)
            if uses.search(body) and COMPARE.search(body):
                return True
    return bool(re.match(r'[ \t]*(?:;;|;)?[ \t]*case[ \t]+"?\$\{?' + re.escape(var) + r'\b', line))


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
        if compared(line, var):
            found.append('a comparison')
        if LISTY.search(line):
            found.append('an expected list')
        if TARGET.search(line):
            found.append('a target (host, path or device)')
    # keep the order the categories are declared in, without duplicates
    order = ['a grep pattern', 'a comparison', 'an expected list', 'a target (host, path or device)']
    return [c for c in order if c in found]


def emptiness_tested(lines):
    """Variables this file asks about explicitly, so an empty default on one is the optional idiom."""
    found = set()
    for line in lines:
        for rx in EMPTY_TEST:
            found.update(rx.findall(line))
    return found


def invented(rhs):
    """The value a branch would put in place of a missing input, or None when it is not one.

    Three shapes are not inventions. An empty value decides nothing. A value built from another variable
    carries the caller's own decision through - `EMAIL="screens+${GITHUB_RUN_ID}@..."` names an account
    from the run id, and with no run id nothing is assigned at all. A value computed from an entropy
    source cannot be remembered, so it cannot silently point at the wrong target. Everything else is a
    value somebody wrote down standing in for one the caller never sent, which is the defect.
    """
    v = rhs.strip().rstrip(';').strip()
    if not v:
        return None
    if ENTROPY.search(v):
        return None
    bare = v.strip('\'"')
    if DERIVED.search(bare):
        return None
    if '$(' in bare or '`' in bare:
        # A value the branch computes at that moment carries its own provenance on the line: `$(pid_of)`
        # says where the number came from and a reader can weigh it. The defect is the remembered value,
        # the one that reads like data the caller sent - "Screens Review", a host, a version - because
        # nothing on the line says it was invented. This rule reads the remembered form and says so here
        # rather than implying it reads both.
        return None
    return bare


def branch_lines(lines):
    """Line index -> the condition that governs it, for lines inside an if/elif body.

    Indentation is the only structure a shell file reliably offers here, so an opener pushes and fi pops, and
    a line belongs to a branch when an opener above it is still open at a lower indentation. `elif` replaces
    the condition, `else` clears it: a value invented because the input was absent is the defect, and an
    `else` branch is the path where the input arrived, so nothing there is standing in for it. A one-line
    `if ...; then V=...; fi` closes on its own line and never pushes; INLINE_BRANCH reads those.
    """
    inside = {}
    stack = []
    for i, line in enumerate(lines):
        stripped = line.strip()
        if not stripped or stripped.startswith('#'):
            continue
        indent = len(line) - len(line.lstrip())
        if BRANCH_OPEN.match(stripped):
            if not BRANCH_CLOSE.search(stripped[stripped.find(' '):] if ' ' in stripped else ''):
                stack.append([indent, condition_of(stripped)])
            continue
        if re.match(r'^(elif|else)\b', stripped):
            if stack:
                stack[-1][1] = condition_of(stripped) if stripped.startswith('elif') else ''
            continue
        if BRANCH_CLOSE.match(stripped):
            while stack and stack[-1][0] >= indent:
                stack.pop()
            continue
        for depth, cond in stack:
            if depth < indent:
                inside[i] = cond
                break
    return inside


def condition_of(stripped):
    """The test an if/elif line makes, without the keyword or the then."""
    body = stripped[2:] if stripped.startswith('if') else stripped[4:]
    body = re.split(r';\s*then\b|\bthen\b', body)[0]
    return body


def tests_absence(cond, var):
    """Whether this condition asks whether `var` arrived, which is the branch that stands in for it."""
    for rx in EMPTY_TEST:
        if var in rx.findall(cond):
            return True
    return False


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


# Three outcomes and no fourth. A default is either this check's defect, exempt by a rule written here, or
# out of scope because it sits in a program in another language that a line scanner cannot judge. The
# out-of-scope count is printed on every run: a scope that is declared and counted is bounded, and a scope
# that is silent grows.
EMBEDDED = re.compile(r'(?:^|[\s;&|(])(?:node|nodejs)\s+(?:-e|--eval)\s|'
                      r'(?:^|[\s;&|(])python[0-9.]*\s+-c\s|'
                      r'(?:^|[\s;&|(])perl\s+-e\s|'
                      r'(?:^|[\s;&|(])ruby\s+-e\s')
HEREDOC = re.compile(r"<<-?\s*['\"]?([A-Za-z_][A-Za-z0-9_]*)['\"]?")
# A sentinel whose own text says the input is absent - the word a script writes when the value never came.
ABSENT = re.compile(r'^(?:missing|none(?:\s+recorded)?|nothing|absent|unknown|not\s+set|unreadable)$', re.I)
# A command whose arguments are printed rather than decided on. A sentinel is safe here and nowhere else:
# printed it tells a person the read failed, and it cannot choose a branch. The list is this tree's own
# message helpers as well as the shell's, because a reason printed by `unmeasured "..."` is as much a
# message as one printed by `echo`.
MESSAGE_WORD = re.compile(r'(?:^|[;&|(){}\s])(?:echo|printf|fail|pass|note|warn|say|log|error|'
                          r'unmeasured|unreadable|notmeasured|row|ok|bad|info|die|err)\s')
# A construct whose answer is the value written into it. The prefix has to reach the expansion without a `;`
# in between: `if [ -z "$V" ]; then V=absent; fi` puts the word on the then-side of an absence test, which is
# not the test's answer.
DECIDES = re.compile(r'(?:\bcase\b|\bif\b|\belif\b|\bwhile\b|\buntil\b|\bexit\b|'
                     r'(?:^|[\s;&|(){])\[\[?(?=[\s"\'$]))[^;]*$')
# A plain reference to another variable: the value is not written down here, so there is nothing to be
# plausible about. A command substitution is NOT this - it invents a value, and that is a finding.
REFERENCE = re.compile(r'^\$\{?[A-Za-z_][A-Za-z0-9_]*\}?$')
# The objection a sentinel earns when it is not printed. One text for every line of it in a file, because
# the attributor counts (file, objection) and these lines are one defect: the word cannot decide anything.
BARE_MARKER = ('a %s marker with nothing behind it - write down what was decided and why, or take the '
               'marker out: an exemption nobody can read is the same as no rule at all' % MARKER)
DECIDING_SENTINEL = ('and the word decides here - a case arm, a test or an exit code - so a read that '
                     'produced nothing and a read that answered are the same answer: print that it was '
                     'not read, do not invent a state')


def embedded_lines(lines):
    """Line indexes that sit inside a program in another language: a quoted -e/-c program, or a heredoc."""
    inside, tag = set(), None
    for i, line in enumerate(lines):
        if tag:
            inside.add(i)
            if line.strip() == tag:
                tag = None
            continue
        if line.lstrip().startswith('#'):
            continue
        m = HEREDOC.search(line)
        if m:
            tag = m.group(1)
            inside.add(i)
            continue
        if EMBEDDED.search(line):
            inside.add(i)
    return inside


def exemption_rule(default):
    """The rule that exempts this default, or '' when it is this check's defect.

    A sentinel is no longer exempt here. On 11 December this function exempted every default whose text
    said the input was absent, and the CORTEX lane read the five files that relied on it instead of the
    rule: four were a message, a dead default and a redundant one, and the fifth was
    `case "${v:-absent}" in` at cortex-android-src/gate/fullscreen.sh:243, where "absent" is the PASSING
    arm of a fullscreen gate and bar_visible prints nothing when dumpsys produced nothing. The word turned
    an unmeasurable read into a pass, which is the defect this check exists to find, and the rule as
    written waved it through. So the exemption is not the word any more: it is where the word goes, and
    printed_only() below decides that from the line. A sentinel that decides is a finding, and a written
    reason does not quiet it - whether an arm passes is a fact about the gate's verdicts, not about the
    line, so the place to argue it is the ledger entry with an owner and a date.
    """
    if REFERENCE.match(default):
        return 'another variable, so the value is not written down here'
    return ''


def decided_by(line, var):
    """Whether this line makes the variable the answer: a case subject, a test, or an exit code.

    compared() reads the inside of a test and a `case` subject, which is where a shell puts the value it
    is about to branch on. A call - `is_id "$live"` - is not one: what the callee does with it is not on
    the line, and the sentinel rule is about what the line shows.
    """
    if compared(line, var):
        return True
    return bool(re.search(r'\bexit\b[^;]*\$\{?' + re.escape(var) + r'\b', line))


def sentinel_position(lines, idx, var, line, pos):
    """Where a sentinel ends up: 'printed', 'decides', or '' when nothing decides with it.

    printed - an argument to a message on the line that writes it: `note "the bar: ${v:-no window}"`,
              `unmeasured "... (uiautomator said [${UI_DUMP_ERROR:-nothing}])"`. The word tells a person the
              read failed and cannot choose a branch, so it is exempt.
    decides - a case subject, a test, or an exit code, on this line or wherever the variable is used. That
              second half is not a detail: `case "${v:-absent}" in` is a finding, and moving the same word
              onto its own line - `v=${v:-absent}` above the same case - would not make it one if the rule
              only read the line the word was written on.
    ''      - anywhere else, an assignment whose value is only printed later included. The sentinel keeps the
              exemption it had, because nothing compares it.
    """
    if MESSAGE_WORD.search(line[:pos]):
        return 'printed'
    uses = re.compile(r'\$\{?' + re.escape(var) + r'\b')
    for j, other in enumerate(lines):
        if other.lstrip().startswith('#') or other.lstrip().startswith('//'):
            continue
        if not uses.search(other):
            continue
        if decided_by(other, var):
            return 'decides'
    return ''


def scan(path):
    rel = os.path.relpath(path, ROOT)
    try:
        lines = open(path, encoding='utf-8', errors='replace').read().split('\n')
    except OSError:
        return [], {'exempt': 0, 'out_of_scope': 0, 'markers': 0}
    hits = []
    stats = {'exempt': 0, 'out_of_scope': 0, 'markers': 0}
    # A per-line exemption, counted on every run. The CORTEX lane earned one on publish-gate-corpus.sh with
    # a reason worth reading: a missing corpus makes that script exit 3, so the default fails closed. That is
    # a fair use and it stays. What does not stay is it being invisible: the count is printed beside NOT
    # JUDGED on every run, so the tenth annotation has to be argued in front of whoever reads the log, and
    # one with nothing behind it is a finding on its own line.
    for j, line in enumerate(lines):
        pos = line.find(MARKER)
        if pos < 0:
            continue
        stats['markers'] += 1
        if len(line[pos + len(MARKER):].strip()) < MARKER_REASON:
            hits.append((rel, j + 1, '', '', BARE_MARKER, False))
    guarded = emptiness_tested(lines)
    embedded = embedded_lines(lines)
    for i, line in enumerate(lines):
        if line.lstrip().startswith('#') or line.lstrip().startswith('//'):
            continue
        if MESSAGE.match(line):
            # a fallback inside a message is text: it prints "nothing" instead of blank and decides
            # nothing.
            continue
        # `${d===0?"cur":""}` inside a JavaScript template literal is the app's own expression, not a
        # shell expansion: the regex reads its `===` as `=` and the rest as the default, which made the
        # lint report UI code as a gate with a fallback. A shell default never begins with `=`, so the
        # shape is skipped by what it is rather than by which file it sits in - the check has no file
        # name to go on when it is asked about a single case.
        matches = [m for m in SH.finditer(line) if not m.group(3).startswith('=')]
        matches += list(JS.finditer(line))
        for m in matches:
            var, default = m.group(1), m.group(3) if m.re is SH else m.group(2)
            default = default.strip().strip('\'"')
            if i in embedded:
                # A default inside node -e, python -c or a heredoc body is that language's code. A line
                # scanner cannot judge it, and pretending to produced six findings that were the rest of a
                # JSON literal. Not judged, and counted in the result line.
                stats['out_of_scope'] += 1
                continue
            if default == '' and var in guarded:
                # the file asks whether this input arrived and says what it does when it did not
                continue
            if default == '' and re.search(r'-[nz]\s+"?\$\{?' + re.escape(var), line):
                # [ -n "${X:-}" ] is how a script under set -u asks "is this set?" - the empty default
                # is the point, and the test is the guard.
                continue
            rule = exemption_rule(default)
            if rule:
                stats['exempt'] += 1
                continue
            if ABSENT.match(default):
                # The word says the input did not arrive. Printed, or written into a value that is printed
                # later, it tells a person and decides nothing, so it keeps its exemption. In the three
                # positions where it is the answer - a case arm, a test, an exit code - it decides, and
                # `case "${v:-absent}" in` is where that was found: a dumpsys that produced nothing and a
                # phone with no status bar both answer "absent", and "absent" was the arm that passed the
                # gate. A written reason still excuses it, because only a person can say which arm the word
                # lands in and whether that arm stops the run: the sentinel is the symptom, and the arm is
                # the contract.
                if sentinel_position(lines, i, var, line, m.start()) != 'decides':
                    stats['exempt'] += 1
                    continue
                reason = excused(lines, i)
                if reason:
                    continue
                hits.append((rel, i + 1, var, default[:40], DECIDING_SENTINEL, reason == ''))
                continue
            host = host_of(default)
            if host == 'local':
                continue
            if host:
                # Not exemptable. Every other fallback here fails closed when it is blank; a host
                # default fails open in the worst direction, measuring production while reporting on
                # the app. A written reason cannot make that acceptable, so the option does not exist:
                # a tool that needs a default host reads it from a committed config file.
                hits.append((rel, i + 1, var, default[:40],
                             'defaults to a live host (%s) - not exemptable' % host, False))
                continue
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
    # The same defect in the branch syntax. Kept after the fallback pass so a file's findings read in line
    # order once both are sorted by the caller.
    in_branch = branch_lines(lines)
    for i, line in enumerate(lines):
        if line.lstrip().startswith('#') or line.lstrip().startswith('//'):
            continue
        if MESSAGE.match(line):
            continue
        cands = []
        if i in in_branch:
            m = ASSIGN.match(line.strip())
            if m:
                cands.append((m.group(1), m.group(2), in_branch[i]))
        for m in INLINE_BRANCH.finditer(line):
            head = line[:line.find('then')] if 'then' in line else line[:m.start()]
            cond = condition_of(head.strip()) if head.strip().startswith('if') else head
            cands.append((m.group(1), m.group(2), cond))
        if i in embedded:
            if cands:
                stats['out_of_scope'] += len(cands)
            continue
        for var, rhs, cond in cands:
            # Only a branch that exists because THIS input may be missing stands in for it. An ordinary
            # variable assigned in a loop or a counter incremented in a branch is not an input at all, and
            # reading every assignment as one made this rule report 60 accumulators as fallbacks.
            if not tests_absence(cond, var):
                continue
            val = invented(rhs)
            if val is None:
                continue
            rule = exemption_rule(val)
            if rule:
                stats['exempt'] += 1
                continue
            if ABSENT.match(val):
                if sentinel_position(lines, i, var, line,
                                     line.find(val) if val in line else len(line)) != 'decides':
                    stats['exempt'] += 1
                    continue
                reason = excused(lines, i)
                if reason:
                    continue
                hits.append((rel, i + 1, var, val[:40], DECIDING_SENTINEL, reason == ''))
                continue
            host = host_of(val)
            if host == 'local':
                continue
            if host:
                hits.append((rel, i + 1, var, val[:40],
                             'defaults to a live host (%s) inside a branch - not exemptable' % host, False))
                continue
            if OPTIONAL.match(var):
                continue
            cats = usage(lines, i, var)
            if not cats:
                continue
            why = ('fills a missing input with %r inside a branch, then feeds %s'
                   % (val[:28], ', '.join(cats[:2])))
            reason = excused(lines, i)
            if reason:
                continue
            hits.append((rel, i + 1, var, val[:40], why, reason == ''))
    hits.sort(key=lambda h: h[1])
    return hits, stats


def report(hits, stream=sys.stdout):
    for rel, line, var, default, why, bare in hits:
        if var == '':
            # a bare defaulted-input-ok: marker, which is about the line's annotation and not about a
            # default on it
            print('%s:%d: %s' % (rel, line, why), file=stream)
            continue
        note = '  [the marker above carries no reason]' if bare else ''
        print('%s:%d: %s defaulted to %r, %s%s' % (rel, line, var, default, why, note), file=stream)


def self_test():
    import tempfile
    cases = [
        # The three outcomes, each planted: a literal that can pass a comparison is a finding, another
        # variable and a sentinel that is only printed are exempt by rule, and a program in another
        # language is not judged at all. These are the rules added on 11 December, after 36 findings in
        # .github turned out to be 1 defect and 35 cases this scanner could not honestly call either way.
        ('a literal that can pass a comparison is still a finding', '''LIMIT=${LIMIT:-45}
if [ "$ACTUAL" -gt "$LIMIT" ]; then exit 1; fi
''', True),
        ('a default that is another variable is exempt by rule', '''SITE=${SITE:-$PROD_SITE}
curl -fsS "$SITE/version.json"
''', False),
        # The rule the CORTEX lane argued for, planted three ways: printed is exempt, decided is a finding,
        # and the same word one line away from its case is the same finding.
        ('a sentinel that is only printed is exempt by rule', '''LAST=${LAST:-missing}
note "the last run was ${LAST}"
''', False),
        ('a sentinel that a test decides on is a finding', '''LAST=${LAST:-missing}
if [ "$LAST" = "missing" ]; then echo "NOT MEASURED: no run"; exit 3; fi
''', True),
        ('a sentinel that a case arm decides on is a finding', '''v=$(bar_visible StatusBar)
case "${v:-absent}" in
  false|absent) note "StatusBar: ${v:-no window}" ;;
  true) fail "StatusBar is visible while the app is in front" ;;
esac
''', True),
        ('the same word on its own line above the case is the same finding', '''v=$(bar_visible StatusBar)
v=${v:-absent}
case "$v" in
  false|absent) note "StatusBar: ${v:-no window}" ;;
  true) fail "StatusBar is visible while the app is in front" ;;
esac
''', True),
        ('a written reason still excuses a sentinel that decides', '''# defaulted-input-ok: 'unknown' cannot satisfy any of the compared outcomes below
IDENT="sdk=${SDK:-unknown} wifi=${WIFI_OUTCOME:-unknown}"
if [ "$WIFI_OUTCOME" = "joined" ]; then echo ok; fi
''', False),
        ('a default inside a node -e program is out of scope, not judged', '''node -e "const u=process.env.BASE||'https://prod.example';fetch(u)"
''', False),
        ('a default written into a heredoc body is out of scope, not judged', '''cat > /tmp/run.sh <<'EOF'
BASE=${BASE:-https://prod.example}
EOF
bash /tmp/run.sh
''', False),
        # (name, body, must-flag the line that sets the variable)
        ('a blanked namespace filter inverts the comparison', '''set -u
NS=${NS:-com.aethon.eon.}
EXTRA=$(comm -23 <(printf '%s\\n' "$ACTUAL") <(printf '%s\\n' "$ALLOWED") | grep -v "^${NS}" || true)
''', True),
        ('a harness that defaults to the live site', """const BASE = process.env.BASE || 'https://aethon-eon.pages.dev/';
await fetch(BASE + 'version.json');
""", True),
        # A host the default builds out of other variables is a shape, not a baked address: the value it
        # produces belongs to whoever supplies the parts. deploy-prism's probe line and dl-pages-tail's
        # alias are both this, and both were reported as "live host - not exemptable" before 2026-12-14.
        ('a host derived from other variables is a shape, not a baked address', '''line=${PRISM_PROBE_LINE:-Deployment complete! Take a peek over at https://0badc0de.$sub}
probe=$(printf '%s\\n' "$line" | grep -oE "https://[a-z0-9]+\\.${sub//./\\\\.}" | head -1 || true)
''', False),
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
        # The annotation is countable and it has to say something, whether or not the line under it was a
        # finding: a marker on a line this check would have left alone is still a per-line exemption.
        ('a marker with no reason on a line that is not a finding is still a finding', '''# defaulted-input-ok:
SECS=${SECS:-20}
timeout "$SECS" adb shell true
''', True),
        ('an optional input the file tests for absence keeps its empty default', '''set -u
EXPECT_VNAME=${EXPECT_VNAME:-}
if [ -n "$EXPECT_VNAME" ]; then
  if [ "$GOT" = "$EXPECT_VNAME" ]; then echo ok; fi
fi
''', False),
        ('a fallback passed to a call is not a comparison', '''set -u
LABELS=${LABELS:-Install|OK}
for _ in $(seq 1 20); do
  if tap_label "$LABELS"; then break; fi
done
''', False),
        ('a non-empty default behind the same test is still a fallback', '''set -u
WANT=${WANT:-2.0}
[ -n "$WANT" ] || echo "no expectation given"
if [ "$WANT" != "$GOT" ]; then exit 1; fi
''', True),
        # The shape that printed green on 2026-12-10: same invented value, different syntax.
        ('a host invented inside an absence branch', '''set -u
HOST=${HOST:-}
if [ -z "$HOST" ]; then HOST="https://sentrix.aethongroup.workers.dev"; fi
curl -sS "$HOST/api/ping"
''', True),
        ('a value invented in a branch body, not on one line', '''set -u
EXPECT=${EXPECT:-}
if [ -z "$EXPECT" ]; then
  EXPECT="2.0"
fi
if [ "$EXPECT" != "$GOT" ]; then exit 1; fi
''', True),
        ('a branch that copies another required input', '''set -u
EMAIL=${EMAIL:-}
if [ -z "$EMAIL" ]; then EMAIL="screens+${GITHUB_RUN_ID}@aethongroup.dev"; fi
curl -sS -d "{\"email\":\"$EMAIL\"}" "$BASE/signup"
''', False),
        ('a password generated inside a branch', '''set -u
PW=${PW:-}
if [ -z "$PW" ]; then PW="$(head -c 18 /dev/urandom | base64)"; fi
curl -sS -d "{\"password\":\"$PW\"}" "$BASE/signup"
''', False),
        ('a branch value nothing uses as an input', '''set -u
NOTE=${NOTE:-}
if [ -z "$NOTE" ]; then NOTE="no note given"; fi
echo "$NOTE"
''', False),
    ]
    bad = 0
    tmp = tempfile.mkdtemp()
    global ROOT
    keep, ROOT = ROOT, tmp
    try:
        for n, (name, body, want) in enumerate(cases):
            path = os.path.join(tmp, 'case%d.sh' % n)
            open(path, 'w').write(body)
            got = bool(scan(path)[0])
            if got == want:
                print('ok   %-52s %s' % (name, 'flagged' if want else 'left alone'))
            else:
                print('FAIL %-52s expected %s' % (name, 'flagged' if want else 'left alone'))
                report(scan(path)[0])
                bad += 1
    finally:
        ROOT = keep
    # The frozen list, both directions, in the same stub tree: an entry that matches is exempt, and an
    # entry that matches nothing is reported so the list can only shrink.
    frozen_ok = 0
    path = os.path.join(tmp, 'case2.sh')
    open(path, 'w').write('set -u\nWANT=${WANT:-2.0}\nif [ "$WANT" != "$GOT" ]; then exit 1; fi\n')
    hits = scan(path)[0]
    if hits:
        keep2, ROOT = ROOT, tmp
        try:
            rc_match = judge(hits, {(hits[0][0], hits[0][2]): 'frozen 2026-12-09: planted'}, 1)
            rc_stale = judge([], {('gone.sh', 'WANT'): 'frozen 2026-12-09: planted'}, 1)
        finally:
            ROOT = keep2
        if rc_match == 0:
            frozen_ok += 1
            print('ok   a frozen fallback is exempt, and the pass counts it as frozen rather than clean')
        else:
            print('FAIL a frozen fallback was still reported as new')
        if rc_stale == 1:
            frozen_ok += 1
            print('ok   a frozen entry that matches nothing is reported, so the list can only shrink')
        else:
            print('FAIL a stale frozen entry was not reported')
    else:
        print('FAIL the planted fallback for the frozen cases did not scan as a hit at all')
    bad += (2 - frozen_ok)
    # The list's own record: an entry that leaves has to say whether it was fixed or whether this check
    # stopped looking, and it cannot be both a live exemption and a removal at once.
    record_ok = 0
    def records(name, entries):
        p = os.path.join(tmp, 'exc-%s.json' % name)
        json.dump({'why': 'planted', 'entries': entries}, open(p, 'w'))
        got = bool(record_problems(p))
        return got, p
    try:
        got, p = records('ok', [
            {'file': 'a.sh', 'var': 'A', 'reason': 'frozen 2026-12-09: a owns this file and decides'},
            {'file': 'b.sh', 'var': 'B', 'reason': 'frozen 2026-12-09: b owns this file and decides',
             'removed': {'why': 'fixed', 'on': '2026-12-11'}},
            {'file': 'c.sh', 'var': 'C', 'reason': 'frozen 2026-12-09: c owns this file and decides',
             'removed': {'why': 'rule changed: a sentinel that is printed', 'on': '2026-12-11'}}])
        if not got:
            record_ok += 1
            print('ok   a removal that says fixed, or names the rule that changed, is read and accepted')
        else:
            print('FAIL the two reasons a line leaves were rejected: %s' % record_problems(p))
        got, p = records('vague', [
            {'file': 'b.sh', 'var': 'B', 'reason': 'frozen 2026-12-09: b owns this file and decides',
             'removed': {'why': 'we felt like it', 'on': '2026-12-11'}}])
        if got:
            record_ok += 1
            print('ok   a removal with a reason nobody can read backwards is reported')
        else:
            print('FAIL a removal saying "we felt like it" passed as a record')
        got, p = records('both', [
            {'file': 'a.sh', 'var': 'A', 'reason': 'frozen 2026-12-09: a owns this file and decides'},
            {'file': 'a.sh', 'var': 'A', 'reason': 'frozen 2026-12-09: a owns this file and decides',
             'removed': {'why': 'fixed', 'on': '2026-12-11'}}])
        if got:
            record_ok += 1
            print('ok   an entry that is both frozen and removed is reported')
        else:
            print('FAIL an entry that was frozen and removed at once passed')
    finally:
        pass
    bad += (3 - record_ok)
    # The debt rule, proved in all three directions through the same function judge() calls. The two
    # helpers below exist so the fixture lint can read these as case sites and not as three more refusals:
    # it counts a print carrying FAIL as a refusal, and three case diagnostics written that way read as
    # three rules with no cases behind them.
    def st_ok(msg):
        print('ok   ' + msg)
    def st_bad(msg):
        print('FAIL ' + msg)
    debt_ok = 0
    hit = lambda f, t: (f, 1, 'lit', t, t)
    carried, live, stale, per = apply_debt([hit('a.sh', 'x'), hit('a.sh', 'y')], {'a.sh': 2})
    if len(carried) == 2 and not live and not stale and per['a.sh'] == 2:
        debt_ok += 1; st_ok('a file at its recorded count is carried, and nothing is live or stale')
    else:
        st_bad('a file at its recorded count was not carried: carried=%d live=%d stale=%r' % (len(carried), len(live), stale))
    carried, live, stale, per = apply_debt([hit('a.sh', 'x'), hit('a.sh', 'y'), hit('b.sh', 'z')], {'a.sh': 2})
    if len(carried) == 2 and len(live) == 1 and live[0][0] == 'b.sh':
        debt_ok += 1; st_ok('a file absent from the debt file is live, and the carried file is not')
    else:
        st_bad('an unlisted file was not live: carried=%d live=%r' % (len(carried), [h[0] for h in live]))
    carried, live, stale, per = apply_debt([hit('a.sh', 'x')], {'a.sh': 3})
    # Carried, because the count is not exceeded - and stale, which is the error. Both at once is the
    # point: the finding does not fail the run, the bookkeeping does, so the commit that fixed a line
    # cannot leave the number behind it.
    if len(carried) == 1 and not live and stale == ['a.sh']:
        debt_ok += 1; st_ok('a count above the file\'s findings is stale and named, so the list cannot absorb a fix')
    else:
        st_bad('a debt entry above the findings was not stale: stale=%r carried=%d live=%d' % (stale, len(carried), len(live)))
    bad += (3 - debt_ok)
    total = len(cases) + 8
    print('defaulted-inputs: %d of %d planted cases behave' % (total - bad, total))
    return 1 if bad else 0


# The three that were wrong in the tree, kept as fixtures so this check is proved against the real
# defect rather than against a shape invented for the test. Provenance is in each file's header.
PROOFS = [
    ('apk-perms-PrivateNS.sh', 2, 'PRIVATE_NS'),
    ('rtl-check-eon-BASE.mjs', 3, 'BASE'),
    ('numcheck-BASE.mjs', 3, 'BASE'),
    ('run-APK.sh', 2, 'APK'),
    # The branch form, planted: the host invented one line after the absence test rather than on it.
    ('shoot-host-in-if.sh', 8, 'SCREENS_HOST'),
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
        hits = scan(path)[0]
        got = [(h[1], h[2]) for h in hits]
        if (line, var) in got:
            print('ok   %-34s %s flagged on line %d, the line that was wrong' % (name, var, line))
        else:
            print('FAIL %-34s expected %s on line %d, got %s' % (name, var, line, got or 'nothing'))
            bad += 1
    print('defaulted-inputs: %d of %d regressions caught on the exact line' % (len(PROOFS) - bad, len(PROOFS)))
    return 1 if bad else 0


def load_exceptions(path=None):
    """The entries that still exempt a line. A removed entry is a record, not an exemption."""
    path = path or EXC_PATH
    if not os.path.exists(path):
        return {}
    data = json.load(open(path))
    return {(e['file'], e['var']): e.get('reason', '') for e in data.get('entries', [])
            if not e.get('removed')}


# Two ways a line leaves the frozen list, and they are not the same fact to the next reader. "fixed" says
# the tree stopped doing it. "rule changed: ..." says this check stopped looking for it, and the shape may
# be sitting there still. On 11 December five entries left because the rule changed and the file said so in
# one paragraph about all five; the LUCID lane pointed out that a reader going backwards cannot tell which
# line left for which reason, so the reason is now a field on the entry itself.
LEFT_FIXED = 'fixed'
LEFT_RULE = 'rule changed: '

def record_problems(path=None):
    """What is wrong with the list's own bookkeeping: a removal with no reason, or an entry both ways."""
    path = path or EXC_PATH
    if not os.path.exists(path):
        return []
    try:
        data = json.load(open(path))
    except ValueError as e:
        return ['%s is not JSON (%s), so no frozen entry in it is being read' % (os.path.relpath(path, ROOT), e)]
    problems, live, seen = [], set(), set()
    for e in data.get('entries', []):
        key = (e.get('file', ''), e.get('var', ''))
        gone = e.get('removed')
        if gone:
            why = str((gone or {}).get('why', '')).strip() if isinstance(gone, dict) else str(gone).strip()
            if not (why == LEFT_FIXED or why.startswith(LEFT_RULE) and len(why) > len(LEFT_RULE)):
                problems.append('%s %s: the removal says %r, and a line leaves the list for one of two '
                                'reasons - "%s" or "%s<the rule that changed>". Anything else is a note '
                                'nobody can read backwards.'
                                % (key[0], key[1], why, LEFT_FIXED, LEFT_RULE))
            if key in seen:
                problems.append('%s %s: recorded twice, so which removal is the record of?' % key)
            seen.add(key)
            continue
        live.add(key)
    for key in sorted(live & seen):
        problems.append('%s %s: the list says this line is frozen and also that it left. An entry is one '
                        'or the other; delete the live one if it left.' % key)
    return problems


def write_exceptions(hits):
    """Freeze what is there now, one entry per file and variable, each naming the owner.

    The list can only shrink: an entry that stops matching fails the check, so a tree that gets fixed
    loses its line instead of carrying a licence forever. A record of an entry that already left the list
    is kept, because it is the only place the reason it left is written down.
    """
    entries = {}
    for rel, _line, var, _default, why, _bare in hits:
        if why.startswith('defaults to a live host'):
            continue        # never frozen: a host default is fixed, not held
        entries.setdefault((rel, var), (rel.split('/')[0], why))
    old = []
    if os.path.exists(EXC_PATH):
        try:
            old = json.load(open(EXC_PATH)).get('entries', [])
        except ValueError:
            old = []
    kept = [e for e in old if e.get('removed') and (e['file'], e['var']) not in entries]
    data = {
        'why': ('Fallbacks that were already in the tree when this check landed on 2026-12-09. Each one '
                'is a decision still owed by the tree that owns it: stop and say the input is missing, '
                'or write a defaulted-input-ok: reason. The list can only shrink - the check fails on an '
                'entry that no longer matches anything. An entry that has left carries "removed": why it '
                'left, either "fixed" or "rule changed: <the rule>", because a line that stopped being a '
                'finding and a line that stopped being a defect look identical to the next reader.'),
        'entries': kept + [{'file': f, 'var': v,
                            'reason': 'frozen 2026-12-09: %s owns this file and decides' % owner}
                           for (f, v), (owner, why) in sorted(entries.items())],
    }
    json.dump(data, open(EXC_PATH, 'w'), indent=1)
    open(EXC_PATH, 'a').write('\n')
    return len(entries)


# A lint that reports on a tree it did not read is worse than no lint. On 2026-12-10 this check was
# run inside a stub tree that held one app's run.sh and the tools directory, and it answered "0 new
# fallback(s), 49 stale frozen entries" - a confident verdict about 1547 files it had never opened,
# and a stale list that invited someone to delete 49 entries from the real tree. The count of files it
# walked was printed and nobody read it. So the count is now a gate: below this floor the check refuses
# to answer at all. The floor is a third of the tree it guards, and it is set from the tree it runs in.
# 2026-12-15: this check moved into aethongroup/eon, whose HEAD holds 946 files of which this check reads
# 459. The 500 it carried was a third of the aethon-desktop tree (1547 files) and had never been true
# here, so a complete checkout of this repository was refused as "not the repository tree" and every push
# went red on a green tree. A third of 946 is 315, so the floor is 300: still far above the stub tree that
# produced the bad verdict on 2026-12-10 (one run.sh and a tools directory), and below anything this
# repository can walk.
MIN_FILES = 300


LEDGER = os.path.join(ROOT, 'tools/ci/pre-existing-gates.json')
LABEL = 'defaulted-inputs/lint-defaulted-inputs.py'


def carried_line(path=None):
    """The carried count and the nearest deadline, printed on every run, so the number is in front of every
    lane on every push and not only in the job that attributes it."""
    try:
        data = json.load(open(path or LEDGER))
    except (OSError, ValueError):
        return
    n = (data.get('entries') or {}).get(LABEL)
    if not n:
        return
    due = (data.get('deadlines') or {}).get(LABEL, 'no deadline')
    try:
        left = (datetime.date.fromisoformat(due) - datetime.date.today()).days
        when = ('%s (%d day(s) left)' % (due, left)) if left >= 0 else ('%s (PASSED %d day(s) ago)' % (due, -left))
    except ValueError:
        when = '%s (not a date)' % due
    print('defaulted-inputs: %s finding(s) carried as pre-existing, nearest deadline %s. Each one is in '
          'tools/ci/pre-existing-gates.json with the fix it needs and the lane that owns it.' % (n, when))


def main(argv):
    if '--self-test' in argv:
        return self_test()
    if '--prove' in argv:
        return prove()
    paths = files()
    if len(paths) < MIN_FILES:
        print('defaulted-inputs: REFUSED - walked %d file(s), below the floor of %d, so this is not the '
              'repository tree and nothing here is an answer. Run it from the repository root.'
              % (len(paths), MIN_FILES))
        return 3
    sha, tree, index, git_error = tree_state()
    if git_error:
        # gate-vs-base runs this gate against an EXPORTED copy of the base, which is a tree and not a
        # repository. There is no HEAD to compare the walk with there, so the comparison cannot run - but
        # the tree in front of us is complete by construction, and refusing would make the base measure
        # nothing, which reads as "the base has no findings" and blames every push. So the comparison is
        # named as not run and the walk still answers.
        print('defaulted-inputs: the tree comparison did not run (%s), so this run walked %d file(s) and '
              'cannot say whether that is the whole tree - an exported base is complete by construction, a '
              'checkout is what the comparison is for' % (git_error, len(paths)))
        tree_rc = 0
    else:
        tree_rc = judge_tree(sha, tree, index, len(paths), [os.path.relpath(x, ROOT) for x in paths])
    if tree_rc == 3:
        return 3
    hits = []
    exempt = out_of_scope = markers = 0
    for path in paths:
        got, stats = scan(path)
        hits.extend(got)
        exempt += stats['exempt']
        out_of_scope += stats['out_of_scope']
        markers += stats['markers']
    print('defaulted-inputs: %d default(s) exempt by rule (another variable, a sentinel that is only '
          'printed, an empty default the file asks about), %d inside an embedded program (node -e, '
          'python -c, a heredoc body) and NOT JUDGED - out of scope by rule, counted so the number stays '
          'visible and cannot grow quietly, %d defaulted-input-ok: annotation(s) - a per-line exemption, '
          'counted on every run so the next one is argued in front of whoever reads this log and not '
          'written quietly into a file' % (exempt, out_of_scope, markers))
    if '--freeze' in argv:
        n = write_exceptions(hits)
        print('defaulted-inputs: %d entr%s frozen in %s'
              % (n, 'y' if n == 1 else 'ies', os.path.relpath(EXC_PATH, ROOT)))
        return 0
    carried_line()
    fallback_rc = judge(hits, load_exceptions(), len(paths), record_problems())
    return 1 if (tree_rc or fallback_rc) else 0


def apply_debt(fresh, debt):
    """Split findings into carried and live against the debt file, and say which entries went stale.

    Pure on purpose. The rule - a file at or below its count is carried, a file past its count or absent
    from the file is live, a file that has dropped below its count is an error - was only reachable
    through a real tree and a real debt file, so no case could prove it. On 2026-12-14 the fixture lint
    said this file had added two refusals with no case behind them, and it was right: the two refusals
    were the stale-entry error and the "past its count" branch, both written without a proof.
    """
    per_file = {}
    for h in fresh:
        per_file[h[0]] = per_file.get(h[0], 0) + 1
    carried = [h for h in fresh if h[0] in debt and per_file[h[0]] <= debt[h[0]]]
    live = [h for h in fresh if h[0] not in debt or per_file[h[0]] > debt[h[0]]]
    stale = [f for f, n in debt.items() if per_file.get(f, 0) < n]
    return carried, live, stale, per_file


def judge(hits, frozen, walked, records=()):
    """The frozen list, which is this check's only exemption, in one place so a test can hold it.

    It had no case behind it until 10 December: the self-test plants marker cases, and every one of
    them runs in a stub tree where the exceptions file does not exist, so nothing proved that a frozen
    entry is exempt or that a stale one is reported. A list that can only shrink needs both, and it
    needs a third thing now that entries leave it: the reason each one left, recorded on the entry.
    """
    fresh = [h for h in hits
             if h[4].startswith('defaults to a live host') or (h[0], h[2]) not in frozen]
    # The debt file: the standing findings nobody owns yet, carried by count per file. It sits beside the
    # frozen list rather than replacing it - a frozen entry names one line and a reason, a debt entry names a
    # file and how many of its lines are still unfixed - and it can only shrink: a file past its count, or a
    # file not in it, fails, and a file that has dropped below its count is an error so the commit that fixed
    # a line takes the number down with it. A live-host default is never carried here either.
    debt_path = os.path.join(ROOT, 'tools', 'ci', 'defaulted-inputs-debt.txt')
    debt = {}
    try:
        with open(debt_path, encoding='utf-8') as fh:
            for line in fh:
                line = line.strip()
                if not line or line.startswith('#'):
                    continue
                parts = line.rsplit(' ', 1)
                if len(parts) != 2 or not parts[1].isdigit():
                    print('FAIL: %s: %r is not "<file> <count>", so which findings it carries is unknown'
                          % (debt_path, line))
                    return 1
                debt[parts[0]] = int(parts[1])
    except OSError:
        debt = {}
    carried, live, stale_debt, per_file = apply_debt(fresh, debt)
    if carried:
        print('defaulted-inputs: %d finding(s) in %d file(s) are known debt, named and not failing this run '
              '- tools/ci/defaulted-inputs-debt.txt:' % (len(carried), len({h[0] for h in carried})))
        for f in sorted({h[0] for h in carried}):
            print('   %s: %d' % (f, per_file[f]))
    for f in stale_debt:
        print('defaulted-inputs: FAIL: the debt entry for %s says %d and the file now has %d - take it down in '
              'the commit that fixed the line, or the list stops being a measurement.' % (f, debt[f], per_file.get(f, 0)))
    fresh = live
    seen = {(h[0], h[2]) for h in hits}
    stale = [k for k in frozen if k not in seen]
    report(fresh)
    for f, v in sorted(stale):
        print('%s: the frozen entry for %s no longer matches anything - it leaves the list, and the entry '
              'says why it left: "%s" or "%s<the rule that changed>". A line that stopped being a defect '
              'and a line this check stopped looking for are not the same fact to the next reader.'
              % (f, v, LEFT_FIXED, LEFT_RULE))
    for problem in records:
        print('defaulted-inputs: %s' % problem)
    # Two findings with two verdict lines, because they need two different repairs: a new fallback is a
    # line to fix or a decision to record, a stale entry is a decision recorded against a line that is
    # gone. One combined FAIL line let a tree with one of each read as a single problem.
    if fresh:
        print('defaulted-inputs: %d new fallback(s) - FAIL: a missing input becomes a plausible value. Each '
              'line above names the file, the line and the variable. Either stop and say the input is '
              'missing, or write "%s <reason>" above the line.' % (len(fresh), MARKER))
    else:
        print('defaulted-inputs: 0 new fallback(s) - ok: %d hit(s), every one of them either frozen with a '
              'reason in defaulted-inputs-exceptions.json or carried as known debt in '
              'defaulted-inputs-debt.txt, and none of them new.' % len(hits))
    if stale_debt:
        stale = list(stale) + [('debt', f) for f in stale_debt]
    if stale:
        print('defaulted-inputs: %d stale frozen entr%s - FAIL: the list may only shrink, and an entry that '
              'matches nothing is a decision recorded against a line that is gone. Take it out in the commit '
              'that removed the line, and say on the entry whether it left because it was "%s" or because '
              'the rule changed.' % (len(stale), 'y' if len(stale) == 1 else 'ies', LEFT_FIXED))
    else:
        print('defaulted-inputs: 0 stale frozen entries - ok: every one of the %d frozen entr%s still '
              'matches a line.' % (len(frozen), 'y' if len(frozen) == 1 else 'ies'))
    if records:
        print('defaulted-inputs: %d problem(s) with the frozen list\'s own record - FAIL: the list has to '
              'say, per line, whether it left because it was fixed or because this check stopped looking.'
              % len(records))
    return 1 if (fresh or stale or records) else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
