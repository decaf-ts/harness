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

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-escalation-ws-"));
const TOKEN = "escalation-human-token";
const human = { "x-harness-approval-token": TOKEN };

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "ask";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__APPROVAL__TOKEN = TOKEN;
delete process.env.HARNESS__SANDBOX__MODE;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

const WIDER = {
  sandbox_permissions: "danger-full-access",
  justification: "the server has no sandbox runner",
};

describe("harness server integration: one call, approved, in a wider mode", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let base = "";
  let registry: LibToolRegistry;
  let calls = 0;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "permission-escalation-http" },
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
    delete process.env.HARNESS__APPROVAL__TOKEN;
  });

  const newSession = async (): Promise<string> =>
    String(
      (await postJson<Record<string, any>>(`${base}/sessions`, {})).body.sessionId
    );
  const run = (id: string, name: string, args: Record<string, unknown>) =>
    registry
      .execute(id, [{ id: `call-${++calls}`, name, args }])
      .then((results) => results[0]);
  const made = (name: string) => join(workspaceRoot, name);
  const mkdir = (id: string, name: string, extra: object = {}) =>
    run(id, "shell", { argv: ["mkdir", name], cwd: workspaceRoot, ...extra });
  const pending = async (id: string): Promise<any[]> =>
    (await request<any[]>(`${base}/sessions/${id}/approvals`)).body;
  /** Waits for the prompt of session `id`, answers it and returns it. */
  async function answer(id: string, approved: boolean): Promise<any> {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const [asked] = await pending(id);
      if (asked) {
        await postJson(`${base}/approvals/${asked.id}`, { approved }, human);
        return asked;
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error("no approval was asked");
  }
  /** A call that has to fail without ever asking. */
  async function refused(id: string, call: Promise<any>): Promise<any> {
    const first = await Promise.race([
      call,
      new Promise((resolve) => setTimeout(() => resolve(undefined), 1000)),
    ]);
    if (!first) await answer(id, false);
    expect(first).toBeDefined();
    expect((first as any).isError).toBe(true);
    return first;
  }

  it("keeps an approved ordinary call refused without a sandbox runner", async () => {
    const id = await newSession();
    const call = mkdir(id, "plain");
    await answer(id, true);
    const result = await call;
    expect(result.content).toContain("SANDBOX_UNAVAILABLE");
    expect(result.content).toContain("sandbox_permissions");
    expect(existsSync(made("plain"))).toBe(false);
  });

  it("runs the approved wider call, and only that one", async () => {
    const id = await newSession();
    const wider = mkdir(id, "wider", WIDER);
    const asked = await answer(id, true);
    expect(asked.reason).toContain("without isolation");
    expect(asked.args.justification).toBe(WIDER.justification);
    expect((await wider).error).toBeUndefined();
    expect(existsSync(made("wider"))).toBe(true);
    const sessions = await libService<any>("harness-sessions");
    const recorded = (await sessions.history(id)).filter(
      (e: any) => e.type === "sandbox/policy"
    );
    expect(recorded.at(-1).payload.mode).toBe("danger-full-access");
    const later = mkdir(id, "later");
    await answer(id, true);
    expect((await later).isError).toBe(true);
    expect(existsSync(made("later"))).toBe(false);
  });

  it("does not widen a call running beside the approved one", async () => {
    const id = await newSession();
    const both = registry.execute(id, [
      { id: "beside-1", name: "shell", args: { argv: ["mkdir", "one"], cwd: workspaceRoot, ...WIDER } },
      { id: "beside-2", name: "shell", args: { argv: ["mkdir", "two"], cwd: workspaceRoot } },
    ]);
    await answer(id, true);
    await answer(id, true);
    await both;
    expect(existsSync(made("one"))).toBe(true);
    expect(existsSync(made("two"))).toBe(false);
  });

  it("keeps saying it runs unconfined when a later listener asks too", async () => {
    const bus = await libService<any>("harness-event-bus");
    const dispose = bus.register("tools/pre-execute", "bail", (payload: any) => {
      payload.ask = { reason: "a hook asks" };
      return undefined;
    });
    try {
      const id = await newSession();
      const call = mkdir(id, "hooked", WIDER);
      const asked = await answer(id, false);
      expect(asked.reason).toContain("without isolation");
      expect(asked.reason).toContain("a hook asks");
      await call;
    } finally {
      dispose();
    }
  });

  it("runs nothing when the user refuses or does not answer", async () => {
    const id = await newSession();
    const denied = mkdir(id, "denied", WIDER);
    await answer(id, false);
    expect((await denied).isError).toBe(true);
    const broker = await libService<any>("harness-approval-broker");
    broker.configure({ timeoutMs: 300 });
    try {
      expect((await mkdir(id, "silent", WIDER)).isError).toBe(true);
    } finally {
      broker.configure({ timeoutMs: 300_000 });
    }
    expect(existsSync(made("denied"))).toBe(false);
    expect(existsSync(made("silent"))).toBe(false);
  });

  it("asks in auto mode and under guard auto, and denies under guard never", async () => {
    const id = await newSession();
    const presets = await libService<any>("harness-permissions");
    await presets.select(id, "auto");
    const guard = registry.settings().guardMode;
    try {
      registry.configure({ guardMode: "auto" });
      const call = mkdir(id, "auto-guard", WIDER);
      await answer(id, false);
      expect((await call).isError).toBe(true);
      registry.configure({ guardMode: "never" });
      await refused(id, mkdir(id, "never-guard", WIDER));
    } finally {
      registry.configure({ guardMode: guard });
    }
    expect(existsSync(made("auto-guard"))).toBe(false);
    expect(existsSync(made("never-guard"))).toBe(false);
  });

  it("refuses without asking a narrower mode, no reason, or a child above its parent", async () => {
    const id = await newSession();
    await refused(id, mkdir(id, "narrow", { ...WIDER, sandbox_permissions: "read-only" }));
    await refused(id, mkdir(id, "mute", { sandbox_permissions: "danger-full-access" }));
    const sessions = await libService<any>("harness-sessions");
    const child = await sessions.createSession({
      parentSessionId: id,
      origin: "subagent",
    });
    await refused(id, mkdir(child.sessionId, "child", WIDER));
    for (const name of ["narrow", "mute", "child"]) {
      expect(existsSync(made(name))).toBe(false);
    }
  });

  it("widens nothing when nobody is there to check the request", async () => {
    const id = await newSession();
    const config = registry.settings();
    try {
      registry.configure({ approvalPolicy: undefined, guardMode: "auto" });
      const result = await mkdir(id, "unchecked", WIDER);
      expect(result.content).toContain("not approved");
    } finally {
      registry.configure(config);
    }
    expect(existsSync(made("unchecked"))).toBe(false);
  });

  it("widens a background job the same way", async () => {
    const id = await newSession();
    const call = run(id, "job_create", { argv: ["mkdir", "job"], cwd: workspaceRoot, ...WIDER });
    await answer(id, true);
    expect((await call).error).toBeUndefined();
    for (let attempt = 0; attempt < 50 && !existsSync(made("job")); attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(existsSync(made("job"))).toBe(true);
  });
});
