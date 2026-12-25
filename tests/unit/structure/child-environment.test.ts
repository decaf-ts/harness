import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import * as ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const BUILDER = "src/backend/core/tools/childEnvironment.ts";
const SKIPPED_DIRS = new Set([
  ".angular",
  ".git",
  "build",
  "coverage",
  "dist",
  "lib",
  "node_modules",
  "out",
]);

const CHILD_PROCESS = new Set(["child_process", "node:child_process"]);
const PTY_MODULE = "node-pty";

/** Calls, constructions and property uses that start or hand a process to a package runner. */
const RUNNER_NAMES = new Set([
  "createCommandSpec",
  "createCommandJob",
  "runManagedProcess",
  "createRipgrepSearch",
  "ProcessManager",
  "GitService",
  "RipgrepSearch",
]);

const SPAWN_NAMES = new Set([
  "spawn",
  "spawnSync",
  "execFile",
  "execFileSync",
  "exec",
  "execSync",
]);

/** Calls that take an options object whose `env` is the environment of a started process. */
const ENV_CALL_NAMES = new Set([
  "createCommandSpec",
  "createCommandJob",
  "runManagedProcess",
]);

/**
 * The accepted exceptions to the one child process environment: files that
 * start a process without `childEnvironment()`, each with the reason it may.
 * A fixed command of the harness itself, or a process whose environment is
 * built by a rule of its own, is accepted; anything else must go through the
 * builder. A known leak names its bug file in `workdocs/ai/artifacts/`.
 */
