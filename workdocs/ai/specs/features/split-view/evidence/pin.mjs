#!/usr/bin/env node
/**
 * The pin of split-view slice 3.
 * Reads every pinned spec at the head the slice started from (`git show <base>:<file>`),
 * compares it with the spec files of today: every test title is still there, and each case
 * keeps the same `expect(...)` lines after the name of the object before the first dot is
 * taken out. New cases and moved cases are allowed; a lost case, a changed title or a changed
 * expectation is printed and the script ends with 1.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const ROOT = resolve(process.argv[2] ?? ".");
const BASE = process.argv[3] ?? "f96f01e51a19ca859113b35ff194a334b6842191";

const FOLDERS = [
  "plugins/workspaces/src/ui",
  "plugins/chat/src/ui",
  "plugins/voice/src/ui",
  "plugins/git/src/ui",
  "plugins/terminal/src/ui",
  "plugins/files/src/ui",
  "plugins/side-panel/src/ui",
  "plugins/core/src/ui/plugin",
  "src/frontend/src/app/components/shell",
  "src/frontend/src/app/plugins",
  "src/frontend/src/app/pages/workspace",
  "src/frontend/src/app/transport",
];
const FILES = [
  "tests/integration/frontend/session-follow.test.ts",
  "tests/integration/frontend/session-list-live.test.ts",
  "tests/integration/frontend/harness-agent-chat-transport.test.ts",
  "tests/integration/frontend/split-view.test.ts",
];

const isSpec = (path) => /\.(spec|test)\.ts$/.test(path);

function filesUnder(folder) {
  const full = join(ROOT, folder);
  if (!existsSync(full)) return [];
  return readdirSync(full, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(ROOT, join(entry.parentPath, entry.name)).replaceAll("\\", "/"))
    .filter(isSpec);
}

function baseFiles() {
  const names = execFileSync("git", ["ls-tree", "-r", "--name-only", BASE], { cwd: ROOT, encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
  return names.filter((name) => isSpec(name) && (FOLDERS.some((folder) => name.startsWith(folder + "/")) || FILES.includes(name)));
}

function readBase(file) {
  return execFileSync("git", ["show", `${BASE}:${file}`], { cwd: ROOT, encoding: "utf8" });
}

const isIdent = (char) => /[A-Za-z0-9_$]/.test(char);

/** Skips whitespace, comments and string literals while walking code. */
function skipTrivia(source, at) {
  let i = at;
  for (;;) {
    while (i < source.length && /\s/.test(source[i])) i += 1;
    if (source.startsWith("//", i)) {
      while (i < source.length && source[i] !== "\n") i += 1;
      continue;
    }
    if (source.startsWith("/*", i)) {
      const end = source.indexOf("*/", i + 2);
      i = end < 0 ? source.length : end + 2;
      continue;
    }
    return i;
  }
}

/** Index just after the string literal at `at` (quotes included), or `-1`. */
function skipString(source, at) {
  const quote = source[at];
  if (quote !== "'" && quote !== '"' && quote !== "`") return -1;
  let i = at + 1;
  while (i < source.length) {
    const char = source[i];
    if (char === "\\") {
      i += 2;
      continue;
    }
    if (char === quote) return i + 1;
    if (quote === "`" && char === "$" && source[i + 1] === "{") {
      let depth = 1;
      i += 2;
      while (i < source.length && depth > 0) {
        const skipped = skipString(source, i);
        if (skipped > 0) {
          i = skipped;
          continue;
        }
        if (source[i] === "{") depth += 1;
        if (source[i] === "}") depth -= 1;
        i += 1;
      }
      continue;
    }
    i += 1;
  }
  return -1;
}

/** Index of the closing paren matching the one at `open`, or source.length. */
function matchParen(source, open) {
  let depth = 0;
  let i = open;
  while (i < source.length) {
    const char = source[i];
    if (char === "'" || char === '"' || char === "`") {
      const skipped = skipString(source, i);
      i = skipped > 0 ? skipped : i + 1;
      continue;
    }
    if (source.startsWith("//", i)) {
      while (i < source.length && source[i] !== "\n") i += 1;
      continue;
    }
    if (source.startsWith("/*", i)) {
      const end = source.indexOf("*/", i + 2);
      i = end < 0 ? source.length : end + 2;
      continue;
    }
    if (char === "(") depth += 1;
    if (char === ")") {
      depth -= 1;
      if (depth === 0) return i;
    }
    i += 1;
  }
  return source.length;
}

