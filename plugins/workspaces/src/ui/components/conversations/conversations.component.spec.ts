/**
 * @module harness-workspaces/ui/components/conversations/conversations.component.spec
 * @description Coverage for {@link DcfHarnessWorkspacesConversationsComponent}: the Sessões section
 * of one workspace (rows, 5-row overflow, fold, empty line) and the rows of one group in
 * all-workspaces mode (rows, overflow, empty line), with each row drawn by the row component.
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
import { DcfHarnessWorkspacesConversationsComponent } from "./conversations.component";

function createFakeHarnessApi(overrides: Partial<Record<HarnessApiMethod, ReturnType<typeof vi.fn>>> = {}) {
  const base = createHarnessApi<ReturnType<typeof vi.fn>>((implementation) => vi.fn(implementation));
  for (const [method, override] of Object.entries(overrides)) {
    if (override) (base as unknown as Record<string, unknown>)[method] = override;
  }
  return base;
}

function translateStub(): Record<string, unknown> {
  return {
    instant: vi.fn((key: string, params?: Record<string, unknown>) => {
      if (!params) return key;
      const rendered = Object.keys(params)
        .sort()
        .map((name) => `${name}=${String(params[name])}`)
        .join(" ");
      return rendered ? `${key} ${rendered}` : key;
    }),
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
const MINUTE = 60_000;

const many = (workspaceId: string) =>
  Array.from({ length: workspaceId === "ws-many" ? 7 : 0 }, (_, index) =>
    sessionSummary({
      sessionId: `m${index}`,
      title: `Session ${index}`,
      workspaceId,
      updatedAt: NOW - index * MINUTE,
    })
  );

@Component({
  imports: [DcfHarnessWorkspacesConversationsComponent],
  template: `@for (group of groups(); track group.workspaceId) {
    <ngx-decaf-harness-workspaces-conversations [sessionGroup]="group" />
  }`,
})
class ConversationsHostComponent {
  readonly workspaceId = signal<string | null>("ws-many");
  readonly sessionSelected = output<{ sessionId: string; workspaceId?: string }>();
  readonly newSession = output<{ workspaceId?: string }>();
  readonly workspaceSelected = output<{ workspaceId?: string }>();
  readonly orchestrationClick = output<{ workspaceId: string }>();
  readonly refreshDone = output<void>();
  readonly sessionArchived = output<{ sessionId: string }>();
  readonly sessionUnarchived = output<{ sessionId: string }>();
  readonly store = inject(DcfHarnessWorkspacesListStore);
  readonly groups = computed(() => {
    if (!this.store.scoped()) return this.store.groups();
    const scoped = this.store.scopedGroup();
    return scoped ? [scoped] : [];
  });

  constructor() {
    this.store.connect(
      {
        workspaceId: this.workspaceId,
        workspaceOptions: signal([]),
        activeSessionId: signal<string | null>(null),
        searchResultLimit: signal(50),
        showOrchestration: signal(false),
        headerActions: signal(true),
        uid: signal("dcf-harness-workspaces-conversations-test"),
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

describe("DcfHarnessWorkspacesConversationsComponent", () => {
  let api: ReturnType<typeof createFakeHarnessApi>;

  const mount = () => {
    TestBed.configureTestingModule({
      imports: [ConversationsHostComponent],
      providers: [
        DcfHarnessWorkspacesListStore,
        { provide: HarnessUiApi, useValue: api },
        { provide: TranslateService, useValue: translateStub() },
      ],
    });
    const fixture = TestBed.createComponent(ConversationsHostComponent);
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

  const rowsOf = (fixture: ReturnType<typeof mount>, containerTestId: string): HTMLElement[] =>
    Array.from(find(fixture, containerTestId)!.querySelectorAll<HTMLElement>('[role="listitem"]'));

  beforeEach(() => {
    const rows = many("ws-many");
    api = createFakeHarnessApi({
      workspaces: vi.fn(() =>
        of([
          workspaceView({
            workspaceId: "ws-many",
            title: "Many",
            sessionIds: rows.map((row) => row.sessionId),
          }),
          workspaceView({ workspaceId: "ws-empty", title: "Empty", sessionIds: [] }),
        ])
      ),
      sessions: vi.fn(() => of(rows)),
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it("in one workspace draws the Sessões section, folds it and toggles the 5-row overflow", () => {
    const fixture = mount();
    expect(rowsOf(fixture, "sessions-list-sessions")).toHaveLength(5);
    const overflow = find(fixture, "sessions-list-overflow")!;
    expect(overflow.textContent).toContain("harness.sessionsList.sessions.expand");
    expect(overflow.textContent).toContain("n=2");

    click(fixture, "sessions-list-overflow");
    expect(rowsOf(fixture, "sessions-list-sessions")).toHaveLength(7);
    expect(find(fixture, "sessions-list-overflow")!.textContent).toContain("harness.sessionsList.sessions.collapse");

    click(fixture, "sessions-list-sessions-toggle");
    expect(find(fixture, "sessions-list-sessions-toggle")!.querySelector("button")!.getAttribute("aria-expanded")).toBe(
      "false"
    );
    expect(find(fixture, "sessions-list-sessions")).toBeNull();

    click(fixture, "sessions-list-sessions-toggle");
    expect(rowsOf(fixture, "sessions-list-sessions")).toHaveLength(7);
  });

  it("in one workspace shows the empty line when the scope has no sessions", () => {
    const fixture = mount();
    fixture.componentInstance.workspaceId.set("ws-empty");
    fixture.detectChanges();
    expect(find(fixture, "sessions-list-sessions-empty")!.textContent).toContain(
      "harness.sessionsList.sessions.empty"
    );
  });

  it("in all workspaces draws the rows of a group with its overflow and the empty line of another", () => {
    const fixture = mount();
    fixture.componentInstance.workspaceId.set(null);
    fixture.detectChanges();

    expect(find(fixture, "sessions-list-sessions-toggle")).toBeNull();
    expect(rowsOf(fixture, "sessions-list-group-rows-ws-many")).toHaveLength(5);
    const overflow = find(fixture, "sessions-list-group-overflow-ws-many")!;
    expect(overflow.textContent).toContain("harness.sessionsList.sessions.expand");
    click(fixture, "sessions-list-group-overflow-ws-many");
    expect(rowsOf(fixture, "sessions-list-group-rows-ws-many")).toHaveLength(7);
    expect(find(fixture, "sessions-list-group-empty-ws-empty")!.textContent).toContain(
      "harness.sessionsList.sessions.empty"
    );
  });
});
