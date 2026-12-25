import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  Tool,
  type ToolExecutionContext,
  type ToolOutput,
} from "../../../src/backend/core/tools/Tool";
import type { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import type { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import type { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import {
  bootHarness,
  postJson,
  resetHarnessProcessState,
  serverUrl,
  sessionsApi,
  type SessionsApiLike,
} from "./server-support";

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-server-close-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-server-close-home-"));
const environment = { ...process.env };

class HoldTool extends Tool {
  override readonly name = "hold";
  override readonly description = "Runs until it is stopped";
  override readonly parameters = { type: "object", properties: {} };
  readonly held = new Set<string>();

  override async execute(
    _args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    this.held.add(context.sessionId);
    await new Promise<void>((resolve) => {
      if (context.signal?.aborted) return resolve();
      context.signal?.addEventListener("abort", () => resolve(), { once: true });
    });
    this.held.delete(context.sessionId);
    throw new Error("stopped");
  }
}

describe("Closing the server", () => {
  let server: Awaited<ReturnType<typeof bootHarness>> | undefined;
  let baseUrl = "";
  let api: SessionsApiLike;
  let sessions: SessionLogService;
  let llm: MockLlmService;
  let hold: HoldTool;
  let release: (() => void) | undefined;
  let closed = false;

  beforeAll(() => {
    process.env.HARNESS__HOME = harnessHome;
    process.env.HARNESS__LLM__PROVIDER = "mock";
    process.env.HARNESS__GUARD = "auto";
    process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
  });

  afterAll(async () => {
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    for (const key of Object.keys(process.env)) if (!(key in environment)) delete process.env[key];
    Object.assign(process.env, environment);
  });

  afterEach(async () => {
    if (server && !closed) await server.close();
    server = undefined;
    closed = false;
    release?.();
    release = undefined;
  });

  const start = async (): Promise<void> => {
    resetHarnessProcessState();
    server = await bootHarness({
      persistence: { adapter: "ram", alias: `harness-close-${randomUUID()}` },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);
    api = await sessionsApi(server);
    sessions = Service.get<SessionLogService>("harness-sessions");
    hold = new HoldTool();
    release = (Service.get("harness-tools") as ToolRegistry).register(hold);
    llm = (Service.get("harness-llm") as LlmSelector).providerService as MockLlmService;
  };

  const open = async (): Promise<string> =>
    (await sessions.createSession({ title: "close", provider: "mock", model: "mock-model" })).sessionId;

  const holdCall = (id: string): void =>
    llm.enqueue({
      toolCalls: [{ id, name: "hold", arguments: "{}" }],
      finishReason: "tool-calls",
    });

  it("ends the running turn before close resolves", async () => {
    await start();
    const id = await open();
    holdCall(`call-${randomUUID()}`);
    const sent = await postJson(`${baseUrl}/sessions/${id}/messages`, { content: "hold" });
    expect(sent.status).toBe(201);
    await waitFor(() => hold.held.has(id), Boolean, 10000);
    await server!.close();
    closed = true;
    // The turn ends with the close, before it resolves.
    expect(hold.held.has(id)).toBe(false);
    expect(sessions.isTurnRunning(id)).toBe(false);
  });

  it("stores a waiting message as stopped when the server closes", async () => {
    await start();
    const id = await open();
    holdCall(`call-${randomUUID()}`);
    const first = await postJson<Record<string, any>>(`${baseUrl}/sessions/${id}/messages`, {
      content: "first",
    });
    expect(first.status).toBe(201);
    await waitFor(() => hold.held.has(id), Boolean, 10000);
    const waiting = await postJson<Record<string, any>>(`${baseUrl}/sessions/${id}/messages`, {
      content: "second",
    });
    expect(waiting.status).toBe(201);
    const waitingId = waiting.body.messageId as string;
    await server!.close();
    closed = true;
    await api.whenIdle(id);
    const history = await sessions.history(id);
    const stored = history.filter((event) => event.type === "user/message");
    expect(stored.find((event) => event.payload?.["id"] === waitingId)?.payload).toMatchObject({
      id: waitingId,
      role: "user",
      content: "second",
      stopped: true,
    });
    expect(
      history.filter((event) => event.type === "turn/start").map((event) => event.payload?.["inputId"])
    ).not.toContain(waitingId);
  });
});
