/**
 * @module harness/tests/integration/server/session-info.test
 * @summary The session info routes and the `SessionTasks` update item on the real server, driven by
 * the real adapter of the page over SSE and WebSocket. Boots the built server (`npm run build` when
 * `lib` is older than `src/backend`).
 */
import "reflect-metadata";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import {
  SESSION_TASKS_UPDATES,
  type SessionConnectorsAnswer,
  type SessionInstructionsAnswer,
  type SessionTasksAnswer,
} from "../../../src/shared/session/info";
import { CONNECTION_TYPE, type ConnectionType } from "../../../src/shared/updates";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { request, serverUrl } from "./server-support";

const TOKEN = "fake-test-token-not-a-secret";
const bearer = { authorization: `Bearer ${TOKEN}` };
const root = mkdtempSync(join(tmpdir(), "harness-session-info-"));
const workspaceRoot = join(root, "workspace");
const home = join(root, "home");
for (const dir of [workspaceRoot, home]) {
  mkdirSync(dir, { recursive: true });
}

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = home;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
delete process.env.HARNESS__MCP__SERVERS;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

let server: HarnessServer;
let baseUrl = "";
const stops: Array<() => void> = [];

function path(suffix: string): string {
  return `${baseUrl}${suffix}`;
}

function headers(withToken = true): Record<string, string> {
  return withToken
    ? { ...bearer, "content-type": "application/json" }
    : { "content-type": "application/json" };
}

beforeAll(async () => {
  server = await bootHarnessFromLib({
    persistence: { adapter: "ram", alias: "session-info-routes" } as any,
    port: 0,
    host: "127.0.0.1",
    profile: "web",
    patchPath: false,
    pluginRoots: [],
  });
  baseUrl = serverUrl(server);
});

afterEach(async () => {
  while (stops.length) stops.pop()!();
  await wait(50);
});

afterAll(async () => {
  await server?.close();
  await removeDir(root);
  for (const name of [
    "AUTH__TOKEN",
    "HOME",
    "LLM__PROVIDER",
    "TOOLS__WORKSPACE_ROOT",
  ]) {
    delete process.env[`HARNESS__${name}`];
  }
});

describe("session info routes (real server)", () => {
  it("C13 answers, refuses and does not find", async () => {
    const session = await server.sessions.createSession({
      title: "session info routes",
    } as any);
    const id = session.sessionId;
    const unknown = "missing-conversation-id";

    const connectors = await request<SessionConnectorsAnswer>(
      path(`/sessions/${id}/connectors`),
      { headers: headers() }
    );
    expect(connectors.status).toBe(200);
    expect(Array.isArray(connectors.body.connectors)).toBe(true);

    const instructions = await request<SessionInstructionsAnswer>(
      path(`/sessions/${id}/instructions`),
      { headers: headers() }
    );
    expect(instructions.status).toBe(200);
    expect(Array.isArray(instructions.body.files)).toBe(true);

    const tasks = await request<SessionTasksAnswer>(path(`/sessions/${id}/tasks`), {
      headers: headers(),
    });
    expect(tasks.status).toBe(200);
    expect(tasks.body).toEqual({ running: [], ended: 0 });

    const unknownTask = await request(
      path(`/sessions/${id}/tasks/unknown-task/stop`),
      { method: "POST", headers: headers(), body: "{}" }
    );
    expect(unknownTask.status).toBe(404);

    for (const route of [
      ["GET", `/sessions/${id}/connectors`],
      ["GET", `/sessions/${id}/instructions`],
      ["GET", `/sessions/${id}/tasks`],
      ["POST", `/sessions/${id}/tasks/unknown-task/stop`],
    ] as const) {
      const withoutToken = await request(path(route[1]), {
        method: route[0],
        headers: headers(false),
        ...(route[0] === "POST" ? { body: "{}" } : {}),
      });
      expect(withoutToken.status, `${route[0]} ${route[1]} without token`).toBe(
        401
      );
      const missing = await request(path(route[1].replace(id, unknown)), {
        method: route[0],
        headers: headers(),
        ...(route[0] === "POST" ? { body: "{}" } : {}),
      });
      expect(missing.status, `${route[0]} ${route[1]} unknown conversation`).toBe(
        404
      );
    }
  });
});

describe.each([CONNECTION_TYPE.SSE, CONNECTION_TYPE.WEBSOCKET])(
  "SessionTasks updates by %s",
  (type: ConnectionType) => {
    it("C14 the page is told", async () => {
      const session = await server.sessions.createSession({
        title: `session tasks ${type}`,
        model: "mock-model",
      } as any);
      const id = session.sessionId;
      const adapter = new ConnectionAdapter(type, {
        baseUrl,
        token: () => TOKEN,
      });
      let changes = 0;
      const stop = adapter.item(SESSION_TASKS_UPDATES, id, () => {
        changes += 1;
      });
      stops.push(stop);
      await waitFor(async () => changes, (count) => count >= 1, 10_000, 20);

      const beforeStart = changes;
      const started = await request<{ id: string }>(path("/jobs"), {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          argv: [process.execPath, "-e", "setTimeout(() => {}, 60000)"],
          sessionId: id,
          label: "long task",
        }),
      });
      expect(started.status).toBe(201);
      const jobId = started.body.id;
      await waitFor(async () => changes, (count) => count > beforeStart, 10_000, 20);

      const listed = await request<SessionTasksAnswer>(
        path(`/sessions/${id}/tasks`),
        { headers: headers() }
      );
      expect(listed.status).toBe(200);
      const running = listed.body.running.find((task) => task.id === jobId);
      expect(running).toBeDefined();
      expect(running?.kind).toBe("command");
      expect(running?.label).toBe("long task");
      expect(running?.stopping).toBe(false);

      const beforeStop = changes;
      const stopped = await request<{ stopped: boolean }>(
        path(`/sessions/${id}/tasks/${jobId}/stop`),
        { method: "POST", headers: headers(), body: "{}" }
      );
      expect(stopped.status).toBe(200);
      expect(stopped.body).toEqual({ stopped: true });
      await waitFor(async () => changes, (count) => count > beforeStop, 10_000, 20);

      let ended: SessionTasksAnswer | undefined;
      await waitFor(
        async () => {
          const answer = await request<SessionTasksAnswer>(
            path(`/sessions/${id}/tasks`),
            { headers: headers() }
          );
          ended = answer.body;
          return answer.body;
        },
        (answer) =>
          !answer.running.some((task) => task.id === jobId) && answer.ended >= 1,
        10_000,
        50
      );
      expect(ended?.running.some((task) => task.id === jobId)).toBe(false);
      expect(ended?.ended).toBeGreaterThanOrEqual(1);
    });
  }
);
