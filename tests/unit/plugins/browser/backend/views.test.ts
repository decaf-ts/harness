import "reflect-metadata";
import { BrowserManager } from "../../../../../plugins/browser/src/backend/browser/manager";
import { BrowserController } from "../../../../../plugins/browser/src/backend/http/BrowserController";
import { FramePacer } from "../../../../../plugins/browser/src/backend/screencast/core";
import {
  type IScreencastRegistryOptions,
  ScreencastRegistry,
} from "../../../../../plugins/browser/src/backend/screencast/registry";
import { BrowserRuntimeService } from "../../../../../plugins/browser/src/backend/services/BrowserRuntimeService";
import {
  type BrowserClientCommand,
  BROWSER_PERMISSIONS,
  BrowserNoChromeError,
  type BrowserServerEvent,
  type IBrowserCloseEvent,
  type IBrowserNoChromeInfo,
  type IBrowserViewSink,
  type IBrowserViewSource,
} from "../../../../../plugins/browser/src/shared/index";
import { eventually, FakeDriver, type FakePage, type FakeSession, launchConfig, type Reply } from "./fakes";

const OPEN = { t: "open", url: "http://site.test/", w: 800, h: 600, dpr: 1 } as const;
const HARNESS_PORT = 3080;

type Received = BrowserServerEvent | IBrowserCloseEvent;

/** Viewer that keeps what it receives. */
class Viewer implements IBrowserViewSink {
  readonly events: Received[] = [];
  ready = true;
  private drain: (() => void) | undefined;
  send(event: BrowserServerEvent): boolean {
    this.events.push(event);
    return this.ready;
  }
  close(event: IBrowserCloseEvent): void {
    this.events.push(event);
  }
  onDrain(listener: () => void): () => void {
    this.drain = listener;
    return () => (this.drain = undefined);
  }
  catchUp(): void {
    this.ready = true;
    this.drain?.();
  }
  of<T extends Received["t"]>(t: T): Extract<Received, { t: T }>[] {
    return this.events.filter((event) => event.t === t) as Extract<Received, { t: T }>[];
  }
}

/** The registry over pretended browsers: one driver for the agent, one for the owned views. */
function setup(options: { answer?: Reply } & Partial<IScreencastRegistryOptions> = {}) {
  const { answer, ...over } = options;
  const agent = new FakeDriver(answer);
  const own = new FakeDriver(answer);
  const settings = { ...launchConfig };
  const runtime = new BrowserRuntimeService();
  runtime.configure({ driver: agent, launchConfig: () => settings });
  const sessions = new Set(["s1"]);
  const registry = new ScreencastRegistry({
    runtime,
    requireChrome: async () => undefined,
    createManager: () => new BrowserManager({ ...launchConfig, denyDownloads: true, blockPopups: true }, own),
    sessionExists: async (id) => sessions.has(id),
    headless: () => settings.headless,
    allowedLoopback: "",
    maxViews: 4,
    graceMs: 30_000,
    resolveHost: async () => ["93.184.216.34"],
    ...over,
  });
  const attach = (viewId: string, sessionId?: string): Viewer => {
    const viewer = new Viewer();
    registry.attach(viewId, viewer, { harnessPort: HARNESS_PORT, ...(sessionId ? { sessionId } : {}) });
    return viewer;
  };
  /** Opens a view of its own and returns its page and protocol session. */
  const openOwned = async (command: Partial<typeof OPEN> = {}) => {
    const viewer = attach("v1");
    await registry.open("v1", { ...OPEN, ...command });
    const page = own.browsers[0]!.pages[0]!;
    const [cdp] = page.sessions;
    return { viewer, page, cdp: cdp! };
  };
  /** Opens a view on the browser the agent already uses. */
  const openShared = async () => {
    await runtime.getManager("s1").newTab("http://agent.test/");
    const viewer = attach("v1", "s1");
    await registry.open("v1", OPEN);
    const page = agent.browsers[0]!.pages[0]!;
    return { viewer, page, cdp: page.sessions[1]! };
  };
  const run = (command: BrowserClientCommand): Promise<void> => registry.command("v1", command);
  return { registry, runtime, agent, own, settings, sessions, attach, openOwned, openShared, run };
}

let world: ReturnType<typeof setup>;
const start = (options?: Parameters<typeof setup>[0]) => (world = setup(options));

afterEach(async () => {
  jest.useRealTimers();
  await world?.registry.dispose();
  await world?.runtime.dispose();
});

const frame = (cdp: FakeSession, data: string, sessionId = 1): void =>
  cdp.emit("Page.screencastFrame", { data, sessionId, metadata: { deviceWidth: 800, deviceHeight: 600 } });
const expressions = (cdp: FakeSession): string[] =>
  cdp.of("Runtime.evaluate").map((params) => String(params?.["expression"]));
/** Answers page expressions by a text they contain. */
const evaluating =
  (answers: Record<string, () => unknown>): Reply =>
  (method, params) => {
    if (method === "Page.captureScreenshot") return { data: "still" };
    if (method !== "Runtime.evaluate") return undefined;
    const key = Object.keys(answers).find((text) => String(params?.["expression"]).includes(text));
    return key === undefined ? undefined : { result: { value: answers[key]!() } };
  };

