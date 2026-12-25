import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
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

/** How a source file starts a process or hands one to a runner that starts it. */
const PROCESS_START = [
  /from\s+["'](?:node:)?child_process["']/,
  /import\(\s*["'](?:node:)?child_process["']\s*\)/,
  /require\(\s*["'](?:node:)?child_process["']\s*\)/,
  /from\s+["']node-pty["']/,
  /\bcreateCommandSpec\b/,
  /\bcreateCommandJob\s*\(/,
  /\.pty\.spawn\s*\(/,
  /\bregistry\.spawn\s*\(/,
  /\bsubprocess\.run\s*\(/,
  /\.module\.spawn\(/,
  /\bcreateAgentTerminal\s*\(/,
];

/**
 * The accepted exceptions to the one child process environment: files that
 * start a process without `childEnvironment()`, each with the reason it may.
 * A fixed command of the harness itself, or a process whose environment is
 * built by a rule of its own, is accepted; anything else must go through the
 * builder.
 */
const ACCEPTED: Readonly<Record<string, string>> = {
  "src/backend/acp/client.ts":
    "configured ACP transport (this harness runtime or an external ACP agent), a fixed command of the harness, not a model command",
  "src/backend/sdk/client.ts":
    "configured SDK transport of a child harness runtime, a fixed command of the harness, not a model command",
  "src/backend/plugins/PluginLoaderService.ts":
    "npm install/update/remove of a plugin, a fixed toolchain command run on an approved plugin action that needs the user's registry login",
  "src/backend/core/externals/download.ts":
    "tar/unzip extraction of a fixed install plan, a fixed command of the harness",
  "src/backend/core/externals/privileged.ts":
    "pkexec system package install of a fixed install plan, a fixed command of the harness",
  "src/backend/core/gpu/GpuDriverService.ts":
    "nvidia-smi/lspci hardware probe with its own reduced detection environment, a fixed command of the harness",
  "src/backend/core/persistence/lockOwner.ts":
    "ps process start time probe, a fixed command of the harness",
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
    "git ls-files to read the ignore rules, a fixed git command of the workspace search",
  "plugins/hooks/src/backend/runner/run-hook.ts":
    "runs a hook command through harness-subprocess with the door 5 environment built by buildHookEnv (its own allowlist and passthrough; every other server name undefined)",
  "plugins/modlens/src/backend/util/spawn.ts":
    "fixed agent CLI provider chosen by configuration; the plugin package cannot import core, so it owns the same allowlist copy and scrubs every other server name",
  "plugins/open-with/src/backend/discovery.ts":
    "reg/sips application discovery probes, fixed commands of the harness",
  "plugins/open-with/src/backend/launcher.ts":
    "launches the installed editor, terminal or file manager the user picked, a fixed application",
  "plugins/sandbox-bwrap/src/backend/BwrapSandboxProvider.ts":
    "bwrap availability probe (-- true), a fixed command of the harness",
  "plugins/terminal/src/backend/pty/NodePtyBackend.ts":
    "node-pty spawn of a terminal whose environment is built by TerminalLiveService (buildTerminalEnvironment) or passed by its test seam",
  "plugins/terminal/src/backend/services/TerminalLiveService.ts":
    "agent and user terminals use buildTerminalEnvironment (drops harness variables and secret-named values; a user terminal keeps the user's own environment), not the shell allowlist",
  "plugins/terminal/src/backend/tools/terminal.tools.ts":
    "terminal_create opens an agent terminal through TerminalLiveService and its buildTerminalEnvironment filter",
  "plugins/voice/src/backend/engines/worker.ts":
    "speech engine child with an explicitly scrubbed environment; plugins/voice is listed only, not touched",
  "plugins/voice/src/backend/install/ffmpeg.ts":
    "ffmpeg -version probe with the passed scrubbed environment; plugins/voice is listed only, not touched",
  "plugins/voice/src/backend/install/plans.ts":
    "isolated node load check with the passed scrubbed environment; plugins/voice is listed only, not touched",
};

function read(path: string): string {
  return readFileSync(join(ROOT, path), "utf8");
}

function walk(path: string): string[] {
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

function backendFiles(): string[] {
  const roots = ["src/backend"];
  for (const entry of readdirSync(join(ROOT, "plugins"))) {
    const backend = `plugins/${entry}/src/backend`;
    if (existsSync(join(ROOT, backend))) roots.push(backend);
  }
  return roots.flatMap(walk).filter((file) => file !== BUILDER);
}

function startsProcess(text: string): boolean {
  return PROCESS_START.some((pattern) => pattern.test(text));
}

function usesBuilder(text: string): boolean {
  return /from\s+["'][^"']*childEnvironment["']/.test(text);
}

describe("one place builds the environment of every command", () => {
  it("every command the model, a session or a workspace can start goes through childEnvironment()", () => {
    const missing = backendFiles()
      .filter((file) => {
        const text = read(file);
        return startsProcess(text) && !usesBuilder(text) && !(file in ACCEPTED);
      });
    expect(missing).toEqual([]);
  });

  it("no command file passes process.env straight as the environment of a process", () => {
    const leaking = backendFiles()
      .filter((file) => {
        if (file in ACCEPTED) return false;
        const text = read(file);
        return startsProcess(text) && /(?:env\s*:\s*[^,\n]*process\.env)|\.\.\.\s*process\.env/.test(text);
      });
    expect(leaking).toEqual([]);
  });

  it("every accepted exception exists, still starts a process and explains itself", () => {
    for (const [file, reason] of Object.entries(ACCEPTED)) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
      expect(reason.trim().length, file).toBeGreaterThan(20);
      expect(startsProcess(read(file)), file).toBe(true);
      expect(usesBuilder(read(file)), `${file} now uses the builder; drop it from ACCEPTED`).toBe(
        false
      );
    }
  });

  it("the builder itself is the only definition of the allowlist", () => {
    const copies = backendFiles().filter((file) => /DEFAULT_SHELL_ENV_ALLOWLIST\s*=/.test(read(file)));
    expect(copies).toEqual([]);
    expect(read(BUILDER)).toContain("DEFAULT_SHELL_ENV_ALLOWLIST");
  });
});
