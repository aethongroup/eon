#!/usr/bin/env node
/* The Android install floor, read from the one file that holds it.

   The floor is the highest versionCode that has actually gone out for a package, and exactly one thing
   writes it: aethon-desktop's publish step, which raises it out of the APK it just published. This repo
   used to carry a second copy of that fact, and the copy went stale in the direction that lets things
   through: it said 11208 while aethon-desktop said com.aethon.eon 11216, so a bump could pass a guard
   that was reading a number eight releases old. A check that reports the two copies disagree still
   accepts that there are two copies, so this repo no longer keeps one.

   Resolution is one file with one override, and a stop when it is not there:
     AETHON_FLOOR_FILE      an explicit path, which is what CI sets from its aethon-desktop checkout
     ../aethon-desktop/...  a sibling checkout, which is where a person working on both repos has it
   Nothing here falls back to a number. A floor this tool cannot read is a floor nobody wrote down.

   The file's shape, written by aethon-desktop's tools/check-versioncode.py: comment lines, then one
   "<applicationId> <code>" line per package, optionally with that package's derivation. A package with
   no line is not a package with no floor, and this stops rather than borrowing another product's number. */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PACKAGE = 'com.aethon.eon';
const ROOT = resolvePath(dirname(fileURLToPath(import.meta.url)), '..');

export function floorPath() {
  const explicit = process.env.AETHON_FLOOR_FILE;
  if (explicit) {
    if (!existsSync(explicit)) {
      throw new Error(`AETHON_FLOOR_FILE is ${explicit} and nothing is there; refusing to guess the install floor`);
    }
    return explicit;
  }
  const sibling = resolvePath(ROOT, '../aethon-desktop/tools/published-versioncode.txt');
  if (existsSync(sibling)) return sibling;
  throw new Error(
    'the install floor lives in aethon-desktop/tools/published-versioncode.txt and this tree has no copy of it. ' +
    'Point AETHON_FLOOR_FILE at that file, or check aethon-desktop out beside this repo: ' +
    `git clone https://github.com/aethongroup/aethon-desktop ${resolvePath(ROOT, '../aethon-desktop')}`
  );
}

export function readFloor(path = floorPath(), pkg = PACKAGE) {
  const text = readFileSync(path, 'utf8');
  const lines = text.split('\n').map(l => l.replace(/#.*$/, '').trim()).filter(Boolean);
  let general = null;
  for (const line of lines) {
    const parts = line.split(/\s+/);
    if (parts.length === 1) {
      if (!/^\d+$/.test(parts[0])) throw new Error(`${path}: "${line}" is neither a package line nor a number`);
      general = Number(parts[0]);
      continue;
    }
    if (parts[0] !== pkg) continue;
    if (!/^\d+$/.test(parts[1] || '')) throw new Error(`${path}: the line for ${pkg} carries no number`);
    return { code: Number(parts[1]), why: `the floor recorded for ${pkg}`, path };
  }
  if (general !== null) return { code: general, why: `the general floor (no per-package line for ${pkg})`, path };
  throw new Error(`${path}: no floor recorded for ${pkg}, so there is nothing to compare a versionCode against`);
}
