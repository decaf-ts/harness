import "reflect-metadata";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { postJson, request } from "../../server/server-support";
import { libService } from "../../server/terminal-server-support";
import {
  bootHooksServer,
  configureHooks,
  hookConfig,
  readHookLog,
  runTurn,
  stopTurn,
  toolCallTurn,
  writeHookScript,
} from "./hooks-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-hooks-store-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-hooks-store-home-"));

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
process.env.HARNESS__SANDBOX__MODE = "danger-full-access";
process.env.HOME = harnessHome;

describe("hooks store routes", () => {
  let harness: Awaited<ReturnType<typeof bootHooksServer>>;
  let baseUrl = "";
  let workspaceId = "";

  beforeAll(async () => {
    harness = await bootHooksServer();
    baseUrl = harness.baseUrl;
    await configureHooks(harness.server, hookConfig([]));
    const registry = await libService<any>("harness-workspace-registry");
    const created = await registry.create({ path: workspaceRoot });
    workspaceId = created.workspace.workspaceId;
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

  const list = async (query = "") =>
    (await request<any>(`${baseUrl}/hooks/entries${query}`)).body;

  const shell = (id: string) => [
    toolCallTurn(id, "shell", { argv: ["echo", "ran"] }),
    stopTurn(),
  ];

  it("runs a confirmed user hook, and stops running it once switched off", async () => {
    const hook = writeHookScript(join(workspaceRoot, "user"), "pre.js", "log({ ran: true });");
    const made = await postJson<any>(`${baseUrl}/hooks/entries`, {
      event: "PreToolUse",
      command: hook.command,
    });
    expect(made.body).toMatchObject({ enabled: false, origin: "created" });
    await runTurn(baseUrl, "off", shell("call-off"));
    expect(readHookLog(hook.logPath)).toHaveLength(0);

    const unconfirmed = await postJson<any>(`${baseUrl}/hooks/entries/${made.body.id}`, { enabled: true });
    expect([unconfirmed.status, unconfirmed.body.code]).toEqual([400, "confirmationRequired"]);
    const on = await postJson<any>(`${baseUrl}/hooks/entries/${made.body.id}`, { enabled: true, confirmed: true });
    expect(on.body.enabled).toBe(true);
    await runTurn(baseUrl, "on", shell("call-on"));
    expect(readHookLog(hook.logPath)).toHaveLength(1);

    const again = await postJson<any>(`${baseUrl}/hooks/entries`, { event: "PreToolUse", command: hook.command });
    expect([again.status, again.body.code]).toEqual([409, "duplicate"]);
    const removed = await request<any>(`${baseUrl}/hooks/entries/${made.body.id}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    expect(removed.status).toBe(200);
    expect((await list()).entries).toEqual([]);
  });

  it("saves and runs a project hook, and rejects an unknown project", async () => {
    const hook = writeHookScript(join(workspaceRoot, "project"), "pre.js", "log({ ran: true });");
    const made = await postJson<any>(`${baseUrl}/hooks/entries`, {
      workspaceId,
      event: "PreToolUse",
      command: hook.command,
      confirmed: true,
    });
    expect(made.status).toBe(200);
    const listing = await list(`?workspaceId=${workspaceId}`);
    expect(listing.projects.map((project: any) => project.id)).toContain(workspaceId);
    expect(listing.entries).toHaveLength(1);
    expect(listing.projectFile).toMatchObject({ trusted: true, commands: [hook.command] });
    await runTurn(baseUrl, "project", shell("call-project"));
    expect(readHookLog(hook.logPath)).toHaveLength(1);

    const unknown = await request<any>(`${baseUrl}/hooks/entries?workspaceId=nope`);
    expect([unknown.status, unknown.body.code]).toEqual([404, "unknownProject"]);
  });

  it("generates no model route that would write a hook or a trust record", async () => {
    const made = await postJson<any>(`${baseUrl}/hooks/entries`, { event: "Stop", command: "echo unrouted" });
    for (const route of ["harness-hooks-user", "harness-hooks-trust"]) {
      expect((await request(`${baseUrl}/${route}/${made.body.id}`)).status).toBe(404);
      const write = await postJson(`${baseUrl}/${route}`, { id: "x", hook: "{}", order: 0 });
      expect(write.status).toBe(404);
    }
    await request(`${baseUrl}/hooks/entries/${made.body.id}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
  });

  it("imports a Claude Code hook switched off", async () => {
    mkdirSync(join(harnessHome, ".claude"), { recursive: true });
    writeFileSync(
      join(harnessHome, ".claude", "settings.json"),
      JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: "echo legacy" }] }] } })
    );
    const [candidate] = (await list()).legacy;
    expect(candidate).toMatchObject({ harness: "claude-code", command: "echo legacy" });
    const imported = await postJson<any>(`${baseUrl}/hooks/import`, {
      candidateId: candidate.candidateId,
      enabled: true,
      confirmed: true,
    });
    expect(imported.body).toMatchObject({ enabled: false, origin: "imported" });
  });
});
