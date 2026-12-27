/**
 * @module harness-workspaces/ui/components/pinned/pinned.component.spec
 * @description Coverage for {@link DcfHarnessWorkspacesPinnedComponent}: the Fixadas section with
 * its fold, the empty line, the pinned rows drawn by the row component, and its hiding while the
 * archived-only filter is set.
 */
import { Component, computed, inject, output, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { TranslateService } from "@ngx-translate/core";
import { of } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import { createHarnessApi, sessionSummary, workspaceView } from "@harness/testing/harness-fixtures";
import type { HarnessApiMethod } from "@harness/testing/harness-fixtures";
import { DcfHarnessWorkspacesListStore } from "../../services/session-list.store";
import { DcfHarnessWorkspacesPinnedComponent } from "./pinned.component";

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

const NOW = Date.now();
const HOUR = 3_600_000;
const WORKSPACES = [
  workspaceView({ workspaceId: "ws-1", title: "Angular", sessionIds: ["s1", "s2"] }),
];
const SESSIONS = [
  sessionSummary({ sessionId: "s1", title: "Deploy pipeline", workspaceId: "ws-1", updatedAt: NOW - 60_000 }),
  sessionSummary({ sessionId: "s2", title: "Deploy docs", workspaceId: "ws-1", updatedAt: NOW - 2 * HOUR }),
];

@Component({
  imports: [DcfHarnessWorkspacesPinnedComponent],
  template: `@if (group(); as group) { <ngx-decaf-harness-workspaces-pinned [sessionGroup]="group" /> }`,
})
class PinnedHostComponent {
  readonly sessionSelected = output<{ sessionId: string; workspaceId?: string }>();
  readonly newSession = output<{ workspaceId?: string }>();
  readonly workspaceSelected = output<{ workspaceId?: string }>();
  readonly orchestrationClick = output<{ workspaceId: string }>();
  readonly refreshDone = output<void>();
  readonly sessionArchived = output<{ sessionId: string }>();
  readonly sessionUnarchived = output<{ sessionId: string }>();
  readonly store = inject(DcfHarnessWorkspacesListStore);
  readonly group = computed(() => this.store.scopedGroup());

  constructor() {
    this.store.connect(
      {
        workspaceId: signal<string | null>("ws-1"),
        workspaceOptions: signal([]),
        activeSessionId: signal<string | null>(null),
        searchResultLimit: signal(50),
        showOrchestration: signal(false),
        headerActions: signal(true),
        uid: signal("dcf-harness-workspaces-pinned-test"),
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

describe("DcfHarnessWorkspacesPinnedComponent", () => {
  let api: ReturnType<typeof createFakeHarnessApi>;

  const mount = () => {
    TestBed.configureTestingModule({
      imports: [PinnedHostComponent],
      providers: [
        DcfHarnessWorkspacesListStore,
        { provide: HarnessUiApi, useValue: api },
        { provide: TranslateService, useValue: translateStub() },
      ],
    });
    const fixture = TestBed.createComponent(PinnedHostComponent);
    fixture.detectChanges();
    return fixture;
  };

  const find = (fixture: ReturnType<typeof mount>, testId: string): HTMLElement | null =>
    (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);

  const click = (fixture: ReturnType<typeof mount>, testId: string): void => {
    const host = find(fixture, testId);
    expect(host, `missing ${testId}`).not.toBeNull();
    (host!.matches("button") ? host : host!.querySelector("button"))!.click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    api = createFakeHarnessApi({ workspaces: vi.fn(() => of(WORKSPACES)), sessions: vi.fn(() => of(SESSIONS)) });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it("lists the pinned rows drawn by the row component and folds the section", () => {
    const fixture = mount();
    fixture.componentInstance.store.pinnedSessionIds.set(["s1"]);
    fixture.detectChanges();

    const toggle = find(fixture, "sessions-list-pinned-toggle")!;
    expect(toggle.querySelector("button")!.getAttribute("aria-expanded")).toBe("true");
    const list = find(fixture, "sessions-list-pinned-list")!;
    expect(list.querySelector('[data-testid="sessions-list-session-s1"]')).not.toBeNull();
    expect(list.querySelector('[data-testid="sessions-list-session-s2"]')).toBeNull();

    click(fixture, "sessions-list-pinned-toggle");
    expect(find(fixture, "sessions-list-pinned-toggle")!.querySelector("button")!.getAttribute("aria-expanded")).toBe(
      "false"
    );
    expect(find(fixture, "sessions-list-pinned-list")).toBeNull();

    click(fixture, "sessions-list-pinned-toggle");
    expect(find(fixture, "sessions-list-pinned-list")).not.toBeNull();
  });

  it("shows the no-pinned text when nothing is pinned", () => {
    const fixture = mount();
    expect(find(fixture, "sessions-list-pinned-empty")!.textContent).toContain("harness.sessionsList.pinned.empty");
  });

  it("hides itself while the archived-only filter is set", () => {
    const fixture = mount();
    fixture.componentInstance.store.handleSelectArchivedFilter("only");
    fixture.detectChanges();
    expect(find(fixture, "sessions-list-pinned-toggle")).toBeNull();
  });
});
