import "reflect-metadata";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  bootHooksServer,
  configureHooks,
  hookConfig,
  readHookLog,
  runTurn,
  stopTurn,
  toolCallTurn,
  writeConfigFile,
  writeHookScript,
} from "./hooks-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-hooks-sandbox-ws-"));
const outsideDir = mkdtempSync(join(tmpdir(), "harness-hooks-sandbox-out-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-hooks-sandbox-home-"));
const SANDBOX_BWRAP_PLUGIN = "@decaf-ts/harness-sandbox-bwrap";

const BWRAP_PROBE_ARGS = [
  "--ro-bind",
  "/",
  "/",
  "--dev",
  "/dev",
  "--unshare-pid",
  "--proc",
  "/proc",
  "--die-with-parent",
  "--",
  "true",
];

function hasUsableBwrap(): boolean {
  try {
    const probe = spawnSync("bwrap", BWRAP_PROBE_ARGS, {
      stdio: "ignore",
      timeout: 5_000,
    });
    return probe.status === 0;
  } catch {
    return false;
  }
}

const itWhenBwrap = hasUsableBwrap() ? it : it.skip;

const ENV_KEYS = [
  "HARNESS__HOME",
  "HARNESS__LLM__PROVIDER",
  "HARNESS__GUARD",
  "HARNESS__TOOLS__WORKSPACE_ROOT",
  "HARNESS__SANDBOX__MODE",
  "HOME",
] as const;
const ORIGINAL_ENV = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]])
);
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__SANDBOX__MODE = "workspace-write";
process.env.HOME = harnessHome;

describe("hooks sandbox integration", () => {
  let harness: Awaited<ReturnType<typeof bootHooksServer>>;
  let server: any;
  let baseUrl = "";

  beforeAll(async () => {
    harness = await bootHooksServer([SANDBOX_BWRAP_PLUGIN]);
    server = harness.server;
    baseUrl = harness.baseUrl;
  });

  afterAll(async () => {
    await harness?.close();
    for (const key of ENV_KEYS) {
      const original = ORIGINAL_ENV[key];
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    }
    rmSync(workspaceRoot, { recursive: true, force: true });
    rmSync(outsideDir, { recursive: true, force: true });
    rmSync(harnessHome, { recursive: true, force: true });
  });

  itWhenBwrap("C30 hooks run inside the bwrap sandbox", async () => {
    const dir = join(workspaceRoot, "c30");
    mkdirSync(dir, { recursive: true });
    const hookInside = join(dir, "c30-hook-inside.txt");
    const hookOutside = join(outsideDir, "c30-hook-outside.txt");
    const preTool = writeHookScript(
      dir,
      "pre-tool.js",
      `const fs = require("fs");
      let insideOk = false;
      let insideError = null;
      let outsideError = null;
      try {
        fs.writeFileSync(${JSON.stringify(hookInside)}, "inside");
        insideOk = true;
      } catch (error) {
        insideError = String(error && error.code ? error.code : error);
      }
      try {
        fs.writeFileSync(${JSON.stringify(hookOutside)}, "outside");
      } catch (error) {
        outsideError = String(error && error.code ? error.code : error);
      }
      log({ payload, insideOk, outsideError });`
    );
    const file = writeConfigFile(dir, "hooks.json", {
      PreToolUse: [
        {
          matcher: "Bash",
          hooks: [{ type: "command", command: preTool.command }],
        },
      ],
    });
    await configureHooks(server, hookConfig([{ path: file }]));

    const shellInside = join(workspaceRoot, "c30-shell-inside.txt");
    const shellOutside = join(outsideDir, "c30-shell-outside.txt");
    const insideTurn = await runTurn(baseUrl, "shell inside", [
      toolCallTurn("c30-shell-in", "shell", {
        argv: [
          "node",
          "-e",
          `require('fs').writeFileSync(${JSON.stringify(shellInside)}, 'shell')`,
        ],
      }),
      stopTurn(),
    ]);
    const insideResult = insideTurn.events.find(
      (event) => event.type === "tool/result"
    );
    expect(insideResult?.payload.result.isError).toBe(false);
    expect(existsSync(shellInside)).toBe(true);

    const outsideTurn = await runTurn(baseUrl, "shell outside", [
      toolCallTurn("c30-shell-out", "shell", {
        argv: [
          "node",
          "-e",
          `require('fs').writeFileSync(${JSON.stringify(shellOutside)}, 'shell')`,
        ],
      }),
      stopTurn(),
    ]);
    const outsideResult = outsideTurn.events.find(
      (event) => event.type === "tool/result"
    );
    expect(outsideResult?.payload.result.meta.code).toBe(1);
    expect(String(outsideResult?.payload.result.content)).toContain("ENOENT");
    expect(outsideResult?.payload.result.meta.sandbox).toBe("workspace-write");
    expect(outsideResult?.payload.result.meta.sandboxEnforcement).toBe("full");
    expect(existsSync(shellOutside)).toBe(false);

    const entries = readHookLog(preTool.logPath);
    expect(entries.length).toBeGreaterThanOrEqual(2);
    for (const entry of entries) {
      expect(entry.insideOk).toBe(true);
      expect(entry.outsideError).toBe("ENOENT");
      expect(entry.payload.tool_name).toBe("Bash");
    }
    expect(existsSync(hookInside)).toBe(true);
    expect(existsSync(hookOutside)).toBe(false);
  });
});
