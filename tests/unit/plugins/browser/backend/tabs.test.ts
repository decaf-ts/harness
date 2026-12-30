import "reflect-metadata";
import { RamAdapter } from "@decaf-ts/core/ram";
import { BrowserManager } from "../../../../../plugins/browser/src/backend/browser/manager";
import { ScreencastRegistry } from "../../../../../plugins/browser/src/backend/screencast/registry";
import {
  BrowserRuntimeService,
  type IBrowserRuntimeOptions,
} from "../../../../../plugins/browser/src/backend/services/BrowserRuntimeService";
import { BrowserTabService, storableAddress } from "../../../../../plugins/browser/src/backend/services/BrowserTabService";
import { eventually, FakeDriver, launchConfig } from "./fakes";
import { describe, it, expect, vi } from "vitest";

new RamAdapter({ user: "harness" }, "ram");

const store = new BrowserTabService();
const allow = async (url: string) => url;

function runtime(over: Partial<IBrowserRuntimeOptions> = {}) {
  const driver = new FakeDriver();
  const service = new BrowserRuntimeService();
  service.configure({ driver, launchConfig: () => launchConfig, store, ...over });
  /** Opens a tab the way a tool does: the stored ones first. */
  const open = async (sessionId: string, url: string) => {
    await service.restore(sessionId, allow);
    return service.getManager(sessionId).newTab(url);
  };
  return { service, driver, open };
}

const stored = async (sessionId: string) => (await store.list(sessionId)).map((row) => row.url).sort();

