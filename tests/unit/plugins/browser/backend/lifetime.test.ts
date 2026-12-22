import "reflect-metadata";
import { BrowserManager } from "../../../../../plugins/browser/src/backend/browser/manager";
import {
  type IScreencastRegistryOptions,
  ScreencastRegistry,
} from "../../../../../plugins/browser/src/backend/screencast/registry";
import { resolveBrowserConfig } from "../../../../../plugins/browser/src/backend/config";
import { BrowserRuntimeService } from "../../../../../plugins/browser/src/backend/services/BrowserRuntimeService";
import { ChromeResolverService } from "../../../../../plugins/browser/src/backend/services/ChromeResolverService";
import { eventually, FakeDriver, FakePage, launchConfig, type Reply } from "./fakes";

const OPEN = { t: "open", url: "", w: 800, h: 600, dpr: 1 } as const;

/** A wait the test ends. */
function gate() {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { open, wait: () => opened };
}

/** Gives what is already running the time to go on. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));

/** One view of a registry over pretended browsers. */
function world(options: { answer?: Reply } & Partial<IScreencastRegistryOptions> = {}) {
  const { answer, ...over } = options;
  const agent = new FakeDriver(answer);
  const own = new FakeDriver(answer);
  const runtime = new BrowserRuntimeService();
  runtime.configure({ driver: agent, launchConfig: () => launchConfig });
  const registry = new ScreencastRegistry({
    runtime,
    requireChrome: async () => undefined,
    createManager: () => new BrowserManager({ ...launchConfig, denyDownloads: true }, own),
    sessionExists: async () => true,
    headless: () => true,
    allowedLoopback: "",
    maxViews: 4,
    graceMs: 30_000,
    resolveHost: async () => ["93.184.216.34"],
    ...over,
  });
  const sink = { send: () => true, close: () => undefined };
  const attach = (sessionId?: string): void => registry.attach("v1", sink, sessionId ? { sessionId } : {});
  const ends = {
    "plugin disabled": () => registry.dispose(),
    "view closed": () => registry.close("v1"),
    "viewer gone": async () => registry.detach("v1", sink),
  };
  return { registry, runtime, agent, own, attach, ends };
}

/** Driver whose browser stalls a step of the first tab it creates. */
class GatedDriver extends FakeDriver {
  reached!: () => void;
  readonly waiting = new Promise<void>((resolve) => (this.reached = resolve));

  constructor(
    private readonly step: ReturnType<typeof gate>,
    private readonly phase: "newPage" | "session" | "fit" | "goto",
    answer?: Reply
  ) {
    super(answer);
  }

  override async launch(options: Parameters<FakeDriver["launch"]>[0]) {
    const browser = await super.launch(options);
    const create = browser.newPage.bind(browser);
    if (this.phase === "newPage") {
      browser.newPage = async () => {
        this.reached();
        await this.step.wait();
        return create();
      };
    } else if (this.phase === "session") {
      browser.newPage = async () => {
        const page = new FakePage();
        const cdp = page.createCDPSession.bind(page);
        page.createCDPSession = async () => {
          this.reached();
          await this.step.wait();
          return cdp();
        };
        browser.pages.push(page);
        return page;
      };
    } else if (this.phase === "goto") {
      browser.newPage = async () => {
        const page = await create();
        const goto = page.goto.bind(page);
        page.goto = jest.fn(async (url: string, options?: { waitUntil?: "domcontentloaded" }) => {
          this.reached();
          await this.step.wait();
          return goto(url, options);
        });
        return page;
      };
    }
    return browser;
  }
}

const ENDS = ["plugin disabled", "view closed", "viewer gone"] as const;
/** Handlers a manager keeps for the views that follow it. */
const followers = (manager: BrowserManager): number =>
  (manager as unknown as { changeListeners: Set<unknown> }).changeListeners.size;

