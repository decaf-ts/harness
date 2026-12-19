#!/usr/bin/env node
/**
 * Proof script of check C38 (harness-chat-pixel-parity).
 *
 * For each shared agent theme file, reads the version at the base commit and the working-tree
 * version, extracts every `slot: '<classes>'` string entry and fails when a slot that existed at
 * the base is missing or holds a different class string now. New slots are allowed.
 *
 * One owner-decided exception (spec AC 43): the `root` slot of the chat composer may drop its
 * background utilities (`bg-*`, `dark:bg-*`), which move to the new `background` record; every other
 * class of that slot must stay.
 *
 * Usage: node theme-defaults-unchanged.mjs <base-sha>
 * Exit: 0 when every pre-existing slot is byte-identical, 1 otherwise (each difference printed).
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const FILES = [
  "src/ui/agent/components/chat-composer/theme.ts",
  "src/ui/agent/components/chat-attachment-preview/theme.ts",
  "src/ui/agent/components/chat-attachment-input/theme.ts",
  "src/ui/agent/components/chat-model-selector/theme.ts",
];

const base = process.argv[2];
if (!base) {
  process.stderr.write("usage: theme-defaults-unchanged.mjs <base-sha>\n");
  process.exit(2);
}

/** Collects `key: 'value'` / `key: "value"` pairs, joining `'a' + 'b'` continuations. */
function slots(source) {
  const out = new Map();
  const re = /(?:^|\n)\s*['"]?([A-Za-z0-9_-]+)['"]?\s*:\s*((?:(?:'[^']*'|"[^"]*")\s*\+?\s*)+)[,\n}]/g;
  for (const m of source.matchAll(re)) {
    const value = [...m[2].matchAll(/'([^']*)'|"([^"]*)"/g)].map((p) => p[1] ?? p[2]).join("");
    if (!out.has(m[1])) out.set(m[1], value);
  }
  return out;
}

/** AC 43: the composer root may lose only its background utilities. */
function allowedBackgroundMove(file, key, before, after) {
  if (!file.endsWith("chat-composer/theme.ts") || key !== "root") return false;
  const isBg = (token) => /^(dark:)?bg-/.test(token);
  const kept = before.split(/\s+/).filter((token) => token && !isBg(token)).sort().join(" ");
  const now = after.split(/\s+/).filter((token) => token && !isBg(token)).sort().join(" ");
  const added = after.split(/\s+/).some((token) => isBg(token));
  return kept === now && !added;
}

let failed = false;
for (const file of FILES) {
  const before = slots(execFileSync("git", ["show", `${base}:${file}`], { encoding: "utf8" }));
  const now = slots(readFileSync(file, "utf8"));
  for (const [key, value] of before) {
    if (!now.has(key)) {
      console.error(`${file}: slot '${key}' removed`);
      failed = true;
    } else if (now.get(key) !== value && !allowedBackgroundMove(file, key, value, now.get(key))) {
      console.error(`${file}: slot '${key}' changed`);
      failed = true;
    }
  }
  console.log(`${file}: ${before.size} pre-existing slots checked`);
}
process.exit(failed ? 1 : 0);
