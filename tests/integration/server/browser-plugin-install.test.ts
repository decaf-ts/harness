import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { removeDir } from "../../unit/core/tools/support";
import {
  bootBrowser,
  browserHome,
  EXTERNALS_BUILD,
  libService,
  openInstall,
  pretendHost,
} from "./browser-plugin-support";
import { postJson, request, serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "browser-install-token";
const home = browserHome();
// browserHome drops the token: this suite wants one, to prove the install routes refuse without it.
process.env.HARNESS__AUTH__TOKEN = TOKEN;
const externals = join(home, "externals");
const build = join(externals, EXTERNALS_BUILD);
const executable = join(build, "chrome-linux64/chrome");
const bearer = { authorization: `Bearer ${TOKEN}` };

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

/** The whole install over HTTP, with a pretended download: no browser is fetched nor run as root. */
describe("harness server integration: browser install", () => {
  let server: HarnessServer;
  let base = "";
  let root = "";
  let host: Awaited<ReturnType<typeof pretendHost>>;
  let service: any;
  let finishDownload: () => void = () => undefined;
  let librariesMissing = true;

  const get = (path: string, method = "GET", headers: Record<string, string> = {}) =>
    request(`${root}${path}`, { method, headers: { ...bearer, ...headers } });
  const post = (path: string, body: unknown = {}) =>
    postJson(`${root}${path}`, body, bearer);

  beforeAll(async () => {
    server = await bootBrowser({ alias: "browser-install" });
    root = serverUrl(server);
    base = `${root}/browser`;
    host = await pretendHost(externals);
    service = await libService("harness-browser-install");
    service.configure({
      ...service.options,
      config: { ...service.options.config, externalsDir: externals },
      platform: "linux",
      arch: "x64",
      installer: {
        install: async ({ onProgress, onExtracting }: any) => {
          onProgress(0.5);
          await new Promise<void>((resolve) => (finishDownload = resolve));
          onExtracting();
          await mkdir(dirname(executable), { recursive: true });
          await writeFile(executable, "");
          await writeFile(join(build, "INSTALLATION_COMPLETE"), "");
        },
      },
      privilege: { run: async () => "declined" },
      osRelease: async () => "ID=ubuntu\n",
      checkVersion: async () =>
        librariesMissing
          ? { output: "error while loading shared libraries: libnss3.so" }
          : { version: "158.0.8127.18", output: "" },
    });
  });
  afterAll(async () => {
    await server?.close();
    await removeDir(home);
  });

  it("[C52] streams every step of the install, answers its present state in JSON, and refuses it without the token", async () => {
    const first = openInstall(root, TOKEN);
    let late: ReturnType<typeof openInstall> | undefined;
    try {
      expect(await first.until("install")).toEqual({ t: "install", state: "idle" });
      const started = await post("/browser/chrome/install", {});
      expect([started.status, started.body]).toEqual([202, { t: "install", state: "downloading", progress: 0 }]);
      expect((await post("/browser/chrome/install", {})).status).toBe(200);
      await first.until("install", (event) => event["progress"] === 0.5);
      late = openInstall(root, TOKEN);
      // A page that arrives later reads the present state by the JSON route.
      const present = await get("/browser/chrome/install");
      expect(present.body).toEqual({ t: "install", state: "downloading", progress: 0.5 });
      finishDownload();
      const ready = await first.until("install", (event) => event["state"] === "ready");
      expect(ready["deps"]).toEqual({
        status: "declined",
        manualCommand: expect.stringMatching(/^sudo .*install-deps chromium$/),
      });
      const states = first.pieces.map((event: any) => event["state"]);
      expect(states.filter((state, index) => state !== states[index - 1])).toEqual([
        "idle",
        "downloading",
        "extracting",
        "verifying",
        "installing-deps",
        "ready",
      ]);
      const deps = first.pieces.find((event: any) => event["state"] === "installing-deps")!.deps;
      expect(deps).toMatchObject({ status: "running", command: expect.stringMatching(/^pkexec /) });

      const state = await get("/browser/chrome/install");
      expect(state.status).toBe(200);
      expect(state.body).toEqual(service.current);
      const refused = await request(`${root}/browser/chrome/install`);
      expect(refused.status).toBe(401);
    } finally {
      first.close();
      late?.close();
    }
  });

  it("[C56] finds the installed browser with no restart, once it launches", async () => {
    // Its libraries are missing: the build is there, and it does not launch.
    host.files.add(executable).add(join(build, "INSTALLATION_COMPLETE"));
    const { body: missing } = await get("/browser/chrome/status");
    expect(missing["state"]).toBe("no-chrome");
    expect(missing["searched"]).toContainEqual({
      source: "externals",
      candidate: executable,
      outcome: "launch-failed",
    });
    librariesMissing = false;
    host.launching.add(executable);
    const { body: status } = await get("/browser/chrome/status");
    expect(status).toMatchObject({ state: "ready", chrome: { source: "externals", path: executable } });

    const views = await libService("harness-browser-views");
    const { launchConfig } = views.registry.options.createManager();
    expect(await launchConfig.executablePath()).toBe(executable);
  });

  it("ends the followers when the plugin stops, and keeps the last install state", async () => {
    expect((await get("/browser/chrome/install", "HEAD")).status).toBe(200);
    const event = service.event;
    await service.dispose();
    expect(service.listeners.size).toBe(0);
    expect(service.event).toEqual(event);
  });

  it("[C53] answers 200 to a cancel with nothing to cancel", async () => {
    const answer = await get("/browser/chrome/install", "DELETE");
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({ state: "ready" });
  });
});
