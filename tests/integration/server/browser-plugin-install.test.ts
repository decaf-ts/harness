import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { removeDir } from "../../unit/core/tools/support";
import {
  bootBrowser,
  browserHome,
  EXTERNALS_BUILD,
  libService,
  openStream,
  pretendHost,
} from "./browser-plugin-support";
import { postJson, request, serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const home = browserHome();
const externals = join(home, "externals");
const build = join(externals, EXTERNALS_BUILD);
const executable = join(build, "chrome-linux64/chrome");

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

/** The whole install over HTTP, with a pretended download: no browser is fetched nor run as root. */
describe("harness server integration: browser install", () => {
  let server: HarnessServer;
  let base = "";
  let host: Awaited<ReturnType<typeof pretendHost>>;
  let service: any;
  let finishDownload: () => void = () => undefined;
  let librariesMissing = true;

  beforeAll(async () => {
    server = await bootBrowser({ alias: "browser-install" });
    base = `${serverUrl(server)}/browser`;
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

  it("[C52] streams every step of the install, and its current state to who arrives later", async () => {
    const setTimer = vi.spyOn(globalThis, "setInterval");
    const first = await openStream(`${base}/chrome/install`);
    let late: Awaited<ReturnType<typeof openStream>> | undefined;
    try {
      expect(first.response.headers.get("content-type")).toContain("text/event-stream");
      expect(await first.until("install")).toEqual({ t: "install", state: "idle" });
      expect(setTimer.mock.calls.some(([, ms]) => ms === 15_000)).toBe(true);
      const started = await postJson(`${base}/chrome/install`, {});
      expect([started.status, started.body]).toEqual([202, { t: "install", state: "downloading", progress: 0 }]);
      expect((await postJson(`${base}/chrome/install`, {})).status).toBe(200);
      await first.until("install", (event) => event["progress"] === 0.5);
      late = await openStream(`${base}/chrome/install`);
      expect(await late.until("install")).toEqual({ t: "install", state: "downloading", progress: 0.5 });
      finishDownload();
      const ready = await first.until("install", (event) => event["state"] === "ready");
      expect(ready["deps"]).toEqual({
        status: "declined",
        manualCommand: expect.stringMatching(/^sudo .*install-deps chromium$/),
      });
      const states = first.events.map((event) => event.data["state"]);
      expect(states.filter((state, index) => state !== states[index - 1])).toEqual([
        "idle",
        "downloading",
        "extracting",
        "verifying",
        "installing-deps",
        "ready",
      ]);
      const deps = first.events.find((event) => event.data["state"] === "installing-deps")!.data["deps"];
      expect(deps).toMatchObject({ status: "running", command: expect.stringMatching(/^pkexec /) });
    } finally {
      setTimer.mockRestore();
      first.close();
      late?.close();
    }
  });

  it("[C56] finds the installed browser with no restart, once it launches", async () => {
    // Its libraries are missing: the build is there, and it does not launch.
    host.files.add(executable).add(join(build, "INSTALLATION_COMPLETE"));
    const { body: missing } = await request(`${base}/chrome/status`);
    expect(missing["state"]).toBe("no-chrome");
    expect(missing["searched"]).toContainEqual({
      source: "externals",
      candidate: executable,
      outcome: "launch-failed",
    });
    librariesMissing = false;
    host.launching.add(executable);
    const { body: status } = await request(`${base}/chrome/status`);
    expect(status).toMatchObject({ state: "ready", chrome: { source: "externals", path: executable } });

    const views = await libService("harness-browser-views");
    const { launchConfig } = views.registry.options.createManager();
    expect(await launchConfig.executablePath()).toBe(executable);
  });

  it("ends the open streams when the plugin stops, and gives none to HEAD", async () => {
    expect((await fetch(`${base}/chrome/install`, { method: "HEAD" })).status).toBe(200);
    const stream = await openStream(`${base}/chrome/install`);
    await stream.until("install");
    const event = service.event;
    await service.dispose();
    const deadline = Date.now() + 2000;
    while (!stream.ended() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 10));
    expect(stream.ended()).toBe(true);
    expect(service.listeners.size).toBe(0);
    expect(service.event).toEqual(event);
  });

  it("[C53] answers 200 to a cancel with nothing to cancel", async () => {
    const answer = await request(`${base}/chrome/install`, { method: "DELETE" });
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({ state: "ready" });
  });
});
