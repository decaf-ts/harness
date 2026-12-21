// Equivalence probe: the library source utils.ts, transpiled, equals the helpers in the
// angular-lib build the app consumes today. Usage (from the repo root):
//   node <this file> <transpiled utils.js> <angular-lib fesm files .mjs>
// Prints `true <len> <len>` when the code up to `ignoreRuleKey` is identical.
import { readFileSync } from "node:fs";
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")
  .replace(/^import.*$/gm, "").replace(/export /g, "").replace(/\s+/g, " ").replace(/'/g, '"');
const cut = (s) => s.slice(s.indexOf("const MAX_CANDIDATES"), s.indexOf("function ignoreRuleKey"));
const [a, b] = process.argv.slice(2).map((p) => cut(strip(readFileSync(p, "utf8"))));
console.log(a === b, a.length, b.length);