describe("opening a view", () => {
  it("[C30] fits the page to the clamped panel, loads the address and sends state, tabs and a frame", async () => {
    const { openOwned } = start({ answer: evaluating({}) });
    const { viewer, page, cdp } = await openOwned({ w: 5000, h: 100, dpr: 3 });
    expect(page.window).toEqual({ w: 1920, h: 287 });
    expect(cdp.of("Page.startScreencast")[0]).toMatchObject({ maxWidth: 3840, maxHeight: 400, format: "jpeg" });
    await eventually(() => {
      expect(page.goto).toHaveBeenCalledWith("http://site.test/", { waitUntil: "domcontentloaded" });
      expect(viewer.of("state").at(-1)).toMatchObject({
        url: "http://site.test/",
        title: "Title of http://site.test/",
      });
      expect(viewer.of("tabs")).toEqual([{ t: "tabs", tabs: [] }]);
      expect(viewer.of("frame")[0]).toMatchObject({ seq: 1, w: 1920, h: 200, jpeg: "still" });
    });
  });

  it("[C8] sends the no-chrome payload with the error and the close", async () => {
    const info: IBrowserNoChromeInfo = {
      state: "no-chrome",
      platform: "linux",
      arch: "x64",
      searched: [],
      install: { commands: [], note: "" },
    };
    const { registry, attach } = start({
      requireChrome: async () => {
        throw new BrowserNoChromeError(info);
      },
    });
    const viewer = attach("v1");
    await registry.open("v1", OPEN);
    expect(viewer.events).toEqual([
      { t: "error", code: "no-chrome", message: expect.any(String), noChrome: info },
      { t: "close", code: 4503, reason: "no-chrome", noChrome: info },
    ]);
    expect(registry.snapshot()).toEqual([]);
  });

  it("[C44] closes with 1011 when the browser does not start", async () => {
    const { registry, attach, own } = start();
    own.failure = new Error("crashed");
    const viewer = attach("v1");
    await registry.open("v1", OPEN);
    expect(viewer.of("error")[0]?.code).toBe("launch-failed");
    expect(viewer.of("close")).toEqual([{ t: "close", code: 1011, reason: "launch-failed" }]);
  });
});

describe("frames", () => {
  it("[C31] forwards a frame at once and acknowledges it one pace later", async () => {
    const { openOwned } = start();
    const { viewer, cdp } = await openOwned({ url: "" as never });
    jest.useFakeTimers();
    frame(cdp, "one", 7);
    expect(viewer.of("frame").at(-1)).toMatchObject({ jpeg: "one", w: 800, h: 600 });
    jest.advanceTimersByTime(99);
    expect(cdp.of("Page.screencastFrameAck")).toEqual([]);
    jest.advanceTimersByTime(1);
    expect(cdp.of("Page.screencastFrameAck")).toEqual([{ sessionId: 7 }]);
  });

  it("[C31] keeps the newest 64 frames for a viewer that falls behind", async () => {
    const { openOwned } = start();
    const { viewer, cdp } = await openOwned({ url: "" as never });
    viewer.ready = false;
    for (let index = 0; index <= 100; index += 1) frame(cdp, `f${index}`);
    expect(viewer.of("frame").map((event) => event.jpeg)).toEqual(["f0"]);
    viewer.catchUp();
    const received = viewer.of("frame").map((event) => event.jpeg);
    expect(received).toHaveLength(65);
    expect([received[1], received.at(-1)]).toEqual(["f37", "f100"]);

    const pacer = new FramePacer(() => false);
    for (let index = 0; index < 200; index += 1) pacer.push({ data: "", w: 1, h: 1 });
    expect(pacer.pending).toBe(64);
    pacer.dispose();
  });
});

