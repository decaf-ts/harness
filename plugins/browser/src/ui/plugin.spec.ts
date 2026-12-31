import { TestBed } from "@angular/core/testing";
import { setActivePlugins } from "@decaf-ts/harness-core/ui/common";
import { rightPanelEntries } from "@decaf-ts/harness-side-panel/ui/shell";
import { provideHarnessPlugins } from "@decaf-ts/harness-core/ui/shell";
import { WorkspacesPlugin } from "@decaf-ts/harness-workspaces/ui/shell";
import { provideTranslateService } from "@ngx-translate/core";
import { BrowserPanelComponent } from "./components/panel/panel.component";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { BrowserPlugin } from "./plugin";

const entries = () => rightPanelEntries().filter((entry) => entry.id === "browser.panel");

describe("BrowserPlugin", () => {
  afterEach(() => {
    setActivePlugins(null);
    vi.unstubAllGlobals();
  });

  it("has one Browser tab while on, and keeps the card and the close of the browser while off", async () => {
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), provideHarnessPlugins([new WorkspacesPlugin(), new BrowserPlugin()], true)],
    });
    TestBed.tick();
    expect(entries()).toHaveLength(1);
    expect(entries()[0]).toMatchObject({
      labelKey: "harness.workspace.rightPanel.browser.label",
      icon: "world",
      order: 100,
      settingsKey: "browser",
      hostInputs: ["sessionId", "apiBaseUrl", "apiToken"],
    });
    expect(await entries()[0].loadComponent!()).toBe(BrowserPanelComponent);
    expect(entries()[0].restore).toBeDefined();
    setActivePlugins(["workspaces"]);
    TestBed.tick();
    expect(entries()).toHaveLength(1);
    expect(entries()[0].loadComponent).toBeUndefined();
    expect(entries()[0].closed).toBeDefined();
  });

  it("reads the stored settings out of the answer of the route, and saves numbers as numbers", async () => {
    const send = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
      async () =>
        new Response(JSON.stringify({ settings: { headless: false, viewportWidth: 1440 }, defaults: {}, display: true }))
    );
    vi.stubGlobal("fetch", send);
    const plugin = new BrowserPlugin();
    const api = { baseUrl: "http://x", token: "t" };
    expect(await plugin.loadSettings(api)).toEqual({
      chromePath: "",
      outputDir: "",
      headless: false,
      viewportWidth: 1440,
      id: "browser",
    });
    await plugin.saveSettings(api, {
      id: "browser",
      enabled: false,
      viewportWidth: "1600",
      headless: true,
      outputDir: undefined,
    });
    const [url, init] = send.mock.calls.at(-1)!;
    expect(url).toBe("http://x/browser/settings");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(init?.body as string)).toEqual({ settings: { viewportWidth: 1600, headless: true } });
    vi.stubGlobal("fetch", async () => new Response('{"error":"bad width"}', { status: 422 }));
    await expect(plugin.saveSettings(api, { viewportWidth: "0" })).rejects.toThrow("bad width");
  });

  it("C50 declares a WebSocket connection of its own for the live image", () => {
    expect(new BrowserPlugin().connection).toEqual({ type: "websocket", own: true });
  });

  it("says the same things in both languages", () => {
    const keys = (value: object, path = ""): string[] =>
      Object.entries(value).flatMap(([key, child]) =>
        typeof child === "object" ? keys(child as object, `${path}${key}.`) : [`${path}${key}`]
      );
    expect(keys(pt).sort()).toEqual(keys(en).sort());
  });
});
