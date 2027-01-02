/**
 * One place builds the environment of a command: `childEnvironment()`, and `isolatedEnvironment()`
 * for a runner that spreads what it gets over `process.env`. Every process start of the server and
 * of the plugins takes its `env` from there, or is in ACCEPTED, one entry by call with its reason.
 *
 * A failure here means one of three things:
 * - a new start: build its `env` with the builder (a plugin gets it as `ctx.commandEnvironment`);
 * - an accepted call that changed: read it again, then change its key;
 * - a new user of an accepted file: its command may come from somewhere else now.
 *
 * What this test cannot see, and does not claim to:
 * - an `env` that is itself a value from another file, a field or a parameter of an exported function
 *   is reported and accepted by hand, but the place that fills it is not read;
 * - such a value given to the builder, `childEnvironment(input.env)`, is NOT reported: only what this
 *   file shows to be `process.env` is. The caller that gives it answers for it;
 * - an object filled later in a way other than `env.X = ...`, `env[x] = ...` or `f(env, ...)`, or
 *   filled with a value of that second kind, is NOT reported;
 * - an accepted service reached by its key (`Service.get("...")`) or through a package name, not a
 *   relative import. Calls of `.spawn(...)`, `.createCommandJob(...)`, `.subprocess.run(...)` and
 *   `.run({ argv })` are read wherever they are;
 * - a method of another name that starts a process inside a package: `chromium.launch` of the browser
 *   plugin and the agent SDK of the providers plugin, for example;
 * - code made from text (`eval`, a `require` made by `createRequire` under another name).
 */
import type * as ts from "typescript";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BUILDER_FILE,
  ROOT,
  findingsOf,
  readSources,
  scannedTexts,
  startingExports,
  usersOf,
} from "./child-environment-rules";
import { beforeAll, describe, expect, it } from "vitest";

interface Accepted {
  /** Each call that starts a process without the builder, as the test prints it, and why it may. */
  calls: Record<string, string>;
  /** The other files that use an export that reaches those calls. */
  usedBy?: Record<string, readonly string[]>;
}

const CLI = "BUG-25-12-2026-09";
/** The bug of a known leak, by name only: the bug files are not in every checkout. */
const leak = (bug: string, what: string): string => `known leak, ${bug}: ${what}`;

