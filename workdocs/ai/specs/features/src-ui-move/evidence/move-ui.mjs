#!/usr/bin/env node
/**
 * Moves one part of `src/ui` to the plugins: `git mv` by the table, then every import of the repository that reached
 * a moved file, the exports of the entries, and the paths written as text. What it cannot decide it prints.
 *
 *   node move-ui.mjs --root <checkout> --part <1|2|3a|3b> [--dry]
 *
 * It refuses a tree whose files of the part have changes not committed. It commits nothing.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, posix, resolve } from "node:path";
import { PARTS } from "./move-table.mjs";

const arg = (name) => { const at = process.argv.indexOf(`--${name}`); return at < 0 ? undefined : process.argv[at + 1]; };
const root = resolve(arg("root") ?? "."), part = arg("part"), dry = process.argv.includes("--dry");
const table = PARTS[part];
if (!table) throw new Error("--part is one of " + Object.keys(PARTS).join(", "));
const ts = createRequire(join(root, "package.json"))("typescript");
const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8", maxBuffer: 1 << 28 });
const tracked = git("ls-files", "src", "plugins", "tests", ".storybook", "bin", "*.md", "*.json", "*.js", "*.ts", "*.mjs", "harness-plugin-sdk", "workdocs").split("\n").filter(Boolean);
// Of `workdocs` only what describes the present: reports, specs, bugs and analyses keep the paths of their day.
const present = (file) => !file.startsWith("workdocs/") || /^workdocs\/([^/]+\.md|user-guide\/.*|ai\/(skills|project|design)\/.*)$/.test(file);
const files = [...new Set(tracked)].filter((file) => existsSync(join(root, file)) && present(file));
const known = new Set(files);
const read = (file) => readFileSync(join(root, file), "utf8");
const out = new Map(); // text by OLD path
const text = (file) => out.get(file) ?? read(file);
const notes = [];

// ---- the moves
const moves = new Map(), entries = new Map();
for (const file of files) {
  const row = table.find(([from]) => file === from || file.startsWith(from + "/"));
  if (!row) continue;
  const to = row[1] + file.slice(row[0].length);
  moves.set(file, to);
  entries.set(to, row[2]);
}
for (const [from] of table) if (![...moves.keys()].some((file) => file === from || file.startsWith(from + "/"))) notes.push(`nothing at ${from}`);
const clash = [...moves.values()].filter((to, at, all) => (known.has(to) && !moves.has(to)) || all.indexOf(to) !== at);
if (clash.length) throw new Error("two files for one place: " + clash.join(", "));
const dirty = git("status", "--porcelain", "--", ...moves.keys()).trim();
if (dirty) throw new Error("files of this part have changes not committed:\n" + dirty);
const now = (file) => moves.get(file) ?? file;

// ---- packages and entries
const pkgOf = (file) => /^plugins\/([^/]+)\/src\//.exec(file)?.[1] ?? (file.startsWith("src/ui/testing/") ? "@testing" : file.startsWith("src/ui/stories/") ? "@stories" : file.startsWith("src/ui/agent/") ? "@agent" : file.startsWith("src/ui/") ? "@ui" : file.startsWith("src/frontend/") ? "@app" : file.startsWith("tests/") || /^plugins\/[^/]+\/tests\//.test(file) ? "@tests" : "@other");
const nameOf = new Map();
const packageName = (id) => { if (!nameOf.has(id)) nameOf.set(id, JSON.parse(read(`plugins/${id}/package.json`)).name); return nameOf.get(id); };
const entryFile = (to) => {
  const id = pkgOf(to), entry = entries.get(to);
  if (id === "@ui") return "src/ui/harness/public-api.ts";
  return `plugins/${id}/src/ui/${entry ? entry : "public-api"}.ts`;
};
const BARRELS = { "@harness/ui": "src/ui/harness/public-api.ts", "@harness/files": "src/ui/files/public-api.ts" };

// ---- reading modules
const relative = (from, to) => { const path = posix.relative(posix.dirname(from), to); return path.startsWith(".") ? path : `./${path}`; };
const cut = (file) => file.replace(/\/index\.ts$/, "").replace(/\.ts$/, "");
function resolveSpec(file, spec) {
  if (BARRELS[spec]) return BARRELS[spec];
  if (!spec.startsWith(".")) return undefined;
  const base = posix.normalize(posix.join(posix.dirname(file), spec.replace(/\.js$/, "")));
  return [base + ".ts", base + "/index.ts", base].find((path) => known.has(path));
}
const parsed = new Map();
const parse = (file) => { if (!parsed.has(file)) parsed.set(file, ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true)); return parsed.get(file); };
const isType = (node) => ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node);
/** name -> { file, name, type } of the file that declares it, re-exports followed. */
const tables = new Map();
function exportsOf(file) {
  if (tables.has(file)) return tables.get(file);
  const found = new Map();
  tables.set(file, found);
  for (const at of parse(file).statements) {
    if (ts.isExportDeclaration(at)) {
      const target = at.moduleSpecifier && resolveSpec(file, at.moduleSpecifier.text);
      if (!at.exportClause) { if (target) for (const [name, value] of exportsOf(target)) if (!found.has(name)) found.set(name, value); }
      else if (ts.isNamedExports(at.exportClause)) for (const e of at.exportClause.elements) {
        const inner = (e.propertyName ?? e.name).text, value = target ? exportsOf(target).get(inner) : undefined;
        found.set(e.name.text, value ? { ...value, type: value.type || at.isTypeOnly || e.isTypeOnly } : { file: target ?? file, name: inner, type: at.isTypeOnly || e.isTypeOnly });
      }
    } else if (at.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) {
      if (ts.isVariableStatement(at)) for (const d of at.declarationList.declarations) found.set(d.name.getText(), { file, name: d.name.getText(), type: false });
      else if (at.name) found.set(at.name.text, { file, name: at.name.text, type: isType(at) });
    }
  }
  return found;
}

