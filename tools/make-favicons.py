"""The tab icon, drawn for tab size instead of shrunk from the launcher art.

Two things break the 512 px arcs at 16-32 px: the strokes land under one pixel, and the teal used for the
launcher icons (#0891b2) is dark enough to vanish on a dark tab strip while a bright cyan vanishes on a
light one. So the small sizes get their own drawing: a brand-night plate (#030c1b), which carries contrast
against a light tab strip, with a bright cyan spiral (10.8:1 against the plate) whose stroke is set in
output pixels, not scaled from the big art. The spiral keeps the mark's character - an opening curve around
an open centre - with the gap between turns preserved at every size, which is what a thickened copy of the
three-arc launcher glyph loses.
"""
from PIL import Image, ImageDraw
import math

NIGHT = (3, 12, 27, 255)
TOP, BOT = (127, 240, 255), (34, 211, 238)   # #7ff0ff -> #22d3ee
SS = 8                                        # supersample
# stroke in output pixels, and the pitch between turns is set from it: a gap narrower than the stroke
# closes into a blob when the curve is rasterised at 16 px, which is how the first attempt lost the spiral.
SPEC = {}
for _s, _st, _turns in ((16, 1.7, 1.15), (32, 2.6, 1.35), (48, 3.4, 1.45)):
    _r1 = _s / 2 - _st / 2 - 0.9          # the outer turn must not touch the plate edge
    _r0 = max(_st, _r1 - _turns * (_st + 1.2))
    SPEC[_s] = {'stroke': _st, 'turns': _turns, 'r0': _r0 / _s, 'r1': _r1 / _s}


def spiral(size):
    """A single open spiral in output pixels, so the stroke and the gaps are chosen, never inherited."""
    p = SPEC[size]
    n = size * SS
    layer = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx = cy = n / 2
    R = n / 2
    w = p['stroke'] * SS
    r0, r1 = p['r0'] * n, p['r1'] * n
    turns = p['turns'] * 2 * math.pi
    steps = 720
    pts = []
    for i in range(steps + 1):
        t = i / steps
        th = t * turns
        r = r0 + (r1 - r0) * (th / turns)
        pts.append((cx + r * math.cos(th - math.pi / 2), cy + r * math.sin(th - math.pi / 2)))
    d.line(pts, fill=(255, 255, 255, 255), width=int(round(w)), joint='curve')
    for x, y in (pts[0], pts[-1]):          # round caps: a square end reads as a cut wire at 16 px
        d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=(255, 255, 255, 255))
    layer = layer.resize((size, size), Image.LANCZOS)
    out = Image.new('RGBA', (size, size))
    px = out.load()
    a = layer.getchannel('A')
    for y in range(size):
        t = y / max(1, size - 1)
        c = tuple(int(round(TOP[i] + (BOT[i] - TOP[i]) * t)) for i in range(3))
        for x in range(size):
            px[x, y] = (c[0], c[1], c[2], 0)
    out.putalpha(a)
    return out


def tab_icon(size):
    c = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(c)
    r = max(2, int(round(size * 0.19)))
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=r, fill=NIGHT)
    g = spiral(size)
    c.paste(g, (0, 0), g)
    return c


for s in (16, 32, 48):
    tab_icon(s).save(f'web/public/favicon-{s}.png')
    print('wrote', f'web/public/favicon-{s}.png')
tab_icon(16).save('web/public/favicon.ico', format='ICO', sizes=[(16, 16), (32, 32), (48, 48)],
                  append_images=[tab_icon(32), tab_icon(48)])
print('wrote web/public/favicon.ico (16 + 32 + 48)')
