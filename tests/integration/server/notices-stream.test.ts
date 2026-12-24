/**
 * @module harness/tests/integration/server/notices-stream.test
 * @summary The server's single notice stream: short frames for each mapped
 * event, bearer-token gating, and the subscription released when the client
 * leaves. Boots the built harness from `lib/esm`.
 */
import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir, sleep } from "../../unit/core/tools/support";
import {
  openSseStream,
  postJson,
  request,
  serverUrl,
  waitForSseFrame,
} from "./server-support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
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
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  const bearer = { authorization: `Bearer ${TOKEN}` };

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "notices-stream" },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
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

      const sessions = await libService<any>("harness-sessions");
      await sessions.append(sessionId, "turn/start", { turnId: "t1" });
      await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "notice" &&
          frame.data?.type === "session-turn" &&
          frame.data?.sessionId === sessionId &&
          frame.data?.state === "running"
      );
      await sessions.append(sessionId, "turn/end", {
        turnId: "t1",
        status: "failed",
      });
      await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "notice" &&
          frame.data?.type === "session-turn" &&
          frame.data?.sessionId === sessionId &&
          frame.data?.state === "failed"
      );
      await sessions.append(sessionId, "session/title", { title: "Renamed" });
      await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "notice" &&
          frame.data?.type === "session-title" &&
          frame.data?.sessionId === sessionId
      );

      const interactions = await libService<any>("harness-interactions");
      const interaction = await interactions.create({
        sessionId,
        kind: "question",
        payload: { questions: [{ id: "q1", question: "Which?" }] },
        timeoutMs: 0,
      });
      await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "notice" &&
          frame.data?.type === "session-waiting" &&
          frame.data?.sessionId === sessionId &&
          frame.data?.state === "waiting"
      );
      await interactions.cancel(interaction.id);
      await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "notice" &&
          frame.data?.type === "session-waiting" &&
          frame.data?.sessionId === sessionId &&
          frame.data?.state === "resolved"
      );

      const bus = await libService<any>("harness-event-bus");
      await bus.dispatch("plugin.catalog", { rev: 1 });
      await waitForSseFrame(
        stream.frames,
        (frame) => frame.event === "notice" && frame.data?.type === "plugins"
      );

      expect(
        stream.frames.every(
          (frame) =>
            frame.event === "notice" &&
            ["plugins", "session-created", "session-title", "session-turn", "session-waiting"].includes(
              frame.data?.type
            )
        )
      ).toBe(true);
    } finally {
      await stream.close();
    }
  });

  it("releases the notice subscription when the client leaves", async () => {
    const stream = await openSseStream(`${baseUrl}/notices/stream`, bearer);
    await stream.close();
    const bus = await libService<any>("harness-event-bus");
    await bus.dispatch("plugin.catalog", { rev: 2 });
    await sleep(150);
    expect(stream.frames).toEqual([]);
    const health = await request(`${baseUrl}/sessions`, { headers: bearer });
    expect(health.status).toBe(200);
  });
});
