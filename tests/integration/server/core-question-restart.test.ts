import "reflect-metadata";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import type { InteractionService } from "../../../src/backend/core/interaction/InteractionService";
import type { SessionSecretService } from "../../../src/backend/core/interaction/SessionSecretService";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import {
  bootHarness,
  postJson,
  request,
  resetHarnessProcessState,
  serverUrl,
} from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const SECRET = "fake-server-restart-secret-553";
const root = mkdtempSync(join(tmpdir(), "harness-question-restart-"));
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-question-restart-ws-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

function storageText(): string {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => readFileSync(join(entry.parentPath, entry.name), "utf8"))
    .join("\n");
}

describe("harness server integration: questions across a restart", () => {
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let base = "";

  async function boot(): Promise<void> {
    server = await bootHarness({
      persistence: { adapter: "fs", alias: "core-question-restart", root } as any,
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    base = serverUrl(server);
  }

  async function reboot(): Promise<void> {
    await server.close();
    resetHarnessProcessState();
    await boot();
  }

  beforeAll(async () => {
    await boot();
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(root);
    await removeDir(workspaceRoot);
  });

  async function createSession(title: string): Promise<string> {
    const created = await postJson<Record<string, any>>(`${base}/sessions`, {
      title,
    });
    expect(created.status).toBe(201);
    return created.body.sessionId as string;
  }

  async function pendingOf(sessionId: string): Promise<Array<Record<string, any>>> {
    const response = await request<Array<Record<string, any>>>(
      `${base}/interactions?sessionId=${sessionId}`
    );
    expect(response.status).toBe(200);
    return response.body;
  }

  async function eventsOf(sessionId: string): Promise<Array<Record<string, any>>> {
    const response = await request<Array<Record<string, any>>>(
      `${base}/sessions/${sessionId}/events`
    );
    expect(response.status).toBe(200);
    return response.body;
  }

  async function answer(
    id: string
  ): Promise<{ status: number; body: Record<string, any> }> {
    return postJson<Record<string, any>>(`${base}/interactions/${id}/answer`, {
      answer: { answers: [{ selected: [], custom: SECRET }] },
    });
  }

  function secretEnvironment(sessionId: string): Record<string, string> {
    return Service.get<SessionSecretService>(
      "harness-session-secrets"
    ).environment(sessionId);
  }

  it("a clean stop settles the pending row, and the next boot lists none and refuses the answer", async () => {
    const sessionId = await createSession("clean restart");
    const interactions = Service.get<InteractionService>("harness-interactions");
    const row = await interactions.create({
      sessionId,
      kind: "question",
      payload: { questions: [{ question: "Password?", secret: true }] },
    });
    await waitFor(
      () => pendingOf(sessionId),
      (rows) => rows.length === 1 && rows[0].id === row.id
    );
    expect(storageText()).toContain(row.id);
    expect(storageText()).toContain('"status":"pending"');

    await reboot();

    expect(await pendingOf(sessionId)).toEqual([]);
    const events = await eventsOf(sessionId);
    const cancelled = events.find(
      (event) =>
        event.type === "interaction/cancelled" &&
        event.payload?.interaction?.id === row.id
    );
    expect(cancelled?.payload?.interaction).toMatchObject({
      status: "cancelled",
      reason: "server stopped",
    });
    const refused = await answer(row.id);
    expect(refused.status).toBe(409);
    expect(secretEnvironment(sessionId)).toEqual({});
    expect(storageText()).not.toContain(SECRET);
  });

  it("the boot after a crash settles the row left pending by the crashed server", async () => {
    const sessionId = await createSession("crash restart");
    const interactions = Service.get<InteractionService>("harness-interactions");
    const row = await interactions.create({
      sessionId,
      kind: "question",
      payload: { questions: [{ question: "Password?", secret: true }] },
    });
    const repo = (interactions as any).repo();
    const stored = await repo.read(row.id);
    stored.waiter = {
      pid: 999999,
      startedAt: "proc:1",
      host: hostname(),
      token: "crashed-server-token",
    };
    await repo.update(stored);
    // The waiter is gone, as after a crash before the server could settle.
    (interactions as any).pending.clear();

    await reboot();

    expect(await pendingOf(sessionId)).toEqual([]);
    const events = await eventsOf(sessionId);
    const cancelled = events.find(
      (event) =>
        event.type === "interaction/cancelled" &&
        event.payload?.interaction?.id === row.id
    );
    expect(cancelled?.payload?.interaction).toMatchObject({
      status: "cancelled",
      reason: "server stopped",
    });
    const refused = await answer(row.id);
    expect(refused.status).toBe(409);
    expect(secretEnvironment(sessionId)).toEqual({});
    expect(storageText()).not.toContain(SECRET);
  });
});