// ---- where a name is imported from, after the move
const wanted = new Map(); // entry file -> Map(file -> Map(name -> type))
const want = (to, name, type) => { const entry = entryFile(to); const byFile = wanted.get(entry) ?? wanted.set(entry, new Map()).get(entry); const names = byFile.get(to) ?? byFile.set(to, new Map()).get(to); names.set(name, (names.get(name) ?? true) && type); };
function specFor(file, target, names) {
  const from = now(file), to = now(target), a = pkgOf(from), b = pkgOf(to);
  // A story is of no entry: who reads one (the spec of the stories) takes it by path.
  if (a === "@tests" || a === "@other" || a === b || /\.stories\.ts$/.test(to)) return cut(relative(from, to));
  if (b === "@testing") return `@harness/testing/${cut(to).slice("src/ui/testing/".length)}`;
  if (b === "@stories") return `@harness/stories/${cut(to).slice("src/ui/stories/".length)}`;
  if (b === "@ui" && (a === "@testing" || a === "@stories")) return cut(relative(from, to));
  if (b === "@ui") { if (to.startsWith("src/ui/files/")) return "@harness/files"; for (const n of names) want(to, n.name, n.type); return "@harness/ui"; }
  if (b.startsWith("@")) return cut(relative(from, to));
  if (!entries.has(to)) { // it was in a plugin already
    const rest = to.slice(`plugins/${b}/src/`.length);
    if (rest.startsWith("shared/")) return cut(relative(from, to));
    notes.push(`${from}: imports ${to} of another package by path`);
    return cut(relative(from, to));
  }
  for (const n of names) want(to, n.name, n.type);
  const entry = entries.get(to);
  return `${packageName(b)}/ui${entry ? `/${entry}` : ""}`;
}

