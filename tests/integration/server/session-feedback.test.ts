import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request, serverUrl, type JsonResponse } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-session-feedback-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-session-feedback-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

interface SessionView {
  sessionId: string;
}

interface SessionEvent {
  sessionId: string;
  seq: number;
  type: string;
  payload: Record<string, any>;
}

async function send<T = any>(
  method: string,
  url: string,
  body?: unknown
): Promise<JsonResponse<T>> {
  return request<T>(url, {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

describe("session feedback route (Nest e2e)", () => {
  let server: Awaited<ReturnType<typeof import("./server-support").bootHarness>>;
  let baseUrl = "";

  async function createSession(title: string): Promise<string> {
    const created = await send<SessionView>("POST", `${baseUrl}/sessions`, {
      title,
    });
    expect(created.status).toBe(201);
    return created.body.sessionId;
  }

  async function readEvents(sessionId: string): Promise<SessionEvent[]> {
    const response = await send<SessionEvent[]>(
      "GET",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/events`
    );
    expect(response.status).toBe(200);
    return response.body;
  }

  beforeAll(async () => {
    const { bootHarness } = await import("./server-support");
    server = await bootHarness({
      persistence: {
        adapter: "ram",
        alias: `session-feedback-${randomUUID()}`,
      },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
    delete process.env.HARNESS__HOME;
  });

  it("C40 the feedback route returns 201 400 and 404", async () => {
    const sessionId = await createSession("Feedback session");
    const url = `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/feedback`;
    const before = (await readEvents(sessionId)).length;

    const recorded = await send<{ seq: number }>("POST", url, {
      category: "task-result",
      description: "  helpful answer  ",
    });
    expect(recorded.status).toBe(201);
    expect(typeof recorded.body.seq).toBe("number");

    const minimal = await send<{ seq: number }>("POST", url, {});
    expect(minimal.status).toBe(201);
    expect(typeof minimal.body.seq).toBe("number");

    const boundary = await send<{ seq: number }>("POST", url, {
      category: "security-privacy-permission",
      description: "x".repeat(8_000),
    });
    expect(boundary.status).toBe(201);

    const events = await readEvents(sessionId);
    const records = events
      .slice(before)
      .filter((event) => event.type === "feedback/record");
    expect(records).toHaveLength(3);
    expect(records[0].payload).toEqual({
      source: "dialog",
      category: "task-result",
      description: "helpful answer",
    });
    expect(records[1].payload).toEqual({ source: "dialog" });
    expect(records[2].payload).toMatchObject({
      source: "dialog",
      category: "security-privacy-permission",
    });
    expect(records[2].payload.description).toHaveLength(8_000);
    expect(
      events.filter((event) => event.type.startsWith("command/"))
    ).toHaveLength(0);

    const countAfterValid = events.length;
    const unknownCategory = await send("POST", url, { category: "bogus" });
    expect(unknownCategory.status).toBe(400);

    const tooLong = await send("POST", url, {
      description: "x".repeat(8_001),
    });
    expect(tooLong.status).toBe(400);

    const nonString = await send("POST", url, { description: 42 });
    expect(nonString.status).toBe(400);

    expect((await readEvents(sessionId)).length).toBe(countAfterValid);

    const missing = await send(
      "POST",
      `${baseUrl}/sessions/session-missing/feedback`,
      { category: "other" }
    );
    expect(missing.status).toBe(404);
  });
});
