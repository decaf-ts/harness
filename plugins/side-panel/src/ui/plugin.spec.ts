import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN, setActivePlugins } from "@decaf-ts/harness-core/ui/common";
import { provideHarnessPlugins } from "@decaf-ts/harness-core/ui/shell";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SidePanelPlugin } from "./plugin";
import { registerRightPanelPage } from "./registry";
import { DcfHarnessSidePanelStateService } from "./services/state.service";

const DEFAULTS = { closedTabs: 8, openInNewConversation: false, closeWithLastTab: true };
const sessionId = signal<string | null>(null);
const workspaceId = signal<string | null>(null);
let disposePage: (() => void) | undefined;

async function start(
  plugin: SidePanelPlugin,
  token: () => string | undefined = () => "tok"
): Promise<DcfHarnessSidePanelStateService> {
  disposePage?.();
  disposePage = registerRightPanelPage({
    sessionId,
    workspaceId,
    workspacePath: () => "/repo",
  });
  setActivePlugins(["side-panel"]);
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService(),
      { provide: HARNESS_UI_API_BASE, useValue: "http://x" },
      { provide: HARNESS_UI_API_TOKEN, useValue: token },
      provideHarnessPlugins([plugin], true),
    ],
  });
  TestBed.tick();
  return TestBed.inject(DcfHarnessSidePanelStateService);
}

describe("SidePanelPlugin", () => {
  afterEach(() => {
    disposePage?.();
    disposePage = undefined;
    setActivePlugins(null);
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
    sessionId.set(null);
    workspaceId.set(null);
  });

  it("reads the settings with the first conversation", async () => {
    const calls: Array<{ url: string; method?: string; authorization?: string; body?: unknown }> = [];
    const replies = [
      { id: "side-panel", closedTabs: 3, openInNewConversation: true, closeWithLastTab: false },
      { id: "side-panel", closedTabs: 5, openInNewConversation: false, closeWithLastTab: true },
      { id: "side-panel", openInNewConversation: false, closeWithLastTab: true },
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        calls.push({
          url,
          method: init?.method,
          authorization: headers["Authorization"],
          body: init?.body ? JSON.parse(String(init.body)) : undefined,
        });
        return new Response(JSON.stringify(replies.shift()));
      })
    );
    const plugin = new SidePanelPlugin();
    const store = await start(plugin);
    await Promise.resolve();
    expect(calls).toHaveLength(0);
    sessionId.set("s1");
    TestBed.tick();
    await vi.waitFor(() =>
      expect(store.settings()).toEqual({ closedTabs: 3, openInNewConversation: true, closeWithLastTab: false })
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      url: "http://x/side-panel/settings",
      method: "GET",
      authorization: "Bearer tok",
    });
    sessionId.set("s2");
    TestBed.tick();
    await Promise.resolve();
    expect(calls).toHaveLength(1);

    await plugin.saveSettings(
      { baseUrl: "http://x", token: "tok" },
      { id: "side-panel", closedTabs: "5", openInNewConversation: false, closeWithLastTab: true }
    );
    expect(calls[1]).toMatchObject({
      url: "http://x/side-panel/settings",
      method: "PUT",
      body: { closedTabs: 5, openInNewConversation: false, closeWithLastTab: true },
    });
    expect(store.settings()).toEqual({ closedTabs: 5, openInNewConversation: false, closeWithLastTab: true });

    await plugin.saveSettings(
      { baseUrl: "http://x", token: "tok" },
      { id: "side-panel", closedTabs: "", openInNewConversation: false, closeWithLastTab: true }
    );
    expect(calls[2].body).toEqual({ openInNewConversation: false, closeWithLastTab: true });
    expect(store.settings()).toEqual(DEFAULTS);
  });

  it("reads the settings with the token of the login", async () => {
    const auth: { token?: string } = {};
    const credential = "fixture-value";
    const sent: Array<string | undefined> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        sent.push(headers["Authorization"]);
        if (headers["Authorization"] !== `Bearer ${credential}`) {
          return new Response(JSON.stringify({ message: "unauthorized" }), { status: 401 });
        }
        return new Response(
          JSON.stringify({ id: "side-panel", closedTabs: 3, openInNewConversation: false, closeWithLastTab: true })
        );
      })
    );
    const store = await start(new SidePanelPlugin(), () => auth.token);
    sessionId.set("s1");
    TestBed.tick();
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(store.settings()).toEqual(DEFAULTS);
    auth.token = credential;
    sessionId.set("s2");
    TestBed.tick();
    await vi.waitFor(() => expect(store.settings().closedTabs).toBe(3));
    expect(sent).toEqual([undefined, `Bearer ${credential}`]);
    sessionId.set("s3");
    TestBed.tick();
    await Promise.resolve();
    expect(sent).toHaveLength(2);
  });

  it("keeps the defaults and asks again with the next key after a failed read", async () => {
    const calls: string[] = [];
    const replies: unknown[] = [
      new Error("offline"),
      { id: "side-panel", closedTabs: 2, openInNewConversation: false, closeWithLastTab: true },
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        calls.push(url);
        const next = replies.shift();
        if (next instanceof Error) throw next;
        return new Response(JSON.stringify(next));
      })
    );
    const store = await start(new SidePanelPlugin());
    sessionId.set("s1");
    TestBed.tick();
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(store.settings()).toEqual(DEFAULTS);
    sessionId.set("s2");
    TestBed.tick();
    await vi.waitFor(() =>
      expect(store.settings()).toEqual({ closedTabs: 2, openInNewConversation: false, closeWithLastTab: true })
    );
    expect(calls).toHaveLength(2);
  });
});
