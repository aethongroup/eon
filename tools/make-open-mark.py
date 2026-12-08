#!/usr/bin/env python3
"""Embed the opening screen's mark into eon-open.js as a data URI, generated from the mark file.

The overlay must have its mark the moment its layer exists: a background assigned inside a load or
decode callback leaves the layer empty until the callback fires, which is a dark window with nothing
on it. So the mark is inlined here, from the source PNG, and this script is the only thing that writes
it - run it after the mark changes. tools/open-mark.hash records the source hash the embed came from,
and a test fails the build when the two disagree, so the embed cannot drift from the mark.
"""
import base64, hashlib, io, pathlib, re, sys

CHECK = '--check' in sys.argv
root = pathlib.Path(__file__).resolve().parent.parent
mark = root / 'web/public/eon-mark.png'
open_js = root / 'web/public/eon-open.js'
hash_file = root / 'tools/open-mark.hash'

try:
    from PIL import Image
except ImportError:
    sys.exit('Pillow is required: run this in the workspace box, not the tools box')

src = mark.read_bytes()
im = Image.open(io.BytesIO(src)).convert('RGBA')
im.thumbnail((303, 337), Image.LANCZOS)
buf = io.BytesIO()
im.save(buf, 'WEBP', quality=88, method=6)
uri = 'data:image/webp;base64,' + base64.b64encode(buf.getvalue()).decode()

js = open_js.read_text(encoding='utf-8')
m = re.search(r"var THUMB = '(data:image/webp;base64,[A-Za-z0-9+/=]*)';", js)
if not m:
    sys.exit('THUMB assignment not found in eon-open.js')
src_hash = hashlib.sha256(src).hexdigest()
recorded = hash_file.read_text(encoding='utf-8').strip() if hash_file.exists() else ''

if CHECK:
    problems = []
    if m.group(1) != uri:
        problems.append('the embedded mark does not match the mark file (regenerate with tools/make-open-mark.py)')
    if recorded != src_hash:
        problems.append('tools/open-mark.hash records %s but the mark file is %s' % (recorded[:16] or '(empty)', src_hash[:16]))
    if problems:
        for p in problems:
            print('STALE: ' + p)
        sys.exit(1)
    print('open mark: up to date (%d bytes, %dx%d, source %s)' % (len(buf.getvalue()), im.width, im.height, src_hash[:16]))
    sys.exit(0)

open_js.write_text(js.replace(m.group(1), uri, 1), encoding='utf-8')
hash_file.write_text(src_hash + '\n', encoding='utf-8')
print('embedded %d bytes of mark (%dx%d), source sha256 %s' % (len(buf.getvalue()), im.width, im.height, src_hash[:16]))
