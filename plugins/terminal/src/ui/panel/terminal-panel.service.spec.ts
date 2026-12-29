import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signal } from "@angular/core";
import { of } from "rxjs";
import type { ComponentFixture } from "@angular/core/testing";
import { TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { provideRouter } from "@angular/router";
import { TranslateService, provideTranslateService } from "@ngx-translate/core";
import { HARNESS_UI_API_BASE, HarnessPreferencesService, HarnessUiApi, HARNESS_WORKSPACE_PAGE } from "@decaf-ts/harness-core/ui/common";
import { WORKSPACE_BOTTOM_KEY } from "@decaf-ts/harness-workspaces/ui";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { DcfHarnessSidePanelTabsComponent } from "@decaf-ts/harness-side-panel/ui";
import {
  DcfHarnessSidePanelStateService,
  registerRightPanelEntry,
  registerRightPanelPage,
  requestRightPanelEntry,
  setRightPanelGuests,
} from "@decaf-ts/harness-side-panel/ui/shell";
import { TerminalComponent } from "../components/terminal/terminal.component";
import { resetTerminalConnections } from "../transport/terminal-live.connection";
import { TERMINAL_PTY_TRANSPORT } from "../transport/terminal-pty.transport";
import { isBottomTerminal } from "../../shared/live";
import type { TerminalInfo, TerminalStreamOptions, TerminalWatchRequest } from "../../shared/live";
import { DcfHarnessTerminalPanelService, TERMINAL_PANEL_HOOKS } from "./terminal-panel.service";
import { TERMINAL_PANEL_ID, nameTerminalTab, resetTerminalTabs } from "./terminal-tabs";

vi.mock("@xterm/xterm", async () => await import("../testing/xterm.stub"));
vi.mock("@xterm/addon-fit", async () => await import("../testing/xterm.stub"));

const sessionApi = { session: vi.fn((id: string) => of({ sessionId: id, title: id === "s3" ? "Gamma" : `Title ${id}` })) };
const activeSessionId = signal<string | null>("s1");
const activeWorkspaceId = signal<string | null>("w1");
const page = {
  activeSessionId,
  activeWorkspaceId,
  draftSessionId: signal<string | null>(null),
  activeWorkspace: signal({ path: "/w" }),
  sessions: signal([{ sessionId: "s1", title: "Alpha" }, { sessionId: "s2", title: "Beta" }]),
};

/** A server that lists what it holds for the watched scope. */
function fakeServer() {
  const held = new Map<string, TerminalInfo>();
  let watched: TerminalWatchRequest = {};
  const fake = {
    limit: 3,
    events: undefined as TerminalStreamOptions["onEvent"] | undefined,
    held,
    add(id: string, more: Partial<TerminalInfo> = {}): void {
      held.set(id, {
        id,
        kind: "user",
        title: "bash",
        shellName: "bash",
        state: "attached",
        exitCode: null,
        sessionId: "s1",
        workspaceId: "w1",
        pinned: null,
        waiting: null,
        cols: 80,
        rows: 24,
        ...more,
      } as TerminalInfo);
    },
    emit(): void {
      fake.events?.({
        type: "list",
        limit: fake.limit,
        ...watched,
        terminals: [...held.values()].filter(
          (t) => t.pinned === "global" || t.sessionId === watched.sessionId
        ),
      });
    },
    stream: vi.fn((_client: string, options: TerminalStreamOptions) => {
      fake.events = options.onEvent;
      queueMicrotask(() => options.onEvent({ type: "ready", client: "c" }));
      return new Promise<void>(() => undefined);
    }),
    watch: vi.fn(async (_client: string, scope: TerminalWatchRequest) => {
      watched = scope;
      fake.emit();
    }),
    attach: vi.fn(async (_client: string, request: { id: string; sessionId?: string }) => {
      if (!held.has(request.id)) fake.add(request.id, { sessionId: request.sessionId });
      const info = held.get(request.id)!;
      fake.emit();
      return info;
    }),
    transcript: vi.fn(async (_client: string, id: string) => ({
      info: held.get(id) ?? ({ id, state: "exited", exitCode: 0 } as TerminalInfo),
      transcript: `kept ${id}`,
    })),
    liveClose: vi.fn(async (_client: string, id: string) => {
      held.delete(id);
      fake.emit();
    }),
    livePark: vi.fn().mockResolvedValue(undefined),
    liveInput: vi.fn().mockResolvedValue(undefined),
    liveResize: vi.fn().mockResolvedValue(undefined),
    pin: vi.fn(async (_client: string, id: string, scope: "global" | null) => {
      held.set(id, { ...held.get(id)!, pinned: scope });
      fake.emit();
      return held.get(id)!;
    }),
    getSettings: vi.fn().mockResolvedValue({ fontSize: 12, fontFamily: "" }),
  };
  return fake;
}

describe("terminal tabs of the right panel", () => {
  let dispose: () => void;
  let disposePage: () => void;
  let server: ReturnType<typeof fakeServer>;
  let fixture: ComponentFixture<DcfHarnessSidePanelTabsComponent>;

  beforeEach(async () => {
    Element.prototype.scrollIntoView ??= () => undefined;
    activeSessionId.set("s1");
    sessionApi.session.mockClear();
    server = fakeServer();
    disposePage = registerRightPanelPage({
      sessionId: activeSessionId,
      draftSessionId: page.draftSessionId,
      workspaceId: activeWorkspaceId,
      workspacePath: () => page.activeWorkspace()?.path,
      hasSession: (id) => page.sessions().some((session) => session.sessionId === id),
    });
    dispose = registerRightPanelEntry({
      id: TERMINAL_PANEL_ID,
      labelKey: "terminal",
      descriptionKey: "terminal.description",
      icon: "terminal-2",
      order: 1,
      component: TerminalComponent,
      hostInputs: ["sessionId", "workspaceId", "instanceKey", "savedState", "saveState"],
      ...TERMINAL_PANEL_HOOKS,
    });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideRouter([]),
        { provide: HARNESS_WORKSPACE_PAGE, useValue: page },
        { provide: HarnessUiApi, useValue: sessionApi },
        { provide: HARNESS_UI_API_BASE, useValue: "http://127.0.0.1:9" },
        { provide: HarnessPreferencesService, useValue: { workspace: signal({ defaultEditor: "" }) } },
        { provide: TERMINAL_PTY_TRANSPORT, useValue: server },
        { provide: HARNESS_UPDATES, useValue: { observe: vi.fn(() => () => undefined) } },
        DcfHarnessTerminalPanelService,
      ],
    });
    TestBed.inject(TranslateService).setTranslation("en", {
      harness: { workspace: { rightPanel: { terminal: { pinnedFrom: "{{name}} (pinned from {{session}})" } } } },
    });
    TestBed.inject(TranslateService).use("en");
    TestBed.inject(DcfHarnessTerminalPanelService);
    fixture = TestBed.createComponent(DcfHarnessSidePanelTabsComponent);
    fixture.detectChanges();
    const store = TestBed.inject(DcfHarnessSidePanelStateService);
    store.patch(store.key(), { open: true });
    await settle();
  });

  afterEach(() => {
    fixture.destroy();
    dispose();
    disposePage();
    setRightPanelGuests(TERMINAL_PANEL_ID, []);
    resetTerminalConnections();
    resetTerminalTabs();
  });

  async function settle(): Promise<void> {
    for (let turn = 0; turn < 5; turn += 1) {
      TestBed.tick();
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    fixture.detectChanges();
  }

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const all = (id: string): HTMLElement[] =>
    Array.from(el().querySelectorAll<HTMLElement>(`[data-testid="${id}"]`));
  const titles = (): string[] =>
    all("harness-right-panel-tab").map((tab) => tab.querySelector("span.truncate")!.textContent!.trim());
  const card = (): HTMLElement => all(`harness-right-panel-card-${TERMINAL_PANEL_ID}`).at(-1)!;

  async function press(element: HTMLElement | undefined): Promise<void> {
    element!.click();
    await settle();
  }

  async function openTerminals(count: number): Promise<void> {
    for (let index = 0; index < count; index += 1) {
      if (index) await press(all("harness-right-panel-add")[0].querySelector("button") ?? undefined);
      await press(card());
    }
  }

  async function menu(title: string, item: string): Promise<void> {
    const tab = all("harness-right-panel-tab")[titles().indexOf(title)];
    tab.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
    await settle();
    await press(all(`harness-right-panel-menu-${item}`)[0]);
  }

  it("C9 the panel opens several terminals", async () => {
    await openTerminals(3);
    expect(titles()).toEqual(["bash", "bash 2", "bash 3"]);

    // The fourth is refused on the card, with the reason.
    await press(all("harness-right-panel-add")[0].querySelector("button") ?? undefined);
    expect(card().getAttribute("aria-disabled")).toBe("true");
    expect(card().textContent).toContain("terminal.limit");

    // Another session parks them; nothing is closed.
    activeSessionId.set("s2");
    await settle();
    expect(server.livePark).toHaveBeenCalled();
    expect(server.liveClose).not.toHaveBeenCalled();
    activeSessionId.set("s1");
    await settle();

    // Closing a tab ends its process and frees its number and its place.
    const second = server.attach.mock.calls.map((call) => call[1].id)[1];
    await menu("bash 2", "close");
    expect(server.liveClose).toHaveBeenCalledExactlyOnceWith(expect.any(String), second);
    expect(card().getAttribute("aria-disabled")).toBeNull();
    await press(card());
    expect(titles()).toContain("bash 2");

    // An agent terminal comes with the list, takes typing, and closing its tab ends it.
    server.add("agent-1", { kind: "agent", title: "build", waiting: { needle: "done", since: 0 } });
    server.emit();
    await settle();
    expect(titles()).toContain("build");
    expect(all("harness-right-panel-badge").map((badge) => badge.textContent?.trim())).toEqual(["\u231b"]);
    const agent = fixture.debugElement
      .queryAll(By.directive(TerminalComponent))
      .map((found) => found.componentInstance as unknown as { id(): string; writable(): boolean })
      .find((terminal) => terminal.id() === "agent-1")!;
    expect(agent.writable()).toBe(true);
    await menu("build", "close");
    expect(server.liveClose).toHaveBeenLastCalledWith(expect.any(String), "agent-1");
    server.add("agent-2", { kind: "agent", title: "watch" });
    server.emit();
    await settle();
    expect(titles()).toContain("watch");
    server.held.delete("agent-2");
    server.emit();
    await settle();
    expect(titles()).not.toContain("watch");
    expect(server.liveClose).toHaveBeenCalledTimes(2);
  });

  it("B2 a request for terminal.panel with typed mounts the terminal and types the command only once", async () => {
    requestRightPanelEntry(
      TERMINAL_PANEL_ID,
      { typed: "sudo tailscale up" },
      { key: "remote-install-b2", title: "Terminal" }
    );
    await settle();
    await vi.waitFor(() =>
      expect(fixture.debugElement.queryAll(By.directive(TerminalComponent))).toHaveLength(1)
    );
    await vi.waitFor(() =>
      expect(server.liveInput).toHaveBeenCalledWith(expect.any(String), "remote-install-b2", "sudo tailscale up")
    );
    // Leaving and coming back mounts the tab again and types nothing.
    const calls = server.liveInput.mock.calls.length;
    activeSessionId.set("s2");
    await settle();
    activeSessionId.set("s1");
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(server.liveInput.mock.calls.length).toBe(calls);
  });

  it("names no tab and takes no number for the terminal of the bottom part", async () => {
    nameTerminalTab({ id: "bottom.w1", kind: "user", shellName: "bash", sessionId: "s1" } as TerminalInfo);
    await openTerminals(1);
    expect(titles()).toEqual(["bash"]);
  });

  it("knows the terminal of the bottom part by the key the page gives it, and leaves its place to a tab", async () => {
    expect(isBottomTerminal(`${WORKSPACE_BOTTOM_KEY}w1`)).toBe(true);
    server.limit = 1;
    server.add(`${WORKSPACE_BOTTOM_KEY}w1`);
    server.emit();
    await settle();
    expect(card().getAttribute("aria-disabled")).toBeNull();
  });

  it("C10 the card follows the server's limit", async () => {
    server.limit = 1;
    await openTerminals(1);
    await press(all("harness-right-panel-add")[0].querySelector("button") ?? undefined);
    expect(card().getAttribute("aria-disabled")).toBe("true");
  });

  it("C17 a pinned terminal reads the title of its conversation by id, also when this page never opened it", async () => {
    server.add("other-1", { sessionId: "s3", pinned: "global" });
    server.emit();
    await settle();
    expect(sessionApi.session).toHaveBeenCalledWith("s3");
    expect(titles()).toContain("bash (pinned from Gamma)");
  });

  it("C16 a pinned terminal shows in another session, and a reload brings terminals back", async () => {
    await openTerminals(1);
    const id = server.attach.mock.calls[0][1].id;
    await menu("bash", "terminal-pin-global");
    expect(server.pin).toHaveBeenCalledWith(expect.any(String), id, "global");

    // The one of the bottom part of the page is listed first and gets no tab and no number.
    server.add("bottom.w1", { sessionId: "s2" });
    server.add("kept", { sessionId: "s2" });
    server.add("ended", { sessionId: "s2", state: "exited" });
    server.attach.mockClear();
    activeSessionId.set("s2");
    await settle();

    // The pinned one and the one the server held for s2; the ended one comes back read-only.
    // The pinned one carries a pin mark that says where it comes from.
    expect(titles().sort()).toEqual(["bash", "bash (pinned from Alpha)", "bash 2"]);
    const joined = server.attach.mock.calls.map((call) => call[1]);
    expect(joined.find((request) => request.id === id)).toEqual({ id });
    expect(joined.map((request) => request.id)).toContain("kept");
    expect(joined.map((request) => request.id)).not.toContain("ended");
    expect(server.transcript).toHaveBeenCalledWith(expect.any(String), "ended");

    // Its menu unpins, and closing any of its tabs ends it.
    const alias = all("harness-right-panel-tab").findIndex(
      (tab) => tab.querySelector("span.truncate")!.getAttribute("title") === "bash (pinned from Alpha)"
    );
    expect(all("harness-right-panel-tab")[alias].querySelector('ngx-decaf-icon[ng-reflect-name="pin"], ngx-decaf-icon[name="pin"], .ti-pin')).not.toBeNull();
    expect(all("harness-right-panel-tab-close")[alias].getAttribute("aria-label")).toBeTruthy();
    all("harness-right-panel-tab-close")[alias].click();
    await settle();
    expect(server.liveClose).toHaveBeenCalledExactlyOnceWith(expect.any(String), id);
  });
});

describe("terminal panel service: plugin injector", () => {
  it("C50 the panel service follows the Terminal item through the injected updates entry", async () => {
    const observe = vi.fn(() => () => undefined);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: HARNESS_WORKSPACE_PAGE, useValue: page },
        { provide: HarnessUiApi, useValue: sessionApi },
        { provide: HARNESS_UI_API_BASE, useValue: "http://127.0.0.1:9" },
        { provide: HARNESS_UPDATES, useValue: { observe } },
        DcfHarnessTerminalPanelService,
      ],
    });
    try {
      TestBed.inject(DcfHarnessTerminalPanelService);
      for (let turn = 0; turn < 3; turn += 1) {
        TestBed.tick();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      expect(observe).toHaveBeenCalledWith(
        "Terminal",
        expect.any(String),
        expect.any(Function),
        expect.objectContaining({ lost: expect.any(Function) })
      );
    } finally {
      resetTerminalConnections();
      resetTerminalTabs();
    }
  });
});
