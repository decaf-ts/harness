#!/usr/bin/env node
/**
 * Proof helper for the lot 1 split of `split-long-files`.
 * Each mode exits 0 when the claim holds and prints what failed otherwise.
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = process.cwd();
const FEATURE = "workdocs/ai/specs/features/split-long-files";
const BASE = process.argv[3] || "7ddb08a24";
const TIP = process.argv[4] || "HEAD";
const ts = require(path.join(ROOT, "node_modules", "typescript"));

const PROJECTIONS_OLD = "src/shared/session/projections.ts";
const CHECKS_OLD = "src/backend/core/task/checks/TaskChecksService.ts";
const QUERY_OLD = "src/backend/core/session/SessionQueryService.ts";

const PROJECTIONS_DIR = "src/shared/session/projections";
const CHECKS_DIR = "src/backend/core/task/checks";
const QUERY_DIR = "src/backend/core/session/query";

const LAYOUT = {
  [PROJECTIONS_OLD]: {
    "constants.ts": [
      "CHARS_PER_TOKEN",
      "BLOCK_OVERHEAD",
      "ROLE_OVERHEAD",
      "DEFAULT_CONTEXT_WINDOW",
    ],
    "types.ts": [
      "TokenMeasurementBaseline",
      "TurnPanelEntry",
      "SessionTurnStatus",
      "SessionCommandStatus",
    ],
    "interfaces.ts": [
      "TokenUsageBuckets",
      "TokenUsageProjection",
      "TokenSurfaceNode",
      "TokenMeasurement",
      "ContextPressureProjection",
      "SessionPressureProjection",
      "ToolSchemaLike",
      "TokenMeterRequestHeader",
      "ProjectSessionOptions",
      "SessionStatsProjection",
      "SessionTurnError",
      "SessionTurnProjection",
      "SessionCommandProjection",
    ],
    "helpers.ts": ["toFiniteNumber", "toPositiveInteger", "asUsage"],
    "tokens.ts": [
      "MODEL_CONTEXT_WINDOWS",
      "eventTurnId",
      "UsageSample",
      "AnchoredUsage",
      "usageTokens",
      "pressureFromUsage",
      "zeroUsageProjection",
      "bucketize",
      "addUsageProjection",
      "estimateBlock",
      "estimateStringContent",
      "estimateBlockContent",
      "estimateContent",
      "estimateSystemMessage",
      "estimateMessage",
      "estimateToolsTokens",
      "resolveContextWindow",
      "configureContextWindow",
      "canonicalHeaderKey",
      "SessionProjectionFold",
      "projectSessionEvents",
    ],
    "stats.ts": [
      "asFiniteDuration",
      "stepKeyOf",
      "callIdOf",
      "SessionStatsFold",
      "projectSessionStats",
      "rebuildSessionProjections",
    ],
    "turns.ts": [
      "MutableTurn",
      "formatTurnDuration",
      "emptyTurnUsage",
      "addUsageBuckets",
      "sectionProducer",
      "textOfContent",
      "turnEndError",
      "projectSessionTurns",
    ],
    "commands.ts": ["MutableSessionCommand", "projectSessionCommands"],
  },
  [CHECKS_OLD]: {
    "constants.ts": [
      "CHECKS_FOLDER",
      "CHECKS_FILE",
      "MAX_FILE_BYTES",
      "DEFAULT_SETUP_MINUTES",
      "CACHE_FOLDER",
      "MAX_LOG_CHARS",
      "KEEP_RUNS",
      "RUN_PAGE_LIMIT",
    ],
    "types.ts": ["ChecksSource"],
    "interfaces.ts": [
      "ChecksView",
      "CheckResult",
      "CheckRunView",
      "CheckOutcome",
      "ActiveRun",
      "ChecksFileRead",
    ],
    "helpers.ts": [
      "messageOf",
      "isTimeout",
      "isCancelled",
      "errorOutput",
      "combineOutput",
      "printedOutput",
      "keptLog",
      "tailOf",
      "bashAvailable",
      "pageNumber",
      "runView",
    ],
    "TaskChecksService.ts": ["TaskChecksService"],
  },
  [QUERY_OLD]: {
    "constants.ts": ["DEFAULT_READ_WINDOW_MAX"],
    "types.ts": [
      "SessionEventSurface",
      "SessionResultFilter",
      "SessionEventResultFilter",
    ],
    "interfaces.ts": [
      "SessionResultRange",
      "SessionRecord",
      "SessionEventRecord",
      "SessionEventSearchDocument",
      "SessionReadResult",
      "SessionEventReadRequest",
      "SessionEventWindow",
      "SessionEventTraceLink",
      "SessionEventTrace",
      "SessionToolCallTrace",
      "SessionStepTrace",
      "SessionTurnTrace",
      "SessionLogTrace",
      "SessionEventSearchRequest",
      "SessionQueryConfig",
      "SessionQueryDependencies",
      "SessionProjectionSnapshot",
    ],
    "SessionSearchIndex.ts": ["tokenize", "SessionSearchIndex", "countTokenHits"],
    "helpers.ts": [
      "toEpoch",
      "validateRange",
      "matchesRange",
      "invalidFilter",
      "compileSessionTextFilter",
      "contentText",
      "stringifyValue",
      "joinText",
      "turnIdOf",
      "stepIdOf",
      "callIdOf",
      "callNameOf",
      "extractSessionEventText",
      "reasonText",
      "surfaceOf",
      "buildSessionEventRecords",
      "buildSessionEventSearchDocuments",
      "filterSessionRecords",
      "filterSessionEventDocuments",
      "sessionPredicate",
      "eventPredicate",
      "assertStringValues",
      "unknownFilter",
      "asSeqList",
      "toEventRecord",
      "latestStep",
      "collectOrphanSteps",
    ],
    "SessionQueryService.ts": ["SessionQueryService"],
  },
};

const FOLDERS = {
  [PROJECTIONS_OLD]: PROJECTIONS_DIR,
  [CHECKS_OLD]: CHECKS_DIR,
  [QUERY_OLD]: QUERY_DIR,
};

function targetPath(old, file) {
  if (old === QUERY_OLD && file === "SessionQueryService.ts") return old;
  return `${FOLDERS[old]}/${file}`;
}

function newFiles() {
  const out = [];
  for (const old of Object.keys(LAYOUT)) {
    for (const file of Object.keys(LAYOUT[old])) {
      out.push(targetPath(old, file));
    }
  }
  return out;
}

function assert(cond, message) {
  if (!cond) {
    console.error(message);
    process.exit(1);
  }
}

function childRun(args) {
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
  sf.forEachChild((n) => {
    if (n.kind === ts.SyntaxKind.EndOfFileToken) return;
    statements.push(n);
    let name = null;
    if (ts.isVariableStatement(n)) {
      for (const d of n.declarationList.declarations) {
        if (ts.isIdentifier(d.name)) name = d.name.text;
      }
    } else if (
      (ts.isFunctionDeclaration(n) ||
        ts.isClassDeclaration(n) ||
        ts.isInterfaceDeclaration(n) ||
        ts.isTypeAliasDeclaration(n)) &&
      n.name
    ) {
      name = n.name.text;
    }
    if (!name) return;
    const ranges = ts.getLeadingCommentRanges(text, n.getFullStart()) || [];
    const start = ranges.length ? ranges[0].pos : n.getStart(sf);
    const exported = Boolean(
      n.modifiers &&
        n.modifiers.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    );
    nodes.set(name, { text: text.slice(start, n.getEnd()), exported });
  });
  return { sf, names: [...nodes.keys()], nodes, statements };
}

function sideEffectImports(file, text) {
  const sf = parse(file, text);
  const out = [];
  sf.forEachChild((n) => {
    if (
      ts.isImportDeclaration(n) &&
      !n.importClause &&
      ts.isStringLiteral(n.moduleSpecifier)
    ) {
      out.push(n.moduleSpecifier.text);
    }
  });
  return out.sort();
}

function namedImportsByTarget(files) {
  const map = new Map();
  for (const file of files) {
    const text = fs.readFileSync(path.join(ROOT, file), "utf8");
    const sf = parse(file, text);
    sf.forEachChild((n) => {
      if (
        !ts.isImportDeclaration(n) ||
        !n.importClause ||
        !ts.isStringLiteral(n.moduleSpecifier) ||
        !n.moduleSpecifier.text.startsWith(".")
      ) {
        return;
      }
      let target = path.posix.normalize(
        path.posix.join(path.posix.dirname(file), n.moduleSpecifier.text)
      );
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

function tokenStream(text) {
  const sc = ts.createScanner(
    ts.ScriptTarget.ES2022,
    false,
    ts.LanguageVariant.Standard,
    text
  );
  const out = [];
  let t;
  let seenCode = false;
  while ((t = sc.scan()) !== ts.SyntaxKind.EndOfFileToken) {
    if (
      t === ts.SyntaxKind.WhitespaceTrivia ||
      t === ts.SyntaxKind.NewLineTrivia
    ) {
      continue;
    }
    if (
      t === ts.SyntaxKind.SingleLineCommentTrivia ||
      t === ts.SyntaxKind.MultiLineCommentTrivia
    ) {
      out.push(`C:${sc.getTokenText().replace(/\r\n/g, "\n")}`);
      continue;
    }
    if (!seenCode && t === ts.SyntaxKind.ExportKeyword) continue;
    seenCode = true;
    out.push(`${t}:${sc.getTokenText()}`);
  }
  return out.join("|");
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
  const sharedRoot = path.join(ROOT, "src/shared") + path.sep;
  const cache = new Map();
  const readBase = (fileName) => {
    const resolved = path.resolve(fileName);
    if (base === "HEAD") return undefined;
    if (!resolved.startsWith(sharedRoot)) return undefined;
    const rel = path.relative(ROOT, resolved).split(path.sep).join("/");
    if (!cache.has(rel)) {
      const content = showAt(base, rel);
      cache.set(rel, content === undefined ? null : content);
    }
    const content = cache.get(rel);
    return content === null || content === undefined ? undefined : content;
  };
  host.readFile = (f) => readBase(f) ?? originalRead(f);
  host.fileExists = (f) =>
    readBase(f) !== undefined ? true : originalExists(f);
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
  const got = exportsAt("HEAD", "src/shared/index.ts");
  const expected = exportsAt(BASE, "src/shared/index.ts");
  assert(
    expected.length > 0,
    `could not compute exports at ${BASE}`
  );
  const missing = expected.filter((n) => !got.includes(n));
  const extra = got.filter((n) => !expected.includes(n));
  assert(
    missing.length === 0 && extra.length === 0,
    `shared exports differ from ${BASE}: missing ${JSON.stringify(missing)} extra ${JSON.stringify(extra)}`
  );
  const privateHelpers = ["asUsage", "toFiniteNumber", "toPositiveInteger"].filter(
    (n) => got.includes(n)
  );
  assert(
    privateHelpers.length === 0,
    `private helpers exported from src/shared/index.ts: ${privateHelpers.join(", ")}`
  );
  console.log(
    `shared exports equal to ${BASE} (${got.length} names), 3 helpers absent`
  );
}

function modeLines() {
  const files = newFiles();
  assert(files.length === 19, `expected 19 files of lot 1, listed ${files.length}`);
  for (const file of files) {
    const full = path.join(ROOT, file);
    assert(fs.existsSync(full), `missing ${file}`);
    const text = fs.readFileSync(full, "utf8");
    const count = text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
    assert(count <= 1500, `${file} has ${count} lines`);
  }
  console.log(`19 files of lot 1 (17 new, 2 class files), each at most 1500 lines`);
}

function modeLayout() {
  for (const old of Object.keys(LAYOUT)) {
    if (old === PROJECTIONS_OLD) {
      assert(!fs.existsSync(path.join(ROOT, old)), `old file still exists: ${old}`);
    } else {
      assert(fs.existsSync(path.join(ROOT, old)), `class file missing: ${old}`);
    }
    const dir = FOLDERS[old];
    assert(
      !fs.existsSync(path.join(ROOT, dir, "index.ts")),
      `index.ts found in ${dir}`
    );
    const oldStatements = sideEffectImports(old, showAt(BASE, old));
    const newStatements = [];
    for (const [file, names] of Object.entries(LAYOUT[old])) {
      const full = targetPath(old, file);
      const text = fs.readFileSync(path.join(ROOT, full), "utf8");
      const decls = topLevelDecls(full, text);
      for (const n of decls.statements) {
        assert(
          ts.isImportDeclaration(n) || DECLARATION_KINDS.has(n.kind),
          `${full} has a top-level statement of an unexpected kind: ${ts.SyntaxKind[n.kind]}`
        );
      }
      newStatements.push(...sideEffectImports(full, text));
      for (const name of names) {
        assert(decls.nodes.has(name), `${name} is not declared in ${full}`);
      }
      assert(
        decls.names.length === names.length,
        `${full} declares ${decls.names.length} names, expected ${names.length}: ${decls.names.filter((n) => !names.includes(n)).join(", ")}`
      );
      assert(
        !/^export\s+\*|^export\s+\{[^}]*\}\s+from/m.test(text),
        `${full} re-exports another file`
      );
    }
    assert(
      JSON.stringify(newStatements.sort()) === JSON.stringify(oldStatements),
      `${old}: side-effect imports changed (${JSON.stringify(oldStatements)} -> ${JSON.stringify(newStatements.sort())})`
    );
  }
  const index = fs.readFileSync(path.join(ROOT, "src/shared/index.ts"), "utf8");
  for (const file of ["constants", "types", "interfaces", "tokens", "stats", "turns", "commands"]) {
    assert(
      index.includes(`from "./session/projections/${file}";`),
      `src/shared/index.ts does not export ./session/projections/${file}`
    );
  }
  assert(
    !index.includes("session/projections/helpers"),
    "src/shared/index.ts exports the private helpers"
  );
  console.log("layout matches the plan; no index.ts or re-export file added");
}

function modeMoved() {
  const importsByTarget = namedImportsByTarget(newFiles());
  let matched = 0;
  for (const old of Object.keys(LAYOUT)) {
    const decls = new Map();
    for (const file of Object.keys(LAYOUT[old])) {
      const target = targetPath(old, file);
      const text = fs.readFileSync(path.join(ROOT, target), "utf8");
      const parsed = topLevelDecls(target, text);
      for (const name of parsed.names) {
        assert(!decls.has(name), `declaration ${name} appears in more than one file of ${old}`);
        decls.set(name, {
          text: parsed.nodes.get(name).text,
          exported: parsed.nodes.get(name).exported,
          file: target,
        });
      }
    }
    const oldText = showAt(BASE, old);
    const parsed = topLevelDecls(old, oldText);
    const oldExported = new Map();
    for (const name of parsed.names) {
      const next = decls.get(name);
      assert(next, `moved declaration ${name} of ${old} is missing`);
      const before = tokenStream(parsed.nodes.get(name).text);
      const after = tokenStream(next.text);
      assert(
        before === after,
        `body or comments of ${name} changed; first difference at token ${firstDiff(before, after)}`
      );
      oldExported.set(name, parsed.nodes.get(name).exported);
      if (parsed.nodes.get(name).exported) {
        assert(next.exported, `moved declaration ${name} lost its export`);
      } else if (next.exported) {
        const imported = importsByTarget.get(next.file);
        assert(
          imported && imported.has(name),
          `${name} became exported in ${next.file} without another file importing it`
        );
      }
      matched += 1;
    }
    assert(
      decls.size === parsed.names.length,
      `${old}: ${decls.size} target declarations vs ${parsed.names.length} old`
    );
  }
  console.log(`${matched} moved declarations have the same body, comments and export status`);
}

function firstDiff(a, b) {
  const x = a.split("|");
  const y = b.split("|");
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] !== y[i]) return `${i}: ${x[i]} != ${y[i]}`;
  }
  return "?";
}

const EXPECTED_TEST_CHANGES = [
  "tests/integration/core/agent-stop-round-two.test.ts",
  "tests/integration/core/session/session-query-integration.test.ts",
  "tests/integration/core/task/pull-request-support.ts",
  "tests/integration/core/task/task-checks-flow.test.ts",
  "tests/unit/core/agent/context-window.test.ts",
  "tests/unit/core/agent/turn-activity.test.ts",
  "tests/unit/core/llm/usage-tokens.test.ts",
  "tests/unit/core/session/command-projection.test.ts",
  "tests/unit/core/session/projection-stats.test.ts",
  "tests/unit/core/session/projection-turns.test.ts",
  "tests/unit/core/session/projections.test.ts",
  "tests/unit/core/session/session-query.test.ts",
];
const BOUNDARY_TEST = "tests/unit/structure/import-boundaries.test.ts";

function stripImports(text) {
  return text
    .replace(/^import\s+(?:type\s+)?[\s\S]*?from\s+["'][^"']+["'];?[ \t]*\r?\n/gm, "")
    .replace(/^import\s+["'][^"']+["'];?[ \t]*\r?\n/gm, "");
}

function countCases(text) {
  return (
    text.match(/\b(?:it|test|describe|itReportsOnFailure)(?:\.\w+)?\s*\(/g) || []
  ).length;
}

function modeTests() {
  const changed = childRun(["diff", "--name-only", BASE, TIP, "--", "tests"])
    .trim()
    .split("\n")
    .filter(Boolean)
    .sort();
  const allowed = [...EXPECTED_TEST_CHANGES, BOUNDARY_TEST].sort();
  assert(
    JSON.stringify(changed) === JSON.stringify(allowed),
    `changed test files: ${JSON.stringify(changed)}`
  );
  for (const file of EXPECTED_TEST_CHANGES) {
    const before = childRun(["show", `${BASE}:${file}`]);
    const after = fs.readFileSync(path.join(ROOT, file), "utf8");
    assert(
      stripImports(before) === stripImports(after),
      `${file} changed outside its imports`
    );
    assert(
      countCases(before) === countCases(after),
      `${file} changed its number of cases`
    );
  }
  const boundaryDiff = childRun(["diff", "-U0", BASE, TIP, "--", BOUNDARY_TEST]);
  for (const line of boundaryDiff.split("\n")) {
    if (line.startsWith("---") || line.startsWith("+++") || line.startsWith("@@")) continue;
    assert(
      !line.startsWith("-"),
      `${BOUNDARY_TEST} removed a line: ${line}`
    );
  }
  console.log(
    `${EXPECTED_TEST_CHANGES.length} test files changed only in imports; ${BOUNDARY_TEST} only added cases`
  );
}

const ALLOWED_DOC_CHANGES = new Set([
  "workdocs/architecture.md",
  "workdocs/ai/specs/STATE.md",
]);

const ALLOWED_LINES =
  /^(import\b|\}?\s*from\s+["']|type\s+[A-Za-z_]|[A-Za-z_][\w]*(\s+as\s+[A-Za-z_][\w]*)?,?$|\}\s*;?$)/;

function modeShape() {
  const status = childRun(["diff", "--name-status", BASE, TIP])
    .trim()
    .split("\n")
    .filter(Boolean);
  const deleted = status
    .filter((l) => l.startsWith("D"))
    .map((l) => l.split("\t")[1]);
  assert(
    JSON.stringify(deleted) === JSON.stringify([PROJECTIONS_OLD]),
    `deleted files: ${JSON.stringify(deleted)}`
  );
  const added = new Set(newFiles());
  const splitKept = new Set([CHECKS_OLD, QUERY_OLD]);
  const testFiles = new Set([...EXPECTED_TEST_CHANGES, BOUNDARY_TEST]);
  const featureFiles = (p) => p.startsWith(FEATURE + "/");
  for (const line of status) {
    const [kind, file] = line.split("\t");
    if (kind === "D" || kind === "A") continue;
    if (added.has(file) || splitKept.has(file) || testFiles.has(file) || featureFiles(file)) continue;
    if (ALLOWED_DOC_CHANGES.has(file)) continue;
    if (file === "eslint.max-lines.js" || file === "eslint.config.js" || file === "PARITY.md") continue;
    if (file === "src/shared/index.ts") {
      const diff = childRun(["diff", "-U0", BASE, TIP, "--", file]);
      for (const l of diff.split("\n")) {
        if (!/^[+-]/.test(l) || /^(\+\+\+|---)/.test(l)) continue;
        const body = l.slice(1).trim();
        assert(
          body === "" || /^export\b/.test(body),
          `unexpected change in ${file}: ${l}`
        );
      }
      continue;
    }
    const diff = childRun(["diff", "-U0", BASE, TIP, "--", file]);
    for (const l of diff.split("\n")) {
      if (!/^[+-]/.test(l) || /^(\+\+\+|---)/.test(l)) continue;
      const body = l.slice(1).trim();
      assert(
        body === "" || ALLOWED_LINES.test(body),
        `non-import change in ${file}: ${l}`
      );
    }
  }
  const addedExpected = status
    .filter((l) => l.startsWith("A"))
    .map((l) => l.split("\t")[1])
    .filter((p) => !featureFiles(p));
  for (const file of addedExpected) {
    assert(added.has(file), `unexpected added file: ${file}`);
  }
  console.log("diff shape is imports, exports, LONG_FILES, docs and split files only");
}

const modes = {
  exports: modeExports,
  lines: modeLines,
  layout: modeLayout,
  moved: modeMoved,
  tests: modeTests,
  shape: modeShape,
};

const mode = process.argv[2];
assert(modes[mode], `unknown mode: ${mode}`);
modes[mode]();