const ACCEPTED: Readonly<Record<string, Accepted>> = {
  "src/backend/acp/client.ts": {
    calls: {
      "HarnessAcpClient.start: spawn(this.options.command ?? process.execPath) env this.options.env | process.env":
        "the configured ACP agent, or this harness itself: a fixed command of the operator, no command of the model",
    },
  },
  "src/backend/core/externals/download.ts": {
    calls: {
      "extractor: spawn(command as string) env not given":
        "tar or unzip on the archive of a fixed install plan",
    },
    usedBy: {
      unpack: ["src/backend/core/externals/ExternalInstallerService.ts"],
    },
  },
  "src/backend/core/externals/privileged.ts": {
    calls: {
      'runPrivileged: start("pkexec") env not given':
        "pkexec for the system packages of a fixed install plan; pkexec itself clears the environment",
    },
    usedBy: {
      runPrivileged: ["src/backend/core/externals/ExternalInstallerService.ts"],
    },
  },
  "src/backend/core/gpu/GpuDriverService.ts": {
    calls: {
      "GpuDriverService.detect: promisify(execFile)(program) env Object.fromEntries(names.flatMap((name) => (process.env[name] ? [[name, process.env[name]]] : [])))":
        "nvidia-smi and lspci, with only the few variables of its own list",
    },
  },
  "src/backend/core/persistence/lockOwner.ts": {
    calls: {
      'psStartTime: run("ps") env process.env':
        "ps on the pid of a lock, a fixed command",
      "output: run(file) env not given":
        "the fixed commands that read the identity of the machine",
    },
    usedBy: {
      endedBeforeReboot: [
        "src/backend/core/home/lease.ts",
        "src/backend/core/home/record.ts",
        "src/backend/core/interaction/InteractionService.ts",
        "src/backend/core/persistence/lockFile.ts",
      ],
      newLockOwner: [
        "src/backend/core/home/lease.ts",
        "src/backend/core/home/record.ts",
        "src/backend/core/interaction/InteractionService.ts",
        "src/backend/core/persistence/lockFile.ts",
        "src/backend/core/persistence/persistenceLock.ts",
        "src/backend/core/workflow/WorkflowService.ts",
      ],
      ownerState: [
        "src/backend/core/home/lease.ts",
        "src/backend/core/home/record.ts",
        "src/backend/core/interaction/InteractionService.ts",
        "src/backend/core/persistence/lockFile.ts",
        "src/backend/core/workflow/WorkflowService.ts",
      ],
    },
  },
  "src/backend/core/task/TaskFlowService.ts": {
    calls: {
      "TaskFlowService.consult: consults .spawn() env of request":
        "starts an agent inside this process, not a program",
    },
  },
  "src/backend/core/team/TeamRunner.ts": {
    calls: {
      "SubagentTeamNodeExecutor.execute: this.options.subagents.spawn(base) env not given":
        "starts an agent inside this process, not a program",
    },
    usedBy: {
      SubagentTeamNodeExecutor: ["src/backend/core/tools/builtin/team.run.tool.ts"],
    },
  },
  "src/backend/core/tools/McpToolBridge.ts": {
    calls: {
      "loadPackagedMcpModule: hands on Constructor":
        "the loader of the class; each construction is read on its own",
      "loadPackagedMcpModule: hands on factory":
        "the loader of the transport factory; each call is read on its own",
      "registerMcpBundle: new module.McpManager(managerOptions) env not given":
        "the packaged manager; its stdio transport receives the isolated environment built by the builder",
      "registerMcpBundle.transportFactory: baseFactory(config) env not given":
        "the packaged transport factory; the stdio branch replaces its env with the isolated builder result",
    },
    usedBy: {
      registerMcpBundle: ["src/backend/plugins/builtin/base.bundle.ts"],
    },
  },
  "src/backend/core/tools/SandboxPolicy.ts": {
    calls: {
      "loadPackagedSandboxProvider: new Constructor() env not given":
        "the packaged runner starts only its own probes of the sandbox programs; the confined command is started by the caller",
    },
  },
  "src/backend/core/eval/bounded-regex.ts": {
    calls: {
      "BoundedRegexExecutor.ensureWorker: new Worker(REGEX_WORKER_SOURCE) env not given":
        "a worker thread of the fixed inline regex evaluator, not a program; it runs no command of the model",
    },
    usedBy: {
      BoundedRegexExecutor: ["src/backend/core/eval/EvalService.ts"],
    },
  },
  "src/backend/core/tools/SubprocessService.ts": {
    calls: {
      "SubprocessService.run: this.runner.run(request) env { ...options.env, ...commandMark() }":
        "hands on the env of its caller with the mark of the command; the hooks, its only caller, give a whole one",
    },
    usedBy: {
      SubprocessService: ["src/backend/plugins/builtin/base.bundle.ts"],
    },
  },
  "src/backend/core/tools/builtin/bash.tool.ts": {
    calls: {
      "PersistentBashTool.ensureSession: this.pty.spawn(owner) env this.state(owner).env":
        "built by the builder, plus the variables this same shell exported before it was restarted",
    },
    usedBy: {
      PersistentBashTool: ["src/backend/plugins/builtin/base.bundle.ts"],
    },
  },
  "src/backend/core/tools/builtin/job.service.ts": {
    calls: {
      "loadPackagedJobModule: hands on factory":
        "the loader of the function; each call is read on its own",
      "HarnessJobService.resolved.createCommandSpec: module.createCommandSpec(input) env not given":
        "passes on the input of createCommandJob, whose env is isolatedEnvironment()",
    },
  },
  "src/backend/core/tools/processTree.ts": {
    calls: {
      'endWindowsTree: spawnSync("taskkill") env not given':
        "taskkill on the Windows process tree of a command; it takes no environment of ours",
    },
    usedBy: {
      ProcessTree: ["src/backend/core/tools/builtin/shell.tool.ts"],
      commandMark: [
        "src/backend/core/tools/SubprocessService.ts",
        "src/backend/core/tools/builtin/bash.tool.ts",
        "src/backend/core/tools/builtin/job.tool.ts",
        "src/backend/core/tools/builtin/pty.tool.ts",
        "src/backend/core/tools/builtin/shell.tool.ts",
        "src/backend/server/controllers/jobs.controller.ts",
      ],
      endCommands: ["src/backend/server/shutdown.ts"],
      endCommandsOnSignal: [
        "src/backend/cli/headless.ts",
        "src/backend/sdk/server.ts",
      ],
    },
  },
  "src/backend/core/tools/builtin/lsp.tool.ts": {
    calls: {
      "loadPackagedLspModule: hands on Provider":
        "the loader of the class; each construction is read on its own",
      "registerLspBundle: new module.LspStdioProvider(isolatedConfig) env isolatedEnvironment( childEnvironment((config.env ?? {}) as NodeJS.ProcessEnv) )":
        "the stdio LSP provider receives the isolated environment built by the command builder",
    },
    usedBy: {
      registerLspBundle: ["src/backend/plugins/builtin/base.bundle.ts"],
    },
  },
  "src/backend/core/tools/builtin/pty.service.ts": {
    calls: {
      "scrubbedBackend.spawn.start: spawn(program) env not given":
        "the launcher given to the packaged PTY, which passes the env of the request",
      "scrubbedBackend.spawn: factory(undefined, start as typeof spawn).spawn(spec) env not given":
        "the packaged PTY with that launcher; the env is in the request",
      "loadPackagedPtyRuntime: hands on factory":
        "the loader of the function; its use is read on its own",
      "HarnessPtyService.spawn: (await this.runtime()).spawn(owner) env not given":
        "passes on the request of the caller; each caller is read on its own",
    },
  },
  "src/backend/core/tools/builtin/subagent.delegate.tool.ts": {
    calls: {
      "runDelegation: subagents.spawn(request) env not given":
        "starts an agent inside this process, not a program",
    },
    usedBy: {
      SubagentForkTool: ["src/backend/core/tools/builtin/subagent.tools.ts"],
      SubagentSpawnTool: ["src/backend/core/tools/builtin/subagent.tools.ts"],
    },
  },
  "src/backend/plugins/PluginLoaderService.ts": {
    calls: {
      "requirePluginModule: loads a module by a name not readable here: require(resolved)":
        "loads the module of an installed plugin, not a program",
      'PluginLoaderService.runNpmInstall: execFileAsync("npm") env process.env':
        "npm install of an approved plugin, which needs the registry login of the user; install scripts are off",
    },
    usedBy: {
      PluginLoaderService: ["src/backend/server/module.ts"],
    },
  },
  "src/backend/plugins/builtin/base.bundle.ts": {
    calls: {
      "register: new ProcessManager() env not given":
        "the runner of SubprocessService; each run is read there",
    },
    usedBy: {
      baseBundle: ["src/backend/plugins/builtin/profiles.ts"],
    },
  },
  "src/backend/sdk/client.ts": {
    calls: {
      "HarnessSdkClient.start: spawn(this.options.command ?? process.execPath) env this.options.env | process.env":
        "a child harness started by a program that uses the SDK: a fixed command, no command of the model",
    },
  },
  "src/backend/server/host/open-in-app/OpenInAppService.ts": {
    calls: {
      "launchDetached: spawn(command) env not given":
        "the editor or file manager the user picked",
    },
  },
  "plugins/browser/src/backend/install/playwright-installer.ts": {
    calls: {
      "PlaywrightInstaller.install: this.start(process.execPath) env Object.fromEntries(passed)":
        "the browser download, with only the few variables of its own list",
    },
    usedBy: {
      PlaywrightInstaller: ["plugins/browser/src/backend/bundle.ts"],
    },
  },
  "plugins/browser/src/backend/install/privilege-runner.ts": {
    calls: {
      'PkexecRunner.run: this.start("pkexec") env not given':
        "pkexec for the libraries of the browser; pkexec itself clears the environment",
    },
    usedBy: {
      PkexecRunner: ["plugins/browser/src/backend/bundle.ts"],
    },
  },
  "plugins/browser/src/backend/services/BrowserInstallService.ts": {
    calls: {
      "runVersion: execFile(executable) env not given":
        "the installed browser asked for its version",
    },
  },
  "plugins/files/src/backend/open.ts": {
    calls: {
      "launchDetached: spawn(command) env not given":
        "the program of the desktop that opens a file the user picked",
    },
    usedBy: {
      launchDetached: ["plugins/files/src/backend/services/FileOpenService.ts"],
    },
  },
  "plugins/git/src/backend/git-runner.ts": {
    calls: {
      "runManagedCommand: runManagedProcess() env spec.env":
        "the one managed start of the git and gh runners, whose callers build env with the builders of the command environment",
      "runManagedCommand: spec.errors.spawn(error.message) env not given":
        "the error factory of a spawn failure builds a BaseError and starts no process",
    },
    usedBy: {
      runManagedCommand: ["plugins/git/src/backend/gh-runner.ts"],
      ManagedGitRunner: [
        "plugins/git/src/backend/services/GitBranchService.ts",
        "plugins/git/src/backend/services/GitRepositoryService.ts",
        "plugins/git/src/backend/services/GitTaskDeliveryService.ts",
      ],
    },
  },
  "plugins/hooks/src/backend/runner/run-hook.ts": {
    calls: {
      "runHook: request.subprocess.run([...HOOK_ARGV, request.command]) env request.env":
        "built by buildHookEnv with the command environment builder and the explicit hook entries",
    },
    usedBy: {
      runHook: ["plugins/hooks/src/backend/services/HookBridgeService.ts"],
    },
  },
  "plugins/modlens/src/backend/util/spawn.ts": {
    calls: {
      "runFixedCommand: spawn(invocation.command) env result, filled from process.env":
        "the agent CLI of the configuration, with only the variables of the list of the plugin",
    },
    usedBy: {
      runFixedCommand: [
        "plugins/modlens/src/backend/providers/antigravity.ts",
        "plugins/modlens/src/backend/providers/claudeCli.ts",
      ],
    },
  },
  "plugins/office/src/backend/services/OfficeSandbox.ts": {
    calls: {
      "ProcessOfficeSandboxRunner.run: new integrations.ProcessManager() env not given":
        "the packaged manager; its run is read on its own",
      "ProcessOfficeSandboxRunner.run: manager.run() env this.env":
        "the bundle passes the isolated environment built by the command builder, and the runner refuses to start without one",
      "ProcessOfficeSandboxRunner.confine: new integrations.LocalSandboxProvider() env not given":
        "starts only its own probes of the sandbox programs",
    },
    usedBy: {
      createOfficeSandboxRunner: ["plugins/office/src/backend/bundle.ts"],
    },
  },
  "plugins/open-in-app/src/backend/discovery.ts": {
    calls: {
      'defaultListAppPaths: execFile("reg") env not given':
        "reg, to find the installed applications",
      'defaultConvertIcns: execFile("sips") env not given':
        "sips, to convert the icon of an application",
    },
    usedBy: {
      resolveDiscoveryProbes: [
        "plugins/open-in-app/src/backend/icons.ts",
        "plugins/open-in-app/src/backend/services/OpenInAppService.ts",
      ],
      discoverApps: ["plugins/open-in-app/src/backend/services/OpenInAppService.ts"],
    },
  },
  "plugins/open-in-app/src/backend/launcher.ts": {
    calls: {
      "nodeSpawn: spawn(command) env not given":
        "the editor, terminal or file manager the user picked",
    },
    usedBy: {
      launchDetached: ["plugins/open-in-app/src/backend/services/OpenInAppService.ts"],
    },
  },
  "plugins/providers/src/cli/backend/processes.ts": {
    calls: {
      "CliProcesses.start: spawn(command) env request.env":
        leak(CLI, "the agent CLI keeps the tokens of the user on purpose, and also gets names such as DATABASE_URL"),
      'CliProcesses.signal: spawn("taskkill") env not given':
        "taskkill on the process it started",
    },
    usedBy: {
      CliProcesses: [
        "plugins/providers/src/cli/backend/CliService.ts",
        "plugins/providers/src/cli/index.ts",
      ],
    },
  },
  "plugins/sandbox-bwrap/src/backend/BwrapSandboxProvider.ts": {
    calls: {
      "defaultProbe: spawnSync(program) env not given":
        "bwrap running true, to see if it works",
    },
    usedBy: {
      BwrapSandboxProvider: ["plugins/sandbox-bwrap/src/backend/bundle.ts"],
    },
  },
  "plugins/terminal/src/backend/pty/NodePtyBackend.ts": {
    calls: {
      "loadNodePtyModule: hands on module":
        "the loader of node-pty; its spawn is read on its own",
      'NodePtyBackend.spawn: loaded.module.spawn(executable) env spec.env | buildTerminalEnvironment(process.env, {}, "user")':
        "the env of the request, or a terminal of the user with no host builder wired (it fails closed); TerminalLiveService builds the env of both tabs",
    },
    usedBy: {
      NodePtyBackend: ["plugins/terminal/src/backend/services/TerminalLiveService.ts"],
    },
  },
  "plugins/terminal/src/backend/pty/TerminalPtyService.ts": {
    calls: {
      "loadPackagedTerminalPtyRuntime: factory() env not given":
        "the packaged PTY, which starts from its own list of names",
      "TerminalPtyService.open: (await this.runtime()).spawn(scoped) env not given":
        "a terminal the user opens over HTTP, on that packaged PTY",
    },
  },
  "plugins/terminal/src/backend/services/TerminalLiveService.ts": {
    calls: {
      'TerminalLiveService.spawnRecord: registry.spawn(spec.id) env buildTerminalEnvironment( process.env, variables, "user", this.overrides.childEnvironment, this.overrides.environmentWithoutInternalNames )':
        "the branch of a terminal of the user, with the host whole-environment builder received from ctx.commandEnvironment; the branch of the agent is built by the host filtered builder",
    },
  },
  "plugins/voice/src/backend/engines/worker.ts": {
    calls: {
      "SpeechWorker.constructor: spawn(process.execPath) env input.env":
        "the speech engine, with the reduced environment of the plugin",
    },
    usedBy: {
      SpeechWorker: ["plugins/voice/src/backend/services/VoiceTranscriptionService.ts"],
    },
  },
  "plugins/voice/src/backend/install/ffmpeg.ts": {
    calls: {
      "runs: spawn(program) env env":
        "ffmpeg asked for its version, with the reduced environment of the plugin",
    },
    usedBy: {
      ffmpegPlan: ["plugins/voice/src/backend/services/VoiceHealthService.ts"],
    },
  },
  "plugins/voice/src/backend/install/plans.ts": {
    calls: {
      "checkLoad: spawn(node) env env":
        "node loading the installed engine once, with the reduced environment of the plugin",
    },
    usedBy: {
      checkLoad: ["plugins/voice/src/backend/services/VoiceGpuService.ts"],
      enginePlan: ["plugins/voice/src/backend/services/VoiceModelsService.ts"],
    },
  },
};