const ACCEPTED: Readonly<Record<string, string>> = {
  "src/backend/acp/client.ts":
    "configured ACP transport (this harness runtime or an external ACP agent), a fixed command of the harness, not a model command",
  "src/backend/sdk/client.ts":
    "configured SDK transport of a child harness runtime, a fixed command of the harness, not a model command",
  "src/backend/plugins/PluginLoaderService.ts":
    "npm install/update/remove of a plugin, a fixed toolchain command run on an approved plugin action that needs the user's registry login",
  "src/backend/plugins/builtin/base.bundle.ts":
    "wires the packaged ProcessManager as the harness-subprocess runner of the hooks; hook commands use buildHookEnv (door 5) and no model command goes through it",
  "src/backend/core/externals/download.ts":
    "tar/unzip extraction of a fixed install plan, a fixed command of the harness",
  "src/backend/core/externals/privileged.ts":
    "pkexec system package install of a fixed install plan, a fixed command of the harness",
  "src/backend/core/gpu/GpuDriverService.ts":
    "nvidia-smi/lspci hardware probe with its own reduced detection environment, a fixed command of the harness",
  "src/backend/core/persistence/lockOwner.ts":
    "ps process start time probe, a fixed command of the harness",
  "src/backend/core/devops/BranchCoordinator.ts":
    "initialises the packaged GitService, which spreads process.env around its config env; known leak, tracked by workdocs/ai/artifacts/BUG-25-12-2026-10-workspace-branch-and-search-tools-inheri.md",
  "src/backend/core/workspace/WorkspaceRegistry.ts":
    "reads a workspace branch through the packaged GitService, which spreads process.env around its config env; known leak, tracked by workdocs/ai/artifacts/BUG-25-12-2026-10-workspace-branch-and-search-tools-inheri.md",
  "src/backend/core/tools/builtin/glob.shared.ts":
    "loads the packaged RipgrepSearch backend, whose runManagedProcess spawn inherits process.env; known leak, tracked by workdocs/ai/artifacts/BUG-25-12-2026-10-workspace-branch-and-search-tools-inheri.md",
  "src/backend/core/tools/builtin/pty.service.ts":
    "wraps the packaged PTY backend only to scrub output; the environment is the one its callers pass from childEnvironment()",
  "src/backend/server/host/open-in-app/OpenInAppService.ts":
    "launches the installed editor or file manager the user picked (open-with), a fixed application the user asked for",
  "plugins/browser/src/backend/install/playwright-installer.ts":
    "Playwright CLI install with its own filtered environment (only the passed variables and PLAYWRIGHT_BROWSERS_PATH), a fixed command",
  "plugins/browser/src/backend/install/privilege-runner.ts":
    "pkexec for browser system libraries, a fixed command",
  "plugins/browser/src/backend/services/BrowserInstallService.ts":
    "installed browser --version probe, a fixed command of the harness",
  "plugins/creator/src/backend/console/build.ts":
    "confined creator build driven by the user's console with the fixed minimal sanitizedBuildEnv",
  "plugins/files/src/backend/open.ts":
    "open/reveal a user-chosen file with the platform opener, a fixed launcher",
  "plugins/files/src/backend/workspace-search.ts":
    "git ls-files to read the ignore rules, a fixed git command that inherits process.env; known leak, tracked by workdocs/ai/artifacts/BUG-25-12-2026-05-git-commands-started-for-the-model-recei.md",
  "plugins/git/src/backend/git-runner.ts":
    "runs git through the packaged runManagedProcess with gitEnvironment overrides only, which spreads the server environment; known leak, tracked by workdocs/ai/artifacts/BUG-25-12-2026-05-git-commands-started-for-the-model-recei.md",
  "plugins/hooks/src/backend/runner/run-hook.ts":
    "runs a hook command through harness-subprocess with the door 5 environment built by buildHookEnv (its own allowlist and passthrough; every other server name undefined)",
  "plugins/modlens/src/backend/util/spawn.ts":
    "fixed agent CLI provider chosen by configuration; the plugin package cannot import core, so it owns the same allowlist copy and scrubs every other server name",
  "plugins/office/src/backend/services/OfficeSandbox.ts":
    "runs the office engine through the packaged ProcessManager without env, so the whole server environment reaches the document program; known leak, tracked by workdocs/ai/artifacts/BUG-25-12-2026-08-office-sandbox-passes-the-whole-server-e.md",
  "plugins/open-with/src/backend/discovery.ts":
    "reg/sips application discovery probes, fixed commands of the harness",
  "plugins/open-with/src/backend/launcher.ts":
    "launches the installed editor, terminal or file manager the user picked, a fixed application",
  "plugins/providers/src/cli/backend/processes.ts":
    "starts the user's agent CLI with inheritedEnvironment(process.env, llm), which keeps the user's own tokens on purpose (owner decision) and lets DATABASE_URL, STRIPE_KEY and DB_PASS through; known leak, tracked by workdocs/ai/artifacts/BUG-25-12-2026-09-agent-cli-receives-database-url-stripe-k.md",
  "plugins/sandbox-bwrap/src/backend/BwrapSandboxProvider.ts":
    "bwrap availability probe (-- true), a fixed command of the harness",
  "plugins/terminal/src/backend/pty/NodePtyBackend.ts":
    "native node-pty spawn of a terminal; TerminalLiveService builds an agent terminal's environment with the core childEnvironment builder and its session secrets, a user terminal's with the user filter, and the PTY route default is that user filter",
  "plugins/voice/src/backend/engines/worker.ts":
    "speech engine child with an explicitly scrubbed environment; plugins/voice is listed only, not touched",
  "plugins/voice/src/backend/install/ffmpeg.ts":
    "ffmpeg -version probe with the passed scrubbed environment; plugins/voice is listed only, not touched",
  "plugins/voice/src/backend/install/plans.ts":
    "isolated node load check with the passed scrubbed environment; plugins/voice is listed only, not touched",
};

interface Parsed {
  file: string;
  sf: ts.SourceFile;
}

function read(path: string): string {
  return readFileSync(join(ROOT, path), "utf8");
}

function parse(file: string, text = read(file)): Parsed {
  return {
    file,
    sf: ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true),
  };
}

function walk(node: ts.Node, visit: (node: ts.Node) => void): void {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

function walkTree(path: string): string[] {
  const out: string[] = [];
  const visit = (current: string) => {
    for (const entry of readdirSync(join(ROOT, current))) {
      const next = join(current, entry);
      if (statSync(join(ROOT, next)).isDirectory()) {
        if (SKIPPED_DIRS.has(entry)) continue;
        visit(next);
      } else if (next.endsWith(".ts")) out.push(next.split("\\").join("/"));
    }
  };
  visit(path);
  return out;
}

function scannedFiles(): string[] {
  const roots = ["src/backend"];
  for (const entry of readdirSync(join(ROOT, "plugins"))) {
    const source = `plugins/${entry}/src`;
    if (existsSync(join(ROOT, source))) roots.push(source);
  }
  return roots
    .flatMap(walkTree)
    .filter((file) => !file.includes("/src/ui/"))
    .filter((file) => file !== BUILDER);
}

function calleeName(expression: ts.Expression): string | undefined {
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression)) return expression.name.text;
  return undefined;
}

