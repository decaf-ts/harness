/**
 * @module harness-workspaces/ui/components/row/row.component.spec
 * @description Coverage for {@link DcfHarnessWorkspacesRowComponent}: the row of one conversation
 * (state, fork mark, title, time, selection) and its menu; the search-result shape; and the
 * selection and archive calls it makes on the list store.
 */
import { Component, inject, output, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import { of, Subject, throwError } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getNgxToast } from "@decaf-ts/for-angular";
import { HARNESS_WORKSPACE_API, HarnessPreferencesService, HarnessUiApi, setActivePlugins } from "@decaf-ts/harness-core/ui/common";
import { createHarnessApi, agentConversationRow, sessionSummary } from "@harness/testing/harness-fixtures";
import type { HarnessApiMethod } from "@harness/testing/harness-fixtures";
import { DcfHarnessWorkspacesListStore } from "../../services/session-list.store";
import type { IHarnessSessionRow } from "../list/harness-session-list.model";
import { DcfHarnessWorkspacesRowComponent } from "./row.component";
import { harnessWorkspacesRowTheme } from "./theme";

const NOW = Date.now();
const HOUR = 3_600_000;

function createFakeHarnessApi(overrides: Partial<Record<HarnessApiMethod, ReturnType<typeof vi.fn>>> = {}) {
  const base = createHarnessApi<ReturnType<typeof vi.fn>>((implementation) => vi.fn(implementation));
  for (const [method, override] of Object.entries(overrides)) {
    if (override) (base as unknown as Record<string, unknown>)[method] = override;
  }
  return base;
}

function translateStub(): Record<string, unknown> {
  return {
    instant: vi.fn((key: string) => key),
    get: vi.fn((key: string) => of(key)),
    getCurrentLang: () => "en",
    getFallbackLang: () => "en",
    onLangChange: of({ lang: "en" }),
    onTranslationChange: of({}),
    onDefaultLangChange: of({}),
    onFallbackLangChange: of({}),
  };
}

const row = (overrides: Partial<IHarnessSessionRow> = {}): IHarnessSessionRow => ({
  sessionId: "s1",
  title: "Deploy pipeline",
  blank: false,
  createdAt: NOW - HOUR,
  updatedAt: NOW - 60_000,
  workspaceId: "ws-1",
  workspaceTitle: "Angular",
  pinned: false,
  archived: false,
  unread: false,
  status: "running",
  running: true,
  waiting: false,
  depth: 0,
  forked: false,
  orchestration: false,
  conversationId: "s1",
  ...overrides,
});

@Component({
  imports: [DcfHarnessWorkspacesRowComponent],
  template: `<ngx-decaf-harness-workspaces-row [sessionRow]="row()" [searchResult]="searchResult()" />`,
})
class RowHostComponent {
  readonly row = signal<IHarnessSessionRow>(row());
  readonly searchResult = signal(false);
  readonly workspaceId = signal<string | null>("ws-1");
  readonly activeSessionId = signal<string | null>(null);
  readonly sessionSelected = output<{ sessionId: string; workspaceId?: string }>();
  readonly newSession = output<{ workspaceId?: string }>();
  readonly workspaceSelected = output<{ workspaceId?: string }>();
  readonly orchestrationClick = output<{ workspaceId: string }>();
  readonly refreshDone = output<void>();
  readonly sessionArchived = output<{ sessionId: string }>();
  readonly sessionUnarchived = output<{ sessionId: string }>();
  readonly store = inject(DcfHarnessWorkspacesListStore);

  constructor() {
    this.store.connect(
      {
        workspaceId: this.workspaceId,
        workspaceOptions: signal([]),
        activeSessionId: this.activeSessionId,
        searchResultLimit: signal(50),
        showOrchestration: signal(false),
        headerActions: signal(true),
        uid: signal("dcf-harness-workspaces-row-test"),
      },
      {
        sessionSelected: this.sessionSelected,
        newSession: this.newSession,
        workspaceSelected: this.workspaceSelected,
        orchestrationClick: this.orchestrationClick,
        refreshDone: this.refreshDone,
        sessionArchived: this.sessionArchived,
        sessionUnarchived: this.sessionUnarchived,
      }
    );
  }
}

