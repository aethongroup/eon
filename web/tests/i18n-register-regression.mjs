// Register guard: every locale addresses the reader in one register, and the
// strings added by the 0.54 machine pass follow the register each file already
// used. A pass that mixes Sie and du, or vous and tu, reads as machine
// translation even when every word is correct, so it fails the build here.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const load = c => {
  const w = { EONTR: {} };
  new Function('window', fs.readFileSync(new URL(`../public/i18n/${c}.js`, import.meta.url), 'utf8'))(w);
  return w.EONTR[c];
};

// Strings the 0.54 pass added (see I18N-MACHINE-ASSISTED.md). These must match the
// register the older strings in the same file already use.
const TRACKED = new Set(JSON.parse(fs.readFileSync(new URL('../i18n-tracked.json', import.meta.url), 'utf8')));

// Per language: tokens of the wrong register and of the right one. A trailing *
// means "token starts with". Matching is by whole Unicode word, so a marker that
// sits inside another word never matches.
const TABLE = {
  de: [['ihr','ihre','ihren','ihrem','ihrer','ihres','ihnen'], ['du','dein*','dir','dich'], 'du'],
  fr: [['tu','ta','tes','toi'], ['vous','votre','vos'], 'vous'],
  es: [['usted','ustedes'], ['tu','tus','tú','te','ti'], 'tú'],
  it: [['lei','suo','sua'], ['tu','tuo','tua','ti'], 'tu'],
  nl: [['u','uw'], ['je','jij','jouw'], 'je'],
  af: [['u'], ['jy','jou'], 'jy'],
  sq: [['ju','juaj'], ['ti','tënd'], 'ti'],
  et: [['teie','teid'], ['sina','sinu'], 'sina'],
  ru: [['ты','тебя','тебе','твой'], ['вы','вас','вам','ваш*'], 'вы'],
  uk: [['ти','тебе','твій'], ['ви','вас','вам','ваш*'], 'ви'],
  be: [['ты','цябе','твой'], ['вы','вас','вам','ваш*'], 'вы'],
  pl: [['ty','twój','twoja'], ['pan','pani','państwo'], 'Pan/Pani'],
  cs: [['ty','tvůj'], ['vy','vás','vám','váš'], 'Vy'],
  sk: [['ty','tvoj*'], ['vy','vás','váš'], 'Vy'],
  sl: [['ti','tvoj*'], ['vi','vaš*'], 'vi'],
  hr: [['ti','tvoj*'], ['vi','vas','vaš*'], 'Vi'],
  bs: [['ti','tvoj*'], ['vi','vas','vaš*'], 'Vi'],
  sr: [['ти','твој*'], ['ви','вас','ваш*'], 'Ви'],
  mk: [['ти','твој*'], ['вие','вас','ваш*'], 'Вие'],
  bg: [['ти','теб'], ['вие','вас','ви'], 'Вие'],
  el: [['εσύ','σου'], ['εσείς','σας'], 'εσείς'],
  lt: [['tu','tavo'], ['jūs','jus','jūsų'], 'jūs'],
  lv: [['tu','tavs'], ['jūs','jūsu'], 'jūs'],
  pt: [['senhor','senhora'], ['você','teu','tua'], 'você'],
  ro: [['dumneavoastră','dvs'], ['tu','tău','ta'], 'tu'],
  tr: [['sen','senin','sana'], ['siz','sizin','size'], 'siz'],
  az: [['sən','sənin'], ['siz','sizin'], 'siz'],
  kk: [['сен','сенің'], ['сіз','сіздің'], 'сіз'],
  ky: [['сен','сенин'], ['сиз','сиздин'], 'сиз'],
  ka: [['შენ'], ['თქვენ'], 'თქვენ'],
  id: [['kamu'], ['anda'], 'Anda'],
  ms: [['kamu'], ['anda'], 'Anda'],
  uz: [['sen','sening'], ['siz','sizning'], 'siz'],
  vi: [['quý','vị'], ['bạn'], 'bạn'],
  hu: [['te','tiéd','foglald','mondd','magyarázz','tegyél','készíts','jelöld','tartsd','kínálj','jelentkezz','ünnepeld','fogalmazd','sorold'], ['ön','önök','foglalja','mondja','magyarázza','tegyen','készítsen','jelölje','tartsa','kínáljon','jelentkezzen','ünnepelje','fogalmazza','sorolja'], 'Ön'],
  hi: [['तुम','तू'], ['आप'], 'आप'],
  ne: [['तिमी','तिम्रो'], ['तपाईं','तपाईको'], 'तपाईं'],
  pa: [['ਤੂੰ','ਤੇਰਾ'], ['ਤੁਸੀਂ','ਤੁਹਾਡਾ'], 'ਤੁਸੀਂ'],
  mr: [['तू','तुझे'], ['तुम्ही','आपण','आपले'], 'तुम्ही'],
  si: [['ඔයා'], ['ඔබ','ඔබගේ'], 'ඔබ'],
  ta: [['நீ','உன்'], ['நீங்கள்','உங்கள்'], 'நீங்கள்'],
  te: [['నువ్వు','నీ'], ['మీరు','మీ'], 'మీరు'],
  kn: [['ನೀನು','ನಿನ್ನ'], ['ನೀವು','ನಿಮ್ಮ'], 'ನೀವು'],
  ml: [['നീ','നിന്റെ'], ['നിങ്ങൾ','നിങ്ങളുടെ'], 'നിങ്ങൾ'],
};
const tokens = v => (String(v).toLowerCase().match(/[\p{L}\p{M}]+/gu) || []);
const has = (tk, list) => list.some(m => m.endsWith('*') ? tk.some(t => t.startsWith(m.slice(0, -1))) : tk.includes(m));

