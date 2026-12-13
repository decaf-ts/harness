/**
 * @module harness/tests/integration/server/session-auto-resume-inactive.test
 * @summary SAA-4353/SAA-4381: a discovered but non-allowlisted
 * session-auto-resume plugin contributes no `session/event` subscription, its
 * service is never registered, and every recovery route answers 404.
 */

import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { postJson, request, serverUrl } from "./server-support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import { libEventBus } from "./plugins-v2-support";

const SESSION_AUTO_RESUME_PLUGIN = "@decaf-ts/harness-session-auto-resume";
const SESSION_AUTO_RESUME_SERVICE = "harness-session-auto-resume";
const SESSION_EVENT_CHANNEL = "session/event";

const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-session-auto-resume-off-ws-")
);
const harnessHome = mkdtempSync(
  join(tmpdir(), "harness-session-auto-resume-off-home-")
);

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

jest.setTimeout(90_000);

describe("harness server integration: inactive session auto-resume plugin", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: {
        adapter: "ram",
        alias: "saa-4353-session-auto-resume-off",
      },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  it("stays inactive: no session/event subscription, no service, and every recovery route is absent", async () => {
    const discovered = await server.loader.discover();
    expect(
      discovered.some((entry) => entry.name === SESSION_AUTO_RESUME_PLUGIN)
    ).toBe(true);

    const status = (await server.loader.status()).find(
      (entry) => entry.name === SESSION_AUTO_RESUME_PLUGIN
    );
    expect(status?.enabled).toBe(false);

    const plugins = await request<
      Array<{ name: string; enabled?: boolean }>
    >(`${baseUrl}/plugins`);
    expect(plugins.status).toBe(200);
    expect(
      plugins.body.find((entry) => entry.name === SESSION_AUTO_RESUME_PLUGIN)
        ?.enabled
    ).toBe(false);

    expect((await request(`${baseUrl}/session-auto-resume`)).status).toBe(404);
    expect(
      (await postJson(`${baseUrl}/session-auto-resume/decide`, {})).status
    ).toBe(404);
    expect(
      (await request(`${baseUrl}/session-auto-resume/stream`)).status
    ).toBe(404);

    await expect(
      libService(SESSION_AUTO_RESUME_SERVICE)
    ).rejects.toThrow(/No Service found/);

    const bus = await libEventBus();
    const baselineHandlers = bus.handlerCount(SESSION_EVENT_CHANNEL);
    await bus.dispatch(SESSION_EVENT_CHANNEL, {
      type: "turn/start",
      sessionId: "inactive-session",
      seq: 0,
      payload: {},
    });
    expect(bus.handlerCount(SESSION_EVENT_CHANNEL)).toBe(baselineHandlers);
    expect((await request(`${baseUrl}/session-auto-resume`)).status).toBe(404);
  });

  function toggle(action: "enable" | "disable") {
    return postJson(
      `${baseUrl}/plugins/${encodeURIComponent(SESSION_AUTO_RESUME_PLUGIN)}/${action}`
    );
  }

  // Known defect, encoded as an expected failure so the suite stays green
  // until the owner fixes it: `PluginHttpRegistry.serveController` serializes
  // every controller return value with `response.json(value)`
  // (src/plugins/PluginHttpRegistry.ts:698) instead of handing an Observable to
  // Nest's SSE writer, so a controller mounted at runtime answers
  // `GET /session-auto-resume/stream` with `application/json` and a serialized
  // Subject. A boot-time allowlisted controller is mounted by Nest and streams
  // correctly (see session-auto-resume-plugin.test.ts).
  it.failing(
    "KNOWN DEFECT: a runtime-enabled controller keeps its SSE stream",
    async () => {
      const enabled = await toggle("enable");
      expect(enabled.status).toBe(201);
      const abort = new AbortController();
      try {
        const stream = await fetch(`${baseUrl}/session-auto-resume/stream`, {
          headers: { accept: "text/event-stream" },
          signal: abort.signal,
        });
        expect(stream.status).toBe(200);
        expect(stream.headers.get("content-type") ?? "").toContain(
          "text/event-stream"
        );
      } finally {
        abort.abort();
        await toggle("disable");
      }
    }
  );
});