describe("a view that ends while it is opening", () => {
  it.each(["plugin disabled", "view closed"] as const)(
    "[C44] starts no browser when the %s during the discovery",
    async (end) => {
      const discovery = gate();
      const { registry, own, attach, ends } = world({ requireChrome: discovery.wait });
      attach();
      const opening = registry.open("v1", OPEN);
      await settle();
      await ends[end]();
      discovery.open();
      await opening;
      expect(own.launches).toHaveLength(0);
      expect(registry.snapshot()).toEqual([]);
    }
  );

  it.each(ENDS)("[C44] starts no browser when the %s during the session check", async (end) => {
    const session = gate();
    const { registry, own, attach, ends } = world({ sessionExists: () => session.wait().then(() => true) });
    attach("s1");
    const opening = registry.open("v1", OPEN);
    await settle();
    await ends[end]();
    session.open();
    await opening;
    await settle();
    expect(own.launches).toHaveLength(0);
  });

  it("[C44] starts no browser when it is closed while the executable is looked for", async () => {
    const executable = gate();
    const driver = new FakeDriver();
    const manager = new BrowserManager(
      { ...launchConfig, executablePath: () => executable.wait().then(() => "/chrome") },
      driver
    );
    const tab = manager.newTab().catch((error: Error) => error.message);
    const closing = manager.cleanup();
    executable.open();
    await closing;
    expect(await tab).toContain("closing");
    expect(driver.launches).toHaveLength(0);
  });

  it.each(ENDS)("[C44] leaves the agent's browser alone when the %s during the session check", async (end) => {
    const session = gate();
    const { registry, runtime, attach, ends } = world({ sessionExists: () => session.wait().then(() => true) });
    const manager = runtime.getManager("s1");
    await manager.newTab();
    attach("s1");
    const opening = registry.open("v1", OPEN);
    await settle();
    await ends[end]();
    session.open();
    await opening;
    expect(followers(manager)).toBe(0);
    expect(manager.listTabs()).toHaveLength(1);
    await runtime.dispose();
  });

  it.each(ENDS)("[C44] releases its session on the agent's page when the %s while binding", async (end) => {
    const frameTree = gate();
    const { registry, runtime, agent, attach, ends } = world({
      answer: (method) =>
        method === "Page.getFrameTree"
          ? frameTree.wait().then(() => ({ frameTree: { frame: { id: "main" } } }))
          : undefined,
    });
    const manager = runtime.getManager("s1");
    await manager.newTab();
    attach("s1");
    const opening = registry.open("v1", OPEN);
    const page = agent.browsers[0]!.pages[0]!;
    await eventually(() => expect(page.sessions[1]?.of("Page.getFrameTree")).toHaveLength(1));
    const cdp = page.sessions[1]!;
    await ends[end]();
    frameTree.open();
    await opening;
    await settle();
    expect(cdp.detached).toBe(true);
    expect([followers(manager), page.count("domcontentloaded"), cdp.count("Runtime.bindingCalled")]).toEqual([0, 0, 0]);
    // Nothing is asked of a page the view already left.
    expect(cdp.of("Fetch.enable")).toEqual([]);
    expect(page.isClosed()).toBe(false);
    await runtime.dispose();
  });

  it("[C44] opens no protocol session on the next page when the view ended while leaving its tab", async () => {
    const stopping = gate();
    let slow = false;
    const { registry, runtime, agent, attach } = world({
      answer: (method) => (method === "Page.stopScreencast" && slow ? stopping.wait().then(() => ({})) : undefined),
    });
    const manager = runtime.getManager("s1");
    await manager.newTab("http://agent.test/");
    attach("s1");
    await registry.open("v1", OPEN);
    const first = agent.browsers[0]!.pages[0]!;
    const cdp = first.sessions[1]!;
    expect(cdp.of("Page.stopScreencast")).toHaveLength(1);
    slow = true;
    const opening = manager.newTab("http://next.test/");
    await eventually(() => expect(cdp.of("Page.stopScreencast")).toHaveLength(2));
    await registry.close("v1");
    stopping.open();
    await opening;
    await settle();
    const next = agent.browsers[0]!.pages[1]!;
    expect(next.sessions).toHaveLength(1);
    expect(next.sessions[0]!.of("Fetch.enable")).toEqual([]);
  });

  it("[C44] opens no replacement tab when the view ended while it was closing one", async () => {
    const closing = gate();
    const { registry, runtime, agent, attach } = world();
    await runtime.getManager("s1").newTab("http://agent.test/");
    attach("s1");
    await registry.open("v1", OPEN);
    const page = agent.browsers[0]!.pages[0]!;
    let reached!: () => void;
    const waiting = new Promise<void>((resolve) => (reached = resolve));
    const close = page.close.bind(page);
    page.close = async () => {
      reached();
      await closing.wait();
      return close();
    };
    const command = registry.command("v1", { t: "tab-close", id: "tab0" });
    await waiting;
    await registry.close("v1");
    closing.open();
    await command;
    await settle();
    expect(agent.browsers[0]!.pages).toHaveLength(1);
    expect(runtime.peek("s1")!.listTabs()).toEqual([]);
    await registry.dispose();
  });

  it("[C44] leaves a view that moved to another session when the old session ends", async () => {
    const ending = gate();
    const known = new Set(["s1", "s2"]);
    let calls = 0;
    let reached!: () => void;
    const waiting = new Promise<void>((resolve) => (reached = resolve));
    const { registry, runtime, attach } = world({
      sessionExists: async (id) => {
        calls += 1;
        if (calls === 3) {
          reached();
          await ending.wait();
        }
        return known.has(id);
      },
    });
    await runtime.getManager("s1").newTab("http://agent.test/");
    attach("s1");
    await registry.open("v1", OPEN);
    const cleaning = runtime.cleanupSession("s1");
    await waiting;
    const next = { send: () => true, close: jest.fn() };
    registry.attach("v1", next, { sessionId: "s2" });
    await cleaning;
    ending.open();
    await settle();
    expect(next.close).not.toHaveBeenCalled();
    expect(registry.snapshot()).toEqual([{ viewId: "v1", mode: "shared", attached: true, sessionId: "s2" }]);
    await registry.dispose();
  });

  it.each(["newPage", "session", "fit", "goto"] as const)(
    "[C44] opens no tab when the manager is cleaned up while starting one (%s wait)",
    async (phase) => {
      const step = gate();
      let reachedFit!: () => void;
      const waitingFit = new Promise<void>((resolve) => (reachedFit = resolve));
      const answer: Reply | undefined =
        phase === "fit"
          ? (method, params) => {
              if (method === "Runtime.evaluate" && params?.["expression"] === "[innerWidth, innerHeight]") {
                reachedFit();
                return step.wait().then(() => undefined);
              }
              return undefined;
            }
          : undefined;
      const driver = new GatedDriver(step, phase, answer);
      const manager = new BrowserManager(launchConfig, driver);
      const opening = manager
        .newTab(phase === "goto" ? "http://one.test/" : undefined)
        .catch((error: Error) => error.message);
      if (phase === "fit") await waitingFit;
      else await driver.waiting;
      await manager.cleanup();
      step.open();
      expect(await opening).toContain("closing");
      expect(manager.listTabs()).toEqual([]);
    }
  );

  it("[C44] closes its own page, and not the first page of the browser that came after", async () => {
    const stopping = gate();
    let slow = true;
    const { registry, own } = world({
      answer: (method) => (method === "Page.stopScreencast" && slow ? stopping.wait().then(() => ({})) : undefined),
    });
    slow = false;
    const sink = { send: () => true, close: () => undefined };
    for (const id of ["a", "b"]) {
      registry.attach(id, sink);
      await registry.open(id, OPEN);
    }
    slow = true;
    const first = registry.close("a");
    slow = false;
    await registry.close("b");
    registry.attach("c", sink);
    await registry.open("c", OPEN);
    const page = own.browsers[1]!.pages[0]!;
    stopping.open();
    await first;
    await settle();
    expect(page.isClosed()).toBe(false);
    expect(own.browsers[1]!.connected).toBe(true);
    await registry.dispose();
  });
});

