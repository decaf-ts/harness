// C1/C2 proof: compares the moved folder with the read-only library folder.
// Usage (repo root): node <this> <library files dir> <moved dir>
// Fails (exit 1) when a file is missing on either side, when line counts differ, or when a differing
// line pair is not (a) an import/export specifier line whose only change is the module specifier,
// or (b) a doc comment line (` * ...`, `/** ...`, `// ...`), or (c) any line of a `.md` file (prose
// naming the entry), or (d) one of the two gate-driven spec rewrites of plan AC 2 in a `.spec.ts`:
// `).values;` -> `);` and `'.chat-composer__input'` -> `'textarea'`. Prints `files N, changed lines M`.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
const [lib, moved] = process.argv.slice(2);
const walk = (d) => readdirSync(d).flatMap((n) => {
  const p = join(d, n);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
const list = (d) => walk(d).map((p) => relative(d, p)).sort();
const a = list(lib), b = list(moved);
let bad = 0, changed = 0;
for (const f of new Set([...a, ...b])) {
  if (!a.includes(f) || !b.includes(f)) { bad++; console.log("missing", f); continue; }
  const x = readFileSync(join(lib, f), "utf8").split("\n");
  const y = readFileSync(join(moved, f), "utf8").split("\n");
  if (x.length !== y.length) { bad++; console.log("line count", f, x.length, y.length); continue; }
  x.forEach((l, i) => {
    if (l === y[i]) return;
    changed++;
    const spec = (s) => s.replace(/(['"])[^'"]+\1/, "<spec>");
    const isImport = /^\s*(import|export)\b.*\bfrom\s/.test(l) || /^\s*}\s*from\s/.test(l);
    const isDoc = /^\s*(\*|\/\*\*|\/\/)/.test(l) && /^\s*(\*|\/\*\*|\/\/)/.test(y[i]);
    const specFix = f.endsWith(".spec.ts") &&
      (y[i] === l.replace(").values;", ");") || y[i] === l.replace("'.chat-composer__input'", "'textarea'"));
    if (!((isImport && spec(l) === spec(y[i])) || isDoc || f.endsWith(".md") || specFix)) { bad++; console.log("DIFF", f, i + 1); }
  });
}
console.log(`files ${b.length}, changed lines ${changed}`);
process.exit(bad ? 1 : 0);
