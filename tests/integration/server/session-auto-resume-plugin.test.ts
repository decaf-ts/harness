/**
 * @module harness/tests/integration/server/session-auto-resume-plugin.test
 * @summary SAA-4353/SAA-4381: when the session-auto-resume plugin is
 * allowlisted at boot it mounts `GET /session-auto-resume`, `POST
 * /session-auto-resume/decide`, and the SSE stream, then disable removes the
 * routes and the `session/event` subscription (effect unwind).
 *
 * Boots the real harness from `lib/esm` so the ESM plugin package shares one
 * `@decaf-ts/core`, Nest, and `@decaf-ts/for-nest` instance with the server.
 */

import "reflect-metadata";
import "@angular/compiler";
import "zone.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEnvironmentInjector, runInInjectionContext } from "@angular/core";
import { HARNESS_UPDATES, type HarnessUpdates } from "@decaf-ts/harness-core/ui/shell";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import { RECOVERY_UPDATES } from "../../../plugins/session-auto-resume/src/contracts";
import { HarnessRecoveryService } from "../../../src/frontend/src/app/services/harness-recovery.service";
import { HarnessApiClient } from "../../../src/frontend/src/app/services/harness-api.client";
import { CONNECTION_TYPE, updateTopic } from "../../../src/shared/updates";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { postJson, request, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { libEventBus } from "./plugins-v2-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const SESSION_AUTO_RESUME_PLUGIN = "@decaf-ts/harness-session-auto-resume";
const SESSION_EVENT_CHANNEL = "session/event";

const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-session-auto-resume-ws-")
);
const harnessHome = mkdtempSync(
  join(tmpdir(), "harness-session-auto-resume-home-")
);

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

describe("harness server integration: allowlisted session auto-resume plugin", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-4353-session-auto-resume-on" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [SESSION_AUTO_RESUME_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  function toggle(action: "enable" | "disable") {
    return postJson(
      `${baseUrl}/plugins/${encodeURIComponent(SESSION_AUTO_RESUME_PLUGIN)}/${action}`
    );
  }

  it("serves the recovery view, decision, and event stream, and disable unwinds routes and the session subscription", async () => {
    const bus = await libEventBus();
    const enabledHandlers = bus.handlerCount(SESSION_EVENT_CHANNEL);
    expect(enabledHandlers).toBeGreaterThan(0);

    const status = (await server.loader.status()).find(
      (entry) => entry.name === SESSION_AUTO_RESUME_PLUGIN
    );
    expect(status?.enabled).toBe(true);

    const view = await request<Record<string, any>>(
      `${baseUrl}/session-auto-resume`
    );
    expect(view.status).toBe(200);
    expect(view.body.policy).toBe("ask");
    expect(view.body.unsettledPolicy).toBe("ask");
    expect(view.body.items).toEqual([]);
    expect(view.body.earlierRuns).toEqual([]);

    const decided = await postJson<Record<string, any>>(
      `${baseUrl}/session-auto-resume/decide`,
      {}
    );
    expect(decided.status).toBe(201);
    expect(decided.body.items).toEqual([]);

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
    }

    const disabled = await toggle("disable");
    expect(disabled.status).toBe(201);
    expect((disabled.body as { enabled?: boolean }).enabled).toBe(false);

    expect((await request(`${baseUrl}/session-auto-resume`)).status).toBe(404);
    expect(
      (await postJson(`${baseUrl}/session-auto-resume/decide`, {})).status
    ).toBe(404);
    expect(
      (await request(`${baseUrl}/session-auto-resume/stream`)).status
    ).toBe(404);
    expect(bus.handlerCount(SESSION_EVENT_CHANNEL)).toBeLessThan(
      enabledHandlers
    );

    // The tracker is shared with the server, which goes on telling whether a turn runs.
    const { sessionId } = (await postJson<{ sessionId: string }>(`${baseUrl}/sessions`, { title: "Tracked" })).body;
    const { sessions } = server as unknown as {
      sessions: { append(id: string, type: string, payload: Record<string, unknown>): Promise<unknown> };
    };
    await sessions.append(sessionId, "turn/start", { turnId: "tracked", sessionId });
    const tracked = await request<{ running?: boolean }>(`${baseUrl}/sessions/${sessionId}`);
    expect(tracked.body.running).toBe(true);
    await sessions.append(sessionId, "turn/end", { turnId: "tracked", sessionId, status: "done" });

    const reEnabled = await toggle("enable");
    expect(reEnabled.status).toBe(201);
    expect((reEnabled.body as { enabled?: boolean }).enabled).toBe(true);
    expect((await request(`${baseUrl}/session-auto-resume`)).status).toBe(200);
    expect(bus.handlerCount(SESSION_EVENT_CHANNEL)).toBe(enabledHandlers);

    await toggle("disable");
  });

  it("updates: a change of the recovery is told, and the service reads the view again; with the plugin off the item stays asked", async () => {
    expect((await toggle("enable")).status).toBe(201);
    const adapter = new ConnectionAdapter(CONNECTION_TYPE.SSE, { baseUrl });
    let told = 0;
    const stop = adapter.item(RECOVERY_UPDATES, "all", () => {
      told += 1;
    });
    try {
      await waitFor(async () => told, (count) => count >= 1, 5_000, 10);
      const before = told;
      const decided = await postJson(`${baseUrl}/session-auto-resume/decide`, {});
      expect(decided.status).toBe(201);
      await waitFor(async () => told, (count) => count > before, 5_000, 10);
    } finally {
      stop();
    }

    const disabled = await toggle("disable");
    expect(disabled.status).toBe(201);
    const topic = `${updateTopic(RECOVERY_UPDATES, "all")}.*`;
    const kept = await postJson<{ topics: string[] }>(`${baseUrl}/updates/subscribe`, { topics: [topic] });
    expect(kept.status).toBe(201);
    // A known source that is off keeps the topic asked, so it opens when the plugin comes back (connections fix F2).
    expect(kept.body.topics).toEqual([topic]);

    const view = {
      previousRun: "settled",
      policy: "ask",
      unsettledPolicy: "ask",
      selectionLimit: 10,
      items: [],
      earlierRuns: [],
    };
    const api = {
      isPluginEnabled: vi.fn(async () => true),
      autoResumeView: vi.fn(async () => view),
      autoResumeDecide: vi.fn(async () => view),
    };
    let changed: ((data?: unknown) => void) | undefined;
    const stopped = vi.fn();
    const updates: HarnessUpdates = {
      observe: (name, id, callback) => {
        expect([name, id]).toEqual([RECOVERY_UPDATES, "all"]);
        changed = callback;
        return stopped;
      },
    };
    const injector = createEnvironmentInjector(
      [
        { provide: HarnessApiClient, useValue: api },
        { provide: HARNESS_UPDATES, useValue: updates },
      ],
      null as never
    );
    try {
      const service = runInInjectionContext(injector, () => new HarnessRecoveryService());
      await service.ensureStarted();
      expect(api.autoResumeView).toHaveBeenCalledTimes(1);
      expect(changed).toBeDefined();
      changed!();
      await waitFor(
        async () => api.autoResumeView.mock.calls.length,
        (count) => count >= 2,
        2_000,
        10
      );
      expect(api.autoResumeView).toHaveBeenCalledTimes(2);
      service.dispose();
      expect(stopped).toHaveBeenCalledTimes(1);
    } finally {
      injector.destroy();
    }
    expect((await toggle("enable")).status).toBe(201);
  });
});