describe("an agent browser whose session ends", () => {
  it("[C11] does not come back from a restart", async () => {
    const closing = gate();
    const driver = new FakeDriver();
    const runtime = new BrowserRuntimeService();
    runtime.configure({ driver, launchConfig: () => launchConfig });
    await runtime.getManager("s1").newTab("http://one.test/");
    const [browser] = driver.browsers;
    browser!.close.mockImplementation(async () => {
      await closing.wait();
      browser!.connected = false;
    });
    const restarting = runtime.restartAll();
    await settle();
    const archived = runtime.cleanupSession("s1");
    await settle();
    closing.open();
    await Promise.all([restarting, archived]);
    expect(driver.launches).toHaveLength(1);
    expect(runtime.activeSessions).toBe(0);
  });

  it("[C11] aborts what was waiting for it, and starts afresh for a later call", async () => {
    const driver = new FakeDriver();
    const runtime = new BrowserRuntimeService();
    runtime.configure({ driver, launchConfig: () => launchConfig });
    const before = runtime.lifetime("s1");
    await runtime.cleanupSession("s1");
    expect(before.aborted).toBe(true);
    const after = runtime.lifetime("s1");
    expect(after.aborted).toBe(false);
    await runtime.dispose();
    expect(after.aborted).toBe(true);
    expect(runtime.lifetime("s1").aborted).toBe(true);
  });
});

describe("the discovery of a stopped plugin", () => {
  it("[C44] launches no further candidate", async () => {
    const first = gate();
    const probed: string[] = [];
    const chrome = new ChromeResolverService();
    chrome.configure({
      platform: "linux",
      arch: "x64",
      env: {},
      homedir: "/home/u",
      config: { ...resolveBrowserConfig({}, "/home/u"), executablePath: "/first" },
      settings: async () => ({ noSandbox: false }),
      fs: { list: () => [], exists: () => false },
      probe: {
        probe: async (path) => {
          probed.push(path);
          await first.wait();
          return { outcome: "launch-failed" };
        },
      },
    });
    const search = chrome.require().catch((error: Error) => error.message);
    await eventually(() => expect(probed).toEqual(["/first"]));
    chrome.dispose();
    first.open();
    expect(await search).toContain("stopped");
    expect(probed).toEqual(["/first"]);
  });
});
