// The line that was wrong: aethongroup/eon web/numcheck.mjs at 149f628^.
import fs from 'node:fs';
const BASE = process.env.BASE || 'https://aethon-eon.pages.dev/';
const eon = fs.readFileSync(new URL('./public/eon.js', import.meta.url), 'utf8');
