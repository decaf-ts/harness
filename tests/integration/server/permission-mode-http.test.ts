import "reflect-metadata";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { postJson, request, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  libService,
  type LibToolRegistry,
} from "./terminal-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-mode-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-mode-home-"));
const TOKEN = "mode-human-token";
const human = { "x-harness-approval-token": TOKEN };

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "ask";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__APPROVAL__TOKEN = TOKEN;
delete process.env.HARNESS__SANDBOX__MODE;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: the approval mode of a session", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let base = "";
  let registry: LibToolRegistry;
  let calls = 0;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "permission-mode-http" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
    });
    base = serverUrl(server);
    registry = await libService<LibToolRegistry>("harness-tools");
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__APPROVAL__TOKEN;
  });

  const newSession = async (): Promise<string> =>
    String(
      (await postJson<Record<string, any>>(`${base}/sessions`, {})).body.sessionId
    );
  const mode = async (id: string): Promise<string> =>
    (await request<Record<string, any>>(`${base}/sessions/${id}/permission`)).body
      .mode;
  const select = (id: string, value: string, headers = human) =>
    postJson<Record<string, any>>(
      `${base}/sessions/${id}/permission`,
      { mode: value },
      headers
    );
  const run = (id: string, name: string, args: Record<string, unknown>) =>
    registry.execute(id, [{ id: `call-${++calls}`, name, args }]);
  const write = (id: string, file: string) =>
    run(id, "fs_write", { path: file, content: "x" });

  /** Answers the one approval the page of session `id` would show. */
  async function answer(id: string, approved: boolean): Promise<string> {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const { body } = await request<Array<Record<string, any>>>(
        `${base}/sessions/${id}/approvals`
      );
      if (body.length) {
        await postJson(`${base}/approvals/${body[0].id}`, { approved }, human);
        return String(body[0].tool);
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error("no approval was asked");
  }

  it("edits the workspace without asking by default and asks before a command", async () => {
    const id = await newSession();
    expect(await mode(id)).toBe("edits");
    const [written] = await write(id, "default.txt");
    expect(written.isError).toBe(false);
    const command = run(id, "shell", { argv: ["ls"] });
    expect(await answer(id, false)).toBe("shell");
    expect((await command)[0].error?.code).toBe("APPROVAL_REJECTED");
  });

  it("asks before a change in agent mode, chosen before the first message", async () => {
    const id = "session-not-saved-yet";
    expect((await select(id, "agent")).body.mode).toBe("agent");
    const created = await postJson<Record<string, any>>(`${base}/sessions`, {
      sessionId: id,
      title: "Agent mode chosen first",
    });
    expect(created.status).toBe(201);
    const refused = write(id, "refused.txt");
    await answer(id, false);
    expect((await refused)[0].isError).toBe(true);
    expect(existsSync(join(workspaceRoot, "refused.txt"))).toBe(false);
    const allowed = write(id, "allowed.txt");
    await answer(id, true);
    expect((await allowed)[0].isError).toBe(false);
  });

  it("widens only for the human, narrows for anyone", async () => {
    const id = await newSession();
    expect((await select(id, "full", {} as typeof human)).status).toBe(401);
    expect(await mode(id)).toBe("edits");
    expect((await select(id, "agent", {} as typeof human)).body.mode).toBe(
      "agent"
    );
  });

  it("refuses an unknown mode", async () => {
    expect((await select(await newSession(), "root")).status).toBe(400);
  });

  it("asks the user before the model widens its mode, not before it narrows", async () => {
    const id = await newSession();
    const widen = run(id, "permission_preset", {
      action: "set",
      preset: "danger-full-access",
    });
    await answer(id, false);
    expect((await widen)[0].isError).toBe(true);
    expect(await mode(id)).toBe("edits");
    const [narrowed] = await run(id, "permission_preset", {
      action: "set",
      preset: "ask",
    });
    expect(narrowed.isError).toBe(false);
    expect(await mode(id)).toBe("agent");
  });

  it("applies the chosen mode again when the process lost it", async () => {
    const id = await newSession();
    await select(id, "full");
    const sandbox = await libService<any>("harness-sandbox-policy");
    sandbox.clearMode(id);
    const [result] = await write(id, "after-restart.txt");
    expect(result.isError).toBe(false);
    expect(sandbox.getMode(id)).toBe("danger-full-access");
  });

  it("gives a child the mode of its parent, never a wider one", async () => {
    const parent = await newSession();
    await select(parent, "agent");
    const sessions = await libService<any>("harness-sessions");
    const child = await sessions.createSession({
      parentSessionId: parent,
      origin: "subagent",
    });
    await select(child.sessionId, "full");
    expect(await mode(child.sessionId)).toBe("agent");
    const pending = write(child.sessionId, "child.txt");
    // The page of the parent shows what the child asks.
    await answer(parent, false);
    expect((await pending)[0].isError).toBe(true);
  });

  it("keeps asking under a full-access default nobody chose", async () => {
    const presets = await libService<any>("harness-permissions");
    const before = presets.defaultPreset;
    presets.setDefaultPreset("danger-full-access");
    try {
      const session = await newSession();
      const command = run(session, "shell", { argv: ["ls"] });
      expect(await answer(session, false)).toBe("shell");
      expect((await command)[0].isError).toBe(true);
    } finally {
      presets.setDefaultPreset(before);
    }
  });

  it("keeps a spawned subagent in the mode of its parent", async () => {
    const parent = await newSession();
    await select(parent, "agent");
    const subagents = await libService<any>("harness-subagents");
    const sessions = await libService<any>("harness-sessions");
    await subagents.spawn({ parentSessionId: parent, prompt: "hi" });
    const child = (await sessions.listSessions()).find(
      (s: any) => s.parentSessionId === parent
    );
    expect(await mode(child.sessionId)).toBe("agent");
  });

  it("tells the model every preset it can ask for", async () => {
    const presets = await libService<any>("harness-permissions");
    const { description } = registry.get("permission_preset");
    expect(presets.names.length).toBe(5);
    for (const name of presets.names) expect(description).toContain(name);
  });
});
