#!/usr/bin/env node
// rtl-bidi-check.mjs — fails when a token inside a right-to-left string renders in flipped visual
// order: "cortex://" drawn as "//:cortex", "1-2" drawn as "2-1", "2.5 GB" drawn as "GB 2.5".
//
// Why a rendered check: the characters in the source are correct, only their visual order is
// wrong, so no string comparison can see the defect. This renders the string in Chrome, measures
// each character's x position with a Range, and fails when a token's characters do not read
// left-to-right on screen.
//
// Token detection runs on a "skeleton" of the rendered text with the isolate marks removed, so a
// token that the wrapper split into pieces (⁦1⁩–⁦2⁩) is still detected as one token and judged by
// where its pieces actually landed.
//
// Usage
//   node rtl-bidi-check.mjs                        # scan the packs in public/i18n (*.js, or *.json), measure what users see
//   node rtl-bidi-check.mjs --locales ar,he,fa     # a locale set
//   node rtl-bidi-check.mjs --no-wrap              # raw values: reproduces a flip
//   node rtl-bidi-check.mjs --string "…" --dir rtl # one string
//   node rtl-bidi-check.mjs --selftest             # planted cases, asserts each expected outcome
//   node rtl-bidi-check.mjs --json                 # machine output
// Exit 1 when any token flips, 0 when clean, 2 when the tool itself cannot run.
//
// Rule this tool exists to apply: a measurement taken after the transform cannot judge the
// transform. Token detection therefore runs on a skeleton of the rendered text with the isolate
// marks stripped, mapped back to the measured characters, so a token the wrapper split into two
// isolates is still judged as one token.
import fs from 'fs';
import path from 'path';

let puppeteer = null;
for (const spec of [process.env.PUPPETEER_CORE, 'puppeteer-core', '/tmp/merge/node_modules/puppeteer-core'].filter(Boolean)) {
  try { puppeteer = (await import(spec)).default ?? (await import(spec)); break; } catch { /* next */ }
}
if (!puppeteer) { console.error('rtl-bidi-check: puppeteer-core not found. npm i puppeteer-core, or set PUPPETEER_CORE=/path/to/puppeteer-core'); process.exit(2); }

// Isolation wrapper. Inside a product tree that exports wrapLtrRuns from ../src/i18n.js, that one
// is used, so the measurement is of the product's real render path. Otherwise the reference
// pattern below is used: a scheme:// token and a multi-part number are taken whole (their inner
// ":" "/" "-" "." are bidi-neutral and must not be left outside the isolate), then every other
// Latin run.
const REF_PROTO = /[A-Za-z][A-Za-z0-9+.\-]*:\/\/[A-Za-z0-9\-._~:\/?#\[\]@!$&'()*+,;=%]*/g;
const REF_NUM = /[vV]?\d+(?:[.,:\-\u2013\/]\d+)*(?:\s?[A-Za-z%]{1,4}(?![A-Za-z]))?/g;
const REF_LATIN = /[A-Za-z0-9][A-Za-z0-9 .,:;\/#?&=+@%_~'\u2019\-*]*[A-Za-z0-9]|[A-Za-z0-9]/g;
const REF_RUN = new RegExp(REF_PROTO.source + '|' + REF_NUM.source + '|' + REF_LATIN.source, 'g');
const refWrap = s => (s ? s.replace(REF_RUN, m => '\u2066' + m + '\u2069') : s);
let wrapLtrRuns = refWrap, wrapSource = 'reference pattern (no product wrapper found)';
try {
  const mod = await import(new URL('../src/i18n.js', import.meta.url).href);
  if (typeof mod.wrapLtrRuns === 'function') { wrapLtrRuns = mod.wrapLtrRuns; wrapSource = 'product wrapper ../src/i18n.js'; }
} catch { /* standalone use */ }

const PROTO_TOK = /(?:cortex|omni|https?|mailto|ftp):\/\/[A-Za-z0-9\-._~:\/?#[\]@!$&'()*+,;=%]*/g;
// Numeric tokens: a multi-part number (range 1-2 or 1–2, time 10:00-11:30, version v1.0.55,
// size 2.5) and a number with a short unit after a space ("2.5 GB"). A single bare digit run
// cannot flip on its own, so it is not a token.
const NUM_TOK = /[vV]?\d+(?:[.,:\-\u2013\/]\d+)+(?:\s?[A-Za-z%]{1,4}(?![A-Za-z]))?|\d+(?:[.,]\d+)?\s(?:GB|MB|KB|TB|PB|ms|ns|px|fps|Hz|kHz|MHz|GHz|mAh|kg|km|cm|mm|ml)(?![A-Za-z])|\d+(?:[.,]\d+)?[%\u2030]/g;
const TRIM = /[.,;:!?)\]]+$/;
const MARKS = /[\u2066\u2069]/g;

const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const has = n => argv.includes('--' + n);
const RTL_DEFAULT = ['ar', 'he', 'fa', 'ur', 'ug', 'sd', 'ps', 'yi'];

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--disable-gpu', '--font-render-hinting=none'],
});
const page = await browser.newPage();
await page.setViewport({ width: 360, height: 800, deviceScaleFactor: 2 });
await page.setContent(`<!doctype html><meta charset="utf-8"><style>
 #host{position:absolute;top:0;left:0;width:360px;padding:0;margin:0;
   font:400 13px "SF Pro Display",Inter,"Segoe UI Variable",system-ui,-apple-system,"Noto Sans",sans-serif;
   line-height:1.45;white-space:pre-wrap;word-break:normal;overflow-wrap:anywhere}
</style><div id="host"></div>`);