function hasValueImport(declaration: ts.ImportDeclaration): boolean {
  const clause = declaration.importClause;
  if (!clause) return true;
  if (clause.isTypeOnly) return false;
  if (clause.name) return true;
  const bindings = clause.namedBindings;
  if (!bindings) return false;
  if (ts.isNamespaceImport(bindings)) return true;
  return bindings.elements.some((element) => !element.isTypeOnly);
}

/** The module specifier text of a literal, a template literal or a template expression's literal parts. */
function moduleText(node: ts.Expression): string | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  if (ts.isTemplateExpression(node)) {
    let text = node.head.text;
    for (const span of node.templateSpans) {
      const expression = span.expression;
      if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression)) {
        text += expression.text;
      }
      text += span.literal.text;
    }
    return text;
  }
  return undefined;
}

function isDynamicModuleLoad(node: ts.CallExpression): ts.Expression | undefined {
  if (node.expression.kind === ts.SyntaxKind.ImportKeyword) return node.arguments[0];
  if (ts.isIdentifier(node.expression) && node.expression.text === "require") {
    return node.arguments[0];
  }
  return undefined;
}

function isBuilderCall(node: ts.Node): boolean {
  if (!ts.isCallExpression(node)) return false;
  const name = calleeName(node.expression);
  return name === "childEnvironment" || name === "isolatedEnvironment";
}

function containsBuilderCall(node: ts.Node): boolean {
  let found = false;
  walk(node, (child) => {
    if (isBuilderCall(child)) found = true;
  });
  return found;
}

/** Names of functions/methods that build an environment through the builder. */
function builderFunctions(parsed: Parsed): Set<string> {
  const names = new Set<string>();
  walk(parsed.sf, (node) => {
    if (
      (ts.isFunctionDeclaration(node) ||
        ts.isMethodDeclaration(node) ||
        ts.isFunctionExpression(node) ||
        ts.isArrowFunction(node)) &&
      node.body &&
      containsBuilderCall(node.body)
    ) {
      if (ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) {
        if (node.name && ts.isIdentifier(node.name)) names.add(node.name.text);
      } else if (ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name)) {
        names.add(node.parent.name.text);
      }
    }
  });
  return names;
}

function containsBuilderDerived(node: ts.Node, functions: ReadonlySet<string>): boolean {
  if (containsBuilderCall(node)) return true;
  let derived = false;
  walk(node, (child) => {
    if (ts.isCallExpression(child)) {
      const name = calleeName(child.expression);
      if (name && functions.has(name)) derived = true;
    }
  });
  return derived;
}

/** Variables declared from the builder, or from a helper that uses it. */
function builderVariables(parsed: Parsed, functions: ReadonlySet<string>): Set<string> {
  const names = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    walk(parsed.sf, (node) => {
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.initializer &&
        !names.has(node.name.text)
      ) {
        const text = node.initializer.getText(parsed.sf);
        if (
          containsBuilderDerived(node.initializer, functions) ||
          [...functions].some((name) => new RegExp(`\\b${name}\\s*\\(`).test(text)) ||
          [...names].some((name) => new RegExp(`\\b${name}\\b`).test(text))
        ) {
          names.add(node.name.text);
          changed = true;
        }
      }
    });
  }
  return names;
}

