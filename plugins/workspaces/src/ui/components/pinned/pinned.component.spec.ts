/**
 * @module harness-workspaces/ui/components/pinned/pinned.component.spec
 * @description Coverage for {@link DcfHarnessWorkspacesPinnedComponent}: the Fixadas section with
 * its fold, the empty line and the pinned rows drawn by the row component.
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
import { deriveGroups } from "../list/harness-session-list.model";
import type { IHarnessSessionGroup, IHarnessSessionListSession } from "../list/harness-session-list.model";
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
});

@Component({
  imports: [DcfHarnessWorkspacesPinnedComponent],
  template: `@if (group(); as group) {
    <ngx-decaf-harness-workspaces-pinned
      [sessionGroup]="group"
      [rows]="group.orchestrationRows"
      titleKey="harness.sessionsList.section.orchestrations"
      [folded]="folded()"
      (toggleEvent)="handleToggle()"
      testId="sessions-list-orchestrations"
      [hideEmpty]="true"
    />
  }`,
})
class OrchestrationsHostComponent {
  readonly group = signal<IHarnessSessionGroup | null>(null);
  readonly folded = signal(false);
  toggles = 0;

  handleToggle(): void {
    this.toggles += 1;
    this.folded.update((folded) => !folded);
  }
}

describe("DcfHarnessWorkspacesPinnedComponent orchestrations section", () => {
  const groupWith = (sessions: IHarnessSessionListSession[]): IHarnessSessionGroup =>
    deriveGroups({ workspaces: [], workspaceId: "ws-1", sessions })[0];

  const mount = (group: IHarnessSessionGroup) => {
    TestBed.configureTestingModule({
      imports: [OrchestrationsHostComponent],
      providers: [
        DcfHarnessWorkspacesListStore,
        { provide: HarnessUiApi, useValue: createFakeHarnessApi() },
        { provide: TranslateService, useValue: translateStub() },
      ],
    });
    const fixture = TestBed.createComponent(OrchestrationsHostComponent);
    fixture.componentInstance.group.set(group);
    fixture.detectChanges();
    return fixture;
  };

  const find = (fixture: ReturnType<typeof mount>, testId: string): HTMLElement | null =>
    (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it("lists the orchestrations and folds", () => {
    const fixture = mount(
      groupWith([
        {
          sessionId: "orch-1",
          title: "Orchestration 1",
          workspaceId: "ws-1",
          createdAt: NOW,
          updatedAt: NOW,
          orchestration: { teamId: "team-1", worktrees: false },
        },
      ])
    );

    const toggle = find(fixture, "sessions-list-orchestrations-toggle")!;
    expect(toggle.querySelector("button")!.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.textContent).toContain("harness.sessionsList.section.orchestrations");
    const list = find(fixture, "sessions-list-orchestrations-list")!;
    expect(list.querySelector('[data-testid="sessions-list-session-orch-1"]')).not.toBeNull();

    toggle.querySelector("button")!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.toggles).toBe(1);
    expect(find(fixture, "sessions-list-orchestrations-toggle")!.querySelector("button")!.getAttribute("aria-expanded")).toBe(
      "false"
    );
    expect(find(fixture, "sessions-list-orchestrations-list")).toBeNull();

    find(fixture, "sessions-list-orchestrations-toggle")!.querySelector("button")!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.toggles).toBe(2);
    expect(find(fixture, "sessions-list-orchestrations-list")).not.toBeNull();
  });

  it("draws nothing when there is none", () => {
    const fixture = mount(
      groupWith([{ sessionId: "plain", title: "Plain", workspaceId: "ws-1", createdAt: NOW, updatedAt: NOW }])
    );
    expect((fixture.nativeElement as HTMLElement).querySelector("[data-testid]")).toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent?.trim()).toBe("");
  });
});
