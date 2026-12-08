#!/usr/bin/env python3
"""The tab icon, drawn for tab size instead of shrunk from the launcher art.

Two things break the 512 px arcs at 16-32 px: the strokes land under one pixel, and a copy of the mark scaled
down loses the gaps between turns. So the tab sizes get their own drawing: the same three arcs and the same
dot centre, with the stroke set in output pixels (1.3 at 16, 1.7 at 32, 2.1 at 48) and every gap kept wider
than the stroke. No plate: the tab icon is the shape alone on nothing, like the launcher icons, and
tests/favicon-legibility-regression.mjs measures exactly that (clear corners, ink covering 8-75% of the tile,
3:1 on a light and on a dark strip) with a synthetic plate as the control that has to fail.

The colours are the launcher pair (#0891b2 -> #0e7490), the only two stops that hold 3:1 on both a white tab
strip and a dark one. This script owns favicon-16/32/48 and favicon.ico; make-shape-icons.py no longer writes
them, so a generator run cannot leave a stale tab icon behind.
"""
from PIL import Image, ImageDraw
import io, math, struct

TOP, BOT = (8, 145, 178), (14, 116, 144)     # #0891b2 -> #0e7490
SS = 8                                        # supersample
SPEC = {16: dict(stroke=1.30, radii=(0.42, 0.315, 0.21), dot=1.15),
        32: dict(stroke=1.70, radii=(0.42, 0.315, 0.21), dot=1.45),
        48: dict(stroke=2.10, radii=(0.42, 0.315, 0.21), dot=1.80)}
STARTS = (-62, 26, 138)      # the gaps rotate from turn to turn, the way the mark's do
SWEEP = 248


def ink(size):
    """The mark's three arcs and its centre dot, drawn at this size in output pixels."""
    p = SPEC[size]
    n = size * SS
    layer = Image.new('L', (n, n), 0)
    d = ImageDraw.Draw(layer)
    w = p['stroke'] * SS
    c = n / 2
    for i, frac in enumerate(p['radii']):
        R = frac * n
        pts = [(c + R * math.cos(math.radians(STARTS[i] + SWEEP * t / 180)),
                c + R * math.sin(math.radians(STARTS[i] + SWEEP * t / 180))) for t in range(0, 181)]
        d.line(pts, fill=255, width=int(round(w)), joint='curve')
        for x, y in (pts[0], pts[-1]):          # round caps: a square end reads as a cut wire at 16 px
            d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=255)
    rr = p['dot'] * SS
    d.ellipse([c - rr, c - rr, c + rr, c + rr], fill=255)
    return layer.resize((size, size), Image.LANCZOS)


def tab_icon(size):
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    px = out.load()
    for y in range(size):
        t = y / max(1, size - 1)
        c = tuple(int(round(TOP[i] + (BOT[i] - TOP[i]) * t)) for i in range(3))
        for x in range(size):
            px[x, y] = (c[0], c[1], c[2], 0)
    out.putalpha(ink(size))
    return out


for s in (16, 32, 48):
    tab_icon(s).save(f'web/public/favicon-{s}.png')
    print('wrote', f'web/public/favicon-{s}.png')
def ico(path, sizes=(16, 32, 48)):
    """A real multi-frame .ico: Pillow's ICO writer only resamples one image, which would hand a browser a
    16 px drawing blown up to 32 instead of the 32 px one that was drawn for it. Frames are PNG payloads."""
    frames = []
    for s in sizes:
        buf = io.BytesIO()
        tab_icon(s).save(buf, format='PNG')
        frames.append((s, buf.getvalue()))
    head = struct.pack('<HHH', 0, 1, len(frames))
    offset = 6 + 16 * len(frames)
    entries, blobs = b'', b''
    for s, data in frames:
        entries += struct.pack('<BBBBHHII', s % 256, s % 256, 0, 0, 1, 32, len(data), offset)
        offset += len(data)
        blobs += data
    open(path, 'wb').write(head + entries + blobs)


ico('web/public/favicon.ico')
print('wrote web/public/favicon.ico (16 + 32 + 48)')