function unquote(raw) {
  return raw
    .replace(/\\'/g, "'")
    .replace(/\\"/g, '"')
    .replace(/\\`/g, "`")
    .replace(/\\\\/g, "\\");
}

function normalizeExpectLine(line) {
  return line
    .trim()
    .replace(/\bexpect\s*\(\s*([A-Za-z_$][\w$]*)\s*\./g, "expect(.")
    .replace(/\s+/g, " ");
}

function expectLines(body) {
  const lines = [];
  let i = 0;
  while (i < body.length) {
    const end = body.indexOf("\n", i);
    const line = body.slice(i, end < 0 ? body.length : end);
    if (/\bexpect\s*\(/.test(line) && !/^\s*\/\//.test(line) && !/^\s*\*/.test(line)) {
      lines.push(normalizeExpectLine(line));
    }
    if (end < 0) break;
    i = end + 1;
  }
  return lines;
}

function casesOf(source) {
  const cases = [];
  let i = 0;
  while (i < source.length) {
    const char = source[i];
    if (char === "'" || char === '"' || char === "`") {
      const skipped = skipString(source, i);
      i = skipped > 0 ? skipped : i + 1;
      continue;
    }
    if (source.startsWith("//", i)) {
      while (i < source.length && source[i] !== "\n") i += 1;
      continue;
    }
    if (source.startsWith("/*", i)) {
      const end = source.indexOf("*/", i + 2);
      i = end < 0 ? source.length : end + 2;
      continue;
    }
    if (isIdent(char) && (i === 0 || !isIdent(source[i - 1]))) {
      let j = i;
      while (j < source.length && isIdent(source[j])) j += 1;
      const word = source.slice(i, j);
      if (word === "it" || word === "test") {
        let at = skipTrivia(source, j);
        if (word === "it" && source.startsWith(".each", at)) {
          at = skipTrivia(source, at + 5);
          if (source[at] === "(") {
            const close = matchParen(source, at);
            at = skipTrivia(source, close + 1);
          }
        }
        if (source[at] === "(") {
          const callOpen = at;
          let titleAt = skipTrivia(source, at + 1);
          const quote = source[titleAt];
          if (quote === "'" || quote === '"' || quote === "`") {
            const stringEnd = skipString(source, titleAt);
            if (stringEnd > 0) {
              const title = unquote(source.slice(titleAt + 1, stringEnd - 1));
              const callClose = matchParen(source, callOpen);
              const body = source.slice(stringEnd, callClose);
              cases.push({ title, expects: expectLines(body) });
              i = callClose + 1;
              continue;
            }
          }
        }
      }
      i = j;
      continue;
    }
    i += 1;
  }
  return cases;
}

function collectToday() {
  const files = new Set([...FOLDERS.flatMap(filesUnder), ...FILES.filter((file) => existsSync(join(ROOT, file)))]);
  const cases = [];
  for (const file of files) {
    const source = readFileSync(join(ROOT, file), "utf8");
    for (const entry of casesOf(source)) cases.push({ ...entry, file });
  }
  return cases;
}

const baseList = baseFiles();
const today = collectToday();
const available = new Map();
for (const entry of today) {
  const list = available.get(entry.title) ?? [];
  list.push(entry);
  available.set(entry.title, list);
}

const problems = [];
let checked = 0;
for (const file of baseList) {
  const source = readBase(file);
  for (const entry of casesOf(source)) {
    checked += 1;
    const candidates = available.get(entry.title) ?? [];
    const match = candidates.find(
      (candidate) =>
        candidate.expects.length === entry.expects.length &&
        candidate.expects.every((line, index) => line === entry.expects[index])
    );
    if (match) {
      candidates.splice(candidates.indexOf(match), 1);
      continue;
    }
    if (!candidates.length) {
      problems.push(`missing title: ${entry.title} (${file})`);
    } else {
      const candidate = candidates[0];
      const missing = entry.expects.filter((line) => !candidate.expects.includes(line));
      const extra = candidate.expects.filter((line) => !entry.expects.includes(line));
      problems.push(
        [
          `changed expectations: ${entry.title} (${file} -> ${candidate.file})`,
          ...missing.map((line) => `  base:  ${line}`),
          ...extra.map((line) => `  today: ${line}`),
        ].join("\n")
      );
    }
  }
}

if (problems.length) {
  console.log(problems.join("\n"));
  console.log(`pin: ${problems.length} problem(s) across ${checked} cases`);
  process.exit(1);
}
console.log(`pin: ${checked} cases and their expectations are all there`);
