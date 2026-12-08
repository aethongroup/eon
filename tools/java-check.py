#!/usr/bin/env python3
"""Parse every .java file in the Android tree and fail on a syntax error, and on an annotation that is
attached to something other than a method or type (an @Override left on a field compiles nowhere).

This is not javac: it does not resolve types, so an API that does not exist at the project's
compileSdk still gets through. It catches the class of fault that shipped a non-compiling
MainActivity - a misplaced annotation, an unbalanced brace, a broken declaration - in a second,
without a JDK, which is all this environment has.
"""
import pathlib, sys

try:
    import javalang
except ImportError:
    print('javalang not installed: pip install --target /tmp/pylib javalang, then PYTHONPATH=/tmp/pylib')
    sys.exit(2)

root = pathlib.Path(__file__).resolve().parent.parent / 'android' / 'android' / 'app' / 'src' / 'main' / 'java'
files = sorted(root.rglob('*.java'))
if not files:
    sys.exit('no .java files found under %s' % root)

bad = 0
parse_fail = 0
for f in files:
    src = f.read_text(encoding='utf-8')
    try:
        tree = javalang.parse.parse(src)
    except Exception as e:
        bad += 1; parse_fail += 1
        print('does not parse: %s\n  %s' % (f.relative_to(root.parent.parent.parent.parent.parent), e))
        continue
    for path, node in tree:
        if isinstance(node, javalang.tree.FieldDeclaration) and node.annotations:
            names = ', '.join(a.name for a in node.annotations)
            bad += 1
            print('%s: annotation %s is attached to a field (%s)' % (f.name, names, ', '.join(d.name for d in node.declarators)))
print('java-check: %d/%d files parse, %d problem(s)' % (len(files) - parse_fail, len(files), bad))
sys.exit(1 if bad else 0)
