#!/usr/bin/env node
/**
 * What the first load of the client holds, by the `stats.json` of a production build: every chunk `main` and `polyfills`
 * reach by a static import, and the source files in them. With two builds it prints what entered and what left.
 *   node first-load.mjs <build folder> [<build folder to compare with>] [--limit <bytes that may enter>]
 */
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
const [first, second] = process.argv.slice(2).filter((a, i, all) => !a.startsWith("--") && all[i - 1] !== "--limit");
const limit = Number(process.argv[process.argv.indexOf("--limit") + 1]) || 0;
function load(folder) {
  const { outputs } = JSON.parse(readFileSync(join(folder, "stats.json"), "utf8"));
  const seen = new Set(), files = new Map();
  const walk = (name) => { if (seen.has(name) || !outputs[name]) return; seen.add(name); for (const i of outputs[name].imports ?? []) if (i.kind === "import-statement") walk(i.path); };
  for (const name of Object.keys(outputs)) if (/^(main|polyfills)-.*\.js$/.test(basename(name))) walk(name);
  let js = 0;
  for (const name of seen) { js += outputs[name].bytes; for (const [file, { bytesInOutput }] of Object.entries(outputs[name].inputs ?? {})) files.set(file.replace(/^.*?((?:plugins|src|node_modules|angular-lib)\/)/, "$1"), (files.get(file) ?? 0) + bytesInOutput); }
  return { js, chunks: seen.size, files };
}
// A move changes the folder, not the name of the file and of the folder that holds it.
const key = (file) => (/node_modules|angular-lib/.test(file) ? file : file.split("/").slice(-2).join("/"));
const a = load(first);
console.log(`${first}: ${a.js} bytes of JavaScript in ${a.chunks} chunks, ${a.files.size} files`);
if (second) {
  const b = load(second);
  console.log(`${second}: ${b.js} bytes of JavaScript in ${b.chunks} chunks, ${b.files.size} files; ${b.js - a.js >= 0 ? "+" : ""}${b.js - a.js}`);
  const sum = (files) => { const m = new Map(); for (const [f, n] of files) m.set(key(f), (m.get(key(f)) ?? 0) + n); return m; };
  const x = sum(a.files), y = sum(b.files);
  const rows = [...new Set([...x.keys(), ...y.keys()])].map((f) => [(y.get(f) ?? 0) - (x.get(f) ?? 0), f]).filter(([n]) => Math.abs(n) > 200).sort((p, q) => q[0] - p[0]);
  for (const [n, f] of rows) console.log(`  ${n > 0 ? "+" : ""}${n}  ${f}`);
  if (limit && b.js - a.js > limit) process.exit(1);
}