describe("stored browser tabs", () => {
  it("come back stopped after a stop of the server, and only the selected one loads", async () => {
    const first = runtime();
    await first.open("a", "https://me:pw@site.test/one?access_token=x&page=2");
    await first.open("a", "https://site.test/two");
    const urls = ["https://site.test/one?page=2", "https://site.test/two"];
    await eventually(async () => expect(await stored("a")).toEqual(urls));
    await first.service.dispose();
    expect(await stored("a")).toEqual(urls);

    const next = runtime();
    expect(await next.service.tabs("a")).toMatchObject([
      { url: urls[0], active: false, stopped: true },
      { url: urls[1], active: true, stopped: true },
    ]);
    expect(next.driver.launches).toHaveLength(0);

    await next.service.restore("a", allow);
    const pages = next.driver.browsers[0]!.pages;
    await next.service.getManager("a").loaded();
    expect(pages.map((page) => page.goto.mock.calls.length)).toEqual([0, 1]);
    expect((await next.service.tabs("a")).map((tab) => [tab.url, tab.stopped])).toEqual([
      [urls[0], true],
      [urls[1], false],
    ]);

    await next.service.getManager("a").closeTab(next.service.getManager("a").listTabs()[0]!.id);
    await eventually(async () => expect(await stored("a")).toEqual([urls[1]]));
    await next.service.cleanupSession("a");
    expect(await stored("a")).toEqual([]);
    expect(await next.service.tabs("a")).toEqual([]);
    await next.service.dispose();
  });

  it("are forgotten when the session ends with no browser running", async () => {
    const first = runtime();
    await first.open("b", "https://site.test/b");
    await eventually(async () => expect(await stored("b")).toHaveLength(1));
    await first.service.dispose();

    const next = runtime();
    await next.service.cleanupSession("b");
    expect(await stored("b")).toEqual([]);
    expect(next.driver.launches).toHaveLength(0);
    await next.service.dispose();
  });

  it("are closed past the limit, least recently used first, never one in use", async () => {
    let viewed = "c";
    const { service, open } = runtime({ maxTabs: 2, viewed: (sessionId) => viewed.includes(sessionId) });
    await open("c", "https://site.test/c");
    await open("d", "https://site.test/d");
    await open("e", "https://site.test/e");
    viewed = "ce";
    await service.trim();
    expect([await stored("c"), await stored("d"), await stored("e")].map((rows) => rows.length)).toEqual([1, 0, 1]);
    expect(service.peek("d")).toBeUndefined();

    viewed = "cef";
    await open("f", "https://site.test/f");
    await service.trim();
    expect(service.activeSessions).toBe(3);
    for (const sessionId of ["c", "e", "f"]) await service.cleanupSession(sessionId);
    await service.dispose();
  });

  it("keep their address when a restored one fails to load, so that selecting it tries again", async () => {
    const first = runtime();
    await first.open("g", "http://dev.test/app");
    await eventually(async () => expect(await stored("g")).toHaveLength(1));
    await first.service.dispose();

    const next = runtime();
    const launch = next.driver.launch.bind(next.driver);
    next.driver.launch = async (options) => {
      const browser = await launch(options);
      const newPage = browser.newPage.bind(browser);
      browser.newPage = async () => {
        const page = await newPage();
        page.goto.mockImplementationOnce(async () => {
          page.land("chrome-error://chromewebdata/");
          throw new Error("net::ERR_CONNECTION_REFUSED");
        });
        return page;
      };
      return browser;
    };
    await next.service.restore("g", allow);
    const manager = next.service.getManager("g");
    await manager.loaded();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(await stored("g")).toEqual(["http://dev.test/app"]);
    expect(await next.service.tabs("g")).toMatchObject([{ url: "http://dev.test/app" }]);

    await manager.switchTab(manager.listTabs()[0]!.id);
    await manager.loaded();
    expect(manager.getActiveTab().page.url()).toBe("http://dev.test/app");
    expect((await next.service.tabs("g"))[0]).toMatchObject({ stopped: false });
    await next.service.cleanupSession("g");
    await next.service.dispose();
  });

  it("come back at the next use after the browser crashed", async () => {
    const { service, driver, open } = runtime();
    await open("h", "http://one.test/");
    await service.getManager("h").newTab("http://two.test/");
    const urls = ["http://one.test/", "http://two.test/"];
    await eventually(async () => expect(await stored("h")).toEqual(urls));
    driver.browsers[0]!.connected = false;
    for (const page of driver.browsers[0]!.pages) await page.close();

    await service.restore("h", allow);
    await service.getManager("h").loaded();
    expect(service.getManager("h").listTabs().map((tab) => tab.url)).toEqual(urls);
    expect(await stored("h")).toEqual(urls);
    await service.cleanupSession("h");
    await service.dispose();
  });

  it("leave no browser nor row when the session ends while a panel is opening it", async () => {
    const { service, driver } = runtime();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const registry = new ScreencastRegistry({
      runtime: service,
      requireChrome: () => gate,
      createManager: () => new BrowserManager(launchConfig, driver),
      enabled: () => true,
      headless: () => true,
      allowedLoopback: "",
      graceMs: 1000,
      resolveHost: async () => ["93.184.216.34"],
    });
    const close = vi.fn();
    registry.attach("v", { send: () => true, close, onDrain: () => () => undefined }, { sessionId: "i" });
    const opening = registry.open("v", { t: "open", url: "http://site.test/", w: 800, h: 600, dpr: 1 });
    await new Promise((resolve) => setTimeout(resolve, 20));
    await service.cleanupSession("i");
    release();
    await opening;
    expect([service.activeSessions, driver.launches.length, await stored("i")]).toEqual([0, 0, []]);
    expect(close).toHaveBeenCalled();
    await registry.dispose();
    await service.dispose();
  });

  it("are not closed past the limit while their page cannot say whether it is busy", async () => {
    const { service, open } = runtime({ maxTabs: 1, viewed: (sessionId) => sessionId === "k" });
    const tab = await open("j", "https://site.test/j");
    vi.spyOn(tab.page, "evaluate").mockRejectedValue(new Error("Execution context was destroyed"));
    await open("k", "https://site.test/k");
    await service.trim();
    expect(await stored("j")).toHaveLength(1);
    for (const sessionId of ["j", "k"]) await service.cleanupSession(sessionId);
    await service.dispose();
  });

  it("keep the parameters of an ordinary page and drop those of a sign-in", () => {
    const page = "https://h.test/x?code=BR&author=ana&keyword=1&sort_key=2";
    expect(storableAddress(page)).toBe(page);
    expect(storableAddress("https://h.test/cb?code=1&state=2&q=3")).toBe("https://h.test/cb?q=3");
    expect(storableAddress("https://h.test/x?pwd=1&OTP=2&ticket=3&Signature=4&access_token=5&q=6")).toBe(
      "https://h.test/x?q=6"
    );
  });

  it("keep only an http address without credentials", () => {
    expect(storableAddress("data:text/html,secret")).toBe("");
    expect(storableAddress("https://u:p@h.test/x?api_key=1&q=2#access_token=3")).toBe("https://h.test/x?q=2");
  });
});
