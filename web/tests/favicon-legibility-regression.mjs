/* The tab icon is the shape alone on nothing: no plate behind the glyph, the same as the launcher icons
   and the in-app marks. It still has to read at tab size, so this measures both halves of that rule:
   the plate is gone (transparent corners, most pixels clear) and the mark itself holds its contrast on a
   light strip and on a dark one. A synthetic filled plate is fed through the same detector as a control,
   so a plate coming back cannot pass silently. */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const py = `
import json,sys
from PIL import Image, ImageDraw
def lum(c):
    f=lambda v:(v/255)/12.92 if v/255<=0.03928 else (((v/255)+0.055)/1.055)**2.4
    return 0.2126*f(c[0])+0.7152*f(c[1])+0.0722*f(c[2])
def ratio(a,b):
    la,lb=lum(a),lum(b);hi,lo=max(la,lb),min(la,lb);return (hi+0.05)/(lo+0.05)
def probe(im):
    w,h=im.size; px=list(im.getdata()); n=len(px)
    solid=[p for p in px if p[3]>128]
    clear=sum(1 for p in px if p[3]==0)
    corners=[px[0][3],px[w-1][3],px[-w][3],px[-1][3]]
    mark=None
    if solid:
        s=sorted(solid,key=lambda p:lum(p[:3]))[len(solid)//2]
        mark=s[:3]
    return {'w':w,'h':h,'solid':len(solid),'n':n,'clear_share':clear/n,'corners':corners,'mark':mark}
out={}
for s in (16,32,48):
    out[s]=probe(Image.open(sys.argv[1]+'/favicon-%d.png'%s).convert('RGBA'))
# control: a filled rounded plate with a glyph on it, which the plate test must catch
ctl=Image.new('RGBA',(32,32),(0,0,0,0)); d=ImageDraw.Draw(ctl)
d.rounded_rectangle([0,0,31,31],radius=6,fill=(3,12,27,255)); d.ellipse([9,9,22,22],outline=(95,227,247,255),width=2)
out['control']=probe(ctl)
if out[16]['mark']:
    out['contrast']={'white':ratio(out[16]['mark'],(255,255,255)),'night':ratio(out[16]['mark'],(3,12,27))}
print(json.dumps(out))
`;
const r = JSON.parse(execFileSync('python3', ['-c', py, path.join(root, 'public')], { encoding: 'utf8' }));
const fails = [];
const platey = m => m.corners.some(a => a > 0) || m.clear_share < 0.15;
for (const s of [16, 32, 48]) {
  const m = r[s];
  if (m.w !== s || m.h !== s) fails.push(`favicon-${s}: is ${m.w}x${m.h}`);
  if (platey(m)) fails.push(`favicon-${s}: draws a plate behind the glyph (corners ${JSON.stringify(m.corners)}, only ${(m.clear_share * 100).toFixed(0)}% of the tile is clear); the mark must be the shape alone`);
  const cover = m.solid / m.n;
  if (cover < 0.08) fails.push(`favicon-${s}: the mark covers ${(cover * 100).toFixed(1)}% of the tile, so it reads as a blank tab`);
  if (cover > 0.75) fails.push(`favicon-${s}: the mark covers ${(cover * 100).toFixed(1)}% of the tile, so it reads as a blob`);
}
// Control: the detector has to catch a real plate, or the passes above prove nothing.
if (!platey(r.control)) fails.push('control: a filled plate with a glyph on it was not flagged, so the plate check measures nothing');
const c = r.contrast || {};
if (!(c.white >= 3 && c.night >= 3)) fails.push(`favicon-16: the mark is ${(c.white || 0).toFixed(2)}:1 on a light strip and ${(c.night || 0).toFixed(2)}:1 on a dark one, under the 3:1 a small graphic needs`);
// The maskable and the apple-touch icon are allowed to stay filled; that exemption must stay narrow.
import { readFileSync } from 'node:fs';
const py2 = `
import json,sys
from PIL import Image
out={}
for f in ('icon-maskable-512.png','apple-touch-icon.png'):
    im=Image.open(sys.argv[1]+'/'+f).convert('RGBA')
    px=list(im.getdata()); out[f]={'clear':sum(1 for p in px if p[3]==0)/len(px)}
print(json.dumps(out))
`;
const ex = JSON.parse(execFileSync('python3', ['-c', py2, path.join(root, 'public')], { encoding: 'utf8' }));
if (!(ex['icon-maskable-512.png'].clear < 0.01 && ex['apple-touch-icon.png'].clear < 0.01)) fails.push('the maskable or apple-touch icon lost its fill; those two are the only ones allowed a plate');
if (fails.length) { fails.forEach(f => console.error(f)); process.exit(1); }
console.log('favicons: shape alone at 16, 32 and 48 (corners clear, no plate), mark holds 3:1 on a light and a dark strip, control plate caught');
