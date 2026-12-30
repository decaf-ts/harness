import { provideRouter, Router } from '@angular/router';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { EnvironmentInjector, input, signal, type WritableSignal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { By } from '@angular/platform-browser';
import { Subject, of } from 'rxjs';
import { vi } from 'vitest';
import { DcfRendererComponent, NgxMediaService } from '@decaf-ts/for-angular';
import { HARNESS_PAGE_UPDATES, HARNESS_WORKSPACE_PAGE } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessSettingsRowsComponent } from '@decaf-ts/harness-core/ui';
import type { HarnessSession, HarnessWorkspacePage } from '@decaf-ts/harness-core/ui/common';
import { boardColumn, boardView, createFakeHarnessApi, harnessTestProviders, normalizeText, taskView } from '@harness/testing/harness-ui-testing';
import { OrchestrationTeamModel } from '../../layout/OrchestrationBarModel';
import { DcfHarnessBoardOrchestrationService } from '../../services/orchestration.service';
import { registerOrchestrationView } from './views.registry';
import { DcfHarnessBoardViewsComponent } from './views.component';
import { HarnessBoardPage } from '../harness-board-page/harness-board-page.component';
import { orchestrationAddress } from '../../helpers/address';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

@Component({
  selector: 'test-team-line',
  standalone: true,
  imports: [DcfRendererComponent],
  template: '<ngx-decaf-renderer [model]="layout" />',
})
class TeamLineHostComponent {
  readonly layout = new OrchestrationTeamModel();
}

@Component({
  selector: 'test-orchestration-view',
  standalone: true,
  template: '<p data-testid="test-view">{{ workspaceId() }}|{{ sessionId() }}</p>',
})
class TestOrchestrationViewComponent {
  readonly workspaceId = input<string | null>(null);
  readonly sessionId = input<string | null>(null);
}