async function measure(text, dir) {
  return await page.evaluate((text, dir) => {
    const host = document.getElementById('host');
    host.setAttribute('dir', dir);
    host.textContent = text;
    const node = host.firstChild;
    if (!node) return [];
    const cps = [...text];
    const range = document.createRange();
    const rects = [];
    let u16 = 0;
    for (const cp of cps) {
      range.setStart(node, u16); range.setEnd(node, u16 + cp.length);
      const r = range.getBoundingClientRect();
      rects.push({ cp, x: Math.round(r.x * 100) / 100, w: Math.round(r.width * 100) / 100, line: Math.round(r.top) });
      u16 += cp.length;
    }
    return rects;
  }, text, dir);
}

// One string in, list of token verdicts out.
async function inspect(text, dir, wrap, useRef = false) {
  const rendered = wrap ? (useRef ? refWrap(text) : wrapLtrRuns(text)) : text;
  const rects = await measure(rendered, dir);
  const cps = rects.map(r => r.cp);
  // Skeleton: the same text without isolate marks, with a map back to the rendered characters.
  const skel = [], skelToCp = [];
  cps.forEach((c, i) => { if (!MARKS.test(c)) { MARKS.lastIndex = 0; skel.push(c); skelToCp.push(i); } MARKS.lastIndex = 0; });
  const skelText = skel.join('');
  const found = [];
  for (const [re, kind] of [[PROTO_TOK, 'protocol'], [NUM_TOK, 'numeric']]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(skelText)) !== null) found.push({ start: m.index, body: m[0].replace(TRIM, ''), kind });
  }
  found.sort((a, b) => a.start - b.start);
  const tokens = [];
  for (const f of found) {
    const end = f.start + f.body.length;
    const cpStart = skelToCp[f.start], cpEnd = skelToCp[end - 1];
    if (cpStart === undefined || cpEnd === undefined) continue;
    const chars = rects.slice(cpStart, cpEnd + 1).filter(c => c.w > 0);
    const lines = [];
    for (const c of chars) {
      const last = lines[lines.length - 1];
      if (last && last.line === c.line) last.chars.push(c); else lines.push({ line: c.line, chars: [c] });
    }
    const flips = [];
    for (const ln of lines) for (let i = 1; i < ln.chars.length; i++) {
      if (ln.chars[i].x < ln.chars[i - 1].x - 0.5) {
        flips.push({ after: ln.chars[i - 1].cp, got: ln.chars[i].cp }); break;
      }
    }
    // What the eye sees: characters ordered by measured x, per visual line.
    const visual = lines.map(ln => [...ln.chars].sort((a, b) => a.x - b.x).map(c => c.cp).join('')).join(' | ');
    tokens.push({ kind: f.kind, token: f.body, visual, flips, lines: lines.length,
      isolated: cps[Math.max(0, cpStart - 1)] === '\u2066' && cps[Math.min(cps.length - 1, cpEnd + 1)] === '\u2069' });
  }
  return { rendered, tokens };
}

