import "reflect-metadata";
import { headedIdentity, hostLocale } from "../../../../../plugins/browser/src/backend/browser/identity";
import { BrowserManager } from "../../../../../plugins/browser/src/backend/browser/manager";
import { cdpWindowIo, fitWindow } from "../../../../../plugins/browser/src/backend/browser/window-fit";
import {
  type BrowserRuntimeEvent,
  BrowserRuntimeService,
} from "../../../../../plugins/browser/src/backend/services/BrowserRuntimeService";
import { eventually, FakeDriver, FakePage, launchConfig } from "./fakes";
import { describe, it, expect, vi } from "vitest";

function runtime(over: Partial<typeof launchConfig> = {}, restartWaitMs = 1000) {
  const driver = new FakeDriver();
  const settings = { ...launchConfig, ...over };
  const service = new BrowserRuntimeService();
  service.configure({ driver, launchConfig: () => settings, restartWaitMs });
  const events: BrowserRuntimeEvent[] = [];
  service.subscribe((event) => events.push(event));
  return { service, driver, settings, events };
}

describe("agent browser runtime", () => {
  it("[C10] launches over the pipe with the window size, and without the sandbox only when asked", async () => {
    const launch = async (over: object) => {
      const { service, driver } = runtime(over);
      await service.getManager("s1").newTab();
      return driver.launches[0]!;
    };
    const headless = await launch({});
    expect(headless).toMatchObject({
      pipe: true,
      headless: true,
      viewport: null,
      executablePath: "/usr/bin/google-chrome",
    });
    expect(headless.args).toEqual(["--disable-blink-features=AutomationControlled", "--window-size=1280,1043"]);
    expect((await launch({ noSandbox: true })).args.slice(0, 2)).toEqual(["--no-sandbox", "--disable-setuid-sandbox"]);
    const visible = await launch({ headless: false });
    expect(visible.args.join()).not.toContain("--window-size");
    expect(visible.viewport).toEqual({ width: 1280, height: 900 });
  });

  it("[C10] presents a headed identity in the language of the host", async () => {
    const reported = "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/158.0.0.0 Safari/537.36";
    expect(headedIdentity(reported, "pt-BR")).toEqual({
      userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/158.0.0.0 Safari/537.36",
      locale: "pt-BR",
    });
    expect(hostLocale({ LANG: "pt_BR.UTF-8" })).toBe("pt-BR");
    expect([{}, { LANG: "C.UTF-8" }, { LC_ALL: "not a tag!" }].map((env) => hostLocale(env))).toEqual([
      "en-US",
      "en-US",
      "en-US",
    ]);
    const { service, driver } = runtime();
    await service.getManager("s1").newTab();
    expect(driver.launches[0]!.identity!(reported).userAgent).not.toContain("HeadlessChrome/");
  });

  it("[C11] closes the browser and its sessions, and kills a process that does not end", async () => {
    const { service, driver, events } = runtime();
    await service.getManager("s1").newTab();
    const [browser] = driver.browsers;
    await service.cleanupSession("s1");
    expect(browser!.close).toHaveBeenCalledTimes(1);
    expect(browser!.kill).not.toHaveBeenCalled();
    expect(browser!.pages[0]!.sessions.every((session) => session.detached)).toBe(true);
    expect(events).toContainEqual({ type: "closed", sessionId: "s1" });
    expect(service.activeSessions).toBe(0);

    await service.getManager("s2").newTab();
    const stuck = driver.browsers[1]!;
    stuck.close.mockImplementation(() => new Promise(() => undefined));
    const started = Date.now();
    await service.dispose();
    expect(stuck.kill).toHaveBeenCalledTimes(1);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(() => service.getManager("s3")).toThrow("closing");
  });

  it("[C13] asks for a new start after the browser was closed from outside", async () => {
    const { service, driver } = runtime();
    const manager = service.getManager("s1");
    await manager.newTab();
    const { runtimeId } = manager;
    driver.browsers[0]!.connected = false;
    expect(() => manager.getActiveTab()).toThrow("Browser was closed. Call browser_start again");
    expect(manager.runtimeId).not.toBe(runtimeId);
    expect(manager.listTabs()).toEqual([]);
    expect(manager.hasActiveTab()).toBe(false);
    await manager.newTab();
    expect(driver.browsers).toHaveLength(2);
  });

  it("[C14] fits the window to the viewport in at most four rounds", async () => {
    const { service, driver } = runtime();
    await service.getManager("s1").newTab();
    const page = driver.browsers[0]!.pages[0]!;
    expect(page.window).toEqual({ w: 1280, h: 987 });

    let size = { w: 100, h: 100 };
    const setBounds = vi.fn(async () => {
      size = { w: size.w + 1, h: size.h + 1 };
    });
    await fitWindow({ w: 5000, h: 5000 }, { measure: async () => size, bounds: async () => size, setBounds });
    expect(setBounds).toHaveBeenCalledTimes(4);
    expect(setBounds).toHaveBeenLastCalledWith({ w: 1920, h: 1200 });
    const io = cdpWindowIo(async () => ({}));
    expect(await fitWindow({ w: 800, h: 600 }, io)).toBeUndefined();
  });

  it("[C15] tells the viewers when a tool call starts and ends", () => {
    const { service, events } = runtime();
    service.setBusy("s1", true);
    service.setBusy("s1", true);
    service.setBusy("s1", false);
    expect(events).toEqual([
      { type: "busy", sessionId: "s1", busy: true },
      { type: "busy", sessionId: "s1", busy: false },
    ]);
  });

  it("[C45] restarts in the new mode with the same tabs in order and the same active tab", async () => {
    const { service, driver, settings, events } = runtime();
    const manager = service.getManager("s1");
    await manager.newTab("http://one.test/");
    const second = await manager.newTab("http://two.test/");
    await manager.newTab("http://three.test/");
    await manager.switchTab(second.id);
    settings.headless = false;
    await service.restartAll();
    expect(driver.launches.map((entry) => entry.headless)).toEqual([true, false]);
    expect(driver.browsers[0]!.connected).toBe(false);
    const tabs = service.peek("s1")!.listTabs();
    expect(tabs.map((tab) => tab.url)).toEqual(["http://one.test/", "http://two.test/", "http://three.test/"]);
    expect(tabs.find((tab) => tab.isActive)?.url).toBe("http://two.test/");
    expect(events.at(-1)).toEqual({ type: "restarted", sessionId: "s1" });
  });

  it("[C11] stops waiting for an idle session when the session ends", async () => {
    const { service, settings, events } = runtime({}, 300);
    await service.getManager("s1").newTab("http://one.test/");
    service.setBusy("s1", true);
    settings.headless = false;
    const restarting = service.restartAll();
    await new Promise((resolve) => setTimeout(resolve, 10));
    const ended = service.cleanupSession("s1");
    await Promise.race([
      restarting,
      new Promise((_, reject) => setTimeout(() => reject(new Error("restart still waiting")), 150)),
    ]);
    await ended;
    expect(events.filter((event) => event.type === "restarted")).toEqual([]);
  });

  it("[C11] opens no tab after the session ended while the tabs reopened", async () => {
    const release = (() => {
      let open: () => void = () => undefined;
      const wait = new Promise<void>((resolve) => (open = resolve));
      return { open, wait };
    })();
    class SlowDriver extends FakeDriver {
      reached!: () => void;
      readonly waiting = new Promise<void>((resolve) => (this.reached = resolve));

      override async launch(options: Parameters<FakeDriver["launch"]>[0]) {
        const browser = await super.launch(options);
        if (this.browsers.length === 2) {
          const create = browser.newPage.bind(browser);
          browser.newPage = async () => {
            this.reached();
            await release.wait();
            return create();
          };
        }
        return browser;
      }
    }
    const driver = new SlowDriver();
    const settings = { ...launchConfig };
    const service = new BrowserRuntimeService();
    service.configure({ driver, launchConfig: () => settings, restartWaitMs: 50 });
    const events: BrowserRuntimeEvent[] = [];
    service.subscribe((event) => events.push(event));
    const manager = service.getManager("s1");
    await manager.newTab("http://one.test/");
    await manager.newTab("http://two.test/");
    settings.headless = false;
    const restarting = service.restartAll();
    await driver.waiting;
    await service.cleanupSession("s1");
    release.open();
    await restarting;
    expect(driver.browsers).toHaveLength(2);
    expect(events.map((event) => event.type)).toEqual(["closed"]);
  });

  it("starts one browser for concurrent tabs, and follows the page a page opens", async () => {
    const { service, driver } = runtime();
    const manager = service.getManager("s1");
    await Promise.all([manager.newTab(), manager.newTab()]);
    expect(driver.launches).toHaveLength(1);
    driver.browsers[0]!.open().land("http://popup.test/");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(manager.getActiveTab().page.url()).toBe("http://popup.test/");
    expect(manager.listTabs()).toHaveLength(3);
  });

  it("reports an executable that does not start, and closes a browser that was still starting", async () => {
    const driver = new FakeDriver();
    driver.failure = new Error("no display");
    const onLaunchFailed = vi.fn();
    const failing = new BrowserManager({ ...launchConfig, onLaunchFailed }, driver);
    await expect(failing.newTab()).rejects.toThrow("no display");
    expect(onLaunchFailed).toHaveBeenCalledTimes(1);

    const slow = new FakeDriver();
    const manager = new BrowserManager(launchConfig, slow);
    const opening = manager.newTab().catch(() => undefined);
    await eventually(() => expect(slow.launches).toHaveLength(1));
    await manager.cleanup();
    await opening;
    expect(slow.browsers[0]!.close).toHaveBeenCalled();
    await expect(manager.newTab()).rejects.toThrow("closing");
  });

  it("changes the visit only when the main frame navigates", async () => {
    const { service, driver } = runtime();
    const tab = await service.getManager("s1").newTab();
    const page = driver.browsers[0]!.pages[0] as FakePage;
    const { visitId } = tab;
    page.emit("framenavigated", { child: true });
    expect(tab.visitId).toBe(visitId);
    page.land("http://next.test/");
    expect(tab.visitId).not.toBe(visitId);
  });
});
