/**
 * @module harness-browser/ui/helpers/install-flow.spec
 * @description The no-chrome screen without Angular: view model, flow and HTTP feed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HarnessUpdates } from "@decaf-ts/harness-core/ui/shell";
import { BROWSER_INSTALL_UPDATES } from "../../shared/constants.js";
import type { IBrowserInstallEvent, IBrowserNoChromeInfo } from "../../shared/protocol.js";
import { createHttpBrowserInstallFeed } from "../transport/install-feed.js";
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

/** A pretended server: the commands answer from its state, and the events arrive through the entry. */
class FakeServer {
  readonly calls: { method: string; url: string; authorization: string | null }[] = [];
  /** Present state the `GET /browser/chrome/install` route answers. */
  state: IBrowserInstallEvent = IDLE;
  /** Answers the next requests of a method with this instead of the route or `202`. */
  readonly answers = new Map<string, () => Response | Promise<Response>>();
  readonly fetch = vi.fn(async (url: string, init: RequestInit = {}): Promise<Response> => {
    const method = init.method ?? "GET";
    this.calls.push({ method, url, authorization: new Headers(init.headers).get("authorization") });
    const answer = this.answers.get(method);
    if (answer) return answer();
    if (method === "GET") return new Response(JSON.stringify(this.state), { status: 200 });
    if (method === "DELETE") return new Response(JSON.stringify(this.state), { status: 200 });
    return new Response(JSON.stringify(STARTED), { status: 202 });
  });
}

interface Observation {
  name: string;
  id: string;
  changed: (piece?: unknown) => void;
  options?: { lost?: () => void };
  stopped: boolean;
}

/** The updates entry of the test: what the server would tell the `BrowserInstall` item. */
function fakeUpdates() {
  const observed: Observation[] = [];
  const updates: HarnessUpdates = {
    read: (_name, _key, load) => load(),
    drop: () => undefined,
    observe: (name, id, changed, options) => {
      const entry: Observation = { name, id, changed, options, stopped: false };
      observed.push(entry);
      return () => {
        entry.stopped = true;
      };
    },
  };
  const last = (): Observation => observed.at(-1)!;
  return {
    updates,
    observed,
    last,
    read: () => last().changed(),
    piece: (event: IBrowserInstallEvent) => last().changed(event),
    lost: () => last().options?.lost?.(),
  };
}

describe("no-chrome install flow", () => {
  let server: FakeServer;
  let entry: ReturnType<typeof fakeUpdates>;
  const methods = (): string[] => server.calls.map((call) => call.method);

  beforeEach(() => {
    server = new FakeServer();
    entry = fakeUpdates();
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
    const feed = createHttpBrowserInstallFeed({
      baseUrl: "http://harness.test/",
      token: "t0ken",
      updates: entry.updates,
    });
    const flow = createInstallFlow(feed, { onEvent: (event) => views.push(installView(INFO, event)), onReady: ready });
    const last = (): IInstallView => views.at(-1)!;
    const from = entry.observed.length;
    /** Sends one state as a piece on the newest observation, and waits until the screen shows it. */
    const receive = async (event: Omit<IBrowserInstallEvent, "t">, observed = from + 1): Promise<void> => {
      await vi.waitFor(() => expect(entry.observed).toHaveLength(observed));
      const seen = views.length;
      const full = { t: "install", ...event } as IBrowserInstallEvent;
      server.state = full;
      entry.piece(full);
      await vi.waitFor(() => expect(views.length).toBeGreaterThan(seen));
    };
    /** Asks the newest observation to read the present state by its route. */
    const read = async (): Promise<void> => {
      await vi.waitFor(() => expect(entry.observed.length).toBeGreaterThan(0));
      entry.read();
    };
    return { flow, ready, views, last, receive, read, feed };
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
    expect(entry.observed).toEqual([]);
    const install = { commands: INFO.install.commands, note: "" };
    expect(installView({ ...INFO, install }, IDLE)).not.toHaveProperty("confirmation");
  });

  it("[C60] sends one POST, follows one item, reads the state by its route, cancels with DELETE and reports ready once", async () => {
    const { flow, ready, last, receive, read } = screen();
    flow.download();
    flow.download();
    expect(last()).toMatchObject({ running: true, statusKey: "browser.install.state.downloading" });
    await vi.waitFor(() => expect(entry.observed).toHaveLength(1));
    expect(entry.last()).toMatchObject({ name: BROWSER_INSTALL_UPDATES, id: "all" });
    server.state = { t: "install", state: "downloading", progress: 0.42 };
    await read();
    await vi.waitFor(() => expect(last().percent).toBe(42));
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
    expect(entry.last().stopped).toBe(true);

    flow.download();
    await receive({ state: "ready" }, 2);
    entry.piece({ t: "install", state: "ready" });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(ready).toHaveBeenCalledTimes(1);
  });

  it("a failed read is ignored when a piece came after it, and is tried again otherwise", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { flow, last, receive, read } = screen();
    flow.download();
    await receive({ state: "downloading", progress: 0.4 });
    let rejectRead!: (response: Response) => void;
    server.answers.set("GET", () => new Promise<Response>((resolve) => {
      rejectRead = resolve;
    }));
    await read();
    rejectRead(new Response("{}", { status: 503 }));
    await Promise.resolve();
    await Promise.resolve();
    entry.piece({ t: "install", state: "downloading", progress: 0.5 });
    await vi.waitFor(() => expect(last().percent).toBe(50));
    await vi.advanceTimersByTimeAsync(20);
    expect(last()).toMatchObject({ percent: 50 });
    expect(last().failureKey).toBeUndefined();
    expect(entry.last().stopped).toBe(false);

    // A read that fails with no newer piece starts the item's read again.
    let attempts = 0;
    server.answers.set("GET", () => {
      attempts += 1;
      return attempts === 1
        ? new Response("{}", { status: 503 })
        : new Response(JSON.stringify({ t: "install", state: "downloading", progress: 0.7 }), { status: 200 });
    });
    await read();
    await Promise.resolve();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(500);
    await vi.waitFor(() => expect(last().percent).toBe(70));
    expect(attempts).toBe(2);
    expect(last().failureKey).toBeUndefined();
    expect(entry.last().stopped).toBe(false);
  });

  it("connects again when the connection is lost, and gives up when the server refuses it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { flow, last, receive, read } = screen();
    flow.download();
    await receive({ state: "downloading", progress: 0.2 });
    entry.lost();
    await vi.advanceTimersByTimeAsync(600);
    await receive({ state: "extracting" }, 2);
    expect(last().statusKey).toBe("browser.install.state.extracting");
    // The token stopped being valid: the read by route answers 401 and the screen gives up.
    server.answers.set("GET", () => new Response("{}", { status: 401 }));
    entry.lost();
    await vi.advanceTimersByTimeAsync(600);
    await read();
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
    // Each new observation is told the connection is lost again: the delays run out and the screen fails.
    for (const [delay, count] of [
      [500, 2],
      [1000, 3],
      [2000, 4],
      [4000, 5],
      [8000, 6],
      [8000, 7],
      [8000, 8],
      [8000, 9],
    ] as const) {
      entry.lost();
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(last().running).toBe(true);
      await vi.advanceTimersByTimeAsync(1);
      await vi.waitFor(() => expect(entry.observed).toHaveLength(count));
    }
    entry.lost();
    await vi.advanceTimersByTimeAsync(1_000);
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
    expect(entry.observed).toHaveLength(1);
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
