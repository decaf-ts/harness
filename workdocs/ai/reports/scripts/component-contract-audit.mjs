import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.argv[2];
process.chdir(root);
const files = execSync(
  "find src/ui plugins/*/src/ui -name '*.component.ts' -not -path '*/node_modules/*'",
  { encoding: "utf8" }
).trim().split("\n");

// every test file in repo (specs anywhere + tests/)
const tests = execSync(
  "find src tests plugins -type f \\( -name '*.spec.ts' -o -name '*.test.ts' \\) -not -path '*/node_modules/*'",
  { encoding: "utf8" }
).trim().split("\n");
const testText = new Map(tests.map((t) => [t, fs.readFileSync(t, "utf8")]));

const rows = [];
for (const f of files) {
  const dir = path.dirname(f);
  const base = path.basename(f, ".component.ts");
  const src = fs.readFileSync(f, "utf8");
  const cls = (src.match(/export class (\w+)/) || [])[1] || "?";
  const r = { file: f, cls, fails: [] };
  const fail = (k) => r.fails.push(k);

  // theme.ts exists and is imported by the component
  if (!fs.existsSync(path.join(dir, "theme.ts"))) fail("no-theme.ts");
  else if (!/from\s+["']\.\/theme(\.js)?["']/.test(src)) fail("theme-not-imported");
  // template/style files
  if (!/templateUrl\s*:/.test(src)) fail("no-templateUrl");
  if (/\btemplate\s*:/.test(src)) fail("inline-template");
  if (/\bstyles\s*:/.test(src)) fail("styles-metadata");
  if (!/styleUrls?\s*:/.test(src) && fs.readdirSync(dir).some((x) => x.endsWith(".scss"))) fail("scss-not-wired");
  // decorators / API
  if (!/@Dynamic\(\)/.test(src)) fail("no-@Dynamic");
  if (!/ChangeDetectionStrategy\.OnPush/.test(src)) fail("no-OnPush");
  if (/@(Input|Output|ViewChild|ViewChildren|ContentChild|ContentChildren)\(/.test(src)) fail("decorator-io");
  if (/\bEventEmitter\b/.test(src)) fail("EventEmitter");
  if (/\bngOnChanges\b/.test(src)) fail("ngOnChanges");
  if (!/extends\s+Dcf\w*Directive|implements[^{]*IDecafComponent/.test(src)) fail("no-base-or-IDecafComponent");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const onDecl = [...code.matchAll(/^\s{2}(?:(?:protected|public|private|override|async)\s+)*(on[A-Z]\w*)\s*\([^)]*\)\s*(?::\s*[^{;]+)?\{/gm)].map((m) => m[1]);
  if (onDecl.length) { fail("on*-handler"); r.on = onDecl; }
  // style hygiene in html
  const html = path.join(dir, `${base}.component.html`);
  if (fs.existsSync(html)) {
    const h = fs.readFileSync(html, "utf8");
    if (/\sstyle="/.test(h)) fail("html-style-attr");
    if (/#[0-9a-fA-F]{3,8}\b/.test(h) && /class="[^"]*\[#/.test(h)) fail("html-hex-color");
  } else if (/templateUrl/.test(src)) fail("html-missing");
  if (/\bdsw-/.test(src) || (fs.existsSync(html) && /\bdsw-/.test(fs.readFileSync(html, "utf8")))) fail("dsw-prefix");

  // README: own folder, else parent folder README mentioning the selector/class/base
  const sel = (src.match(/selector:\s*["']([^"']+)["']/) || [])[1] || "";
  let readme = fs.existsSync(path.join(dir, "README.md")) ? "own" : "";
  if (!readme) {
    for (let d = path.dirname(dir); d.length > 2 && !d.endsWith("src"); d = path.dirname(d)) {
      const p = path.join(d, "README.md");
      if (fs.existsSync(p)) {
        const t = fs.readFileSync(p, "utf8");
        if (t.includes(cls) || (sel && t.includes(sel)) || t.includes(base)) { readme = `parent:${p}`; break; }
      }
    }
  }
  if (!readme) fail("no-README");
  r.readme = readme;

  // spec: beside, else any test file that imports/mentions the class
  const beside = path.join(dir, `${base}.component.spec.ts`);
  let spec = fs.existsSync(beside) ? "beside" : "";
  if (!spec) {
    const hits = [...testText].filter(([, t]) => new RegExp(`\\b${cls}\\b`).test(t)).map(([p]) => p);
    if (hits.length) spec = `elsewhere:${hits.join(",")}`;
  }
  if (!spec) fail("no-spec");
  r.spec = spec;

  if (fs.readdirSync(dir).filter((x) => x.endsWith(".component.ts")).length > 1) fail("shared-folder");
  rows.push(r);
}

const counts = {};
for (const r of rows) for (const k of r.fails) counts[k] = (counts[k] || 0) + 1;
console.log("total", rows.length, "fully-compliant", rows.filter((r) => !r.fails.length).length);
console.log(JSON.stringify(counts, null, 1));
for (const r of rows.filter((r) => r.fails.length))
  console.log(`${r.file} | ${r.cls} | ${r.fails.join(",")}${r.on ? " [" + r.on.join(" ") + "]" : ""}${r.spec.startsWith("elsewhere") ? " | spec " + r.spec : ""}${r.readme.startsWith("parent") ? " | readme " + r.readme : ""}`);
console.log("--- specs found only elsewhere / readmes in parent (counted ok):");
for (const r of rows.filter((r) => r.spec.startsWith("elsewhere") || r.readme.startsWith("parent")))
  console.log(`${r.cls}: spec=${r.spec} readme=${r.readme}`);
