"""Every launcher/dock/taskbar/tray icon is the glyph alone, on transparency - no plate, no rounded square.
The glyph keeps EON's identity arcs, recoloured into a two-stop teal-cyan that reads on a dark surface AND on a
light one (each stop is >= 3.4:1 against both #030c1b and #eef8fc), because a plate-free icon has nothing but its
own strokes to hold contrast. Surfaces that cannot carry transparency keep their plate: the iOS apple-touch-icon
(iOS composites alpha onto black) and the Android maskable icon (maskable requires full bleed), and the Play Store
listing icon (Play rejects transparency)."""
from PIL import Image
import os
TOP, BOT = (8, 145, 178), (14, 116, 144)     # #0891b2 -> #0e7490
SRC = 'web/public/arcs-512.png'
FILL = 0.86
g = Image.open(SRC).convert('RGBA')
g = g.crop(g.getbbox())
w, h = g.size
a = g.getchannel('A')
grad = Image.new('RGBA', (w, h))
px = grad.load()
for y in range(h):
    t = y / max(1, h - 1)
    c = tuple(int(round(TOP[i] + (BOT[i] - TOP[i]) * t)) for i in range(3))
    for x in range(w):
        px[x, y] = (c[0], c[1], c[2], 0)
grad.putalpha(a)
g = grad

def icon(size, fill=FILL):
    c = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    s = g.copy(); s.thumbnail((int(round(size * fill)),) * 2, Image.LANCZOS)
    c.paste(s, ((size - s.width) // 2, (size - s.height) // 2), s)
    return c

targets = [('web/public/icon-512.png', 512), ('web/public/icon-192.png', 192),
           ('web/public/favicon-48.png', 48), ('web/public/favicon-32.png', 32), ('web/public/favicon-16.png', 16),
           ('desktop/icon.png', 512), ('desktop/tray.png', 32), ('desktop/tray@2x.png', 64)]
dens = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
for d, p in dens.items():
    targets.append((f'android/android/app/src/main/res/mipmap-{d}/ic_launcher.png', p))
    targets.append((f'android/android/app/src/main/res/mipmap-{d}/ic_launcher_round.png', p))
for path, size in targets:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    icon(size).save(path)
icon(48).save('web/public/favicon.ico', format='ICO', sizes=[(16, 16), (32, 32), (48, 48)])
print('shape-only icons written:', len(targets) + 1)
