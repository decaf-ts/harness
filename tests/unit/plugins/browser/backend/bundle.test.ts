import "reflect-metadata";
import { join } from "node:path";
import { activateBrowser } from "../../../../../plugins/browser/src/backend/bundle";
import { UpdateSourceService } from "../../../../../src/backend/core/updates/UpdateSourceService";
import { resolveBrowserConfig } from "../../../../../plugins/browser/src/backend/config";
import { BrowserRuntimeService } from "../../../../../plugins/browser/src/backend/services/BrowserRuntimeService";
import { BrowserSettingsService } from "../../../../../plugins/browser/src/backend/services/BrowserSettingsService";
import type { IBrowserSettings } from "../../../../../plugins/browser/src/shared/index";
import { eventually, FakeDriver } from "./fakes";
import { describe, it, expect } from "vitest";

/** An activation over a pretended harness, with the stored settings given. */
async function activate(stored: Partial<IBrowserSettings> = {}) {
  new UpdateSourceService();
  let row: Partial<IBrowserSettings> | undefined = stored;
  const driver = new FakeDriver();
  const tools: string[] = [];
  const sections: string[] = [];
  const handlers = new Map<string, (payload: object) => unknown>();
  const controllers: unknown[] = [];
  const effects: (() => void | Promise<void>)[] = [];
  const added = <T>(list: T[], value: T): (() => void) => {
    list.push(value);
    return () => void list.splice(list.indexOf(value), 1);
  };
  await activateBrowser(
    {
      context: undefined as never,
      plugin: { directory: join(__dirname, "../../../../../plugins/browser") },
      sessions: { history: async () => [], getSession: async () => ({}) },
      tools: { register: (tool) => added(tools, tool.name) },
      prompts: { section: (section) => added(sections, section.name) },
      bus: {
        register: (event, _mode, handler) => {
          handlers.set(event, handler);
          return () => void handlers.delete(event);
        },
      },
      registerModel: () => () => undefined,
      registerController: (controller) => added(controllers, controller),
      effect: (disposer) => void effects.push(disposer),
    },
    {
      config: resolveBrowserConfig({ HARNESS__HOME: "/nowhere", BROWSER__EXECUTABLE_PATH: "/opt/chrome" }),
      settingsStore: { read: async () => row, write: async (next) => void (row = next) },
      probe: { probe: async () => ({ outcome: "ok", version: "1" }) },
      driver,
    }
  );
  const unwind = async () => {
    for (const dispose of effects.reverse()) await dispose();
  };
  const runtime = new BrowserRuntimeService();
  const settings = new BrowserSettingsService();
  return { driver, tools, sections, handlers, controllers, runtime, settings, unwind };
}

describe("browser bundle", () => {
  it("[C9] has its tools once active, also with a stored `enabled: false`, which it turns back on", async () => {
    const { tools, sections, controllers, settings, unwind } = await activate({ enabled: false });
    expect(tools).toHaveLength(17);
    expect(sections).toEqual(["tool:dcf-browser"]);
    expect(controllers).toHaveLength(1);
    expect((await settings.get()).enabled).toBe(true);
    await settings.update({ enabled: false });
    expect(tools).toHaveLength(17);
    await unwind();
    expect([tools, sections, controllers]).toEqual([[], [], []]);
  });

  it("[C11] closes the browser of an archived session, and every browser when the plugin stops", async () => {
    const { driver, handlers, runtime, unwind } = await activate();
    await runtime.getManager("s1").newTab();
    await runtime.getManager("s2").newTab();
    expect(driver.launches[0]!.executablePath).toBe("/opt/chrome");
    handlers.get("workspace/session-archived")!({ sessionId: "s1" });
    await eventually(() => expect(driver.browsers[0]!.connected).toBe(false));
    expect(driver.browsers[1]!.connected).toBe(true);
    await unwind();
    expect(driver.browsers[1]!.connected).toBe(false);
    expect(runtime.activeSessions).toBe(0);
    expect(handlers.size).toBe(0);
  });

  it("[C45] restarts the running browsers when the headless setting changes", async () => {
    const { driver, runtime, settings, unwind } = await activate();
    await runtime.getManager("s1").newTab("http://one.test/");
    await settings.update({ viewportWidth: 1000 });
    expect(driver.launches).toHaveLength(1);
    await settings.update({ headless: false });
    await eventually(() => expect(driver.launches.map((entry) => entry.headless)).toEqual([true, false]));
    await eventually(() =>
      expect(
        runtime
          .peek("s1")
          ?.listTabs()
          .map((tab) => tab.url)
      ).toEqual(["http://one.test/"])
    );
    await unwind();
  });
});