function startsProcess(parsed: Parsed): boolean {
  let found = false;
  walk(parsed.sf, (node) => {
    if (found) return;
    if (ts.isImportDeclaration(node)) {
      const specifier = moduleText(node.moduleSpecifier);
      if (hasValueImport(node) && specifier && (CHILD_PROCESS.has(specifier) || specifier === PTY_MODULE)) {
        found = true;
        return;
      }
    }
    if (ts.isCallExpression(node)) {
      const loaded = isDynamicModuleLoad(node);
      if (loaded) {
        const specifier = moduleText(loaded);
        const template = ts.isTemplateExpression(loaded) || ts.isNoSubstitutionTemplateLiteral(loaded);
        if (specifier && (CHILD_PROCESS.has(specifier) || specifier === PTY_MODULE)) {
          found = true;
          return;
        }
        if (template && specifier !== undefined && specifier.includes("child_process")) {
          found = true;
          return;
        }
      }
      const name = calleeName(node.expression);
      if (name === "getBuiltinModule") {
        found = true;
        return;
      }
      if (
        name === "fork" &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.expression.getText(parsed.sf) === "cluster"
      ) {
        found = true;
        return;
      }
      if (name && SPAWN_NAMES.has(name) && ts.isPropertyAccessExpression(node.expression)) {
        const owner = node.expression.expression.getText(parsed.sf);
        if (/\.pty$/.test(owner) || /\.module$/.test(owner) || owner === "registry") {
          found = true;
          return;
        }
      }
      if (
        name === "run" &&
        ts.isPropertyAccessExpression(node.expression) &&
        (() => {
          const owner = node.expression.expression.getText(parsed.sf);
          return owner === "subprocess" || /\.subprocess$/.test(owner);
        })()
      ) {
        found = true;
        return;
      }
    }
    if (ts.isIdentifier(node) && RUNNER_NAMES.has(node.text)) {
      found = true;
    }
    if (ts.isPropertyAccessExpression(node) && RUNNER_NAMES.has(node.name.text)) {
      found = true;
    }
  });
  return found;
}

function callsBuilder(parsed: Parsed): boolean {
  return containsBuilderCall(parsed.sf);
}

interface StartCall {
  node: ts.CallExpression;
  options: ts.ObjectLiteralExpression[];
}

function startCalls(parsed: Parsed): StartCall[] {
  const calls: StartCall[] = [];
  walk(parsed.sf, (node) => {
    if (!ts.isCallExpression(node)) return;
    const name = calleeName(node.expression);
    if (!name) return;
    const ptySpawn =
      name === "spawn" &&
      ts.isPropertyAccessExpression(node.expression) &&
      (() => {
        const owner = node.expression.expression.getText(parsed.sf);
        return /\.pty$/.test(owner) || /\.module$/.test(owner) || owner === "registry";
      })();
    const subprocessRun =
      name === "run" &&
      ts.isPropertyAccessExpression(node.expression) &&
      (() => {
        const owner = node.expression.expression.getText(parsed.sf);
        return owner === "subprocess" || /\.subprocess$/.test(owner);
      })();
    if (!(ENV_CALL_NAMES.has(name) || SPAWN_NAMES.has(name) || ptySpawn || subprocessRun)) {
      return;
    }
    const options = node.arguments.filter(ts.isObjectLiteralExpression);
    if (options.length === 0) return;
    calls.push({ node, options });
  });
  return calls;
}

function envProperty(
  options: ts.ObjectLiteralExpression
): ts.PropertyAssignment | ts.ShorthandPropertyAssignment | undefined {
  for (const property of options.properties) {
    if (
      (ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property)) &&
      ((ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) &&
        property.name.text === "env")
    ) {
      return property;
    }
  }
  return undefined;
}

function environmentFailures(parsed: Parsed): string[] {
  const functions = builderFunctions(parsed);
  const variables = builderVariables(parsed, functions);
  const fileHasBuilder = callsBuilder(parsed);
  const failures: string[] = [];
  for (const call of startCalls(parsed)) {
    const name = calleeName(call.node.expression) ?? call.node.expression.getText(parsed.sf);
    for (const options of call.options) {
      const env = envProperty(options);
      if (!env) {
        failures.push(`${parsed.file}: ${name} call passes no env option`);
        continue;
      }
      const value = ts.isPropertyAssignment(env) ? env.initializer : env.name;
      const text = value.getText(parsed.sf);
      if (/process\.env/.test(text) && !containsBuilderCall(value)) {
        failures.push(`${parsed.file}: ${name} passes process.env straight as the child env`);
        continue;
      }
      const fromBuilder =
        containsBuilderDerived(value, functions) ||
        (ts.isIdentifier(value) && variables.has(value.text)) ||
        (ts.isIdentifier(value) && fileHasBuilder);
      if (!fromBuilder) {
        failures.push(`${parsed.file}: ${name} passes env "${text}" not built by childEnvironment()`);
      }
    }
  }
  return failures;
}