describe("commands", () => {
  const COMMANDS: BrowserClientCommand[] = [
    OPEN,
    { t: "nav", url: "http://site.test/two" },
    { t: "back" },
    { t: "forward" },
    { t: "reload" },
    { t: "resize", w: 700, h: 500, dpr: 1, fixed: false },
    { t: "tab-select", id: "tab0" },
    { t: "tab-new" },
    { t: "tab-close", id: "tab0" },
    { t: "live", on: true },
    { t: "inspect", on: false },
    { t: "dialog-answer", accept: true },
    { t: "auth-answer", username: "u", password: "p" },
    { t: "auth-cancel" },
    { t: "select-answer", value: "a" },
    { t: "perm-list" },
    { t: "perm-set", id: "location", setting: "granted" },
    { t: "perm-reset" },
    { t: "perm-answer", id: 1, allow: true },
    { t: "mouse", k: "move", x: 1, y: 1, button: "none", buttons: 0, clicks: 0, mods: 0 },
    { t: "wheel", x: 1, y: 1, dx: 0, dy: 10, mods: 0 },
    { t: "key", k: "down", key: "a", code: "KeyA", mods: 0 },
    { t: "text", text: "hello" },
  ];

  /** The controller over a source, answering with `[status, body]`. */
  function controller(source: IBrowserViewSource) {
    class TestController extends BrowserController {
      protected override views(): IBrowserViewSource {
        return source;
      }
    }
    const routes = new TestController(undefined as never);
    return async (viewId: string, command: string, body: unknown): Promise<[number, any]> => {
      const answer: [number, any] = [0, undefined];
      const response = {
        status: (code: number) => ((answer[0] = code), response),
        json: (json: unknown) => (answer[1] = json),
      };
      await routes.command(viewId, command, body, response as never);
      return answer;
    };
  }

  it("[C32] accepts the 23 commands at their own path", async () => {
    const { registry, attach } = start();
    attach("v1");
    const post = controller(registry);
    expect(new Set(COMMANDS.map((command) => command.t)).size).toBe(23);
    for (const command of COMMANDS)
      expect([command.t, ...(await post("v1", command.t, command))]).toEqual([command.t, 200, { ok: true }]);
  });

  it("[C32] refuses a malformed or unknown command without reaching the view", async () => {
    const source = { command: jest.fn(), open: jest.fn() } as unknown as jest.Mocked<IBrowserViewSource>;
    const post = controller(source);
    const bad: [string, unknown][] = [
      ["explode", { t: "explode" }],
      ["constructor", { t: "constructor" }],
      ["back", { t: "forward" }],
      ["nav", undefined],
      ["nav", { t: "nav" }],
      ["open", { t: "open", url: "http://a.test", w: "800", h: 600, dpr: 1 }],
      ["mouse", { t: "mouse", k: "hover", x: 1, y: 1, button: "left", buttons: 0, clicks: 0, mods: 0 }],
      ["perm-set", { t: "perm-set", id: "location", setting: "maybe" }],
      ["text", { t: "text", text: "x".repeat(65 * 1024) }],
    ];
    for (const [name, body] of bad) expect((await post("v1", name, body))[0]).toBe(422);
    const [, secret] = await post("v1", "auth-answer", { t: "auth-answer", username: 5, password: "hunter2" });
    expect(JSON.stringify(secret)).not.toContain("hunter2");
    expect(source.command).not.toHaveBeenCalled();
  });

  it("[C33] refuses forbidden addresses with 423 and the reason, and lets local servers through", async () => {
    const { registry, openOwned } = start({
      resolveHost: async (host) => {
        if (host === "lost.test") throw new Error("no address");
        return [host === "local.test" ? "127.0.0.1" : "93.184.216.34"];
      },
    });
    const { viewer, page } = await openOwned({ url: "" as never });
    const post = controller(registry);
    const nav = (url: string) => post("v1", "nav", { t: "nav", url });
    const refused: [string, string][] = [
      ["file:///etc/passwd", "scheme"],
      ["not a url", "invalid"],
      ["http://169.254.1.2/", "link-local"],
      [`http://localhost:${HARNESS_PORT}/`, "harness"],
      [`http://127.0.0.1:${HARNESS_PORT}/`, "harness"],
      ["http://local.test:5173/", "loopback"],
      ["http://lost.test/", "dns"],
    ];
    for (const [url, reason] of refused) {
      expect(await nav(url)).toEqual([423, expect.objectContaining({ error: "BrowserUrlBlockedError", reason })]);
      expect(viewer.of("error").at(-1)).toMatchObject({ code: "url-blocked", message: reason });
    }
    expect(page.goto).not.toHaveBeenCalled();
    for (const url of ["http://localhost:5173/", "http://127.0.0.1:8080/"])
      expect(await nav(url)).toEqual([200, { ok: true }]);
    expect(page.goto).toHaveBeenCalledTimes(2);
  });

  it("[C33] refuses a forbidden address on open and leaves a page ready for another one", async () => {
    const { registry, attach, own } = start();
    const viewer = attach("v1");
    const post = controller(registry);
    const [status, body] = await post("v1", "open", { ...OPEN, url: "http://169.254.1.2/" });
    expect([status, body.reason]).toEqual([423, "link-local"]);
    expect(viewer.of("error")[0]).toMatchObject({ code: "url-blocked" });
    expect(viewer.of("close")).toEqual([]);
    await post("v1", "nav", { t: "nav", url: "http://site.test/" });
    expect(own.browsers[0]!.pages[0]!.goto).toHaveBeenCalledTimes(1);
  });

  it("answers 410 for a view id that cannot exist, so the panel reports it gone", async () => {
    const source = { attach: jest.fn() } as unknown as IBrowserViewSource;
    class TestController extends BrowserController {
      protected override views(): IBrowserViewSource {
        return source;
      }
    }
    const answer: [number, any] = [0, undefined];
    const response = {
      status: (code: number) => ((answer[0] = code), response),
      json: (body: unknown) => (answer[1] = body),
    };
    new TestController(undefined as never).stream("x".repeat(129), undefined, {}, response as never);
    expect(answer[0]).toBe(410);
    expect(answer[1]).toMatchObject({ statusCode: 410, message: "The browser view does not exist" });
    expect(source.attach).not.toHaveBeenCalled();
  });

  it("[C34] answers 404 without a stream and 409 for the fifth page", async () => {
    const { registry, attach } = start();
    const post = controller(registry);
    expect((await post("nobody", "back", { t: "back" }))[0]).toBe(404);
    for (const id of ["a", "b", "c", "d"]) {
      attach(id);
      expect((await post(id, "open", OPEN))[0]).toBe(200);
    }
    const fifth = attach("e");
    expect((await post("e", "open", OPEN))[0]).toBe(409);
    expect(fifth.events).toEqual([
      { t: "error", code: "too-many", message: expect.any(String) },
      { t: "close", code: 1013, reason: "too-many" },
    ]);
  });
});

