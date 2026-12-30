/**
 * @module harness/tests/integration/server/install-updates.test
 * @summary The install jobs of the files extras and the GenUI engines through the updates entry:
 * a page that opens in the middle of an install reads `downloading` by the route and then receives
 * the pieces to `ready`; the job routes answer `401` without the token.
 */
import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import { FILES_EXTRA_UPDATES, type FilesExtraJob } from "../../../plugins/files/src/shared/extras";
import { GENUI_ENGINE_UPDATES, type GenuiEngineJob } from "../../../plugins/gen-ui/src/shared/engines";
import { CONNECTION_TYPE, type ConnectionType } from "../../../src/shared/updates";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { archive, archiveHost, integrityOf, testExtra } from "../../unit/plugins/files/extras-support";
import { request, serverUrl } from "./server-support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";

const TOKEN = "install-updates-token";
const bearer = { authorization: `Bearer ${TOKEN}` };
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-install-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-install-home-"));
const good = archive({ "package/dist/a.js": "export default 1;" });
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

describe("harness server integration: install jobs through the updates entry", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let host: Awaited<ReturnType<typeof archiveHost>>;
  let baseUrl = "";

  beforeAll(async () => {
    host = await archiveHost({
      "/slow": (response) => {
        const cut = Math.floor(good.length / 2);
        response.writeHead(200, { "content-type": "application/octet-stream" });
        response.write(good.subarray(0, cut));
        setTimeout(() => response.end(good.subarray(cut)), 300);
      },
    });
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "install-updates" },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: ["@decaf-ts/harness-files", "@decaf-ts/harness-genui"],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await host?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  /** A page of the real adapter that observes one install job and reads it by its route when told. */
  function follow<J>(type: ConnectionType, item: string, route: string) {
    const adapter = new ConnectionAdapter(type, { baseUrl, token: () => TOKEN });
    const reads: J[] = [];
    const pieces: J[] = [];
    const stop = adapter.item(item, "all", (data) => {
      if (data === undefined) {
        void request<J>(`${baseUrl}${route}`, { headers: bearer }).then((answer) => {
          if (answer.status === 200) reads.push(answer.body);
        });
        return;
      }
      pieces.push(data as J);
    });
    return { reads, pieces, stop };
  }

  const ready = <J extends { state: string }>(early: J[], late: J[]) => (): boolean =>
    early.length > 0 && late.length > 0 && early.at(-1)?.state === "ready" && late.at(-1)?.state === "ready";

  it("the job routes answer 401 without the token", async () => {
    expect((await request(`${baseUrl}/files/extras/job`)).status).toBe(401);
    expect((await request(`${baseUrl}/genui/engines/job`)).status).toBe(401);
  });

  it("C39 files: a page opened in the middle reads downloading by the route, then receives the pieces to ready", async () => {
    for (const type of [CONNECTION_TYPE.SSE, CONNECTION_TYPE.WEBSOCKET]) {
      const extras = await libService<any>("harness-files-extras");
      extras.configure({
        directory: join(harnessHome, "externals", "files"),
        extras: [testExtra(`${host.url}/slow`, good, "pdf")],
      });
      const early = follow<FilesExtraJob>(type, FILES_EXTRA_UPDATES, "/files/extras/job");
      const stops = [early.stop];
      try {
        await waitFor(async () => early.reads.length, (count) => count >= 1, 8_000, 10);
        expect(early.reads[0]).toEqual({ id: null, state: "idle" });
        const started = await request(`${baseUrl}/files/extras/pdf/install`, {
          method: "POST",
          headers: bearer,
        });
        expect(started.status).toBe(202);
        const late = follow<FilesExtraJob>(type, FILES_EXTRA_UPDATES, "/files/extras/job");
        stops.push(late.stop);
        await waitFor(async () => late.reads.length, (count) => count >= 1, 8_000, 10);
        expect(late.reads[0].id).toBe("pdf");
        expect(late.reads[0].state).toBe("downloading");
        await waitFor(async () => ready(early.pieces, late.pieces)(), (done) => done, 15_000, 20);
        const states = late.pieces.map((job) => job.state);
        expect(states).toContain("verifying");
        expect(states).toContain("installing");
        expect(states.indexOf("installing")).toBeGreaterThan(states.indexOf("verifying"));
        expect(late.pieces.at(-1)).toEqual({ id: "pdf", state: "ready" });
        expect(early.pieces.at(-1)).toEqual({ id: "pdf", state: "ready" });
      } finally {
        while (stops.length) stops.pop()!();
        await wait(100);
      }
    }
  });

  it("C39 genui: a page opened in the middle reads downloading by the route, then receives the pieces to ready", async () => {
    const engine = (id: "maplibre" | "three") => ({
      id,
      version: "1",
      bytes: good.length,
      host: "127.0.0.1",
      licence: "MIT",
      packages: [
        {
          name: "pkg",
          version: "1.0.0",
          url: `${host.url}/slow`,
          integrity: integrityOf(good),
          files: [{ name: "a.js", path: "dist/a.js" }],
        },
      ],
    });
    const types: Array<[ConnectionType, "maplibre" | "three"]> = [
      [CONNECTION_TYPE.SSE, "maplibre"],
      [CONNECTION_TYPE.WEBSOCKET, "three"],
    ];
    for (const [type, id] of types) {
      const engines = await libService<any>("harness-genui-engines");
      engines.configure({
        directory: join(harnessHome, "externals", "genui"),
        engines: [engine("maplibre"), engine("three")],
      });
      const early = follow<GenuiEngineJob>(type, GENUI_ENGINE_UPDATES, "/genui/engines/job");
      const stops = [early.stop];
      try {
        await waitFor(async () => early.reads.length, (count) => count >= 1, 8_000, 10);
        expect(early.reads[0]).toEqual({ id: null, state: "idle" });
        const started = await request(`${baseUrl}/genui/engines/${id}/install`, {
          method: "POST",
          headers: bearer,
        });
        expect(started.status).toBe(202);
        const late = follow<GenuiEngineJob>(type, GENUI_ENGINE_UPDATES, "/genui/engines/job");
        stops.push(late.stop);
        await waitFor(async () => late.reads.length, (count) => count >= 1, 8_000, 10);
        expect(late.reads[0].id).toBe(id);
        expect(late.reads[0].state).toBe("downloading");
        await waitFor(async () => ready(early.pieces, late.pieces)(), (done) => done, 15_000, 20);
        const states = late.pieces.map((job) => job.state);
        expect(states).toContain("verifying");
        expect(states).toContain("installing");
        expect(states.indexOf("installing")).toBeGreaterThan(states.indexOf("verifying"));
        expect(late.pieces.at(-1)).toEqual({ id, state: "ready" });
        expect(early.pieces.at(-1)).toEqual({ id, state: "ready" });
      } finally {
        while (stops.length) stops.pop()!();
        await wait(100);
      }
    }
  });
});