const CODE = /^(src\/(ui|frontend\/src)\/|plugins\/[^/]+\/(src|tests)\/|tests\/|\.storybook\/).*\.ts$/;
for (const file of files.filter((name) => CODE.test(name))) {
  const source = read(file);
  const moved = moves.has(file);
  if (!moved && !/@harness\/(ui|files)|['"]\.{1,2}\//.test(source)) continue;
  const node = parse(file), edits = [];
  const quote = (at) => source[at.getStart()];
  const swap = (at, target, names = []) => { const next = specFor(file, target, names); const old = at.text.replace(/\.js$/, ""); if (next !== old) edits.push([at.getStart(), at.getEnd(), quote(at) + next + quote(at)]); };
  const touches = (target) => moved || moves.has(target);
  const barrel = Object.values(BARRELS).includes(file);
  const visit = (at) => {
    if ((ts.isImportDeclaration(at) || ts.isExportDeclaration(at)) && at.moduleSpecifier && ts.isStringLiteral(at.moduleSpecifier)) {
      const spec = at.moduleSpecifier.text, target = resolveSpec(file, spec);
      const clause = ts.isImportDeclaration(at) ? at.importClause?.namedBindings : at.exportClause;
      const elements = clause && (ts.isNamedImports(clause) || ts.isNamedExports(clause)) ? [...clause.elements] : undefined;
      const allTypes = ts.isImportDeclaration(at) ? !!at.importClause?.isTypeOnly : at.isTypeOnly;
      if (!target) return;
      if (barrel) { // the entry loses what moved
        if (moves.has(target) || (!at.exportClause && moves.has(target))) {
          if (elements) for (const e of elements) want(now(target), (e.propertyName ?? e.name).text, allTypes || e.isTypeOnly);
          else for (const [name, value] of exportsOf(target)) want(now(value.file), value.name, value.type);
          edits.push([at.getFullStart(), at.getEnd(), ""]);
        } else if (elements) for (const e of elements) { const v = exportsOf(target).get((e.propertyName ?? e.name).text); if (v && moves.has(v.file)) notes.push(`${file}: ${e.name.text} comes from a moved file through ${target}`); }
        return;
      }
      const isBarrel = Object.values(BARRELS).includes(target);
      if (!elements) { if (isBarrel) notes.push(`${file}: ${at.getText().slice(0, 90)} takes the whole entry`); else if (touches(target)) swap(at.moduleSpecifier, target); return; }
      const groups = new Map();
      let change = false;
      for (const e of elements) {
        const name = (e.propertyName ?? e.name).text, value = exportsOf(target).get(name) ?? { file: target, name, type: allTypes || e.isTypeOnly };
        const home = isBarrel || moves.has(value.file) ? value.file : target;
        const next = isBarrel && !moves.has(home) && !moved ? spec : isBarrel && !moves.has(home) && pkgOf(now(file)) !== pkgOf(home) ? spec : touches(home) ? specFor(file, home, [{ name: value.name, type: value.type || allTypes || e.isTypeOnly }]) : spec;
        if (next !== spec.replace(/\.js$/, "") && next !== spec) change = true;
        (groups.get(next) ?? groups.set(next, []).get(next)).push(e.getText());
      }
      if (!change) return;
      const q = quote(at.moduleSpecifier), word = ts.isImportDeclaration(at) ? "import" : "export";
      const first = ts.isImportDeclaration(at) && at.importClause?.name ? `${at.importClause.name.text}, ` : "";
      const lines = [...groups].map(([next, names], index) => {
        const head = `${word}${allTypes ? " type" : ""} ${index ? "" : first}{`, tail = `} from ${q}${next}${q};`, one = `${head} ${names.join(", ")} ${tail}`;
        return one.length > 160 ? `${head}\n${names.map((n) => `  ${n},`).join("\n")}\n${tail}` : one;
      });
      edits.push([at.getStart(), at.getEnd(), lines.join("\n")]);
      return;
    }
    if (ts.isImportTypeNode(at) && ts.isLiteralTypeNode(at.argument)) {
      const literal = at.argument.literal, target = resolveSpec(file, literal.text);
      const name = at.qualifier?.getText();
      if (target) { const v = exportsOf(target).get(name) ?? { file: target, name, type: true }; if (touches(v.file)) swap(literal, v.file, name ? [{ name, type: true }] : []); }
    } else if (ts.isCallExpression(at) && at.arguments[0] && ts.isStringLiteralLike(at.arguments[0])) {
      const callee = at.expression.getText();
      if (at.expression.kind === ts.SyntaxKind.ImportKeyword || /^vi\.(mock|doMock|importActual|unmock)$/.test(callee)) {
        const target = resolveSpec(file, at.arguments[0].text);
        if (target && Object.values(BARRELS).includes(target)) notes.push(`${file}: ${at.getText().slice(0, 80)} loads the whole entry`);
        else if (target && touches(target)) {
          const member = /\.then\(\s*\(?(\w+)\)?\s*=>\s*\1\.(\w+)/.exec(at.parent?.parent?.getText() ?? "")?.[2];
          swap(at.arguments[0], target, member ? [{ name: member, type: false }] : []);
          if (!member && pkgOf(now(file)) !== pkgOf(now(target))) notes.push(`${file}: ${at.getText().slice(0, 80)} crosses packages, name not read`);
        }
      }
    }
    ts.forEachChild(at, visit);
  };
  visit(node);
  // The template and the styles of a component, when the move gives them another name.
  if (moved) for (const [, url] of source.matchAll(/(?:templateUrl|styleUrl):\s*['"]\.\/([^'"]+)['"]/g)) {
    const old = posix.join(posix.dirname(file), url), to = moves.get(old);
    if (to && relative(now(file), to) !== `./${url}`) { const at = source.indexOf(`./${url}`); edits.push([at, at + url.length + 2, relative(now(file), to)]); }
  }
  if (!edits.length) continue;
  let next = source;
  for (const [start, end, value] of edits.sort((a, b) => b[0] - a[0])) next = next.slice(0, start) + value + next.slice(end);
  out.set(file, next);
}

// ---- the entries gain what others import
for (const [entry, byFile] of wanted) {
  const exists = known.has(entry);
  const id = pkgOf(entry);
  const names = exists ? exportsOf(entry) : new Map();
  const lines = [];
  for (const [to, list] of [...byFile].sort(([a], [b]) => a.localeCompare(b))) {
    for (const type of [false, true]) {
      const group = [...list].filter(([name, only]) => only === type && !names.has(name)).map(([name]) => name).sort();
      if (group.length) { const one = `export ${type ? "type " : ""}{ ${group.join(", ")} } from "${cut(relative(entry, to))}";`; lines.push(one.length > 160 ? one.replace("{ ", "{\n  ").replaceAll(", ", ",\n  ").replace(" } from", ",\n} from") : one); }
    }
  }
  if (!lines.length) continue;
  const kind = entry.slice(entry.lastIndexOf("/") + 1, -3).replace("public-api", "");
  const head = exists ? text(entry).trimEnd() : `/**\n * @module harness-${id}/ui${kind && `/${kind}`}\n * @description ${kind === "common" ? "What every plugin takes from the core besides the settings" : "Client entry of the plugin"} (\`${packageName(id)}/ui${kind && `/${kind}`}\`).\n */`;
  out.set(entry, `${head}\n${lines.join("\n")}\n`);
}

// ---- paths written as text
const pairs = new Map();
for (const [from, to] of table) pairs.set(from, to);
for (const [from, to] of moves) pairs.set(from, to);
const order = [...pairs].sort(([a], [b]) => b.length - a.length);
const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const all = new RegExp(`(?<![\\w@-])(${order.map(([from]) => escape(from)).join("|")})(?=$|[^\\w-]|\\.(?:ts|html|scss|md)\\b)`, "g");
for (const file of files) {
  if (!/\.(ts|mjs|js|cjs|json|css|scss|md|html)$/.test(file) || /package-lock|CHANGELOG/.test(file)) continue;
  const before = text(file);
  let after = before.replace(all, (match) => pairs.get(match));
  // The specs run in `src/frontend` and read some files from there, as `../ui/harness/...`.
  if (/\.spec\.ts$/.test(file)) after = after.replace(/(["'`])\.\.\/(ui\/(?:harness|files)\/[^"'`]+)\1/g, (whole, quote, path) => { const next = `src/${path}`.replace(all, (match) => pairs.get(match)); return next === `src/${path}` ? whole : `${quote}../../${next}${quote}`; });
  if (after !== before) out.set(file, after);
}

// ---- where each folder was: the standards tests read the old one in an older commit
const RECORD = "tests/unit/frontend/harness-ui/moved-folders.json";
const record = existsSync(join(root, RECORD)) ? JSON.parse(read(RECORD)) : {};
for (const [from, to] of moves) { const old = dirname(from), next = dirname(to); if (old !== next) record[next] ??= record[old] ?? old; }
out.set(RECORD, `${JSON.stringify(Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b))), null, 2)}\n`);

// ---- write
// A changed file may have an edit of somebody else: the commit would take it.
const touched = [...out.keys()].filter((file) => known.has(file));
const edited = git("status", "--porcelain", "--", ...touched).trim();
if (edited) throw new Error("files this part changes have edits not committed, wait for them:\n" + edited);
if (!dry) {
  for (const [from, to] of moves) { mkdirSync(join(root, dirname(to)), { recursive: true }); git("mv", from, to); }
  for (const [file, value] of out) { const path = join(root, now(file)); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, value); }
}
console.log(`part ${part}: ${moves.size} files moved, ${[...out.keys()].filter((f) => !moves.has(f)).length} others changed, ${wanted.size} entries`);
for (const note of [...new Set(notes)].sort()) console.log("  look: " + note);
