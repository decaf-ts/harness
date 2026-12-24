/**
 * @module harness/tests/integration/server/session-fork.test
 * @summary Integration coverage for `POST /sessions/:id/fork`: child creation at
 * the assistant turn boundary with `origin: "fork"`, the source left active and
 * listed, status validation, the copied prefix/parent lineage, and the workspace
 * scope and membership inherited by a child of a workspace-scoped source.
 *
 * Boots the real harness from `lib/esm` so the plugin package shares one
 * `@decaf-ts/core` and Nest instance with the server.
 */

import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { postJson, request, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-fork-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-fork-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
delete process.env.HARNESS__AUTH__TOKEN;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

interface LibSessionEvent {
  id: string;
  sessionId: string;
  seq: number;
  type: string;
  payload: Record<string, any>;
  ts: number;
}

interface LibSession {
  sessionId: string;
  title: string;
  model: string;
  status: string;
  parentSessionId?: string;
  origin?: string;
  inheritedEventCount?: number;
  workspaceId?: string;
  projectId?: string;
}

interface LibSessionLog {
  createSession(input?: Record<string, any>): Promise<LibSession>;
  append(
    sessionId: string,
    type: string,
    payload?: Record<string, any>
  ): Promise<LibSessionEvent>;
  history(sessionId: string): Promise<LibSessionEvent[]>;
  getSession(sessionId: string): Promise<LibSession>;
  listSessions(): Promise<LibSession[]>;
}

interface ForkBody {
  sessionId: string;
  sourceSessionId: string;
  boundarySeq: number;
}

function sessionsOf(server: unknown): LibSessionLog {
  return (server as { sessions: LibSessionLog }).sessions;
}

async function seedConversation(
  sessions: LibSessionLog
): Promise<{
  sourceSessionId: string;
  assistantEventId: string;
  turnEndSeq: number;
}> {
  const session = await sessions.createSession({
    title: "Fork source",
    model: "mock",
  });
  const sourceSessionId = session.sessionId;
  const append = (type: string, payload: Record<string, any> = {}) =>
    sessions.append(sourceSessionId, type, payload);
  await append("turn/start", { turnId: "turn-1" });
  await append("step/start", { turnId: "turn-1", step: 1 });
  await append("user/message", { id: "u-1", role: "user", content: "first" });
  const assistant = await append("assistant/message", {
    message: { id: "a-1", role: "assistant", content: "reply" },
    stepId: "step-1",
  });
  const turnEnd = await append("turn/end", {
    turnId: "turn-1",
    status: "completed",
  });
  await append("turn/start", { turnId: "turn-2" });
  await append("user/message", {
    id: "u-2",
    role: "user",
    content: "second",
  });
  return {
    sourceSessionId,
    assistantEventId: assistant.id,
    turnEndSeq: turnEnd.seq,
  };
}

function fork(baseUrl: string, sessionId: string, body: Record<string, unknown>) {
  return postJson<ForkBody>(
    `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/fork`,
    body
  );
}

describe("harness server integration: session fork route", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: {
        adapter: "ram",
        alias: `group3-session-fork-${randomUUID()}`,
      },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  it("POST /sessions/:id/fork creates a child at the assistant turn boundary without archiving the source", async () => {
    const sessions = sessionsOf(server);
    const { sourceSessionId, assistantEventId, turnEndSeq } =
      await seedConversation(sessions);

    const response = await fork(baseUrl, sourceSessionId, {
      messageId: assistantEventId,
    });
    expect(response.status).toBe(200);
    expect(response.body.sourceSessionId).toBe(sourceSessionId);
    expect(response.body.sessionId).toBeTruthy();
    expect(response.body.sessionId).not.toBe(sourceSessionId);
    expect(response.body.boundarySeq).toBe(turnEndSeq);

    const child = await sessions.getSession(response.body.sessionId);
    expect(child.parentSessionId).toBe(sourceSessionId);
    expect(child.origin).toBe("fork");

    const source = await sessions.getSession(sourceSessionId);
    expect(source.status).toBe("active");

    const listed = await request<LibSession[]>(`${baseUrl}/sessions`);
    expect(listed.status).toBe(200);
    const ids = listed.body.map((entry) => entry.sessionId);
    expect(ids).toContain(sourceSessionId);
    expect(ids).toContain(response.body.sessionId);
  });

  it("POST /sessions/:id/fork returns 400 for an unknown message and 404 for an unknown session", async () => {
    const sessions = sessionsOf(server);
    const { sourceSessionId } = await seedConversation(sessions);

    const unknownMessage = await fork(baseUrl, sourceSessionId, {
      messageId: "missing-message",
    });
    expect(unknownMessage.status).toBe(400);
    const children = (await sessions.listSessions()).filter(
      (session) => session.parentSessionId === sourceSessionId
    );
    expect(children).toHaveLength(0);

    const unknownSession = await fork(baseUrl, "missing-session", {
      messageId: "u-1",
    });
    expect(unknownSession.status).toBe(404);
  });

  it("forked child keeps the copied prefix and parentSessionId while the source keeps its history", async () => {
    const sessions = sessionsOf(server);
    const { sourceSessionId, assistantEventId, turnEndSeq } =
      await seedConversation(sessions);
    const sourceBefore = await sessions.history(sourceSessionId);

    const response = await fork(baseUrl, sourceSessionId, {
      messageId: assistantEventId,
      title: "Fork child",
    });
    expect(response.status).toBe(200);
    const childId = response.body.sessionId;
    const child = await sessions.getSession(childId);
    expect(child.parentSessionId).toBe(sourceSessionId);
    expect(child.title).toBe("Fork child");

    const childEvents = await sessions.history(childId);
    expect(childEvents.length).toBe(turnEndSeq + 2);
    expect(childEvents.slice(0, turnEndSeq + 1).map((event) => event.type)).toEqual(
      sourceBefore.slice(0, turnEndSeq + 1).map((event) => event.type)
    );
    expect(childEvents[turnEndSeq + 1].type).toBe("session/end-seed");
    expect(
      childEvents.find((event) => event.type === "assistant/message")?.seq
    ).toBeLessThanOrEqual(turnEndSeq);

    const eventsRoute = await request<LibSessionEvent[]>(
      `${baseUrl}/sessions/${encodeURIComponent(childId)}/events`
    );
    expect(eventsRoute.status).toBe(200);
    expect(eventsRoute.body.map((event) => event.type)).toEqual(
      childEvents.map((event) => event.type)
    );

    const sourceAfter = await sessions.history(sourceSessionId);
    expect(sourceAfter).toEqual(sourceBefore);
    expect(
      sourceAfter.some((event) => event.payload?.id === "u-2")
    ).toBe(true);
    const listed = await request<LibSession[]>(`${baseUrl}/sessions`);
    expect(listed.body.map((entry) => entry.sessionId)).toContain(sourceSessionId);
  });

  it("a workspace-scoped fork child inherits the scope and joins the workspace sessions", async () => {
    const sessions = sessionsOf(server);
    const opened = await postJson<{ workspace: { workspaceId: string } }>(
      `${baseUrl}/workspaces`,
      { path: workspaceRoot }
    );
    const workspaceId = opened.body.workspace.workspaceId;
    expect(workspaceId).toBeTruthy();
    const created = await postJson<LibSession>(`${baseUrl}/sessions`, {
      title: "Listed source",
      workspaceId,
    });
    const sourceSessionId = created.body.sessionId;
    await sessions.append(sourceSessionId, "turn/start", { turnId: "turn-1" });
    const assistant = await sessions.append(
      sourceSessionId,
      "assistant/message",
      { message: { id: "a-1", role: "assistant", content: "reply" } }
    );
    await sessions.append(sourceSessionId, "turn/end", {
      turnId: "turn-1",
      status: "completed",
    });

    const response = await fork(baseUrl, sourceSessionId, {
      messageId: assistant.id,
    });
    expect(response.status).toBe(200);
    const childId = response.body.sessionId;

    const listed = await request<LibSession[]>(`${baseUrl}/sessions`);
    const child = listed.body.find((entry) => entry.sessionId === childId);
    expect(child).toMatchObject({
      workspaceId,
      parentSessionId: sourceSessionId,
      origin: "fork",
    });
    expect(child?.projectId).toBeUndefined();

    const workspaces = await request<
      Array<{ workspaceId: string; sessionIds: string[] }>
    >(`${baseUrl}/workspaces`);
    const sessionIds = workspaces.body.find(
      (entry) => entry.workspaceId === workspaceId
    )?.sessionIds;
    expect(sessionIds).toContain(childId);
    expect(sessionIds).toContain(sourceSessionId);
    expect(
      listed.body.find((entry) => entry.sessionId === sourceSessionId)?.status
    ).toBe("active");
  });
});