// ---- planted cases: every guard gets a defect it must catch and a clean string it must not flag
if (has('selftest')) {
  // The selftest judges the CHECKER, so it always wraps with the reference pattern. If it wrapped
  // with the product's wrapper, an incomplete product wrapper would fail the checker's own
  // selftest and nobody could tell which of the two was broken. The product wrapper is measured
  // separately below, as a finding about the product.
  const cases = [
    ['rtl', false, 'يستغرق التحميل من 1-2 ثانية.', true, 'range, unwrapped'],
    ['rtl', true,  'يستغرق التحميل من 1-2 ثانية.', false, 'range, wrapped'],
    ['rtl', false, 'يستغرق من 1–2 ثانية.', true, 'range with an en dash, unwrapped'],
    ['rtl', true,  'يستغرق من 1–2 ثانية.', false, 'range with an en dash, wrapped'],
    ['rtl', false, 'الحجم 2.5 GB ويستغرق 10:00-11:30.', true, 'size and time range, unwrapped'],
    ['rtl', true,  'الحجم 2.5 GB ويستغرق 10:00-11:30.', false, 'size and time range, wrapped'],
    ['rtl', false, 'الاستخدام 50% من الذاكرة.', true, 'percentage, unwrapped'],
    ['rtl', true,  'الاستخدام 50% من الذاكرة.', false, 'percentage, wrapped'],
    ['rtl', false, 'عنوان cortex:// هنا', true, 'protocol token, unwrapped'],
    ['rtl', true,  'عنوان cortex:// هنا', false, 'protocol token, wrapped'],
    ['ltr', true,  'range 1-2 seconds, v1.0.55, 2.5 GB', false, 'latin control, wrapped'],
    ['ltr', false, 'range 1-2 seconds, v1.0.55, 2.5 GB', false, 'latin control, unwrapped'],
  ];
  let fails = 0, protos = 0, nums = 0;
  for (const [dir, wrap, text, wantFlip, label] of cases) {
    const { tokens } = await inspect(text, dir, wrap, true);   // reference wrapper: judging the checker
    protos += tokens.filter(t => t.kind === 'protocol').length;
    nums += tokens.filter(t => t.kind === 'numeric').length;
    const gotFlip = tokens.some(t => t.flips.length);
    if (gotFlip !== wantFlip) { fails++; console.log(`SELFTEST FAILED: ${label} (flip=${gotFlip}, expected ${wantFlip})`); }
    else console.log(`ok  ${wantFlip ? 'flip caught' : 'clean'}  ${label}`);
  }
  console.log(`selftest (checker, reference wrapper): ${cases.length - fails}/${cases.length} cases behaved as expected; ${protos} protocol and ${nums} numeric tokens seen`);

  // Now the same cases through the product's own wrapper, if there is one. This is a finding
  // about the product's isolation pass, not about the checker.
  let gaps = 0;
  if (wrapSource !== 'reference pattern (no product wrapper found)') {
    for (const [dir, wrap, text, wantFlip, label] of cases) {
      if (!wrap) continue;                       // only the wrapped cases say anything about a wrapper
      const { tokens } = await inspect(text, dir, true, false);
      const gotFlip = tokens.some(t => t.flips.length);
      if (gotFlip !== wantFlip) { gaps++; console.log(`PRODUCT WRAPPER GAP: ${label} still flips after ${wrapSource}`); }
    }
    console.log(gaps
      ? `product wrapper (${wrapSource}): ${gaps} case(s) still flip - the wrapper is missing a rule the checker expects, this is a defect in the product, not in the checker`
      : `product wrapper (${wrapSource}): all wrapped cases clean`);
  }
  await browser.close();
  process.exit(fails ? 1 : (gaps ? 3 : 0));
}