describe("DcfHarnessWorkspacesRowComponent", () => {
  let api: ReturnType<typeof createFakeHarnessApi>;
  let preferences: ReturnType<typeof signal<{ deleteConversations: boolean }>>;
  let exportApi: { exportSession: ReturnType<typeof vi.fn> };

  const mount = () => {
    preferences = signal({ deleteConversations: false });
    exportApi = { exportSession: vi.fn(async () => undefined) };
    TestBed.configureTestingModule({
      imports: [RowHostComponent],
      providers: [
        provideRouter([]),
        DcfHarnessWorkspacesListStore,
        { provide: HarnessUiApi, useValue: api },
        { provide: HarnessPreferencesService, useValue: { workspace: preferences } },
        { provide: HARNESS_WORKSPACE_API, useValue: exportApi },
        { provide: TranslateService, useValue: translateStub() },
      ],
    });
    const fixture = TestBed.createComponent(RowHostComponent);
    fixture.detectChanges();
    return fixture;
  };

  const find = (fixture: ReturnType<typeof mount>, testId: string): HTMLElement | null =>
    (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);

  const clickable = (fixture: ReturnType<typeof mount>, testId: string): HTMLElement => {
    const host = find(fixture, testId);
    expect(host, `missing ${testId}`).not.toBeNull();
    return (host!.matches("button") ? host : host!.querySelector("button")) as HTMLElement;
  };

  const openMenu = (fixture: ReturnType<typeof mount>, sessionId = "s1"): void => {
    clickable(fixture, `sessions-list-session-menu-${sessionId}`).click();
    fixture.detectChanges();
  };

  const menuRows = (fixture: ReturnType<typeof mount>, sessionId = "s1"): HTMLElement[] => {
    const panel = find(fixture, `sessions-list-session-menu-panel-${sessionId}`);
    expect(panel).not.toBeNull();
    return Array.from(panel!.querySelectorAll<HTMLElement>("button[data-row]"));
  };

  beforeEach(() => {
    api = createFakeHarnessApi({ workspaces: vi.fn(() => of([])), sessions: vi.fn(() => of([])) });
    setActivePlugins(null);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    setActivePlugins(null);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("draws its state, fork mark, title, time and indentation, and marks the selected row", () => {
    const fixture = mount();
    fixture.componentInstance.row.set(row({ status: "waiting", running: false, waiting: true, depth: 1, forked: true }));
    fixture.componentInstance.activeSessionId.set("s1");
    fixture.detectChanges();

    const host = find(fixture, "sessions-list-session-s1")!;
    const button = host.querySelector("button")!;
    expect(button.getAttribute("aria-current")).toBe("true");
    expect(button.getAttribute("aria-level")).toBe("2");
    expect(host.style.paddingInlineStart).toBe("16px");
    for (const token of harnessWorkspacesRowTheme.sessionRowSelected.split(/\s+/).filter(Boolean)) {
      expect(button.classList.contains(token), token).toBe(true);
    }
    expect(button.textContent).toContain("Deploy pipeline");
    expect(button.textContent).toContain("harness.sessionsList.time.minutes");
    expect(button.textContent).toContain("harness.sessionsList.status.waiting");
    const fork = host.querySelector('[data-testid="sessions-list-fork-icon"]')!;
    expect(fork.textContent).toContain("harness.sessionsList.session.forked");
  });

  it("emits selection through the store when clicked", () => {
    const fixture = mount();
    const selected: { sessionId: string; workspaceId?: string }[] = [];
    fixture.componentInstance.sessionSelected.subscribe((event) => selected.push(event));

    find(fixture, "sessions-list-session-s1")!.querySelector("button")!.click();
    expect(selected).toEqual([{ sessionId: "s1", workspaceId: "ws-1" }]);
  });

  it("opens its menu with the rows of conversation-menu and archives through the store", () => {
    api.archiveWorkspaceSession.mockReturnValue(of({ archivedSessionIds: ["s1"] }));
    const fixture = mount();
    const archived: { sessionId: string }[] = [];
    fixture.componentInstance.sessionArchived.subscribe((event) => archived.push(event));

    clickable(fixture, "sessions-list-session-menu-s1").click();
    fixture.detectChanges();
    const archive = find(fixture, "sessions-list-session-archive")!;
    expect(archive.textContent).toContain("harness.sessionsList.session.archive");
    clickable(fixture, "sessions-list-session-archive").click();
    fixture.detectChanges();

    expect(api.archiveWorkspaceSession).toHaveBeenCalledExactlyOnceWith("s1", { stopActivity: false });
    expect(archived).toEqual([{ sessionId: "s1" }]);
  });

  it("marks an orchestration, and its link opens the page without opening the conversation", () => {
    const fixture = mount();
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, "navigate").mockResolvedValue(true);
    const selected: { sessionId: string; workspaceId?: string }[] = [];
    fixture.componentInstance.sessionSelected.subscribe((event) => selected.push(event));
    fixture.componentInstance.row.set(row({ sessionId: "orch-1", orchestration: true }));
    fixture.detectChanges();

    const mark = find(fixture, "sessions-list-orchestration-icon")!;
    expect(mark).not.toBeNull();
    expect(mark.textContent).toContain("harness.sessionsList.session.orchestration");
    clickable(fixture, "sessions-list-open-orchestration-orch-1").click();
    fixture.detectChanges();
    expect(navigate).toHaveBeenCalledWith(["/orchestration", "ws-1"], { queryParams: { sessionId: "orch-1" } });
    expect(selected).toEqual([]);

    clickable(fixture, "sessions-list-session-orch-1").click();
    expect(selected).toEqual([{ sessionId: "orch-1", workspaceId: "ws-1" }]);

    fixture.componentInstance.searchResult.set(true);
    fixture.detectChanges();
    expect(find(fixture, "sessions-list-orchestration-icon")).not.toBeNull();
  });

  it("no link while the board plugin is off", () => {
    setActivePlugins(["workspaces"]);
    const fixture = mount();
    fixture.componentInstance.row.set(row({ orchestration: true }));
    fixture.detectChanges();
    expect(find(fixture, "sessions-list-orchestration-icon")).not.toBeNull();
    expect(find(fixture, "sessions-list-open-orchestration-s1")).toBeNull();

    fixture.componentInstance.row.set(row({ orchestration: false }));
    fixture.detectChanges();
    expect(find(fixture, "sessions-list-orchestration-icon")).toBeNull();
  });

  it("draws a search result with the workspace name", () => {
    const fixture = mount();
    fixture.componentInstance.searchResult.set(true);
    fixture.componentInstance.activeSessionId.set("s1");
    fixture.detectChanges();

    const result = find(fixture, "sessions-list-search-result-s1")!;
    expect(result.querySelector("button")!.textContent).toContain("Angular");
  });

  it("C19 shows the rows of an active conversation in order with their keys", () => {
    const fixture = mount();
    preferences.set({ deleteConversations: true });
    openMenu(fixture);
    const rows = menuRows(fixture);
    expect(rows.map((entry) => entry.dataset["row"])).toEqual([
      "open-in",
      "split",
      "pin",
      "unread",
      "rename",
      "fork",
      "export",
      "archive",
      "delete",
    ]);
    expect(rows.map((entry) => entry.getAttribute("aria-keyshortcuts"))).toEqual([
      "O",
      "S",
      "P",
      "U",
      "R",
      "F",
      "E",
      "A",
      "D",
    ]);
    expect(rows[0].textContent).toContain("harness.sessionsList.session.openIn");
    expect(rows[1].textContent).toContain("harness.sessionsList.session.splitView");
    expect(rows[2].textContent).toContain("harness.sessionsList.session.pin");
    expect(rows[3].textContent).toContain("harness.sessionsList.session.markUnread");
    expect(rows[7].textContent).toContain("harness.sessionsList.session.archive");
    expect(rows[8].textContent).toContain("harness.sessionsList.session.delete");
  });

  it("C19 pins and unpins at once and goes back when the server refuses", async () => {
    api.pinSession = vi.fn(() => of({ pinnedSessionIds: ["s1"] }));
    api.unpinSession = vi.fn(() => of({ pinnedSessionIds: [] }));
    const fixture = mount();
    openMenu(fixture);
    clickable(fixture, "sessions-list-session-pin").click();
    fixture.detectChanges();
    expect(api.pinSession).toHaveBeenCalledExactlyOnceWith("s1");
    expect(fixture.componentInstance.store.pinnedSessionIds()).toEqual(["s1"]);

    fixture.componentInstance.row.set(row({ pinned: true }));
    fixture.detectChanges();
    openMenu(fixture);
    clickable(fixture, "sessions-list-session-unpin").click();
    fixture.detectChanges();
    expect(api.unpinSession).toHaveBeenCalledExactlyOnceWith("s1");
    expect(fixture.componentInstance.store.pinnedSessionIds()).toEqual([]);

    const toast = vi.spyOn(getNgxToast(), "error").mockResolvedValue(undefined as never);
    api.pinSession = vi.fn(() => throwError(() => ({ status: 500, error: "nope" })));
    fixture.componentInstance.row.set(row({ pinned: false }));
    fixture.detectChanges();
    openMenu(fixture);
    clickable(fixture, "sessions-list-session-pin").click();
    fixture.detectChanges();
    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith("nope"));
    expect(fixture.componentInstance.store.pinnedSessionIds()).toEqual([]);
  });

  it("F5 does not offer New window in the desktop app and keeps it in the browser", () => {
    const fixture = mount();
    const children = () =>
      fixture.componentInstance.store
        .conversationMenu(row())
        .find((entry) => entry.id === "open-in")!
        .children!.map((entry) => entry.id);
    expect(children()).toEqual(["new-window", "split"]);
    vi.stubGlobal("HARNESS_DESKTOP", true);
    expect(children()).toEqual(["split"]);
    vi.stubGlobal("HARNESS_DESKTOP", false);
    expect(children()).toEqual(["new-window", "split"]);
  });

  it("C20 opens in a new window, opens in an application, says a refusal, and keeps only the window without the plugin", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/open-in-app/apps")) {
        return new Response(
          JSON.stringify({
            apps: [
              { id: "code", name: "VS Code", kind: "editor", icon: null },
              { id: "files", name: "Files", kind: "file-manager", icon: null },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.endsWith("/open-in-app/launch")) {
        return new Response(
          JSON.stringify({ message: "Failed to launch VS Code: nope" }),
          { status: 502, headers: { "content-type": "application/json" } }
        );
      }
      return new Response("{}", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    const toast = vi.spyOn(getNgxToast(), "error").mockResolvedValue(undefined as never);
    const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 50));
    const fixture = mount();
    openMenu(fixture);
    await settle();
    const ids = fixture.componentInstance.store.conversationMenu(row()).map((entry) => entry.id);
    expect(ids).toEqual(["open-in", "split", "pin", "unread", "rename", "fork", "export", "archive"]);
    const children = fixture.componentInstance.store
      .conversationMenu(row())
      .find((entry) => entry.id === "open-in")!
      .children!.map((entry) => entry.id);
    expect(children).toEqual(["new-window", "split", "app-files", "app-code"]);

    clickable(fixture, "sessions-list-session-open-in").click();
    fixture.detectChanges();
    clickable(fixture, "sessions-list-session-new-window").click();
    fixture.detectChanges();
    expect(opened).toHaveBeenCalledWith("/workspace/ws-1?sessionId=s1", "_blank", "noopener");

    openMenu(fixture);
    clickable(fixture, "sessions-list-session-open-in").click();
    fixture.detectChanges();
    clickable(fixture, "sessions-list-session-app-code").click();
    await settle();
    expect(toast).toHaveBeenCalledWith("Failed to launch VS Code: nope");
    const launch = fetchMock.mock.calls.find(([input]) => String(input).endsWith("/open-in-app/launch"))!;
    expect(JSON.parse(String(launch[1]?.body))).toEqual({ workspaceId: "ws-1", appId: "code" });

    const calls = fetchMock.mock.calls.length;
    setActivePlugins(["workspaces"]);
    vi.spyOn(window, "open").mockReturnValue(null);
    openMenu(fixture);
    clickable(fixture, "sessions-list-session-open-in").click();
    fixture.detectChanges();
    const offlineChildren = fixture.componentInstance.store
      .conversationMenu(row())
      .find((entry) => entry.id === "open-in")!
      .children!.map((entry) => entry.id);
    expect(offlineChildren).toEqual(["new-window", "split"]);
    expect(fetchMock.mock.calls.length).toBe(calls);
  });

  it("C22 forks through the page and exports through the workspace API, saying why a failure failed", async () => {
    api.forkSession = vi.fn(() =>
      of({ sessionId: "child-1", sourceSessionId: "s1", boundarySeq: 2 })
    );
    const fixture = mount();
    const selected: { sessionId: string; workspaceId?: string }[] = [];
    fixture.componentInstance.sessionSelected.subscribe((event) => selected.push(event));
    openMenu(fixture);
    clickable(fixture, "sessions-list-session-fork").click();
    fixture.detectChanges();
    expect(api.forkSession).toHaveBeenCalledExactlyOnceWith("s1");
    expect(selected).toEqual([{ sessionId: "child-1", workspaceId: "ws-1" }]);

    openMenu(fixture);
    clickable(fixture, "sessions-list-session-export").click();
    expect(exportApi.exportSession).toHaveBeenCalledExactlyOnceWith("s1");

    const toast = vi.spyOn(getNgxToast(), "error").mockResolvedValue(undefined as never);
    exportApi.exportSession.mockRejectedValueOnce(new Error("disk full"));
    openMenu(fixture);
    clickable(fixture, "sessions-list-session-export").click();
    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith("disk full"));

    api.forkSession = vi.fn(() => throwError(() => ({ status: 409, error: { message: "nothing ended" } })));
    openMenu(fixture);
    clickable(fixture, "sessions-list-session-fork").click();
    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith("nothing ended"));
  });

  it("C4 draws the unread dot in place of the state when nothing runs, keeps the title in weight, and keeps a running state", () => {
    const fixture = mount();
    fixture.componentInstance.row.set(
      row({ unread: true, status: "idle", running: false, waiting: false })
    );
    fixture.detectChanges();
    const host = find(fixture, "sessions-list-session-s1")!;
    expect(host.textContent).toContain("harness.sessionsList.session.unread");
    const titleOf = () =>
      Array.from(host.querySelectorAll("span")).find((span) => span.textContent === "Deploy pipeline")!;
    expect(titleOf().classList.contains("font-semibold")).toBe(true);

    fixture.componentInstance.row.set(row({ unread: true, status: "running", running: true }));
    fixture.detectChanges();
    expect(host.textContent).toContain("harness.sessionsList.status.running");
    expect(host.textContent).not.toContain("harness.sessionsList.session.unread");
    expect(titleOf().classList.contains("font-semibold")).toBe(true);
  });

  it("C22 ignores a second fork while the first waits, and drops a late answer once the person moved on", async () => {
    const pending = new Subject<{ sessionId: string; sourceSessionId: string; boundarySeq: number }>();
    api.forkSession = vi.fn(() => pending.asObservable());
    const fixture = mount();
    const selected: { sessionId: string; workspaceId?: string }[] = [];
    fixture.componentInstance.sessionSelected.subscribe((event) => selected.push(event));
    openMenu(fixture);
    clickable(fixture, "sessions-list-session-fork").click();
    fixture.detectChanges();
    openMenu(fixture);
    clickable(fixture, "sessions-list-session-fork").click();
    fixture.detectChanges();
    expect(api.forkSession).toHaveBeenCalledTimes(1);
    pending.next({ sessionId: "child-1", sourceSessionId: "s1", boundarySeq: 2 });
    pending.complete();
    fixture.detectChanges();
    expect(selected).toEqual([{ sessionId: "child-1", workspaceId: "ws-1" }]);

    const second = new Subject<{ sessionId: string; sourceSessionId: string; boundarySeq: number }>();
    api.forkSession = vi.fn(() => second.asObservable());
    openMenu(fixture);
    clickable(fixture, "sessions-list-session-fork").click();
    fixture.detectChanges();
    fixture.componentInstance.activeSessionId.set("other");
    fixture.detectChanges();
    second.next({ sessionId: "child-2", sourceSessionId: "s1", boundarySeq: 2 });
    second.complete();
    fixture.detectChanges();
    expect(selected).toEqual([{ sessionId: "child-1", workspaceId: "ws-1" }]);
  });

  it("C20 asks the computer for its applications again after a failed call", async () => {
    let asked = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/open-in-app/apps")) {
        asked += 1;
        if (asked === 1) return new Response("{}", { status: 500 });
        return new Response(
          JSON.stringify({ apps: [{ id: "code", name: "VS Code", kind: "editor", icon: null }] }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response("{}", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 50));
    const fixture = mount();
    const childrenOf = () =>
      fixture.componentInstance.store
        .conversationMenu(row())
        .find((entry) => entry.id === "open-in")!
        .children!.map((entry) => entry.id);
    openMenu(fixture);
    await settle();
    expect(childrenOf()).toEqual(["new-window", "split"]);
    openMenu(fixture);
    openMenu(fixture);
    await settle();
    expect(childrenOf()).toEqual(["new-window", "split", "app-code"]);
    expect(asked).toBe(2);
  });

  it("C20 says why New window and the applications can do nothing for a conversation of no workspace", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/open-in-app/apps")) {
        return new Response(
          JSON.stringify({ apps: [{ id: "code", name: "VS Code", kind: "editor", icon: null }] }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response("{}", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    const toast = vi.spyOn(getNgxToast(), "error").mockResolvedValue(undefined as never);
    const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 50));
    const fixture = mount();
    fixture.componentInstance.workspaceId.set(null);
    fixture.componentInstance.row.set(row({ workspaceId: undefined }));
    fixture.detectChanges();
    openMenu(fixture);
    await settle();
    clickable(fixture, "sessions-list-session-open-in").click();
    fixture.detectChanges();
    clickable(fixture, "sessions-list-session-new-window").click();
    fixture.detectChanges();
    expect(opened).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith("harness.sessionsList.session.noWorkspace");

    toast.mockClear();
    openMenu(fixture);
    clickable(fixture, "sessions-list-session-open-in").click();
    fixture.detectChanges();
    clickable(fixture, "sessions-list-session-app-code").click();
    await settle();
    expect(toast).toHaveBeenCalledWith("harness.sessionsList.session.noWorkspace");
    expect(
      fetchMock.mock.calls.some(([input]) => String(input).endsWith("/open-in-app/launch"))
    ).toBe(false);
  });
  it("the menu of a room", async () => {
    api.agentConversations.mockReturnValue(
      of([agentConversationRow({ agentId: "a1", name: "Browser QA" }), agentConversationRow({ agentId: "a2", name: "Reviewer" })])
    );
    api.updateRoom.mockImplementation((id: string) =>
      of(sessionSummary({ sessionId: id, title: "Room", workspaceId: "ws-1", room: { members: ["a1", "a2"] } }))
    );
    const fixture = mount();
    fixture.componentInstance.row.set(
      row({ sessionId: "room-1", title: "Room", room: { members: ["a1", "a2"], lead: "a2" } })
    );
    fixture.detectChanges();
    fixture.detectChanges();

    openMenu(fixture, "room-1");
    const ids = menuRows(fixture, "room-1").map((item) => item.dataset["row"]);
    expect(ids.indexOf("room-agents")).toBeGreaterThan(-1);
    expect(ids.indexOf("room-lead")).toBeGreaterThan(ids.indexOf("room-agents"));
    expect(ids.indexOf("rename")).toBeGreaterThan(ids.indexOf("room-lead"));

    clickable(fixture, "sessions-list-session-room-agents").click();
    fixture.detectChanges();
    expect(find(fixture, "sessions-list-session-room-agent-a1")!.textContent).toContain("Browser QA");
    expect(find(fixture, "sessions-list-session-room-agent-a2")!.textContent).toContain("Reviewer");
    clickable(fixture, "sessions-list-session-room-agent-a1").click();
    fixture.detectChanges();
    expect(api.updateRoom).toHaveBeenCalledWith("room-1", { remove: ["a1"] });

    api.updateRoom.mockClear();
    openMenu(fixture, "room-1");
    clickable(fixture, "sessions-list-session-room-lead").click();
    fixture.detectChanges();
    const leadA1 = clickable(fixture, "sessions-list-session-room-lead-a1");
    const leadA2 = clickable(fixture, "sessions-list-session-room-lead-a2");
    expect(leadA2.getAttribute("aria-checked")).toBe("true");
    expect(leadA1.getAttribute("aria-checked")).toBe("false");
    leadA1.click();
    fixture.detectChanges();
    expect(api.updateRoom).toHaveBeenCalledWith("room-1", { lead: "a1" });

    // A room with nobody: both rows are disabled and open no box.
    api.updateRoom.mockClear();
    fixture.componentInstance.row.set(row({ sessionId: "room-1", title: "Room", room: { members: [] } }));
    fixture.detectChanges();
    openMenu(fixture, "room-1");
    expect((clickable(fixture, "sessions-list-session-room-agents") as HTMLButtonElement).disabled).toBe(true);
    expect((clickable(fixture, "sessions-list-session-room-lead") as HTMLButtonElement).disabled).toBe(true);
    expect(find(fixture, "sessions-list-session-room-agent-a1")).toBeNull();
    expect(api.updateRoom).not.toHaveBeenCalled();

    // An agent of the room that was deleted says so and can be taken out.
    fixture.componentInstance.store.closeRowMenu();
    fixture.componentInstance.row.set(
      row({ sessionId: "room-1", title: "Room", room: { members: ["a1", "ghost"] } })
    );
    fixture.detectChanges();
    openMenu(fixture, "room-1");
    clickable(fixture, "sessions-list-session-room-agents").click();
    fixture.detectChanges();
    const gone = clickable(fixture, "sessions-list-session-room-agent-ghost");
    expect(gone.textContent).toContain("harness.sessionsList.room.gone");
    clickable(fixture, "sessions-list-session-room-agent-ghost-action").click();
    fixture.detectChanges();
    expect(api.updateRoom).toHaveBeenCalledWith("room-1", { remove: ["ghost"] });
  });

  it("the menu of a room when the agents cannot be read", async () => {
    api.agentConversations.mockReturnValue(throwError(() => new Error("offline")));
    const fixture = mount();
    fixture.componentInstance.row.set(row({ sessionId: "room-1", title: "Room", room: { members: ["a1"] } }));
    fixture.detectChanges();
    fixture.detectChanges();

    openMenu(fixture, "room-1");
    const agents = clickable(fixture, "sessions-list-session-room-agents") as HTMLButtonElement;
    const lead = clickable(fixture, "sessions-list-session-room-lead") as HTMLButtonElement;
    expect(agents.disabled).toBe(true);
    expect(lead.disabled).toBe(true);
    expect(agents.querySelector("[title]")?.getAttribute("title")).toBe("harness.sessionsList.agents.error");
    expect(lead.querySelector("[title]")?.getAttribute("title")).toBe("harness.sessionsList.agents.error");
  });

  it("says what the agent does", () => {
    const fixture = mount();
    fixture.componentInstance.row.set(
      row({ agent: { state: "works", on: "Deploy" }, status: "idle", running: false, waiting: false, unread: true })
    );
    fixture.detectChanges();
    const host = find(fixture, "sessions-list-session-s1")!;
    expect(host.textContent).toContain("harness.sessionsList.agents.works");
    expect(host.textContent).not.toContain("harness.sessionsList.session.unread");
    const title = Array.from(host.querySelectorAll("span")).find((span) => span.textContent === "Deploy pipeline")!;
    expect(title.getAttribute("title")).toBe("Deploy");

    fixture.componentInstance.row.set(
      row({ agent: { state: "waits", on: "Review" }, status: "idle", running: false, waiting: false })
    );
    fixture.detectChanges();
    expect(host.textContent).toContain("harness.sessionsList.agents.waits");
    expect(host.textContent).not.toContain("harness.sessionsList.agents.works");
    expect(title.getAttribute("title")).toBe("Review");

    fixture.componentInstance.row.set(
      row({ agent: { state: "rests" }, status: "running", running: true, waiting: false })
    );
    fixture.detectChanges();
    expect(host.textContent).toContain("harness.sessionsList.agents.rests");
    expect(host.textContent).not.toContain("harness.sessionsList.status.running");
    expect(host.querySelector('[class*="animate-spin"]')).toBeNull();

    fixture.componentInstance.row.set(
      row({ agent: { state: "rests", paused: { reason: "resting", since: 5 } }, status: "idle", running: false, waiting: false })
    );
    fixture.detectChanges();
    const paused = host.querySelector('[data-testid="sessions-list-paused-icon"]');
    expect(paused).not.toBeNull();
    expect(paused!.textContent).toContain("harness.sessionsList.agents.paused");
    expect(paused!.getAttribute("title")).toBe("harness.sessionsList.agents.paused");
    expect(paused!.querySelector("ngx-decaf-icon")).not.toBeNull();

    fixture.componentInstance.row.set(
      row({ agent: { state: "works", on: "Deploy" }, waiting: true, status: "idle", running: false })
    );
    fixture.detectChanges();
    expect(host.textContent).toContain("harness.sessionsList.status.waiting");
    expect(host.textContent).not.toContain("harness.sessionsList.agents.works");
    expect(title.getAttribute("title")).toBe("Deploy");
  });
});
