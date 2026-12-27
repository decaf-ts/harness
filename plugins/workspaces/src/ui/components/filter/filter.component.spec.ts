/**
 * @module harness-workspaces/ui/components/filter/filter.component.spec
 * @description Coverage for {@link DcfHarnessWorkspacesFilterComponent}: the view options menu of
 * archived rows, the search toggle and the search box (filtering, clearing, Escape), and the
 * `showSearch` input.
 */
import { Component, inject, output, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { TranslateService } from "@ngx-translate/core";
import { of } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import { createHarnessApi, sessionSummary, workspaceView } from "@harness/testing/harness-fixtures";
import type { HarnessApiMethod } from "@harness/testing/harness-fixtures";
import { DcfHarnessWorkspacesListStore } from "../../services/session-list.store";
import { DcfHarnessWorkspacesFilterComponent } from "./filter.component";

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
  imports: [DcfHarnessWorkspacesFilterComponent],
  template: `
    <ngx-decaf-harness-workspaces-filter [showSearch]="showSearch()" (toggleSearch)="toggle()" />
    @if (store.searchExpanded()) {
      <ngx-decaf-harness-workspaces-filter part="box" />
    }
  `,
})
class FilterHostComponent {
  readonly showSearch = signal(true);
  readonly sessionSelected = output<{ sessionId: string; workspaceId?: string }>();
  readonly newSession = output<{ workspaceId?: string }>();
  readonly workspaceSelected = output<{ workspaceId?: string }>();
  readonly orchestrationClick = output<{ workspaceId: string }>();
  readonly refreshDone = output<void>();
  readonly sessionArchived = output<{ sessionId: string }>();
  readonly sessionUnarchived = output<{ sessionId: string }>();
  readonly store = inject(DcfHarnessWorkspacesListStore);

  /** The host opens or collapses the box, as the list does. */
  toggle(): void {
    if (this.store.searchExpanded()) this.store.closeSearch();
    else this.store.searchExpanded.set(true);
  }

  constructor() {
    this.store.connect(
      {
        workspaceId: signal<string | null>("ws-1"),
        workspaceOptions: signal([]),
        activeSessionId: signal<string | null>(null),
        searchResultLimit: signal(50),
        showOrchestration: signal(false),
        headerActions: signal(true),
        uid: signal("dcf-harness-workspaces-filter-test"),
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

describe("DcfHarnessWorkspacesFilterComponent", () => {
  let api: ReturnType<typeof createFakeHarnessApi>;

  const mount = () => {
    TestBed.configureTestingModule({
      imports: [FilterHostComponent],
      providers: [
        DcfHarnessWorkspacesListStore,
        { provide: HarnessUiApi, useValue: api },
        { provide: TranslateService, useValue: translateStub() },
      ],
    });
    const fixture = TestBed.createComponent(FilterHostComponent);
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

  it("picks the archived-row visibility from the view options menu and closes it", () => {
    const fixture = mount();
    const trigger = clickable(fixture, "sessions-list-view-options");
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    click(fixture, "sessions-list-view-options");
    expect(find(fixture, "sessions-list-view-menu")).not.toBeNull();
    click(fixture, "sessions-list-archived-filter-only");
    expect(fixture.componentInstance.store.archivedFilter()).toBe("only");
    expect(find(fixture, "sessions-list-view-menu")).toBeNull();
  });

  it("toggles the search box, filters rows, clears it and collapses it on Escape", () => {
    const fixture = mount();
    expect(find(fixture, "sessions-list-search-input")).toBeNull();
    click(fixture, "sessions-list-search");
    expect(clickable(fixture, "sessions-list-search").getAttribute("aria-expanded")).toBe("true");

    const box = find(fixture, "sessions-list-search-box")!;
    const input = box.querySelector("input")!;
    input.value = "deploy";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.store.query()).toBe("deploy");
    expect(fixture.componentInstance.store.searchResults().results.map((row) => row.sessionId)).toEqual([
      "s1",
      "s2",
    ]);

    click(fixture, "sessions-list-search-clear");
    expect(fixture.componentInstance.store.queryInput()).toBe("");
    expect(fixture.componentInstance.store.query()).toBe("");

    input.value = "deploy";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    fixture.detectChanges();
    expect(find(fixture, "sessions-list-search-input")).toBeNull();
    expect(clickable(fixture, "sessions-list-search").getAttribute("aria-expanded")).toBe("false");
    expect(fixture.componentInstance.store.query()).toBe("");
  });

  it("hides the search toggle when showSearch is false, keeping the view options", () => {
    const fixture = mount();
    fixture.componentInstance.showSearch.set(false);
    fixture.detectChanges();
    expect(find(fixture, "sessions-list-search")).toBeNull();
    expect(find(fixture, "sessions-list-view-options")).not.toBeNull();
  });

  function clickable(fixture: ReturnType<typeof mount>, testId: string): HTMLButtonElement {
    const host = find(fixture, testId);
    expect(host, `missing ${testId}`).not.toBeNull();
    return (host!.matches("button") ? host : host!.querySelector("button")) as HTMLButtonElement;
  }
});