let cfg = {};
{
  const cfgPath = arg('config', '.rtl-bidi-floors.json');
  try { cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')); } catch { cfg = {}; }
}
const mode = has('string') ? 'string' : 'files';
// Corpus floor: a sweep of an empty set must fail, not pass, and a sweep below a floor someone
// wrote down on purpose must fail too. The floor belongs to the product, not to this tool, so
// there is no default: it comes from --floor-values/--floor-files, or from .rtl-bidi-floors.json
// in the working directory, and the run refuses to start without one.
const FLOOR_VALUES = has('floor-values') ? Number(arg('floor-values')) : (cfg.values_with_tokens ?? null);
const FLOOR_FILES = has('floor-files') ? Number(arg('floor-files')) : (cfg.locale_files ?? null);
if (FLOOR_VALUES === null || FLOOR_FILES === null) {
  console.error(`rtl-bidi-check: no corpus floor. This tool will not guess one for ${process.cwd()}.`);
  console.error('  Pass --floor-values N --floor-files N, or add .rtl-bidi-floors.json to the product root:');
  console.error('  {"values_with_tokens": N, "locale_files": N, "note": "derived from the corpus on <date>"}');
  console.error('  For a single string run, --floor-values 1 --floor-files 0 is the honest floor.');
  process.exit(2);
}

const wrapMode = has('no-wrap') ? false : (has('wrap') ? true : mode === 'files');
const localeSet = arg('locales', null);
const locales = localeSet ? localeSet.split(',').map(s => s.trim()).filter(Boolean) : null;

const items = [];
if (mode === 'string') {
  items.push({ locale: arg('locale', '(arg)'), key: '(string)', text: arg('string', ''), dir: arg('dir', 'rtl') });
} else {
  const root = arg('i18n', 'public/i18n');
  /* The packs are scripts, not JSON: each one assigns window.EONTR["<locale>"] = {...}. Read the
     assignment's object literal, so the check walks the packs the page actually loads. A directory
     of plain .json is still read, for a tree that keeps them that way. */
  const packs = fs.readdirSync(root).filter(f => f.endsWith('.js') || f.endsWith('.json')).sort();
  for (const f of packs) {
    const loc = f.replace(/\.(js|json)$/, '');
    if (loc === 'index' || loc === 'notice') continue;
    if (locales && !locales.includes(loc)) continue;
    const raw = fs.readFileSync(path.join(root, f), 'utf8');
    let d;
    if (f.endsWith('.json')) d = JSON.parse(raw);
    else {
      const m = raw.match(/window\.EONTR\s*\[\s*["'][^"']+["']\s*\]\s*=\s*(\{[\s\S]*\})\s*;?\s*\)?\s*;?\s*$/);
      if (!m) continue;
      try { d = JSON.parse(m[1]); } catch { continue; }
    }
    for (const [k, v] of Object.entries(d)) {
      if (typeof v !== 'string' || !/[:\-\u2013\/]/.test(v)) continue;
      items.push({ locale: loc, key: k, text: v, dir: RTL_DEFAULT.includes(loc) ? 'rtl' : 'ltr' });
    }
  }
}

const filesWalked = mode === 'string' ? 0 : new Set(items.map(i => i.locale)).size;
const results = [];
for (const it of items) {
  const { tokens } = await inspect(it.text, it.dir, wrapMode);
  if (!tokens.length) continue;
  results.push({ ...it, tokens, failed: tokens.some(t => t.flips.length) });
}
await browser.close();

const bad = results.filter(r => r.failed);
const nProto = results.reduce((n, r) => n + r.tokens.filter(t => t.kind === 'protocol').length, 0);
const nNum = results.reduce((n, r) => n + r.tokens.filter(t => t.kind === 'numeric').length, 0);
const badProto = bad.reduce((n, r) => n + r.tokens.filter(t => t.kind === 'protocol' && t.flips.length).length, 0);
const badNum = bad.reduce((n, r) => n + r.tokens.filter(t => t.kind === 'numeric' && t.flips.length).length, 0);
if (has('json')) {
  console.log(JSON.stringify({ values_with_tokens: results.length, protocol_tokens: nProto, numeric_tokens: nNum,
    flips_protocol: badProto, flips_numeric: badNum, failing_values: bad.length,
    isolation: wrapMode ? 'wrapLtrRuns via ' + wrapSource : 'raw',
    failures: bad.map(b => ({ locale: b.locale, key: b.key, text: b.text, tokens: b.tokens.filter(t => t.flips.length) })) }, null, 1));
} else {
  for (const b of bad) for (const t of b.tokens.filter(t => t.flips.length)) {
    console.log(`FLIP ${b.locale} ${t.kind}  ${b.key}`);
    console.log(`   source   : ${b.text.slice(0, 140)}`);
    console.log(`   on screen: ${t.visual}`);
  }
  console.log(`isolation: ${wrapMode ? 'wrapLtrRuns (what the user sees) via ' + wrapSource : 'raw value'}`);
  console.log(`checked ${results.length} values: ${nProto} protocol tokens, ${nNum} numeric tokens; flips: ${badProto} protocol, ${badNum} numeric; failing values: ${bad.length}`);
  console.log(`corpus walked: ${results.length} values with tokens in ${filesWalked} locale files (floors ${FLOOR_VALUES} values / ${FLOOR_FILES} files)`);
}
const floorMissed = results.length < FLOOR_VALUES || filesWalked < FLOOR_FILES;
if (floorMissed) {
  console.error(`CORPUS FLOOR NOT MET: ${results.length} values / ${filesWalked} files, floors are ${FLOOR_VALUES} / ${FLOOR_FILES}`);
}
process.exit(bad.length || floorMissed ? 1 : 0);
