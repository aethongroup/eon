// Builds one self-contained EON-preview.html (offline, English/Arabic built in) for quick viewing.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../web/public');
const rd = f => fs.readFileSync(path.join(pub, f), 'utf8');
const uri = f => 'data:image/png;base64,' + fs.readFileSync(path.join(pub, f)).toString('base64');
const imgs = ['arcs-192.png', 'arcs-512.png', 'icon-192.png', 'apple-touch-icon.png'];
const fix = s => imgs.reduce((a, f) => a.split(f).join(uri(f)), s);
let h = rd('index.html');
h = h.replace(/<link rel="(?:manifest|icon|apple-touch-icon)"[^>]*>/g, '');
h = h.replace(/<link rel="stylesheet" href="eon\.css[^"]*">/, () => '<style>' + rd('eon.css') + '</style>');
h = h.replace(/<script src="([^"?]+)(?:\?[^"]*)?"( defer)?><\/script>/g, (m, f) => f.startsWith('i18n/') && f !== 'i18n/index.js' ? m : '<script>' + fix(rd(f)).replace(/<\/script/gi, '<\\/script') + '</script>');
h = fix(h);
fs.writeFileSync(process.argv[2] || 'EON-preview.html', h);
console.log('preview written', (h.length / 1024).toFixed(0) + ' KB');
