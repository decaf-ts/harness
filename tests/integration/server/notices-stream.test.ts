/**
 * @module harness/tests/integration/server/notices-stream.test
 * @summary The server's single notice stream: short frames for each mapped
 * event, bearer-token gating, and the subscription released when the client
 * leaves.
 */
import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { removeDir, sleep, waitFor } from "../../unit/core/tools/support";
import {
  bootHarness,
  openSseStream,
  postJson,
  request,
  serverUrl,
  waitForSseFrame,
} from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "notices-token";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-notices-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-notices-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: notice stream", () => {
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";
  const bearer = { authorization: `Bearer ${TOKEN}` };

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "notices-stream" },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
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
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  it("requires the bearer token on both the root and the /sse path", async () => {
    for (const path of ["/notices/stream", "/sse/notices/stream"]) {
      const refused = await fetch(`${baseUrl}${path}`, {
        headers: { accept: "text/event-stream" },
      });
      expect(refused.status).toBe(401);
      await refused.body?.cancel();
    }
  });

  it("answers the root and /sse paths with an event stream", async () => {
    for (const path of ["/notices/stream", "/sse/notices/stream"]) {
      const stream = await openSseStream(`${baseUrl}${path}`, bearer);
      expect(stream.response.status).toBe(200);
      expect(stream.response.headers.get("content-type") ?? "").toContain(
        "text/event-stream"
      );
      await stream.close();
    }
  });

  it("sends a short notice for each event and no data behind it", async () => {
    const stream = await openSseStream(`${baseUrl}/notices/stream`, bearer);
    try {
      const created = await postJson<{ sessionId: string }>(
        `${baseUrl}/sessions`,
        { title: "Notice test" },
        bearer
      );
      expect(created.status).toBe(201);
      const sessionId = created.body.sessionId;

      const createdNotice = await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "notice" &&
          frame.data?.type === "session-created" &&
          frame.data?.sessionId === sessionId
      );
      expect(Object.keys(createdNotice.data).sort()).toEqual([
        "sessionId",
        "type",
      ]);

      const sessions = Service.get<any>("harness-sessions");
      await sessions.append(sessionId, "turn/start", { turnId: "t1" });
      await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "notice" &&
          frame.data?.type === "session-live" &&
          frame.data?.sessionId === sessionId &&
          frame.data?.running === true &&
          frame.data?.waiting === false
      );
      await sessions.append(sessionId, "turn/end", {
        turnId: "t1",
        status: "failed",
      });
      await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "notice" &&
          frame.data?.type === "session-live" &&
          frame.data?.sessionId === sessionId &&
          frame.data?.running === false
      );
      await sessions.append(sessionId, "session/title", { title: "Renamed" });
      await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "notice" &&
          frame.data?.type === "session-title" &&
          frame.data?.sessionId === sessionId
      );
      const renamed = await request<Record<string, any>>(
        `${baseUrl}/sessions/${sessionId}`,
        { headers: bearer }
      );
      expect(renamed.status).toBe(200);
      expect(renamed.body.title).toBe("Renamed");

      const interactions = Service.get<any>("harness-interactions");
      const interaction = await interactions.create({
        sessionId,
        kind: "question",
        payload: { questions: [{ id: "q1", question: "Which?" }] },
        timeoutMs: 0,
      });
      const asked = await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "notice" &&
          frame.data?.type === "session-live" &&
          frame.data?.sessionId === sessionId &&
          frame.data?.waiting === true
      );
      expect(Object.keys(asked.data).sort()).toEqual(["rev", "running", "sessionId", "type", "waiting"]);
      await interactions.cancel(interaction.id);
      await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "notice" &&
          frame.data?.type === "session-live" &&
          frame.data?.sessionId === sessionId &&
          frame.data?.waiting === false &&
          frame.data?.rev > asked.data.rev
      );

      const bus = Service.get<any>("harness-event-bus");
      await bus.dispatch("plugin.catalog", { rev: 1 });
      await waitForSseFrame(
        stream.frames,
        (frame) => frame.event === "notice" && frame.data?.type === "plugins"
      );

      expect(
        stream.frames.every(
          (frame) =>
            frame.event === "notice" &&
            ["plugins", "session-created", "session-title", "session-live"].includes(
              frame.data?.type
            )
        )
      ).toBe(true);
    } finally {
      await stream.close();
    }
  });

  it("sends one short goal notice for a durable goal change and one for an activation change, with only the session id", async () => {
    const stream = await openSseStream(`${baseUrl}/notices/stream`, bearer);
    try {
      const created = await postJson<{ sessionId: string }>(
        `${baseUrl}/sessions`,
        { title: "Goal notice" },
        bearer
      );
      expect(created.status).toBe(201);
      const sessionId = created.body.sessionId;
      const sessions = Service.get<any>("harness-sessions");
      await sessions.append(sessionId, "goal/change", {
        operation: "edit",
        goal: { objective: "private objective" },
      });
      const changed = await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "notice" &&
          frame.data?.type === "session-goal" &&
          frame.data?.sessionId === sessionId
      );
      expect(Object.keys(changed.data).sort()).toEqual(["sessionId", "type"]);

      const bus = Service.get<any>("harness-event-bus");
      await bus.dispatch("goal/activation", {
        sessionId,
        activation: "disarmed",
        objective: "private objective",
      });
      const activation = await waitFor(
        async () =>
          stream.frames.filter(
            (frame) =>
              frame.event === "notice" &&
              frame.data?.type === "session-goal" &&
              frame.data?.sessionId === sessionId
          ),
        (frames) => frames.length >= 2,
        8000
      );
      expect(activation).toHaveLength(2);
      expect(Object.keys(activation[1]!.data).sort()).toEqual(["sessionId", "type"]);
      expect(JSON.stringify(activation[1]!.data)).not.toContain("private objective");
    } finally {
      await stream.close();
    }
  });

  it("sends waiting and resolved notices for a real tool approval", async () => {
    const stream = await openSseStream(`${baseUrl}/notices/stream`, bearer);
    const broker = Service.get<any>("harness-approval-broker");
    try {
      const created = await postJson<{ sessionId: string }>(
        `${baseUrl}/sessions`,
        { title: "Approval notice" },
        bearer
      );
      expect(created.status).toBe(201);
      const sessionId = created.body.sessionId;
      const answer = broker.request({
        tool: { name: "probe_tool", description: "probe", parameters: { type: "object" } },
        call: { id: "call-1", name: "probe_tool", args: {} },
        sessionId,
      });
      const asked = await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "notice" &&
          frame.data?.type === "session-live" &&
          frame.data?.sessionId === sessionId &&
          frame.data?.waiting === true
      );
      expect(asked.data?.running).toBe(false);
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
      await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "notice" &&
          frame.data?.type === "session-live" &&
          frame.data?.sessionId === sessionId &&
          frame.data?.waiting === false &&
          frame.data?.rev > asked.data.rev
      );
    } finally {
      broker.clear?.();
      await stream.close();
    }
  });

  it("reports waiting questions and approvals on the workspace activity answer", async () => {
    const registry = Service.get<any>("harness-workspace-registry");
    const interactions = Service.get<any>("harness-interactions");
    const broker = Service.get<any>("harness-approval-broker");
    const created = await postJson<{ sessionId: string }>(
      `${baseUrl}/sessions`,
      { title: "Waiting activity" },
      bearer
    );
    expect(created.status).toBe(201);
    const sessionId = created.body.sessionId;
    const workspace = await registry.create({
      path: workspaceRoot,
      title: "Activity notices",
    });
    const workspaceId = workspace.workspace.workspaceId;
    await registry.attachSession(workspaceId, sessionId);

    const entryOf = async (): Promise<Record<string, any> | undefined> => {
      const listed = await request<Array<Record<string, any>>>(
        `${baseUrl}/workspaces`,
        { headers: bearer }
      );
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
        return entry?.waiting === true && entry?.waitingCount === 1
          ? entry
          : undefined;
      },
      (entry) => Boolean(entry),
      8000,
      20
    );
    expect(approvalEntry.running).toBe(false);
    const pending = broker
      .pending()
      .find((entry: any) => entry.sessionId === sessionId);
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

  it("sends a created notice for a fork and a rewind child", async () => {
    const stream = await openSseStream(`${baseUrl}/notices/stream`, bearer);
    const sessions = Service.get<any>("harness-sessions");
    try {
      const created = await postJson<{ sessionId: string }>(
        `${baseUrl}/sessions`,
        { title: "Fork source" },
        bearer
      );
      expect(created.status).toBe(201);
      const sourceId = created.body.sessionId;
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
      await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "notice" &&
          frame.data?.type === "session-created" &&
          frame.data?.sessionId === forkId
      );

      const second = await postJson<{ sessionId: string }>(
        `${baseUrl}/sessions`,
        { title: "Rewind source" },
        bearer
      );
      const rewindSource = second.body.sessionId;
      await sessions.append(rewindSource, "turn/start", { turnId: "t1" });
      await sessions.append(rewindSource, "user/message", {
        id: "user-2",
        role: "user",
        content: "keep me",
      });
      await sessions.append(rewindSource, "assistant/message", {
        message: { id: "assistant-2", role: "assistant", content: "kept" },
      });
      await sessions.append(rewindSource, "turn/end", {
        turnId: "t1",
        status: "done",
      });
      await sessions.append(rewindSource, "turn/start", { turnId: "t2" });
      const retracted = await sessions.append(rewindSource, "user/message", {
        id: "user-3",
        role: "user",
        content: "retract me",
      });
      await sessions.append(rewindSource, "turn/end", {
        turnId: "t2",
        status: "done",
      });
      const rewind = await sessions.forkBeforeMessage({
        sourceSessionId: rewindSource,
        retractedUserMessageId: retracted.payload.id,
      });
      await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "notice" &&
          frame.data?.type === "session-created" &&
          frame.data?.sessionId === rewind.childSessionId
      );
      await sessions.updateSessionStatus(rewindSource, "archived");
      await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "notice" &&
          frame.data?.type === "session-removed" &&
          frame.data?.sessionId === rewindSource
      );
      await sessions.updateSessionStatus(rewindSource, "active");
      await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "notice" &&
          frame.data?.type === "session-created" &&
          frame.data?.sessionId === rewindSource
      );
    } finally {
      await stream.close();
    }
  });

  it("releases the notice subscription when the client leaves", async () => {
    const bus = Service.get<any>("harness-event-bus");
    const channels = [
      "plugin.catalog",
      "session/change",
      "session/event",
      "session/live",
    ];
    await waitFor(
      async () => channels.every((channel) => bus.observerCount(channel) === 0),
      (zero) => zero === true,
      8000,
      20
    );
    const before = channels.map((channel) => bus.observerCount(channel));
    const stream = await openSseStream(`${baseUrl}/notices/stream`, bearer);
    await waitFor(
      async () =>
        channels.every(
          (channel, index) => bus.observerCount(channel) > before[index]
        ),
      (observed) => observed === true,
      8000,
      20
    );
    await stream.close();
    await waitFor(
      async () =>
        channels.every(
          (channel, index) => bus.observerCount(channel) === before[index]
        ),
      (released) => released === true,
      8000,
      20
    );
    await bus.dispatch("plugin.catalog", { rev: 2 });
    await sleep(150);
    expect(stream.frames).toEqual([]);
    const health = await request(`${baseUrl}/sessions`, { headers: bearer });
    expect(health.status).toBe(200);
  });
});