describe("input", () => {
  const mouse = (k: "move" | "down" | "up", button: "left" | "right" = "left") =>
    ({ t: "mouse", k, x: 5, y: 6, button, buttons: 1, clicks: 1, mods: 8 }) as const;

  it("[C35] sends mouse, wheel, keys and text as protocol input, a release after its press", async () => {
    let release: () => void = () => undefined;
    const reading = new Promise<void>((resolve) => (release = resolve));
    const { openOwned, run } = start({
      answer: (_method, params) =>
        String(params?.["expression"]).includes("closest('select')") ? reading.then(() => ({})) : undefined,
    });
    const { cdp } = await openOwned();
    const down = run(mouse("down"));
    const up = run(mouse("up"));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(cdp.of("Input.dispatchMouseEvent")).toEqual([]);
    release();
    await Promise.all([down, up]);
    expect(cdp.of("Input.dispatchMouseEvent")).toEqual([
      { type: "mousePressed", x: 5, y: 6, button: "left", buttons: 1, clickCount: 1, modifiers: 8 },
      { type: "mouseReleased", x: 5, y: 6, button: "left", buttons: 1, clickCount: 1, modifiers: 8 },
    ]);
    await run({ t: "wheel", x: 1, y: 2, dx: 3, dy: 4, mods: 0 });
    expect(cdp.of("Input.dispatchMouseEvent").at(-1)).toEqual({
      type: "mouseWheel",
      x: 1,
      y: 2,
      deltaX: 3,
      deltaY: 4,
      modifiers: 0,
    });

    const typed = async (key: string, mods = 0) => {
      const before = cdp.of("Input.dispatchKeyEvent").length;
      await run({ t: "key", k: "down", key, code: "", mods });
      await run({ t: "key", k: "up", key, code: "", mods });
      return cdp
        .of("Input.dispatchKeyEvent")
        .slice(before)
        .map((event) => event?.["type"]);
    };
    expect(await typed("a")).toEqual(["rawKeyDown", "char", "keyUp"]);
    expect(await typed("Enter")).toEqual(["rawKeyDown", "char", "keyUp"]);
    expect(
      cdp.of("Input.dispatchKeyEvent").find((event) => event?.["type"] === "char" && event["key"] === "Enter")
    ).toMatchObject({ text: "\r", windowsVirtualKeyCode: 13 });
    expect(await typed("ArrowDown")).toEqual(["rawKeyDown", "keyUp"]);
    expect(await typed("c", 2)).toEqual(["rawKeyDown", "keyUp"]);
    expect(await typed("@", 3)).toEqual(["rawKeyDown", "char", "keyUp"]);
    await run({ t: "text", text: "olá" });
    expect(cdp.of("Input.insertText")).toEqual([{ text: "olá" }]);
  });

  it("[C36] shows dialogs and select lists, and answers them in the page", async () => {
    const popup = {
      options: [{ label: "A", value: "a", disabled: false }],
      selected: "a",
      rect: { x: 1, y: 2, width: 3, height: 4 },
    };
    let open = true;
    const { openOwned, run } = start({ answer: evaluating({ "closest('select')": () => (open ? popup : null) }) });
    const { viewer, cdp } = await openOwned();
    cdp.emit("Page.javascriptDialogOpening", { type: "prompt", message: "Name?", defaultPrompt: "Ana" });
    expect(viewer.of("dialog")).toEqual([{ t: "dialog", kind: "prompt", message: "Name?", defaultPrompt: "Ana" }]);
    await run({ t: "dialog-answer", accept: true, text: "Bia" });
    expect(cdp.of("Page.handleJavaScriptDialog")).toEqual([{ accept: true, promptText: "Bia" }]);

    await run(mouse("down"));
    await run(mouse("up"));
    expect(viewer.of("select")).toEqual([{ t: "select", ...popup }]);
    expect(cdp.of("Input.dispatchMouseEvent")).toEqual([]);
    await run({ t: "select-answer", value: "a" });
    expect(expressions(cdp).at(-1)).toContain('const wanted = "a"');
    open = false;
    await run(mouse("down"));
    await run(mouse("up"));
    expect(cdp.of("Input.dispatchMouseEvent")).toHaveLength(2);
  });

  it("[C36] asks for sign-in one question at a time, never logs it, and gives up after 60 s", async () => {
    const log = jest.fn();
    const { openOwned, run } = start({ log });
    const { viewer, cdp } = await openOwned({ url: "" as never });
    jest.useFakeTimers();
    const challenge = (requestId: string) =>
      cdp.emit("Fetch.authRequired", { requestId, authChallenge: { origin: "http://site.test", realm: requestId } });
    challenge("r1");
    challenge("r2");
    challenge("r3");
    expect(viewer.of("auth").map((event) => event.realm)).toEqual(["r1"]);
    await run({ t: "auth-answer", username: "ana", password: "hunter2" });
    await run({ t: "auth-cancel" });
    expect(viewer.of("auth").map((event) => event.realm)).toEqual(["r1", "r2", "r3"]);
    await jest.advanceTimersByTimeAsync(60_000);
    expect(viewer.of("auth-end")).toHaveLength(1);
    const answers = cdp
      .of("Fetch.continueWithAuth")
      .map((params) => [params?.["requestId"], params?.["authChallengeResponse"]]);
    expect(answers).toEqual([
      ["r1", { response: "ProvideCredentials", username: "ana", password: "hunter2" }],
      ["r2", { response: "CancelAuth" }],
      ["r3", { response: "Default" }],
    ]);
    expect(JSON.stringify([log.mock.calls, viewer.events])).not.toMatch(/hunter2|ana"/);
  });

  it("[C37] selects elements with capped fields, ends on Escape and limits the cursor events", async () => {
    const styles = {
      color: "red",
      background: "b",
      fontSize: "1px",
      fontWeight: "400",
      fontFamily: "f".repeat(300),
      opacity: "1",
    };
    const item = {
      selector: "#a",
      tag: "p",
      text: "t".repeat(500),
      html: "h".repeat(5000),
      rect: { x: 1, y: 1, width: 2, height: 2 },
      styles,
    };
    const queue: unknown[][] = [[{ type: "selection", items: [item] }], [{ type: "mode", mode: "off" }]];
    let cursors = 0;
    const { openOwned, run } = start({
      answer: evaluating({
        ".drain()": () => JSON.stringify(queue.shift() ?? []),
        getComputedStyle: () => ["pointer", "text"][cursors++ % 2],
      }),
    });
    const { viewer, page, cdp } = await openOwned({ url: "" as never });
    await run({ t: "inspect", on: true });
    expect(expressions(cdp).some((text) => text.includes("__dcfDesign") && text.includes("setMode"))).toBe(true);
    expect(viewer.of("inspect")).toEqual([{ t: "inspect", on: true }]);
    await run(mouse("up"));
    const [pick] = viewer.of("inspect-pick");
    expect(Object.keys(pick!.item.styles)).toEqual(["color", "background", "fontSize", "fontWeight", "fontFamily"]);
    expect([pick!.item.text.length, pick!.item.html.length, pick!.item.styles["fontFamily"]!.length]).toEqual([
      200, 1000, 200,
    ]);

    const installs = () => expressions(cdp).filter((text) => text.includes("designRuntime")).length;
    const before = installs();
    page.land("http://site.test/next");
    await eventually(() => expect(installs()).toBeGreaterThan(before));

    await run({ t: "key", k: "down", key: "Escape", code: "Escape", mods: 0 });
    expect(viewer.of("inspect").at(-1)).toEqual({ t: "inspect", on: false });

    for (let index = 0; index < 5; index += 1) await run(mouse("move"));
    await eventually(() => expect(viewer.of("cursor")).toEqual([{ t: "cursor", cursor: "pointer" }]));
    await new Promise((resolve) => setTimeout(resolve, 105));
    await run(mouse("move"));
    await eventually(() => expect(viewer.of("cursor").at(-1)).toEqual({ t: "cursor", cursor: "text" }));
  });
});

describe("size", () => {
  const resize = (w: number, fixed = false) => ({ t: "resize", w, h: 500, dpr: 2, fixed }) as const;

  it("[C38] stops the frames while the panel is dragged and resumes at the last size", async () => {
    const { openOwned, run } = start();
    const { viewer, page, cdp } = await openOwned();
    await run({ t: "live", on: false });
    expect(cdp.of("Page.stopScreencast").length).toBeGreaterThan(0);
    const [starts, frames] = [cdp.of("Page.startScreencast").length, viewer.of("frame").length];
    await run(resize(600));
    await run(resize(500));
    frame(cdp, "late");
    expect(viewer.of("frame")).toHaveLength(frames);
    expect(cdp.of("Page.startScreencast")).toHaveLength(starts);
    await run({ t: "live", on: true });
    expect(cdp.of("Page.startScreencast")).toHaveLength(starts + 1);
    expect(page.window.w).toBe(500);
  });

  it("[C38] applies one size at a time and skips the ones in between", async () => {
    const { openOwned, run } = start();
    const { page, cdp } = await openOwned();
    const before = cdp.of("Page.startScreencast").length;
    await Promise.all([700, 650, 600, 550].map((w) => run(resize(w))));
    expect(page.window.w).toBe(550);
    expect(cdp.of("Page.startScreencast")).toHaveLength(before + 2);
    const widths = cdp.of("Browser.setWindowBounds").map((params) => (params?.["bounds"] as { width: number }).width);
    expect(widths).not.toContain(650);
  });

  it("[C40] emulates a fixed size, fits a headless window and leaves a visible one alone", async () => {
    const { openOwned, run } = start();
    const { page, cdp } = await openOwned();
    await run(resize(390, true));
    expect(cdp.of("Emulation.setDeviceMetricsOverride")).toEqual([
      { width: 390, height: 500, deviceScaleFactor: 2, mobile: false },
    ]);
    await run(resize(640));
    expect(cdp.of("Emulation.clearDeviceMetricsOverride")).toHaveLength(1);
    expect(page.window).toEqual({ w: 640, h: 587 });
  });

  it("[C40] reports the measured size of a visible browser", async () => {
    const { openShared, run, settings } = start({ answer: evaluating({ innerWidth: () => [1111, 777] }) });
    settings.headless = false;
    const { viewer, cdp } = await openShared();
    await run(resize(640));
    expect(cdp.of("Browser.setWindowBounds")).toEqual([]);
    await eventually(() => expect(viewer.of("frame").at(-1)).toMatchObject({ w: 1111, h: 777, jpeg: "still" }));
  });

  it("[C14] emulates the panel size when the window cannot be measured", async () => {
    const { openOwned } = start({
      answer: (method) => (method === "Browser.getWindowForTarget" ? new Error("no window") : undefined),
    });
    const { cdp } = await openOwned({ w: 900, h: 700, dpr: 2 as never });
    expect(cdp.of("Emulation.setDeviceMetricsOverride")).toEqual([
      { width: 900, height: 700, deviceScaleFactor: 2, mobile: false },
    ]);
  });
});

describe("site permissions", () => {
  const SITE = "http://localhost:5173";
  const open = async (answer?: Reply) => {
    const context = start(answer ? { answer } : {});
    const owned = await context.openOwned({ url: `${SITE}/` as never });
    await eventually(() => expect(owned.page.url()).toBe(`${SITE}/`));
    const ask = (seq: number, api = "getCurrentPosition", extra = {}) =>
      owned.cdp.emit("Runtime.bindingCalled", {
        name: "__dcfPermissionAsk",
        payload: JSON.stringify({ api, seq, ...extra }),
      });
    const delivered = () =>
      expressions(owned.cdp).flatMap(
        (text) => /__dcfPermissionDeliver\((\d+), (true|false)\)$/.exec(text)?.slice(1).join(":") ?? []
      );
    return { ...context, ...owned, ask, delivered };
  };

  it("[C39] lists the 13 rows in order and applies a decision with the protocol descriptors", async () => {
    const { viewer, cdp, run } = await open((method, params) => {
      const name = (params?.["permission"] as { name?: string } | undefined)?.name;
      return method === "Browser.setPermission" && name === "file-system"
        ? new Error("Invalid PermissionDescriptor name: file-system")
        : undefined;
    });
    await run({ t: "perm-list" });
    const tried = cdp.of("Browser.setPermission").map((params) => params?.["permission"]);
    expect(tried).toEqual([
      { name: "camera" },
      { name: "microphone" },
      { name: "clipboard-read" },
      { name: "geolocation" },
      { name: "notifications" },
      { name: "midi" },
      { name: "midi", sysex: true },
      { name: "idle-detection" },
      { name: "speaker-selection" },
      { name: "window-management" },
      { name: "storage-access" },
      { name: "top-level-storage-access" },
      { name: "keyboard-lock" },
      { name: "file-system" },
    ]);
    const state = viewer.of("perm-state").at(-1)!;
    expect(state).toMatchObject({ origin: SITE, insecure: false, shared: false });
    expect(state.items.map((item) => item.id)).toEqual(BROWSER_PERMISSIONS.map((row) => row.id));
    expect(state.items.filter((item) => !item.supported).map((item) => item.id)).toEqual(["file-system"]);

    await run({ t: "perm-set", id: "camera-microphone", setting: "granted" });
    expect(cdp.of("Browser.setPermission").slice(-2)).toEqual([
      { permission: { name: "camera" }, setting: "granted", origin: SITE },
      { permission: { name: "microphone" }, setting: "granted", origin: SITE },
    ]);
    const setting = (id: string) =>
      viewer
        .of("perm-state")
        .at(-1)!
        .items.find((item) => item.id === id)?.setting;
    expect(setting("camera-microphone")).toBe("granted");
    await run({ t: "perm-set", id: "file-system", setting: "granted" });
    expect(setting("file-system")).toBe("prompt");
    await run({ t: "perm-reset" });
    expect(setting("camera-microphone")).toBe("prompt");
  });

  it("[C39] marks a plain http site outside this machine as insecure", async () => {
    const { openOwned } = start();
    const { viewer } = await openOwned();
    await eventually(() =>
      expect(viewer.of("perm-state").at(-1)).toMatchObject({ origin: "http://site.test", insecure: true })
    );
  });

  it("[C39] asks once for calls of the same row, one question at a time, and remembers the answer", async () => {
    const { viewer, run, ask, delivered } = await open();
    ask(1);
    ask(2, "watchPosition");
    ask(3, "clipboard.read");
    ask(4, "getDisplayMedia");
    expect(viewer.of("perm-ask")).toEqual([{ t: "perm-ask", id: 1, origin: SITE, permission: "location" }]);
    await run({ t: "perm-answer", id: 9, allow: true });
    expect(delivered()).toEqual([]);
    await run({ t: "perm-answer", id: 1, allow: true });
    expect(delivered()).toEqual(["1:true", "2:true"]);
    expect(viewer.of("perm-ask-end")).toEqual([{ t: "perm-ask-end", id: 1 }]);
    expect(viewer.of("perm-ask").at(-1)).toMatchObject({ id: 2, permission: "clipboard" });
    await run({ t: "perm-answer", id: 2, allow: false });
    ask(5);
    ask(6, "clipboard.readText");
    expect(delivered()).toEqual(["1:true", "2:true", "3:false", "5:true", "6:false"]);
    expect(viewer.of("perm-ask")).toHaveLength(2);
  });

  it("[C39] denies a question after 60 s without storing it, and at once without a viewer", async () => {
    const { registry, viewer, run, ask, delivered } = await open();
    jest.useFakeTimers();
    ask(1);
    await jest.advanceTimersByTimeAsync(59_999);
    expect(delivered()).toEqual([]);
    await jest.advanceTimersByTimeAsync(1);
    expect(delivered()).toEqual(["1:false"]);
    await run({ t: "perm-list" });
    expect(
      viewer
        .of("perm-state")
        .at(-1)!
        .items.find((item) => item.id === "location")?.setting
    ).toBe("prompt");
    registry.detach("v1", viewer);
    ask(2);
    expect(delivered()).toEqual(["1:false", "2:false"]);
  });
});

describe("the agent's browser", () => {
  it("[C41] closes with 4404 when the session does not exist", async () => {
    const { attach, registry } = start();
    const viewer = attach("v1", "nobody");
    await eventually(() => expect(viewer.of("close")).toEqual([{ t: "close", code: 4404, reason: "session-gone" }]));
    expect(viewer.of("error")[0]?.code).toBe("session-gone");
    expect(registry.snapshot()).toEqual([]);
  });

  it("[C41] shows the active tab through a session of its own and follows the agent", async () => {
    const { openShared, runtime, agent, own, registry } = start();
    const { viewer, page, cdp } = await openShared();
    expect(own.browsers).toHaveLength(0);
    expect(cdp.of("Page.startScreencast")).toHaveLength(1);
    expect(page.sessions[0]!.of("Page.startScreencast")).toEqual([]);
    expect(viewer.of("state").at(-1)).toMatchObject({ url: "http://agent.test/" });
    expect(viewer.of("tabs").at(-1)!.tabs).toEqual([
      { id: "tab0", title: "Title of http://agent.test/", url: "http://agent.test/", active: true },
    ]);

    await runtime.getManager("s1").newTab("http://second.test/");
    const second = agent.browsers[0]!.pages[1]!;
    await eventually(() => {
      expect(second.sessions[1]?.of("Page.startScreencast")).toHaveLength(1);
      expect(
        viewer
          .of("tabs")
          .at(-1)!
          .tabs.map((tab) => tab.active)
      ).toEqual([false, true]);
    });
    expect(cdp.detached).toBe(true);
    await registry.command("v1", { t: "tab-select", id: "tab0" });
    await eventually(() =>
      expect(
        viewer
          .of("tabs")
          .at(-1)!
          .tabs.map((tab) => tab.active)
      ).toEqual([true, false])
    );
    await registry.command("v1", { t: "tab-close", id: "tab0" });
    await registry.command("v1", { t: "tab-close", id: "tab1" });
    await eventually(() => expect(viewer.of("tabs").at(-1)!.tabs).toHaveLength(1));
    expect(runtime.peek("s1")!.listTabs()[0]!.url).toBe("about:blank");
  });

  it("[C41] leaves the agent's pages open when the viewer goes", async () => {
    const { openShared, registry, runtime } = start();
    const { viewer, cdp } = await openShared();
    registry.detach("v1", viewer);
    await eventually(() => expect(cdp.detached).toBe(true));
    expect(registry.snapshot()).toEqual([]);
    expect(runtime.peek("s1")!.listTabs()).toHaveLength(1);
  });

  it("[C15] shows when the agent is working", async () => {
    const { openShared, runtime } = start();
    const { viewer } = await openShared();
    runtime.setBusy("s1", true);
    runtime.setBusy("s1", false);
    expect(viewer.of("agent")).toEqual([
      { t: "agent", busy: true },
      { t: "agent", busy: false },
    ]);
  });

  it("[C41] brings a panel with a page of its own to the browser the agent opens", async () => {
    const { registry, runtime, attach } = start();
    const viewer = attach("v1", "s1");
    await registry.open("v1", OPEN);
    expect(registry.snapshot()).toEqual([{ viewId: "v1", mode: "owned", attached: true, sessionId: "s1" }]);
    runtime.setBusy("s1", true);
    await runtime.getManager("s1").newTab("http://agent.test/");
    runtime.setBusy("s1", false);
    await eventually(() =>
      expect(viewer.of("close")).toEqual([{ t: "close", code: 1012, reason: "agent-browser-started" }])
    );
    const again = attach("v1", "s1");
    await registry.open("v1", OPEN);
    expect(again.of("state").at(-1)).toMatchObject({ url: "http://agent.test/" });
  });

  it("[C44] closes with 1012 while the session exists and with 4404 when it is gone", async () => {
    const first = start();
    const { viewer } = await first.openShared();
    await first.runtime.cleanupSession("s1");
    await eventually(() =>
      expect(viewer.of("close")).toEqual([{ t: "close", code: 1012, reason: "browser-restarted" }])
    );
    await first.registry.dispose();

    const second = start();
    const { viewer: gone } = await second.openShared();
    second.sessions.delete("s1");
    await second.runtime.cleanupSession("s1");
    await eventually(() => expect(gone.of("close")).toEqual([{ t: "close", code: 4404, reason: "session-gone" }]));
  });

  it("[C45] closes with 1012 when the browser restarts in another mode", async () => {
    const { openShared, runtime, settings, agent } = start();
    const { viewer } = await openShared();
    settings.headless = false;
    await runtime.restartAll();
    await eventually(() => expect(viewer.of("close")[0]?.code).toBe(1012));
    expect(agent.launches.map((entry) => entry.headless)).toEqual([true, false]);
  });

  it("[C44] closes with 1012 when the browser ends by itself", async () => {
    const { openShared, agent } = start();
    const { viewer, page } = await openShared();
    agent.browsers[0]!.connected = false;
    await page.close();
    await eventually(() =>
      expect(viewer.of("close")).toEqual([{ t: "close", code: 1012, reason: "browser-restarted" }])
    );
  });
});

describe("a page of its own", () => {
  it("[C42] keeps the page 30 s for the viewer to come back, then closes it", async () => {
    const { registry, openOwned, attach, own } = start();
    const { viewer, page } = await openOwned();
    expect(own.launches).toHaveLength(1);
    expect(own.launches[0]).toMatchObject({ headless: true, pipe: true, denyDownloads: true });
    expect(viewer.of("tabs")).toEqual([{ t: "tabs", tabs: [] }]);
    const later = jest.spyOn(globalThis, "setTimeout");
    registry.detach("v1", viewer);
    expect(later).toHaveBeenCalledWith(expect.any(Function), 30_000);
    later.mockRestore();
    const back = attach("v1");
    await registry.open("v1", { ...OPEN, url: "http://other.test/" });
    expect(own.browsers[0]!.pages).toHaveLength(1);
    expect(back.of("state").at(-1)).toMatchObject({ url: "http://site.test/" });
    // The first viewer's connection may end after the second one arrived.
    registry.detach("v1", viewer);
    expect(registry.snapshot()[0]).toMatchObject({ attached: true });

    jest.useFakeTimers();
    registry.detach("v1", back);
    await jest.advanceTimersByTimeAsync(29_999);
    expect(page.isClosed()).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    expect(page.isClosed()).toBe(true);
    expect(registry.snapshot()).toEqual([]);
    await jest.advanceTimersByTimeAsync(10);
    expect(own.browsers[0]!.connected).toBe(false);
  });

  it("[C42] gives the place of the oldest page without a viewer to a new one", async () => {
    const { registry, attach, own } = start();
    const viewers = new Map<string, Viewer>();
    for (const id of ["a", "b", "c", "d"]) {
      viewers.set(id, attach(id));
      await registry.open(id, OPEN);
    }
    // "c" lost its viewer before "b"; "a" and "d" are being looked at.
    registry.detach("c", viewers.get("c"));
    registry.detach("b", viewers.get("b"));
    const views = () => registry.snapshot().map(({ viewId }) => viewId);
    attach("e");
    await registry.open("e", OPEN);
    expect(views()).toEqual(["a", "b", "d", "e"]);
    attach("f");
    await registry.open("f", OPEN);
    expect(views()).toEqual(["a", "d", "e", "f"]);
    await eventually(() =>
      expect(own.browsers[0]!.pages.map((page) => page.isClosed())).toEqual([false, true, true, false, false, false])
    );
    // Everyone is looked at now: the next one is refused, and nobody loses a page.
    const late = attach("g");
    await expect(registry.open("g", OPEN)).rejects.toMatchObject({ code: 409 });
    expect(late.of("close")).toEqual([{ t: "close", code: 1013, reason: "too-many" }]);
    expect(views()).toEqual(["a", "d", "e", "f"]);
    expect(own.browsers).toHaveLength(1);
  });

  it("[C42] opens again every time a panel is closed and opened quickly", async () => {
    const { registry, attach, own } = start();
    for (let index = 0; index < 8; index += 1) {
      const viewer = attach(`panel-${index}`);
      await registry.open(`panel-${index}`, OPEN);
      expect(viewer.of("error")).toEqual([]);
      expect(viewer.of("state").length).toBeGreaterThan(0);
      registry.detach(`panel-${index}`, viewer);
    }
    expect(registry.snapshot()).toHaveLength(4);
    expect(own.browsers).toHaveLength(1);
  });

  it("[C43] denies downloads and file choosers and keeps links in the page", async () => {
    const { openOwned } = start();
    const { cdp } = await openOwned();
    expect(cdp.of("Browser.setDownloadBehavior")).toEqual([{ behavior: "deny" }]);
    expect(cdp.of("Page.setInterceptFileChooserDialog")).toEqual([{ enabled: true }]);
    const [script] = cdp.of("Page.addScriptToEvaluateOnNewDocument").map((params) => String(params?.["source"]));
    expect(script).toContain("window.open =");
    expect(script).toContain("'_self'");
  });

  it("[C43] is not served when downloads cannot be denied", async () => {
    const { registry, attach, own } = start({
      answer: (method) => (/setDownloadBehavior/.test(method) ? new Error("no") : undefined),
    });
    const viewer = attach("v1");
    await registry.open("v1", OPEN);
    expect(viewer.of("close")[0]?.code).toBe(1011);
    expect(own.browsers[0]!.connected).toBe(false);
  });

  it("[C43] checks every main-frame request, redirects included, and follows popups into the page", async () => {
    const { openOwned, own } = start();
    const { viewer, page, cdp } = await openOwned();
    const request = async (requestId: string, url: string, frameId = "main") => {
      cdp.emit("Fetch.requestPaused", { requestId, request: { url }, frameId });
      await eventually(() => {
        const settled = [...cdp.of("Fetch.continueRequest"), ...cdp.of("Fetch.failRequest")];
        expect(settled.some((params) => params?.["requestId"] === requestId)).toBe(true);
      });
      return cdp.of("Fetch.failRequest").some((params) => params?.["requestId"] === requestId);
    };
    expect(await request("r1", "http://site.test/next")).toBe(false);
    expect(await request("r2", `http://127.0.0.1:${HARNESS_PORT}/settings`)).toBe(true);
    expect(cdp.of("Fetch.failRequest")).toEqual([{ requestId: "r2", errorReason: "BlockedByClient" }]);
    expect(viewer.of("error").at(-1)).toMatchObject({ code: "url-blocked", message: "harness" });
    expect(await request("r3", `http://127.0.0.1:${HARNESS_PORT}/`, "child")).toBe(false);

    expect(own.launches[0]!.blockPopups).toBe(true);
    cdp.emit("Page.windowOpen", { url: "http://window.test/" });
    await eventually(() =>
      expect(page.goto).toHaveBeenLastCalledWith("http://window.test/", { waitUntil: "domcontentloaded" })
    );
    cdp.emit("Page.windowOpen", { url: `http://127.0.0.1:${HARNESS_PORT}/window` });
    await eventually(() => expect(viewer.of("error")).toHaveLength(2));
    expect(page.goto).toHaveBeenLastCalledWith("http://window.test/", { waitUntil: "domcontentloaded" });

    // A window that opens all the same is closed.
    const popup = own.browsers[0]!.open();
    popup.land("http://popup.test/");
    page.emit("popup", popup);
    await eventually(() =>
      expect(page.goto).toHaveBeenLastCalledWith("http://popup.test/", { waitUntil: "domcontentloaded" })
    );
    expect(popup.isClosed()).toBe(true);
    const local = own.browsers[0]!.open() as FakePage;
    local.land("http://169.254.1.2/");
    page.emit("popup", local);
    await eventually(() => expect(viewer.of("error").at(-1)).toMatchObject({ message: "link-local" }));
  });

  it("[C44] releases every view, browser, timer and listener when the plugin stops", async () => {
    const { registry, openOwned, own, runtime } = start();
    const { viewer, page, cdp } = await openOwned();
    await registry.dispose();
    expect(viewer.of("close")).toEqual([{ t: "close", code: 1012, reason: "browser-stopped" }]);
    expect(own.browsers[0]!.connected).toBe(false);
    expect(
      ["Page.screencastFrame", "Fetch.requestPaused", "Runtime.bindingCalled"].map((event) => cdp.count(event))
    ).toEqual([0, 0, 0]);
    expect(page.count("domcontentloaded")).toBe(0);
    expect((runtime as unknown as { listeners: Set<unknown> }).listeners.size).toBe(0);
  });
});

describe("carrier seam", () => {
  it("[C63] drives the transport through a source with no Chromium behind it", async () => {
    const sinks = new Map<string, IBrowserViewSink>();
    const seen: string[] = [];
    const source: IBrowserViewSource = {
      attach: (viewId, sink) => void sinks.set(viewId, sink),
      detach: (viewId) => void sinks.delete(viewId),
      open: async () => undefined,
      command: async (viewId, command) => {
        seen.push(command.t);
        if (command.t === "open")
          sinks
            .get(viewId)!
            .send({ t: "state", url: command.url, title: "", loading: false, canBack: false, canForward: false });
      },
      close: async (viewId) => sinks.get(viewId)!.close({ t: "close", code: 1012, reason: "done" }),
      snapshot: () => [],
    };
    class CarrierController extends BrowserController {
      protected override views(): IBrowserViewSource {
        return source;
      }
    }
    const written: string[] = [];
    const closing: (() => void)[] = [];
    const response = {
      writableEnded: false,
      destroyed: false,
      writeHead: jest.fn(),
      write: (chunk: string) => (written.push(chunk), true),
      end: () => ((response.writableEnded = true), closing.forEach((listener) => listener())),
      on: (event: string, listener: () => void) => event === "close" && closing.push(listener),
      off: () => undefined,
      status: () => response,
      json: jest.fn(),
    };
    const routes = new CarrierController(undefined as never);
    routes.stream("v1", undefined, { socket: { localPort: 1 } }, response as never);
    expect(response.writeHead).toHaveBeenCalledWith(
      200,
      expect.objectContaining({ "content-type": "text/event-stream" })
    );
    await routes.command("v1", "open", OPEN, response as never);
    await routes.command("v1", "back", { t: "back" }, response as never);
    expect(response.json).toHaveBeenLastCalledWith({ ok: true });
    await source.close("v1");
    expect(seen).toEqual(["open", "back"]);
    expect(written[0]).toBe(
      `event: state\ndata: {"t":"state","url":"http://site.test/","title":"","loading":false,"canBack":false,"canForward":false}\n\n`
    );
    expect(written[1]).toBe('event: close\ndata: {"t":"close","code":1012,"reason":"done"}\n\n');
    expect(sinks.size).toBe(0);
  });
});
