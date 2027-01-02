#!/usr/bin/env node
/**
 * Proof helper for lot 3 of `split-long-files`: `src/backend/core/home/harnessHome.ts`
 * cut into `src/backend/core/home/`. Exit 0 when the claim holds, prints what failed otherwise.
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = process.cwd();
const FEATURE = "workdocs/ai/specs/features/split-long-files";
const BASE = process.argv[3] || "27af1c326";
const TIP = process.argv[4] || "HEAD";
const ts = require(path.join(ROOT, "node_modules", "typescript"));

const OLD = "src/backend/core/home/harnessHome.ts";
const DIR = "src/backend/core/home";

const LAYOUT = {
  "constants.ts": [
    "HARNESS_HOME_CONFIG_VERSION",
    "HARNESS_HOME_LOCK_WAIT_MS",
    "HARNESS_HOME_EMPTY_LOCK_GRACE_MS",
  ],
  "types.ts": ["HarnessHomeRecordRead"],
  "interfaces.ts": [
    "HarnessHomeLastError",
    "HarnessHomeChecks",
    "HarnessHomeConfig",
    "HarnessHomeOptions",
    "RegistryLike",
    "HarnessHomeRuntimeContext",
    "HarnessHomeLease",
    "LeaseEntry",
    "HarnessHomeValidationContext",
    "ActiveFolderChecks",
    "RecordLayout",
    "TreeEntry",
    "CopyRun",
  ],
  "context.ts": [
    "runtimeContext",
    "configureHarnessHomeContext",
    "envOf",
    "homeOf",
    "platformOf",
    "absolute",
    "errorMessage",
    "errorCode",
    "canonicalize",
    "canonicalizeSync",
    "uniquePaths",
    "recordError",
    "unknownActiveError",
    "folderMissingError",
    "registry",
    "defaultChecks",
    "existsDirectory",
    "statKind",
    "markProtectedPlaces",
  ],
  "record.ts": [
    "heldRecordLocks",
    "parseChecks",
    "parseRecord",
    "readHarnessHomeRecord",
    "readHarnessHomeConfig",
    "writeHarnessHomeConfig",
    "withRecordLock",
    "recordFailure",
  ],
  "lease.ts": ["leasesDirectory", "claimHarnessHome", "liveLeases"],
  "validate.ts": ["validateHarnessHomeTarget", "checksOf", "fallbackAllowedRoots"],
  "copy.ts": [
    "skipSpecial",
    "sha256Of",
    "rewrittenLink",
    "manifest",
    "expectedManifest",
    "copyTree",
    "sameManifest",
    "stagingPathFor",
    "isRecordedStaging",
    "copyIntoStaging",
  ],
  "state.ts": [
    "contextFor",
    "resolveState",
    "harnessHomeState",
    "resolveHarnessHomeForRead",
    "assertActiveFolderExists",
    "assertUsableFolder",
    "layoutOfRecord",
  ],
  "start.ts": ["resolveHarnessHomeAtStart"],
  "choose.ts": ["chooseHarnessHome"],
  "index.ts": [],
};

const PRIVATE_NAMES = [
  "RegistryLike",
  "LeaseEntry",
  "ActiveFolderChecks",
  "RecordLayout",
  "TreeEntry",
  "CopyRun",
  "runtimeContext",
  "heldRecordLocks",
  "envOf",
  "homeOf",
  "platformOf",
  "absolute",
  "errorMessage",
  "errorCode",
  "canonicalize",
  "canonicalizeSync",
  "uniquePaths",
  "recordError",
  "unknownActiveError",
  "folderMissingError",
  "registry",
  "defaultChecks",
  "checksOf",
  "fallbackAllowedRoots",
  "statKind",
  "existsDirectory",
  "markProtectedPlaces",
  "parseChecks",
  "parseRecord",
  "withRecordLock",
  "recordFailure",
  "leasesDirectory",
  "liveLeases",
  "skipSpecial",
  "sha256Of",
  "rewrittenLink",
  "manifest",
  "expectedManifest",
  "copyTree",
  "sameManifest",
  "stagingPathFor",
  "isRecordedStaging",
  "copyIntoStaging",
  "contextFor",
  "resolveState",
  "assertActiveFolderExists",
  "assertUsableFolder",
  "layoutOfRecord",
];

function assert(cond, message) {
  if (!cond) {
    console.error(message);
    process.exit(1);
  }
}

function git(args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" });
}

function showAt(base, file) {
  try {
    return execFileSync("git", ["show", `${base}:${file}`], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return undefined;
  }
}

function parse(file, text) {
  return ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true);
}

const DECLARATION_KINDS = new Set([
  ts.SyntaxKind.FunctionDeclaration,
  ts.SyntaxKind.ClassDeclaration,
  ts.SyntaxKind.InterfaceDeclaration,
  ts.SyntaxKind.TypeAliasDeclaration,
  ts.SyntaxKind.VariableStatement,
]);

function topLevelDecls(file, text) {
  const sf = parse(file, text);
  const nodes = new Map();
  const statements = [];
  const unnamed = [];
  sf.forEachChild((n) => {
    if (n.kind === ts.SyntaxKind.EndOfFileToken) return;
    statements.push(n);
    if (!DECLARATION_KINDS.has(n.kind)) return;
    const isDefault = Boolean(
      n.modifiers && n.modifiers.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)
    );
    if (isDefault) {
      unnamed.push(`default export (${ts.SyntaxKind[n.kind]})`);
      return;
    }
    let name = null;
    if (ts.isVariableStatement(n)) {
      for (const d of n.declarationList.declarations) {
        if (!ts.isIdentifier(d.name)) {
          unnamed.push("variable declaration without an identifier");
          return;
        }
        name = d.name.text;
      }
    } else if (n.name && ts.isIdentifier(n.name)) {
      name = n.name.text;
    }
    if (!name) {
      unnamed.push(`unnamed ${ts.SyntaxKind[n.kind]}`);
      return;
    }
    const ranges = ts.getLeadingCommentRanges(text, n.getFullStart()) || [];
    const start = ranges.length ? ranges[0].pos : n.getStart(sf);
    const exported = Boolean(
      n.modifiers && n.modifiers.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    );
    if (nodes.has(name)) unnamed.push(`duplicate declaration ${name}`);
    nodes.set(name, { text: text.slice(start, n.getEnd()), exported });
  });
  return { sf, names: [...nodes.keys()], nodes, statements, unnamed };
}

function sideEffectImports(file, text) {
  const sf = parse(file, text);
  const out = [];
  sf.forEachChild((n) => {
    if (ts.isImportDeclaration(n) && !n.importClause && ts.isStringLiteral(n.moduleSpecifier)) {
      out.push(n.moduleSpecifier.text);
    }
  });
  return out.sort();
}

function tokenStream(text) {
  const sc = ts.createScanner(ts.ScriptTarget.ES2022, false, ts.LanguageVariant.Standard, text);
  const out = [];
  let t;
  let seenCode = false;
  while ((t = sc.scan()) !== ts.SyntaxKind.EndOfFileToken) {
    if (t === ts.SyntaxKind.WhitespaceTrivia || t === ts.SyntaxKind.NewLineTrivia) continue;
    if (t === ts.SyntaxKind.SingleLineCommentTrivia || t === ts.SyntaxKind.MultiLineCommentTrivia) {
      out.push(`C:${sc.getTokenText().replace(/\r\n/g, "\n")}`);
      continue;
    }
    if (!seenCode && t === ts.SyntaxKind.ExportKeyword) continue;
    seenCode = true;
    out.push(`${t}:${sc.getTokenText()}`);
  }
  return out.join("|");
}

function firstDiff(a, b) {
  const x = a.split("|");
  const y = b.split("|");
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] !== y[i]) return `${i}: ${x[i]} != ${y[i]}`;
  }
  return "?";
}

function namedImportsByTarget(files) {
  const map = new Map();
  for (const file of files) {
    const text = fs.readFileSync(path.join(ROOT, file), "utf8");
    const sf = parse(file, text);
    sf.forEachChild((n) => {
      if (!ts.isImportDeclaration(n) || !n.importClause || !ts.isStringLiteral(n.moduleSpecifier)) return;
      if (!n.moduleSpecifier.text.startsWith(".")) return;
      let target = path.posix.normalize(path.posix.join(path.posix.dirname(file), n.moduleSpecifier.text));
      if (!target.endsWith(".ts")) target += ".ts";
      if (!map.has(target)) map.set(target, new Set());
      const names = map.get(target);
      const bindings = n.importClause.namedBindings;
      if (bindings && ts.isNamedImports(bindings)) {
        for (const el of bindings.elements) names.add(el.name.text);
      }
    });
  }
  return map;
}

function compilerOptions() {
  return {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ES2022,
    skipLibCheck: true,
  };
}

function exportsAt(base, entry) {
  const options = compilerOptions();
  const host = ts.createCompilerHost(options);
  const originalRead = host.readFile.bind(host);
  const originalExists = host.fileExists.bind(host);
  const originalGet = host.getSourceFile.bind(host);
  const cache = new Map();
  const roots = ["src", "plugins"].map((r) => path.join(ROOT, r) + path.sep);
  const readBase = (fileName) => {
    const resolved = path.resolve(fileName);
    if (base === "HEAD") return undefined;
    if (!roots.some((r) => resolved.startsWith(r))) return undefined;
    const rel = path.relative(ROOT, resolved).split(path.sep).join("/");
    if (!cache.has(rel)) {
      const content = showAt(base, rel);
      cache.set(rel, content === undefined ? null : content);
    }
    const content = cache.get(rel);
    return content === null || content === undefined ? undefined : content;
  };
  host.readFile = (f) => readBase(f) ?? originalRead(f);
  host.fileExists = (f) => (readBase(f) !== undefined ? true : originalExists(f));
  host.getSourceFile = (f, lv) => {
    const content = readBase(f);
    if (content !== undefined) return ts.createSourceFile(f, content, lv, true);
    return originalGet(f, lv);
  };
  const absEntry = path.join(ROOT, entry);
  const program = ts.createProgram([absEntry], options, host);
  const checker = program.getTypeChecker();
  const sf = program.getSourceFile(absEntry);
  return checker
    .getExportsOfModule(checker.getSymbolAtLocation(sf))
    .map((e) => e.getName())
    .sort();
}

function modeExports() {
  const entry = `${DIR}/index.ts`;
  const got = exportsAt("HEAD", entry);
  const expected = exportsAt(BASE, entry);
  assert(expected.length > 0, `could not compute exports of ${entry} at ${BASE}`);
  const missing = expected.filter((n) => !got.includes(n));
  const extra = got.filter((n) => !expected.includes(n));
  assert(
    missing.length === 0 && extra.length === 0,
    `${entry} exports differ from ${BASE}: missing ${JSON.stringify(missing)} extra ${JSON.stringify(extra)}`
  );
  for (const name of PRIVATE_NAMES) {
    assert(!got.includes(name), `home/index.ts exports private name ${name}`);
  }
  console.log(`home/index.ts keeps its ${got.length} names from ${BASE}; no private name exported`);
}

function modeLines() {
  const files = fs.readdirSync(path.join(ROOT, DIR)).filter((f) => f.endsWith(".ts")).sort();
  assert(files.length === 14, `home/ has ${files.length} files, expected 14`);
  for (const file of Object.keys(LAYOUT)) {
    assert(files.includes(file), `missing ${DIR}/${file}`);
  }
  for (const file of files) {
    const full = `${DIR}/${file}`;
    const text = fs.readFileSync(path.join(ROOT, full), "utf8");
    const lines = text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
    assert(lines <= 1500, `${full} has ${lines} lines`);
  }
  const maxLines = fs.readFileSync(path.join(ROOT, "eslint.max-lines.js"), "utf8");
  assert(!maxLines.includes(JSON.stringify(OLD)), `LONG_FILES still lists ${OLD}`);
  console.log(`${files.length} files of home/, each at most 1500 lines; LONG_FILES drops harnessHome.ts`);
}

function modeMoved() {
  const newFiles = Object.keys(LAYOUT).map((f) => `${DIR}/${f}`);
  const importsByTarget = namedImportsByTarget(newFiles);
  const decls = new Map();
  for (const file of Object.keys(LAYOUT)) {
    const target = `${DIR}/${file}`;
    const text = fs.readFileSync(path.join(ROOT, target), "utf8");
    const parsed = topLevelDecls(target, text);
    assert(parsed.unnamed.length === 0, `${target}: ${parsed.unnamed.join(", ")}`);
    for (const name of LAYOUT[file]) {
      assert(parsed.nodes.has(name), `${name} is not declared in ${target}`);
      assert(!decls.has(name), `declaration ${name} appears in more than one file of ${OLD}`);
      decls.set(name, {
        text: parsed.nodes.get(name).text,
        exported: parsed.nodes.get(name).exported,
        file: target,
      });
    }
    for (const n of parsed.names) {
      assert(LAYOUT[file].includes(n), `${target} declares unexpected name ${n}`);
    }
  }
  const oldText = showAt(BASE, OLD);
  const parsed = topLevelDecls(OLD, oldText);
  assert(parsed.unnamed.length === 0, `${OLD}: ${parsed.unnamed.join(", ")}`);
  for (const name of parsed.names) {
    const next = decls.get(name);
    assert(next, `moved declaration ${name} of ${OLD} is missing`);
    const before = tokenStream(parsed.nodes.get(name).text);
    const after = tokenStream(next.text);
    assert(
      before === after,
      `body or comments of ${name} changed; first difference at token ${firstDiff(before, after)}`
    );
    const wasExported = parsed.nodes.get(name).exported;
    if (wasExported) {
      assert(next.exported, `moved declaration ${name} lost its export`);
    } else if (next.exported) {
      const imported = importsByTarget.get(next.file);
      assert(
        imported && imported.has(name),
        `${name} became exported in ${next.file} without another file importing it`
      );
    }
  }
  assert(
    decls.size === parsed.names.length,
    `${OLD}: ${decls.size} target declarations vs ${parsed.names.length} old`
  );
  console.log(`${decls.size} moved declarations keep their body, comments and export status`);
}

function modeLayout() {
  assert(!fs.existsSync(path.join(ROOT, OLD)), `old file still exists: ${OLD}`);
  const baseSideEffects = sideEffectImports(OLD, showAt(BASE, OLD));
  const newSideEffects = [];
  for (const file of Object.keys(LAYOUT)) {
    const full = `${DIR}/${file}`;
    const text = fs.readFileSync(path.join(ROOT, full), "utf8");
    const decls = topLevelDecls(full, text);
    for (const n of decls.statements) {
      if (file === "index.ts" && ts.isExportDeclaration(n)) continue;
      assert(
        ts.isImportDeclaration(n) || DECLARATION_KINDS.has(n.kind),
        `${full} has a top-level statement of an unexpected kind: ${ts.SyntaxKind[n.kind]}`
      );
    }
    assert(decls.unnamed.length === 0, `${full}: ${decls.unnamed.join(", ")}`);
    if (file !== "index.ts") {
      assert(!/^export\s+\*|^export\s+\{[^}]*\}\s+from/m.test(text), `${full} re-exports another file`);
    }
    newSideEffects.push(...sideEffectImports(full, text));
  }
  assert(
    JSON.stringify(newSideEffects.sort()) === JSON.stringify(baseSideEffects),
    `${OLD}: side-effect imports changed (${JSON.stringify(baseSideEffects)} -> ${JSON.stringify(newSideEffects.sort())})`
  );
  const index = fs.readFileSync(path.join(ROOT, DIR, "index.ts"), "utf8");
  const starExports = [...index.matchAll(/^export\s+\*\s+from\s+"([^"]+)";/gm)].map((m) => m[1]);
  assert(
    JSON.stringify(starExports) === JSON.stringify(["./errors"]),
    `home/index.ts has unexpected star exports: ${JSON.stringify(starExports)}`
  );
  for (const file of Object.keys(LAYOUT)) {
    if (file === "index.ts") continue;
    assert(fs.existsSync(path.join(ROOT, DIR, file)), `missing ${DIR}/${file}`);
  }
  console.log("layout matches the plan; old file gone; index.ts names the public exports");
}

function resolveRelative(file, spec) {
  if (!spec.startsWith(".")) return null;
  let p = path.posix.normalize(path.posix.join(path.posix.dirname(file), spec));
  if (p.endsWith(".ts")) p = p.slice(0, -3);
  return p;
}

function importInfo(file, text) {
  const sf = parse(file, text);
  const sources = new Map();
  const side = [];
  const add = (key, mod) => {
    if (!sources.has(key)) sources.set(key, []);
    sources.get(key).push(mod);
  };
  sf.forEachChild((n) => {
    if (!ts.isImportDeclaration(n) || !ts.isStringLiteral(n.moduleSpecifier)) return;
    const mod = n.moduleSpecifier.text;
    if (!n.importClause) {
      side.push(mod);
      return;
    }
    if (n.importClause.name) add(`default:${n.importClause.name.text}`, mod);
    const nb = n.importClause.namedBindings;
    if (nb && ts.isNamespaceImport(nb)) add(`*:${nb.name.text}`, mod);
    else if (nb && ts.isNamedImports(nb)) {
      for (const el of nb.elements) add(`${(el.propertyName || el.name).text}:${el.name.text}`, mod);
    }
  });
  for (const list of sources.values()) list.sort();
  return { sources, side: side.sort() };
}

const OLD_MODULE = OLD.replace(/\.ts$/, "");

function assertImportsKept(file, before, after) {
  const a = importInfo(file, before);
  const b = importInfo(file, after);
  const keysA = [...a.sources.keys()].sort();
  const keysB = [...b.sources.keys()].sort();
  assert(
    JSON.stringify(keysA) === JSON.stringify(keysB),
    `${file} imported bindings changed: ${JSON.stringify(keysA)} -> ${JSON.stringify(keysB)}`
  );
  assert(JSON.stringify(a.side) === JSON.stringify(b.side), `${file} side-effect imports changed`);
  for (const key of keysA) {
    const left = [...a.sources.get(key)];
    const right = [...b.sources.get(key)];
    const unmatchedRight = [];
    for (const mod of right) {
      const i = left.indexOf(mod);
      if (i >= 0) left.splice(i, 1);
      else unmatchedRight.push(mod);
    }
    assert(
      unmatchedRight.length === left.length,
      `${file} binding ${key} changed its import source: ${JSON.stringify(a.sources.get(key))} -> ${JSON.stringify(b.sources.get(key))}`
    );
    for (const mod of left) {
      const resolved = resolveRelative(file, mod);
      assert(resolved === OLD_MODULE, `${file} dropped import of ${mod} for ${key}`);
    }
    for (const mod of unmatchedRight) {
      const resolved = resolveRelative(file, mod);
      assert(
        resolved && fs.existsSync(path.join(ROOT, resolved + ".ts")),
        `${file} import ${mod} does not resolve to a file`
      );
      assert(
        resolved.startsWith(DIR + "/"),
        `${file} import ${mod} points outside ${DIR}/`
      );
    }
  }
}

function stripImports(text) {
  return text
    .replace(/^import\s+(?:type\s+)?[\s\S]*?from\s+["'][^"']+["'];?[ \t]*\r?\n/gm, "")
    .replace(/^import\s+["'][^"']+["'];?[ \t]*\r?\n/gm, "");
}

function countCases(text) {
  return (text.match(/\b(?:it|test|describe|itReportsOnFailure)(?:\.\w+)?\s*\(/g) || []).length;
}

const HOME_TESTS = [
  "tests/unit/core/home/harness-home.test.ts",
  "tests/unit/core/home/harness-home-fix2.test.ts",
  "tests/unit/cli/config-home.test.ts",
  "tests/integration/server/folders.test.ts",
  "tests/integration/server/sandbox-protected-home.test.ts",
];
const CHILD_ENV = "tests/unit/structure/child-environment.test.ts";

function modeTests() {
  const changed = git(["diff", "--name-only", BASE, TIP, "--", "tests"]).trim().split("\n").filter(Boolean).sort();
  const expected = [...HOME_TESTS, CHILD_ENV].sort();
  assert(JSON.stringify(changed) === JSON.stringify(expected), `changed test files: ${JSON.stringify(changed)}`);
  for (const file of HOME_TESTS) {
    const before = git(["show", `${BASE}:${file}`]);
    const after = fs.readFileSync(path.join(ROOT, file), "utf8");
    assertImportsKept(file, before, after);
    let beforeRest = before;
    let afterRest = after;
    if (file === "tests/integration/server/folders.test.ts") {
      assert(!before.includes(`${DIR}/start.ts`) && before.includes(OLD), `${file} base does not name the old path`);
      beforeRest = before.split(OLD).join("@HOME_START@");
      afterRest = after.split(`${DIR}/start.ts`).join("@HOME_START@");
      assert(!after.includes(OLD), `${file} still names the old path`);
    }
    assert(stripImports(beforeRest) === stripImports(afterRest), `${file} changed outside its imports`);
    assert(countCases(before) === countCases(after), `${file} changed its number of cases`);
  }
  const childBefore = git(["show", `${BASE}:${CHILD_ENV}`]);
  const childAfter = fs.readFileSync(path.join(ROOT, CHILD_ENV), "utf8");
  const normalizeChild = (text) => text.split("\n").filter((l) => !/^\s*"src\/backend\/core\/home\/[^"]*",?\s*$/.test(l)).join("\n");
  assert(normalizeChild(childBefore) === normalizeChild(childAfter), `${CHILD_ENV} changed outside its home usedBy paths`);
  assert(!childAfter.includes(OLD), `${CHILD_ENV} still names ${OLD}`);
  const homeLines = childAfter.split("\n").filter((l) => /^\s*"src\/backend\/core\/home\/[^"]*",?\s*$/.test(l));
  const lease = homeLines.filter((l) => l.includes("/lease.ts")).length;
  const record = homeLines.filter((l) => l.includes("/record.ts")).length;
  assert(lease === 3 && record === 3 && homeLines.length === 6, `${CHILD_ENV} home usedBy entries: ${JSON.stringify(homeLines)}`);
  console.log(`${HOME_TESTS.length} harness home tests and ${CHILD_ENV} changed only in import paths and home file lists`);
}

function modeShape() {
  const status = git(["diff", "--name-status", BASE, TIP]).trim().split("\n").filter(Boolean);
  const featureFiles = (p) => p.startsWith(FEATURE + "/");
  const addedExpected = Object.keys(LAYOUT)
    .filter((f) => f !== "index.ts")
    .map((f) => `${DIR}/${f}`)
    .sort();
  const added = status.filter((l) => l.startsWith("A")).map((l) => l.split("\t")[1]).filter((p) => !featureFiles(p)).sort();
  const deleted = status.filter((l) => l.startsWith("D")).map((l) => l.split("\t")[1]).sort();
  assert(JSON.stringify(added) === JSON.stringify(addedExpected), `added files: ${JSON.stringify(added)}`);
  assert(JSON.stringify(deleted) === JSON.stringify([OLD]), `deleted files: ${JSON.stringify(deleted)}`);
  const testFiles = new Set([...HOME_TESTS, CHILD_ENV]);
  const ALLOWED_LINES = /^(import\b|\}?\s*from\s+["']|export\b|type\s+[A-Za-z_]|[A-Za-z_][\w]*(\s+as\s+[A-Za-z_][\w]*)?,?$|\}\s*;?$|\s*type\s+[A-Za-z_])/;
  const splitFiles = new Set([...addedExpected, OLD, `${DIR}/index.ts`]);
  for (const line of status) {
    const [kind, file] = line.split("\t");
    if (kind === "A" || kind === "D") continue;
    if (splitFiles.has(file) || testFiles.has(file) || featureFiles(file)) continue;
    if (file === "eslint.max-lines.js") {
      const diff = git(["diff", "-U0", BASE, TIP, "--", file]);
      for (const l of diff.split("\n")) {
        if (!/^[+-]/.test(l) || /^(\+\+\+|---)/.test(l)) continue;
        assert(l.startsWith("-") && /^\s*"[^"]+",\s*$/.test(l.slice(1)), `unexpected change in ${file}: ${l}`);
      }
      continue;
    }
    if (file === "PARITY.md") {
      const diff = git(["diff", "-U0", BASE, TIP, "--", file]);
      const changed = diff.split("\n").filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---)/.test(l));
      assert(changed.length <= 2 && changed.every((l) => l.includes("home/")), `unexpected change in ${file}`);
      continue;
    }
    const diff = git(["diff", "-U0", BASE, TIP, "--", file]);
    for (const l of diff.split("\n")) {
      if (!/^[+-]/.test(l) || /^(\+\+\+|---)/.test(l)) continue;
      const body = l.slice(1).trim();
      assert(body === "" || ALLOWED_LINES.test(body), `non-import change in ${file}: ${l}`);
    }
  }
  console.log("diff shape is imports, LONG_FILES, PARITY and the split files only");
}

function modeCycles() {
  const files = Object.keys(LAYOUT).filter((f) => f !== "index.ts");
  const graph = {};
  for (const f of files) {
    const text = fs.readFileSync(path.join(ROOT, DIR, f), "utf8");
    const edges = new Set();
    for (const m of text.matchAll(/^(?:import|export)\s+(?!type\b)[\s\S]*?from\s+["']\.\/([^"']+)["']/gm)) {
      const target = m[1].endsWith(".ts") ? m[1] : `${m[1]}.ts`;
      if (files.includes(target)) edges.add(target);
    }
    graph[f] = [...edges];
    if (f !== "types.ts") {
      for (const m of text.matchAll(/^import\s+\{([^}]*)\}\s+from\s+["']\.\/(interfaces|types)["']/gm)) {
        assert(false, `${DIR}/${f} imports types of ./${m[2]} without import type`);
      }
    }
  }
  const state = {};
  const stack = [];
  const visit = (n) => {
    if (state[n] === 2) return;
    assert(state[n] !== 1, `runtime import cycle: ${[...stack, n].join(" -> ")}`);
    state[n] = 1;
    stack.push(n);
    for (const e of graph[n] || []) visit(e);
    stack.pop();
    state[n] = 2;
  };
  for (const f of files) visit(f);
  console.log("no runtime import cycle in home/; type-only modules use import type");
}

const modes = {
  exports: modeExports,
  lines: modeLines,
  moved: modeMoved,
  layout: modeLayout,
  tests: modeTests,
  shape: modeShape,
  cycles: modeCycles,
};

const mode = process.argv[2];
assert(modes[mode], `unknown mode: ${mode}`);
modes[mode]();
