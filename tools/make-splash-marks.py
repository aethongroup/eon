#!/usr/bin/env python3
"""Generate the Android splash mark bitmaps from the one mark the app draws.

The hand-over has to be invisible: the platform splash and the app's own opening screen must draw the mark
at the same size on the device. The app draws it at 0.296 of the screen's short side, contained, from
eon-mark.png (ink 303x337, aspect 0.899). At a 360 dp short side that is 106.56 dp tall and 95.9 dp wide.

A bitmap in a layer-list draws at its intrinsic dp size, so the bitmap has to be that size, with no
transparent margin - a margin inside the canvas is what made the splash mark 2 dp smaller than the app's.
So splash_mark.png is cropped to its ink and the ink is exactly 96 x 106.67 dp in every density.
splash_icon.png is the same ink at the same size, centred on the 288 dp canvas the Android 12 splash draws.

  python3 tools/make-splash-marks.py            # write the bitmaps
  python3 tools/make-splash-marks.py --check    # fail if any bitmap is not exactly this
"""
import sys, os, re
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, 'android/android/app/src/main/res')
SRC = os.path.join(ROOT, 'web/public/eon-mark.png')

# The number both surfaces must agree on is not written here. It is the fixed mark height in the opening
# screen (a CSS px there is a dp on Android), and the mark's aspect comes from the image, so the splash
# bitmaps are generated from that one line and there is no copy of the size anywhere.
OPEN = os.path.join(ROOT, 'web/public/eon-open.js')

def app_mark_dp():
    src = open(OPEN, encoding='utf-8').read()
    m = re.search(r'var MARK_H_ANDROID_DP = ([0-9.]+);', src)
    if not m:
        sys.exit('could not read MARK_H_ANDROID_DP from ' + OPEN)
    im = Image.open(SRC).convert('RGBA')
    bb = im.split()[3].getbbox()
    aspect = (bb[2] - bb[0]) / (bb[3] - bb[1])
    h = float(m.group(1))
    return h * aspect, h, m.group(1)

MARK_W_DP, MARK_H_DP, MARK_H_SRC = app_mark_dp()
DENSITIES = {'mdpi': 1.0, 'hdpi': 1.5, 'xhdpi': 2.0, 'xxhdpi': 3.0, 'xxxhdpi': 4.0}
ICON_CANVAS_DP = 288.0

def ink_px(d):
    return round(MARK_W_DP * d), round(MARK_H_DP * d)

def render_mark(w, h):
    im = Image.open(SRC).convert('RGBA')
    a = im.split()[3]
    bb = a.getbbox()
    im = im.crop(bb)
    # premultiplied resize: resizing RGBA channels separately pulls transparent pixels toward black
    # and leaves a dark fringe on the mark's thin lines
    return im.convert('RGBa').resize((w, h), Image.LANCZOS).convert('RGBA')

def target(name, d):
    w, h = ink_px(d)
    if name == 'splash_mark.png':
        return render_mark(w, h)
    c = round(ICON_CANVAS_DP * d)
    canvas = Image.new('RGBA', (c, c), (0, 0, 0, 0))
    canvas.paste(render_mark(w, h), ((c - w) // 2, (c - h) // 2))
    return canvas

def ink_of(im):
    bb = im.split()[3].getbbox()
    return None if not bb else (bb[2] - bb[0], bb[3] - bb[1], bb)

def main(check):
    bad = []
    for name in ('splash_mark.png', 'splash_icon.png'):
        for dens, d in DENSITIES.items():
            path = os.path.join(RES, 'drawable-' + dens, name)
            want_w, want_h = ink_px(d)
            if check:
                if not os.path.exists(path):
                    bad.append(f'{path}: missing'); continue
                got = ink_of(Image.open(path).convert('RGBA'))
                if not got:
                    bad.append(f'{path}: no visible mark'); continue
                w, h, bb = got
                wdp, hdp = w / d, h / d
                if abs(wdp - MARK_W_DP) > 0.5 or abs(hdp - MARK_H_DP) > 0.5:
                    bad.append(f'{path}: mark is {wdp:.2f} x {hdp:.2f} dp, must be {MARK_W_DP:.2f} x {MARK_H_DP:.2f} (MARK_H = {MARK_H_SRC} in the opening screen)')
                if name == 'splash_mark.png':
                    im = Image.open(path).convert('RGBA')
                    if bb != (0, 0, im.size[0], im.size[1]):
                        bad.append(f'{path}: canvas {im.size} is not cropped to the mark {bb}: a margin makes the splash mark smaller than the app\'s')
                else:
                    im = Image.open(path).convert('RGBA')
                    if im.size != (round(ICON_CANVAS_DP * d),) * 2:
                        bad.append(f'{path}: canvas {im.size} is not the {ICON_CANVAS_DP} dp the platform splash draws')
                    cx, cy = (bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2
                    if abs(cx - im.size[0] / 2) > 1 or abs(cy - im.size[1] / 2) > 1:
                        bad.append(f'{path}: mark is not centred on the canvas (centre {cx},{cy})')
                print(f'ok {dens:8s} {name:16s} ink {wdp:.2f} x {hdp:.2f} dp')
            else:
                os.makedirs(os.path.dirname(path), exist_ok=True)
                target(name, d).save(path, optimize=True)
                print('wrote', path)
    if not check:
        print(f'mark {MARK_W_DP:.2f} x {MARK_H_DP:.2f} dp (MARK_H_ANDROID_DP = {MARK_H_SRC} in the opening screen, the same number in dp)')
    if check and bad:
        for b in bad: print('FAIL', b, file=sys.stderr)
        sys.exit(1)

if __name__ == '__main__':
    main('--check' in sys.argv)