const bad = [];
for (const [lang, [wrong, right, label]] of Object.entries(TABLE)) {
  const d = load(lang);
  for (const [k, v] of Object.entries(d)) {
    if (!TRACKED.has(k)) continue;
    const tk = tokens(v);
    if (has(tk, wrong) && !has(tk, right)) bad.push(`${lang}: expected ${label} form, found ${v.slice(0, 90)}`);
  }
}
assert.deepEqual(bad, [], 'the 0.54 strings follow each file\'s own register:\n' + bad.join('\n'));

// German is du throughout, not only in the tracked strings.
const FORMAL_DE = [/\bIhre[nmrs]?\b/, /\bIhnen\b/, /\bIhr\b/, /\b[a-zäöüß]{2,}en Sie\b/, /\bSie (sich|haben|sind|können|müssen|benötigen|geben|erscheinen|wollen|senden|finden|sehen|möchten|dürfen|werden|wird|sollen)\b/, /\bSie \//];
const ALLOW = ['Sie schlägt kleine Genomänderungen vor. Nichts wird ohne deine Zustimmung, eine Validierung und einen gespeicherten Rollback-Punkt angewendet.'];
const de = load('de');
const deBad = [];
for (const [k, v] of Object.entries(de)) {
  if (ALLOW.includes(v)) continue;
  if (FORMAL_DE.some(re => re.test(v))) deBad.push(`${k.slice(0, 60)} :: ${v.slice(0, 120)}`);
}
assert.deepEqual(deBad, [], 'German uses du throughout:\n' + deBad.join('\n'));
const du = Object.values(de).filter(v => /\b(du|dein\w*|dir|dich)\b/i.test(v)).length;
assert.ok(du >= 40, `German addresses the reader informally (found ${du} values with du/dein/dir/dich)`);

// Every locale file bootstraps window.EONTR itself, so the first locale loaded in a
// session (whichever it is) cannot throw "Cannot set properties of undefined".
const files = fs.readdirSync(new URL('../public/i18n/', import.meta.url)).filter(f => f.endsWith('.js') && f !== 'index.js' && f !== 'provenance.js');
const noBoot = files.filter(f => !fs.readFileSync(new URL(`../public/i18n/${f}`, import.meta.url), 'utf8').startsWith('window.EONTR=window.EONTR||{};'));
assert.deepEqual(noBoot, [], 'every locale file bootstraps window.EONTR first: ' + noBoot.join(', '));

console.log(`i18n register regression: ${Object.keys(TABLE).length} languages follow their own register, de du throughout (${du} informal values), ${files.length} locale files bootstrap EONTR`);
