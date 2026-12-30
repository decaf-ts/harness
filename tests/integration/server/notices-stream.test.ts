/**
 * @module harness/tests/integration/server/notices-stream.test
 * @summary The notices of the application through the updates entry: short pieces for each mapped
 * event over SSE and WebSocket, driven by the real `ConnectionAdapter` of the page; the old notice
 * streams are gone.
 */
import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { removeDir, sleep, waitFor } from "../../unit/core/tools/support";
import {
  bootHarness,
  postJson,
  request,
  resetHarnessProcessState,
  serverUrl,
} from "./server-support";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import { CONNECTION_TYPE, type ConnectionType } from "../../../src/shared/updates";
import { NOTICE_UPDATES, type HarnessNotice } from "../../../src/shared/notices";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "notices-token";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-notices-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-notices-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: notices through the updates entry", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let port = 0;
  const bearer = { authorization: `Bearer ${TOKEN}` };
  const stops: Array<() => void> = [];

  async function boot(listen: number): Promise<void> {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "notices-stream" },
      port: listen,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
    port = Number(new URL(baseUrl).port);
  }

  beforeAll(async () => {
    await boot(0);
  });

  afterEach(async () => {
    while (stops.length) stops.pop()!();
    await sleep(50);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  /** A page of the real adapter that follows the notices item `all`. */
  async function followNotices(type: ConnectionType) {
    const adapter = new ConnectionAdapter(type, { baseUrl, token: () => TOKEN });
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
      adapter,
      got,
      opened: () => opened,
      /** Waits until `count` notices match. */
      async told(match: (notice: HarnessNotice) => boolean, count = 1): Promise<HarnessNotice[]> {
        await waitFor(async () => got.filter(match).length, (n) => n >= count, 8_000, 10);
        return got.filter(match);
      },
    };
  }

  async function newSession(title: string): Promise<string> {
    const created = await postJson<{ sessionId: string }>(`${baseUrl}/sessions`, { title }, bearer);
    expect(created.status).toBe(201);
    return created.body.sessionId;
  }

  describe.each([CONNECTION_TYPE.SSE, CONNECTION_TYPE.WEBSOCKET])("over %s", (type) => {
    it("C38 a conversation created, renamed and archived, a plugin change and a workspace removed are each told once; after a restart the page reads once more and later notices arrive", async () => {
      const page = await followNotices(type);
      const sessionId = await newSession("Notices");
      await page.told((notice) => notice.type === "session-created" && notice.sessionId === sessionId);

      const sessions = Service.get<any>("harness-sessions");
      // The row's title changes: one notice. (A `session/title` event also copies the title, so it
      // is told once by the log mapping and once by the row mapping, as before.)
      await sessions.updateSession(sessionId, { title: "Renamed" });
      await page.told((notice) => notice.type === "session-title" && notice.sessionId === sessionId);
      await sessions.updateSessionStatus(sessionId, "archived");
      await page.told((notice) => notice.type === "session-removed" && notice.sessionId === sessionId);

      const bus = Service.get<any>("harness-event-bus");
      await bus.dispatch("plugin.catalog", { rev: 1 });
      await page.told((notice) => notice.type === "plugins");

      const registry = Service.get<any>("harness-workspace-registry");
      const workspace = await registry.create({ path: workspaceRoot, title: "Gone" });
      const workspaceId = workspace.workspace.workspaceId;
      const removed = await request(`${baseUrl}/workspaces/${workspaceId}`, {
        method: "DELETE",
        headers: bearer,
      });
      expect(removed.status).toBe(200);
      await page.told((notice) => notice.type === "workspace-removed" && notice.workspaceId === workspaceId);

      // Once each: a second one of any of them would have arrived by now.
      await sleep(300);
      expect(
        page.got.filter((notice) => "sessionId" in notice && notice.sessionId === sessionId).map((notice) => notice.type)
      ).toEqual(["session-created", "session-title", "session-removed"]);
      expect(page.got.filter((notice) => notice.type === "plugins")).toHaveLength(1);
      expect(page.got.filter((notice) => notice.type === "workspace-removed")).toHaveLength(1);

      // A restart: the entry opens its item again (an update with no piece) and later notices arrive.
      const before = page.opened();
      await server.close();
      resetHarnessProcessState();
      await boot(port);
      await waitFor(async () => page.opened(), (count) => count > before, 15_000, 20);
      const after = await newSession("After the restart");
      await page.told((notice) => notice.type === "session-created" && notice.sessionId === after);
    });

    it("sends a short notice for each event and no data behind it", async () => {
      const page = await followNotices(type);
      const sessionId = await newSession("Notice test");
      const created = await page.told(
        (notice) => notice.type === "session-created" && notice.sessionId === sessionId
      );
      expect(Object.keys(created[0] ?? {}).sort()).toEqual(["sessionId", "type"]);

      const sessions = Service.get<any>("harness-sessions");
      await sessions.append(sessionId, "turn/start", { turnId: "t1" });
      await page.told(
        (notice) =>
          notice.type === "session-live" &&
          notice.sessionId === sessionId &&
          notice.running === true &&
          notice.waiting === false
      );
      await sessions.append(sessionId, "turn/end", { turnId: "t1", status: "failed" });
      await page.told(
        (notice) =>
          notice.type === "session-live" && notice.sessionId === sessionId && notice.running === false
      );
      await sessions.append(sessionId, "session/title", { title: "Renamed" });
      await page.told((notice) => notice.type === "session-title" && notice.sessionId === sessionId);
      const renamed = await request<Record<string, any>>(`${baseUrl}/sessions/${sessionId}`, {
        headers: bearer,
      });
      expect(renamed.status).toBe(200);
      expect(renamed.body.title).toBe("Renamed");

      const interactions = Service.get<any>("harness-interactions");
      const interaction = await interactions.create({
        sessionId,
        kind: "question",
        payload: { questions: [{ id: "q1", question: "Which?" }] },
        timeoutMs: 0,
      });
      const asked = await page.told(
        (notice) =>
          notice.type === "session-live" && notice.sessionId === sessionId && notice.waiting === true
      );
      expect(Object.keys(asked[0] ?? {}).sort()).toEqual(["rev", "running", "sessionId", "type", "waiting"]);
      await interactions.cancel(interaction.id);
      const rev = asked[0]?.type === "session-live" ? asked[0].rev : 0;
      await page.told(
        (notice) =>
          notice.type === "session-live" &&
          notice.sessionId === sessionId &&
          notice.waiting === false &&
          notice.rev > rev
      );

      const bus = Service.get<any>("harness-event-bus");
      await bus.dispatch("plugin.catalog", { rev: 1 });
      await page.told((notice) => notice.type === "plugins");

      expect(
        page.got.every((notice) =>
          ["plugins", "session-created", "session-title", "session-live"].includes(notice.type)
        )
      ).toBe(true);
    });

    it("sends one short goal notice for a durable goal change and one for an activation change, with only the session id", async () => {
      const page = await followNotices(type);
      const sessionId = await newSession("Goal notice");
      const sessions = Service.get<any>("harness-sessions");
      await sessions.append(sessionId, "goal/change", {
        operation: "edit",
        goal: { objective: "private objective" },
      });
      const changed = await page.told(
        (notice) => notice.type === "session-goal" && notice.sessionId === sessionId
      );
      expect(Object.keys(changed[0] ?? {}).sort()).toEqual(["sessionId", "type"]);

      const bus = Service.get<any>("harness-event-bus");
      await bus.dispatch("goal/activation", {
        sessionId,
        activation: "disarmed",
        objective: "private objective",
      });
      const activation = await page.told(
        (notice) => notice.type === "session-goal" && notice.sessionId === sessionId,
        2
      );
      expect(activation).toHaveLength(2);
      expect(Object.keys(activation[1] ?? {}).sort()).toEqual(["sessionId", "type"]);
      expect(JSON.stringify(activation[1])).not.toContain("private objective");
    });

    it("an alert of the budget is a notice", async () => {
      const page = await followNotices(type);
      const bus = Service.get<any>("harness-event-bus");
      await bus.dispatch("budget/alert", {
        scope: "project",
        projectId: "p1",
        name: "Alpha",
        limit: "limit",
        state: "warning",
        ask: false,
      });
      const told = await page.told(
        (notice) =>
          notice.type === "budget" &&
          notice.scope === "project" &&
          notice.name === "Alpha" &&
          notice.limit === "limit" &&
          notice.state === "warning"
      );
      expect(told[0]).toEqual({
        type: "budget",
        scope: "project",
        name: "Alpha",
        limit: "limit",
        state: "warning",
        ask: false,
      });
      expect(Object.keys(told[0] ?? {}).sort()).toEqual(["ask", "limit", "name", "scope", "state", "type"]);

      await bus.dispatch("budget/alert", {
        scope: "company",
        name: "",
        limit: "daily",
        state: "hard-stop",
        ask: true,
      });
      const second = await page.told(
        (notice) => notice.type === "budget" && notice.limit === "daily"
      );
      expect(second[0]).toEqual({
        type: "budget",
        scope: "company",
        name: "",
        limit: "daily",
        state: "hard-stop",
        ask: true,
      });
    });

    it("sends waiting and resolved notices for a real tool approval", async () => {
      const page = await followNotices(type);
      const broker = Service.get<any>("harness-approval-broker");
      try {
        const sessionId = await newSession("Approval notice");
        const answer = broker.request({
          tool: { name: "probe_tool", description: "probe", parameters: { type: "object" } },
          call: { id: "call-1", name: "probe_tool", args: {} },
          sessionId,
        });
        const asked = await page.told(
          (notice) =>
            notice.type === "session-live" && notice.sessionId === sessionId && notice.waiting === true
        );
        expect(asked[0]?.type === "session-live" ? asked[0].running : true).toBe(false);
        const pending = broker.pending();
        expect(pending.length).toBeGreaterThan(0);
        const approval = pending.find((entry: any) => entry.sessionId === sessionId);
        expect(approval).toBeDefined();
        await broker.respond(approval.id, {
          id: approval.id,
          approved: true,
          actor: "human",
          at: Date.now(),
        });
        await answer;
        const rev = asked[0]?.type === "session-live" ? asked[0].rev : 0;
        await page.told(
          (notice) =>
            notice.type === "session-live" &&
            notice.sessionId === sessionId &&
            notice.waiting === false &&
            notice.rev > rev
        );
      } finally {
        broker.clear?.();
      }
    });

    it("sends a created notice for a fork and a rewind child", async () => {
      const page = await followNotices(type);
      const sessions = Service.get<any>("harness-sessions");
      const sourceId = await newSession("Fork source");
      const message = await sessions.append(sourceId, "user/message", {
        id: "user-1",
        role: "user",
        content: "fork here",
      });
      const fork = await postJson<{ sessionId: string }>(
        `${baseUrl}/sessions/${sourceId}/fork`,
        { messageId: message.id },
        bearer
      );
      expect(fork.status).toBe(200);
      const forkId = fork.body.sessionId;
      await page.told((notice) => notice.type === "session-created" && notice.sessionId === forkId);

      const rewindSource = await newSession("Rewind source");
      await sessions.append(rewindSource, "turn/start", { turnId: "t1" });
      await sessions.append(rewindSource, "user/message", {
        id: "user-2",
        role: "user",
        content: "keep me",
      });
      await sessions.append(rewindSource, "assistant/message", {
        message: { id: "assistant-2", role: "assistant", content: "kept" },
      });
      await sessions.append(rewindSource, "turn/end", { turnId: "t1", status: "done" });
      await sessions.append(rewindSource, "turn/start", { turnId: "t2" });
      const retracted = await sessions.append(rewindSource, "user/message", {
        id: "user-3",
        role: "user",
        content: "retract me",
      });
      await sessions.append(rewindSource, "turn/end", { turnId: "t2", status: "done" });
      const rewind = await sessions.forkBeforeMessage({
        sourceSessionId: rewindSource,
        retractedUserMessageId: retracted.payload.id,
      });
      await page.told(
        (notice) => notice.type === "session-created" && notice.sessionId === rewind.childSessionId
      );
      await sessions.updateSessionStatus(rewindSource, "archived");
      await page.told(
        (notice) => notice.type === "session-removed" && notice.sessionId === rewindSource
      );
      await sessions.updateSessionStatus(rewindSource, "active");
      await page.told(
        (notice) => notice.type === "session-created" && notice.sessionId === rewindSource
      );
    });

    it("releases the notice subscription when the client leaves", async () => {
      const bus = Service.get<any>("harness-event-bus");
      const channels = ["plugin.catalog", "session/change", "session/event", "session/live"];
      await waitFor(
        async () => channels.every((channel) => bus.observerCount(channel) === 0),
        (zero) => zero === true,
        8_000,
        20
      );
      const before = channels.map((channel) => bus.observerCount(channel));
      const adapter = new ConnectionAdapter(type, { baseUrl, token: () => TOKEN });
      const got: unknown[] = [];
      let opened = 0;
      const stop = adapter.item(NOTICE_UPDATES, "all", (data) => {
        if (data === undefined) opened += 1;
        else got.push(data);
      });
      await waitFor(async () => [opened, channels.every((channel, index) => bus.observerCount(channel) > before[index])], ([ready, watched]) => ready >= 1 && watched === true, 8_000, 20);
      stop();
      await waitFor(
        async () => channels.every((channel, index) => bus.observerCount(channel) === before[index]),
        (released) => released === true,
        8_000,
        20
      );
      await bus.dispatch("plugin.catalog", { rev: 2 });
      await sleep(150);
      expect(got).toEqual([]);
      const health = await request(`${baseUrl}/sessions`, { headers: bearer });
      expect(health.status).toBe(200);
    });
  });

  it("reports waiting questions and approvals on the workspace activity answer", async () => {
    const registry = Service.get<any>("harness-workspace-registry");
    const interactions = Service.get<any>("harness-interactions");
    const broker = Service.get<any>("harness-approval-broker");
    const sessionId = await newSession("Waiting activity");
    const workspace = await registry.create({
      path: workspaceRoot,
      title: "Activity notices",
    });
    const workspaceId = workspace.workspace.workspaceId;
    await registry.attachSession(workspaceId, sessionId);

    const entryOf = async (): Promise<Record<string, any> | undefined> => {
      const listed = await request<Array<Record<string, any>>>(`${baseUrl}/workspaces`, {
        headers: bearer,
      });
      expect(listed.status).toBe(200);
      const view = listed.body.find((row) => row.workspaceId === workspaceId);
      return (view?.activity?.activeSessions ?? []).find(
        (entry: Record<string, any>) => entry.sessionId === sessionId
      );
    };

    const interaction = await interactions.create({
      sessionId,
      kind: "question",
      payload: { questions: [{ id: "q1", question: "Which?" }] },
      timeoutMs: 0,
    });
    const questionEntry = await waitFor(
      async () => {
        const entry = await entryOf();
        return entry?.waiting === true ? entry : undefined;
      },
      (entry) => Boolean(entry),
      8000,
      20
    );
    expect(questionEntry.running).toBe(false);
    expect(questionEntry.state).toBe("waiting");
    await interactions.cancel(interaction.id);
    await waitFor(
      async () => (await entryOf())?.waiting !== true,
      (done) => done === true,
      8000,
      20
    );

    const approvalAnswer = broker.request({
      tool: { name: "probe_tool", description: "probe", parameters: { type: "object" } },
      call: { id: "call-activity", name: "probe_tool", args: {} },
      sessionId,
    });
    const approvalEntry = await waitFor(
      async () => {
        const entry = await entryOf();
        return entry?.waiting === true && entry?.waitingCount === 1 ? entry : undefined;
      },
      (entry) => Boolean(entry),
      8000,
      20
    );
    expect(approvalEntry.running).toBe(false);
    const pending = broker.pending().find((entry: any) => entry.sessionId === sessionId);
    await broker.respond(pending.id, {
      id: pending.id,
      approved: false,
      actor: "human",
      at: Date.now(),
    });
    await approvalAnswer.catch(() => undefined);
    await waitFor(
      async () => (await entryOf())?.waiting !== true,
      (done) => done === true,
      8000,
      20
    );
    broker.clear?.();
  });

  it("the old streams are gone", async () => {
    for (const path of ["/notices/stream", "/sse/notices/stream", "/files/extras/events"]) {
      const gone = await request(`${baseUrl}${path}`, { headers: bearer });
      expect(gone.status, path).toBe(404);
    }
  });
});