describe('DcfHarnessBoardViewsComponent', () => {
  let api: ReturnType<typeof createFakeHarnessApi>;
  let page: HarnessWorkspacePage;
  let pageSessions: WritableSignal<HarnessSession[]>;
  let pageActiveSession: WritableSignal<string | null>;
  let updateListeners: Array<() => void>;
  const mounted: ComponentFixture<unknown>[] = [];

  beforeEach(() => {
    api = createFakeHarnessApi();
    updateListeners = [];
    pageSessions = signal<HarnessSession[]>([]);
    pageActiveSession = signal<string | null>(null);
    page = {
      workspaces: signal([]),
      sessions: pageSessions,
      activeWorkspaceId: signal<string | null>('ws-42'),
      activeSessionId: pageActiveSession,
      draftSessionId: signal<string | null>(null),
      newSessionIsolationAvailable: signal(false),
      newSessionIsolate: signal(false),
      newSessionIsolating: signal(false),
      setNewSessionIsolate: () => undefined,
      refresh: async () => undefined,
      selectWorkspace: async () => undefined,
      newSession: async () => undefined,
    };
    TestBed.configureTestingModule({
      imports: [DcfHarnessBoardViewsComponent],
      providers: [
        provideRouter([{ path: 'orchestration/:workspaceId', component: DcfHarnessBoardViewsComponent }]),
        ...harnessTestProviders(api),
        { provide: HARNESS_WORKSPACE_PAGE, useValue: page },
        {
          provide: NgxMediaService,
          useValue: { isDarkModeSignal: () => false, toggleClass: () => undefined },
        },
        {
          provide: HARNESS_PAGE_UPDATES,
          useValue: {
            observe: (_name: string, _id: string, callback: () => void) => {
              updateListeners.push(callback);
              return () => {
                updateListeners = updateListeners.filter((entry) => entry !== callback);
              };
            },
          },
        },
      ],
    });
  });

  afterEach(() => {
    for (const fixture of mounted.splice(0)) fixture.destroy();
    TestBed.resetTestingModule();
  });

  async function mountAt(url: string) {
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(DcfHarnessBoardViewsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    mounted.push(fixture);
    return fixture;
  }

  it('reads the parts of an orchestration address', () => {
    expect(orchestrationAddress('/orchestration/ws-1?sessionId=s-1&task=t-1&view=board')).toEqual({
      workspaceId: 'ws-1',
      sessionId: 's-1',
      task: 't-1',
      view: 'board',
    });
    expect(orchestrationAddress('/home')).toEqual({
      workspaceId: null,
      sessionId: null,
      task: null,
      view: null,
    });
  });

  it('gives the workspace of the address to the board', async () => {
    api.board.mockReturnValue(of(boardView([])));
    const fixture = await mountAt('/orchestration/ws-42');

    const board = fixture.debugElement.query(By.directive(HarnessBoardPage)).componentInstance as HarnessBoardPage;
    expect(board.workspaceId()).toBe('ws-42');
    expect(board.selectedTaskId()).toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('[role="tab"]')).toHaveLength(2);
  });

  it('leads to the settings when there is no team', async () => {
    api.hierarchies.mockReturnValue(of([]));
    api.board.mockReturnValue(of(boardView([])));
    const fixture = await mountAt('/orchestration/ws-42');
    const root = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() =>
      expect(root.querySelector('[data-testid="orchestration-no-team"]')).not.toBeNull()
    );
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="orchestration-no-team"]')).not.toBeNull();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const button = root.querySelector('[data-testid="orchestration-create-team"] button') as HTMLButtonElement | null;
    expect(button, 'Create a team button').toBeTruthy();
    button!.click();
    expect(navigate).toHaveBeenCalledWith(['/settings/agents']);
  });

  it('says nothing about teams while they are read, or when they cannot be', async () => {
    const teams = new Subject<never[]>();
    api.hierarchies.mockReturnValue(teams.asObservable());
    api.board.mockReturnValue(of(boardView([])));
    const fixture = await mountAt('/orchestration/ws-42');
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-testid="orchestration-no-team"]')).toBeNull();

    teams.error({ status: 500 });
    await vi.waitFor(() => expect(api.hierarchies).toHaveBeenCalled());
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="orchestration-no-team"]')).toBeNull();
  });

  it('opens the card named by the address', async () => {
    const task = taskView({ id: 'task-9', title: 'Named card', status: 'todo' });
    api.board.mockReturnValue(of(boardView([boardColumn('todo', ['todo'], [task])])));
    const fixture = await mountAt('/orchestration/ws-42?task=task-9');

    const board = fixture.debugElement.query(By.directive(HarnessBoardPage)).componentInstance as HarnessBoardPage;
    expect(board.selectedTaskId()).toBe('task-9');
    expect(board.selectedId()).toBe('task-9');
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="board-drawer"]')).not.toBeNull();
  });

  it('counts what waits and goes from one to the next', async () => {
    const first = taskView({
      id: 'q-1',
      title: 'First question',
      status: 'in_review',
      waiting: { on: 'person', who: 'person', why: 'Which?', messageId: 'm-1' },
    });
    const second = taskView({
      id: 'q-2',
      title: 'Second question',
      status: 'in_review',
      waiting: { on: 'agent', who: 'person', why: 'Which?', messageId: 'm-2' },
    });
    api.board.mockReturnValue(
      of(
        boardView([
          boardColumn('in_review', ['in_review'], [first]),
          boardColumn('blocked', ['blocked'], [second]),
        ])
      )
    );
    const fixture = await mountAt('/orchestration/ws-42');
    const service = TestBed.inject(DcfHarnessBoardOrchestrationService);
    const router = TestBed.inject(Router);
    await vi.waitFor(() => expect(service.waitingTasks().length).toBe(2));
    expect(service.waitingText()).toContain('2');
    fixture.componentInstance.activeIndex.set(1);
    service.openNextWaiting();
    await vi.waitFor(() => expect(orchestrationAddress(router.url).task).toBe('q-1'));
    expect(fixture.componentInstance.activeIndex()).toBe(0);
    service.openNextWaiting();
    await vi.waitFor(() => expect(orchestrationAddress(router.url).task).toBe('q-2'));
  });

  it('counts all that waits for the person, questions first', async () => {
    const questionA = taskView({
      id: 'q-a',
      title: 'Question A',
      status: 'in_review',
      waiting: { on: 'person', who: 'person', why: 'Which?', messageId: 'm-a' },
    });
    const approval = taskView({
      id: 'approval',
      title: 'Approval',
      status: 'in_review',
      waiting: { on: 'person', who: 'person', why: 'Ready for approval' },
    });
    const blocked = taskView({
      id: 'blocked',
      title: 'Blocked',
      status: 'blocked',
      waiting: { on: 'external', who: 'person', why: 'Waiting for setup' },
    });
    const questionB = taskView({
      id: 'q-b',
      title: 'Question B',
      status: 'in_review',
      waiting: { on: 'person', who: 'person', why: 'Which?', messageId: 'm-b' },
    });
    api.board.mockReturnValue(
      of(
        boardView([
          boardColumn('todo', ['todo'], [approval, questionA]),
          boardColumn('blocked', ['blocked'], [blocked, questionB]),
        ])
      )
    );
    await mountAt('/orchestration/ws-42');
    const service = TestBed.inject(DcfHarnessBoardOrchestrationService);
    const router = TestBed.inject(Router);
    await vi.waitFor(() => expect(service.waitingTasks().length).toBe(4));
    expect(service.waitingTasks().map((task) => task.id)).toEqual([
      'q-a',
      'q-b',
      'approval',
      'blocked',
    ]);
    const seen: string[] = [];
    for (let click = 0; click < 4; click += 1) {
      service.openNextWaiting();
      const expected = ['q-a', 'q-b', 'approval', 'blocked'][click];
      await vi.waitFor(() => expect(orchestrationAddress(router.url).task).toBe(expected));
      seen.push(orchestrationAddress(router.url).task!);
    }
    expect(seen).toEqual(['q-a', 'q-b', 'approval', 'blocked']);
  });

  it('the line of the team has the model of the lead', async () => {
    pageActiveSession.set('lead-1');
    pageSessions.set([
      {
        sessionId: 'lead-1',
        title: 'Lead',
        orchestration: { teamId: 'team-1', worktrees: true },
      } as HarnessSession,
    ]);
    api.board.mockReturnValue(
      of({
        ...boardView([]),
        lead: {
          model: { provider: 'provider-a', model: 'gpt-5' },
          agentModel: { provider: 'mock', model: 'mock-model' },
        },
      })
    );
    await mountAt('/orchestration/ws-42?sessionId=lead-1');
    const service = TestBed.inject(DcfHarnessBoardOrchestrationService);
    await vi.waitFor(() => expect(service.lead()?.model?.model).toBe('gpt-5'));
    const line = TestBed.createComponent(TeamLineHostComponent);
    mounted.push(line);
    await vi.waitFor(async () => {
      line.detectChanges();
      await line.whenStable();
      expect(line.nativeElement.textContent).toContain('harness.board.drawer.modelDiffers');
    });
    expect(line.nativeElement.textContent).toContain('gpt-5');
    expect(line.nativeElement.textContent).toContain('mock-model');
  });

  it('shows a tab for a view of another plugin and keeps it in the address', async () => {
    pageSessions.set([
      {
        sessionId: 's-1',
        title: 'Lead',
        orchestration: { teamId: 'team-1', worktrees: true },
      } as HarnessSession,
    ]);
    api.board.mockReturnValue(of(boardView([])));
    const dispose = registerOrchestrationView({
      id: 'projects.test-graph',
      title: 'harness.projects.graph.view',
      order: 20,
      loadComponent: () => Promise.resolve(TestOrchestrationViewComponent),
      injector: TestBed.inject(EnvironmentInjector),
    });
    try {
      const fixture = await mountAt('/orchestration/ws-42?sessionId=s-1');
      const root = fixture.nativeElement as HTMLElement;
      const router = TestBed.inject(Router);
      await vi.waitFor(() => expect(root.querySelectorAll('[role="tab"]')).toHaveLength(3));
      expect(fixture.componentInstance.activeIndex()).toBe(0);

      (root.querySelectorAll<HTMLElement>('[role="tab"]')[1] as HTMLElement).click();
      await vi.waitFor(() => expect(orchestrationAddress(router.url).view).toBe('projects.test-graph'));
      expect(orchestrationAddress(router.url).sessionId).toBe('s-1');
      await vi.waitFor(() => expect(root.querySelector('[data-testid="test-view"]')).not.toBeNull());
      expect(normalizeText(root.querySelector('[data-testid="test-view"]')?.textContent)).toBe('ws-42|s-1');
      expect(fixture.componentInstance.activeIndex()).toBe(1);
    } finally {
      dispose();
    }
  });

  it('a view that is not there shows the board', async () => {
    api.board.mockReturnValue(of(boardView([])));
    const fixture = await mountAt('/orchestration/ws-42?view=missing-view');
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-testid="test-view"]')).toBeNull();
    expect(fixture.debugElement.query(By.directive(HarnessBoardPage))).not.toBeNull();
    expect(fixture.componentInstance.activeIndex()).toBe(0);
  });

  it('with no view of another plugin there are two tabs, the board first', async () => {
    api.board.mockReturnValue(of(boardView([])));
    const fixture = await mountAt('/orchestration/ws-42');
    const root = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => expect(root.querySelectorAll('[role="tab"]')).toHaveLength(2));
    expect(fixture.debugElement.query(By.directive(HarnessBoardPage))).not.toBeNull();
  });

  it('lists the archived ones and opens one', async () => {
    api.board.mockReturnValue(of(boardView([])));
    api.orchestrations.mockReturnValue(
      of({
        rows: [
          {
            sessionId: 's-done',
            title: 'Finished run',
            teamName: 'Team A',
            createdAt: Date.UTC(2026, 0, 2),
            archived: true,
            state: 'done',
            done: 2,
            total: 2,
            cost: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0, calls: 1, cost: 3.5, currency: 'USD', priceKnown: true },
          },
          {
            sessionId: 's-open',
            title: 'Open run',
            createdAt: Date.UTC(2026, 0, 1),
            archived: false,
            state: 'open',
            done: 0,
            total: 3,
          },
        ],
        total: 2,
      })
    );
    const fixture = await mountAt('/orchestration/ws-42?view=history');
    const root = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => expect(root.querySelector('[data-testid="board-history-s-done"]')).not.toBeNull());
    fixture.detectChanges();
    expect(api.orchestrations).toHaveBeenCalledWith('ws-42', 1, 60);
    const archived = root.querySelector('[data-testid="board-history-s-done"]')!;
    expect(archived.textContent).toContain('Finished run');
    expect(archived.textContent).toContain('Team A');
    expect(archived.textContent).toContain('harness.board.history.archived');
    expect(archived.textContent).toContain('harness.board.history.done');
    const open = root.querySelector('[data-testid="board-history-s-open"]')!;
    expect(open.textContent).toContain('harness.board.history.open');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const button = archived.querySelector('[data-testid="board-history-open-s-done"] button') as HTMLButtonElement;
    expect(button, 'Open button of the archived row').toBeTruthy();
    button.click();
    expect(navigate).toHaveBeenCalledWith(['/orchestration', 'ws-42'], { queryParams: { sessionId: 's-done' } });
  });

  it('the history has the parts of its map in order', async () => {
    api.board.mockReturnValue(of(boardView([])));
    api.orchestrations.mockReturnValue(
      of({
        rows: [
          { sessionId: 's-1', title: 'First run', teamName: 'Team A', createdAt: Date.UTC(2026, 0, 2), archived: false, state: 'waits', done: 1, total: 2 },
          { sessionId: 's-2', title: 'Second run', createdAt: Date.UTC(2026, 0, 1), archived: false, state: 'done', done: 1, total: 1 },
        ],
        total: 2,
      })
    );
    const fixture = await mountAt('/orchestration/ws-42?view=history');
    const root = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => expect(root.querySelector('[data-testid="board-history-s-2"]')).not.toBeNull());
    fixture.detectChanges();
    const parts = [...root.querySelectorAll('[data-testid="board-history-card"], [data-testid^="board-history-s-"]')].map(
      (element) => element.getAttribute('data-testid')
    );
    expect(parts).toEqual(['board-history-card', 'board-history-s-1', 'board-history-s-2']);
    const row = root.querySelector('[data-testid="board-history-s-1"]')!;
    const text = row.textContent ?? '';
    const done = text.indexOf('harness.board.history.done');
    const state = text.indexOf('harness.board.history.waits');
    const open = text.indexOf('harness.board.history.openPage');
    expect(done).toBeGreaterThanOrEqual(0);
    expect(state).toBeGreaterThan(done);
    expect(open).toBeGreaterThan(state);
  });

  it('the next page is asked once', async () => {
    api.board.mockReturnValue(of(boardView([])));
    const first = Array.from({ length: 60 }, (_, index) => ({
      sessionId: `s-${index}`,
      title: `Run ${index}`,
      createdAt: Date.UTC(2026, 0, 2) - index,
      archived: false,
      state: 'open' as const,
      done: 0,
      total: 1,
    }));
    const next = new Subject<{ rows: typeof first; total: number }>();
    api.orchestrations.mockReturnValueOnce(of({ rows: first, total: 65 })).mockReturnValueOnce(next.asObservable());
    const fixture = await mountAt('/orchestration/ws-42?view=history');
    const root = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => expect(root.querySelector('[data-testid="board-history-s-0"]')).not.toBeNull());
    fixture.detectChanges();
    const rows = fixture.debugElement.query(By.directive(DcfHarnessSettingsRowsComponent)).componentInstance as DcfHarnessSettingsRowsComponent;
    rows.showAll();
    fixture.detectChanges();
    await vi.waitFor(() => expect(api.orchestrations).toHaveBeenCalledTimes(2));
    expect(api.orchestrations).toHaveBeenLastCalledWith('ws-42', 2, 60);
    next.next({ rows: [{ ...first[0], sessionId: 's-60', title: 'Last run' }], total: 65 });
    next.complete();
    await vi.waitFor(() => expect(root.querySelector('[data-testid="board-history-s-60"]')).not.toBeNull());
    fixture.detectChanges();
    rows.moreEvent.emit();
    expect(api.orchestrations).toHaveBeenCalledTimes(2);
  });

  it('a board update while the next page is read does not leave it loading', async () => {
    api.board.mockReturnValue(of(boardView([])));
    const first = Array.from({ length: 60 }, (_, index) => ({
      sessionId: `s-${index}`,
      title: `Run ${index}`,
      createdAt: Date.UTC(2026, 0, 2) - index,
      archived: false,
      state: 'open' as const,
      done: 0,
      total: 1,
    }));
    const nextRow = { ...first[0], sessionId: 's-60', title: 'Last run' };
    const pending = new Subject<{ rows: typeof first; total: number }>();
    let pageTwoCalls = 0;
    api.orchestrations.mockImplementation((_workspace: string, page: number) => {
      if (page === 1) return of({ rows: first, total: 65 });
      pageTwoCalls += 1;
      return pageTwoCalls === 1 ? pending.asObservable() : of({ rows: [nextRow], total: 65 });
    });
    const fixture = await mountAt('/orchestration/ws-42?view=history');
    const root = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => expect(root.querySelector('[data-testid="board-history-s-0"]')).not.toBeNull());
    fixture.detectChanges();
    const rows = fixture.debugElement.query(By.directive(DcfHarnessSettingsRowsComponent)).componentInstance as DcfHarnessSettingsRowsComponent;
    rows.showAll();
    fixture.detectChanges();
    await vi.waitFor(() => expect(pageTwoCalls).toBe(1));
    for (const listener of [...updateListeners]) listener();
    pending.next({ rows: [nextRow], total: 65 });
    pending.complete();
    await vi.waitFor(() => expect(api.orchestrations).toHaveBeenCalledTimes(3));
    fixture.detectChanges();
    rows.moreEvent.emit();
    await vi.waitFor(() => expect(pageTwoCalls).toBe(2));
    expect(api.orchestrations).toHaveBeenLastCalledWith('ws-42', 2, 60);
  });

  it('dates and cost follow the interface language', async () => {
    api.board.mockReturnValue(of(boardView([])));
    const createdAt = Date.UTC(2026, 0, 2, 12);
    api.orchestrations.mockReturnValue(
      of({
        rows: [
          {
            sessionId: 's-lang',
            title: 'Language run',
            teamName: 'Team A',
            createdAt,
            archived: false,
            state: 'done',
            done: 1,
            total: 1,
            cost: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0, calls: 1, cost: 3.5, currency: 'USD', priceKnown: true },
          },
        ],
        total: 1,
      })
    );
    const defaultDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(createdAt));
    const language = defaultDate.startsWith('2 de') ? 'en-US' : 'pt-BR';
    const translate = TestBed.inject(TranslateService) as unknown as { currentLang?: string };
    translate.currentLang = language;
    const fixture = await mountAt('/orchestration/ws-42?view=history');
    const root = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => expect(root.querySelector('[data-testid="board-history-s-lang"]')).not.toBeNull());
    fixture.detectChanges();
    const text = (root.querySelector('[data-testid="board-history-s-lang"]')!.textContent ?? '').replace(/\s+/g, ' ');
    const date = new Intl.DateTimeFormat(language, { dateStyle: 'medium' }).format(new Date(createdAt));
    const cost = new Intl.NumberFormat(language, { style: 'currency', currency: 'USD' }).format(3.5).replace(/\s+/g, ' ');
    expect(text).toContain(date);
    expect(text).toContain(cost);
  });
});
