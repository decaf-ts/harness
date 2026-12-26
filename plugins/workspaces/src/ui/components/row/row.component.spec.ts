/**
 * @module harness-workspaces/ui/components/row/row.component.spec
 * @description Coverage for {@link DcfHarnessWorkspacesRowComponent}: the row of one conversation
 * (state, fork mark, title, time, selection) and its menu; the search-result shape with the
 * restore action; and the selection, archive and restore calls it makes on the list store.
 */
import { Component, inject, output, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { TranslateService } from "@ngx-translate/core";
import { of } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getNgxToast } from "@decaf-ts/for-angular";
import { HarnessUiApi } from "@harness/ui";
import { createHarnessApi } from "@harness/testing/harness-fixtures";
import type { HarnessApiMethod } from "@harness/testing/harness-fixtures";
import { DcfHarnessWorkspacesListStore } from "../../services/session-list.store";
import type { IHarnessSessionRow } from "../harness-workspace-sessions-list/harness-session-list.model";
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
  status: "running",
  running: true,
  waiting: false,
  depth: 0,
  forked: false,
  conversationId: "s1",
  ...overrides,
});

@Component({
  imports: [DcfHarnessWorkspacesRowComponent],
  template: `<ngx-decaf-harness-workspaces-row [row]="row()" [searchResult]="searchResult()" />`,
})
class RowHostComponent {
  readonly row = signal<IHarnessSessionRow>(row());
  readonly searchResult = signal(false);
  readonly activeSessionId = signal<string | null>(null);
  readonly sessionSelected = output<{ sessionId: string; workspaceId?: string }>();
  readonly newSession = output<{ workspaceId?: string }>();
  readonly workspaceSelected = output<{ workspaceId?: string }>();
  readonly orchestrationClick = output<{ workspaceId: string }>();
  readonly refreshDone = output<void>();
  readonly sessionArchived = output<{ sessionId: string }>();
  readonly sessionUnarchived = output<{ sessionId: string }>();
  private readonly store = inject(DcfHarnessWorkspacesListStore);

  constructor() {
    this.store.connect(
      {
        workspaceId: signal<string | null>("ws-1"),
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

  const mount = () => {
    TestBed.configureTestingModule({
      imports: [RowHostComponent],
      providers: [
        DcfHarnessWorkspacesListStore,
        { provide: HarnessUiApi, useValue: api },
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

  beforeEach(() => {
    api = createFakeHarnessApi({ workspaces: vi.fn(() => of([])), sessions: vi.fn(() => of([])) });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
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

  it("emits selection through the store when clicked and toasts for an archived row", () => {
    const fixture = mount();
    const selected: { sessionId: string; workspaceId?: string }[] = [];
    fixture.componentInstance.sessionSelected.subscribe((event) => selected.push(event));

    find(fixture, "sessions-list-session-s1")!.querySelector("button")!.click();
    expect(selected).toEqual([{ sessionId: "s1", workspaceId: "ws-1" }]);

    const toast = vi.spyOn(getNgxToast(), "error").mockResolvedValue(undefined as never);
    fixture.componentInstance.row.set(row({ sessionId: "s-archived", archived: true }));
    fixture.detectChanges();
    find(fixture, "sessions-list-session-s-archived")!.querySelector("button")!.click();
    expect(toast).toHaveBeenCalledWith("harness.sessionsList.session.archivedNotOpenable");
    expect(selected).toHaveLength(1);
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

  it("offers the restore row for an archived conversation", () => {
    api.unarchiveWorkspaceSession.mockReturnValue(of({ archivedSessionIds: [] }));
    const fixture = mount();
    const restored: { sessionId: string }[] = [];
    fixture.componentInstance.row.set(row({ sessionId: "s-archived", archived: true }));
    fixture.componentInstance.sessionUnarchived.subscribe((event) => restored.push(event));
    fixture.detectChanges();

    clickable(fixture, "sessions-list-session-menu-s-archived").click();
    fixture.detectChanges();
    const unarchive = find(fixture, "sessions-list-session-unarchive")!;
    expect(unarchive.textContent).toContain("harness.sessionsList.session.unarchive");
    clickable(fixture, "sessions-list-session-unarchive").click();
    fixture.detectChanges();

    expect(api.unarchiveWorkspaceSession).toHaveBeenCalledExactlyOnceWith("s-archived");
    expect(restored).toEqual([{ sessionId: "s-archived" }]);
  });

  it("draws a search result with the workspace name and restores an archived one", () => {
    api.unarchiveWorkspaceSession.mockReturnValue(of({ archivedSessionIds: [] }));
    const fixture = mount();
    fixture.componentInstance.searchResult.set(true);
    fixture.componentInstance.activeSessionId.set("s1");
    fixture.detectChanges();

    const result = find(fixture, "sessions-list-search-result-s1")!;
    expect(result.querySelector("button")!.textContent).toContain("Angular");
    expect(find(fixture, "sessions-list-search-unarchive-s1")).toBeNull();

    fixture.componentInstance.row.set(row({ sessionId: "s-archived", archived: true, title: "Archived task" }));
    fixture.detectChanges();
    clickable(fixture, "sessions-list-search-unarchive-s-archived").click();
    fixture.detectChanges();
    expect(api.unarchiveWorkspaceSession).toHaveBeenCalledExactlyOnceWith("s-archived");
  });
});
