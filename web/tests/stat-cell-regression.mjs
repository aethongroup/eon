// The four home counters are one 2x2 grid. Two things went wrong there and both are checked here:
// the cell stretched to the grid row, leaving the label at the far end of a tall box (so a second row
// read as a stray pair of zeros), and two of the four glyphs did not match their labels at all.
import { readFileSync } from 'node:fs';

const js = readFileSync(new URL('../public/eon.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/eon.css', import.meta.url), 'utf8');
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); };

// 1. The row: four cells, in order, each with the glyph that names it.
const row = (js.match(/<div class="grid" style="margin:12px 0">[\s\S]*?<\/div><\/div><\/div>/) || [''])[0];
ok(row, 'the home stats row is gone from eon.js, so this check measures nothing');
const cells = row.split('<div class="stat">').slice(1);
ok(cells.length === 4, `the home stats row has ${cells.length} cells, expected 4`);
const want = [['Entities', 'BRAIN'], ['Active', "ic('pulse')"], ['Memories', "ic('mem')"], ['EONP messages', "ic('msg')"]];
want.forEach(([label, glyph], i) => {
  const cell = cells[i] || '';
  ok(cell.includes(`L('${label}'`), `cell ${i + 1} is not labelled ${label}`);
  ok(cell.includes(glyph), `${label} carries ${glyph} in the source but the cell does not use it`);
  ok(!/ic\('info'\)/.test(cell), `${label} is drawn with the info glyph, which says "information", not "${label}"`);
  ok(!/ic\('plus'\)/.test(cell), `${label} is drawn with the plus glyph, which reads as "add", not "${label}"`);
});
// A plus in a counter cell is a control to the eye, whatever it is attached to.
ok(!/class="si">'\+ic\('plus'\)/.test(row), 'a counter cell still shows the plus glyph');

// 2. The cell: content height, label directly under the number, no grid-stretch gap.
ok(/\.grid\{align-items:start\}/.test(css), 'the stats grid still stretches its cells to the row height');
ok(/\.stat\{display:flex;flex-direction:column;gap:2px\}/.test(css), 'the stat cell does not stack its number and label as one block');
ok(/\.stat b\{line-height:1\.1;margin:0\}/.test(css), 'the number still carries its own spacing');
ok(/\.grid \.stat\{margin:0\}/.test(css), 'a stat cell still adds the stacked-card margin inside the grid, which reopens the gap');

// 3. The other grid on the same stylesheet (relations) gets the same treatment, so it cannot drift apart.
ok(js.includes('<div class="grid"><div class="stat"><b>'), 'the relations counters changed shape; check them against the same rule');

if (fails.length) { fails.forEach(f => console.error(f)); process.exit(1); }
console.log('stats: 4 cells, each glyph names its label, number and label stacked 2px apart in a content-height cell');
