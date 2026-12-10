#!/usr/bin/env node
/* The Android install floor, read the way the publisher writes it.

   tools/published-versioncode.txt is the file aethon-desktop's publish step raises from the APK that
   actually went out: comment lines, then one "<applicationId> <code>" line per package. Both readers
   in this tree used to do Number(readFileSync(file).trim()), which was right only while the file held
   nothing but a number. The moment it grew a line per package that expression became NaN, and every
   comparison against NaN is false - so the guard "code > floor" passed without comparing anything.
   Before that it compared this package against a bare number that was another package's floor.

   A package with no line is not a package with no floor: it is a floor nobody wrote down, and the
   caller stops rather than borrowing a number. This reads the same file the same way
   aethon-desktop's tools/check-versioncode.py does. */
import { readFileSync } from 'node:fs';

export const PACKAGE = 'com.aethon.eon';

export function readFloor(path, pkg = PACKAGE) {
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
    return { code: Number(parts[1]), why: `the floor recorded for ${pkg}` };
  }
  if (general !== null) return { code: general, why: `the general floor (no per-package line for ${pkg})` };
  throw new Error(`${path}: no floor recorded for ${pkg}, so there is nothing to compare a versionCode against`);
}
