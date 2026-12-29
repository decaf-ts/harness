import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { DcfHarnessConnectionService, provideHarnessPlugins } from "@decaf-ts/harness-core/ui/shell";
import { WorkspacesPlugin } from "@decaf-ts/harness-workspaces/ui/shell";
import { HARNESS_UI_API_BASE, HARNESS_WORKSPACE_PAGE, setActivePlugins } from "@decaf-ts/harness-core/ui/common";
import { WorkspaceService } from "@decaf-ts/harness-workspaces/ui/shell";
import { rightPanelEntries, rightPanelGuests } from "@decaf-ts/harness-side-panel/ui/shell";
import { TranslateService, provideTranslateService, provideTranslateParser } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TerminalInfo, TerminalStreamOptions } from "../shared/live";
import { TERMINAL_PANEL_ID, resetTerminalTabs } from "./panel/terminal-tabs";
import en from "./i18n/en.json";
import { TerminalPlugin } from "./plugin";
import { getTerminalFontOptions } from "../shared/models/TerminalSettings";
import { resetTerminalConnections } from "./transport/terminal-live.connection";
import { TERMINAL_PTY_TRANSPORT } from "./transport/terminal-pty.transport";

describe("TerminalPlugin", () => {
  afterEach(() => {
    setActivePlugins(null);
    resetTerminalConnections();
    resetTerminalTabs();
  });

  it("holds the stream and the tabs of the server only while it is on", async () => {
    const connection = vi.fn(() => ({
      observe: vi.fn(() => () => undefined),
    }));
    const agent = { id: "agent-1", kind: "agent", title: "build", sessionId: "s1", workspaceId: "w1" } as TerminalInfo;
    const signals: AbortSignal[] = [];
    const server = {
      stream: vi.fn((_client: string, options: TerminalStreamOptions) => {
        signals.push(options.signal!);
        queueMicrotask(() => {
          options.onEvent({ type: "ready", client: "c" });
          options.onEvent({ type: "list", limit: 3, sessionId: "s1", workspaceId: "w1", terminals: [agent] });
        });
        return new Promise<void>((resolve) => options.signal!.addEventListener("abort", () => resolve()));
      }),
      watch: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: HARNESS_UI_API_BASE, useValue: "http://x" },
        { provide: WorkspaceService, useExisting: HARNESS_WORKSPACE_PAGE },
        { provide: HARNESS_WORKSPACE_PAGE, useValue: { activeSessionId: signal("s1"), draftSessionId: signal(null), activeWorkspaceId: signal("w1"), activeWorkspace: signal(null), sessions: signal([]) } },
        { provide: TERMINAL_PTY_TRANSPORT, useValue: server },
        { provide: DcfHarnessConnectionService, useValue: { for: connection } },
        provideHarnessPlugins([new TerminalPlugin(), new WorkspacesPlugin()], true),
      ],
    });
    const turn = async (...ids: string[]) => {
      setActivePlugins(["workspaces", ...ids]);
      for (let step = 0; step < 3; step += 1) {
        TestBed.tick();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    };
    const guests = () => (rightPanelGuests()[TERMINAL_PANEL_ID] ?? []).map(({ key }) => key);
    const opens = () => rightPanelEntries().some(({ id, loadComponent }) => id === TERMINAL_PANEL_ID && !!loadComponent);

    await turn("terminal");
    expect([opens(), guests()]).toEqual([true, ["agent-1"]]);
    expect(connection).toHaveBeenCalledWith({ type: "websocket", own: true }, "terminal");
    await turn();
    expect([opens(), guests()]).toEqual([false, []]);
    expect(signals.map(({ aborted }) => aborted)).toEqual([true]);
    await turn("terminal");
    expect([opens(), guests()]).toEqual([true, ["agent-1"]]);
    expect(connection).toHaveBeenCalledWith({ type: "websocket", own: true }, "terminal");
    expect(signals.map(({ aborted }) => aborted)).toEqual([true, false]);
  });

  it("fills the font select with the default and a missing stored font, and saves the default as empty", async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const plugin = new TerminalPlugin();
    const sent: unknown[] = [];
    let row: Record<string, unknown> = { fontFamily: "Gone Mono", fontSize: 12 };
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      if (init.body) sent.push((row = { ...row, ...JSON.parse(String(init.body)) }, JSON.parse(String(init.body))));
      return new Response(JSON.stringify(row));
    });
    const api = { baseUrl: "http://x" };

    expect(await plugin.loadSettings(api)).toEqual({ fontFamily: "Gone Mono", fontSize: 12 });
    const options = getTerminalFontOptions();
    expect(options[0]).toEqual({ value: "default", text: "Default" });
    expect(options.at(-1)).toEqual({ value: "Gone Mono", text: "Gone Mono" });

    expect(await plugin.saveSettings(api, { fontFamily: "default", fontSize: "12" })).toMatchObject({
      fontFamily: "default",
    });
    expect(sent).toEqual([{ fontFamily: "" }]);
    vi.unstubAllGlobals();
  });

  it("names the installed font the default stands for", async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.use("en");
    const context = {
      font: "",
      measureText(): { width: number } {
        return { width: this.font.includes('"Liberation Mono"') ? 99 : this.font.split(/px |, /).at(-1)!.length };
      },
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
    document.documentElement.style.setProperty("--dcf-harness-font-mono", '"Geist Mono", "Liberation Mono", monospace');
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ fontFamily: "" })));
    const plugin = new TerminalPlugin();
    Object.assign(plugin, { translate });

    expect(await plugin.loadSettings({ baseUrl: "http://x" })).toEqual({ fontFamily: "default" });
    expect(getTerminalFontOptions()[0]).toEqual({ value: "default", text: "Default (Liberation Mono)" });
    document.documentElement.style.removeProperty("--dcf-harness-font-mono");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("never shows a key when the catalogue has not the text of the default", async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ fontFamily: "" })));
    const plugin = new TerminalPlugin();
    Object.assign(plugin, { translate: TestBed.inject(TranslateService) });

    await plugin.loadSettings({ baseUrl: "http://x" });
    expect(getTerminalFontOptions()[0]!.text).toBe("Default");
    vi.unstubAllGlobals();
  });
});
