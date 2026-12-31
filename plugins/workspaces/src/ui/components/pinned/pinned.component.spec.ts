/**
 * @module harness-workspaces/ui/components/pinned/pinned.component.spec
 * @description Coverage for {@link DcfHarnessWorkspacesPinnedComponent}: the Fixadas section with
 * its fold, the empty line and the pinned rows drawn by the row component.
 */
import { Component, computed, inject, output, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { TranslateService } from "@ngx-translate/core";
import { of, throwError } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HarnessError } from "@decaf-ts/harness/shared";
import { HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import {
  agentConversationRow,
  createHarnessApi,
  sessionSummary,
  workspaceView,
} from "@harness/testing/harness-fixtures";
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

@Component({
  imports: [DcfHarnessWorkspacesPinnedComponent],
  template: `@if (store.agents().length || store.agentsError() || group().agentRows.length) {
    <ngx-decaf-harness-workspaces-pinned
      [sessionGroup]="group()"
      [rows]="group().agentRows"
      titleKey="harness.sessionsList.section.agents"
      [folded]="store.foldedAgents()"
      (toggleEvent)="store.handleToggleAgents()"
      testId="sessions-list-agents"
      [agents]="true"
    />
  }`,
})
class AgentsHostComponent {
  readonly sessionSelected = output<{ sessionId: string; workspaceId?: string }>();
  readonly newSession = output<{ workspaceId?: string }>();
  readonly workspaceSelected = output<{ workspaceId?: string }>();
  readonly orchestrationClick = output<{ workspaceId: string }>();
  readonly refreshDone = output<void>();
  readonly sessionArchived = output<{ sessionId: string }>();
  readonly sessionUnarchived = output<{ sessionId: string }>();
  readonly selected: { sessionId: string; workspaceId?: string }[] = [];
  readonly store = inject(DcfHarnessWorkspacesListStore);
  readonly group = computed(() => this.store.scopedGroup() ?? ({ agentRows: [] } as unknown as IHarnessSessionGroup));

  constructor() {
    this.sessionSelected.subscribe((value) => this.selected.push(value));
    this.store.connect(
      {
        workspaceId: signal<string | null>("ws-1"),
        workspaceOptions: signal([]),
        activeSessionId: signal<string | null>(null),
        searchResultLimit: signal(50),
        showOrchestration: signal(false),
        headerActions: signal(true),
        uid: signal("dcf-harness-workspaces-agents-test"),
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

@Component({
  imports: [DcfHarnessWorkspacesPinnedComponent],
  template: `@if (group(); as group) {
    <ngx-decaf-harness-workspaces-pinned
      [sessionGroup]="group"
      [rows]="group.agentRows"
      titleKey="harness.sessionsList.section.agents"
      [folded]="false"
      testId="sessions-list-agents"
      [agents]="true"
    />
  }`,
})
class AgentsSwitchHostComponent {
  readonly group = signal<IHarnessSessionGroup | null>(null);
}

describe("DcfHarnessWorkspacesPinnedComponent agents section across workspaces", () => {
  const groupOf = (workspaceId: string): IHarnessSessionGroup =>
    deriveGroups({
      workspaces: [],
      workspaceId,
      sessions: Array.from({ length: 7 }, (_, index) => ({
        sessionId: `${workspaceId}-${index}`,
        title: `Agent ${index}`,
        workspaceId,
        createdAt: NOW,
        updatedAt: NOW - index * 1000,
        agentMain: true,
        agentProfileId: `a${index}`,
      })),
    })[0];

  it("cuts the rows again when the workspace changes", () => {
    TestBed.configureTestingModule({
      imports: [AgentsSwitchHostComponent],
      providers: [
        DcfHarnessWorkspacesListStore,
        { provide: HarnessUiApi, useValue: createFakeHarnessApi() },
        { provide: TranslateService, useValue: translateStub() },
      ],
    });
    const fixture = TestBed.createComponent(AgentsSwitchHostComponent);
    fixture.componentInstance.group.set(groupOf("ws-a"));
    fixture.detectChanges();
    const find = (testId: string): HTMLElement | null =>
      (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);
    const rowCount = (): number =>
      find("sessions-list-agents-list")!.querySelectorAll("ngx-decaf-harness-workspaces-row").length;
    expect(rowCount()).toBe(5);
    find("sessions-list-agents-more")!.querySelector("button")!.click();
    fixture.detectChanges();
    expect(rowCount()).toBe(7);

    fixture.componentInstance.group.set(groupOf("ws-b"));
    fixture.detectChanges();
    expect(rowCount()).toBe(5);
    expect(find("sessions-list-agents-more")).not.toBeNull();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });
});

describe("DcfHarnessWorkspacesPinnedComponent agents section", () => {
  let api: ReturnType<typeof createFakeHarnessApi>;

  const AGENTS = [
    agentConversationRow({ agentId: "a1", name: "Alpha", role: "Reviewer", state: "works", on: "Deploy" }),
    agentConversationRow({ agentId: "a2", name: "Beta", state: "rests" }),
  ];

  const AGENT_SESSIONS = [
    sessionSummary({
      sessionId: "agent-main-a1",
      title: "Alpha",
      workspaceId: "ws-1",
      updatedAt: NOW,
      agentMain: true,
      agentProfileId: "a1",
    }),
    sessionSummary({
      sessionId: "agent-main-a2",
      title: "Beta",
      workspaceId: "ws-1",
      updatedAt: NOW - 60_000,
      agentMain: true,
      agentProfileId: "a2",
    }),
  ];

  const mount = async () => {
    TestBed.configureTestingModule({
      imports: [AgentsHostComponent],
      providers: [
        DcfHarnessWorkspacesListStore,
        { provide: HarnessUiApi, useValue: api },
        { provide: TranslateService, useValue: translateStub() },
      ],
    });
    const fixture = TestBed.createComponent(AgentsHostComponent);
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();
    return fixture;
  };

  const find = (fixture: Awaited<ReturnType<typeof mount>>, testId: string): HTMLElement | null =>
    (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);

  const rowCount = (fixture: Awaited<ReturnType<typeof mount>>): number =>
    find(fixture, "sessions-list-agents-list")!.querySelectorAll("ngx-decaf-harness-workspaces-row").length;

  beforeEach(() => {
    api = createFakeHarnessApi({
      workspaces: vi.fn(() => of(WORKSPACES)),
      sessions: vi.fn(() => of(AGENT_SESSIONS)),
      agentConversations: vi.fn(() => of(AGENTS)),
      openAgentConversation: vi.fn(() =>
        of(sessionSummary({ sessionId: "agent-main-a1", workspaceId: "ws-1", agentMain: true, agentProfileId: "a1" }))
      ),
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it("chooses an agent and opens its conversation", async () => {
    const fixture = await mount();
    expect(find(fixture, "sessions-list-agents-toggle")!.textContent).toContain(
      "harness.sessionsList.section.agents"
    );
    expect(find(fixture, "sessions-list-session-agent-main-a1")).not.toBeNull();

    find(fixture, "sessions-list-agents-add")!.querySelector("button")!.click();
    fixture.detectChanges();
    const row = find(fixture, "sessions-list-agents-menu-a1");
    expect(row, "missing agent menu row").not.toBeNull();
    row!.click();
    fixture.detectChanges();

    expect(api.openAgentConversation).toHaveBeenCalledWith({ agentId: "a1", workspaceId: "ws-1" });
    expect(fixture.componentInstance.selected).toEqual([{ sessionId: "agent-main-a1", workspaceId: "ws-1" }]);
  });

  it("makes an empty room", async () => {
    const fixture = await mount();
    find(fixture, "sessions-list-agents-add")!.querySelector("button")!.click();
    fixture.detectChanges();
    const newRoom = find(fixture, "sessions-list-agents-menu-new-room");
    expect(newRoom, "missing new room row").not.toBeNull();
    expect(newRoom!.textContent).toContain("harness.sessionsList.room.new");
    expect(find(fixture, "sessions-list-agents-menu-a1")).not.toBeNull();
    expect(newRoom!.parentElement!.nextElementSibling?.getAttribute("role")).toBe("separator");
    newRoom!.click();
    fixture.detectChanges();

    expect(api.createRoom).toHaveBeenCalledWith({ workspaceId: "ws-1" });
    expect(fixture.componentInstance.selected).toEqual([{ sessionId: "room-1", workspaceId: "ws-1" }]);
  });

  it("shows five and then the rest", async () => {
    const many = Array.from({ length: 7 }, (_, index) =>
      sessionSummary({
        sessionId: `agent-main-${index + 1}`,
        title: `Agent ${index + 1}`,
        workspaceId: "ws-1",
        updatedAt: NOW - index * 60_000,
        agentMain: true,
        agentProfileId: `a${index + 1}`,
      })
    );
    api.workspaces = vi.fn(() =>
      of([workspaceView({ workspaceId: "ws-1", title: "Angular", sessionIds: many.map((s) => s.sessionId) })])
    );
    api.sessions = vi.fn(() => of(many));
    api.agentConversations = vi.fn(() =>
      of(many.map((s, index) => agentConversationRow({ agentId: `a${index + 1}`, name: s.title })))
    );
    const fixture = await mount();

    expect(rowCount(fixture)).toBe(5);
    expect(find(fixture, "sessions-list-agents-more")).not.toBeNull();

    find(fixture, "sessions-list-agents-more")!.querySelector("button")!.click();
    fixture.detectChanges();

    expect(rowCount(fixture)).toBe(7);
    expect(find(fixture, "sessions-list-agents-more")).toBeNull();
    expect(fixture.componentInstance.store.rowFocus()).toEqual({ sessionId: "agent-main-5", nextSessionId: null });
  });

  it("a failure keeps the rows and offers to try again", async () => {
    const fixture = await mount();
    expect(rowCount(fixture)).toBe(2);

    (api.agentConversations as ReturnType<typeof vi.fn>).mockReturnValueOnce(
      throwError(() => new HarnessError("agents unavailable", "AgentError", 500))
    );
    fixture.componentInstance.store.loadAgents();
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();

    expect(rowCount(fixture)).toBe(2);
    const alert = find(fixture, "sessions-list-agents-error");
    expect(alert).not.toBeNull();
    expect(alert!.textContent).toContain("agents unavailable");

    (alert!.querySelector("button") ?? alert!.querySelector('[role="button"]'))!.click();
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();

    expect(find(fixture, "sessions-list-agents-error")).toBeNull();
    expect(rowCount(fixture)).toBe(2);
  });

  it("a wide agent asks before it opens, and Cancel opens nothing", async () => {
    api.approvalAccess = vi.fn(() => of({ secret: "pin", pinLength: 6 }));
    api.openAgentConversation = vi.fn(() =>
      throwError(() => new HarnessError("approval is required", "ApprovalRequiredError", 401))
    );
    const fixture = await mount();

    fixture.componentInstance.store.talkTo("a1");
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();

    expect(api.openAgentConversation).toHaveBeenCalledTimes(1);
    expect(find(fixture, "sessions-list-agents-approval")).not.toBeNull();

    find(fixture, "sessions-list-agents-approval-cancel")!.click();
    fixture.detectChanges();

    expect(find(fixture, "sessions-list-agents-approval")).toBeNull();
    expect(api.openAgentConversation).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.selected).toEqual([]);
  });

  it("with no agent there is no section", async () => {
    api.agentConversations = vi.fn(() => of([]));
    api.sessions = vi.fn(() => of([]));
    const fixture = await mount();
    expect(find(fixture, "sessions-list-agents")).toBeNull();
  });
});
