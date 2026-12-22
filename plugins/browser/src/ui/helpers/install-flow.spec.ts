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

const STARTED = { t: "install", state: "downloading", progress: 0 };

/** A pretended server: streams stay open until the test ends them, commands are recorded. */
class FakeServer {
  readonly streams: FakeStream[] = [];
  readonly calls: { method: string; url: string; authorization: string | null }[] = [];
  /** Answers the next requests of a method with this instead of a stream or `202`. */
  readonly answers = new Map<string, () => Response | Promise<Response>>();
  readonly fetch = vi.fn(async (url: string, init: RequestInit = {}): Promise<Response> => {
    const method = init.method ?? "GET";
    this.calls.push({ method, url, authorization: new Headers(init.headers).get("authorization") });
    const answer = this.answers.get(method);
    if (answer) return answer();
    if (method !== "GET") return new Response(JSON.stringify(STARTED), { status: 202 });
    const stream = new FakeStream(init.signal!);
    this.streams.push(stream);
    return stream.response;
  });
}

class FakeStream {
  private controller!: ReadableStreamDefaultController<Uint8Array>;
  readonly response = new Response(
    new ReadableStream<Uint8Array>({ start: (controller) => void (this.controller = controller) }),
    { headers: { "content-type": "text/event-stream" } }
  );
  constructor(readonly signal: AbortSignal) {}
  emit(event: string, data: unknown): void {
    this.controller.enqueue(new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
  }
  end(): void {
    this.controller.close();
  }
}

describe("no-chrome install flow", () => {
  let server: FakeServer;
  const methods = (): string[] => server.calls.map((call) => call.method);

  beforeEach(() => {
    server = new FakeServer();
    vi.stubGlobal("fetch", server.fetch);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** A screen over the HTTP feed, with everything it showed. */
  function screen() {
    const views: IInstallView[] = [installView(INFO, IDLE)];
    const ready = vi.fn();
    const feed = createHttpBrowserInstallFeed({ baseUrl: "http://harness.test/", token: "t0ken" });
    const flow = createInstallFlow(feed, { onEvent: (event) => views.push(installView(INFO, event)), onReady: ready });
    const last = (): IInstallView => views.at(-1)!;
    /** Sends one state on the newest stream, and waits until the screen shows it. */
    const receive = async (event: Omit<IBrowserInstallEvent, "t">, stream = 1): Promise<void> => {
      await vi.waitFor(() => expect(server.streams).toHaveLength(stream));
      const seen = views.length;
      server.streams.at(-1)!.emit("install", { t: "install", ...event });
      await vi.waitFor(() => expect(views.length).toBeGreaterThan(seen));
    };
    return { flow, ready, views, last, receive };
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
    expect(server.calls).toEqual([]);
    const install = { commands: INFO.install.commands, note: "" };
    expect(installView({ ...INFO, install }, IDLE)).not.toHaveProperty("confirmation");
  });

  it("[C60] sends one POST, follows one stream, cancels with DELETE and reports ready once", async () => {
    const { flow, ready, last, receive } = screen();
    flow.download();
    flow.download();
    expect(last()).toMatchObject({ running: true, statusKey: "browser.install.state.downloading" });
    await receive({ state: "downloading", progress: 0.42 });
    expect(last().percent).toBe(42);
    const url = "http://harness.test/browser/chrome/install";
    expect(server.calls).toEqual([
      { method: "POST", url, authorization: "Bearer t0ken" },
      { method: "GET", url, authorization: "Bearer t0ken" },
    ]);
    for (const [state, key] of [
      ["extracting", "extracting"],
      ["verifying", "verifying"],
      ["installing-deps", "installingDeps"],
    ] as const) {
      await receive({ state });
      expect(last().statusKey).toBe(`browser.install.state.${key}`);
      expect(last()).not.toHaveProperty("percent");
    }
    flow.cancel();
    expect(methods()).toEqual(["POST", "GET", "DELETE"]);
    await receive({ state: "idle" });
    expect(last()).toMatchObject({ running: false, downloadKey: "browser.install.download" });
    expect(server.streams[0]!.signal.aborted).toBe(true);

    flow.download();
    await receive({ state: "ready" }, 2);
    server.streams[1]!.emit("install", { t: "install", state: "ready" });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(ready).toHaveBeenCalledTimes(1);
  });

  it("connects again when the stream drops, and gives up when the server refuses it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { flow, last, receive } = screen();
    flow.download();
    await receive({ state: "downloading", progress: 0.2 });
    server.streams[0]!.end();
    await vi.advanceTimersByTimeAsync(600);
    await receive({ state: "extracting" }, 2);
    expect(last().statusKey).toBe("browser.install.state.extracting");
    // The token stopped being valid: one more try, and no other.
    server.answers.set("GET", () => new Response("{}", { status: 401 }));
    server.streams[1]!.end();
    await vi.advanceTimersByTimeAsync(600);
    await vi.waitFor(() => expect(last().failureKey).toBe("browser.install.failure.request"));
    const { length } = server.calls;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(server.calls).toHaveLength(length);
  });

  it("gives up on a server that does not come back", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { flow, last, receive } = screen();
    flow.download();
    await receive({ state: "downloading", progress: 0.2 });
    server.answers.set("GET", () => Promise.reject(new TypeError("down")));
    server.streams[0]!.end();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(last().running).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(last().failureKey).toBe("browser.install.failure.request");
  });

  it("[C61] offers a retry with the message of each failure", async () => {
    const { flow, ready, last, receive } = screen();
    flow.download();
    await receive({ state: "failed", code: "install-timeout" });
    expect(last()).toMatchObject({
      running: false,
      downloadKey: "browser.retry",
      failureKey: "browser.install.failure.timeout",
    });
    const keys = (["install-failed", "install-verify-failed", "install-too-large", undefined] as const).map(
      (code) => installView(INFO, { t: "install", state: "failed", ...(code ? { code } : {}) }).failureKey
    );
    expect(keys).toEqual(["failed", "verify", "tooLarge", "request"].map((key) => `browser.install.failure.${key}`));

    const refusal = { t: "install", state: "idle", code: "unsupported-platform" };
    server.answers.set("POST", () => new Response(JSON.stringify(refusal), { status: 422 }));
    flow.download();
    await vi.waitFor(() => expect(last().failureKey).toBe("browser.install.failure.unsupported"));
    server.answers.set("POST", () => Promise.reject(new Error("offline")));
    flow.download();
    await vi.waitFor(() => expect(last().failureKey).toBe("browser.install.failure.request"));
    expect(server.streams).toHaveLength(1);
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
      const { flow, ready, last, receive } = screen();
      server.streams.length = 0;
      flow.download();
      await receive({ state: "ready", deps: { status: result, manualCommand } });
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