describe("one place builds the environment of every command", () => {
  const files = scannedFiles().map((file) => parse(file));

  it("every command the model, a session or a workspace can start goes through childEnvironment()", () => {
    const failures: string[] = [];
    for (const parsed of files) {
      if (parsed.file in ACCEPTED) continue;
      if (!startsProcess(parsed)) continue;
      if (!callsBuilder(parsed)) {
        failures.push(`${parsed.file}: starts a process without calling childEnvironment()`);
      }
      failures.push(...environmentFailures(parsed));
    }
    expect(failures).toEqual([]);
  });

  it("detects the package runners and the obfuscated imports", () => {
    const snippets = [
      `import { spawn } from "node:child_process";`,
      `const { spawn } = require('child_process');`,
      `const module = await import(\`node:child_process\`);`,
      `const module = await import(\`node:\${"child_process"}\`);`,
      `const pty = await import("node-pty");`,
      `const cp = process.getBuiltinModule("node:child_process");`,
      `cluster.fork();`,
      `runManagedProcess({ argv: ["git"] });`,
      `const manager = new ProcessManager();`,
      `const git = new GitService({ cwd: "." });`,
      `this.pty.spawn(owner, {});`,
      `registry.spawn(id, {});`,
      `loaded.module.spawn(command, args, {});`,
      `createCommandSpec({ argv: ["node"] });`,
      `createCommandJob({ argv: ["node"] });`,
      `createRipgrepSearch();`,
    ];
    for (const snippet of snippets) {
      expect(startsProcess(parse("synthetic.ts", snippet)), snippet).toBe(true);
    }
    const typeOnly = `import type { ChildProcess } from "node:child_process";`;
    expect(startsProcess(parse("synthetic.ts", typeOnly))).toBe(false);
  });

  it("requires a call of the builder, not only its import", () => {
    const imported = parse(
      "synthetic.ts",
      `import { childEnvironment } from "./childEnvironment";
       spawn("node", [], { env: childEnvironment() });`
    );
    expect(callsBuilder(imported)).toBe(true);
    const unused = parse(
      "synthetic.ts",
      `import { childEnvironment } from "./childEnvironment";
       spawn("node", [], { env: process.env });`
    );
    expect(callsBuilder(unused)).toBe(false);
    expect(environmentFailures(unused)).toContain(
      'synthetic.ts: spawn passes process.env straight as the child env'
    );
    const missing = parse(
      "synthetic.ts",
      `import { childEnvironment } from "./childEnvironment";
       spawn("node", [], { cwd: "." });`
    );
    expect(environmentFailures(missing)).toContain(
      "synthetic.ts: spawn call passes no env option"
    );
    const jobUndone = parse(
      "synthetic.ts",
      `import { isolatedEnvironment } from "./childEnvironment";
       createCommandSpec({ argv, owner, env: input.env });`
    );
    expect(environmentFailures(jobUndone)).toContain(
      'synthetic.ts: createCommandSpec passes env "input.env" not built by childEnvironment()'
    );
  });

  it("every accepted exception exists, still starts a process and explains itself", () => {
    for (const [file, reason] of Object.entries(ACCEPTED)) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
      expect(reason.trim().length, file).toBeGreaterThan(20);
      const parsed = parse(file);
      expect(startsProcess(parsed), file).toBe(true);
      expect(callsBuilder(parsed), `${file} now calls the builder; drop it from ACCEPTED`).toBe(
        false
      );
      if (/known leak/i.test(reason)) {
        const bug = reason.match(/workdocs\/ai\/artifacts\/BUG-[0-9]{2}-[0-9]{2}-[0-9]{4}-[0-9]{2}-[^.\s]+\.md/);
        expect(bug, `${file} names its bug file`).not.toBeNull();
        expect(existsSync(join(ROOT, bug?.[0] ?? "")), `${file} bug file exists`).toBe(true);
      }
    }
  });

  it("the builder itself is the only definition of the allowlist", () => {
    const copies = files
      .filter((parsed) => /DEFAULT_SHELL_ENV_ALLOWLIST\s*=/.test(parsed.sf.getText()))
      .map((parsed) => parsed.file);
    expect(copies).toEqual([]);
    expect(read(BUILDER)).toContain("DEFAULT_SHELL_ENV_ALLOWLIST");
  });
});
