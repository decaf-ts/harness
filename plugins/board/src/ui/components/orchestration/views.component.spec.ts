import { provideRouter, Router } from '@angular/router';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { EnvironmentInjector, input, signal, type WritableSignal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { Subject, of } from 'rxjs';
import { vi } from 'vitest';
import { DcfRendererComponent, NgxMediaService } from '@decaf-ts/for-angular';
import { HARNESS_PAGE_UPDATES, HARNESS_WORKSPACE_PAGE } from '@decaf-ts/harness-core/ui/common';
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
  const mounted: ComponentFixture<unknown>[] = [];

  beforeEach(() => {
    api = createFakeHarnessApi();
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
          useValue: { observe: () => () => undefined },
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
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="tablist"]')).toBeNull();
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
      await vi.waitFor(() => expect(root.querySelectorAll('[role="tab"]')).toHaveLength(2));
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

  it('with only the board there is no strip of tabs', async () => {
    api.board.mockReturnValue(of(boardView([])));
    const fixture = await mountAt('/orchestration/ws-42');
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[role="tablist"]')).toBeNull();
    expect(fixture.debugElement.query(By.directive(HarnessBoardPage))).not.toBeNull();
  });
});
