import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import {
  bootHarness,
  openSseStream,
  postJson,
  request,
  serverUrl,
  waitForSseFrame,
  type SseFrame,
} from "./server-support";
import { afterAll, describe, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-saa-2649-workspace-"));
const dataRoot = mkdtempSync(join(tmpdir(), "harness-saa-2649-data-"));
const homeRoot = mkdtempSync(join(tmpdir(), "harness-saa-2649-home-"));

process.env.HARNESS__HOME = homeRoot;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
delete process.env.HARNESS__AUTH__TOKEN;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

const bootBase = {
  profile: "web",
  host: "127.0.0.1",
  patchPath: false as const,
  pluginRoots: [] as string[],
};

interface LocalStream {
  status: number;
  frames: SseFrame[];
  close(): Promise<void>;
}

async function openStreamWithHeaders(
  url: string,
  headers: Record<string, string>
): Promise<LocalStream> {
  const controller = new AbortController();
  const response = await fetch(url, {
    headers: { accept: "text/event-stream", ...headers },
    signal: controller.signal,
  });
  const frames: SseFrame[] = [];
  if (!response.body) {
    return { status: response.status, frames, close: async () => controller.abort() };
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const pump = (async () => {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        buffer = buffer.replace(/\r\n/g, "\n");
        let boundary = buffer.indexOf("\n\n");
        while (boundary >= 0) {
          const raw = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const lines = raw.split("\n");
          let event = "";
          let id: string | undefined;
          const dataLines: string[] = [];
          for (const line of lines) {
            if (line.startsWith("event:")) event = line.slice(6).trim();
            else if (line.startsWith("id:")) id = line.slice(3).trim();
            else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
          }
          let data: unknown;
          const payload = dataLines.join("\n");
          try {
            data = payload.length ? JSON.parse(payload) : undefined;
          } catch {
            data = payload;
          }
          if (event || data !== undefined) frames.push({ event, id, data });
          boundary = buffer.indexOf("\n\n");
        }
      }
    } catch {
      return;
    }
  })();
  return {
    status: response.status,
    frames,
    async close() {
      controller.abort();
      await pump;
    },
  };
}

function sessionIds(frames: SseFrame[], sessionId: string): string[] {
  return frames
    .filter(
      (frame) =>
        frame.event === "session/event" &&
        typeof frame.id === "string" &&
        frame.id.startsWith(`${sessionId}:`)
    )
    .map((frame) => frame.id as string);
}

