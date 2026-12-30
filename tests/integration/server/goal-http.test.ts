import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import {
  bootHarness,
  request,
  serverUrl,
} from "./server-support";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import type { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import {
  Tool,
  type ToolExecutionContext,
  type ToolOutput,
} from "../../../src/backend/core/tools/Tool";
import type { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "goal-http-bearer-token";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-goal-http-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-goal-http-home-"));
const bearer = { authorization: `Bearer ${TOKEN}` };
const jsonHeaders = { "content-type": "application/json", ...bearer };

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

/** Holds the goal round until the turn is cancelled. */
class HoldTool extends Tool {
  readonly name = "hold";
  readonly description = "Holds until stopped";
  readonly parameters = { type: "object", properties: {} };
  readonly held = new Set<string>();

  async execute(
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

interface GoalView {
  id: string;
  revision: number;
  objective: string;
  phase: string;
  activation: string;
}

async function send<T = any>(
  method: string,
  url: string,
  body?: unknown,
  headers: Record<string, string> = jsonHeaders
) {
  return request<T>(url, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

describe("goal HTTP routes over a running harness", () => {
  const hold = new HoldTool();
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";

  const llm = (): MockLlmService =>
    (Service.get("harness-llm") as LlmSelector).providerService as MockLlmService;

  const createSession = async (title: string): Promise<string> => {
    const created = await send<{ sessionId: string }>("POST", `${baseUrl}/sessions`, {
      title,
      provider: "mock",
      model: "mock-model",
    });
    expect(created.status).toBe(201);
    return created.body.sessionId;
  };

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: `goal-http-${randomUUID()}` },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);
    const tools = Service.get("harness-tools") as ToolRegistry;
    tools.register(hold);
  });

  afterEach(async () => {
    for (const token of [...hold.held]) {
      await send("POST", `${baseUrl}/sessions/${encodeURIComponent(token)}/turns/current/cancel`, {});
    }
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  it("guards the goal routes like /goal and answers the full lifecycle", async () => {
    const sessionId = await createSession("Goal HTTP");

    const anonymous = await send<GoalView>("GET", `${baseUrl}/sessions/${sessionId}/goal`, undefined, {
      "content-type": "application/json",
    });
    expect(anonymous.status).toBe(401);

    const empty = await send<GoalView | null>("GET", `${baseUrl}/sessions/${sessionId}/goal`);
    expect(empty.status).toBe(200);
    expect(empty.body ?? null).toBeNull();

    const unknown = await send("GET", `${baseUrl}/sessions/no-such-session/goal`);
    expect(unknown.status).toBe(404);

    const invalidRef = await send("POST", `${baseUrl}/sessions/${sessionId}/goal/pause`, {});
    expect(invalidRef.status).toBe(400);

    llm().enqueue({
      toolCalls: [{ id: "call-hold", name: "hold", arguments: "{}" }],
      finishReason: "tool-calls",
    });
    const created = await send(
      "POST",
      `${baseUrl}/sessions/${sessionId}/commands`,
      { line: "/goal Ship the redesign" }
    );
    expect(created.status).toBe(200);
    expect(created.body.result?.kind).toBe("success");
    await waitFor(() => hold.held.has(sessionId), Boolean, 10000);

    const active = await send<GoalView>("GET", `${baseUrl}/sessions/${sessionId}/goal`);
    expect(active.status).toBe(200);
    expect(active.body).toMatchObject({
      objective: "Ship the redesign",
      phase: "active",
      activation: "armed",
    });
    const first = active.body!;

    const edited = await send<GoalView>(
      "POST",
      `${baseUrl}/sessions/${sessionId}/goal/edit`,
      { id: first.id, revision: first.revision, objective: "Ship it" }
    );
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({
      id: first.id,
      revision: first.revision + 1,
      objective: "Ship it",
      phase: "active",
      activation: "armed",
    });

    const stale = await send(
      "POST",
      `${baseUrl}/sessions/${sessionId}/goal/pause`,
      { id: first.id, revision: first.revision }
    );
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({
      reason: "GOAL_STALE_REVISION",
      code: "GOAL_STALE_REVISION",
    });

    const paused = await send<GoalView>(
      "POST",
      `${baseUrl}/sessions/${sessionId}/goal/pause`,
      { id: first.id, revision: edited.body.revision }
    );
    expect(paused.status).toBe(200);
    expect(paused.body).toMatchObject({ phase: "paused", activation: "disarmed" });

    const resumed = await send<GoalView>(
      "POST",
      `${baseUrl}/sessions/${sessionId}/goal/resume`,
      { id: first.id, revision: paused.body.revision }
    );
    expect(resumed.status).toBe(200);
    expect(resumed.body).toMatchObject({ phase: "active", activation: "armed" });

    const cleared = await send<{ id: string; revision: number }>(
      "POST",
      `${baseUrl}/sessions/${sessionId}/goal/clear`,
      { id: first.id, revision: resumed.body.revision }
    );
    expect(cleared.status).toBe(200);
    expect(cleared.body).toEqual({ id: first.id, revision: resumed.body.revision + 1 });

    const clearedView = await send<GoalView | null>(
      "GET",
      `${baseUrl}/sessions/${sessionId}/goal`
    );
    expect(clearedView.status).toBe(200);
    expect(clearedView.body ?? null).toBeNull();
  });
});
