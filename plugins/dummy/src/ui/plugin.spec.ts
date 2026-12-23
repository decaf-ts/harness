import { reflectComponentType } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideHarnessPlugins } from "@decaf-ts/harness-core/ui/shell";
import { WorkspacesPlugin } from "@decaf-ts/harness-workspaces/ui/shell";
import { getPluginContributions, type PanelContribution } from "@decaf-ts/ui-decorators/plugin";
import { rightPanelEntries, setActivePlugins } from "@harness/ui";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, expect, it, vi } from "vitest";
import { DummyLayoutModel } from "./layout/DummyLayoutModel";
import { DummySettings } from "./models";
import { DummyPlugin } from "./shell";

afterEach(() => {
  setActivePlugins(null);
  vi.unstubAllGlobals();
});

it("has a card in the right panel, which opens only while the plugin is on", async () => {
  setActivePlugins(["workspaces"]);
  TestBed.configureTestingModule({
    providers: [provideTranslateService(), provideHarnessPlugins([new DummyPlugin(), new WorkspacesPlugin()])],
  });
  const card = (...ids: string[]) => {
    setActivePlugins(["workspaces", ...ids]);
    TestBed.tick();
    return rightPanelEntries().find(({ id }) => id === "dummy.ping")!;
  };

  expect(card().loadComponent).toBeUndefined();
  const entry = card("dummy");
  expect(entry).toMatchObject({ labelKey: "dummy.ping.title", pluginId: "dummy" });
  const type = reflectComponentType((await entry.loadComponent!())!);
  expect(type?.selector).toBe("ngx-decaf-harness-dummy-ping");
  // Setting an input the component does not have is an error.
  expect(type?.inputs.map(({ templateName }) => templateName)).toEqual(expect.arrayContaining([...entry.hostInputs!]));
  expect(card().loadComponent).toBeUndefined();
});

it("saves only the fields it gets, the number as a number, a blank one and the id left out, a cleared select as its default", async () => {
  const request = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response("{}"));
  vi.stubGlobal("fetch", request);
  const plugin = new DummyPlugin();
  for (const repeat of ["3", ""]) await plugin.saveSettings({ baseUrl: "http://x" }, { id: "dummy", reply: "hi", repeat, other: 1 });
  await plugin.saveSettings({ baseUrl: "http://x" }, { lines: true, letters: null });
  expect(request.mock.calls.map(([url, { method, body }]) => [method, url, JSON.parse(body as string)])).toEqual([
    ["PUT", "http://x/dummy/settings", { reply: "hi", repeat: 3 }],
    ["PUT", "http://x/dummy/settings", { reply: "hi" }],
    ["PUT", "http://x/dummy/settings", { lines: true, letters: "asTyped" }],
  ]);
});

it("has both forms of the settings page, and the layout has its own title and order", async () => {
  const plugin = new DummyPlugin();
  expect(plugin.settings).toBe(DummySettings);
  expect(await plugin.layout()).toBe(DummyLayoutModel);
  const [ofLayout] = getPluginContributions(DummyPlugin, "panel") as PanelContribution[];
  const [ofModel] = getPluginContributions(DummySettings, "panel") as PanelContribution[];
  for (const panel of [ofLayout, ofModel]) expect(panel).toMatchObject({ id: "dummy.settings", title: "dummy.settings.title", order: 200 });
});
