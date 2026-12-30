/**
 * @module harness/tests/integration/server/conversation-marks.test
 * @summary Integration coverage for the unread mark of a conversation: it survives a
 * restart, is idempotent, refuses an unknown (404) and an archived (409) conversation,
 * archive clears it, and a pin or a mark reaches another page through the updates entry.
 */
import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import {
  bootHarness,
  postJson,
  request,
  resetHarnessProcessState,
  serverUrl,
  type JsonResponse,
} from "./server-support";
import { removeDir, sleep, waitFor } from "../../unit/core/tools/support";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import { CONNECTION_TYPE } from "../../../src/shared/updates";
import { NOTICE_UPDATES, type HarnessNotice } from "../../../src/shared/notices";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "conversation-marks-token";
const workRoot = mkdtempSync(join(tmpdir(), "harness-marks-"));
const workspaceRoot = join(workRoot, "ws");
const harnessHome = join(workRoot, "home");
const dataRoot = join(workRoot, "data");

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__WORKSPACES__ROOTS = workspaceRoot;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

interface MarksView {
  unreadSessionIds?: string[];
  pinnedSessionIds?: string[];
}

describe("harness server integration: conversation marks", () => {
  let server: HarnessServer;
  let baseUrl = "";
  const bearer = { authorization: `Bearer ${TOKEN}` };
  const jsonHeaders = { "content-type": "application/json", ...bearer };
  const stops: Array<() => void> = [];

  async function boot(): Promise<void> {
    resetHarnessProcessState();
    server = await bootHarness({
      persistence: { adapter: "fs", alias: "conversation-marks", root: dataRoot } as never,
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
  }

  /**
   * Clears the update sources that a close leaves behind until the run sources are
   * unregistered there, so this restart test can boot a second server.
   */
  function clearLeftoverUpdateSources(): void {
    const service = Service.get<{ sources?: Map<string, unknown> }>(
      "harness-update-sources"
    );
    service.sources?.clear();
  }

  async function newSession(title: string): Promise<string> {
    const created = await postJson<{ sessionId: string }>(
      `${baseUrl}/sessions`,
      { title },
      bearer
    );
    expect(created.status).toBe(201);
    return created.body.sessionId;
  }

  async function postMarks(path: string): Promise<JsonResponse<MarksView>> {
    return request<MarksView>(`${baseUrl}${path}`, {
      method: "POST",
      headers: jsonHeaders,
    });
  }

  async function baseline(): Promise<MarksView> {
    const response = await request<MarksView>(`${baseUrl}/workspaces/baseline`, {
      headers: bearer,
    });
    expect(response.status).toBe(200);
    return response.body;
  }

  async function followNotices() {
    const adapter = new ConnectionAdapter(CONNECTION_TYPE.SSE, {
      baseUrl,
      token: () => TOKEN,
    });
    const got: HarnessNotice[] = [];
    let opened = 0;
    const stop = adapter.item(NOTICE_UPDATES, "all", (data) => {
      if (data === undefined) {
        opened += 1;
        return;
      }
      got.push(data as HarnessNotice);
    });
    stops.push(stop);
    await waitFor(async () => opened, (count) => count >= 1, 8_000, 10);
    return {
      got,
      async told(match: (notice: HarnessNotice) => boolean, count = 1): Promise<HarnessNotice[]> {
        await waitFor(async () => got.filter(match).length, (n) => n >= count, 8_000, 10);
        return got.filter(match);
      },
    };
  }

  beforeAll(async () => {
    await boot();
  });

  afterAll(async () => {
    while (stops.length) stops.pop()!();
    await server?.close();
    await removeDir(workRoot);
    for (const key of [
      "HARNESS__AUTH__TOKEN",
      "HARNESS__LLM__PROVIDER",
      "HARNESS__GUARD",
      "HARNESS__HOME",
      "HARNESS__WORKSPACES__ROOTS",
      "HARNESS__TOOLS__WORKSPACE_ROOT",
    ]) {
      delete process.env[key];
    }
  });

  it("C1 keeps unread over a restart, is idempotent, and refuses an unknown or archived conversation", async () => {
    const unauthorized = await request<MarksView>(
      `${baseUrl}/workspaces/sessions/missing/unread`,
      { method: "POST" }
    );
    expect(unauthorized.status).toBe(401);

    const unknownWithAuth = await postMarks(`/workspaces/sessions/missing/unread`);
    expect(unknownWithAuth.status).toBe(404);

    const keep = await newSession("Keep unread");
    const archived = await newSession("Will archive");

    const marked = await postMarks(`/workspaces/sessions/${keep}/unread`);
    expect(marked.status).toBe(200);
    expect(marked.body.unreadSessionIds).toEqual([keep]);
    const twice = await postMarks(`/workspaces/sessions/${keep}/unread`);
    expect(twice.status).toBe(200);
    expect(twice.body.unreadSessionIds).toEqual([keep]);

    const archivedFirst = await postMarks(`/workspaces/sessions/${archived}/archive`);
    expect(archivedFirst.status).toBe(201);
    const unreadArchived = await postMarks(`/workspaces/sessions/${archived}/unread`);
    expect(unreadArchived.status).toBe(409);
    const readArchived = await postMarks(`/workspaces/sessions/${archived}/read`);
    expect(readArchived.status).toBe(409);

    expect((await baseline()).unreadSessionIds).toEqual([keep]);

    await server.close();
    clearLeftoverUpdateSources();
    await boot();

    expect((await baseline()).unreadSessionIds).toEqual([keep]);
    const read = await postMarks(`/workspaces/sessions/${keep}/read`);
    expect(read.status).toBe(200);
    expect(read.body.unreadSessionIds).toEqual([]);
    const readAgain = await postMarks(`/workspaces/sessions/${keep}/read`);
    expect(readAgain.status).toBe(200);
    expect(readAgain.body.unreadSessionIds).toEqual([]);
    expect((await baseline()).unreadSessionIds).toEqual([]);
  });

  it("C3 tells the other page of a pin and of a mark and a baseline carries both", async () => {
    const page = await followNotices();
    const sessionId = await newSession("Marks notice");

    const pinnedRoute = await request<MarksView>(
      `${baseUrl}/workspaces/sessions/${sessionId}/pin`,
      { method: "POST", headers: jsonHeaders }
    );
    expect(pinnedRoute.status).toBe(201);
    expect(pinnedRoute.body.pinnedSessionIds).toEqual([sessionId]);
    await page.told(
      (notice) => notice.type === "session-marks" && notice.sessionId === sessionId
    );

    const unreadRoute = await postMarks(`/workspaces/sessions/${sessionId}/unread`);
    expect(unreadRoute.status).toBe(200);
    await page.told(
      (notice) => notice.type === "session-marks" && notice.sessionId === sessionId,
      2
    );

    const readRoute = await postMarks(`/workspaces/sessions/${sessionId}/read`);
    expect(readRoute.status).toBe(200);
    await page.told(
      (notice) => notice.type === "session-marks" && notice.sessionId === sessionId,
      3
    );

    const marks = page.got.filter(
      (notice) => notice.type === "session-marks" && notice.sessionId === sessionId
    );
    expect(marks.every((notice) => Object.keys(notice).sort().join(",") === "sessionId,type")).toBe(true);

    await sleep(150);
    const state = await baseline();
    expect(state.pinnedSessionIds).toEqual([sessionId]);
    expect(state.unreadSessionIds).toEqual([]);
  });

  it("C5 renames with a cleaned title, pins it as a user source and refuses an empty one", async () => {
    const page = await followNotices();
    const sessionId = await newSession("Initial title");
    const renamed = await request<{ sessionId: string; title: string }>(
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}`,
      {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ title: "\u001b[32mDeployment\nreview\u001b[0m" }),
      }
    );
    expect(renamed.status).toBe(200);
    expect(renamed.body).toEqual({ sessionId, title: "Deployment review" });
    await page.told(
      (notice) => notice.type === "session-title" && notice.sessionId === sessionId
    );

    const events = await request<Array<{ type: string; payload: Record<string, any> }>>(
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/events`,
      { headers: bearer }
    );
    expect(events.status).toBe(200);
    const titleEvents = events.body.filter((event) => event.type === "session/title");
    expect(titleEvents).toHaveLength(1);
    expect(titleEvents[0].payload.title).toBe("Deployment review");
    expect(titleEvents[0].payload.source).toEqual({ kind: "user" });

    const row = await request<{ title: string }>(
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}`,
      { headers: bearer }
    );
    expect(row.status).toBe(200);
    expect(row.body.title).toBe("Deployment review");

    for (const body of [{ title: "   " }, { title: 123 }, {}]) {
      const refused = await request(`${baseUrl}/sessions/${encodeURIComponent(sessionId)}`, {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify(body),
      });
      expect(refused.status).toBe(400);
    }
    const missing = await request(`${baseUrl}/sessions/missing-session`, {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ title: "Nope" }),
    });
    expect(missing.status).toBe(404);

    const unchanged = await request<{ title: string }>(
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}`,
      { headers: bearer }
    );
    expect(unchanged.body.title).toBe("Deployment review");
    const after = await request<Array<{ type: string; payload: Record<string, any> }>>(
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/events`,
      { headers: bearer }
    );
    expect(after.body.filter((event) => event.type === "session/title")).toHaveLength(1);

    const titles = Service.get<{
      applyFallback(id: string): Promise<{ title: string; source: { kind: string } } | undefined>;
    }>("harness-session-title");
    const kept = await titles.applyFallback(sessionId);
    expect(kept?.title).toBe("Deployment review");
    expect(kept?.source.kind).toBe("user");
    const afterFallback = await request<Array<{ type: string }>>(
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/events`,
      { headers: bearer }
    );
    expect(afterFallback.body.filter((event) => event.type === "session/title")).toHaveLength(1);
  });

  it("C6 forks after the last finished turn, refuses 409 with none, and keeps the message path", async () => {
    const sessions = Service.get<{
      createSession(input?: Record<string, unknown>): Promise<{ sessionId: string }>;
      append(sessionId: string, type: string, payload?: Record<string, any>): Promise<{ id: string; seq: number }>;
    }>("harness-sessions");

    const source = await sessions.createSession({ title: "Fork source" });
    const sourceId = source.sessionId;
    await sessions.append(sourceId, "turn/start", { turnId: "turn-1" });
    await sessions.append(sourceId, "user/message", { id: "u-1", role: "user", content: "first" });
    const assistant = await sessions.append(sourceId, "assistant/message", {
      message: { id: "a-1", role: "assistant", content: "reply" },
    });
    const turnEnd = await sessions.append(sourceId, "turn/end", {
      turnId: "turn-1",
      status: "completed",
    });
    await sessions.append(sourceId, "turn/start", { turnId: "turn-2" });

    const byEnd = await request<{ sessionId: string; sourceSessionId: string; boundarySeq: number }>(
      `${baseUrl}/sessions/${encodeURIComponent(sourceId)}/fork`,
      { method: "POST", headers: jsonHeaders, body: JSON.stringify({}) }
    );
    expect(byEnd.status).toBe(200);
    expect(byEnd.body.sourceSessionId).toBe(sourceId);
    expect(byEnd.body.boundarySeq).toBe(turnEnd.seq);
    const child = await request<{ title: string; parentSessionId: string }>(
      `${baseUrl}/sessions/${encodeURIComponent(byEnd.body.sessionId)}`,
      { headers: bearer }
    );
    expect(child.body.title).toBe("Fork source");
    expect(child.body.parentSessionId).toBe(sourceId);

    const byMessage = await request<{ boundarySeq: number }>(
      `${baseUrl}/sessions/${encodeURIComponent(sourceId)}/fork`,
      { method: "POST", headers: jsonHeaders, body: JSON.stringify({ messageId: assistant.id }) }
    );
    expect(byMessage.status).toBe(200);
    expect(byMessage.body.boundarySeq).toBe(turnEnd.seq);

    const unfinished = await sessions.createSession({ title: "Nothing ended" });
    await sessions.append(unfinished.sessionId, "user/message", {
      id: "u-unfinished",
      role: "user",
      content: "no end",
    });
    const refused = await request(
      `${baseUrl}/sessions/${encodeURIComponent(unfinished.sessionId)}/fork`,
      { method: "POST", headers: jsonHeaders, body: JSON.stringify({}) }
    );
    expect(refused.status).toBe(409);

    for (const messageId of [123, "", "   "]) {
      const invalid = await request(
        `${baseUrl}/sessions/${encodeURIComponent(sourceId)}/fork`,
        { method: "POST", headers: jsonHeaders, body: JSON.stringify({ messageId }) }
      );
      expect(invalid.status).toBe(400);
    }
    const missing = await request(`${baseUrl}/sessions/missing-session/fork`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({}),
    });
    expect(missing.status).toBe(404);
  });
});