describe("SAA-2649 integration: cold read, restart, and stream reconnect", () => {
  const reporter = installReporter("integration-server-saa-2649-reconnect");

  afterAll(async () => {
    await removeDir(workspaceRoot);
    await removeDir(dataRoot);
    await removeDir(homeRoot);
  });

  void itReportsOnFailure(
    "STEP-1 - a restarted server cold-reads the persisted events and pages history with exclusive after and inclusive cursor",
    async () => {
      const report = newReport();
      const alias = `saa-2649-restart-${randomUUID()}`;
      const options = {
        ...bootBase,
        persistence: { adapter: "fs" as const, root: dataRoot, alias },
        port: 0,
      };
      let sessionId = "";

      let server = await bootHarness(options);
      try {
        const baseUrl = serverUrl(server);
        const created = await postJson<Record<string, any>>(
          `${baseUrl}/sessions`,
          { title: "restart cold read" }
        );
        report.assertToBe(201, created.status, "create session status");
        sessionId = created.body.sessionId as string;
        report.assertToBeDefined(sessionId, "session id");

        const e0 = await server.sessions.append(sessionId, "user/message", {
          content: "m0",
        });
        const e1 = await server.sessions.append(sessionId, "assistant/message", {
          content: "m1",
        });
        const e2 = await server.sessions.append(sessionId, "user/message", {
          content: "m2",
        });
        report.assertToEqual([0, 1, 2], [e0.seq, e1.seq, e2.seq], "durable seqs");

        const before = await request<Array<Record<string, any>>>(
          `${baseUrl}/sessions/${sessionId}/events`
        );
        report.assertToBe(200, before.status, "events before restart");
        report.assertToEqual(
          [0, 1, 2],
          before.body.map((row) => row.seq),
          "events before restart ascending"
        );

        const firstPage = await request<Record<string, any>>(
          `${baseUrl}/sessions/${sessionId}/history?after=-1&limit=2`
        );
        report.assertToBe(200, firstPage.status, "first history page status");
        report.assertToEqual(
          [0, 1],
          firstPage.body.records.map((row: Record<string, any>) => row.seq),
          "first page records"
        );
        report.assertToBe(1, firstPage.body.cursor, "first page inclusive cursor");
        report.assertToBe(true, firstPage.body.hasMore, "first page hasMore");
      } finally {
        await server.close();
      }

      server = await bootHarness(options);
      try {
        const baseUrl = serverUrl(server);

        const sessions = await request<Array<Record<string, any>>>(
          `${baseUrl}/sessions`
        );
        report.assertToBe(200, sessions.status, "list after restart");
        report.assertToBe(
          true,
          sessions.body.some((row) => row.sessionId === sessionId),
          "session survived restart"
        );

        const after = await request<Array<Record<string, any>>>(
          `${baseUrl}/sessions/${sessionId}/events`
        );
        report.assertToBe(200, after.status, "events after restart");
        report.assertToEqual(
          [0, 1, 2],
          after.body.map((row) => row.seq),
          "events after restart ascending"
        );

        const full = await request<Record<string, any>>(
          `${baseUrl}/sessions/${sessionId}/history?after=-1`
        );
        report.assertToBe(200, full.status, "cold history status");
        report.assertToEqual(
          [0, 1, 2],
          full.body.records.map((row: Record<string, any>) => row.seq),
          "cold history returns every event"
        );
        report.assertToBe(2, full.body.cursor, "cold history cursor");
        report.assertToBe(false, full.body.hasMore, "cold history hasMore");

        const exclusive = await request<Record<string, any>>(
          `${baseUrl}/sessions/${sessionId}/history?after=0`
        );
        report.assertToEqual(
          [1, 2],
          exclusive.body.records.map((row: Record<string, any>) => row.seq),
          "after is an exclusive lower bound"
        );
        report.assertToBe(2, exclusive.body.cursor, "exclusive page cursor");
        report.assertToBe(false, exclusive.body.hasMore, "exclusive page hasMore");
      } finally {
        await server.close();
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { sessionId },
      });
    }
  );

  void itReportsOnFailure(
    "STEP-2 - a client reconnects with ?after and Last-Event-ID, replays missed durable frames once, and continues live",
    async () => {
      const report = newReport();
      const alias = `saa-2649-reconnect-${randomUUID()}`;
      const server = await bootHarness({
        ...bootBase,
        persistence: { adapter: "ram" as const, alias },
        port: 0,
      });

      try {
        const baseUrl = serverUrl(server);
        const created = await postJson<Record<string, any>>(
          `${baseUrl}/sessions`,
          { title: "reconnect" }
        );
        const sessionId = created.body.sessionId as string;
        const e0 = await server.sessions.append(sessionId, "user/message", {
          content: "m0",
        });
        const e1 = await server.sessions.append(sessionId, "assistant/message", {
          content: "m1",
        });
        const e2 = await server.sessions.append(sessionId, "user/message", {
          content: "m2",
        });

        const first = await openSseStream(
          `${baseUrl}/sessions/${sessionId}/stream?after=${e1.seq}`
        );
        try {
          report.assertToBe(200, first.response.status, "first stream status");
          await waitForSseFrame(
            first.frames,
            (frame) => frame.id === `${sessionId}:${e2.seq}`
          );
          const replayed = sessionIds(first.frames, sessionId);
          report.assertToEqual(
            [`${sessionId}:${e2.seq}`],
            replayed,
            "cursor stream replays only later durable frames"
          );
          report.assertToBe(
            false,
            replayed.includes(`${sessionId}:${e0.seq}`),
            "cursor stream excludes the cursor event"
          );
          report.assertToBe(
            false,
            replayed.includes(`${sessionId}:${e1.seq}`),
            "cursor stream excludes the last-seen event"
          );

          const e3 = await server.sessions.append(sessionId, "assistant/message", {
            content: "m3",
          });
          await waitForSseFrame(
            first.frames,
            (frame) => frame.id === `${sessionId}:${e3.seq}`
          );
          report.assertToBe(
            1,
            sessionIds(first.frames, sessionId).filter(
              (id) => id === `${sessionId}:${e3.seq}`
            ).length,
            "the first stream delivers the live event once"
          );

          const e4 = await server.sessions.append(sessionId, "user/message", {
            content: "m4",
          });
          const e5 = await server.sessions.append(sessionId, "assistant/message", {
            content: "m5",
          });
          report.assertToBe(e3.seq + 1, e4.seq, "e4 continues the log");
          report.assertToBe(e4.seq + 1, e5.seq, "e5 continues the log");
        } finally {
          await first.close();
        }

        const second = await openSseStream(
          `${baseUrl}/sessions/${sessionId}/stream?after=3`
        );
        try {
          report.assertToBe(200, second.response.status, "reconnect stream status");
          await waitForSseFrame(
            second.frames,
            () => sessionIds(second.frames, sessionId).length >= 2
          );
          const replayed = sessionIds(second.frames, sessionId);
          report.assertToEqual(
            [`${sessionId}:4`, `${sessionId}:5`],
            replayed.slice(0, 2),
            "reconnect replays the missed durable frames in order"
          );
          report.assertToBe(
            false,
            replayed.some((id) => {
              const seq = Number(id.split(":").pop());
              return seq <= 3;
            }),
            "reconnect never replays a frame at or below the cursor"
          );

          const e6 = await server.sessions.append(sessionId, "user/message", {
            content: "m6",
          });
          await waitForSseFrame(
            second.frames,
            (frame) => frame.id === `${sessionId}:${e6.seq}`
          );
          await new Promise((resolve) => setTimeout(resolve, 80));
          const ids = sessionIds(second.frames, sessionId);
          report.assertToBe(
            1,
            ids.filter((id) => id === `${sessionId}:${e6.seq}`).length,
            "reconnected stream delivers the new live event once"
          );
          report.assertToEqual(
            new Set(ids).size,
            ids.length,
            "reconnected stream has no duplicate durable frames"
          );
        } finally {
          await second.close();
        }

        const third = await openStreamWithHeaders(
          `${baseUrl}/sessions/${sessionId}/stream`,
          { "last-event-id": `${sessionId}:5` }
        );
        try {
          report.assertToBe(200, third.status, "last-event-id stream status");
          await waitForSseFrame(
            third.frames,
            (frame) => frame.id === `${sessionId}:6`
          );
          const replayed = sessionIds(third.frames, sessionId);
          report.assertToEqual(
            [`${sessionId}:6`],
            replayed,
            "Last-Event-ID resumes after its cursor"
          );
        } finally {
          await third.close();
        }
      } finally {
        await server.close();
      }

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );

  void itReportsOnFailure(
    "STEP-3 - without a configured token a loopback caller may create and list sessions",
    async () => {
      const report = newReport();
      const alias = `saa-2649-loopback-${randomUUID()}`;
      const server = await bootHarness({
        ...bootBase,
        persistence: { adapter: "ram" as const, alias },
        port: 0,
      });

      try {
        const baseUrl = serverUrl(server);
        const created = await postJson<Record<string, any>>(
          `${baseUrl}/sessions`,
          { title: "loopback no token" }
        );
        report.assertToBe(201, created.status, "loopback create without token");
        report.assertToBeDefined(created.body.sessionId, "loopback session id");

        const read = await request<Record<string, any>>(
          `${baseUrl}/sessions/${created.body.sessionId}`
        );
        report.assertToBe(200, read.status, "loopback read without token");
        report.assertToBe(
          created.body.sessionId,
          read.body.sessionId,
          "loopback-created session is readable"
        );
      } finally {
        await server.close();
      }

      await submitReport(reporter, report, { status: 200, data: {} });
    }
  );
});