/** The findings of a text, with a line of its own so that it is a module. */
function keysOf(text: string): string[] {
  const { files, checker } = readSources({ "a.ts": `${text}\nexport {};` });
  return findingsOf(files[0], checker).map((finding) => finding.key);
}

const CP = `import { spawn } from "node:child_process";`;
const BUILD = `import { childEnvironment, isolatedEnvironment } from "../childEnvironment";`;

describe("one place builds the environment of every command", () => {
  let files: ts.SourceFile[];
  let found: Map<string, ReturnType<typeof findingsOf>>;

  beforeAll(() => {
    const sources = readSources(scannedTexts());
    files = sources.files;
    found = new Map(files.map((sf) => [sf.fileName, findingsOf(sf, sources.checker)]));
  }, 60_000);

  it("every start of a process takes its environment from the builder, or is accepted by name", () => {
    const seen = [...found].flatMap(([file, all]) => all.map(({ key }) => `${file} > ${key}`));
    const accepted = Object.entries(ACCEPTED).flatMap(([file, { calls }]) =>
      Object.keys(calls).map((key) => `${file} > ${key}`)
    );
    expect(seen.filter((key) => !accepted.includes(key)), "not built by the builder").toEqual([]);
    expect(accepted.filter((key) => !seen.includes(key)), "accepted, but no longer there").toEqual([]);
  });

  it("only the listed files use what an accepted file starts", () => {
    const starting = new Map(
      files.map((sf) => [sf.fileName, startingExports(sf, found.get(sf.fileName) ?? [])])
    );
    const seen = [...usersOf(files, starting)].flatMap(([name, users]) =>
      [...users].map((user) => `${user} uses ${name}`)
    );
    const listed = Object.entries(ACCEPTED).flatMap(([file, { usedBy = {} }]) =>
      Object.entries(usedBy).flatMap(([name, users]) => users.map((user) => `${user} uses ${file}#${name}`))
    );
    expect(seen.sort()).toEqual(listed.sort());
  });

  it("every accepted call says why, and a known leak names its bug", () => {
    for (const [file, { calls }] of Object.entries(ACCEPTED)) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
      for (const [key, reason] of Object.entries(calls)) {
        expect(reason.length, `${file} > ${key}`).toBeGreaterThan(20);
        if (/leak/i.test(reason)) expect(reason).toMatch(/^known leak, BUG-\d{2}-\d{2}-\d{4}-\d{2}: /);
      }
    }
  });

  it("the builder is the only definition of the default filter", () => {
    const copies = files.filter((sf) => /DEFAULT_COMMAND_ENV_FILTER\s*=/.test(sf.text));
    expect(copies.map((sf) => sf.fileName)).toEqual([]);
    expect(readFileSync(join(ROOT, BUILDER_FILE), "utf8")).toMatch(/export const DEFAULT_COMMAND_ENV_FILTER\s*:/);
  });
});

