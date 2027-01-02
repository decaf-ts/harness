#!/usr/bin/env node
/**
 * Proof helper for round A of the split of `split-long-files`:
 * `plugins/gen-ui/src/ui/helpers/types.ts`, `WorkflowTriggerService.ts` and
 * `plugins/gen-ui/src/shared/genui/guard.ts`.
 * Exit 0 when the claim holds, prints what failed otherwise.
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = process.cwd();
const FEATURE = "workdocs/ai/specs/features/split-long-files";
const BASE = process.argv[3] || "4adee4562";
const ts = require(path.join(ROOT, "node_modules", "typescript"));

const TYPES_OLD = "plugins/gen-ui/src/ui/helpers/types.ts";
const TYPES_DIR = "plugins/gen-ui/src/ui/helpers/types";
const WORKFLOW_OLD = "src/backend/core/workflow/WorkflowTriggerService.ts";
const TRIGGER_DIR = "src/backend/core/workflow/trigger-service";
const GUARD_OLD = "plugins/gen-ui/src/shared/genui/guard.ts";
const GUARD_DIR = "plugins/gen-ui/src/shared/genui/guard";

const TYPES_FILES = {
  "constants.ts": ["WHEN_OPS"],
  "spec.ts": ["GenuiWhenOp", "GenuiWhen", "GenuiLayoutHints", "GenuiComputedFormat", "GenuiComputed", "GenuiComputedRef", "GenuiComputedCell", "GenuiSpec"],
  "content.ts": ["GenuiText", "GenuiEntityMetadata", "GenuiEntityAction", "GenuiEntityCard", "GenuiPopover", "GenuiLink", "GenuiImageGroupItem", "GenuiImageGroup", "GenuiImage", "GenuiAudio", "GenuiVideo", "GenuiBadge", "GenuiHero", "GenuiIcon", "GenuiCallout", "GenuiCode", "GenuiCopy", "GenuiDivider", "GenuiAvatar", "GenuiSpacer", "GenuiArrow"],
  "inputs.ts": ["GenuiEditor", "GenuiButton", "GenuiInput", "GenuiSelect", "GenuiDatePicker", "GenuiSegmentedControl", "GenuiCheckbox", "GenuiChoiceItem", "GenuiChoices", "GenuiRadio", "GenuiSubmit", "GenuiSwitch", "GenuiSlider", "GenuiTextarea", "GenuiQuizOption", "GenuiQuiz"],
  "layout.ts": ["GenuiBlockCell", "GenuiBlocksRow", "GenuiBlocks", "GenuiRow", "GenuiCol", "GenuiGrid", "GenuiCard", "GenuiList", "GenuiTab", "GenuiTabs", "GenuiStep", "GenuiSteps", "GenuiAccordionItem", "GenuiAccordion", "GenuiCarousel", "GenuiComparePanel", "GenuiCompare", "GenuiBreadcrumb"],
  "data.ts": ["TableCellType", "GenuiTableCell", "GenuiTable", "GenuiChartDatum", "GenuiChartSeries", "GenuiChart", "GenuiPlotSeries", "GenuiPlot", "GenuiProgress", "GenuiKeyValue", "GenuiDiff", "GenuiJson", "GenuiTimelineItem", "GenuiTimeline", "GenuiFileTreeNode", "GenuiFileTree", "GenuiStat", "GenuiEChart"],
  "diagrams.ts": ["GenuiDiagramNode", "GenuiDiagramEdge", "GenuiDiagramTheme", "GenuiDiagramZone", "GenuiDiagram", "GenuiMesh", "GenuiScene3D", "GenuiMermaid", "GenuiSvg", "GenuiVisual", "GenuiMapLocation", "GenuiMapRoute", "GenuiMap"],
  "schedule.ts": ["GenuiScheduleView", "GenuiBlockTone", "GenuiScheduleRange", "GenuiScheduleEvent", "GenuiScheduleGroup", "GenuiScheduleRow", "GenuiSchedule", "GenuiGanttEvent", "GenuiGanttGroup", "GenuiGanttRow", "GenuiGantt"],
  "social.ts": ["GenuiLinkedInDevice", "GenuiSocialAuthor", "GenuiXQuote", "GenuiXPostItem", "GenuiXPost", "GenuiLinkedInPost"],
  "node.ts": ["GenuiNode"],
};

const TRIGGER_FILES = {
  "constants.ts": ["DEFAULT_AT_ONCE", "DEFAULT_PER_HOUR", "EVENT_TEXT_MAX", "EVENT_DATA_MAX", "EVENT_RETENTION_MS", "HOUR_MS", "WAITING_RUNS_MAX", "EVENT_PAGE_LIMIT", "EVENT_PAGE_MAX", "DATA_KEY", "FORBIDDEN_KEYS", "NESTED_KEYS", "INPUT_HEADER"],
  "interfaces.ts": ["WorkflowTriggerDependencies", "WorkflowTriggerSetInput", "WorkflowTriggerSetOrder"],
  "helpers.ts": ["triggerEventId", "scheduleRowId", "timingDiffers", "cleanValue", "cleanRecord", "cleanData", "eventVariables", "eventInput", "pageNumber"],
  [WORKFLOW_OLD]: ["WorkflowTriggerService"],
};

const GUARD_FILES = {
  "constants.ts": ["GENUI_NODE_TYPES", "PROGRESS_VALUE_ERROR"],
  "interfaces.ts": ["GenuiValidation", "RepairCtx", "GenuiValidationOptions", "GenuiProcessResult"],
  "fields.ts": ["fieldKindMatches", "fieldKindLabel", "hasFieldError", "validateSchemaFieldKinds", "validateRecordSchema", "validateNestedRecordSchemas", "hasDerivableTableColumns", "validateRegistryFields"],
  "echart.ts": ["ECHART_HTML_DANGER_RE", "EChartSanitizeBudget", "sanitizeEChartOption"],
  "repair-computed.ts": ["repairComputedFields", "isValidComputedLocale", "repairComputedRef"],
  "repair-parts.ts": ["repairSocialAuthor", "repairSocialImages", "jsonValueTooDeep", "repairOptionIndex", "repairStrings", "repairChartData", "repairSeries", "repairPlotSeries", "repairSteps", "repairPairs", "repairDiffs", "repairMeshes", "tuple3", "grid4", "repairDiagramNodes", "repairDiagramEdges", "repairDiagramTheme", "repairDiagramZones", "repairDiagram", "repairTimeline", "repairTree", "walkTree", "repairQuizOptions"],
  "repair-node.ts": ["repairItems", "paletteValues", "sparkValues", "repairNode", "repairWhen", "repairNodeFields", "repairListItems", "isRepairableListItem", "repairTabs", "repairAccordion", "repairCanonicalGenuiSpec", "repairGenuiSpec"],
  "count.ts": ["countGenuiNodes", "visitDeclaredGenuiNodes", "countDeclaredGenuiNodes", "countRenderedNativeGenuiNodes", "validateGenuiChartSemantics"],
  "validate-node.ts": ["Walker", "validateComputedReferences", "validateChartData", "validateChartSeries", "validateChartNode", "validateTableRows", "validateDatePicker", "validateNode"],
  "validate.ts": ["deferPanelReferences", "validateWhenDependencyCycles", "validateCanonicalGenuiSpec", "validateGenuiSpec"],
  "process.ts": ["processGenuiSpec", "isIntentionalBudgetCut", "isRenderableProcess", "DECLARED_NODE_PATH_RE", "errorNodePath", "NodeSlot", "nodeSlotAt", "cloneJsonValue", "heldProgress", "heldProgressErrors", "partialRepairGenuiSpec"],
};

const SPLITS = [
  { old: TYPES_OLD, dir: TYPES_DIR, layout: TYPES_FILES, deleted: true },
  { old: WORKFLOW_OLD, dir: TRIGGER_DIR, layout: TRIGGER_FILES, deleted: false },
  { old: GUARD_OLD, dir: GUARD_DIR, layout: GUARD_FILES, deleted: true },
];

const entryPath = (split, file) => (split.old === WORKFLOW_OLD && file === WORKFLOW_OLD ? WORKFLOW_OLD : `${split.dir}/${file}`);

function assert(cond, message) {
  if (!cond) {
    console.error(message);
    process.exit(1);
  }
}

function git(args, opts = {}) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", ...opts });
}

function showAt(base, file) {
  try {
    return git(["show", `${base}:${file}`], { stdio: ["ignore", "pipe", "ignore"] });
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
      for (const d of n.declarationList.declarations) if (ts.isIdentifier(d.name)) name = d.name.text;
    } else if ((ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n) || ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n)) && n.name) {
      name = n.name.text;
    }
    if (!name) return;
    const ranges = ts.getLeadingCommentRanges(text, n.getFullStart()) || [];
    const start = ranges.length ? ranges[0].pos : n.getStart(sf);
    const exported = Boolean(n.modifiers && n.modifiers.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
    nodes.set(name, { text: text.slice(start, n.getEnd()), exported });
  });
  return { sf, names: [...nodes.keys()], nodes, statements };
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
      if (bindings && ts.isNamedImports(bindings)) for (const el of bindings.elements) names.add(el.name.text);
    });
  }
  return map;
}

function compilerOptions() {
  return { module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, target: ts.ScriptTarget.ES2022, skipLibCheck: true };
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
  return checker.getExportsOfModule(checker.getSymbolAtLocation(sf)).map((e) => e.getName()).sort();
}

const PUBLIC_ENTRIES = [
  "plugins/gen-ui/src/ui/public-api.ts",
  "plugins/gen-ui/src/shared/index.ts",
  "src/backend/core/workflow/index.ts",
];

function modeExports() {
  for (const entry of PUBLIC_ENTRIES) {
    const got = exportsAt("HEAD", entry);
    const expected = exportsAt(BASE, entry);
    assert(expected.length > 0, `could not compute exports of ${entry} at ${BASE}`);
    const missing = expected.filter((n) => !got.includes(n));
    const extra = got.filter((n) => !expected.includes(n));
    assert(missing.length === 0 && extra.length === 0, `${entry} exports differ from ${BASE}: missing ${JSON.stringify(missing)} extra ${JSON.stringify(extra)}`);
  }
  const shared = exportsAt("HEAD", "plugins/gen-ui/src/shared/index.ts");
  for (const helper of ["PROGRESS_VALUE_ERROR", "RepairCtx", "GenuiValidationOptions", "repairItems", "repairNode", "sanitizeEChartOption", "visitDeclaredGenuiNodes"]) {
    assert(!shared.includes(helper), `gen-ui shared entry exports helper ${helper}`);
  }
  const workflow = exportsAt("HEAD", "src/backend/core/workflow/index.ts");
  for (const helper of ["DEFAULT_AT_ONCE", "scheduleRowId", "triggerEventId", "DATA_KEY", "EVENT_RETENTION_MS"]) {
    assert(!workflow.includes(helper), `workflow/index.ts exports helper ${helper}`);
  }
  console.log(`public entries keep their names (${PUBLIC_ENTRIES.length} entries); no helper exported`);
}

function modeLines() {
  let count = 0;
  for (const split of SPLITS) {
    for (const file of Object.keys(split.layout)) {
      const full = entryPath(split, file);
      const text = fs.readFileSync(path.join(ROOT, full), "utf8");
      const lines = text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
      assert(lines <= 1500, `${full} has ${lines} lines`);
      count += 1;
    }
  }
  const maxLines = fs.readFileSync(path.join(ROOT, "eslint.max-lines.js"), "utf8");
  for (const gone of [TYPES_OLD, WORKFLOW_OLD, GUARD_OLD]) {
    assert(!maxLines.includes(JSON.stringify(gone)), `LONG_FILES still lists ${gone}`);
  }
  console.log(`${count} files of round A, each at most 1500 lines; LONG_FILES drops the 3 lines`);
}

function modeMoved() {
  for (const split of SPLITS) {
    const newFiles = Object.keys(split.layout).map((f) => entryPath(split, f));
    const importsByTarget = namedImportsByTarget(newFiles);
    const decls = new Map();
    for (const file of Object.keys(split.layout)) {
      const target = entryPath(split, file);
      const text = fs.readFileSync(path.join(ROOT, target), "utf8");
      const parsed = topLevelDecls(target, text);
      for (const name of split.layout[file]) {
        assert(parsed.nodes.has(name), `${name} is not declared in ${target}`);
        assert(!decls.has(name), `declaration ${name} appears in more than one file of ${split.old}`);
        decls.set(name, { text: parsed.nodes.get(name).text, exported: parsed.nodes.get(name).exported, file: target });
      }
      for (const n of parsed.names) {
        assert(split.layout[file].includes(n), `${target} declares unexpected name ${n}`);
      }
    }
    const oldText = showAt(BASE, split.old);
    const parsed = topLevelDecls(split.old, oldText);
    for (const name of parsed.names) {
      const next = decls.get(name);
      assert(next, `moved declaration ${name} of ${split.old} is missing`);
      const before = tokenStream(parsed.nodes.get(name).text);
      const after = tokenStream(next.text);
      assert(before === after, `body or comments of ${name} changed; first difference at token ${firstDiff(before, after)}`);
      const wasExported = parsed.nodes.get(name).exported;
      if (wasExported) assert(next.exported, `moved declaration ${name} lost its export`);
      else if (next.exported) {
        const imported = importsByTarget.get(next.file);
        assert(imported && imported.has(name), `${name} became exported in ${next.file} without another file importing it`);
      }
    }
    assert(decls.size === parsed.names.length, `${split.old}: ${decls.size} target declarations vs ${parsed.names.length} old`);
  }
  console.log("all moved declarations of the 3 files keep their body, comments and export status");
}

function modeLayout() {
  for (const split of SPLITS) {
    if (split.deleted) assert(!fs.existsSync(path.join(ROOT, split.old)), `old file still exists: ${split.old}`);
    else assert(fs.existsSync(path.join(ROOT, split.old)), `class file missing: ${split.old}`);
    assert(!fs.existsSync(path.join(ROOT, split.dir, "index.ts")), `index.ts found in ${split.dir}`);
    for (const file of Object.keys(split.layout)) {
      const full = entryPath(split, file);
      const text = fs.readFileSync(path.join(ROOT, full), "utf8");
      assert(!/^export\s+\*|^export\s+\{[^}]*\}\s+from/m.test(text), `${full} re-exports another file`);
      const decls = topLevelDecls(full, text);
      for (const n of decls.statements) {
        assert(ts.isImportDeclaration(n) || DECLARATION_KINDS.has(n.kind), `${full} has a top-level statement of an unexpected kind: ${ts.SyntaxKind[n.kind]}`);
      }
    }
  }
  const publicApi = fs.readFileSync(path.join(ROOT, "plugins/gen-ui/src/ui/public-api.ts"), "utf8");
  for (const file of Object.keys(TYPES_FILES)) {
    assert(publicApi.includes(`export * from "./helpers/types/${file.replace(/\.ts$/, "")}";`), `public-api.ts does not export helpers/types/${file}`);
  }
  assert(!publicApi.includes('"./helpers/types"'), "public-api.ts still points at the old helpers/types path");
  const shared = fs.readFileSync(path.join(ROOT, "plugins/gen-ui/src/shared/index.ts"), "utf8");
  assert(!shared.includes('"./genui/guard"'), "gen-ui shared index still points at the old guard path");
  assert(!/export \* from "\.\/genui\/guard\//.test(shared), "gen-ui shared index re-exports a whole guard file");
  for (const name of GUARD_FILES["repair-node.ts"].concat(GUARD_FILES["repair-parts.ts"], GUARD_FILES["fields.ts"])) {
    if (["GENUI_NODE_TYPES", "GenuiValidation", "GenuiProcessResult", "GenuiValidationOptions", "repairGenuiSpec", "processGenuiSpec", "partialRepairGenuiSpec", "isRenderableProcess", "isIntentionalBudgetCut", "heldProgressErrors", "countGenuiNodes", "countDeclaredGenuiNodes", "countRenderedNativeGenuiNodes", "validateGenuiChartSemantics", "validateCanonicalGenuiSpec", "validateGenuiSpec"].includes(name)) continue;
    assert(!new RegExp(`\\b${name}\\b`).test(shared), `gen-ui shared index names helper ${name}`);
  }
  const workflowIndex = fs.readFileSync(path.join(ROOT, "src/backend/core/workflow/index.ts"), "utf8");
  assert(workflowIndex.includes('export * from "./trigger-service/interfaces";'), "workflow/index.ts does not export the trigger interfaces");
  assert(!workflowIndex.includes("trigger-service/constants") && !workflowIndex.includes("trigger-service/helpers"), "workflow/index.ts exports trigger constants or helpers");
  console.log("layout matches the plan; no index.ts or re-export file added");
}

function stripImports(text) {
  return text
    .replace(/^import\s+(?:type\s+)?[\s\S]*?from\s+["'][^"']+["'];?[ \t]*\r?\n/gm, "")
    .replace(/^import\s+["'][^"']+["'];?[ \t]*\r?\n/gm, "");
}

function countCases(text) {
  return (text.match(/\b(?:it|test|describe|itReportsOnFailure)(?:\.\w+)?\s*\(/g) || []).length;
}

const EXPECTED_TEST_CHANGES = [
  "tests/unit/frontend/gen-ui/genui-contract.test.ts",
  "tests/unit/frontend/gen-ui/schedule-data.test.ts",
  "tests/unit/plugins/gen-ui/additive-kinds.test.ts",
  "tests/unit/plugins/gen-ui/chart-presets.test.ts",
  "tests/unit/plugins/gen-ui/decaf-naming.test.ts",
  "tests/unit/plugins/gen-ui/guard.test.ts",
  "tests/unit/plugins/gen-ui/security-invariants.test.ts",
  "tests/unit/plugins/gen-ui/story-sessions.test.ts",
  "tests/unit/plugins/gen-ui/visual-kind.test.ts",
];

function modeTests() {
  const changed = git(["diff", "--name-only", BASE, "HEAD", "--", "tests"]).trim().split("\n").filter(Boolean).sort();
  assert(JSON.stringify(changed) === JSON.stringify(EXPECTED_TEST_CHANGES), `changed test files: ${JSON.stringify(changed)}`);
  for (const file of EXPECTED_TEST_CHANGES) {
    const before = git(["show", `${BASE}:${file}`]);
    const after = fs.readFileSync(path.join(ROOT, file), "utf8");
    const normalize = (text) =>
      stripImports(text)
        .split("\n")
        .filter((line) => !/^\s*"plugins\/gen-ui\/src\/[^"]*",?\s*$/.test(line))
        .join("\n");
    assert(normalize(before) === normalize(after), `${file} changed outside its imports and file-path list`);
    assert(countCases(before) === countCases(after), `${file} changed its number of cases`);
  }
  console.log(`${EXPECTED_TEST_CHANGES.length} test files changed only in imports and file-path lists`);
}

const ALLOWED_DOCS = new Set(["PARITY.md"]);

function modeShape() {
  const status = git(["diff", "--name-status", BASE, "HEAD"]).trim().split("\n").filter(Boolean);
  const addedExpected = new Set();
  for (const split of SPLITS) for (const file of Object.keys(split.layout)) {
    const target = entryPath(split, file);
    if (target !== split.old) addedExpected.add(target);
  }
  const deletedExpected = [TYPES_OLD, GUARD_OLD].sort();
  const featureFiles = (p) => p.startsWith(FEATURE + "/");
  const added = status.filter((l) => l.startsWith("A")).map((l) => l.split("\t")[1]).filter((p) => !featureFiles(p)).sort();
  const deleted = status.filter((l) => l.startsWith("D")).map((l) => l.split("\t")[1]).sort();
  assert(JSON.stringify(added) === JSON.stringify([...addedExpected].sort()), `added files: ${JSON.stringify(added)}`);
  assert(JSON.stringify(deleted) === JSON.stringify(deletedExpected), `deleted files: ${JSON.stringify(deleted)}`);
  const testFiles = new Set(EXPECTED_TEST_CHANGES);
  const splitFiles = new Set([...addedExpected, WORKFLOW_OLD]);
  const ALLOWED_LINES = /^(import\b|\}?\s*from\s+["']|type\s+[A-Za-z_]|[A-Za-z_][\w]*(\s+as\s+[A-Za-z_][\w]*)?,?$|\}\s*;?$|\s*type\s+[A-Za-z_])/;
  for (const line of status) {
    const [kind, file] = line.split("\t");
    if (kind === "A" || kind === "D") continue;
    if (splitFiles.has(file) || testFiles.has(file) || featureFiles(file)) continue;
    if (ALLOWED_DOCS.has(file)) continue;
    if (file === "eslint.max-lines.js") {
      const diff = git(["diff", "-U0", BASE, "HEAD", "--", file]);
      for (const l of diff.split("\n")) {
        if (!/^[+-]/.test(l) || /^(\+\+\+|---)/.test(l)) continue;
        assert(l.startsWith("-") && /^\s*"[^"]+",\s*$/.test(l.slice(1)), `unexpected change in ${file}: ${l}`);
      }
      continue;
    }
    if (file === "plugins/gen-ui/src/ui/public-api.ts" || file === "plugins/gen-ui/src/shared/index.ts" || file === "src/backend/core/workflow/index.ts") {
      const diff = git(["diff", "-U0", BASE, "HEAD", "--", file]);
      for (const l of diff.split("\n")) {
        if (!/^[+-]/.test(l) || /^(\+\+\+|---)/.test(l)) continue;
        const body = l.slice(1).trim();
        assert(body === "" || /^export\b/.test(body) || ALLOWED_LINES.test(body), `unexpected change in ${file}: ${l}`);
      }
      continue;
    }
    const diff = git(["diff", "-U0", BASE, "HEAD", "--", file]);
    for (const l of diff.split("\n")) {
      if (!/^[+-]/.test(l) || /^(\+\+\+|---)/.test(l)) continue;
      const body = l.slice(1).trim();
      assert(body === "" || ALLOWED_LINES.test(body), `non-import change in ${file}: ${l}`);
    }
  }
  for (const file of ALLOWED_DOCS) {
    const diff = git(["diff", "-U0", BASE, "HEAD", "--", file]);
    const changed = diff.split("\n").filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---)/.test(l));
    assert(changed.length <= 2, `unexpected changes in ${file}`);
  }
  console.log("diff shape is imports, exports, LONG_FILES, PARITY and the split files only");
}

function modeQueued() {
  const queued = [
    "src/backend/core/llm/LlmService.ts",
    "plugins/core/src/ui/api/types.ts",
    "src/backend/core/home/harnessHome.ts",
  ];
  const changed = git(["diff", "--name-only", BASE, "HEAD"]).trim().split("\n").filter(Boolean);
  for (const file of queued) {
    assert(!changed.includes(file), `queued file was changed: ${file}`);
    const maxLines = fs.readFileSync(path.join(ROOT, "eslint.max-lines.js"), "utf8");
    assert(maxLines.includes(JSON.stringify(file)), `queued file left LONG_FILES: ${file}`);
  }
  console.log("queued files untouched: LlmService.ts, plugins/core/src/ui/api/types.ts, harnessHome.ts");
}

function modeCycles() {
  const valueEdges = (dir, files) => {
    const graph = {};
    for (const f of files) {
      const text = fs.readFileSync(path.join(ROOT, dir, f), "utf8");
      const edges = new Set();
      for (const m of text.matchAll(/^import\s+(?!type\b)[\s\S]*?from\s+["']\.\/([^"']+)["']/gm)) {
        const target = m[1].endsWith(".ts") ? m[1] : `${m[1]}.ts`;
        if (files.includes(target)) edges.add(target);
      }
      graph[f] = [...edges];
    }
    return graph;
  };
  for (const [dir, files] of [
    [TYPES_DIR, Object.keys(TYPES_FILES)],
    [GUARD_DIR, Object.keys(GUARD_FILES)],
    [TRIGGER_DIR, Object.keys(TRIGGER_FILES).filter((f) => f !== WORKFLOW_OLD)],
  ]) {
    const graph = valueEdges(dir, files);
    const state = {};
    const stack = [];
    const visit = (n) => {
      if (state[n] === 2) return;
      assert(state[n] !== 1, `runtime import cycle: ${[...stack, n].join(" -> ")}`);
      state[n] = 1;
      stack.push(n);
      for (const e of graph[n]) visit(e);
      stack.pop();
      state[n] = 2;
    };
    for (const f of files) visit(f);
  }
  const typesText = Object.keys(TYPES_FILES).map((f) => fs.readFileSync(path.join(ROOT, TYPES_DIR, f), "utf8")).join("\n");
  assert(!/^import\s+(?!type\b)/m.test(typesText), "helpers/types has a runtime import");
  console.log("no runtime import cycle in the new folders");
}

function modeNaming() {
  const text = fs.readFileSync(path.join(ROOT, "tests/unit/plugins/gen-ui/decaf-naming.test.ts"), "utf8");
  const files = fs.readdirSync(path.join(ROOT, GUARD_DIR)).filter((f) => f.endsWith(".ts")).sort();
  assert(files.length === 11, `guard/ has ${files.length} files`);
  for (const f of files) {
    assert(text.includes(`"${GUARD_DIR}/${f}"`), `decaf-naming.test.ts does not list ${GUARD_DIR}/${f}`);
  }
  assert(!text.includes(`"${GUARD_OLD}"`), "decaf-naming.test.ts still lists the old guard.ts");
  console.log(`decaf-naming.test.ts lists all ${files.length} files of guard/`);
}

const modes = {
  exports: modeExports,
  lines: modeLines,
  moved: modeMoved,
  layout: modeLayout,
  tests: modeTests,
  shape: modeShape,
  queued: modeQueued,
  cycles: modeCycles,
  naming: modeNaming,
};

const mode = process.argv[2];
assert(modes[mode], `unknown mode: ${mode}`);
modes[mode]();
