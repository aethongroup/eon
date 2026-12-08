import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const D='/tmp/e43/web/public/i18n';
const files=fs.readdirSync(D).filter(f=>f.endsWith('.js')&&f!=='index.js');
let bad=[], empty=[], same=[];
for(const f of files){
  const p=path.join(D,f);
  try{ execFileSync(process.execPath,['--check',p],{stdio:'pipe'}); }catch(e){ bad.push(f); continue; }
  const s=fs.readFileSync(p,'utf8');
  const m=s.match(/"Begin":"((?:[^"\\]|\\.)*)"/);
  if(!m) { empty.push(f+':missing'); continue; }
  const v=JSON.parse('"'+m[1]+'"');
  if(!v.trim()) empty.push(f+':blank');
  if(v==='Begin') same.push(f);
}
console.log('files',files.length,'syntax-bad',bad.length,bad.join(','),'| empty',empty.length,empty.join(','),'| identical-to-english',same.length,same.join(','));
