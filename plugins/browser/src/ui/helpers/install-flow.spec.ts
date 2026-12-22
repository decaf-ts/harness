/**
 * @module harness-browser/ui/helpers/install-flow.spec
 * @description The no-chrome screen without Angular: view model, flow and HTTP feed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IBrowserInstallEvent, IBrowserNoChromeInfo } from "../../shared/protocol.js";
import { createHttpBrowserInstallFeed } from "../transport/browser-install-feed.js";
import { createInstallFlow, type IInstallView, installView } from "./install-flow.js";

const INFO: IBrowserNoChromeInfo = {
  state: "no-chrome",
  platform: "linux",
  arch: "x64",
  searched: [],
  install: {
    commands: ["node node_modules/playwright-core/cli.js install chromium", "sudo apt-get install -y chromium"],
    note: "",
    download: {
      browser: "Chrome for Testing",
      version: "158.0.8127.18",
      url: "https://cdn.playwright.dev/builds/cft/158.0.8127.18/linux64/chrome-linux64.zip",
      maxBytes: 1024 ** 3,
    },
  },
};
const IDLE: IBrowserInstallEvent = { t: "install", state: "idle" };

class FakeEventSource {
  static readonly CLOSED = 2;
  static readonly all: FakeEventSource[] = [];
  readyState = 1;
  onerror: (() => void) | null = null;
  private listener: ((message: { data: string }) => void) | undefined;
  constructor(readonly url: string) {
    FakeEventSource.all.push(this);
  }
  addEventListener(_name: string, listener: (message: { data: string }) => void): void {
    this.listener = listener;
  }
  close(): void {
    this.readyState = FakeEventSource.CLOSED;
  }
  emit(event: Omit<IBrowserInstallEvent, "t">): void {
    this.listener?.({ data: JSON.stringify({ t: "install", ...event }) });
  }
}

describe("no-chrome install flow", () => {
  let status = 202;
  let answer: object = { t: "install", state: "downloading", progress: 0 };
  const request = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
    async () => new Response(JSON.stringify(answer), { status })
  );
  const methods = (): unknown[] => request.mock.calls.map(([, init]) => init.method);

  beforeEach(() => {
    status = 202;
    answer = { t: "install", state: "downloading", progress: 0 };
    FakeEventSource.all.length = 0;
    vi.stubGlobal("EventSource", FakeEventSource);
    vi.stubGlobal("fetch", request);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    request.mockClear();
  });

  /** A screen over the HTTP feed, with everything it showed. */
  function screen() {
    const views: IInstallView[] = [installView(INFO, IDLE)];
    const ready = vi.fn();
    const feed = createHttpBrowserInstallFeed({ baseUrl: "http://harness.test/", token: "t0ken" });
    const flow = createInstallFlow(feed, { onEvent: (event) => views.push(installView(INFO, event)), onReady: ready });
    const last = (): IInstallView => views.at(-1)!;
    const stream = async (): Promise<FakeEventSource> => {
      await vi.waitFor(() => expect(FakeEventSource.all.length).toBeGreaterThan(0));
      return FakeEventSource.all.at(-1)!;
    };
    return { flow, ready, views, last, stream };
  }

  it("[C59] offers the download with its version, host and size, and requests nothing before the click", () => {
    const { last } = screen();
    expect(last()).toEqual({
      confirmation: {
        browser: "Chrome for Testing",
        version: "158.0.8127.18",
        host: "cdn.playwright.dev",
        size: "1 GB",
      },
      running: false,
      downloadKey: "browser.install.download",
      commands: INFO.install.commands,
    });
    expect(request).not.toHaveBeenCalled();
    expect(FakeEventSource.all).toHaveLength(0);
    const install = { commands: INFO.install.commands, note: "" };
    expect(installView({ ...INFO, install }, IDLE)).not.toHaveProperty("confirmation");
  });

  it("[C60] sends one POST, follows one stream, cancels with DELETE and reports ready once", async () => {
    const { flow, ready, last, stream } = screen();
    flow.download();
    flow.download();
    expect(last()).toMatchObject({ running: true, statusKey: "browser.install.state.downloading" });
    const source = await stream();
    expect(request.mock.calls).toEqual([
      ["http://harness.test/browser/chrome/install", { method: "POST", headers: { authorization: "Bearer t0ken" } }],
    ]);
    expect(source.url).toBe("http://harness.test/browser/chrome/install");
    source.emit({ state: "downloading", progress: 0.42 });
    expect(last().percent).toBe(42);
    for (const [state, key] of [
      ["extracting", "extracting"],
      ["verifying", "verifying"],
      ["installing-deps", "installingDeps"],
    ] as const) {
      source.emit({ state });
      expect(last().statusKey).toBe(`browser.install.state.${key}`);
      expect(last()).not.toHaveProperty("percent");
    }
    flow.cancel();
    expect(methods()).toEqual(["POST", "DELETE"]);
    source.emit({ state: "idle" });
    expect(last()).toMatchObject({ running: false, downloadKey: "browser.install.download" });
    expect(source.readyState).toBe(FakeEventSource.CLOSED);

    flow.download();
    await vi.waitFor(() => expect(FakeEventSource.all).toHaveLength(2));
    FakeEventSource.all[1]!.emit({ state: "ready" });
    FakeEventSource.all[1]!.emit({ state: "ready" });
    expect(ready).toHaveBeenCalledTimes(1);
  });

  it("[C61] offers a retry with the message of each failure", async () => {
    const { flow, ready, last, stream } = screen();
    flow.download();
    (await stream()).emit({ state: "failed", code: "install-timeout" });
    expect(last()).toMatchObject({
      running: false,
      downloadKey: "browser.retry",
      failureKey: "browser.install.failure.timeout",
    });
    const keys = (["install-failed", "install-verify-failed", "install-too-large", undefined] as const).map(
      (code) => installView(INFO, { t: "install", state: "failed", ...(code ? { code } : {}) }).failureKey
    );
    expect(keys).toEqual(["failed", "verify", "tooLarge", "request"].map((key) => `browser.install.failure.${key}`));

    status = 422;
    answer = { t: "install", state: "idle", code: "unsupported-platform" };
    flow.download();
    await vi.waitFor(() => expect(last().failureKey).toBe("browser.install.failure.unsupported"));
    request.mockRejectedValueOnce(new Error("offline"));
    flow.download();
    await vi.waitFor(() => expect(last().failureKey).toBe("browser.install.failure.request"));
    expect(FakeEventSource.all).toHaveLength(1);
    expect(ready).not.toHaveBeenCalled();
  });

  it("[C65] shows the command being run, then only the one left to the user", async () => {
    const command = "pkexec node cli.js install-deps chromium";
    const manualCommand = "sudo node cli.js install-deps chromium";
    const running = installView(INFO, {
      t: "install",
      state: "installing-deps",
      deps: { status: "running", command, manualCommand },
    });
    expect(running.libraries).toEqual({ command, manual: false });
    for (const result of ["declined", "unavailable", "failed"] as const) {
      const { flow, ready, last, stream } = screen();
      FakeEventSource.all.length = 0;
      flow.download();
      (await stream()).emit({ state: "ready", deps: { status: result, manualCommand } });
      expect(last().libraries).toEqual({ command: manualCommand, manual: true });
      expect(ready).not.toHaveBeenCalled();
    }
    expect(installView(INFO, { t: "install", state: "ready", deps: { status: "installed" } })).not.toHaveProperty(
      "libraries"
    );
    expect(installView(INFO, { t: "install", state: "ready" })).not.toHaveProperty("libraries");
    expect(JSON.stringify(running)).not.toMatch(/password/i);
  });
});
