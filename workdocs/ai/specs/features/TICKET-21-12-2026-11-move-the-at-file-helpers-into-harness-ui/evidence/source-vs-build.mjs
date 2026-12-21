// Compares each `src/files/**` source embedded (sourcesContent) in a client build sourcemap with a
// directory of at-file sources. Usage:
//   node source-vs-build.mjs <chunk .js.map> <dir holding components/ services/ utils.ts ...> [prefix]
// prefix defaults to "src/files/" (the library path inside the angular-lib build).
// Prints one line per embedded file: `same|DIFF|missing <relative path>`; exit 1 on any DIFF/missing.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
const [map, dir, prefix = "src/files/"] = process.argv.slice(2);
const m = JSON.parse(readFileSync(map, "utf8"));
let bad = 0;
m.sources.forEach((s, i) => {
  const at = s.indexOf(prefix);
  if (at < 0 || s.endsWith("decaf-ts-for-angular-files.ts")) return;
  const rel = s.slice(at + prefix.length);
  const file = join(dir, rel);
  if (!existsSync(file)) { bad++; return console.log("missing", rel); }
  const same = readFileSync(file, "utf8") === (m.sourcesContent?.[i] ?? null);
  if (!same) bad++;
  console.log(same ? "same" : "DIFF", rel);
});
process.exit(bad ? 1 : 0);
