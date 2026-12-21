// C6 proof: scans every sourcemap of a client build output.
// Usage: node <this> <build output dir>/browser
// Exit 0 only when no map lists a library `src/files/` source (the angular-lib path,
// `../../../../../../src/files/...`) and at least one map lists a moved source (`../ui/files/...`, the client-relative path of `src/ui/files`).
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
const dir = process.argv[2];
let lib = 0, moved = 0;
for (const n of readdirSync(dir).filter((n) => n.endsWith(".js.map"))) {
  for (const s of JSON.parse(readFileSync(join(dir, n), "utf8")).sources) {
    if (/(^|\/)ui\/files\//.test(s)) moved++;
    else if (/(^|\/)src\/files\//.test(s)) lib++;
  }
}
console.log(`library src/files sources ${lib}, src/ui/files sources ${moved}`);
process.exit(lib === 0 && moved > 0 ? 0 : 1);