describe("the reading of a process start", () => {
  it.each([
    ["no options", `${CP} spawn("a", []);`],
    ["options without env", `${CP} spawn("a", [], { cwd: "." });`],
    ["options not readable", `${CP} function f(options: any) { spawn("a", [], options); }`],
    ["options in a variable", `${CP} const options = { env: process.env }; spawn("a", [], options);`],
    ["env in one branch only", `${CP} ${BUILD} spawn("a", [], x ? { env: childEnvironment() } : { cwd: "." });`],
    ["a spread after env", `${CP} ${BUILD} function f(o: any) { spawn("a", [], { env: childEnvironment(), ...o }); }`],
    ["process.env", `${CP} spawn("a", [], { env: process.env });`],
    ["process.env in a variable", `${CP} ${BUILD} childEnvironment(); const e = process.env; spawn("a", [], { env: e });`],
    ["process.env as shorthand", `${CP} ${BUILD} childEnvironment(); const env = { ...process.env }; spawn("a", [], { env });`],
    ["process.env beside the builder", `${CP} ${BUILD} spawn("a", [], { env: { ...process.env, ...childEnvironment() } });`],
    ["process.env in one branch", `${CP} ${BUILD} spawn("a", [], { env: x ? childEnvironment() : process.env });`],
    ["process.env given to the builder", `${CP} ${BUILD} spawn("a", [], { env: childEnvironment(process.env) });`],
    ["process.env given in a variable", `${CP} ${BUILD} const { env } = process; spawn("a", [], { env: childEnvironment({ ...env }) });`],
    ["every name of process.env allowed", `${CP} ${BUILD} spawn("a", [], { env: childEnvironment({}, { allowlist: Object.keys(process.env) }) });`],
    ["process.env added later", `${CP} ${BUILD} const env = childEnvironment(); Object.assign(env, process.env); spawn("a", [], { env });`],
    ["process.env copied by name", `${CP} const env: any = {}; for (const [k, v] of Object.entries(process.env)) env[k] = v; spawn("a", [], { env });`],
    ["a helper that copies process.env", `${CP} ${BUILD} function f() { childEnvironment(); return process.env; } spawn("a", [], { env: f() });`],
    ["a helper given process.env", `${CP} function f(s: any) { const r: any = {}; for (const k in s) r[k] = s[k]; return r; } spawn("a", [], { env: f(process.env) });`],
    ["another function of the same name", `${CP} function childEnvironment() { return process.env; } spawn("a", [], { env: childEnvironment() });`],
    ["a parameter of an exported function", `${CP} ${BUILD} childEnvironment(); export function f(env: any) { spawn("a", [], { env }); }`],
    ["a parameter given process.env", `${CP} function f(env: any) { spawn("a", [], { env }); } f(process.env);`],
    ["a parameter given to the builder", `${CP} ${BUILD} function f(e: any) { spawn("a", [], { env: childEnvironment(e) }); } f(process.env);`],
    ["a helper given to the builder", `${CP} ${BUILD} function all() { return process.env; } spawn("a", [], { env: childEnvironment(all()) });`],
    ["a field given to the builder", `${CP} ${BUILD} class A { e = process.env; go() { spawn("a", [], { env: childEnvironment(this.e) }); } }`],
    ["options whose env changes later", `${CP} ${BUILD} const o: any = { env: childEnvironment() }; o.env = process.env; spawn("a", [], o);`],
    ["options filled later", `${CP} ${BUILD} const o: any = { env: childEnvironment() }; Object.assign(o, { env: process.env }); spawn("a", [], o);`],
    ["a parameter of a function exported apart", `${CP} ${BUILD} function f(env: any) { spawn("a", [], { env }); } f(childEnvironment()); export { f };`],
    ["a renamed import", `import { spawn as s } from "child_process"; s("a", [], { env: process.env });`],
    ["an alias", `${CP} const s = spawn; s("a", [], { env: process.env });`],
    ["a default parameter", `${CP} class A { constructor(private readonly start = spawn) {} go() { this.start("a", [], { env: process.env }); } }`],
    ["a namespace", `import * as cp from "node:child_process"; cp.execFile("a", [], { env: process.env });`],
    ["a namespace read by index", `import * as cp from "node:child_process"; cp["spawn"]("a", []);`],
    ["promisify", `import { execFile } from "node:child_process"; const run = promisify(execFile); run("a", []);`],
    ["handed to other code", `${CP} helper(spawn);`],
    ["exported again", `export { spawn } from "node:child_process";`],
    ["require", `const { spawn } = require("child_process"); spawn("a", []);`],
    ["import()", `const cp = await import("node:child_process"); cp.spawn("a", []);`],
    ["import() used at once", `(await import("node:child_process")).spawn("a", []);`],
    ["a module name in a variable", `const name = "node:child_process"; const cp = await import(name); cp.spawn("a", []);`],
    ["a module name in parts", `const name = "node:child" + "_process"; const cp = await import(name);`],
    ["a module name in a template", "const cp = await import(`node:${\"child_process\"}`);"],
    ["getBuiltinModule", `const cp = process.getBuiltinModule("node:child_process"); cp.spawn("a", []);`],
    ["cluster", `import cluster from "node:cluster"; cluster.fork();`],
    ["a default process import", `${CP} import proc from "node:process"; spawn("a", [], { env: proc.env });`],
    ["a worker thread", `import { Worker } from "node:worker_threads"; new Worker("x");`],
    ["a worker thread through import()", `const { Worker } = await import("node:worker_threads"); new Worker("x");`],
    ["node-pty", `const pty = await import("node-pty"); pty.spawn("a", [], { env: process.env });`],
    ["a PTY service", `this.pty.spawn(owner, {});`],
    ["the subprocess service", `request.subprocess.run(argv, { cwd: "." });`],
    ["the job service", `jobs.createCommandJob({ argv: ["a"] });`],
    ["a packaged runner", `import { runManagedProcess } from "@decaf-ts/integrations"; runManagedProcess({ argv: ["a"] });`],
    ["the builder that does not close a packaged runner", `import { runManagedProcess } from "@decaf-ts/integrations"; ${BUILD} runManagedProcess({ argv: ["a"], env: childEnvironment() });`],
    ["a packaged manager with a request that changes", `const request: any = { argv: ["a"] }; request.cwd = "."; this.runner.run(request);`],
    ["a packaged class", `const Constructor = module.GitService; new Constructor({ cwd: "." });`],
    ["the MCP manager", `const manager = new module.McpManager({});`],
    ["the LSP provider", `const provider = new module.LspStdioProvider(config);`],
  ])("finds %s", (_name, text) => {
    expect(keysOf(text)).not.toEqual([]);
  });

  it.each([
    ["the builder", `${CP} ${BUILD} spawn("a", [], { env: childEnvironment({ TERM: "dumb" }) });`],
    ["the builder in a variable", `${CP} ${BUILD} const env = childEnvironment(); spawn("a", [], { cwd: ".", env });`],
    ["options in a variable", `${CP} ${BUILD} const options = { env: childEnvironment() }; spawn("a", [], options);`],
    ["a parameter always given the builder", `${CP} ${BUILD} function f(env: any) { spawn("a", [], { env }); } f(childEnvironment());`],
    ["the builder of the plugin context", `${CP} spawn("a", [], { env: ctx.commandEnvironment.childEnvironment() });`],
    ["a source for the builder", `${CP} ${BUILD} spawn("a", [], { env: childEnvironment({}, { source: process.env }) });`],
    ["a builder inside the builder", `${CP} ${BUILD} spawn("a", [], { env: isolatedEnvironment(childEnvironment({}, { source: process.env })) });`],
    ["one variable by name", `${CP} ${BUILD} spawn("a", [], { env: { ...childEnvironment(), DISPLAY: process.env.DISPLAY } });`],
    ["a packaged runner closed", `import { runManagedProcess } from "@decaf-ts/integrations"; ${BUILD} runManagedProcess({ argv: ["a"], env: isolatedEnvironment(childEnvironment()) });`],
    ["a type import", `import type { ChildProcess } from "node:child_process"; let child: ChildProcess;`],
    ["a regular expression", `/a/.exec("a");`],
  ])("passes %s", (_name, text) => {
    expect(keysOf(text)).toEqual([]);
  });

  it("a second equal call and a changed call are other places than the accepted one", () => {
    const one = `spawn("a", []);`;
    expect(keysOf(`${CP} function f() { ${one} ${one} }`)).toEqual([
      'f: spawn("a") env not given',
      'f: spawn("a") env not given (2)',
    ]);
    expect(keysOf(`${CP} function f() { spawn("a", [], { env: process.env }); }`)).toEqual([
      'f: spawn("a") env process.env',
    ]);
  });

  it("a wrapper is followed through a barrel, an alias and import()", () => {
    const { files, checker } = readSources({
      "src/run.ts": `${CP} function start(c: string) { spawn(c); } export { start as launch }; export const other = 1;`,
      "src/index.ts": `export * from "./run";`,
      "src/a.ts": `import { launch as go } from "./index"; go("x");`,
      "src/b.ts": `const run = await import("./run.js"); run.launch("x");`,
      "src/c.ts": `import { launch, other } from "./run"; type T = typeof launch; other;`,
    });
    const starting = new Map(
      files.map((sf) => [sf.fileName, startingExports(sf, findingsOf(sf, checker))])
    );
    expect([...usersOf(files, starting)]).toEqual([["src/run.ts#launch", new Set(["src/a.ts", "src/b.ts"])]]);
  });
});
