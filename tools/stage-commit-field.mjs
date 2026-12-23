#!/usr/bin/env node
// Writes the commit a deploy was cut from into the copy of version.json that ships, and refuses to let a
// stage without it out of the door.
//
// WHY A FILE RATHER THAN A SNIPPET IN THE WORKFLOW. The rule has three parts - a named commit, "NOT NAMED"
// rather than an empty string, and a refusal when the field is missing after the write - and a rule that
// only exists inside a YAML block can only be tested by running the deploy. Measured 2026-12-23: the served
// aethon-eon.pages.dev/version.json carried product, version, build, fingerprint, packs and cache and
// nothing that tied it to a tree.
//
// Usage:
//   node tools/stage-commit-field.mjs --write <version.json> <commit-or-empty>
//   node tools/stage-commit-field.mjs --check <version.json>
import { readFileSync, writeFileSync } from "node:fs";

const [mode, path, commit] = process.argv.slice(2);

function fail(message) {
  console.error(`FAIL: ${message}`);
  process.exit(1);
}

if (!mode || !path || (mode !== "--write" && mode !== "--check")) {
  fail("usage: stage-commit-field.mjs --write <version.json> <commit> | --check <version.json>");
}

let doc;
try {
  doc = JSON.parse(readFileSync(path, "utf8"));
} catch (error) {
  fail(`${path} is not readable JSON (${error.message})`);
}

if (mode === "--write") {
  // NOT NAMED, NEVER AN EMPTY STRING: an empty field reads as a claim that the commit is blank.
  const named = typeof commit === "string" && commit.trim() ? commit.trim() : "NOT NAMED";
  doc.source_commit = named;
  writeFileSync(path, `${JSON.stringify(doc, null, 2)}\n`);
  console.log(`version.json: source_commit -> ${named}`);
}

// A STAGE THAT SILENTLY LOST THE FIELD IS WORSE THAN NO FIELD.
const written = doc.source_commit;
if (typeof written !== "string" || !written.trim()) {
  fail(`${path} carries no source_commit, so this deploy would serve a document that cannot name its tree`);
}
console.log(`staged source_commit: ${written}`);
