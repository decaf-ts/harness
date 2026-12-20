#!/usr/bin/env node
/**
 * Proof script of check C52 (conversation-body-parity).
 *
 * For each shared agent theme file, reads the version at the base commit and the working-tree
 * version, extracts every `slot: '<classes>'` string entry and fails when a slot that existed at
 * the base is missing or holds a different class string now. New slots are allowed: shared
 * component defaults must not change (owner rule), the workspace chat restyles through `theme`
 * inputs and opt-in inputs only.
 *
 * Usage: node theme-defaults-unchanged.mjs <base-sha>
 * Exit: 0 when every pre-existing slot is byte-identical, 1 otherwise (each difference printed).
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const FILES = [
  "src/ui/agent/components/chat-conversation/theme.ts",
  "src/ui/agent/components/chat-message/theme.ts",
  "src/ui/agent/components/chat-message-actions/theme.ts",
  "src/ui/agent/components/chat-code-block/theme.ts",
  "src/ui/agent/components/chat-telemetry/theme.ts",
  "src/ui/agent/components/chat-thinking-message/theme.ts",
  "src/ui/agent/components/chat-tool/theme.ts",
  "src/ui/agent/components/chat-reasoning/theme.ts",
  "src/ui/agent/components/chat-greeting/theme.ts",
  "src/ui/agent/components/chat-approval/theme.ts",
  "src/ui/agent/components/chat-nested-agent/theme.ts",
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

let failed = false;
for (const file of FILES) {
  const before = slots(execFileSync("git", ["show", `${base}:${file}`], { encoding: "utf8" }));
  const now = slots(readFileSync(file, "utf8"));
  for (const [key, value] of before) {
    if (!now.has(key)) {
      console.error(`${file}: slot '${key}' removed`);
      failed = true;
    } else if (now.get(key) !== value) {
      console.error(`${file}: slot '${key}' changed`);
      failed = true;
    }
  }
  console.log(`${file}: ${before.size} pre-existing slots checked`);
}
process.exit(failed ? 1 : 0);
