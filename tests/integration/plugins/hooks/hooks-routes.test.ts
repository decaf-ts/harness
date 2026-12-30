import "reflect-metadata";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { postJson, request } from "../../server/server-support";
import {
  HOOKS_PLUGIN,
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

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-hooks-routes-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-hooks-routes-home-"));

const ENV_KEYS = [
  "HARNESS__HOME",
  "HARNESS__LLM__PROVIDER",
  "HARNESS__GUARD",
  "HARNESS__TOOLS__WORKSPACE_ROOT",
  "HARNESS__SANDBOX__MODE",
  "HARNESS__AUTH__TOKEN",
  "HOME",
] as const;
const ORIGINAL_ENV = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]])
);
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__SANDBOX__MODE = "danger-full-access";
process.env.HOME = harnessHome;

function dirFor(name: string): string {
  const directory = join(workspaceRoot, name);
  mkdirSync(directory, { recursive: true });
  return directory;
}

function sha256Of(file: string): string {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

describe("hooks routes integration", () => {
  let harness: Awaited<ReturnType<typeof bootHooksServer>>;
  let server: any;
  let baseUrl = "";

  beforeAll(async () => {
    harness = await bootHooksServer();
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
    rmSync(harnessHome, { recursive: true, force: true });
  });

  it("C17 default sources are listed and inert", async () => {
    const dir = dirFor("c17");
    const hook = writeHookScript(
      dir,
      "pre-tool.js",
      "log({ payload }); process.stderr.write('should not run'); process.exitCode = 2;"
    );
    const projectFile = join(workspaceRoot, ".claude", "settings.json");
    writeConfigFile(join(workspaceRoot, ".claude"), "settings.json", {
      PreToolUse: [
        { matcher: "Bash", hooks: [{ type: "command", command: hook.command }] },
      ],
    });
    await configureHooks(
      server,
      hookConfig(
        [
          { id: "user-claude-code", scope: "user", path: "~/.claude/settings.json" },
          {
            id: "project-claude-code",
            scope: "project",
            path: "<workspace>/.claude/settings.json",
          },
        ],
        { enabled: false, defaultTimeoutSec: 600, stderrSummaryMaxChars: 500, maxStopContinuations: 3 }
      )
    );
    const response = await request<Record<string, any>>(
      `${baseUrl}/hooks/sources?workspace=${encodeURIComponent(workspaceRoot)}`
    );
    expect(response.status).toBe(200);
    const rows = response.body.sources;
    expect(rows).toHaveLength(2);
    const user = rows.find((row: any) => row.scope === "user");
    const project = rows.find((row: any) => row.scope === "project");
    expect(user.path).toBe("~/.claude/settings.json");
    expect(user.status).toBe("missing");
    expect(project.path).toBe("<workspace>/.claude/settings.json");
    expect(project.status).toBe("untrusted");
    expect(project.resolvedPath).toBe(projectFile);
    expect(JSON.stringify(project.commands ?? [])).toContain(hook.command);
    expect(response.body.settings.enabled).toBe(false);
    expect(typeof response.body.workspace).toBe("string");
    expect(Array.isArray(response.body.commands)).toBe(true);

    const turn = await runTurn(baseUrl, "hooks off", [
      toolCallTurn("call-c17", "shell", { argv: ["echo", "ran"] }),
      stopTurn(),
    ]);
    const toolResult = turn.events.find(
      (event) => event.type === "tool/result"
    );
    expect(toolResult?.payload.result.isError).toBe(false);
    expect(readHookLog(hook.logPath)).toHaveLength(0);
  });

  it("C19 invalid hooks config returns 400", async () => {
    const defaults = {
      enabled: true,
      defaultTimeoutSec: 30,
      stderrSummaryMaxChars: 500,
      maxStopContinuations: 3,
      envPassthrough: [],
      projectDir: "",
      pluginRoot: "",
      sources: [
        {
          id: "user-test",
          scope: "user",
          dialect: "claude-code",
          path: join(workspaceRoot, "c19-hooks.json"),
        },
      ],
    };
    const invalid: Array<Record<string, unknown>> = [
      { ...defaults, defaultTimeoutSec: 0 },
      { ...defaults, defaultTimeoutSec: 601 },
      { ...defaults, defaultTimeoutSec: 1.5 },
      { ...defaults, stderrSummaryMaxChars: 99 },
      { ...defaults, stderrSummaryMaxChars: 10001 },
      { ...defaults, maxStopContinuations: 11 },
      { ...defaults, envPassthrough: ["lower"] },
      { ...defaults, envPassthrough: ["OPENAI_API_KEY"] },
      {
        ...defaults,
        sources: [
          {
            id: "relative",
            scope: "user",
            dialect: "claude-code",
            path: "relative/hooks.json",
          },
        ],
      },
    ];
    for (const config of invalid) {
      const response = await postJson(
        `${baseUrl}/plugins/${encodeURIComponent(HOOKS_PLUGIN)}/config`,
        config
      );
      expect(response.status).toBe(400);
    }
    const valid = await postJson(
      `${baseUrl}/plugins/${encodeURIComponent(HOOKS_PLUGIN)}/config`,
      {
        ...defaults,
        defaultTimeoutSec: 600,
        stderrSummaryMaxChars: 10000,
        maxStopContinuations: 10,
        envPassthrough: ["MY_VAR"],
      }
    );
    expect(valid.status).toBe(201);
  });

  it("C20 trust binds to the file sha256", async () => {
    const dir = dirFor("c20");
    const hook = writeHookScript(
      dir,
      "pre-tool.js",
      "log({ payload }); process.stderr.write('untrusted says no'); process.exitCode = 2;"
    );
    const sourceFile = join(dir, "project-hooks.json");
    writeConfigFile(dir, "project-hooks.json", {
      PreToolUse: [
        { matcher: "Bash", hooks: [{ type: "command", command: hook.command }] },
      ],
    });
    await configureHooks(
      server,
      hookConfig([
        { id: "project-test", scope: "project", path: sourceFile },
      ])
    );
    const listing = await request<Record<string, any>>(
      `${baseUrl}/hooks/sources?workspace=${encodeURIComponent(workspaceRoot)}`
    );
    expect(listing.status).toBe(200);
    const row = listing.body.sources.find(
      (source: any) => source.id === "project-test"
    );
    expect(row.status).toBe("untrusted");
    expect(row.sha256).toBe(sha256Of(sourceFile));
    expect(row.commands).toEqual([hook.command]);

    const before = await runTurn(baseUrl, "untrusted call", [
      toolCallTurn("call-c20-a", "shell", { argv: ["echo", "ran"] }),
      stopTurn(),
    ]);
    expect(
      before.events.find((event) => event.type === "tool/result")?.payload
        .result.isError
    ).toBe(false);
    expect(readHookLog(hook.logPath)).toHaveLength(0);

    const stale = await postJson(`${baseUrl}/hooks/trust`, {
      workspace: workspaceRoot,
      sourceId: "project-test",
      sha256: "0".repeat(64),
    });
    expect(stale.status).toBe(400);

    const trusted = await postJson(`${baseUrl}/hooks/trust`, {
      workspace: workspaceRoot,
      sourceId: "project-test",
      sha256: row.sha256,
    });
    expect(trusted.status).toBe(200);
    expect(trusted.body.trusted).toBe(true);

    const after = await runTurn(baseUrl, "trusted call", [
      toolCallTurn("call-c20-b", "shell", { argv: ["echo", "ran"] }),
      stopTurn(),
    ]);
    const denied = after.events.find(
      (event) => event.type === "tool/result"
    );
    expect(denied?.payload.result.error.message).toBe("untrusted says no");
    expect(readHookLog(hook.logPath).length).toBeGreaterThan(0);

    const unknown = await postJson(`${baseUrl}/hooks/trust`, {
      workspace: workspaceRoot,
      sourceId: "missing-source",
      sha256: "0".repeat(64),
    });
    expect(unknown.status).toBe(404);

    const untrusted = await request(`${baseUrl}/hooks/trust`, {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        workspace: workspaceRoot,
        sourceId: "project-test",
      }),
    });
    expect(untrusted.status).toBe(200);
    expect(untrusted.body.trusted).toBe(false);
    const missing = await request(`${baseUrl}/hooks/trust`, {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        workspace: workspaceRoot,
        sourceId: "project-test",
      }),
    });
    expect(missing.status).toBe(404);
  });

  it("C21 a changed project file loses trust", async () => {
    const dir = dirFor("c21");
    const hook = writeHookScript(
      dir,
      "pre-tool.js",
      "process.stderr.write('changed says no'); process.exitCode = 2;"
    );
    const sourceFile = join(dir, "project-hooks.json");
    writeConfigFile(dir, "project-hooks.json", {
      PreToolUse: [
        { matcher: "Bash", hooks: [{ type: "command", command: hook.command }] },
      ],
    });
    await configureHooks(
      server,
      hookConfig([{ id: "project-change", scope: "project", path: sourceFile }])
    );
    expect(
      (
        await postJson(`${baseUrl}/hooks/trust`, {
          workspace: workspaceRoot,
          sourceId: "project-change",
          sha256: sha256Of(sourceFile),
        })
      ).status
    ).toBe(200);

    appendFileSync(sourceFile, "\n", "utf8");
    const listing = await request<Record<string, any>>(
      `${baseUrl}/hooks/sources?workspace=${encodeURIComponent(workspaceRoot)}`
    );
    const row = listing.body.sources.find(
      (source: any) => source.id === "project-change"
    );
    expect(row.status).toBe("untrusted");

    const result = await runTurn(baseUrl, "changed file", [
      toolCallTurn("call-c21", "shell", { argv: ["echo", "ran"] }),
      stopTurn(),
    ]);
    expect(
      result.events.find((event) => event.type === "tool/result")?.payload
        .result.isError
    ).toBe(false);
  });

  it("C22 settings and sources reload without restart", async () => {
    const dir = dirFor("c22");
    const logV1 = join(dir, "v1.log");
    const logV2 = join(dir, "v2.log");
    const logB = join(dir, "b.log");
    writeFileSync(
      join(dir, "v1.js"),
      `require('fs').appendFileSync(${JSON.stringify(logV1)}, 'v1\\n');`,
      "utf8"
    );
    writeFileSync(
      join(dir, "v2.js"),
      `require('fs').appendFileSync(${JSON.stringify(logV2)}, 'v2\\n');`,
      "utf8"
    );
    writeFileSync(
      join(dir, "b.js"),
      `require('fs').appendFileSync(${JSON.stringify(logB)}, 'b\\n');`,
      "utf8"
    );
    const sourceFile = join(dir, "reload-hooks.json");
    const commandV1 = `node ${JSON.stringify(join(dir, "v1.js"))}`;
    const commandV2 = `node ${JSON.stringify(join(dir, "v2.js"))}`;
    const commandB = `node ${JSON.stringify(join(dir, "b.js"))}`;
    writeConfigFile(dir, "reload-hooks.json", {
      PreToolUse: [
        { matcher: "Bash", hooks: [{ type: "command", command: commandV1 }] },
      ],
    });
    await configureHooks(
      server,
      hookConfig([{ id: "reload-a", path: sourceFile }])
    );
    await runTurn(baseUrl, "first reload", [
      toolCallTurn("call-c22-a", "shell", { argv: ["echo", "a"] }),
      stopTurn(),
    ]);
    expect(existsSync(logV1)).toBe(true);
    expect(existsSync(logV2)).toBe(false);

    writeConfigFile(dir, "reload-hooks.json", {
      PreToolUse: [
        { matcher: "Bash", hooks: [{ type: "command", command: commandV2 }] },
      ],
    });
    await runTurn(baseUrl, "edited source", [
      toolCallTurn("call-c22-b", "shell", { argv: ["echo", "b"] }),
      stopTurn(),
    ]);
    expect(existsSync(logV2)).toBe(true);

    const sourceB = join(dir, "source-b.json");
    writeConfigFile(dir, "source-b.json", {
      PreToolUse: [
        { matcher: "Bash", hooks: [{ type: "command", command: commandB }] },
      ],
    });
    await configureHooks(
      server,
      hookConfig([
        { id: "reload-a", path: sourceFile },
        { id: "reload-b", path: sourceB },
      ])
    );
    await runTurn(baseUrl, "saved settings", [
      toolCallTurn("call-c22-c", "shell", { argv: ["echo", "c"] }),
      stopTurn(),
    ]);
    expect(existsSync(logB)).toBe(true);
  });

});
