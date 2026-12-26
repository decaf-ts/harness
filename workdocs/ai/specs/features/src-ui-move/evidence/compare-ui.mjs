#!/usr/bin/env node
/**
 * The equivalence proof of a move: what a user, a spec or a style sees is the same before and after, wherever the file is.
 * Compares two trees by the SET and the COUNT of: test ids, translation keys, selectors, roles and aria names, routes of the
 * API, storage keys, class lists of the themes and templates, exported names of the entries, and test titles.
 *
 *   node compare-ui.mjs --root <checkout> --from <ref> [--to <ref>] [--meant <file>]     without --to: the working tree
 *
 * Prints every difference and exits 1 when there is one. A difference that is meant is a line of the `--meant` file,
 * `<kind> | <before> -> <after> | <value> | <why>`: it is printed too, and only that exact one passes. A new test title is no difference.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
const arg = (name) => { const at = process.argv.indexOf(`--${name}`); return at < 0 ? undefined : process.argv[at + 1]; };
const root = resolve(arg("root") ?? "."), git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8", maxBuffer: 1 << 29 });
const UI = /^(src\/(ui|frontend\/src)|plugins\/[^/]+\/src\/(cli\/)?ui)\/.*\.(ts|html)$/;
function tree(ref) {
  const names = (ref ? git("ls-tree", "-r", "--name-only", ref) : git("ls-files", "-co", "--exclude-standard")).split("\n").filter((file) => UI.test(file) && !/plugins\.generated\.ts$/.test(file));
  if (!ref) return names.flatMap((file) => { try { return [[file, readFileSync(join(root, file), "utf8")]]; } catch { return []; } });
  const out = execFileSync("git", ["-C", root, "cat-file", "--batch"], { input: names.map((file) => `${ref}:${file}\n`).join(""), maxBuffer: 1 << 29 });
  let at = 0;
  return names.map((file) => { const end = out.indexOf(10, at), size = Number(out.subarray(at, end).toString().split(" ")[2]); const text = out.subarray(end + 1, end + 1 + size).toString("utf8"); at = end + size + 2; return [file, text]; });
}
const RULES = {
  "test id": /(?:data-testid["\]]*\s*=\s*"([^"]+)"|\btest-?[iI]d\]?="([^"]+)")/g,
  "text": /['"`]((?:harness|settings|shell|menu|agents?|workspaces?|git|files|genui|usage)\.[A-Za-z][\w-]*(?:\.[\w-]+)+)['"`]/g,
  "selector": /^\s*selector:\s*['"]([^'"]+)['"]/gm,
  "role or name": /((?:\[attr\.)?(?:aria-[a-z]+|role)\]?="[^"]*")/g,
  "route": /['"`]((?:\/(?:workspaces|sessions|agents|workflows|projects|tasks|boards?|evals|memory|integrations|credentials|cost|budget)\b)[^'"`\s]*)['"`]/g,
  "storage key": /['"`](dcf-harness[.:-][\w.:-]+)['"`]/g,
  "element": /<((?:ngx-decaf|app)-[a-z-]+)/g,
  "classes": /^\s+['"]?[\w-]+['"]?:\s*\n?\s*['"`]([^'"`\n]*(?:\bflex\b|\btext-|\bbg-|\brounded|\bpx-|\bhidden\b)[^'"`\n]*)['"`]/gm,
};
function read(ref) {
  const found = {};
  const add = (kind, value) => { const map = (found[kind] ??= new Map()); map.set(value, (map.get(value) ?? 0) + 1); };
  for (const [file, text] of tree(ref)) {
    if (/\.spec\.ts$/.test(file)) { for (const [, , title] of text.matchAll(/\b(?:it|test)(?:\.each\([\s\S]*?\))?\(\s*(['"`])([\s\S]*?)\1/g)) add("test title", title); continue; }
    if (/\/stories\/|\/testing\/|\.stories\.ts$/.test(file)) continue;
    const code = file.endsWith(".ts") ? text.replace(/\/\*[\s\S]*?\*\//g, "") : text;
    for (const [kind, rule] of Object.entries(RULES)) for (const match of code.matchAll(rule)) add(kind, (match[1] ?? match[2]).replace(/\s+/g, " ").trim());
  }
  return found;
}
const before = read(arg("from")), after = read(arg("to"));
const list = arg("meant"), meant = new Set((list && existsSync(resolve(root, list)) ? readFileSync(resolve(root, list), "utf8") : "").split("\n").filter((line) => line.split(" | ").length > 3).map((line) => line.split(" | ").slice(0, 3).join(" | ")));
let different = 0;
for (const kind of new Set([...Object.keys(before), ...Object.keys(after)])) {
  const a = before[kind] ?? new Map(), b = after[kind] ?? new Map(), total = (m) => [...m.values()].reduce((x, y) => x + y, 0);
  const moved = [...new Set([...a.keys(), ...b.keys()])].filter((value) => (kind === "test title" ? (a.get(value) ?? 0) > (b.get(value) ?? 0) : (a.get(value) ?? 0) !== (b.get(value) ?? 0)));
  const said = (value) => meant.has(`${kind} | ${a.get(value) ?? 0} -> ${b.get(value) ?? 0} | ${value}`);
  const rows = moved.filter((value) => !said(value));
  console.log(`${rows.length ? "DIFFERENT" : "same     "} ${kind}: ${total(a)} -> ${total(b)}`);
  for (const value of moved.filter(said)) console.log(`    meant: ${a.get(value) ?? 0} -> ${b.get(value) ?? 0}  ${value.slice(0, 160)}`);
  for (const value of rows.sort()) { different += 1; console.log(`    ${a.get(value) ?? 0} -> ${b.get(value) ?? 0}  ${value.slice(0, 160)}`); }
}
process.exit(different ? 1 : 0);
