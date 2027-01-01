import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, ElementRef, EnvironmentInjector, input, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import type { Mock } from 'vitest';
import { ActivatedRoute, Router, convertToParamMap, type ParamMap } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';

import { AngularEngineKeys, NgxMediaService } from '@decaf-ts/for-angular';
import { Logging } from '@decaf-ts/logging';
import { panel } from '@decaf-ts/ui-decorators/plugin';
import { registerPanelSlots, registerPluginPanels } from '@decaf-ts/harness-core/ui/shell';
import { HARNESS_PAGE_UPDATES, setActivePlugins } from '@decaf-ts/harness-core/ui/common';
import type { HarnessPageUpdates } from '@decaf-ts/harness-core/ui/common';
import { BOARD_UPDATES } from '@decaf-ts/harness/shared';
import { HarnessBoardPage } from './harness-board-page.component';
import type { BoardQuery, BoardView, ChecksView, TaskEvidence, TaskMessageView, TaskPullRequestView, TaskView } from '@decaf-ts/harness-core/ui/common';
import type { HarnessCostRow } from '@decaf-ts/harness-core/ui/common';
import { agentProfileView, boardColumn, boardSourceConfig, boardSourceSettingsView, boardView, taskRouteView, taskView, workflowRunView, workflowView } from '@harness/testing/harness-fixtures';
import {
  buttonByText,
  createFakeHarnessApi,
  expectNoAxeViolations,
  harnessRoot,
  harnessTestProviders,
  mountHarness,
  normalizeText,
} from '@harness/testing/harness-ui-testing';
import { HARNESS_BOARD_CONFIRM, HARNESS_BOARD_PR_FINISH } from '../../helpers/confirm';
import { BOARD_SLOTS } from '../../slots';
import pluginEn from '../../i18n/en.json';
import pluginPt from '../../i18n/pt.json';
import { harnessBoardPageTheme } from './theme';


@Component({
  selector: 'test-task-conversation',
  standalone: true,
  template: `<p data-testid="test-conversation-session">{{ sessionId() }}</p>`,
})
class TestTaskConversationComponent {
  readonly sessionId = input<string | undefined>(undefined);
}

@panel({
  id: 'test.conversation',
  pluginId: 'agents',
  slot: 'orchestration.conversation',
  title: 'test',
  order: 1,
  component: 'TestTaskConversationComponent',
})
class TestTaskConversationPanel {
  static readonly components = { TestTaskConversationComponent: async () => TestTaskConversationComponent };
}

@Component({
  selector: 'test-toolbar-button',
  standalone: true,
  template: `<span data-testid="test-toolbar-button">{{ projectId() ?? '' }}|{{ workspaceId() ?? '' }}|{{ sessionId() ?? '' }}</span>`,
})
class TestToolbarButtonComponent {
  readonly projectId = input<string | null | undefined>(undefined);
  readonly workspaceId = input<string | null | undefined>(undefined);
  readonly sessionId = input<string | null | undefined>(undefined);
}

@Component({
  selector: 'test-toolbar-second',
  standalone: true,
  template: `<span data-testid="test-toolbar-second">second</span>`,
})
class TestToolbarSecondComponent {
  readonly projectId = input<string | null | undefined>(undefined);
  readonly workspaceId = input<string | null | undefined>(undefined);
  readonly sessionId = input<string | null | undefined>(undefined);
}

@Component({
  selector: 'test-toolbar-third',
  standalone: true,
  template: `<span data-testid="test-toolbar-third">third</span>`,
})
class TestToolbarThirdComponent {
  readonly projectId = input<string | null | undefined>(undefined);
  readonly workspaceId = input<string | null | undefined>(undefined);
  readonly sessionId = input<string | null | undefined>(undefined);
}

@Component({
  selector: 'test-toolbar-fourth',
  standalone: true,
  template: `<span data-testid="test-toolbar-fourth">fourth {{ sessionId() ?? '' }}</span>`,
})
class TestToolbarFourthComponent {
  readonly projectId = input<string | null | undefined>(undefined);
  readonly workspaceId = input<string | null | undefined>(undefined);
  readonly sessionId = input<string | null | undefined>(undefined);
}

@Component({
  selector: 'test-toolbar-partial',
  standalone: true,
  template: `<span data-testid="test-toolbar-partial">{{ projectId() ?? '' }}</span>`,
})
class TestToolbarPartialComponent {
  readonly projectId = input<string | null | undefined>(undefined);
}

@Component({
  selector: 'test-toolbar-throw',
  standalone: true,
  template: `<span data-testid="test-toolbar-throw">broken</span>`,
})
class TestToolbarThrowComponent {
  constructor() {
    throw new Error('The button cannot be made');
  }
}

@panel({
  id: 'test.toolbar',
  pluginId: 'test',
  slot: 'board.toolbar',
  title: 'test.toolbar',
  order: 1,
  component: 'TestToolbarButtonComponent',
  props: {
    hostInputs: ['projectId', 'workspaceId', 'sessionId'],
    menu: { title: 'test.toolbar.menu' },
  },
})
class TestToolbarPanel {
  static readonly components = { TestToolbarButtonComponent: async () => TestToolbarButtonComponent };
}

@panel({
  id: 'test.toolbar.2',
  pluginId: 'test',
  slot: 'board.toolbar',
  title: 'test.toolbar.2',
  order: 2,
  component: 'TestToolbarSecondComponent',
})
class TestToolbarSecondPanel {
  static readonly components = { TestToolbarSecondComponent: async () => TestToolbarSecondComponent };
}

@panel({
  id: 'test.toolbar.3',
  pluginId: 'test',
  slot: 'board.toolbar',
  title: 'test.toolbar.3',
  order: 3,
  component: 'TestToolbarThirdComponent',
})
class TestToolbarThirdPanel {
  static readonly components = { TestToolbarThirdComponent: async () => TestToolbarThirdComponent };
}

@panel({
  id: 'test.toolbar.4',
  pluginId: 'test',
  slot: 'board.toolbar',
  title: 'test.toolbar.4',
  order: 4,
  component: 'TestToolbarFourthComponent',
  props: { menu: { title: 'test.toolbar.4.menu' } },
})
class TestToolbarFourthPanel {
  static readonly components = { TestToolbarFourthComponent: async () => TestToolbarFourthComponent };
}

@panel({
  id: 'test.toolbar.bad',
  pluginId: 'test',
  slot: 'board.toolbar',
  title: 'test.toolbar.bad',
  order: 9,
  component: 'TestToolbarThrowComponent',
})
class TestToolbarThrowPanel {
  static readonly components = { TestToolbarThrowComponent: async () => TestToolbarThrowComponent };
}

@panel({
  id: 'test.toolbar.partial',
  pluginId: 'test',
  slot: 'board.toolbar',
  title: 'test.toolbar.partial',
  order: 8,
  component: 'TestToolbarPartialComponent',
})
class TestToolbarPartialPanel {
  static readonly components = { TestToolbarPartialComponent: async () => TestToolbarPartialComponent };
}

function runTask(status: TaskView['status']): TaskView {
  return taskView({ id: 't1', title: 'Ship the board', status });
}

function viewFor(task: TaskView) {
  return boardView([boardColumn(task.status, [task.status], [task])]);
}

function expectSlotRendered(fixture: ComponentFixture<HarnessBoardPage>, classes: string): void {
  const tokens = classes.split(/\s+/).filter(Boolean);
  const rendered = Array.from(harnessRoot(fixture).querySelectorAll<HTMLElement>('*')).find((candidate) =>
    tokens.every((token) => candidate.classList.contains(token))
  );
  expect(rendered, `theme slot classes: ${classes}`).toBeTruthy();
}

/** Palette colour tokens of a class string, any variant chain included. */
function colourTokens(classes: string): string[] {
  return classes
    .split(/\s+/)
    .filter((token) => /(?:^|:)(?:bg|text|border|ring)-(?:gray|white|black|primary|success|warning|error|secondary)/.test(token));
}

/**
 * Asserts a keyed tone replaces the neutral base instead of stacking over it: the element must
 * not carry any base colour utility the tone does not declare itself. Equal specificity means
 * the compiled Tailwind order would otherwise decide, and the neutral base wins.
 */
function expectToneExclusive(
  fixture: ComponentFixture<HarnessBoardPage>,
  tone: string,
  base: string
): void {
  const toneTokens = tone.split(/\s+/).filter(Boolean);
  const element = Array.from(harnessRoot(fixture).querySelectorAll<HTMLElement>('*')).find((candidate) =>
    toneTokens.every((token) => candidate.classList.contains(token))
  );
  expect(element, `tone element: ${tone}`).toBeTruthy();
  const inherited = colourTokens(base).filter((token) => !toneTokens.includes(token));
  for (const token of inherited) {
    expect(element!.classList.contains(token), `tone carries the base colour '${token}'`).toBe(false);
  }
}

const COST_ROWS: HarnessCostRow[] = [
  {
    provider: 'mock',
    model: 'mock-model',
    inputTokens: 1200,
    outputTokens: 300,
    totalCost: 1.25,
    currency: 'USD',
    taskId: 'task-run',
    createdAt: 1700000000000,
  },
];

function richBoardView(): BoardView {
  const done = taskView({
    id: 'task-done',
    title: 'Done task',
    status: 'done',
    priority: 'high',
    source: 'jira',
    externalId: 'SAA-1',
    projectId: 'project-ops',
    labels: ['qa', 'ui'],
  });
  const run = taskView({
    id: 'task-run',
    title: 'Running task',
    status: 'in_progress',
    priority: 'critical',
    source: 'github',
    parentId: 'task-parent',
    agentProfileId: 'agent-1',
    branch: 'feature/board',
    subtasks: { done: 1, total: 2 },
  });
  const childDone = taskView({ id: 'task-child-done', title: 'Child done', status: 'done', parentId: 'task-run' });
  const childRun = taskView({
    id: 'task-child-run',
    title: 'Child running',
    status: 'in_progress',
    parentId: 'task-run',
  });
  const childTodo = taskView({ id: 'task-child-todo', title: 'Child todo', status: 'todo', parentId: 'task-run' });
  return {
    ...boardView(
      [
        boardColumn('done', ['done'], [done, childDone]),
        boardColumn('in_progress', ['in_progress'], [run, childRun, childTodo]),
        boardColumn('blocked', ['blocked'], [taskView({ id: 'task-blocked', title: 'Blocked task', status: 'blocked' })]),
        boardColumn('in_review', ['in_review'], [taskView({ id: 'task-review', title: 'Review task', status: 'in_review' })]),
        boardColumn('todo', ['todo'], [taskView({ id: 'task-todo', title: 'Todo task', status: 'todo' })]),
      ],
      [
        { id: 'local', title: 'Harness board', provider: 'local' },
        { id: 'jira-1', title: 'Jira', provider: 'jira' },
      ]
    ),
    labels: ['qa', 'ui'],
    costToday: { amounts: [{ amount: 1, currency: 'USD' }], priceKnown: true },
  };
}

let mediaDark: WritableSignal<boolean>;

function mediaProvider(): { provide: unknown; useValue: unknown } {
  mediaDark = signal(false);
  return {
    provide: NgxMediaService,
    useValue: {
      isDarkModeSignal: mediaDark,
      toggleClass: (host: ElementRef<HTMLElement> | [ElementRef<HTMLElement>], name: string, enabled: boolean) =>
        [host].flat().forEach((ref) => ref.nativeElement.classList.toggle(name, enabled)),
    },
  };
}

describe('HarnessBoardPage', () => {
  let api: ReturnType<typeof createFakeHarnessApi>;
  let updates: HarnessPageUpdates;
  let boardChanged: () => void;
  let stopObserving: Mock;
  let confirmBoard: Mock;
  let confirmPullRequestFinish: Mock;

  beforeEach(() => {
    api = createFakeHarnessApi();
    confirmBoard = vi.fn(async () => false);
    confirmPullRequestFinish = vi.fn(async () => false);
    stopObserving = vi.fn();
    updates = {
      observe: vi.fn((_name: string, _id: string, changed: (data?: unknown) => void) => {
        boardChanged = () => changed();
        return stopObserving;
      }),
    } as unknown as HarnessPageUpdates;
    TestBed.configureTestingModule({
      imports: [HarnessBoardPage],
      providers: [
        ...harnessTestProviders(api),
        mediaProvider(),
        { provide: HARNESS_PAGE_UPDATES, useValue: updates },
        { provide: HARNESS_BOARD_CONFIRM, useValue: confirmBoard },
        { provide: HARNESS_BOARD_PR_FINISH, useValue: confirmPullRequestFinish },
      ],
    });
  });

  afterEach(() => {
    setActivePlugins(null);
    TestBed.resetTestingModule();
  });

  function mount(inputs: Record<string, unknown> = {}): ComponentFixture<HarnessBoardPage> {
    const fixture = mountHarness(HarnessBoardPage, inputs);
    // Second pass: the impure translate pipe feeds kanban inputs whose rendered
    // state settles only after the child's own change detection.
    fixture.detectChanges();
    return fixture;
  }

  function mountRich(): ComponentFixture<HarnessBoardPage> {
    api.board.mockReturnValue(of(richBoardView()));
    api.agents.mockReturnValue(of([agentProfileView({ id: 'agent-1', name: 'Routing Reviewer' })]));
    api.aiCostRows.mockReturnValue(of(COST_ROWS));
    const fixture = mount({ projectId: 'project-ops' });
    fixture.componentInstance.selectedId.set('task-run');
    fixture.detectChanges();
    // Written after the selection-sync effect so the drawer feedback survives.
    fixture.componentInstance.busy.set(true);
    fixture.componentInstance.actionError.set('Intake failed');
    fixture.componentInstance.routeStatus.set('Routed to agent');
    fixture.componentInstance.routeError.set('Agent run failed');
    fixture.detectChanges();
    return fixture;
  }

  it('renders the loading state while the board request is in flight', () => {
    const pending = new Subject<never>();
    api.board.mockReturnValue(pending.asObservable());

    const fixture = mount();
    const root = harnessRoot(fixture);
    const section = root.querySelector('[data-testid="board-page"]') as HTMLElement;

    expect(fixture.componentInstance.loading()).toBe(true);
    expect(section.getAttribute('aria-busy')).toBe('true');
    // The kanban renders the loading text twice (spinner label + visible span);
    // assert the visible span's own text.
    expect(normalizeText(root.querySelector('.dcf-kanban-state-loading > span')?.textContent)).toBe(
      'harness.board.loading'
    );
    expect(api.board).toHaveBeenCalledTimes(1);
  });

  it('renders the empty state when the board has no tasks', () => {
    api.board.mockReturnValue(of(boardView([])));

    const fixture = mount();
    const empty = harnessRoot(fixture).querySelector('.dcf-kanban-state-empty');

    expect(fixture.componentInstance.loading()).toBe(false);
    expect(normalizeText(empty?.textContent)).toBe('harness.board.empty');
  });

  it('renders the error state and retries through reload()', () => {
    api.board.mockReturnValue(throwError(() => ({ status: 500, error: 'boom' })));

    const fixture = mount();
    const root = harnessRoot(fixture);
    const alert = root.querySelector('ngx-decaf-alert[data-testid="board-error"]') as HTMLElement;

    expect(alert).not.toBeNull();
    expect(alert.querySelector('[role="alert"]')).not.toBeNull();
    expect(normalizeText(alert.textContent)).toContain('boom');

    const retry = alert.querySelector('[data-testid="board-retry"] button') as HTMLButtonElement | null;
    expect(retry).not.toBeNull();
    expect(normalizeText(retry?.textContent)).toBe('harness.common.retry');
    retry?.click();
    fixture.detectChanges();

    expect(api.board).toHaveBeenCalledTimes(2);
  });

  it('the bar offers the connected sources', () => {
    api.board.mockReturnValue(of(boardView([])));
    api.boardSourceSettings.mockReturnValue(
      of([
        boardSourceSettingsView({
          sourceId: 'jira',
          title: 'Jira',
          on: true,
          binding: { id: 'b-jira', enabled: true, keySaved: true, config: boardSourceConfig() },
        }),
        boardSourceSettingsView({
          sourceId: 'github',
          title: 'GitHub',
          on: true,
          binding: { id: 'b-github', enabled: true, keySaved: true, config: boardSourceConfig() },
        }),
      ])
    );

    const fixture = mount({ projectId: 'proj-42' });
    const root = harnessRoot(fixture);
    expect(api.boardSourceSettings).toHaveBeenCalledWith('proj-42');
    const sync = buttonByText(fixture, 'harness.board.toolbar.syncMany');
    expect(sync).not.toBeNull();
    expect(buttonByText(fixture, 'harness.board.toolbar.connect')).toBeNull();

    sync?.click();
    fixture.detectChanges();
    expect(menuRow(root, 'board-sync-sync:jira')).not.toBeNull();
    expect(menuRow(root, 'board-sync-sync:github')).not.toBeNull();
    expect(menuRow(root, 'board-sync-links')).not.toBeNull();

    menuRow(root, 'board-sync-sync:jira')?.click();
    fixture.detectChanges();
    expect(api.boardIntake).toHaveBeenCalledWith('jira', 'proj-42');
    expect(api.board).toHaveBeenCalledTimes(2);
    fixture.destroy();

    api.boardSourceSettings.mockReturnValue(
      of([
        boardSourceSettingsView({
          sourceId: 'jira',
          title: 'Jira',
          on: true,
          binding: { id: 'b-jira', enabled: true, keySaved: true, config: boardSourceConfig() },
        }),
      ])
    );
    api.board.mockReturnValue(of(boardView([])));
    const single = mount();
    const singleRoot = harnessRoot(single);
    const one = buttonByText(single, 'harness.board.toolbar.syncOne name=Jira');
    expect(one).not.toBeNull();
    one?.click();
    single.detectChanges();
    menuRow(singleRoot, 'board-sync-sync')?.click();
    single.detectChanges();
    expect(api.boardIntake).toHaveBeenLastCalledWith('jira', undefined);
  });

  it('reads the sources again when the project changes', async () => {
    api.board.mockReturnValue(of(boardView([])));
    api.boardSourceSettings.mockImplementation((projectId?: string) =>
      of([
        boardSourceSettingsView({
          sourceId: projectId === 'proj-2' ? 'github' : 'jira',
          title: projectId === 'proj-2' ? 'GitHub' : 'Jira',
          on: true,
          binding: { id: 'b', enabled: true, keySaved: true, config: boardSourceConfig() },
        }),
      ])
    );

    const fixture = mount({ projectId: 'proj-1' });
    fixture.detectChanges();
    expect(api.boardSourceSettings).toHaveBeenLastCalledWith('proj-1');
    expect(buttonByText(fixture, 'harness.board.toolbar.syncOne name=Jira')).not.toBeNull();

    fixture.componentRef.setInput('projectId', 'proj-2');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.boardSourceSettings).toHaveBeenLastCalledWith('proj-2');
    expect(buttonByText(fixture, 'harness.board.toolbar.syncOne name=GitHub')).not.toBeNull();
  });

  it('an update before the sync answers does not take the settings read of the sync', async () => {
    api.board.mockReturnValue(of(boardView([])));
    api.boardSourceSettings.mockReturnValue(
      of([
        boardSourceSettingsView({
          sourceId: 'jira',
          title: 'Jira',
          on: true,
          binding: { id: 'b-jira', enabled: true, keySaved: true, config: boardSourceConfig() },
        }),
      ])
    );
    const pending = new Subject<{ sourceId: string; imported: number; skipped: number; refused: never[] }>();
    api.boardIntake.mockReturnValue(pending.asObservable());

    const fixture = mount({ projectId: 'proj-42' });
    const root = harnessRoot(fixture);
    const calls = api.boardSourceSettings.mock.calls.length;
    buttonByText(fixture, 'harness.board.toolbar.syncOne name=Jira')?.click();
    fixture.detectChanges();
    menuRow(root, 'board-sync-sync')?.click();
    fixture.detectChanges();
    expect(api.boardIntake).toHaveBeenCalledTimes(1);

    // An unrelated update arriving while the sync is in flight is not the one of this sync.
    boardChanged();
    fixture.detectChanges();
    expect(api.boardSourceSettings.mock.calls.length).toBe(calls);

    pending.next({ sourceId: 'jira', imported: 1, skipped: 0, refused: [] });
    pending.complete();
    fixture.detectChanges();
    boardChanged();
    fixture.detectChanges();
    expect(api.boardSourceSettings).toHaveBeenLastCalledWith('proj-42');
    expect(api.boardSourceSettings.mock.calls.length).toBe(calls + 1);
  });

  it('brings tickets by address', () => {
    api.board.mockReturnValue(of(boardView([])));
    api.boardSourceSettings.mockReturnValue(
      of([
        boardSourceSettingsView({
          sourceId: 'jira',
          title: 'Jira',
          on: true,
          binding: { id: 'b-jira', enabled: true, keySaved: true, config: boardSourceConfig() },
        }),
      ])
    );
    api.boardLinks.mockReturnValue(of({ imported: [taskView({ id: 't1', title: 'SAA-1', status: 'todo' })], refused: [] }));

    const fixture = mount();
    const root = harnessRoot(fixture);
    buttonByText(fixture, 'harness.board.toolbar.syncOne name=Jira')?.click();
    fixture.detectChanges();
    menuRow(root, 'board-sync-links')?.click();
    fixture.detectChanges();

    expect(root.querySelector('[data-testid="board-links"]')).not.toBeNull();
    fixture.componentInstance.linksText.set('https://orbit.atlassian.net/browse/SAA-1');
    fixture.detectChanges();
    (root.querySelector('[data-testid="board-links-bring"] button') as HTMLButtonElement | null)?.click();
    fixture.detectChanges();

    expect(api.boardLinks).toHaveBeenCalledWith({
      links: ['https://orbit.atlassian.net/browse/SAA-1'],
    });
    expect(fixture.componentInstance.linksOpen()).toBe(false);
    expect(api.board).toHaveBeenCalledTimes(2);
  });

  it('says how many were left out', () => {
    api.board.mockReturnValue(of(boardView([])));
    api.boardSourceSettings.mockReturnValue(
      of([
        boardSourceSettingsView({
          sourceId: 'jira',
          title: 'Jira',
          on: true,
          binding: { id: 'b-jira', enabled: true, keySaved: true, config: boardSourceConfig() },
        }),
      ])
    );
    api.boardIntake.mockReturnValue(of({ sourceId: 'jira', imported: 1, skipped: 0, refused: [{ why: 'no key' }, { why: 'no project' }] }));

    const fixture = mount();
    const root = harnessRoot(fixture);
    buttonByText(fixture, 'harness.board.toolbar.syncOne name=Jira')?.click();
    fixture.detectChanges();
    menuRow(root, 'board-sync-sync')?.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.actionError()).toContain('n=2');
    const alert = root.querySelector('[data-testid="board-alert"]');
    expect(alert?.textContent).toContain('harness.board.sources.refused n=2');
    fixture.destroy();

    api.boardLinks.mockReturnValue(
      of({ imported: [], refused: [{ link: 'https://bad.example/x', why: 'not a ticket' }] })
    );
    api.boardIntake.mockReturnValue(of({ sourceId: 'jira', imported: 1, skipped: 0 }));
    const second = mount();
    const secondRoot = harnessRoot(second);
    buttonByText(second, 'harness.board.toolbar.syncOne name=Jira')?.click();
    second.detectChanges();
    menuRow(secondRoot, 'board-sync-links')?.click();
    second.detectChanges();
    second.componentInstance.linksText.set('https://bad.example/x\nhttps://orbit.atlassian.net/browse/SAA-2');
    second.detectChanges();
    (secondRoot.querySelector('[data-testid="board-links-bring"] button') as HTMLButtonElement | null)?.click();
    second.detectChanges();

    expect(second.componentInstance.linksOpen()).toBe(true);
    expect(secondRoot.querySelector('[data-testid="board-links-refused-row"]')?.textContent).toContain('not a ticket');
    expect(second.componentInstance.linksText()).toBe('https://bad.example/x');
  });

  it('disables sync and transition actions while busy', () => {
    api.board.mockReturnValue(
      of(boardView([boardColumn('in_progress', ['in_progress'], [runTask('in_progress')])]))
    );
    api.boardSourceSettings.mockReturnValue(
      of([
        boardSourceSettingsView({
          sourceId: 'jira',
          title: 'Jira',
          on: true,
          binding: { id: 'b-jira', enabled: true, keySaved: true, config: boardSourceConfig() },
        }),
      ])
    );
    const pending = new Subject<TaskView>();
    api.transitionTask.mockReturnValue(pending.asObservable());

    const fixture = mount();
    fixture.componentInstance.selectedId.set('t1');
    fixture.detectChanges();

    const review = buttonByText(fixture, 'harness.board.action.toReview');
    review?.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.busy()).toBe(true);
    expect(review?.disabled).toBe(true);
    expect(buttonByText(fixture, 'harness.board.toolbar.syncOne name=Jira')?.disabled).toBe(true);
  });

  it('runs review -> done through transitionTask and approveTask and reloads the board between steps', () => {
    const run = runTask('in_progress');
    const review = taskView({
      id: 't1',
      title: 'Ship the board',
      status: 'in_review',
      waiting: { on: 'person', who: 'person', why: 'Ready for approval' },
    });
    const done = runTask('done');
    api.board
      .mockReturnValueOnce(of(viewFor(run)))
      .mockReturnValueOnce(of(viewFor(review)))
      .mockReturnValueOnce(of(viewFor(done)));
    api.transitionTask.mockImplementation((id: string, status: TaskView['status']) =>
      of(taskView({ id, title: 'Ship the board', status }))
    );
    api.approveTask.mockReturnValue(of(taskView({ id: 't1', title: 'Ship the board', status: 'done' })));

    const fixture = mount();
    fixture.componentInstance.selectedId.set('t1');
    fixture.detectChanges();

    const reviewButton = buttonByText(fixture, 'harness.board.action.toReview');
    expect(reviewButton).not.toBeNull();
    reviewButton?.click();
    fixture.detectChanges();

    expect(api.transitionTask).toHaveBeenNthCalledWith(1, 't1', 'in_review');
    expect(api.board).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.selectedTask()?.status).toBe('in_review');

    const doneButton = buttonByText(fixture, 'harness.board.action.approve');
    expect(doneButton).not.toBeNull();
    doneButton?.click();
    fixture.detectChanges();

    expect(api.approveTask).toHaveBeenCalledWith('t1');
    expect(api.board).toHaveBeenCalledTimes(3);
    expect(fixture.componentInstance.selectedTask()?.status).toBe('done');
  });

  it('sends the column by drag and by keyboard and shows a refusal', () => {
    const task = taskView({ id: 't1', title: 'Ship the board', status: 'todo' });
    api.board.mockReturnValue(
      of(
        boardView([
          boardColumn('todo', ['todo'], [task]),
          boardColumn('in_progress', ['in_progress'], []),
        ])
      )
    );
    api.moveTaskToColumn.mockReturnValue(
      of(taskView({ id: 't1', title: 'Ship the board', status: 'in_progress', columnId: 'in_progress' }))
    );

    const fixture = mount();
    const root = harnessRoot(fixture);
    fixture.componentInstance.onMoved({
      task,
      fromColumn: 'todo',
      toColumn: 'in_progress',
      previousIndex: 0,
      currentIndex: 0,
    });
    fixture.detectChanges();
    expect(api.moveTaskToColumn).toHaveBeenNthCalledWith(1, 't1', 'in_progress', undefined);
    expect(api.transitionTask).not.toHaveBeenCalled();

    const key = (name: string, code = '') => {
      const card = root.querySelector('[data-kanban-task-id="t1"]') as HTMLElement;
      card.dispatchEvent(new KeyboardEvent('keydown', { key: name, code, bubbles: true, cancelable: true }));
      fixture.detectChanges();
    };
    key(' ', 'Space');
    key('ArrowRight');
    key('Enter');
    expect(api.moveTaskToColumn).toHaveBeenNthCalledWith(2, 't1', 'in_progress', undefined);

    api.moveTaskToColumn.mockReturnValueOnce(
      throwError(() => ({ status: 409, error: { message: 'Choose an agent first' } }))
    );
    fixture.componentInstance.onMoved({
      task,
      fromColumn: 'todo',
      toColumn: 'in_progress',
      previousIndex: 0,
      currentIndex: 0,
    });
    fixture.detectChanges();

    const alert = harnessRoot(fixture).querySelector('ngx-decaf-alert[data-testid="board-alert"]');
    expect(normalizeText(alert?.textContent)).toContain('Choose an agent first');
    expect(root.querySelector('[data-column-id="todo"] [data-testid="board-card-t1"]')).not.toBeNull();
    (alert!.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.actionError()).toBeNull();
  });

  it('asks before a column that cancels', async () => {
    const task = taskView({ id: 't1', title: 'Ship the board', status: 'todo' });
    api.board.mockReturnValue(
      of(
        boardView([
          boardColumn('todo', ['todo'], [task]),
          boardColumn('cancelled', ['cancelled'], []),
        ])
      )
    );
    api.moveTaskToColumn.mockReturnValue(of(taskView({ id: 't1', title: 'Ship the board', status: 'cancelled', columnId: 'cancelled' })));

    const fixture = mount();
    confirmBoard.mockResolvedValue(false);
    fixture.componentInstance.onMoved({
      task,
      fromColumn: 'todo',
      toColumn: 'cancelled',
      previousIndex: 0,
      currentIndex: 0,
    });
    await flushBoard(fixture);
    expect(confirmBoard).toHaveBeenCalled();
    expect(api.moveTaskToColumn).not.toHaveBeenCalled();
    expect(api.board).toHaveBeenCalledTimes(2);

    confirmBoard.mockResolvedValue(true);
    fixture.componentInstance.onMoved({
      task,
      fromColumn: 'todo',
      toColumn: 'cancelled',
      previousIndex: 0,
      currentIndex: 0,
    });
    await flushBoard(fixture);
    expect(api.moveTaskToColumn).toHaveBeenCalledWith('t1', 'cancelled', undefined);
  });

  it('draws each card in the column the server gave', () => {
    const first = taskView({ id: 'task-a', title: 'First', status: 'todo' });
    const second = taskView({ id: 'task-b', title: 'Second', status: 'todo' });
    api.board.mockReturnValue(
      of(
        boardView([
          boardColumn('todo', ['todo'], [first]),
          { ...boardColumn('qa', ['todo'], [second]), title: 'QA', origin: 'plugin' },
        ])
      )
    );

    const fixture = mount();
    const root = harnessRoot(fixture);

    expect(root.querySelector('[data-column-id="todo"] [data-testid="board-card-task-a"]')).not.toBeNull();
    expect(root.querySelector('[data-column-id="qa"] [data-testid="board-card-task-b"]')).not.toBeNull();
    expect(root.querySelector('[data-column-id="todo"] [data-testid="board-card-task-b"]')).toBeNull();
    expect(fixture.componentInstance.kanbanConfig().status(first)).toBe('todo');
    expect(fixture.componentInstance.kanbanConfig().status(second)).toBe('qa');
  });

  it('uses the title of a plugin column', () => {
    const translate = TestBed.inject(TranslateService) as unknown as { instant: Mock };
    translate.instant.mockImplementation((key: string) => {
      const titles: Record<string, string> = {
        'harness.board.column.todo': 'Planned',
        'harness.board.column.qa': 'QA from key',
        'QA Review': 'QA Review',
      };
      return titles[key] ?? key;
    });
    api.board.mockReturnValue(
      of(
        boardView([
          boardColumn('todo', ['todo'], []),
          { ...boardColumn('qa', ['todo'], []), title: 'QA Review', origin: 'plugin' },
          { ...boardColumn('qa-key', ['todo'], []), title: 'harness.board.column.qa', origin: 'plugin' },
        ])
      )
    );

    const fixture = mount();

    expect(fixture.componentInstance.kanbanConfig().columns).toEqual([
      { id: 'todo', title: 'Planned' },
      { id: 'qa', title: 'QA Review' },
      { id: 'qa-key', title: 'QA from key' },
    ]);
  });

  it('a wide agent asks for the credential and sends the column again', async () => {
    api.approvalAccess.mockReturnValue(of({ secret: 'token' }));
    const task = taskView({ id: 't1', title: 'Ship the board', status: 'todo' });
    api.board.mockReturnValue(
      of(
        boardView([
          boardColumn('todo', ['todo'], [task]),
          boardColumn('in_progress', ['in_progress'], []),
        ])
      )
    );
    api.moveTaskToColumn
      .mockReturnValueOnce(
        throwError(() => ({ status: 401, error: '[ApprovalRequiredError][401] approval required' }))
      )
      .mockReturnValue(
        of(taskView({ id: 't1', title: 'Ship the board', status: 'in_progress', columnId: 'in_progress' }))
      );

    const fixture = mount();
    const root = harnessRoot(fixture);
    fixture.componentInstance.onMoved({
      task,
      fromColumn: 'todo',
      toColumn: 'in_progress',
      previousIndex: 0,
      currentIndex: 0,
    });
    await flushBoard(fixture);
    expect(root.querySelector('[data-testid="board-approval"]')).not.toBeNull();
    const input = root
      .querySelector('[data-testid="board-approval-token"]')!
      .querySelector('input') as HTMLInputElement;
    input.value = 'the-token';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await flushBoard(fixture);
    root.querySelector('[data-testid="board-approval-submit"]')!.querySelector('button')!.click();
    await flushBoard(fixture);

    expect(api.moveTaskToColumn).toHaveBeenCalledTimes(2);
    expect(api.moveTaskToColumn).toHaveBeenLastCalledWith('t1', 'in_progress', { token: 'the-token' });
    expect(root.querySelector('[data-testid="board-approval"]')).toBeNull();
  });

  it('shows for whom a card waits', () => {
    const waiting = taskView({
      id: 't1',
      title: 'Waits for a person',
      status: 'in_review',
      waiting: { on: 'person', who: 'person', why: 'Ready for approval' },
    });
    const approval = taskView({
      id: 't2',
      title: 'Waits for approval',
      status: 'in_progress',
      sessionId: 'session-1',
      approvalWaiting: true,
    });
    api.board.mockReturnValue(
      of(
        boardView(
          [
            boardColumn('in_review', ['in_review'], [waiting]),
            boardColumn('in_progress', ['in_progress'], [approval]),
          ]
        )
      )
    );

    const fixture = mount();
    const root = harnessRoot(fixture);
    const waitingCard = root.querySelector('[data-testid="board-card-t1"]');
    const waitingBadge = waitingCard?.querySelector('[data-testid="board-card-waiting"]');
    expect(normalizeText(waitingBadge?.textContent)).toContain('harness.board.waiting.person');
    const approvalCard = root.querySelector('[data-testid="board-card-t2"]');
    const approvalBadge = approvalCard?.querySelector('[data-testid="board-card-waiting"]');
    expect(normalizeText(approvalBadge?.textContent)).toContain('harness.board.waiting.approval');

    fixture.componentInstance.selectedId.set('t1');
    fixture.detectChanges();
    const drawerWaiting = root.querySelector('[data-testid="board-drawer-waiting"]');
    expect(normalizeText(drawerWaiting?.textContent)).toContain('harness.board.waiting.person');
    expect(normalizeText(drawerWaiting?.textContent)).toContain('Ready for approval');
  });

  it('shows a paused agent', () => {
    const paused = taskView({
      id: 't-paused',
      title: 'Waits for a paused agent',
      status: 'in_review',
      waiting: { on: 'paused', who: 'agent-1', why: 'Writer is paused: resting' },
    });
    api.board.mockReturnValue(of(boardView([boardColumn('in_review', ['in_review'], [paused])])));
    const fixture = mount();
    const root = harnessRoot(fixture);
    const badge = root.querySelector('[data-testid="board-card-t-paused"] [data-testid="board-card-waiting"]');
    expect(badge).not.toBeNull();
    expect(normalizeText(badge!.textContent)).toContain('harness.board.waiting.paused');
    fixture.componentInstance.selectedId.set('t-paused');
    fixture.detectChanges();
    const drawerWaiting = root.querySelector('[data-testid="board-drawer-waiting"]');
    expect(normalizeText(drawerWaiting?.textContent)).toContain('harness.board.waiting.paused');
    expect(normalizeText(drawerWaiting?.textContent)).toContain('Writer is paused: resting');
  });

  it('a card whose reviewer is paused can be approved', () => {
    const paused = taskView({
      id: 't-paused-review',
      title: 'Awaits review',
      status: 'in_review',
      waiting: { on: 'paused', who: 'reviewer-1', why: 'Reviewer is paused' },
    });
    api.board.mockReturnValue(of(boardView([boardColumn('in_review', ['in_review'], [paused])])));
    api.approveTask.mockReturnValue(of(taskView({ id: 't-paused-review', title: 'Awaits review', status: 'done' })));
    const fixture = mount();
    const root = harnessRoot(fixture);
    fixture.componentInstance.selectedId.set('t-paused-review');
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="board-action-approve"]')).not.toBeNull();
    const approve = buttonByText(fixture, 'harness.board.action.approve');
    expect(approve).not.toBeNull();
    approve!.click();
    fixture.detectChanges();
    expect(api.approveTask).toHaveBeenCalledWith('t-paused-review');
  });

  it('asks before cancelling', async () => {
    const task = taskView({ id: 't1', title: 'Cancel me', status: 'todo' });
    api.board.mockReturnValue(of(viewFor(task)));
    api.cancelTask.mockReturnValue(of(taskView({ id: 't1', title: 'Cancel me', status: 'cancelled' })));
    const fixture = mount();
    fixture.componentInstance.selectedId.set('t1');
    fixture.detectChanges();

    const button = () => {
      const root = harnessRoot(fixture);
      openActionsMenu(root);
      fixture.detectChanges();
      return root.querySelector('[data-testid="board-action-cancel"]') as HTMLButtonElement | null;
    };
    confirmBoard.mockResolvedValue(false);
    button()?.click();
    await fixture.whenStable();
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
    expect(confirmBoard).toHaveBeenCalled();
    expect(api.cancelTask).not.toHaveBeenCalled();

    confirmBoard.mockResolvedValue(true);
    button()?.click();
    await fixture.whenStable();
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
    expect(api.cancelTask).toHaveBeenCalledWith('t1');
  });

  it('surfaces a move-rejected error through translate.instant', () => {
    api.board.mockReturnValue(of(boardView([boardColumn('todo', ['todo'], [runTask('todo')])])));

    const fixture = mount();
    fixture.componentInstance.onMoveRejected({
      task: runTask('todo'),
      fromColumn: 'todo',
      toColumn: 'done',
      reason: 'wip-limit',
    } as never);
    fixture.detectChanges();

    expect(fixture.componentInstance.actionError()).toContain('harness.board.moveRejected');
    expect(fixture.componentInstance.actionError()).toContain('wip-limit');
  });

  it('renders the toolbar testids and opens the new-task window', () => {
    api.board.mockReturnValue(of(boardView([])));

    const fixture = mount();
    const root = harnessRoot(fixture);

    expect(root.querySelector('[data-testid="board-page"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="board-columns"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="board-scope"]')).toBeNull();

    const newTask = root.querySelector('[data-testid="board-new-task"]') as HTMLButtonElement | null;
    expect(newTask).not.toBeNull();

    newTask?.click();
    fixture.detectChanges();
    fixture.detectChanges();

    expect(fixture.componentInstance.creating()).toBe(true);
    expect(root.querySelector('[data-testid="board-new-task-form"]')).not.toBeNull();
    expect(api.createTask).not.toHaveBeenCalled();
    expect(fixture.componentInstance.busy()).toBe(false);
  });

  it('reads again when the board changes and keeps the columns on screen', () => {
    const task = taskView({ id: 't1', title: 'Ship the board', status: 'todo' });
    api.board.mockReturnValue(of(viewFor(task)));

    const fixture = mount();
    const root = harnessRoot(fixture);
    expect(fixture.componentInstance.loading()).toBe(false);
    expect(root.querySelector('[data-testid="board-card-t1"]')).not.toBeNull();

    expect(updates.observe).toHaveBeenCalledWith(BOARD_UPDATES, 'all', expect.any(Function));
    const pending = new Subject<BoardView>();
    api.board.mockReturnValue(pending.asObservable());

    boardChanged();
    fixture.detectChanges();

    expect(api.board).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.loading()).toBe(false);
    expect(root.querySelector('[data-testid="board-card-t1"]')).not.toBeNull();

    const changedTask = taskView({ id: 't1', title: 'Ship the board', status: 'todo', openNeeds: 1 });
    pending.next(viewFor(changedTask));
    pending.complete();
    fixture.detectChanges();

    expect(root.querySelector('[data-testid="board-card-t1"]')).not.toBeNull();
    expect(normalizeText(root.querySelector('[data-testid="board-card-needs"]')?.textContent)).toContain(
      'harness.board.card.needs'
    );

    fixture.destroy();
    expect(stopObserving).toHaveBeenCalledTimes(1);
  });

  it('offers the scope only with a project', () => {
    const withProject = taskView({
      id: 't1',
      title: 'Project task',
      status: 'todo',
      projectId: 'project-1',
    });
    api.board.mockReturnValue(of(viewFor(withProject)));

    const fixture = mount({ workspaceId: 'workspace-1' });
    const root = harnessRoot(fixture);

    expect(api.board).toHaveBeenCalledWith(expect.objectContaining({ workspaceId: 'workspace-1' }));
    expect(root.querySelector('[data-testid="board-scope"]')).not.toBeNull();
    expect(drawerOptionLabels(fixture, root, 'board-scope')).toEqual([
      'harness.board.scope.workspace',
      'harness.board.scope.project',
    ]);

    pickDrawerOption(fixture, root, 'board-scope', 'harness.board.scope.project');
    fixture.detectChanges();

    expect(api.board).toHaveBeenLastCalledWith(expect.objectContaining({ projectId: 'project-1' }));

    api.board.mockReturnValue(of(boardView([])));
    TestBed.resetTestingModule();
    api = createFakeHarnessApi();
    boardChanged = () => undefined;
    TestBed.configureTestingModule({
      imports: [HarnessBoardPage],
      providers: [
        ...harnessTestProviders(api),
        mediaProvider(),
        { provide: HARNESS_PAGE_UPDATES, useValue: updates },
        { provide: HARNESS_BOARD_CONFIRM, useValue: confirmBoard },
      ],
    });
    const empty = mount({ workspaceId: 'workspace-1' });
    expect(harnessRoot(empty).querySelector('[data-testid="board-scope"]')).toBeNull();
  });

  it('an older answer does not replace a newer one', () => {
    const older = new Subject<BoardView>();
    const newer = new Subject<BoardView>();
    api.board.mockReturnValueOnce(older.asObservable()).mockReturnValueOnce(newer.asObservable());
    const fixture = mount();
    boardChanged();
    fixture.detectChanges();

    const newest = viewFor(taskView({ id: 't2', title: 'Newer task', status: 'todo' }));
    const stale = viewFor(taskView({ id: 't1', title: 'Older task', status: 'todo' }));
    newer.next(newest);
    newer.complete();
    older.next(stale);
    older.complete();
    fixture.detectChanges();

    expect(fixture.componentInstance.tasks().map((task) => task.id)).toEqual(['t2']);
    fixture.destroy();

    api = createFakeHarnessApi();
    boardChanged = () => undefined;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [HarnessBoardPage],
      providers: [
        ...harnessTestProviders(api),
        mediaProvider(),
        { provide: HARNESS_PAGE_UPDATES, useValue: updates },
        { provide: HARNESS_BOARD_CONFIRM, useValue: confirmBoard },
      ],
    });
    const olderError = new Subject<BoardView>();
    const newerAnswer = new Subject<BoardView>();
    api.board.mockReturnValueOnce(olderError.asObservable()).mockReturnValueOnce(newerAnswer.asObservable());
    const second = mount();
    boardChanged();
    second.detectChanges();

    newerAnswer.next(newest);
    newerAnswer.complete();
    olderError.error({ status: 500, error: 'stale boom' });
    second.detectChanges();

    expect(second.componentInstance.error()).toBeNull();
    expect(second.componentInstance.tasks().map((task) => task.id)).toEqual(['t2']);
  });

  it('offers the conversation and the workspace with no project', () => {
    api.board.mockReturnValue(of(boardView([])));

    const fixture = mount({ workspaceId: 'workspace-1', sessionId: 'session-1' });
    const root = harnessRoot(fixture);

    expect(api.board).toHaveBeenLastCalledWith(expect.objectContaining({ sessionId: 'session-1' }));
    expect(fixture.componentInstance.scope()).toBe('conversation');
    expect(root.querySelector('[data-testid="board-scope"]')).not.toBeNull();
    expect(drawerOptionLabels(fixture, root, 'board-scope')).toEqual([
      'harness.board.scope.conversation',
      'harness.board.scope.workspace',
    ]);
  });

  it('loads once when mounted with a conversation', () => {
    api.board.mockReturnValue(of(boardView([])));

    const fixture = mount({ workspaceId: 'workspace-1', sessionId: 'session-1' });

    expect(fixture.componentInstance.scope()).toBe('conversation');
    expect(api.board).toHaveBeenCalledTimes(1);
    expect(api.board).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'session-1' }));
  });

  it('an ordinary conversation in the address leaves the scope of the workspace', () => {
    const withProject = taskView({
      id: 't1',
      title: 'Project task',
      status: 'todo',
      projectId: 'project-1',
    });
    api.board.mockReturnValue(of(viewFor(withProject)));

    const fixture = mount({ workspaceId: 'workspace-1', sessionId: 'session-1' });
    expect(fixture.componentInstance.scope()).toBe('conversation');

    fixture.componentRef.setInput('sessionId', null);
    fixture.detectChanges();

    expect(fixture.componentInstance.scope()).toBe('workspace');
    expect(api.board).toHaveBeenLastCalledWith(expect.objectContaining({ workspaceId: 'workspace-1' }));
  });

  it('offers the scope when only the second task has a project', () => {
    const noProject = taskView({ id: 't1', title: 'No project', status: 'todo' });
    const withProject = taskView({
      id: 't2',
      title: 'Second task',
      status: 'todo',
      projectId: 'project-2',
    });
    api.board.mockReturnValue(
      of(boardView([boardColumn('todo', ['todo'], [noProject, withProject])]))
    );

    const fixture = mount({ workspaceId: 'workspace-1' });
    const root = harnessRoot(fixture);

    expect(root.querySelector('[data-testid="board-scope"]')).not.toBeNull();
    expect(fixture.componentInstance.knownProjectId()).toBe('project-2');
  });

  it('forgets the project of the workspace before', () => {
    const withProject = taskView({
      id: 't1',
      title: 'Project task',
      status: 'todo',
      projectId: 'project-1',
    });
    api.board.mockReturnValue(of(viewFor(withProject)));
    const fixture = mount({ workspaceId: 'workspace-1' });
    const root = harnessRoot(fixture);

    pickDrawerOption(fixture, root, 'board-scope', 'harness.board.scope.project');
    fixture.detectChanges();
    expect(api.board).toHaveBeenLastCalledWith(expect.objectContaining({ projectId: 'project-1' }));

    const pending = new Subject<BoardView>();
    api.board.mockReturnValue(pending.asObservable());
    api.board.mockClear();
    fixture.componentRef.setInput('workspaceId', 'workspace-2');
    fixture.detectChanges();

    expect(api.board).toHaveBeenCalledTimes(1);
    expect(api.board).toHaveBeenLastCalledWith(expect.objectContaining({ workspaceId: 'workspace-2' }));
    expect(fixture.componentInstance.scope()).toBe('workspace');
    expect(fixture.componentInstance.knownProjectId()).toBeNull();
    pending.next(viewFor(taskView({ id: 't2', title: 'Other', status: 'todo' })));
    pending.complete();
  });

  it('shows the needs of a card', () => {
    const waiting = taskView({
      id: 't1',
      title: 'Waiting task',
      status: 'todo',
      openNeeds: 2,
    });
    const free = taskView({ id: 't2', title: 'Free task', status: 'todo', openNeeds: 0 });
    api.board.mockReturnValue(
      of(boardView([boardColumn('todo', ['todo'], [waiting, free])]))
    );

    const fixture = mount();
    const root = harnessRoot(fixture);

    const needs = root.querySelector('[data-testid="board-card-needs"]');
    expect(needs).not.toBeNull();
    expect(normalizeText(needs?.textContent)).toContain('harness.board.card.needs');
    expect(normalizeText(needs?.textContent)).toContain('n=2');
    expect(root.querySelectorAll('[data-testid="board-card-needs"]')).toHaveLength(1);
  });

  it('opens the conversation in the workspace', () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    api.routeTask.mockReturnValue(
      of(
        taskRouteView({
          taskId: 'task-route',
          target: 'chat',
          sessionId: 'session-42',
        })
      )
    );

    const { fixture, root } = mountRoutedTask({ workspaceId: 'workspace-9' });

    openActionsMenu(root);
    fixture.detectChanges();
    menuRow(root, 'board-route-chat')!.click();
    fixture.detectChanges();

    expect(navigate).toHaveBeenCalledWith(['/workspace', 'workspace-9'], {
      queryParams: { sessionId: 'session-42' },
    });
    expect(normalizeText(root.querySelector('[data-testid="board-route-status"]')?.textContent)).toContain(
      'harness.board.route.chatDone'
    );
  });

  it('names the missing workspace when a conversation cannot be opened', () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const { fixture, root } = mountRoutedTask({ sessionId: 'session-7' });

    drawerButton(root, 'board-open-session')!.click();
    fixture.detectChanges();

    expect(navigate).not.toHaveBeenCalled();
    expect(normalizeText(root.querySelector('[data-testid="board-route-error"]')?.textContent)).toContain(
      'harness.board.route.noWorkspace'
    );
  });

  it('maps the P1 column ids to the Stage-2 proposal titles', () => {
    const translate = TestBed.inject(TranslateService) as unknown as {
      instant: Mock;
    };
    const titles: Record<string, string> = {
      backlog: 'Intake',
      todo: 'Planned',
      in_progress: 'In progress',
      in_review: 'Review',
      blocked: 'Blocked',
      done: 'Done',
    };
    translate.instant.mockImplementation((key: string) => {
      const id = key.split('.').pop() ?? '';
      return titles[id] ?? key;
    });
    api.board.mockReturnValue(of(boardView(Object.keys(titles).map((id) => boardColumn(id, [id as never])))));

    const fixture = mount();
    const config = fixture.componentInstance.kanbanConfig();

    expect(config.columns).toEqual([
      { id: 'backlog', title: 'Intake' },
      { id: 'todo', title: 'Planned' },
      { id: 'in_progress', title: 'In progress' },
      { id: 'in_review', title: 'Review' },
      { id: 'blocked', title: 'Blocked' },
      { id: 'done', title: 'Done' },
    ]);
    expect(fixture.componentInstance.columnTitleFor('in_progress')).toBe('In progress');
  });

  it('renders the card anatomy and the drawer assignee/description testids', () => {
    const task = taskView({
      id: 'task-123456789',
      externalId: 'SAA-42',
      title: 'Wire the drawer',
      status: 'in_progress',
      priority: 'high',
      assignee: 'mara',
      description: 'Render the assigned agent and description.',
    });
    api.board.mockReturnValue(of(boardView([boardColumn('in_progress', ['in_progress'], [task])])));

    const fixture = mount();
    fixture.componentInstance.selectedId.set(task.id);
    fixture.detectChanges();

    const root = harnessRoot(fixture);
    const card = root.querySelector('[data-testid="board-card-task-123456789"]');
    expect(card).not.toBeNull();
    expect(card?.getAttribute('data-task-id')).toBe(task.id);
    expect(card?.getAttribute('data-task-status')).toBe('in_progress');
    expect(normalizeText(card?.textContent)).toContain('SAA-42');
    expect(normalizeText(card?.textContent)).toContain('Wire the drawer');

    const drawer = root.querySelector('[data-testid="board-drawer"]');
    expect(drawer).not.toBeNull();
    expect(normalizeText(drawer?.textContent)).toContain('Wire the drawer');
    expect(normalizeText(drawer?.textContent)).toContain('Render the assigned agent and description.');

    const assignee = root.querySelector('[data-testid="board-drawer-assignee"]');
    expect(normalizeText(assignee?.textContent)).toContain('mara');
    expect(root.querySelector('[data-testid="board-drawer-close"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="board-action-in_review"]')).not.toBeNull();
  });

  it('shows the review rounds in the drawer only above zero', () => {
    const none = taskView({ id: 'task-none', title: 'None', status: 'in_review', rounds: 0 });
    api.board.mockReturnValue(of(boardView([boardColumn('in_review', ['in_review'], [none])])));
    const first = mount();
    first.componentInstance.selectedId.set(none.id);
    first.detectChanges();
    expect(harnessRoot(first).querySelector('[data-testid="board-drawer-rounds"]')).toBeNull();

    const reviewed = taskView({ id: 'task-rounds', title: 'Reviewed', status: 'in_review', rounds: 2 });
    api.board.mockReturnValue(of(boardView([boardColumn('in_review', ['in_review'], [reviewed])])));
    const second = mount();
    second.componentInstance.selectedId.set(reviewed.id);
    second.detectChanges();
    const root = harnessRoot(second);
    const rounds = root.querySelector('[data-testid="board-drawer-rounds"]');
    expect(rounds).not.toBeNull();
    expect(normalizeText(rounds?.textContent)).toContain('harness.board.drawer.rounds n=2');
    const cost = root.querySelector('[data-testid="board-drawer-cost"]');
    expect(cost?.contains(rounds ?? null)).toBe(true);
    const costParts = Array.from(cost?.querySelectorAll('[data-testid]') ?? [], (element) =>
      element.getAttribute('data-testid')
    );
    expect(costParts.indexOf('board-drawer-rounds')).toBeGreaterThan(costParts.indexOf('board-cost-cap'));
    expect(costParts.indexOf('board-drawer-rounds')).toBeLessThan(costParts.indexOf('board-budget-usd'));
  });

  it('says what is left, or that it is not known', async () => {
    const open = taskView({ id: 'task-left', title: 'Left to spend', status: 'in_progress' });
    api.board.mockReturnValue(of(boardView([boardColumn('in_progress', ['in_progress'], [open])])));
    api.taskCostLeft.mockReturnValueOnce(throwError(() => new Error('estimate unavailable')));
    const failed = mount();
    failed.componentInstance.selectedId.set('task-left');
    failed.detectChanges();
    await vi.waitFor(() => {
      failed.detectChanges();
      expect(failed.componentInstance.selectedTask()?.id).toBe('task-left');
    });
    expect(harnessRoot(failed).querySelector('[data-testid="board-cost-left"]')).toBeNull();
    failed.destroy();

    api.taskCostLeft.mockReturnValue(of({ known: false, spent: 0, counted: 0, uncounted: 1 }));
    const unknown = mount();
    unknown.componentInstance.selectedId.set('task-left');
    unknown.detectChanges();
    await vi.waitFor(() => {
      unknown.detectChanges();
      expect(
        normalizeText(harnessRoot(unknown).querySelector('[data-testid="board-cost-left"]')?.textContent)
      ).toContain('harness.board.budget.leftUnknown');
    });
    unknown.destroy();

    api.taskCostLeft.mockReturnValue(
      of({ known: true, spent: 0, left: 4, currency: 'USD', counted: 2, uncounted: 0 })
    );
    const known = mount();
    known.componentInstance.selectedId.set('task-left');
    known.detectChanges();
    await vi.waitFor(() => {
      known.detectChanges();
      expect(
        normalizeText(harnessRoot(known).querySelector('[data-testid="board-cost-left"]')?.textContent)
      ).toContain('harness.board.budget.left');
      expect(
        normalizeText(harnessRoot(known).querySelector('[data-testid="board-cost-left"]')?.textContent)
      ).toContain('4.00');
    });
    expect(api.taskCostLeft).toHaveBeenCalledWith('task-left');
    known.destroy();

    const done = taskView({ id: 'task-left-done', title: 'Finished', status: 'done' });
    api.board.mockReturnValue(of(boardView([boardColumn('done', ['done'], [done])])));
    const ended = mount();
    ended.componentInstance.selectedId.set('task-left-done');
    ended.detectChanges();
    await vi.waitFor(() => {
      ended.detectChanges();
      expect(ended.componentInstance.selectedTask()?.id).toBe('task-left-done');
    });
    expect(harnessRoot(ended).querySelector('[data-testid="board-cost-left"]')).toBeNull();
  });

  it('saves the limits, and an empty one removes it', async () => {
    const capped = taskView({
      id: 'task-caps',
      title: 'Capped',
      status: 'todo',
      budgetUsd: 2,
      budgetTokens: 500,
    });
    api.board.mockReturnValue(of(viewFor(capped)));
    const fixture = mount();
    fixture.componentInstance.selectedId.set('task-caps');
    await flushBoard(fixture);
    let root = harnessRoot(fixture);
    const usd = root.querySelector('[data-testid="board-budget-usd"] input') as HTMLInputElement;
    const tokens = root.querySelector('[data-testid="board-budget-tokens"] input') as HTMLInputElement;
    expect(usd.value).toBe('2');
    expect(tokens.value).toBe('500');
    expect(root.querySelector('[data-testid="board-budget-save"] button')!.hasAttribute('disabled')).toBe(true);
    usd.value = '3';
    usd.dispatchEvent(new Event('input', { bubbles: true }));
    tokens.value = '750';
    tokens.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    const updated = taskView({
      id: 'task-caps',
      title: 'Capped',
      status: 'todo',
      budgetUsd: 3,
      budgetTokens: 750,
    });
    api.updateTask.mockReturnValue(of(updated));
    api.board.mockReturnValue(of(viewFor(updated)));
    const save = root.querySelector('[data-testid="board-budget-save"] button') as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    save.click();
    await flushBoard(fixture);
    expect(api.updateTask).toHaveBeenCalledWith('task-caps', { budgetUsd: 3, budgetTokens: 750 });

    root = harnessRoot(fixture);
    const tokensAfter = root.querySelector('[data-testid="board-budget-tokens"] input') as HTMLInputElement;
    expect(tokensAfter.value).toBe('750');
    tokensAfter.value = '';
    tokensAfter.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    const cleared = taskView({
      id: 'task-caps',
      title: 'Capped',
      status: 'todo',
      budgetUsd: 3,
    });
    api.updateTask.mockReturnValue(of(cleared));
    api.board.mockReturnValue(of(viewFor(cleared)));
    const saveAgain = root.querySelector('[data-testid="board-budget-save"] button') as HTMLButtonElement;
    expect(saveAgain.disabled).toBe(false);
    saveAgain.click();
    await flushBoard(fixture);
    expect(api.updateTask).toHaveBeenLastCalledWith('task-caps', { budgetTokens: null });
    const after = harnessRoot(fixture);
    expect((after.querySelector('[data-testid="board-cost-cap"]')?.textContent ?? '')).toContain('$3.00');
  });

  it('saves the after-merge choice of a task, and the setting clears it', async () => {
    const worktree = { path: '/wt/task-merge', branch: 'wt/merge', base: 'main', baseCommit: 'c0', workspaceId: 'ws-1' };
    const task = taskView({
      id: 'task-merge',
      title: 'Merged',
      status: 'todo',
      kind: 'code',
      worktree,
    });
    api.board.mockReturnValue(of(viewFor(task)));
    const fixture = mount();
    fixture.componentInstance.selectedId.set('task-merge');
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    expect(drawerOptionLabels(fixture, root, 'board-after-merge')).toEqual([
      'harness.board.folder.setting',
      'harness.board.folder.remove',
      'harness.board.folder.keep-branch',
      'harness.board.folder.keep',
    ]);
    const updated = { ...task, afterMerge: 'keep' as const };
    api.updateTask.mockReturnValue(of(updated));
    api.board.mockReturnValue(of(viewFor(updated)));
    pickDrawerOption(fixture, root, 'board-after-merge', 'harness.board.folder.keep');
    await flushBoard(fixture);
    expect(api.updateTask).toHaveBeenCalledWith('task-merge', { afterMerge: 'keep' });

    pickDrawerOption(fixture, harnessRoot(fixture), 'board-after-merge', 'harness.board.folder.setting');
    await flushBoard(fixture);
    expect(api.updateTask).toHaveBeenLastCalledWith('task-merge', { afterMerge: null });
  });

  it('shows the after-merge choice only for a code task with a folder of its own that is not ended', async () => {
    const worktree = { path: '/wt/kept', branch: 'wt/kept', base: 'main', baseCommit: 'c0', workspaceId: 'ws-1' };
    const withFolder = taskView({ id: 'm1', title: 'Own folder', status: 'todo', kind: 'code', worktree });
    api.board.mockReturnValue(of(viewFor(withFolder)));
    const first = mount();
    first.componentInstance.selectedId.set('m1');
    await flushBoard(first);
    expect(harnessRoot(first).querySelector('[data-testid="board-after-merge"]')).not.toBeNull();
    first.destroy();

    const noFolder = taskView({ id: 'm2', title: 'No folder', status: 'todo', kind: 'code' });
    api.board.mockReturnValue(of(viewFor(noFolder)));
    const second = mount();
    second.componentInstance.selectedId.set('m2');
    await flushBoard(second);
    expect(harnessRoot(second).querySelector('[data-testid="board-after-merge"]')).toBeNull();
    second.destroy();

    const text = taskView({ id: 'm3', title: 'Text task', status: 'todo', kind: 'work', worktree });
    api.board.mockReturnValue(of(viewFor(text)));
    const third = mount();
    third.componentInstance.selectedId.set('m3');
    await flushBoard(third);
    expect(harnessRoot(third).querySelector('[data-testid="board-after-merge"]')).toBeNull();
    third.destroy();

    api.taskEvidence.mockReturnValue(
      of({
        checks: [],
        verdicts: [],
        finished: {
          at: 1700000000000,
          into: 'main',
          base: 'c0',
          commits: 1,
          files: [],
          checks: [],
          rounds: 0,
        },
      })
    );
    const keptFolder = taskView({
      id: 'm4',
      title: 'Kept folder',
      status: 'done',
      kind: 'code',
      worktree,
      folderKept: 'folder',
    });
    api.board.mockReturnValue(of(viewFor(keptFolder)));
    const fourth = mount();
    fourth.componentInstance.selectedId.set('m4');
    await flushBoard(fourth);
    const fourthRoot = harnessRoot(fourth);
    expect(fourthRoot.querySelector('[data-testid="board-after-merge"]')).toBeNull();
    const keptText = normalizeText(fourthRoot.querySelector('[data-testid="board-folder-kept"]')?.textContent);
    expect(keptText).toContain('harness.board.folder.kept');
    expect(keptText).toContain('path=/wt/kept');
    fourth.destroy();

    const keptBranch = taskView({
      id: 'm5',
      title: 'Kept branch',
      status: 'done',
      kind: 'code',
      worktree,
      folderKept: 'branch',
    });
    api.board.mockReturnValue(of(viewFor(keptBranch)));
    const fifth = mount();
    fifth.componentInstance.selectedId.set('m5');
    await flushBoard(fifth);
    const branchText = normalizeText(harnessRoot(fifth).querySelector('[data-testid="board-folder-kept"]')?.textContent);
    expect(branchText).toContain('harness.board.folder.branchKept');
    expect(branchText).toContain('branch=wt/kept');
  });

  it('removes a kept folder from the actions menu, and shows the refusal in the alert', async () => {
    const task = taskView({
      id: 'k1',
      title: 'Kept',
      status: 'done',
      kind: 'code',
      folderKept: 'folder',
      worktree: { path: '/wt/kept', branch: 'wt/kept', base: 'main', baseCommit: 'c0', workspaceId: 'ws-1' },
    });
    api.board.mockReturnValue(of(viewFor(task)));
    api.removeTaskFolder.mockReturnValue(of(taskView({ id: 'k1', title: 'Kept', status: 'done' })));
    const fixture = mount();
    fixture.componentInstance.selectedId.set('k1');
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    openActionsMenu(root);
    fixture.detectChanges();
    const row = menuRow(root, 'board-action-remove-folder');
    expect(row).not.toBeNull();
    row!.click();
    await flushBoard(fixture);
    expect(api.removeTaskFolder).toHaveBeenCalledWith('k1');

    api.removeTaskFolder.mockReturnValue(throwError(() => new Error('it holds work that is not committed')));
    openActionsMenu(harnessRoot(fixture));
    fixture.detectChanges();
    menuRow(harnessRoot(fixture), 'board-action-remove-folder')!.click();
    await flushBoard(fixture);
    expect(fixture.componentInstance.actionError()).toContain('it holds work that is not committed');
    expect(harnessRoot(fixture).querySelector('ngx-decaf-alert[data-testid="board-alert"]')).not.toBeNull();
  });

  it('says that the price is not known', async () => {
    const priced = taskView({ id: 'task-price', title: 'Priced', status: 'in_progress' });
    api.board.mockReturnValue(of(viewFor(priced)));
    api.aiCostRows.mockReturnValue(
      of([
        {
          provider: 'mock',
          model: 'mock-model',
          inputTokens: 100,
          outputTokens: 10,
          totalCost: 1,
          currency: 'USD',
          taskId: 'task-price',
          createdAt: 1700000000000,
          priceKnown: true,
        } as HarnessCostRow,
      ])
    );
    const known = mount();
    known.componentInstance.selectedId.set('task-price');
    await flushBoard(known);
    expect(harnessRoot(known).querySelector('[data-testid="board-price-unknown"]')).toBeNull();
    known.destroy();

    api.aiCostRows.mockReturnValue(
      of([
        {
          provider: 'mock',
          model: 'mock-model',
          inputTokens: 100,
          outputTokens: 10,
          totalCost: 0,
          currency: 'USD',
          taskId: 'task-price',
          createdAt: 1700000000000,
          priceKnown: false,
        } as HarnessCostRow,
      ])
    );
    const unknown = mount();
    unknown.componentInstance.selectedId.set('task-price');
    await flushBoard(unknown);
    const badge = harnessRoot(unknown).querySelector('ngx-decaf-badge[data-testid="board-price-unknown"]');
    expect(badge).not.toBeNull();
    expect(normalizeText(badge?.textContent)).toContain('harness.board.budget.priceUnknown');
  });

  it('the block of the cost has the parts of its map in order', async () => {
    const parts = (root: HTMLElement): string[] =>
      Array.from(
        root.querySelectorAll('[data-testid="board-drawer-cost"] [data-testid]'),
        (element) => element.getAttribute('data-testid') ?? ''
      );
    const capped = taskView({
      id: 'task-cost-map',
      title: 'Cost map',
      status: 'in_progress',
      rounds: 1,
      budgetUsd: 4,
    });
    api.board.mockReturnValue(of(viewFor(capped)));
    api.aiCostRows.mockReturnValue(
      of([
        {
          provider: 'mock',
          model: 'mock-model',
          inputTokens: 1000,
          outputTokens: 100,
          totalCost: 1,
          currency: 'USD',
          taskId: 'task-cost-map',
          createdAt: 1700000000000,
          priceKnown: true,
        } as HarnessCostRow,
      ])
    );
    const withCap = mount();
    withCap.componentInstance.selectedId.set('task-cost-map');
    await flushBoard(withCap);
    const root = harnessRoot(withCap);
    const order = parts(root);
    expect(order).toEqual([
      'board-cost-tokens',
      'board-cost-spent',
      'board-cost-cap',
      'board-cost-bar',
      'board-cost-left',
      'board-drawer-rounds',
      'board-budget-usd',
      'board-budget-tokens',
      'board-budget-save',
    ]);
    expect(root.querySelector('[data-testid="board-cost-bar"]')!.tagName).toBe('NGX-DECAF-PROGRESS');
    expect(root.querySelectorAll('[data-testid="board-drawer-cost"] ngx-decaf-label')).toHaveLength(2);
    expect(root.querySelectorAll('[data-testid="board-drawer-cost"] ngx-decaf-input')).toHaveLength(2);
    expect(root.querySelector('[data-testid="board-budget-save"]')!.tagName).toBe('NGX-DECAF-BUTTON');
    expect(normalizeText(root.querySelector('[data-testid="board-cost-cap"]')?.textContent)).toContain('$4.00');
    withCap.destroy();

    const plain = taskView({ id: 'task-no-cap', title: 'No cap', status: 'in_progress' });
    api.board.mockReturnValue(of(viewFor(plain)));
    const withoutCap = mount();
    withoutCap.componentInstance.selectedId.set('task-no-cap');
    await flushBoard(withoutCap);
    const noneRoot = harnessRoot(withoutCap);
    const noneOrder = parts(noneRoot);
    expect(noneOrder).not.toContain('board-cost-bar');
    expect(noneOrder.indexOf('board-cost-cap')).toBeLessThan(noneOrder.indexOf('board-budget-usd'));
    expect(normalizeText(noneRoot.querySelector('[data-testid="board-cost-cap"]')?.textContent)).toContain(
      'harness.board.drawer.noBudget'
    );
    withoutCap.destroy();

    const ended = taskView({ id: 'task-ended', title: 'Ended', status: 'done', budgetUsd: 4 });
    api.board.mockReturnValue(of(viewFor(ended)));
    const done = mount();
    done.componentInstance.selectedId.set('task-ended');
    await flushBoard(done);
    const doneRoot = harnessRoot(done);
    expect(doneRoot.querySelector('[data-testid="board-cost-cap"]')).not.toBeNull();
    expect(doneRoot.querySelector('[data-testid="board-cost-bar"]')).not.toBeNull();
    expect(doneRoot.querySelector('[data-testid="board-budget-usd"]')).toBeNull();
    expect(doneRoot.querySelector('[data-testid="board-budget-tokens"]')).toBeNull();
    expect(doneRoot.querySelector('[data-testid="board-budget-save"]')).toBeNull();
  });

  it('renders an em dash for a non-finite updatedAt instead of a NaN relative time', () => {
    const task = taskView({ id: 'task-stale', title: 'Broken clock', status: 'todo', updatedAt: Number.NaN });
    api.board.mockReturnValue(of(boardView([boardColumn('todo', ['todo'], [task])])));

    const fixture = mount();
    const root = harnessRoot(fixture);
    const card = root.querySelector('[data-testid="board-card-task-stale"]');

    expect(card).not.toBeNull();
    const meta = normalizeText(card?.textContent);
    expect(meta).toContain('—');
    expect(meta).not.toContain('NaN');
  });

  it('keeps the transition-button testids for every status', () => {
    const cases: Array<[TaskView['status'], string]> = [
      ['backlog', 'board-action-todo'],
      ['todo', 'board-action-in_progress'],
      ['blocked', 'board-action-retry'],
      ['in_progress', 'board-action-in_review'],
      ['in_review', 'board-action-approve'],
    ];
    api.board.mockReturnValue(
      of(
        boardView(
          cases.map(([status]) =>
            boardColumn(status, [status], [
              taskView({
                id: `task-${status}`,
                title: status,
                status,
                ...(status === 'in_review'
                  ? { waiting: { on: 'person' as const, who: 'person', why: 'Ready for approval' } }
                  : {}),
              }),
            ])
          )
        )
      )
    );

    const fixture = mount();
    const root = harnessRoot(fixture);

    for (const [status, testId] of cases) {
      fixture.componentInstance.selectedId.set(`task-${status}`);
      fixture.detectChanges();
      expect(root.querySelector(`[data-testid="${testId}"]`)).not.toBeNull();
    }
  });

  function mountRoutedTask(overrides: Partial<TaskView> = {}) {
    const task = taskView({
      id: 'task-route',
      title: 'Route this task',
      status: 'todo',
      ...overrides,
    });
    api.board.mockReturnValue(of(boardView([boardColumn(task.status, [task.status], [task])])));
    const fixture = mount();
    fixture.componentInstance.selectedId.set(task.id);
    fixture.detectChanges();
    return { task, fixture, root: harnessRoot(fixture) };
  }

  function openActionsMenu(root: HTMLElement): void {
    (root.querySelector('[data-testid="board-actions-more"] button') as HTMLButtonElement | null)?.click();
  }

  function menuRow(root: HTMLElement, testId: string): HTMLButtonElement | null {
    return root.querySelector(`[data-testid="${testId}"]`) as HTMLButtonElement | null;
  }

  function drawerButton(root: HTMLElement, testId: string): HTMLButtonElement | null {
    return root.querySelector(`[data-testid="${testId}"] button`) as HTMLButtonElement | null;
  }

  function drawerCombobox(root: HTMLElement, testId: string): HTMLElement | null {
    return root.querySelector(`[data-testid="${testId}"] [role="combobox"]`) as HTMLElement | null;
  }

  function drawerOptionLabels(
    fixture: ComponentFixture<HarnessBoardPage>,
    root: HTMLElement,
    testId: string
  ): string[] {
    const combobox = drawerCombobox(root, testId)!;
    combobox.click();
    fixture.detectChanges();
    const labels = Array.from(
      root.querySelectorAll<HTMLElement>(`[data-testid="${testId}"] [role="option"]`)
    ).map((option) => normalizeText(option.textContent));
    combobox.click();
    fixture.detectChanges();
    return labels;
  }

  function pickDrawerOption(
    fixture: ComponentFixture<HarnessBoardPage>,
    root: HTMLElement,
    testId: string,
    label: string
  ): void {
    const combobox = drawerCombobox(root, testId)!;
    combobox.click();
    fixture.detectChanges();
    const option = Array.from(
      root.querySelectorAll<HTMLElement>(`[data-testid="${testId}"] [role="option"]`)
    ).find((candidate) => normalizeText(candidate.textContent) === label);
    expect(option, `option ${label}`).toBeTruthy();
    option!.click();
    fixture.detectChanges();
  }

  async function flushBoard(fixture: ComponentFixture<HarnessBoardPage>): Promise<void> {
    for (let turn = 0; turn < 8; turn += 1) {
      await Promise.resolve();
      fixture.detectChanges();
    }
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('populates the agent and workflow pickers and gates the run buttons on a selection', () => {
    api.agents.mockReturnValue(of([agentProfileView({ id: 'agent-1', name: 'Routing Reviewer' })]));
    api.workflows.mockReturnValue(of([workflowView({ id: 'wf-1', name: 'Routing Notify' })]));

    const { fixture, root } = mountRoutedTask();

    expect(drawerOptionLabels(fixture, root, 'board-drawer-agent-select')).toEqual([
      'harness.board.drawer.chooseAgent',
      'Routing Reviewer',
    ]);
    const agentRun = drawerButton(root, 'board-route-agent');
    expect(agentRun?.disabled).toBe(true);

    pickDrawerOption(fixture, root, 'board-drawer-agent-select', 'Routing Reviewer');
    fixture.detectChanges();
    expect(agentRun?.disabled).toBe(false);

    expect(drawerOptionLabels(fixture, root, 'board-drawer-workflow-select')).toEqual([
      'harness.board.drawer.chooseWorkflow',
      'Routing Notify',
    ]);
    const workflowRun = drawerButton(root, 'board-route-workflow');
    expect(workflowRun?.disabled).toBe(true);

    pickDrawerOption(fixture, root, 'board-drawer-workflow-select', 'Routing Notify');
    fixture.detectChanges();
    expect(workflowRun?.disabled).toBe(false);
  });

  it('routes to the selected agent, shows the success feedback, and reloads the board', () => {
    api.agents.mockReturnValue(of([agentProfileView({ id: 'agent-1', name: 'Routing Reviewer' })]));
    api.routeTask.mockReturnValue(
      of(
        taskRouteView({
          taskId: 'task-route',
          target: 'agent',
          agentProfileId: 'agent-1',
          runStatus: 'running',
        })
      )
    );

    const { task, fixture, root } = mountRoutedTask();
    pickDrawerOption(fixture, root, 'board-drawer-agent-select', 'Routing Reviewer');
    fixture.detectChanges();

    drawerButton(root, 'board-route-agent')!.click();
    fixture.detectChanges();

    expect(api.routeTask).toHaveBeenCalledTimes(1);
    expect(api.routeTask).toHaveBeenCalledWith(task.id, {
      target: 'agent',
      agentProfileId: 'agent-1',
    });
    const status = root.querySelector('[data-testid="board-route-status"]');
    expect(normalizeText(status?.textContent)).toContain('harness.board.route.agentDone');
    expect(normalizeText(status?.textContent)).toContain('name=Routing Reviewer');
    expect(normalizeText(status?.textContent)).toContain('status=running');
    expect(root.querySelector('[data-testid="board-route-error"]')).toBeNull();
    expect(fixture.componentInstance.routeBusy()).toBe(false);
    expect(api.board).toHaveBeenCalledTimes(2);
  });

  it('routes to the selected workflow and shows the success feedback', () => {
    api.workflows.mockReturnValue(of([workflowView({ id: 'wf-1', name: 'Routing Notify' })]));
    api.routeTask.mockReturnValue(
      of(
        taskRouteView({
          taskId: 'task-route',
          target: 'workflow',
          workflowId: 'wf-1',
          runStatus: 'completed',
        })
      )
    );

    const { task, fixture, root } = mountRoutedTask();
    pickDrawerOption(fixture, root, 'board-drawer-workflow-select', 'Routing Notify');
    fixture.detectChanges();

    drawerButton(root, 'board-route-workflow')!.click();
    fixture.detectChanges();

    expect(api.routeTask).toHaveBeenCalledWith(task.id, {
      target: 'workflow',
      workflowId: 'wf-1',
    });
    const status = root.querySelector('[data-testid="board-route-status"]');
    expect(normalizeText(status?.textContent)).toContain('harness.board.route.workflowDone');
    expect(normalizeText(status?.textContent)).toContain('name=Routing Notify');
    expect(fixture.componentInstance.routeBusy()).toBe(false);
  });

  it('asks for the approval credential when routing to a wide agent', async () => {
    api.agents.mockReturnValue(of([agentProfileView({ id: 'agent-1', name: 'Routing Reviewer' })]));
    api.approvalAccess.mockReturnValue(of({ secret: 'token' }));
    api.routeTask
      .mockReturnValueOnce(
        throwError(() => ({ status: 401, error: '[ApprovalRequiredError][401] approval required' }))
      )
      .mockReturnValue(
        of(taskRouteView({ taskId: 'task-route', target: 'agent', agentProfileId: 'agent-1', runStatus: 'running' }))
      );
    const { task, fixture, root } = mountRoutedTask();
    pickDrawerOption(fixture, root, 'board-drawer-agent-select', 'Routing Reviewer');
    fixture.detectChanges();

    drawerButton(root, 'board-route-agent')!.click();
    await flushBoard(fixture);
    expect(root.querySelector('[data-testid="board-approval"]')).not.toBeNull();
    const input = root
      .querySelector('[data-testid="board-approval-token"]')!
      .querySelector('input') as HTMLInputElement;
    input.value = 'the-token';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await flushBoard(fixture);
    root.querySelector('[data-testid="board-approval-submit"]')!.querySelector('button')!.click();
    await flushBoard(fixture);

    expect(api.routeTask).toHaveBeenCalledTimes(2);
    expect(api.routeTask).toHaveBeenLastCalledWith(
      task.id,
      { target: 'agent', agentProfileId: 'agent-1' },
      { token: 'the-token' }
    );
    expect(root.querySelector('[data-testid="board-approval"]')).toBeNull();
  });

  it('asks for the approval credential when routing to a wide workflow', async () => {
    api.workflows.mockReturnValue(of([workflowView({ id: 'wf-1', name: 'Routing Notify' })]));
    api.approvalAccess.mockReturnValue(of({ secret: 'token' }));
    api.routeTask
      .mockReturnValueOnce(
        throwError(() => ({ status: 401, error: '[ApprovalRequiredError][401] approval required' }))
      )
      .mockReturnValue(
        of(taskRouteView({ taskId: 'task-route', target: 'workflow', workflowId: 'wf-1', runStatus: 'completed' }))
      );
    const { task, fixture, root } = mountRoutedTask();
    pickDrawerOption(fixture, root, 'board-drawer-workflow-select', 'Routing Notify');
    fixture.detectChanges();

    drawerButton(root, 'board-route-workflow')!.click();
    await flushBoard(fixture);
    expect(root.querySelector('[data-testid="board-approval"]')).not.toBeNull();
    const input = root
      .querySelector('[data-testid="board-approval-token"]')!
      .querySelector('input') as HTMLInputElement;
    input.value = 'the-token';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await flushBoard(fixture);
    root.querySelector('[data-testid="board-approval-submit"]')!.querySelector('button')!.click();
    await flushBoard(fixture);

    expect(api.routeTask).toHaveBeenCalledTimes(2);
    expect(api.routeTask).toHaveBeenLastCalledWith(
      task.id,
      { target: 'workflow', workflowId: 'wf-1' },
      { token: 'the-token' }
    );
    expect(root.querySelector('[data-testid="board-approval"]')).toBeNull();
  });

  it('asks for the approval credential when trying a blocked task again', async () => {
    api.approvalAccess.mockReturnValue(of({ secret: 'token' }));
    api.retryTask
      .mockReturnValueOnce(
        throwError(() => ({ status: 401, error: '[ApprovalRequiredError][401] approval required' }))
      )
      .mockReturnValue(of(taskView({ id: 'task-route', title: 'Route this task', status: 'in_progress' })));
    const { task, fixture, root } = mountRoutedTask({ status: 'blocked' });

    drawerButton(root, 'board-action-retry')!.click();
    await flushBoard(fixture);
    expect(root.querySelector('[data-testid="board-approval"]')).not.toBeNull();
    const input = root
      .querySelector('[data-testid="board-approval-token"]')!
      .querySelector('input') as HTMLInputElement;
    input.value = 'the-token';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await flushBoard(fixture);
    root.querySelector('[data-testid="board-approval-submit"]')!.querySelector('button')!.click();
    await flushBoard(fixture);

    expect(api.retryTask).toHaveBeenCalledTimes(2);
    expect(api.retryTask).toHaveBeenLastCalledWith(task.id, { token: 'the-token' });
    expect(root.querySelector('[data-testid="board-approval"]')).toBeNull();
  });

  it('surfaces a route failure through board-route-error', () => {
    api.agents.mockReturnValue(of([agentProfileView({ id: 'agent-1', name: 'Routing Reviewer' })]));
    api.routeTask.mockReturnValue(throwError(() => ({ status: 422, error: 'unknown-agent' })));

    const { fixture, root } = mountRoutedTask();
    pickDrawerOption(fixture, root, 'board-drawer-agent-select', 'Routing Reviewer');
    fixture.detectChanges();

    drawerButton(root, 'board-route-agent')!.click();
    fixture.detectChanges();

    const error = root.querySelector('[data-testid="board-route-error"]');
    expect(error?.getAttribute('role')).toBe('alert');
    expect(normalizeText(error?.textContent)).toContain('unknown-agent');
    expect(root.querySelector('[data-testid="board-route-status"]')).toBeNull();
    expect(fixture.componentInstance.routeBusy()).toBe(false);
  });

  it('renders readable 422 copy for the real server error body shape', () => {
    api.agents.mockReturnValue(of([agentProfileView({ id: 'agent-1', name: 'Routing Reviewer' })]));
    api.routeTask.mockReturnValue(
      throwError(() => ({
        name: 'HttpErrorResponse',
        status: 422,
        statusText: 'Unprocessable Entity',
        ok: false,
        url: 'http://127.0.0.1:3195/tasks/task-route/route',
        message: 'Http failure response for http://127.0.0.1:3195/tasks/task-route/route: 422 Unprocessable Entity',
        error: {
          status: 422,
          error: 'Error',
          timestamp: '2026-12-11T12:00:00.000Z',
          path: '/tasks/:id/route',
          method: 'POST',
        },
      }))
    );

    const { fixture, root } = mountRoutedTask();
    pickDrawerOption(fixture, root, 'board-drawer-agent-select', 'Routing Reviewer');
    fixture.detectChanges();

    drawerButton(root, 'board-route-agent')!.click();
    fixture.detectChanges();

    const error = root.querySelector('[data-testid="board-route-error"]');
    const text = normalizeText(error?.textContent);
    expect(error?.getAttribute('role')).toBe('alert');
    expect(text).toContain('The request could not be processed');
    expect(text).not.toContain('Http failure response');
    expect(text).not.toContain('422 Unprocessable Entity');
    expect(fixture.componentInstance.routeBusy()).toBe(false);
  });

  it('routes about the task to chat and navigates to the linked session', () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    api.routeTask.mockReturnValue(
      of(
        taskRouteView({
          taskId: 'task-route',
          target: 'chat',
          sessionId: 'session-42',
        })
      )
    );

    const { task, fixture, root } = mountRoutedTask({ workspaceId: 'workspace-9' });

    openActionsMenu(root);
    fixture.detectChanges();
    menuRow(root, 'board-route-chat')!.click();
    fixture.detectChanges();

    expect(api.routeTask).toHaveBeenCalledWith(task.id, {
      target: 'chat',
      title: `Task: ${task.title}`,
    });
    expect(navigate).toHaveBeenCalledWith(['/workspace', 'workspace-9'], {
      queryParams: { sessionId: 'session-42' },
    });
    expect(normalizeText(root.querySelector('[data-testid="board-route-status"]')?.textContent)).toContain(
      'harness.board.route.chatDone'
    );
    expect(fixture.componentInstance.routeBusy()).toBe(false);
  });

  it('clears the routing links of a routed task', () => {
    api.agents.mockReturnValue(of([agentProfileView({ id: 'agent-1', name: 'Routing Reviewer' })]));
    api.unrouteTask.mockReturnValue(
      of(
        taskView({
          id: 'task-route',
          title: 'Route this task',
          status: 'todo',
        })
      )
    );

    const { task, fixture, root } = mountRoutedTask({
      agentProfileId: 'agent-1',
    });

    openActionsMenu(root);
    fixture.detectChanges();
    const clear = menuRow(root, 'board-route-clear');
    expect(clear).not.toBeNull();
    clear!.click();
    fixture.detectChanges();

    expect(api.unrouteTask).toHaveBeenCalledWith(task.id);
    expect(fixture.componentInstance.routingAgentId()).toBe('');
    expect(normalizeText(root.querySelector('[data-testid="board-route-status"]')?.textContent)).toContain(
      'harness.board.route.cleared'
    );
    expect(api.board).toHaveBeenCalledTimes(2);
  });

  it('shows the open-session action for a chat-routed task and navigates to it', () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const { fixture, root } = mountRoutedTask({ sessionId: 'session-7', workspaceId: 'workspace-9' });

    const open = drawerButton(root, 'board-open-session');
    expect(open).not.toBeNull();
    open!.click();
    fixture.detectChanges();

    expect(navigate).toHaveBeenCalledWith(['/workspace', 'workspace-9'], {
      queryParams: { sessionId: 'session-7' },
    });
    expect(fixture.componentInstance.routeError()).toBeNull();
  });

  it('falls back to the legacy free-text assignee when no route exists', () => {
    const { fixture, root } = mountRoutedTask({ assignee: 'mara' });

    const assignee = root.querySelector('[data-testid="board-drawer-assignee"]');
    expect(normalizeText(assignee?.textContent)).toContain('mara');
    expect(root.querySelector('[data-testid="board-drawer-route-kind"]')).toBeNull();
    expect(root.querySelector('[data-testid="board-route-clear"]')).toBeNull();
    expect(
      fixture.componentInstance.routeKind(
        taskView({
          id: 'x',
          title: 'x',
          status: 'todo',
          assignee: 'mara',
        })
      )
    ).toBeNull();
  });

  it('resolves the routed agent name and falls back to the unassigned label', () => {
    api.agents.mockReturnValue(of([agentProfileView({ id: 'agent-1', name: 'Routing Reviewer' })]));

    const { fixture } = mountRoutedTask({ agentProfileId: 'agent-1' });

    expect(fixture.componentInstance.routeLabel(fixture.componentInstance.selectedTask()!)).toBe('Routing Reviewer');
    expect(fixture.componentInstance.routeKind(fixture.componentInstance.selectedTask()!)).toBe('agent');
    expect(fixture.componentInstance.routeLabel(taskView({ id: 'x', title: 'x', status: 'todo' }))).toBe(
      'harness.board.drawer.unassigned'
    );
  });

  it('the bar has the parts of its map in order', () => {
    const jira = taskView({
      id: 't-jira',
      title: 'Jira task',
      status: 'todo',
      source: 'jira',
      projectId: 'p-1',
      agentProfileId: 'agent-1',
      labels: ['qa'],
    });
    const local = taskView({ id: 't-local', title: 'Local task', status: 'todo', source: 'local', labels: ['ui'] });
    api.board.mockReturnValue(
      of({
        ...boardView(
          [boardColumn('todo', ['todo'], [jira, local])],
          [
            { id: 'local', title: 'Harness board', provider: 'local' },
            { id: 'jira-1', title: 'Jira', provider: 'jira' },
          ]
        ),
        labels: ['qa', 'ui'],
        costToday: { amounts: [{ amount: 6.42, currency: 'USD' }], priceKnown: true },
      })
    );
    api.agents.mockReturnValue(
      of([
        agentProfileView({ id: 'agent-1', name: 'Reviewer' }),
        agentProfileView({ id: 'agent-2', name: 'Unused Agent' }),
      ])
    );

    const fixture = mount({ workspaceId: 'workspace-1' });
    fixture.detectChanges();
    const root = harnessRoot(fixture);

    const order = [
      'board-title',
      'board-scope',
      'board-label-filter',
      'board-agent-filter',
      'board-source-filter',
      'board-text-filter',
      'board-shown',
      'board-cost-today',
      'board-sync-connect',
      'board-new-task',
    ];
    const els = order.map((id) => root.querySelector(`[data-testid="${id}"]`));
    order.forEach((id, index) => expect(els[index], id).not.toBeNull());
    for (let index = 1; index < els.length; index += 1) {
      expect(
        els[index - 1]!.compareDocumentPosition(els[index]!) & Node.DOCUMENT_POSITION_FOLLOWING,
        order[index]
      ).toBeTruthy();
    }
    expect(root.querySelector('[data-testid="board-title"]')!.tagName).toBe('H1');
    for (const id of ['board-scope', 'board-label-filter', 'board-agent-filter', 'board-source-filter', 'board-shown']) {
      expect(root.querySelector(`[data-testid="${id}"]`)!.tagName, id).toBe('NGX-DECAF-SELECT');
    }
    expect(root.querySelector('[data-testid="board-text-filter"]')!.tagName).toBe('NGX-DECAF-INPUT');
    expect(root.querySelector('[data-testid="board-cost-today"]')!.tagName).toBe('NGX-DECAF-BADGE');
    expect(root.querySelector('[data-testid="board-sync-connect"]')!.tagName).toBe('NGX-DECAF-BUTTON');
    expect(root.querySelector('[data-testid="board-new-task"]')!.tagName).toBe('NGX-DECAF-BUTTON');
    expect(normalizeText(root.querySelector('[data-testid="board-title"]')!.textContent)).toBe('harness.board.title');
    expect(normalizeText(root.querySelector('[data-testid="board-sync-connect"]')!.textContent)).toBe(
      'harness.board.toolbar.connect'
    );
    expect(drawerOptionLabels(fixture, root, 'board-label-filter')).toEqual([
      'harness.board.filter.allLabels',
      'qa',
      'ui',
    ]);
    expect(drawerOptionLabels(fixture, root, 'board-agent-filter')).toEqual([
      'harness.board.filter.allAgents',
      'harness.board.filter.noAgent',
      'Reviewer',
      'Unused Agent',
    ]);
    expect(drawerOptionLabels(fixture, root, 'board-shown')).toEqual([
      'harness.board.filter.onBoard',
      'harness.board.filter.putAway',
    ]);
  });

  it('keeps the filters in the address and clears them', () => {
    const routeParams = new Subject<ParamMap>();
    const emptyParams = convertToParamMap({});
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: {
        snapshot: {
          params: {},
          queryParams: {},
          paramMap: emptyParams,
          queryParamMap: emptyParams,
        },
        paramMap: of(emptyParams),
        queryParamMap: routeParams.asObservable(),
      },
    });
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const routed = taskView({
      id: 't-routed',
      title: 'Routed',
      status: 'todo',
      agentProfileId: 'agent-1',
      source: 'jira',
      labels: ['qa'],
    });
    const loose = taskView({ id: 't-loose', title: 'Loose', status: 'todo', source: 'local', labels: ['ui'] });
    api.board.mockImplementation((query: BoardQuery = {}) => {
      let tasks = [routed, loose];
      if (query.agentId === 'none') tasks = tasks.filter((task) => !task.agentProfileId);
      if (query.source) tasks = tasks.filter((task) => task.source === query.source);
      if (query.label) tasks = tasks.filter((task) => (task.labels ?? []).includes(query.label!));
      if (query.text) tasks = tasks.filter((task) => task.title.toLowerCase().includes(query.text!.toLowerCase()));
      return of({
        ...boardView(
          [boardColumn('todo', ['todo'], tasks)],
          [
            { id: 'local', title: 'Harness board', provider: 'local' },
            { id: 'jira', title: 'Jira', provider: 'jira' },
          ]
        ),
        labels: ['qa', 'ui'],
      });
    });
    api.agents.mockReturnValue(
      of([
        agentProfileView({ id: 'agent-1', name: 'Routing Reviewer' }),
        agentProfileView({ id: 'agent-2', name: 'Unused Agent' }),
      ])
    );

    const fixture = mount({ workspaceId: 'workspace-1' });
    const root = harnessRoot(fixture);
    const cards = (): Array<string | null> =>
      Array.from(root.querySelectorAll('[data-testid^="board-card-t-"]')).map((card) =>
        card.getAttribute('data-testid')
      );
    expect(cards()).toEqual(['board-card-t-routed', 'board-card-t-loose']);
    expect(drawerOptionLabels(fixture, root, 'board-agent-filter')).toEqual([
      'harness.board.filter.allAgents',
      'harness.board.filter.noAgent',
      'Routing Reviewer',
      'Unused Agent',
    ]);
    expect(drawerOptionLabels(fixture, root, 'board-source-filter')).toEqual([
      'harness.board.filter.allSources',
      'harness.board.source.jira',
      'harness.board.source.local',
    ]);
    expect(drawerOptionLabels(fixture, root, 'board-label-filter')).toEqual([
      'harness.board.filter.allLabels',
      'qa',
      'ui',
    ]);

    pickDrawerOption(fixture, root, 'board-agent-filter', 'harness.board.filter.noAgent');
    fixture.detectChanges();
    expect(fixture.componentInstance.agentFilter()).toBe('none');
    expect(cards()).toEqual(['board-card-t-loose']);
    expect(navigate).toHaveBeenCalledWith([], {
      queryParams: { agent: 'none' },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    expect(api.board).toHaveBeenLastCalledWith(
      expect.objectContaining({ workspaceId: 'workspace-1', agentId: 'none' })
    );

    routeParams.next(convertToParamMap({ agent: 'none', source: 'local', label: 'ui', q: 'loose' }));
    fixture.detectChanges();
    expect(fixture.componentInstance.sourceFilter()).toBe('local');
    expect(fixture.componentInstance.labelFilter()).toBe('ui');
    expect(fixture.componentInstance.textFilter()).toBe('loose');
    expect(api.board).toHaveBeenLastCalledWith(
      expect.objectContaining({
        workspaceId: 'workspace-1',
        agentId: 'none',
        source: 'local',
        label: 'ui',
        text: 'loose',
      })
    );
    expect(cards()).toEqual(['board-card-t-loose']);

    routeParams.next(convertToParamMap({ agent: 'none', source: 'local', label: 'ui', q: 'nothing' }));
    fixture.detectChanges();
    expect(root.querySelector('ngx-decaf-harness-settings-card[data-testid="board-no-result"]')).not.toBeNull();
    expect(normalizeText(root.querySelector('[data-testid="board-no-result"]')!.textContent)).toContain(
      'harness.board.filter.none'
    );

    (root.querySelector('[data-testid="board-filter-clear"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.agentFilter()).toBe('');
    expect(fixture.componentInstance.sourceFilter()).toBe('');
    expect(fixture.componentInstance.labelFilter()).toBe('');
    expect(fixture.componentInstance.textFilter()).toBe('');
    expect(navigate).toHaveBeenLastCalledWith([], {
      queryParams: { agent: null, source: null, label: null, q: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    const lastQuery = api.board.mock.calls.at(-1)?.[0] as BoardQuery;
    expect(lastQuery.workspaceId).toBe('workspace-1');
    expect(lastQuery.agentId).toBeUndefined();
    expect(lastQuery.source).toBeUndefined();
    expect(lastQuery.label).toBeUndefined();
    expect(lastQuery.text).toBeUndefined();
  });

  it('a filter keeps the progress of the subtasks whole', () => {
    const parent = taskView({
      id: 't-parent',
      title: 'Parent',
      status: 'in_progress',
      source: 'local',
      subtasks: { done: 1, total: 2 },
    });
    const childDone = taskView({ id: 't-child-done', title: 'Done child', status: 'done', parentId: 't-parent' });
    const childTodo = taskView({ id: 't-child-todo', title: 'Todo child', status: 'todo', parentId: 't-parent' });
    api.board.mockImplementation((query: BoardQuery = {}) =>
      of(
        boardView([
          boardColumn(
            'in_progress',
            ['in_progress'],
            query.agentId === 'none' ? [parent] : [parent, childDone, childTodo]
          ),
        ])
      )
    );
    api.agents.mockReturnValue(of([agentProfileView({ id: 'agent-1', name: 'Routing Reviewer' })]));

    const fixture = mount();
    const root = harnessRoot(fixture);
    pickDrawerOption(fixture, root, 'board-agent-filter', 'harness.board.filter.noAgent');
    fixture.detectChanges();

    expect(api.board).toHaveBeenLastCalledWith(expect.objectContaining({ agentId: 'none' }));
    const card = root.querySelector('[data-testid="board-card-t-parent"]');
    expect(card).not.toBeNull();
    expect(root.querySelector('[data-testid="board-card-t-child-done"]')).toBeNull();
    const progress = card!.querySelector('[data-testid="board-card-progress"]');
    expect(progress).not.toBeNull();
    expect(progress!.querySelector('ngx-decaf-progress')).not.toBeNull();
    expect(normalizeText(progress!.textContent)).toContain('1 / 2');
    expect(progress!.querySelector('[role="progressbar"]')!.getAttribute('aria-valuenow')).toBe('50');
  });

  it('a card has the parts of its map in order', () => {
    const task = taskView({
      id: 't-card',
      externalId: 'SAA-7',
      title: 'Card',
      status: 'in_progress',
      priority: 'critical',
      source: 'jira',
      agentProfileId: 'agent-1',
      openNeeds: 2,
      labels: ['qa', 'ui', 'a11y', 'extra'],
      subtasks: { done: 1, total: 2 },
    });
    const dividable = taskView({ id: 't-divide', title: 'Split me', status: 'todo' });
    api.board.mockReturnValue(
      of(
        boardView([
          boardColumn('in_progress', ['in_progress'], [task]),
          boardColumn('todo', ['todo'], [dividable]),
        ])
      )
    );
    api.agents.mockReturnValue(of([agentProfileView({ id: 'agent-1', name: 'Routing Reviewer' })]));
    api.aiCostRows.mockReturnValue(
      of([
        {
          provider: 'mock',
          model: 'm',
          inputTokens: 1,
          outputTokens: 1,
          totalCost: 1.5,
          currency: 'USD',
          taskId: 't-card',
          createdAt: Date.now(),
        } as HarnessCostRow,
      ])
    );

    const fixture = mount();
    fixture.detectChanges();
    const root = harnessRoot(fixture);
    const card = root.querySelector('[data-testid="board-card-t-card"]')!;
    const order = [
      '[data-slot="card-id"]',
      '[data-priority]',
      '[data-source]',
      '[data-slot="status-pill"]',
      '[data-slot="card-title"]',
      '[data-slot="card-meta"]',
      '[data-testid="board-card-labels"]',
      '[data-testid="board-card-progress"]',
      '[data-slot="avatar"]',
      '[data-slot="card-assignee"]',
      '[data-testid="board-card-needs"]',
      '[data-testid="board-card-cost"]',
    ];
    const els = order.map((selector) => card.querySelector(selector));
    order.forEach((selector, index) => expect(els[index], selector).not.toBeNull());
    for (let index = 1; index < els.length; index += 1) {
      expect(
        els[index - 1]!.compareDocumentPosition(els[index]!) & Node.DOCUMENT_POSITION_FOLLOWING,
        order[index]
      ).toBeTruthy();
    }
    expect(card.querySelector('[data-priority]')!.tagName).toBe('NGX-DECAF-BADGE');
    expect(card.querySelector('[data-priority]')!.getAttribute('data-priority')).toBe('critical');
    expect(card.querySelector('[data-source]')!.tagName).toBe('NGX-DECAF-BADGE');
    expect(card.querySelector('[data-slot="status-pill"]')!.tagName).toBe('NGX-DECAF-BADGE');
    expect(card.querySelector('[data-testid="board-card-progress"] ngx-decaf-progress')).not.toBeNull();
    expect(card.querySelector('[data-testid="board-card-needs"]')!.tagName).toBe('NGX-DECAF-BADGE');
    expect(card.querySelector('[data-testid="board-card-cost"]')!.tagName).toBe('NGX-DECAF-BADGE');
    const labels = Array.from(card.querySelectorAll('[data-testid="board-card-labels"] ngx-decaf-badge')).map((badge) =>
      normalizeText(badge.textContent)
    );
    expect(labels).toEqual(['qa', 'ui', 'a11y', '+1']);
    expect(normalizeText(card.querySelector('[data-testid="board-card-labels"]')!.textContent)).toContain('+1');
    const money = new Intl.NumberFormat([], { style: 'currency', currency: 'USD' }).format(1.5);
    expect(normalizeText(card.querySelector('[data-testid="board-card-cost"]')!.textContent)).toBe(money);
    expect(normalizeText(card.querySelector('[data-slot="card-meta"]')!.textContent)).toContain(
      'harness.board.card.subtasks'
    );
    const divideCard = root.querySelector('[data-testid="board-card-t-divide"]')!;
    const divide = divideCard.querySelector('[data-testid="board-card-divide"]');
    expect(divide).not.toBeNull();
    expect(divide!.tagName).toBe('NGX-DECAF-BUTTON');
    expect(divideCard.querySelector('[data-slot="card-assignee"]')).not.toBeNull();
  });

  it('a card that waits has one badge of state', () => {
    const waiting = taskView({
      id: 't-wait',
      title: 'Waits',
      status: 'in_review',
      waiting: { on: 'person', who: 'person', why: 'Ready for approval' },
    });
    const busy = taskView({ id: 't-run', title: 'Runs', status: 'in_progress' });
    api.board.mockReturnValue(
      of(
        boardView([
          boardColumn('in_review', ['in_review'], [waiting]),
          boardColumn('in_progress', ['in_progress'], [busy]),
        ])
      )
    );

    const fixture = mount();
    const root = harnessRoot(fixture);
    const waitingCard = root.querySelector('[data-testid="board-card-t-wait"]')!;
    const waitingBadge = waitingCard.querySelector('[data-testid="board-card-waiting"]');
    expect(waitingBadge).not.toBeNull();
    expect(normalizeText(waitingBadge!.textContent)).toContain('harness.board.waiting.person');
    expect(waitingCard.querySelector('[data-slot="status-pill"]')).toBeNull();

    const busyCard = root.querySelector('[data-testid="board-card-t-run"]')!;
    expect(busyCard.querySelector('[data-testid="board-card-waiting"]')).toBeNull();
    const status = busyCard.querySelector('[data-slot="status-pill"]');
    expect(status).not.toBeNull();
    expect(normalizeText(status!.textContent)).toContain('harness.board.status.in_progress');
  });

  it('a task that waits for its pull request says so, and one that waits for the person says that', () => {
    const pullRequest = taskView({
      id: 't-pr',
      title: 'Waits for merge',
      status: 'in_review',
      waiting: { on: 'external', who: 'pull-request', why: 'Pull request #1 is open' },
    });
    const person = taskView({
      id: 't-person',
      title: 'Waits for person',
      status: 'in_review',
      waiting: { on: 'external', who: 'person', why: 'Pull request #1 was merged, and the folder has work' },
    });
    api.board.mockReturnValue(
      of(
        boardView([
          boardColumn('in_review', ['in_review'], [pullRequest, person]),
        ])
      )
    );
    const fixture = mount();
    const root = harnessRoot(fixture);
    const prBadge = root.querySelector('[data-testid="board-card-t-pr"] [data-testid="board-card-waiting"]');
    expect(prBadge).not.toBeNull();
    expect(normalizeText(prBadge!.textContent)).toContain('harness.board.waiting.pullRequest');
    const personBadge = root.querySelector('[data-testid="board-card-t-person"] [data-testid="board-card-waiting"]');
    expect(personBadge).not.toBeNull();
    expect(normalizeText(personBadge!.textContent)).toContain('harness.board.waiting.person');
  });

  it('the cost of today comes from the server and says when a price is not known', () => {
    const task = taskView({ id: 't-cost', title: 'Cost task', status: 'todo' });
    api.board.mockReturnValue(
      of({
        ...viewFor(task),
        costToday: {
          amounts: [
            { amount: 0.25, currency: 'EUR' },
            { amount: 2, currency: 'USD' },
          ],
          priceKnown: false,
        },
      })
    );

    const fixture = mount();
    const root = harnessRoot(fixture);
    const badge = root.querySelector('ngx-decaf-badge[data-testid="board-cost-today"]');
    expect(badge).not.toBeNull();
    const usd = new Intl.NumberFormat([], { style: 'currency', currency: 'USD' }).format(2);
    const eur = new Intl.NumberFormat([], { style: 'currency', currency: 'EUR' }).format(0.25);
    const text = normalizeText(badge!.textContent);
    expect(text).toContain('harness.board.filter.today');
    expect(text).toContain(`${eur} · ${usd} harness.board.budget.priceUnknown`);

    api.board.mockReturnValue(of({ ...viewFor(task), costToday: { amounts: [], priceKnown: true } }));
    boardChanged();
    fixture.detectChanges();
    expect(normalizeText(root.querySelector('[data-testid="board-cost-today"]')!.textContent)).toContain(
      'amount=0'
    );
  });

  it('loading, empty and failure are of the kit', () => {
    const pending = new Subject<never>();
    api.board.mockReturnValue(pending.asObservable());
    const loading = mount();
    expect(harnessRoot(loading).querySelector('ngx-decaf-kanban-board')).not.toBeNull();
    expect(harnessRoot(loading).querySelector('.dcf-kanban-state-loading')).not.toBeNull();
    loading.destroy();

    TestBed.resetTestingModule();
    api = createFakeHarnessApi();
    boardChanged = () => undefined;
    TestBed.configureTestingModule({
      imports: [HarnessBoardPage],
      providers: [
        ...harnessTestProviders(api),
        mediaProvider(),
        { provide: HARNESS_PAGE_UPDATES, useValue: updates },
        { provide: HARNESS_BOARD_CONFIRM, useValue: confirmBoard },
      ],
    });
    api.board.mockReturnValue(of(boardView([])));
    const empty = mount();
    expect(harnessRoot(empty).querySelector('ngx-decaf-kanban-board')).not.toBeNull();
    expect(harnessRoot(empty).querySelector('.dcf-kanban-state-empty')).not.toBeNull();
    empty.destroy();

    TestBed.resetTestingModule();
    api = createFakeHarnessApi();
    boardChanged = () => undefined;
    TestBed.configureTestingModule({
      imports: [HarnessBoardPage],
      providers: [
        ...harnessTestProviders(api),
        mediaProvider(),
        { provide: HARNESS_PAGE_UPDATES, useValue: updates },
        { provide: HARNESS_BOARD_CONFIRM, useValue: confirmBoard },
      ],
    });
    api.board.mockReturnValue(throwError(() => ({ status: 500, error: 'boom' })));
    const failure = mount();
    const failureRoot = harnessRoot(failure);
    const alert = failureRoot.querySelector('ngx-decaf-alert[data-testid="board-error"]');
    expect(alert).not.toBeNull();
    expect(alert!.querySelector('[data-testid="board-retry"] button')).not.toBeNull();
  });

  it('has no WCAG A/AA axe violations with sources and a selected task', async () => {
    api.board.mockReturnValue(
      of(
        boardView(
          [boardColumn('in_progress', ['in_progress'], [runTask('in_progress')])],
          [{ id: 'jira-1', title: 'Jira', provider: 'jira' }]
        )
      )
    );

    const fixture = mount();
    fixture.componentInstance.selectedId.set('t1');
    fixture.detectChanges();

    await expectNoAxeViolations(harnessRoot(fixture));
  });

  it('renders every scalar theme slot through the rendered DOM', async () => {
    api.taskThread.mockReturnValue(
      of({
        rows: [
          {
            id: 'row-1',
            taskId: 'task-run',
            kind: 'message' as const,
            author: 'person',
            text: 'Started',
            createdAt: 1700000000000,
          },
        ],
        more: false,
      })
    );
    const fixture = mountRich();
    await fixture.whenStable();
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
    const theme = harnessBoardPageTheme;

    for (const slot of [
      theme.root,
      theme.header,
      theme.title,
      theme.toolbar,
      theme.workarea,
      theme.board,
      theme.filterScope,
      theme.filterAgent,
      theme.filterLabel,
      theme.filterSource,
      theme.filterText,
      theme.filterShown,
      theme.card,
      theme.cardBusy,
      theme.cardSelected,
      theme.cardTop,
      theme.cardId,
      theme.spacer,
      theme.cardTitle,
      theme.cardMeta,
      theme.labels,
      theme.subs,
      theme.cardFoot,
      theme.avatarSm,
      theme.cardAssignee,
      theme.drawer,
      theme.drawerHead,
      theme.drawerTitle,
      theme.drawerMeta,
      theme.dotSep,
      theme.drawerSection,
      theme.fieldLabel,
      theme.assignee,
      theme.avatar,
      theme.assigneeName,
      theme.routeChip,
      theme.graphNode,
      theme.graphIcon,
      theme.graphTitle,
      theme.timeline,
      theme.tl,
      theme.tlTime,
      theme.cost,
      theme.costRow,
      theme.costValue,
      theme.routeStatus,
      theme.routeError,
      theme.drawerText,
      theme.mono,
      theme.drawerActions,
    ]) {
      expectSlotRendered(fixture, slot);
    }

    fixture.componentInstance.selectedId.set('task-todo');
    fixture.detectChanges();
    expectSlotRendered(fixture, theme.select);

    api.board.mockReturnValue(of(boardView([])));
    fixture.componentInstance.agentFilter.set('none');
    fixture.componentInstance.sourceFilter.set('github');
    fixture.componentInstance.reload();
    fixture.detectChanges();
    expectSlotRendered(fixture, theme.noResultActions);
  });

  it('renders every keyed theme record entry through the rendered DOM', () => {
    const theme = harnessBoardPageTheme;

    const rich = mountRich();
    expectSlotRendered(rich, theme.routeTone.agent);
    expectSlotRendered(rich, theme.nodeTone.done);
    expectSlotRendered(rich, theme.nodeTone.in_progress);
    expectSlotRendered(rich, theme.nodeIcon.done);
    expectSlotRendered(rich, theme.nodeIcon.in_progress);

    // A tone must replace the neutral base colours, never stack over them: equal specificity
    // leaves the winner to the compiled Tailwind order and the neutral base wins (B1).
    expectToneExclusive(rich, theme.nodeTone.done, theme.graphNode);
    expectToneExclusive(rich, theme.nodeTone.in_progress, theme.graphNode);
    expectToneExclusive(rich, theme.nodeIcon.done, theme.graphIcon);
    expectToneExclusive(rich, theme.nodeIcon.in_progress, theme.graphIcon);
    rich.componentInstance.selectedId.set('task-done');
    rich.detectChanges();

    // The composed bases are stripped of the family their tones paint.
    expect(colourTokens(theme.routeChip)).toEqual([]);

    const workflowTask = taskView({ id: 'task-wf', title: 'Workflow task', status: 'todo', workflowId: 'wf-1' });
    api.board.mockReturnValue(of(boardView([boardColumn('todo', ['todo'], [workflowTask])])));
    api.workflows.mockReturnValue(of([workflowView({ id: 'wf-1', name: 'Routing Notify' })]));
    const workflowFixture = mount();
    workflowFixture.componentInstance.selectedId.set('task-wf');
    workflowFixture.detectChanges();
    expectSlotRendered(workflowFixture, theme.routeTone.workflow);

    const chatTask = taskView({ id: 'task-chat', title: 'Chat task', status: 'todo', sessionId: 'session-9' });
    api.board.mockReturnValue(of(boardView([boardColumn('todo', ['todo'], [chatTask])])));
    const chatFixture = mount();
    chatFixture.componentInstance.selectedId.set('task-chat');
    chatFixture.detectChanges();
    expectSlotRendered(chatFixture, theme.routeTone.chat);
  });

  it('exposes the IDecafComponent surface and joins caller classes on the root slot', () => {
    api.board.mockReturnValue(of(boardView([])));
    const mounted = mount({ className: 'caller-class' });
    const component = mounted.componentInstance;

    expect(isSignal(component.className)).toBe(true);
    expect(isSignal(component.uid)).toBe(true);
    expect(isSignal(component.locale)).toBe(true);
    expect(isSignal(component.refreshing)).toBe(true);
    expect(isSignal(component.elementClass)).toBe(true);
    expect(component.uid()).toMatch(/^dcf-harness-board-page-/);

    const root = harnessRoot(mounted).querySelector('[data-testid="board-page"]') as HTMLElement;
    expect(root.classList.contains('caller-class')).toBe(true);
    expect(root.classList.contains('dcf-harness-board-page')).toBe(true);
  });

  it('follows the media service dark palette and honours enableDarkMode', () => {
    api.board.mockReturnValue(of(boardView([])));
    const mounted = mount();
    const host = harnessRoot(mounted);
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);

    mediaDark.set(true);
    mounted.detectChanges();
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(true);

    mounted.componentRef.setInput('enableDarkMode', false);
    mounted.detectChanges();
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
  });

  it('shows the commands before approving them', () => {
    const task = taskView({
      id: 't-checks',
      title: 'Checks task',
      status: 'in_review',
      waiting: {
        on: 'checks',
        who: 'person',
        why: 'The checks of the repository changed. Look at them and approve.',
      },
    });
    const view: ChecksView = {
      workspaceId: 'w1',
      source: 'file',
      setupMinutes: 30,
      checks: [],
      file: {
        hash: 'abc123',
        approved: false,
        setup: 'npm ci',
        checks: [{ name: 'types', run: 'npx tsc --noEmit', minutes: 10 }],
      },
    };
    api.board.mockReturnValue(of(boardView([boardColumn('in_review', ['in_review'], [task])])));
    api.taskChecks.mockReturnValue(of(view));
    api.approveTaskChecks.mockReturnValue(
      of(taskView({ id: task.id, title: task.title, status: 'in_progress' }))
    );
    const fixture = mount();
    const root = harnessRoot(fixture);
    fixture.componentInstance.selectedId.set(task.id);
    fixture.detectChanges();
    const open = drawerButton(root, 'board-approve-checks');
    expect(open).not.toBeNull();
    open!.click();
    fixture.detectChanges();
    expect(api.taskChecks).toHaveBeenCalledWith(task.id);
    expect(normalizeText(root.querySelector('[data-testid="board-checks-about"]')?.textContent)).toContain(
      'harness.board.checks.about'
    );
    const window = normalizeText(root.querySelector('[data-testid="board-checks-window"]')?.textContent);
    expect(window).toContain('harness.board.checks.setup n=30');
    expect(window).toContain('npm ci');
    expect(window).toContain('harness.board.checks.check n=10 name=types');
    expect(window).toContain('npx tsc --noEmit');
    expect(root.querySelector('[data-testid="board-checks-setup"]')?.tagName).toBe(
      'NGX-DECAF-HARNESS-CHAT-CODE-BLOCK'
    );
    const approve = root.querySelector('[data-testid="board-checks-approve"] button') as HTMLButtonElement | null;
    expect(approve).not.toBeNull();
    const boardCalls = api.board.mock.calls.length;
    approve!.click();
    fixture.detectChanges();
    expect(api.approveTaskChecks).toHaveBeenCalledWith(task.id, 'abc123');
    expect(fixture.componentInstance.checksOpen()).toBe(false);
    expect(api.board.mock.calls.length).toBeGreaterThan(boardCalls);
  });

  it('the window of the checks has the parts of its map in order', () => {
    const task = taskView({
      id: 't-order',
      title: 'Order task',
      status: 'in_review',
      waiting: { on: 'checks', who: 'person', why: 'Changed' },
    });
    const view: ChecksView = {
      workspaceId: 'w1',
      source: 'file',
      setupMinutes: 30,
      checks: [],
      file: {
        hash: 'hash-one',
        approved: false,
        setup: 'npm ci',
        checks: [{ name: 'types', run: 'npx tsc --noEmit', minutes: 10 }],
      },
    };
    api.board.mockReturnValue(of(boardView([boardColumn('in_review', ['in_review'], [task])])));
    api.taskChecks.mockReturnValue(of(view));
    const fixture = mount();
    const root = harnessRoot(fixture);
    const parts = (wanted: string[]) =>
      Array.from(root.querySelectorAll<HTMLElement>('[data-testid]'))
        .map((element) => element.getAttribute('data-testid') ?? '')
        .filter((id) => wanted.includes(id) || (wanted.includes('board-checks-item-') && id.startsWith('board-checks-item-')));
    const map = [
      'board-checks-about',
      'board-checks-setup',
      'board-checks-item-',
      'board-checks-cancel',
      'board-checks-approve',
    ];
    fixture.componentInstance.openChecks(task);
    fixture.detectChanges();
    expect(parts(map)).toEqual([
      'board-checks-about',
      'board-checks-setup',
      'board-checks-item-types',
      'board-checks-cancel',
      'board-checks-approve',
    ]);
    expect(root.querySelector('[data-testid="board-checks-about"]')?.tagName).toBe('P');
    expect(root.querySelector('[data-testid="board-checks-setup"]')?.tagName).toBe(
      'NGX-DECAF-HARNESS-CHAT-CODE-BLOCK'
    );
    expect(root.querySelector('[data-testid="board-checks-item-types"]')?.tagName).toBe(
      'NGX-DECAF-HARNESS-CHAT-CODE-BLOCK'
    );
    expect(root.querySelector('[data-testid="board-checks-cancel"]')?.tagName).toBe('NGX-DECAF-BUTTON');
    expect(root.querySelector('[data-testid="board-checks-approve"]')?.tagName).toBe('NGX-DECAF-BUTTON');
    expect(root.querySelector('[data-testid="board-checks-cancel"]')?.closest('[data-testid="dialog-footer"]')).not.toBeNull();

    const wrong: ChecksView = {
      workspaceId: 'w1',
      source: 'file',
      setupMinutes: 30,
      checks: [],
      file: { hash: '', approved: false, error: 'The file is a link', checks: [] },
    };
    api.taskChecks.mockReturnValue(of(wrong));
    fixture.componentInstance.loadChecks();
    fixture.detectChanges();
    expect(parts(['board-checks-file-error', 'board-checks-about', 'board-checks-cancel', 'board-checks-approve'])).toEqual([
      'board-checks-file-error',
      'board-checks-about',
      'board-checks-cancel',
    ]);
    const alert = root.querySelector('[data-testid="board-checks-file-error"]');
    expect(normalizeText(alert?.textContent)).toContain('harness.board.checks.failed');
    expect(normalizeText(alert?.textContent)).toContain('reason=The file is a link');
    expect(root.querySelector('[data-testid="board-checks-approve"]')).toBeNull();
    expect(root.querySelector('[data-testid="board-checks-cancel"]')).not.toBeNull();
  });

  it('shows each action only when it applies', () => {
    const waiting = { on: 'person' as const, who: 'person', why: 'Ready for approval' };
    const cases: Array<{ name: string; task: TaskView; main: string | null; menu: string[] }> = [
      {
        name: 'review held',
        task: taskView({ id: 'a1', title: 'Held', status: 'in_review', holder: 'agentic-1', waiting }),
        main: null,
        menu: ['board-route-chat', 'board-action-cancel'],
      },
      {
        name: 'waiting for an answer',
        task: taskView({
          id: 'a2',
          title: 'Asking',
          status: 'in_review',
          waiting: { on: 'person', who: 'person', why: 'Ready', messageId: 'q1' },
        }),
        main: null,
        menu: ['board-route-chat', 'board-action-cancel'],
      },
      {
        name: 'approve with no team',
        task: taskView({ id: 'a3', title: 'Approve', status: 'in_review', waiting }),
        main: 'board-action-approve',
        menu: ['board-action-changes', 'board-route-chat', 'board-action-cancel'],
      },
      {
        name: 'approve of a code task of a team',
        task: taskView({ id: 'a4', title: 'Code', status: 'in_review', kind: 'code', teamId: 'team-1', waiting }),
        main: 'board-action-approve',
        menu: ['board-action-changes', 'board-action-review', 'board-action-cancel'],
      },
      {
        name: 'waiting for the person outside',
        task: taskView({
          id: 'a4p',
          title: 'Merged with work',
          status: 'in_review',
          waiting: { on: 'external', who: 'person', why: 'Approve to open another one' },
        }),
        main: 'board-action-approve',
        menu: ['board-action-changes', 'board-route-chat', 'board-action-cancel'],
      },
      {
        name: 'waiting for its pull request',
        task: taskView({
          id: 'a4q',
          title: 'Pull request',
          status: 'in_review',
          waiting: { on: 'external', who: 'pull-request', why: 'Pull request #1 is open' },
        }),
        main: null,
        menu: ['board-action-changes', 'board-route-chat', 'board-action-cancel'],
      },
      {
        name: 'waiting for the program to send',
        task: taskView({
          id: 'a4r',
          title: 'Sending',
          status: 'in_review',
          waiting: { on: 'external', who: 'program', why: 'Sending the work to pull request #1' },
        }),
        main: null,
        menu: ['board-route-chat', 'board-action-cancel'],
      },
      {
        name: 'blocked',
        task: taskView({ id: 'a5', title: 'Blocked', status: 'blocked' }),
        main: 'board-action-retry',
        menu: ['board-route-chat', 'board-action-cancel'],
      },
      {
        name: 'folder of the person',
        task: taskView({
          id: 'a6',
          title: 'Folder',
          status: 'todo',
          waiting: { on: 'folder', who: 'person', why: 'The folder is gone' },
        }),
        main: 'board-action-retry',
        menu: ['board-action-in_progress', 'board-route-chat', 'board-action-cancel'],
      },
      {
        name: 'running agent',
        task: taskView({ id: 'a7', title: 'Running', status: 'in_progress', holder: 'flow-1' }),
        main: 'board-action-in_review',
        menu: ['board-action-stop', 'board-route-chat', 'board-action-cancel'],
      },
      {
        name: 'todo with no team',
        task: taskView({ id: 'a8', title: 'Todo', status: 'todo' }),
        main: 'board-action-in_progress',
        menu: ['board-route-chat', 'board-action-cancel'],
      },
      {
        name: 'done',
        task: taskView({ id: 'a9', title: 'Done', status: 'done' }),
        main: null,
        menu: ['board-route-chat'],
      },
      {
        name: 'done with a kept folder',
        task: taskView({ id: 'a10', title: 'Kept', status: 'done', folderKept: 'folder' }),
        main: null,
        menu: ['board-action-remove-folder', 'board-route-chat'],
      },
    ];
    for (const entry of cases) {
      api.board.mockReturnValue(of(viewFor(entry.task)));
      const fixture = mount();
      fixture.componentInstance.selectedId.set(entry.task.id);
      fixture.detectChanges();
      const root = harnessRoot(fixture);
      const main = root.querySelector('[data-testid^="board-action-"]');
      expect(main?.getAttribute('data-testid') ?? null, entry.name).toBe(entry.main);
      if (!entry.menu.length) continue;
      openActionsMenu(root);
      fixture.detectChanges();
      const rows = Array.from(
        root.querySelectorAll('[data-testid="board-actions-menu"] [role="menuitem"]'),
        (row) => row.getAttribute('data-testid')
      );
      expect(rows, entry.name).toEqual(entry.menu);
      fixture.destroy();
    }
  });

  it('shows the criteria, the change and a failed check with its lines', async () => {
    const task = taskView({
      id: 'a1',
      title: 'Evidence',
      status: 'in_review',
      kind: 'code',
      acceptance: ['It builds', 'It tests'],
      waiting: { on: 'person', who: 'person', why: 'Ready for approval' },
    });
    api.board.mockReturnValue(of(viewFor(task)));
    const evidence: TaskEvidence = {
      checks: [{ name: 'tests', result: 'fail', seconds: 3, tail: 'first line\nsecond line' }],
      verdicts: [],
      change: { stat: '1 file changed', files: ['a.ts'], patch: 'diff --git a/a.ts b/a.ts' },
    };
    api.taskEvidence.mockReturnValue(of(evidence));
    const fixture = mount();
    fixture.componentInstance.selectedId.set(task.id);
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    const criteria = normalizeText(root.querySelector('[data-testid="board-drawer-acceptance"]')?.textContent);
    expect(criteria).toContain('harness.board.drawer.acceptance');
    expect(criteria).toContain('It builds');
    expect(criteria).toContain('It tests');
    const change = normalizeText(root.querySelector('[data-testid="board-drawer-change"]')?.textContent);
    expect(change).toContain('diff --git a/a.ts b/a.ts');
    const checks = normalizeText(root.querySelector('[data-testid="board-drawer-evidence"]')?.textContent);
    expect(checks).toContain('tests: fail');
    expect(checks).toContain('first line');
  });

  it('opens the whole log of a check', async () => {
    const task = taskView({
      id: 'a1',
      title: 'Check log',
      status: 'in_review',
      kind: 'code',
      workspaceId: 'w1',
    });
    api.board.mockReturnValue(of(viewFor(task)));
    api.taskEvidence.mockReturnValue(
      of({
        checks: [{ name: 'tests', result: 'fail', seconds: 3, tail: 'last line', run: 'run-1' }],
        verdicts: [],
      })
    );
    api.workspaceCheckLog.mockReturnValue(of({ log: 'whole log\nsecond', cut: true }));
    const fixture = mount();
    fixture.componentInstance.selectedId.set(task.id);
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    const host = root.querySelector('[data-testid="board-check-log"]') as HTMLElement | null;
    expect(host).not.toBeNull();
    const label = host!.getAttribute('aria-label') ?? host!.querySelector('button')?.getAttribute('aria-label') ?? '';
    expect(label).toContain('tests');
    ((host!.querySelector('button') ?? host) as HTMLButtonElement).click();
    await flushBoard(fixture);
    expect(api.workspaceCheckLog).toHaveBeenCalledWith('w1', 'run-1');
    expect(root.querySelector('[data-testid="board-check-log-text"]')?.textContent).toBe('whole log\nsecond');
    const header = normalizeText(root.querySelector('[data-testid="dialog-header"]')?.textContent);
    expect(header).toContain('harness.board.checks.log');
    expect(header).toContain('harness.board.checks.logCut');
    const close = root.querySelector('[data-testid="board-check-log-text-close"]') as HTMLElement | null;
    expect(close).not.toBeNull();
    ((close!.querySelector('button') ?? close) as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="board-check-log-text"]')).toBeNull();
  });

  it('a log no longer kept shows its last lines', async () => {
    const task = taskView({
      id: 'a2',
      title: 'Gone log',
      status: 'in_review',
      kind: 'code',
      workspaceId: 'w1',
    });
    api.board.mockReturnValue(of(viewFor(task)));
    api.taskEvidence.mockReturnValue(
      of({
        checks: [{ name: 'tests', result: 'fail', seconds: 3, tail: 'tail one\ntail two', run: 'run-gone' }],
        verdicts: [],
      })
    );
    api.workspaceCheckLog.mockReturnValue(throwError(() => ({ status: 404, error: { message: 'no run' } })));
    const fixture = mount();
    fixture.componentInstance.selectedId.set(task.id);
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    const host = root.querySelector('[data-testid="board-check-log"]') as HTMLElement;
    ((host.querySelector('button') ?? host) as HTMLButtonElement).click();
    await flushBoard(fixture);
    expect(root.querySelector('[data-testid="board-check-log-text"]')?.textContent).toBe('tail one\ntail two');
    const header = normalizeText(root.querySelector('[data-testid="dialog-header"]')?.textContent);
    expect(header).toContain('harness.board.checks.logGone');
    expect(root.querySelector('[data-testid="board-alert"]')).toBeNull();
  });

  it('a check with no run has no button', async () => {
    const task = taskView({
      id: 'a3',
      title: 'No run',
      status: 'in_review',
      kind: 'code',
      workspaceId: 'w1',
    });
    api.board.mockReturnValue(of(viewFor(task)));
    api.taskEvidence.mockReturnValue(
      of({ checks: [{ name: 'types', result: 'pass', seconds: 1 }], verdicts: [] })
    );
    const fixture = mount();
    fixture.componentInstance.selectedId.set(task.id);
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    expect(normalizeText(root.querySelector('[data-testid="board-drawer-evidence"]')?.textContent)).toContain(
      'types: pass'
    );
    expect(root.querySelector('[data-testid="board-check-log"]')).toBeNull();
  });

  it('draws the alert and Retry when a refresh fails over what was read', async () => {
    const task = taskView({ id: 'r1', title: 'Refresh', status: 'in_review', revision: 1 });
    api.board.mockReturnValue(of(viewFor(task)));
    api.taskEvidence.mockReturnValue(
      of({ checks: [], verdicts: [], change: { stat: '1 file', files: ['a.ts'], patch: 'diff --git a/a.ts b/a.ts' } })
    );
    api.taskThread.mockReturnValue(
      of({
        rows: [
          {
            id: 'row-1',
            taskId: 'r1',
            kind: 'message' as const,
            author: 'person',
            text: 'Started',
            createdAt: 1700000000000,
          },
        ],
        more: false,
      })
    );
    const fixture = mount();
    fixture.componentInstance.selectedId.set(task.id);
    await flushBoard(fixture);
    let root = harnessRoot(fixture);
    expect(root.querySelector('[data-testid="board-drawer-error"]')).toBeNull();
    expect(normalizeText(root.querySelector('[data-testid="board-drawer-change"]')?.textContent)).toContain(
      'diff --git a/a.ts b/a.ts'
    );
    api.taskEvidence.mockReturnValue(throwError(() => ({ status: 500, error: 'failed again' })));
    api.board.mockReturnValue(of(viewFor(taskView({ id: 'r1', title: 'Refresh', status: 'in_review', revision: 2 }))));
    fixture.componentInstance.reload();
    await flushBoard(fixture);
    root = harnessRoot(fixture);
    expect(root.querySelector('[data-testid="board-drawer-error"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="board-drawer-retry"]')).not.toBeNull();
    const change = root.querySelector('[data-testid="board-drawer-change"]') as HTMLElement;
    expect(normalizeText(change.textContent)).not.toContain('diff --git a/a.ts b/a.ts');
    const activity = root.querySelector('[data-testid="board-drawer-activity"]') as HTMLElement;
    expect(normalizeText(activity.textContent)).not.toContain('Started');
  });

  it('asks for changes with a text, and refuses an empty one', () => {
    const task = taskView({
      id: 'a1',
      title: 'Changes',
      status: 'in_review',
      waiting: { on: 'person', who: 'person', why: 'Ready for approval' },
    });
    api.board.mockReturnValue(of(viewFor(task)));
    api.requestTaskChanges.mockReturnValue(of(taskView({ id: 'a1', title: 'Changes', status: 'in_progress' })));
    const fixture = mount();
    fixture.componentInstance.selectedId.set(task.id);
    fixture.detectChanges();
    const root = harnessRoot(fixture);
    openActionsMenu(root);
    fixture.detectChanges();
    menuRow(root, 'board-action-changes')!.click();
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="board-changes"]')).not.toBeNull();
    const send = () => root.querySelector('[data-testid="board-changes-send"] button') as HTMLButtonElement | null;
    expect(send()?.disabled).toBe(true);
    fixture.componentInstance.sendChanges();
    expect(api.requestTaskChanges).not.toHaveBeenCalled();
    fixture.componentInstance['changesText'].set('Add the test');
    fixture.detectChanges();
    expect(send()?.disabled).toBe(false);
    send()!.click();
    fixture.detectChanges();
    expect(api.requestTaskChanges).toHaveBeenCalledWith('a1', 'Add the test');
    expect(fixture.componentInstance.changesOpen()).toBe(false);
  });

  it('the actions are at the right', () => {
    const task = taskView({
      id: 'a1',
      title: 'Actions',
      status: 'in_review',
      sessionId: 'session-1',
      waiting: { on: 'person', who: 'person', why: 'Ready for approval' },
    });
    api.board.mockReturnValue(of(viewFor(task)));
    const fixture = mount();
    fixture.componentInstance.selectedId.set(task.id);
    fixture.detectChanges();
    const root = harnessRoot(fixture);
    const main = root.querySelector('[data-testid="board-action-approve"]') as HTMLElement;
    const row = main.closest(`.${'justify-end'}`) as HTMLElement | null;
    expect(row).not.toBeNull();
    const ids = Array.from(row!.querySelectorAll('[data-testid]'), (element) =>
      element.getAttribute('data-testid')
    );
    expect(ids.indexOf('board-actions-more')).toBeLessThan(ids.indexOf('board-open-session'));
    expect(ids.indexOf('board-open-session')).toBeLessThan(ids.indexOf('board-action-approve'));
    expect(row!.lastElementChild?.getAttribute('data-testid')).toBe('board-action-approve');
  });

  it('a finished task shows what changed', async () => {
    const done = taskView({ id: 'a1', title: 'Done', status: 'done', hasSummary: true });
    api.board.mockReturnValue(of(viewFor(done)));
    api.taskEvidence.mockReturnValue(
      of({
        checks: [],
        verdicts: [],
        finished: {
          at: 1700000000000,
          into: 'main',
          base: 'c0',
          commits: 2,
          files: [{ path: 'a.ts', added: 3, removed: 1 }],
          checks: [],
          rounds: 1,
        },
      })
    );
    const fixture = mount();
    fixture.componentInstance.selectedId.set(done.id);
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    expect(normalizeText(root.querySelector('[data-testid="board-summary"]')?.textContent)).toContain(
      'harness.board.drawer.summary'
    );
    expect(normalizeText(root.querySelector('[data-testid="board-summary-files"]')?.textContent)).toContain('a.ts');
    expect(root.querySelector('[data-testid="board-message"]')).toBeNull();
    fixture.destroy();

    const old = taskView({ id: 'a2', title: 'Old', status: 'done' });
    api.board.mockReturnValue(of(viewFor(old)));
    api.taskEvidence.mockReturnValue(of({ checks: [], verdicts: [] }));
    const second = mount();
    second.componentInstance.selectedId.set(old.id);
    await flushBoard(second);
    const secondRoot = harnessRoot(second);
    expect(normalizeText(secondRoot.querySelector('[data-testid="board-summary-none"]')?.textContent)).toContain(
      'harness.board.drawer.summaryNone'
    );
  });

  it('stops an agent and says what waits', () => {
    const running = taskView({ id: 'a1', title: 'Running', status: 'in_progress', holder: 'flow-1' });
    api.board.mockReturnValue(of(viewFor(running)));
    api.stopTask.mockReturnValue(of(taskView({ id: 'a1', title: 'Running', status: 'blocked' })));
    const first = mount();
    first.componentInstance.selectedId.set(running.id);
    first.detectChanges();
    const firstRoot = harnessRoot(first);
    openActionsMenu(firstRoot);
    first.detectChanges();
    menuRow(firstRoot, 'board-action-stop')!.click();
    first.detectChanges();
    expect(api.stopTask).toHaveBeenCalledWith('a1');
    first.destroy();

    const stopped = taskView({
      id: 'a2',
      title: 'Stopped',
      status: 'blocked',
      stoppedBy: 'person',
      held: 2,
      agentProfileId: 'agent-1',
      waiting: { on: 'person', who: 'person', why: 'Stopped by the person' },
    });
    api.board.mockReturnValue(of(viewFor(stopped)));
    const second = mount();
    second.componentInstance.selectedId.set(stopped.id);
    second.detectChanges();
    const secondRoot = harnessRoot(second);
    expect(normalizeText(secondRoot.querySelector('[data-testid="board-card-reason"]')?.textContent)).toContain(
      'harness.board.reason.held'
    );
    expect(normalizeText(secondRoot.querySelector('[data-testid="board-card-reason"]')?.textContent)).toContain('n=2');
    expect(normalizeText(secondRoot.querySelector('[data-testid="board-message"]')?.textContent)).toContain(
      'harness.board.drawer.messageHeld'
    );
  });

  it('opens the conversation of a review', async () => {
    const removeSlots = registerPanelSlots(BOARD_SLOTS);
    const removePanels = registerPluginPanels(
      [TestTaskConversationPanel],
      TestBed.inject(EnvironmentInjector)
    );
    try {
      const task = taskView({
        id: 'a1',
        title: 'Reviewed',
        status: 'in_review',
        sessionId: 'run-1',
        runId: 'run-1',
        waiting: { on: 'person', who: 'person', why: 'Ready for approval' },
      });
      api.board.mockReturnValue(of(viewFor(task)));
      const rows: TaskMessageView[] = [
        {
          id: 'v1',
          taskId: 'a1',
          kind: 'verdict',
          author: 'reviewer-1',
          text: 'VERDICT: APPROVE',
          facts: { verdict: 'approve', round: 1, sessionId: 'review-session-9' },
          createdAt: 1700000000000,
        },
      ];
      api.taskThread.mockReturnValue(of({ rows, more: false }));
      const fixture = mount();
      fixture.componentInstance.selectedId.set(task.id);
      await flushBoard(fixture);
      const root = harnessRoot(fixture);
      (root.querySelector('[data-testid="board-open-session"]') as HTMLElement).click();
      fixture.detectChanges();
      await vi.waitFor(async () => {
        await fixture.whenStable();
        fixture.detectChanges();
        expect(
          normalizeText(root.querySelector('[data-testid="test-conversation-session"]')?.textContent)
        ).toBe('run-1');
      });
      fixture.componentInstance.closeConversation();
      fixture.detectChanges();
      (root.querySelector('[data-testid="board-thread-review-v1"]') as HTMLElement).click();
      fixture.detectChanges();
      await vi.waitFor(async () => {
        await fixture.whenStable();
        fixture.detectChanges();
        expect(
          normalizeText(root.querySelector('[data-testid="test-conversation-session"]')?.textContent)
        ).toBe('review-session-9');
      });
    } finally {
      removePanels();
      removeSlots();
    }
  });

  it('the drawer has the parts of its map in order', async () => {
    const order = (root: HTMLElement, names: string[]): string[] => {
      const drawer = root.querySelector('[data-testid="board-drawer"]') as HTMLElement;
      const all = Array.from(drawer.querySelectorAll('[data-testid]'), (element) =>
        element.getAttribute('data-testid') ?? ''
      );
      return names.filter((name) => all.includes(name)).sort((left, right) => all.indexOf(left) - all.indexOf(right));
    };
    const names = [
      'board-drawer-title',
      'board-drawer-meta',
      'board-drawer-waiting',
      'board-drawer-description',
      'board-drawer-acceptance',
      'board-drawer-assignee',
      'board-drawer-graph',
      'board-drawer-change',
      'board-drawer-evidence',
      'board-drawer-activity',
      'board-drawer-cost',
      'board-after-merge',
      'board-folder-kept',
      'board-message',
      'board-actions-more',
      'board-open-session',
      'board-action-in_review',
      'board-action-approve',
    ];
    const worktree = { path: '/wt/p', branch: 'wt/p', base: 'main', baseCommit: 'c0', workspaceId: 'ws-1' };
    const running = taskView({
      id: 'p1',
      title: 'Parent',
      status: 'in_progress',
      kind: 'code',
      holder: 'flow-1',
      description: 'Do it',
      acceptance: ['Done when it builds'],
      agentProfileId: 'agent-1',
      sessionId: 'session-run',
      worktree,
    });
    const child = taskView({ id: 'c1', title: 'Child', status: 'todo', parentId: 'p1' });
    api.board.mockReturnValue(of(boardView([boardColumn('in_progress', ['in_progress'], [running, child])])));
    const first = mount();
    first.componentInstance.selectedId.set('p1');
    await flushBoard(first);
    const firstOrder = order(harnessRoot(first), names);
    expect(firstOrder).toContain('board-drawer-title');
    expect(firstOrder.indexOf('board-drawer-title')).toBeLessThan(firstOrder.indexOf('board-drawer-meta'));
    expect(firstOrder.indexOf('board-drawer-meta')).toBeLessThan(firstOrder.indexOf('board-drawer-description'));
    expect(firstOrder.indexOf('board-drawer-description')).toBeLessThan(firstOrder.indexOf('board-drawer-acceptance'));
    expect(firstOrder.indexOf('board-drawer-acceptance')).toBeLessThan(firstOrder.indexOf('board-drawer-assignee'));
    expect(firstOrder.indexOf('board-drawer-assignee')).toBeLessThan(firstOrder.indexOf('board-drawer-graph'));
    expect(firstOrder.indexOf('board-drawer-graph')).toBeLessThan(firstOrder.indexOf('board-drawer-change'));
    expect(firstOrder.indexOf('board-drawer-change')).toBeLessThan(firstOrder.indexOf('board-drawer-evidence'));
    expect(firstOrder.indexOf('board-drawer-evidence')).toBeLessThan(firstOrder.indexOf('board-drawer-activity'));
    expect(firstOrder.indexOf('board-drawer-activity')).toBeLessThan(firstOrder.indexOf('board-drawer-cost'));
    expect(firstOrder.indexOf('board-drawer-cost')).toBeLessThan(firstOrder.indexOf('board-after-merge'));
    expect(firstOrder.indexOf('board-after-merge')).toBeLessThan(firstOrder.indexOf('board-message'));
    expect(firstOrder.indexOf('board-message')).toBeLessThan(firstOrder.indexOf('board-actions-more'));
    expect(firstOrder.indexOf('board-open-session')).toBeLessThan(firstOrder.indexOf('board-action-in_review'));
    first.destroy();

    const review = taskView({
      id: 'p2',
      title: 'Review',
      status: 'in_review',
      description: 'Do it',
      waiting: { on: 'person', who: 'person', why: 'Ready for approval' },
    });
    api.board.mockReturnValue(of(viewFor(review)));
    const second = mount();
    second.componentInstance.selectedId.set('p2');
    await flushBoard(second);
    const reviewOrder = order(harnessRoot(second), names);
    expect(reviewOrder.indexOf('board-drawer-meta')).toBeLessThan(reviewOrder.indexOf('board-drawer-waiting'));
    expect(reviewOrder.indexOf('board-drawer-waiting')).toBeLessThan(reviewOrder.indexOf('board-drawer-description'));
    expect(reviewOrder.indexOf('board-drawer-cost')).toBeLessThan(reviewOrder.indexOf('board-actions-more'));
    expect(reviewOrder.indexOf('board-actions-more')).toBeLessThan(reviewOrder.indexOf('board-action-approve'));
    second.destroy();

    const done = taskView({
      id: 'p3',
      title: 'Done',
      status: 'done',
      hasSummary: true,
      kind: 'code',
      folderKept: 'folder',
      worktree,
    });
    api.taskEvidence.mockReturnValue(
      of({
        checks: [],
        verdicts: [],
        finished: {
          at: 1700000000000,
          into: 'main',
          base: 'c0',
          commits: 1,
          files: [],
          checks: [],
          rounds: 0,
        },
      })
    );
    api.board.mockReturnValue(of(viewFor(done)));
    const third = mount();
    third.componentInstance.selectedId.set('p3');
    await flushBoard(third);
    const doneOrder = order(harnessRoot(third), names);
    expect(doneOrder).not.toContain('board-message');
    expect(doneOrder).not.toContain('board-after-merge');
    expect(doneOrder.indexOf('board-drawer-change')).toBeLessThan(doneOrder.indexOf('board-folder-kept'));
    expect(doneOrder.indexOf('board-folder-kept')).toBeLessThan(doneOrder.indexOf('board-drawer-cost'));
  });

  it('an answer for a task that was closed is thrown away', async () => {
    const first = taskView({ id: 'a1', title: 'First', status: 'todo' });
    const second = taskView({ id: 'a2', title: 'Second', status: 'todo' });
    api.board.mockReturnValue(of(boardView([boardColumn('todo', ['todo'], [first, second])])));
    const late = new Subject<{ rows: TaskMessageView[]; more: boolean }>();
    api.taskThread.mockImplementation((id: string) =>
      id === 'a1'
        ? late.asObservable()
        : of({
            rows: [
              {
                id: 'b1',
                taskId: 'a2',
                kind: 'message' as const,
                author: 'person',
                text: 'Row of the second',
                createdAt: 1700000000000,
              },
            ],
            more: false,
          })
    );
    api.taskEvidence.mockReturnValue(of({ checks: [], verdicts: [] }));
    const fixture = mount();
    fixture.componentInstance.selectedId.set('a1');
    fixture.detectChanges();
    await Promise.resolve();
    fixture.componentInstance.selectedId.set('a2');
    await flushBoard(fixture);
    late.next({
      rows: [
        {
          id: 'x1',
          taskId: 'a1',
          kind: 'message',
          author: 'person',
          text: 'Row of the first',
          createdAt: 1700000000000,
        },
      ],
      more: false,
    });
    late.complete();
    await flushBoard(fixture);
    const text = normalizeText(harnessRoot(fixture).querySelector('[data-testid="board-drawer-activity"]')?.textContent);
    expect(text).toContain('Row of the second');
    expect(text).not.toContain('Row of the first');
  });

  function questionRow(
    taskId: string,
    id: string,
    question: Record<string, unknown> = {}
  ): TaskMessageView {
    return {
      id,
      taskId,
      kind: 'question',
      author: 'agent-1',
      text: 'Which environment?',
      question: {
        to: 'person',
        options: [
          { label: 'Staging', consequence: 'Safe target.' },
          { label: 'Production', consequence: 'Live traffic.' },
        ],
        recommendation: 'Staging',
        ...question,
      } as TaskMessageView['question'],
      createdAt: 1700000000000,
    };
  }

  function questionTask(id: string, messageId: string): TaskView {
    return taskView({
      id,
      title: 'Question task',
      status: 'in_review',
      agentProfileId: 'agent-1',
      waiting: {
        on: 'person',
        who: 'person',
        why: 'Which environment?',
        messageId,
      },
    });
  }

  it('answers with an option', async () => {
    const task = questionTask('q-task', 'q-row');
    api.board.mockReturnValue(of(viewFor(task)));
    api.taskThread.mockReturnValue(of({ rows: [questionRow('q-task', 'q-row')], more: false }));
    const fixture = mount();
    fixture.componentInstance.selectedId.set('q-task');
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    const card = root.querySelector('[data-testid="board-question"]');
    expect(card).not.toBeNull();
    const order = (names: string[]): string[] => {
      const drawer = root.querySelector('[data-testid="board-drawer"]') as HTMLElement;
      const all = Array.from(drawer.querySelectorAll('[data-testid]'), (element) =>
        element.getAttribute('data-testid') ?? ''
      );
      return names.filter((name) => all.includes(name)).sort((left, right) => all.indexOf(left) - all.indexOf(right));
    };
    expect(order(['board-drawer-meta', 'board-question', 'board-drawer-waiting'])).toEqual([
      'board-drawer-meta',
      'board-question',
      'board-drawer-waiting',
    ]);
    expect(api.answerTaskQuestion).not.toHaveBeenCalled();
    const option = root.querySelector('[data-testid="chat-decision-option-q-row-1"] button') as HTMLButtonElement;
    expect(option).not.toBeNull();
    option.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.answerTaskQuestion).not.toHaveBeenCalled();
    const approve = root.querySelector('[data-testid="chat-decision-approve-q-row"] button') as HTMLButtonElement;
    expect(approve).not.toBeNull();
    expect(approve.disabled).toBe(false);
    approve.click();
    await flushBoard(fixture);
    expect(api.answerTaskQuestion).toHaveBeenCalledTimes(1);
    expect(api.answerTaskQuestion).toHaveBeenCalledWith('q-task', 'q-row', { option: 'Production' });
    expect(api.taskThread).toHaveBeenCalledTimes(2);
  });

  it('answers with a text', async () => {
    const task = questionTask('q-task', 'q-row');
    api.board.mockReturnValue(of(viewFor(task)));
    const row = questionRow('q-task', 'q-row', { followAt: 1700000600000 });
    api.taskThread.mockReturnValue(of({ rows: [row], more: false }));
    api.answerTaskQuestion.mockReturnValueOnce(
      throwError(() => ({ status: 409, error: 'already answered' }))
    );
    const fixture = mount();
    fixture.componentInstance.selectedId.set('q-task');
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    expect(root.querySelector('[data-testid="board-question-follow"]')).not.toBeNull();
    const area = root.querySelector('[data-testid="board-question-text"] textarea') as HTMLTextAreaElement;
    expect(area).not.toBeNull();
    area.value = 'Use staging please';
    area.dispatchEvent(new Event('input', { bubbles: true }));
    await flushBoard(fixture);
    const send = root.querySelector('[data-testid="board-question-send"] button') as HTMLButtonElement;
    expect(send.disabled).toBe(false);
    send.click();
    await flushBoard(fixture);
    expect(api.answerTaskQuestion).toHaveBeenCalledWith('q-task', 'q-row', { text: 'Use staging please' });
    expect(root.querySelector('[data-testid="board-alert"]')).not.toBeNull();
    expect(api.taskThread).toHaveBeenCalledTimes(2);

    (root.querySelector('[data-testid="board-question-send"] button') as HTMLButtonElement).click();
    await flushBoard(fixture);
    expect(api.answerTaskQuestion).toHaveBeenCalledTimes(2);
  });

  it('an answered question is only read', async () => {
    const task = questionTask('q-task', 'q-row');
    api.board.mockReturnValue(of(viewFor(task)));
    api.taskThread.mockReturnValue(
      of({
        rows: [
          questionRow('q-task', 'q-row', {
            answer: 'Staging',
            answeredBy: 'person',
          }),
        ],
        more: false,
      })
    );
    const fixture = mount();
    fixture.componentInstance.selectedId.set('q-task');
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    expect(root.querySelector('[data-testid="board-question"]')).not.toBeNull();
    const card = root.querySelector('[data-testid="chat-decision-q-row"]');
    expect(card?.getAttribute('data-status')).toBe('answered');
    expect(normalizeText(card?.textContent)).toContain('Staging');
    expect(root.querySelector('[data-testid="chat-decision-approve-q-row"]')).toBeNull();
    expect(root.querySelector('[data-testid="board-question-answer"]')).toBeNull();
    expect(root.querySelector('[data-testid="board-question-text"]')).toBeNull();
    expect(root.querySelector('[data-testid="board-question-send"]')).toBeNull();
  });

  it('shows the last activity and the reserve model', () => {
    const task = taskView({
      id: 't1',
      title: 'Ship the board',
      status: 'in_progress',
      lastActivityAt: Date.now() - 60_000,
      reserve: { provider: 'provider-a', model: 'model-reserve' },
    });
    api.board.mockReturnValue(of(viewFor(task)));

    const fixture = mount();
    const root = harnessRoot(fixture);
    const meta = root.querySelector('[data-testid="board-card-t1"] [data-slot="card-meta"]');
    expect(normalizeText(meta?.textContent)).toContain('harness.board.card.activity');
    const reserve = root.querySelector('[data-testid="board-card-reserve"]');
    expect(reserve?.tagName).toBe('NGX-DECAF-BADGE');
    expect(normalizeText(reserve?.textContent)).toContain('harness.board.card.reserve');
    fixture.destroy();
  });

  it('shows the try', () => {
    const running = taskView({
      id: 't1',
      title: 'Ship the board',
      status: 'in_progress',
      attempts: 2,
    });
    api.board.mockReturnValue(of(viewFor(running)));

    const fixture = mount();
    const root = harnessRoot(fixture);
    const meta = root.querySelector('[data-testid="board-card-t1"] [data-slot="card-meta"]');
    expect(normalizeText(meta?.textContent)).toContain('harness.board.card.attempt');

    fixture.destroy();

    const ended = taskView({
      id: 't2',
      title: 'Done task',
      status: 'done',
      attempts: 2,
    });
    api.board.mockReturnValue(of(viewFor(ended)));
    const second = mount();
    const endedMeta = harnessRoot(second).querySelector('[data-testid="board-card-t2"] [data-slot="card-meta"]');
    expect(normalizeText(endedMeta?.textContent)).not.toContain('harness.board.card.attempt');
    second.destroy();
  });

  it('shows the last note and its age', () => {
    const at = Date.now() - 5 * 60_000;
    const running = taskView({
      id: 't1',
      title: 'Ship the board',
      status: 'in_progress',
      note: { text: 'Ran the suite\nNext: fix the test', at },
      noteAt: at,
    });
    api.board.mockReturnValue(of(viewFor(running)));
    const fixture = mount();
    const note = harnessRoot(fixture).querySelector('[data-testid="board-card-note"]');
    expect(note).not.toBeNull();
    expect(note!.tagName).toBe('SPAN');
    expect(normalizeText(note!.textContent)).toContain('harness.board.card.note');
    expect(normalizeText(note!.textContent)).toContain('Ran the suite Next: fix the test');
    expect(normalizeText(note!.textContent)).toContain('time=');
    expect(note!.getAttribute('title')).toBe('Ran the suite\nNext: fix the test');
    fixture.destroy();

    const done = taskView({
      id: 't2',
      title: 'Done',
      status: 'done',
      note: { text: 'Old note', at },
      noteAt: at,
    });
    api.board.mockReturnValue(of(viewFor(done)));
    const second = mount();
    expect(harnessRoot(second).querySelector('[data-testid="board-card-note"]')).toBeNull();
    second.destroy();
  });

  it('says silent and says the command', async () => {
    const now = Date.now();
    const silent = taskView({
      id: 't1',
      title: 'Quiet',
      status: 'in_progress',
      lastActivityAt: now - 12 * 60_000,
      activity: { state: 'silent', since: now - 12 * 60_000 },
    });
    const tool = taskView({
      id: 't2',
      title: 'Busy',
      status: 'in_progress',
      lastActivityAt: now,
      activity: { state: 'tool', tool: 'shell', since: now - 7 * 60_000 },
    });
    api.board.mockReturnValue(
      of(boardView([boardColumn('in_progress', ['in_progress'], [silent, tool])]))
    );
    const fixture = mount();
    const root = harnessRoot(fixture);
    const silentMeta = root.querySelector('[data-testid="board-card-t1"] [data-slot="card-meta"]');
    expect(silentMeta?.getAttribute('data-activity')).toBe('silent');
    expect(normalizeText(silentMeta?.textContent)).toContain('harness.board.card.silent');
    expect(normalizeText(silentMeta?.textContent)).toContain('12');
    const toolMeta = root.querySelector('[data-testid="board-card-t2"] [data-slot="card-meta"]');
    expect(toolMeta?.getAttribute('data-activity')).toBe('tool');
    expect(normalizeText(toolMeta?.textContent)).toContain('harness.board.card.tool');
    expect(normalizeText(toolMeta?.textContent)).toContain('shell');
    expect(normalizeText(toolMeta?.textContent)).toContain('7');
    fixture.componentInstance.selectedId.set('t2');
    await flushBoard(fixture);
    const nowText = harnessRoot(fixture).querySelector('[data-testid="board-drawer-now"]');
    expect(nowText?.tagName).toBe('P');
    expect(normalizeText(nowText?.textContent)).toContain('harness.board.card.tool');
    expect(normalizeText(nowText?.textContent)).toContain('shell');
    fixture.destroy();
  });

  it('the note, the activity and the model are in their places', async () => {
    const at = Date.now() - 3 * 60_000;
    const task = taskView({
      id: 't1',
      title: 'Ship the board',
      status: 'in_progress',
      agentProfileId: 'agent-1',
      note: { text: 'Ran the suite', at },
      noteAt: at,
      lastActivityAt: Date.now(),
      activity: { state: 'tool', tool: 'shell', since: Date.now() - 4 * 60_000 },
      model: { provider: 'provider-a', model: 'gpt-5' },
      agentModel: { provider: 'mock', model: 'mock-model' },
    });
    api.board.mockReturnValue(of(viewFor(task)));
    api.taskThread.mockReturnValue(
      of({
        rows: [
          {
            id: 'n1',
            taskId: 't1',
            kind: 'note',
            author: 'agent-1',
            text: 'Ran the suite',
            createdAt: at,
          } as TaskMessageView,
        ],
        more: false,
      })
    );
    const fixture = mount();
    fixture.componentInstance.selectedId.set('t1');
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    const card = root.querySelector('[data-testid="board-card-t1"]') as HTMLElement;
    const meta = card.querySelector('[data-slot="card-meta"]')!;
    const note = card.querySelector('[data-testid="board-card-note"]')!;
    const model = card.querySelector('[data-testid="board-card-model"]')!;
    expect(meta.getAttribute('data-activity')).toBe('tool');
    expect(note.tagName).toBe('SPAN');
    expect(model.tagName).toBe('NGX-DECAF-BADGE');
    expect(normalizeText(model.textContent)).toContain('harness.board.card.model');
    expect(normalizeText(model.textContent)).toContain('gpt-5');
    expect(
      meta.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    const assignee = card.querySelector('[data-slot="card-assignee"]')!;
    expect(
      assignee.compareDocumentPosition(model) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    const drawer = root.querySelector('[data-testid="board-drawer"]') as HTMLElement;
    const assigneeBox = drawer.querySelector('[data-testid="board-drawer-assignee"]')!;
    const drawerModel = drawer.querySelector('[data-testid="board-drawer-model"]')!;
    const drawerNow = drawer.querySelector('[data-testid="board-drawer-now"]')!;
    const activity = drawer.querySelector('[data-testid="board-drawer-activity"]')!;
    expect(drawerModel.tagName).toBe('SPAN');
    expect(normalizeText(drawerModel.textContent)).toContain('harness.board.drawer.modelDiffers');
    expect(normalizeText(drawerModel.textContent)).toContain('gpt-5');
    expect(normalizeText(drawerModel.textContent)).toContain('mock-model');
    expect(drawerNow.tagName).toBe('P');
    expect(normalizeText(drawerNow.textContent)).toContain('harness.board.card.tool');
    expect(normalizeText(drawerNow.textContent)).toContain('shell');
    expect(normalizeText(drawerNow.textContent)).toContain('harness.board.card.note');
    expect(
      assigneeBox.compareDocumentPosition(drawerModel) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      drawerModel.compareDocumentPosition(drawerNow) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      drawerNow.compareDocumentPosition(activity) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    const noteRow = activity.querySelector('li[data-kind="note"]')!;
    expect(noteRow).not.toBeNull();
    expect(normalizeText(noteRow.textContent)).toContain('harness.board.drawer.note');

    fixture.componentInstance.conversationOpen.set(true);
    await flushBoard(fixture);
    const conversationModel = harnessRoot(fixture).querySelector(
      '[data-testid="board-conversation-model"]'
    );
    expect(conversationModel?.tagName).toBe('P');
    expect(normalizeText(conversationModel?.textContent)).toContain('harness.board.drawer.modelDiffers');
    expect(normalizeText(conversationModel?.textContent)).toContain('gpt-5');
    fixture.destroy();
  });

  it('shows the run of a workflow and leads to it', async () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    api.workflowRun.mockReturnValue(
      of(
        workflowRunView({
          id: 'run-1',
          workflowId: 'wf-1',
          status: 'succeeded',
          results: [{ nodeId: 'summary', kind: 'llm', status: 'succeeded' }],
          costByBlock: {
            summary: {
              totalCost: 0.25,
              inputCost: 0.1,
              outputCost: 0.15,
              currency: 'USD',
              inputTokens: 10,
              outputTokens: 5,
              calls: 1,
              priceKnown: true,
            },
          },
        })
      )
    );
    const { fixture, root } = mountRoutedTask({
      status: 'in_progress',
      workflowId: 'wf-1',
      runId: 'run-1',
    });
    await flushBoard(fixture);

    expect(api.workflowRun).toHaveBeenCalledWith('run-1');
    const state = root.querySelector('[data-testid="board-drawer-workflow-state"]');
    expect(normalizeText(state?.textContent)).toContain(
      'harness.board.workflow.status.succeeded'
    );
    const blocks = Array.from(
      root.querySelectorAll('[data-testid="board-drawer-workflow-block"]')
    );
    expect(blocks).toHaveLength(1);
    const text = normalizeText(blocks[0]?.textContent);
    expect(text).toContain('harness.workflow.palette.llm.label');
    expect(text).toContain('harness.board.workflow.status.succeeded');
    expect(text).toContain('0.25 USD');

    const open = drawerButton(root, 'board-action-workflow');
    expect(open).not.toBeNull();
    open!.click();
    fixture.detectChanges();
    expect(navigate).toHaveBeenCalledWith(['/studio/workflows', 'wf-1']);
    fixture.destroy();
  });

  it('shows a paused workflow run with its text and warning colour', async () => {
    const translate = TestBed.inject(TranslateService) as unknown as { instant: Mock };
    translate.instant.mockImplementation((key: string) =>
      key === 'harness.board.workflow.status.paused'
        ? pluginEn.harness.board.workflow.status.paused
        : key
    );
    api.workflowRun.mockReturnValue(
      of(workflowRunView({ id: 'run-1', workflowId: 'wf-1', status: 'paused' }))
    );
    const { fixture, root } = mountRoutedTask({
      status: 'in_review',
      workflowId: 'wf-1',
      runId: 'run-1',
    });
    await flushBoard(fixture);

    expect(pluginEn.harness.board.workflow.status.paused).toBe('Paused');
    expect(pluginPt.harness.board.workflow.status.paused).toBe('Em pausa');
    const state = root.querySelector('[data-testid="board-drawer-workflow-state"]');
    expect(normalizeText(state?.textContent)).toContain('Paused');
    expect(state?.querySelector('span')?.className).toContain('text-warning-700');
    fixture.destroy();
  });

  it('the menu of a column changes it for the project of the board', async () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const view = richBoardView();
    view.columns = view.columns.map((column) => ({ ...column, revision: 7 }));
    api.board.mockReturnValue(of(view));
    const fixture = mount({ workspaceId: 'workspace-9' });
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();
    const root = harnessRoot(fixture);
    const button = (id: string): HTMLButtonElement =>
      root.querySelector<HTMLElement>(`[data-testid="board-column-menu-${id}"]`)!.querySelector<HTMLButtonElement>('button')!;
    const choose = async (column: string, item: string): Promise<void> => {
      button(column).click();
      fixture.detectChanges();
      await Promise.resolve();
      fixture.detectChanges();
      const row = root.querySelector<HTMLButtonElement>(`[data-testid="board-column-menu-${item}"]`);
      expect(row, `menu row ${item}`).not.toBeNull();
      row!.click();
      fixture.detectChanges();
      await Promise.resolve();
      fixture.detectChanges();
    };

    expect(button('todo').getAttribute('aria-label')).toContain('harness.board.columnMenu.label');
    expect(button('todo').getAttribute('aria-haspopup')).toBe('menu');

    await choose('todo', 'rename');
    expect(navigate).toHaveBeenLastCalledWith(['/settings/board'], {
      queryParams: { edit: 'todo', projectId: 'project-ops' },
    });

    await choose('in_progress', 'hide');
    expect(api.changeBoardColumn).toHaveBeenCalledExactlyOnceWith('in_progress', {
      projectId: 'project-ops',
      hidden: true,
      expectedRevision: 7,
    });

    await choose('blocked', 'left');
    expect(api.orderBoardColumns).toHaveBeenLastCalledWith({
      projectId: 'project-ops',
      ids: ['done', 'blocked', 'in_progress', 'in_review', 'todo'],
    });
    await choose('blocked', 'right');
    expect(api.orderBoardColumns).toHaveBeenLastCalledWith({
      projectId: 'project-ops',
      ids: ['done', 'in_progress', 'in_review', 'blocked', 'todo'],
    });

    await choose('todo', 'all');
    expect(navigate).toHaveBeenLastCalledWith(['/settings/board']);
    fixture.destroy();
  });

  it('the first and the last column cannot go further', async () => {
    api.board.mockReturnValue(of(richBoardView()));
    const fixture = mount({ workspaceId: 'workspace-9' });
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();
    const root = harnessRoot(fixture);
    const open = (id: string): void => {
      root.querySelector<HTMLElement>(`[data-testid="board-column-menu-${id}"]`)!.querySelector<HTMLButtonElement>('button')!.click();
      fixture.detectChanges();
    };
    const disabled = (id: string): boolean =>
      root.querySelector<HTMLButtonElement>(`[data-testid="board-column-menu-${id}"]`)!.disabled;

    open('done');
    expect(disabled('left')).toBe(true);
    expect(disabled('right')).toBe(false);
    expect(disabled('rename')).toBe(false);
    expect(disabled('hide')).toBe(false);
    expect(disabled('all')).toBe(false);
    open('done');

    open('todo');
    expect(disabled('left')).toBe(false);
    expect(disabled('right')).toBe(true);
    fixture.destroy();
  });

  it('shows more of one column and keeps what is on screen after an update', async () => {
    const allDone = Array.from({ length: 120 }, (_, index) =>
      taskView({ id: `done-${index + 1}`, title: `Done ${index + 1}`, status: 'done' })
    );
    const todo = taskView({ id: 'todo-1', title: 'Todo', status: 'todo' });
    api.board.mockImplementation((query: BoardQuery = {}) =>
      of(
        boardView([
          boardColumn('done', ['done'], allDone.slice(0, query.limit && query.limit > 50 ? query.limit : 50)),
          boardColumn('todo', ['todo'], [todo]),
        ])
      )
    );
    api.board.mockReturnValue(
      of(
        boardView([
          { ...boardColumn('done', ['done'], allDone.slice(0, 50)), total: 120 },
          boardColumn('todo', ['todo'], [todo]),
        ])
      )
    );
    api.boardColumnTasks.mockImplementation((_id: string, query: { page?: number } = {}) => {
      const page = query.page ?? 1;
      const start = (page - 1) * 50;
      return of({ tasks: allDone.slice(start, start + 50), total: 120 });
    });

    const fixture = mount({ workspaceId: 'workspace-1' });
    fixture.detectChanges();
    const root = harnessRoot(fixture);
    const cardsInDone = (): number =>
      root.querySelectorAll('[data-testid^="board-card-done-"]').length;
    expect(cardsInDone()).toBe(50);
    const badge = root.querySelector('[data-column-id="done"] [data-testid="board-card-done-1"]');
    expect(badge).not.toBeNull();
    const more = (): HTMLButtonElement | null =>
      root.querySelector('[data-testid="board-column-more-done"] button') as HTMLButtonElement | null;
    expect(more()).not.toBeNull();
    expect(normalizeText(more()!.textContent)).toContain('harness.board.column.more');
    expect(normalizeText(root.querySelector('[data-column-id="done"]')!.textContent)).toContain('120');

    more()!.click();
    await flushBoard(fixture);
    expect(api.boardColumnTasks).toHaveBeenCalledWith(
      'done',
      expect.objectContaining({ page: 2, limit: 50, workspaceId: 'workspace-1' })
    );
    expect(cardsInDone()).toBe(100);
    expect(normalizeText(more()!.textContent)).toContain('100');
    expect(normalizeText(more()!.textContent)).toContain('120');

    api.board.mockImplementation(() =>
      of(
        boardView([
          { ...boardColumn('done', ['done'], allDone.slice(0, 50)), total: 120 },
          boardColumn('todo', ['todo'], [todo]),
        ])
      )
    );
    api.boardColumnTasks.mockClear();
    boardChanged();
    await flushBoard(fixture);
    expect(api.board).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 100 }));
    expect(api.boardColumnTasks).toHaveBeenCalledWith(
      'done',
      expect.objectContaining({ page: 2, limit: 50, workspaceId: 'workspace-1' })
    );
    expect(cardsInDone()).toBe(100);
  });

  it('opens the drawer of a card that is not on screen', async () => {
    const params = convertToParamMap({ task: 'off-screen' });
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: {
        snapshot: { params: {}, queryParams: { task: 'off-screen' }, paramMap: convertToParamMap({}), queryParamMap: params },
        paramMap: of(convertToParamMap({})),
        queryParamMap: of(params),
      },
    });
    api.board.mockReturnValue(of(boardView([])));
    api.task.mockReturnValue(
      of(taskView({ id: 'off-screen', title: 'Hidden card', status: 'todo' }))
    );

    const fixture = mount();
    await flushBoard(fixture);
    const root = harnessRoot(fixture);

    expect(api.task).toHaveBeenCalledTimes(1);
    expect(api.task).toHaveBeenCalledWith('off-screen');
    expect(fixture.componentInstance.selectedTask()?.id).toBe('off-screen');
    expect(normalizeText(root.querySelector('[data-testid="board-drawer-title"]')?.textContent)).toBe('Hidden card');

    boardChanged();
    await flushBoard(fixture);
    expect(api.task).toHaveBeenCalledTimes(1);
  });

  it('a card that is gone says so', async () => {
    const params = convertToParamMap({ task: 'ghost' });
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: {
        snapshot: { params: {}, queryParams: { task: 'ghost' }, paramMap: convertToParamMap({}), queryParamMap: params },
        paramMap: of(convertToParamMap({})),
        queryParamMap: of(params),
      },
    });
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    api.board.mockReturnValue(of(boardView([])));
    api.task.mockReturnValue(throwError(() => ({ status: 404, error: 'missing' })));

    const fixture = mount();
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    const alert = root.querySelector('ngx-decaf-alert[data-testid="board-alert"]');
    expect(alert).not.toBeNull();
    expect(normalizeText(alert?.textContent)).toContain('harness.board.taskGone');
    expect(fixture.componentInstance.selectedId()).toBeNull();
    expect(navigate).toHaveBeenCalledWith([], {
      queryParams: { task: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });

  it('puts the finished away after asking, and brings one back', async () => {
    confirmBoard.mockResolvedValue(true);
    const doneA = taskView({ id: 'done-a', title: 'Done A', status: 'done' });
    const doneB = taskView({ id: 'done-b', title: 'Done B', status: 'done' });
    api.board.mockImplementation((query: BoardQuery = {}) =>
      of(
        boardView([
          boardColumn(
            'done',
            ['done'],
            query.archived ? [doneA] : [doneA, doneB]
          ),
        ])
      )
    );
    api.boardArchive.mockReturnValue(of({ count: 1 }));

    const fixture = mount({ workspaceId: 'workspace-1' });
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    const menuButton = root
      .querySelector<HTMLElement>('[data-testid="board-column-menu-done"]')!
      .querySelector<HTMLButtonElement>('button')!;
    menuButton.click();
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();
    const putAwayRow = root.querySelector<HTMLButtonElement>('[data-testid="board-column-menu-putAway"]');
    expect(putAwayRow).not.toBeNull();
    putAwayRow!.click();
    await flushBoard(fixture);

    expect(confirmBoard).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        titleKey: 'harness.board.columnMenu.putAway',
        messageKey: 'harness.board.putAway.question',
        params: { n: 2 },
      })
    );
    expect(api.boardArchive).toHaveBeenCalledWith({
      archived: true,
      columnId: 'done',
      workspaceId: 'workspace-1',
    });

    pickDrawerOption(fixture, root, 'board-shown', 'harness.board.filter.putAway');
    await flushBoard(fixture);
    expect(api.board).toHaveBeenLastCalledWith(expect.objectContaining({ archived: true }));
    expect(root.querySelector('[data-testid="board-card-done-a"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="board-card-done-b"]')).toBeNull();

    fixture.componentInstance.selectedId.set('done-a');
    fixture.detectChanges();
    const bringBack = drawerButton(root, 'board-action-bringBack');
    expect(bringBack).not.toBeNull();
    expect(normalizeText(bringBack!.textContent)).toBe('harness.board.action.bringBack');
    expect(root.querySelector('[data-testid="board-actions-more"]')).toBeNull();
    api.boardArchive.mockReturnValue(of({ count: 1 }));
    bringBack!.click();
    await flushBoard(fixture);
    expect(api.boardArchive).toHaveBeenLastCalledWith({ archived: false, taskIds: ['done-a'] });
  });

  it('Divide adds subtasks one after the other', async () => {
    const parent = taskView({ id: 'parent-1', title: 'Parent card', status: 'todo' });
    api.board.mockReturnValue(of(boardView([boardColumn('todo', ['todo'], [parent])])));
    const first = taskView({ id: 'child-1', title: 'Child one', status: 'todo', parentId: parent.id });
    const second = taskView({ id: 'child-2', title: 'Child two', status: 'todo', parentId: parent.id });
    api.createTask.mockReturnValueOnce(of(first)).mockReturnValueOnce(of(second));

    const fixture = mount({ workspaceId: 'workspace-1' });
    fixture.detectChanges();
    const root = harnessRoot(fixture);
    const divide = root.querySelector<HTMLElement>('[data-testid="board-card-divide"]');
    expect(divide).not.toBeNull();
    expect(divide!.tagName).toBe('NGX-DECAF-BUTTON');
    divide!.querySelector<HTMLButtonElement>('button')!.click();
    fixture.detectChanges();
    await flushBoard(fixture);

    expect(fixture.componentInstance.creating()).toBe(true);
    expect(fixture.componentInstance.divideParent()?.id).toBe(parent.id);
    expect(fixture.componentInstance.selectedId()).toBeNull();
    const titleInput = root.querySelector<HTMLInputElement>('[data-testid="board-new-task-title"] input')!;
    titleInput.value = 'Child one';
    titleInput.dispatchEvent(new Event('input', { bubbles: true }));
    titleInput.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
    (root.querySelector('[data-testid="board-new-task-create"] button') as HTMLButtonElement).click();
    await flushBoard(fixture);

    expect(api.createTask).toHaveBeenNthCalledWith(1, {
      title: 'Child one',
      workspaceId: 'workspace-1',
      parentId: parent.id,
    });
    expect(fixture.componentInstance.creating()).toBe(true);
    expect(root.querySelector('[data-testid="board-new-task-form"]')).not.toBeNull();
    expect(root.querySelector<HTMLInputElement>('[data-testid="board-new-task-title"] input')!.value).toBe('');
    expect(normalizeText(root.querySelector('[data-testid="board-new-task-added"]')?.textContent)).toContain(
      'harness.board.form.subtaskAdded'
    );

    const again = root.querySelector<HTMLInputElement>('[data-testid="board-new-task-title"] input')!;
    again.value = 'Child two';
    again.dispatchEvent(new Event('input', { bubbles: true }));
    again.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
    (root.querySelector('[data-testid="board-new-task-create"] button') as HTMLButtonElement).click();
    await flushBoard(fixture);

    expect(api.createTask).toHaveBeenNthCalledWith(2, {
      title: 'Child two',
      workspaceId: 'workspace-1',
      parentId: parent.id,
    });
    expect(fixture.componentInstance.creating()).toBe(true);
  });

  it('types a two-word text filter with a space and reads once after the debounce', async () => {
    const routeParams = new Subject<ParamMap>();
    const emptyParams = convertToParamMap({});
    const current = new Map<string, string>();
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: {
        snapshot: {
          params: {},
          queryParams: {},
          paramMap: emptyParams,
          queryParamMap: emptyParams,
        },
        paramMap: of(emptyParams),
        queryParamMap: routeParams.asObservable(),
      },
    });
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockImplementation(((...args: unknown[]) => {
      const extras = args[1] as { queryParams?: Record<string, string | null> } | undefined;
      for (const [key, value] of Object.entries(extras?.queryParams ?? {})) {
        if (value === null || value === undefined || value === '') current.delete(key);
        else current.set(key, String(value));
      }
      routeParams.next(convertToParamMap(Object.fromEntries(current)));
      return Promise.resolve(true);
    }) as never);
    api.board.mockReturnValue(of(boardView([])));

    const fixture = mount({ workspaceId: 'workspace-1' });
    const root = harnessRoot(fixture);
    expect(api.board).toHaveBeenCalledTimes(1);

    const input = root.querySelector<HTMLInputElement>('[data-testid="board-text-filter"] input')!;
    input.value = 'login ';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    expect(fixture.componentInstance.textFilter()).toBe('login ');
    expect(current.get('q')).toBe('login');
    expect(api.board).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith([], {
      queryParams: { q: 'login' },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });

    input.value = 'login crash';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    expect(fixture.componentInstance.textFilter()).toBe('login crash');
    expect(current.get('q')).toBe('login crash');
    expect(api.board).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(api.board).toHaveBeenCalledTimes(2), { timeout: 1500 });
    expect(api.board).toHaveBeenLastCalledWith(
      expect.objectContaining({ workspaceId: 'workspace-1', text: 'login crash' })
    );
    fixture.destroy();
  });

  it('a running card shows its elapsed time', () => {
    const task = taskView({
      id: 't-elapsed',
      title: 'Running card',
      status: 'in_progress',
      startedAt: Date.now() - 14 * 60_000,
    });
    api.board.mockReturnValue(of(viewFor(task)));

    const fixture = mount();
    const meta = harnessRoot(fixture).querySelector('[data-testid="board-card-t-elapsed"] [data-slot="card-meta"]');
    expect(meta).not.toBeNull();
    const text = normalizeText(meta?.textContent);
    expect(text).toContain('harness.board.card.elapsed');
    expect(text).toContain('14harness.board.time.minutes');
    fixture.destroy();
  });

  it('a card brought from a source with no run shows when it came', () => {
    const task = taskView({
      id: 't-imported',
      title: 'Imported card',
      status: 'todo',
      source: 'jira',
      createdAt: Date.now() - 8 * 60_000,
    });
    api.board.mockReturnValue(of(viewFor(task)));

    const fixture = mount();
    const meta = harnessRoot(fixture).querySelector('[data-testid="board-card-t-imported"] [data-slot="card-meta"]');
    expect(meta).not.toBeNull();
    const text = normalizeText(meta?.textContent);
    expect(text).toContain('harness.board.card.imported');
    expect(text).toContain('8harness.board.time.minutes');
    fixture.destroy();
  });

  it('the put-away question counts the whole column, not the filtered cards', async () => {
    confirmBoard.mockResolvedValue(true);
    const doneA = taskView({ id: 'done-a', title: 'Done A', status: 'done' });
    const doneB = taskView({ id: 'done-b', title: 'Done B', status: 'done' });
    api.board.mockImplementation((query: BoardQuery = {}) =>
      of(
        boardView([
          boardColumn(
            'done',
            ['done'],
            query.agentId === 'none' ? [doneA] : [doneA, doneB]
          ),
        ])
      )
    );
    api.boardColumnTasks.mockReturnValue(of({ tasks: [], total: 5 }));

    const fixture = mount({ workspaceId: 'workspace-1' });
    const root = harnessRoot(fixture);
    pickDrawerOption(fixture, root, 'board-agent-filter', 'harness.board.filter.noAgent');
    await flushBoard(fixture);
    expect(fixture.componentInstance.agentFilter()).toBe('none');
    const menuButton = root
      .querySelector<HTMLElement>('[data-testid="board-column-menu-done"]')!
      .querySelector<HTMLButtonElement>('button')!;
    menuButton.click();
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();
    const putAwayRow = root.querySelector<HTMLButtonElement>('[data-testid="board-column-menu-putAway"]');
    expect(putAwayRow).not.toBeNull();
    putAwayRow!.click();
    await flushBoard(fixture);

    expect(api.boardColumnTasks).toHaveBeenCalledWith(
      'done',
      expect.objectContaining({ workspaceId: 'workspace-1', page: 1, limit: 1 })
    );
    expect(confirmBoard).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        messageKey: 'harness.board.putAway.question',
        params: { n: 5 },
      })
    );
  });

  it('reads again a selected off-screen card after a transient failure', async () => {
    const params = convertToParamMap({ task: 'flaky' });
    TestBed.overrideProvider(ActivatedRoute, {
      useValue: {
        snapshot: { params: {}, queryParams: { task: 'flaky' }, paramMap: convertToParamMap({}), queryParamMap: params },
        paramMap: of(convertToParamMap({})),
        queryParamMap: of(params),
      },
    });
    api.board.mockImplementation(() => of(boardView([])));
    api.task
      .mockReturnValueOnce(throwError(() => ({ status: 500, error: 'temporary' })))
      .mockReturnValueOnce(of(taskView({ id: 'flaky', title: 'Fetched card', status: 'todo' })));

    const fixture = mount();
    await flushBoard(fixture);
    expect(api.task).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.selectedTask()).toBeNull();

    boardChanged();
    await flushBoard(fixture);
    expect(api.task).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.selectedTask()?.id).toBe('flaky');
    expect(normalizeText(harnessRoot(fixture).querySelector('[data-testid="board-drawer-title"]')?.textContent)).toBe(
      'Fetched card'
    );
  });

  it('with the plugin of the workflows off there is no link', async () => {
    setActivePlugins([]);
    const { fixture, root } = mountRoutedTask({
      status: 'in_progress',
      workflowId: 'wf-1',
      runId: 'run-1',
    });
    await flushBoard(fixture);
    expect(root.querySelector('[data-testid="board-action-workflow"]')).toBeNull();
    fixture.destroy();
  });

  function prTask(extra: Partial<TaskView> = {}): TaskView {
    return taskView({
      id: 'pr1',
      title: 'Pull request task',
      status: 'in_review',
      pullRequest: { host: 'github.com', repository: 'o/r', number: 42, url: 'https://github.com/o/r/pull/42' },
      pullRequestNow: { state: 'open', checks: 'none', conflict: false },
      ...extra,
    });
  }

  function prView(overrides: Partial<TaskPullRequestView> = {}): TaskPullRequestView {
    return {
      host: 'github.com',
      repository: 'o/r',
      number: 42,
      url: 'https://github.com/o/r/pull/42',
      state: 'open',
      checks: 'none',
      conflict: false,
      failed: [],
      readAt: 1700000000000,
      unsentTotal: 0,
      unsent: [],
      ...overrides,
    };
  }

  it('shows the state, the failed checks with their address, and when it was read', async () => {
    const task = prTask({
      pullRequestNow: { state: 'open', checks: 'fail', conflict: false },
    });
    api.board.mockReturnValue(of(viewFor(task)));
    api.taskPullRequest.mockReturnValue(
      of(
        prView({
          checks: 'fail',
          failed: [
            { name: 'tests', conclusion: 'failure', url: 'https://github.com/o/r/actions/runs/1/job/7' },
          ],
        })
      )
    );
    const fixture = mount();
    fixture.componentInstance.selectedId.set(task.id);
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    const section = root.querySelector('[data-testid="board-drawer-pull-request"]') as HTMLElement;
    expect(section).not.toBeNull();
    expect(normalizeText(section.querySelector('[data-testid="board-pr-badge"]')?.textContent)).toContain(
      'harness.board.pr.failed'
    );
    const failed = section.querySelector('[data-testid="board-pr-failed"]') as HTMLElement;
    expect(normalizeText(failed.textContent)).toContain('tests');
    expect(normalizeText(failed.textContent)).toContain('failure');
    expect(failed.querySelector('a')?.getAttribute('href')).toBe(
      'https://github.com/o/r/actions/runs/1/job/7'
    );
    expect(normalizeText(section.querySelector('[data-testid="board-pr-read"]')?.textContent)).toContain(
      'harness.board.pr.readAt'
    );
    fixture.destroy();
  });

  it('an address of another host is text and not a link', async () => {
    const task = prTask({
      pullRequest: { host: 'github.com', repository: 'o/r', number: 42, url: 'https://evil.example/o/r/pull/42' },
    });
    api.board.mockReturnValue(of(viewFor(task)));
    api.taskPullRequest.mockReturnValue(
      of(prView({ url: 'https://evil.example/o/r/pull/42', host: 'github.com' }))
    );
    const fixture = mount();
    fixture.componentInstance.selectedId.set(task.id);
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    expect(root.querySelector('[data-testid="board-pr-link"]')).toBeNull();
    const text = normalizeText(root.querySelector('[data-testid="board-pr-url"]')?.textContent);
    expect(text).toContain('https://evil.example/o/r/pull/42');
    fixture.destroy();
  });

  it('shows why it cannot be read', async () => {
    const task = prTask();
    api.board.mockReturnValue(of(viewFor(task)));
    api.taskPullRequest.mockReturnValue(
      of(prView({ state: undefined, checks: 'none', problem: 'signed-out' }))
    );
    const fixture = mount();
    fixture.componentInstance.selectedId.set(task.id);
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    expect(normalizeText(root.querySelector('[data-testid="board-pr-read"]')?.textContent)).toContain(
      'harness.board.pr.problem.signed-out'
    );
    fixture.destroy();

    api.taskPullRequest.mockReturnValue(throwError(() => ({ status: 500, error: 'failed' })));
    const failing = mount();
    failing.componentInstance.selectedId.set(task.id);
    await flushBoard(failing);
    const failingRoot = harnessRoot(failing);
    const alert = failingRoot.querySelector('[data-testid="board-pr-error"]') as HTMLElement;
    expect(alert).not.toBeNull();
    expect(normalizeText(alert.textContent)).toContain('harness.board.pr.loadError');
    expect(failingRoot.querySelector('[data-testid="board-pr-retry"]')).not.toBeNull();
    failing.destroy();
  });

  it('lists what was kept and sends the one chosen, once', async () => {
    const task = prTask();
    api.board.mockReturnValue(of(viewFor(task)));
    api.taskPullRequest.mockReturnValue(
      of(
        prView({
          unsentTotal: 2,
          unsent: [
            { id: 'pr-42-pr1-comment-1-h1', from: 'alice', text: 'Please fix this' },
            { id: 'pr-42-pr1-conflict-h1', text: 'It conflicts with main' },
          ],
        })
      )
    );
    api.sendTaskPullRequest.mockReturnValue(of(taskView({ id: task.id, title: task.title, status: 'in_review' })));
    const fixture = mount();
    fixture.componentInstance.selectedId.set(task.id);
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    const rows = Array.from(root.querySelectorAll<HTMLElement>('[data-testid="board-pr-unsent"]'));
    expect(rows).toHaveLength(2);
    expect(normalizeText(rows[0].textContent)).toContain('harness.board.pr.keptFrom');
    expect(normalizeText(rows[0].textContent)).toContain('alice');
    expect(normalizeText(rows[0].textContent)).toContain('Please fix this');
    expect(normalizeText(rows[1].textContent)).toContain('harness.board.pr.keptProgram');
    const send = rows[0].querySelector('[data-testid="board-pr-send"] button') as HTMLButtonElement;
    send.click();
    await flushBoard(fixture);
    expect(api.sendTaskPullRequest).toHaveBeenCalledTimes(1);
    expect(api.sendTaskPullRequest).toHaveBeenCalledWith(task.id, ['pr-42-pr1-comment-1-h1']);
    fixture.destroy();
  });

  it('says how many older ones there are', async () => {
    const task = prTask();
    api.board.mockReturnValue(of(viewFor(task)));
    api.taskPullRequest.mockReturnValue(
      of(
        prView({
          unsentTotal: 25,
          unsent: Array.from({ length: 20 }, (_, index) => ({
            id: `row-${index}`,
            text: `Kept ${index}`,
          })),
        })
      )
    );
    const fixture = mount();
    fixture.componentInstance.selectedId.set(task.id);
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    expect(normalizeText(root.querySelector('[data-testid="board-pr-more"]')?.textContent)).toContain(
      'harness.board.pr.keptMore n=5'
    );
    fixture.destroy();
  });

  it('finishes only after the question', async () => {
    const task = prTask();
    api.board.mockReturnValue(of(viewFor(task)));
    api.taskPullRequest.mockReturnValue(of(prView()));
    api.finishTaskPullRequest.mockReturnValue(of(taskView({ id: task.id, title: task.title, status: 'done' })));
    const fixture = mount();
    fixture.componentInstance.selectedId.set(task.id);
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    confirmPullRequestFinish.mockResolvedValue(false);
    drawerButton(root, 'board-pr-finish')!.click();
    await flushBoard(fixture);
    expect(confirmPullRequestFinish).toHaveBeenCalled();
    expect(api.finishTaskPullRequest).not.toHaveBeenCalled();
    confirmPullRequestFinish.mockResolvedValue(true);
    drawerButton(root, 'board-pr-finish')!.click();
    await flushBoard(fixture);
    expect(api.finishTaskPullRequest).toHaveBeenCalledWith(task.id);
    fixture.destroy();
  });

  it('keeps the orders of the pull request disabled while an agent works', async () => {
    const task = prTask({ holder: 'agent-1' });
    api.board.mockReturnValue(of(viewFor(task)));
    api.taskPullRequest.mockReturnValue(
      of(
        prView({
          unsent: [{ id: 'u1', from: 'alice', text: 'Fix the test', url: 'https://github.com/o/r/pull/42#c1' }],
          unsentTotal: 1,
        })
      )
    );
    const fixture = mount();
    fixture.componentInstance.selectedId.set(task.id);
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    expect(drawerButton(root, 'board-pr-send')?.disabled).toBe(true);
    expect(drawerButton(root, 'board-pr-finish')?.disabled).toBe(true);
    expect(drawerButton(root, 'board-pr-check')?.disabled).toBe(true);
    fixture.destroy();
  });

  it('check now draws the answer', async () => {
    const task = prTask();
    api.board.mockReturnValue(of(viewFor(task)));
    api.taskPullRequest.mockReturnValue(of(prView()));
    api.checkTaskPullRequest.mockReturnValue(
      of(prView({ state: 'merged', checks: 'pass', readAt: 1700000001000 }))
    );
    const fixture = mount();
    fixture.componentInstance.selectedId.set(task.id);
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    drawerButton(root, 'board-pr-check')!.click();
    await flushBoard(fixture);
    expect(api.checkTaskPullRequest).toHaveBeenCalledWith(task.id);
    expect(normalizeText(root.querySelector('[data-testid="board-pr-badge"]')?.textContent)).toContain(
      'harness.board.pr.merged'
    );
    fixture.destroy();
  });

  it('the parts are in the order of the map, and the actions at the right', async () => {
    const task = prTask();
    api.board.mockReturnValue(of(viewFor(task)));
    api.taskPullRequest.mockReturnValue(
      of(
        prView({
          checks: 'fail',
          failed: [{ name: 'tests', conclusion: 'failure', url: 'https://github.com/o/r/actions/runs/1/job/7' }],
          unsentTotal: 1,
          unsent: [{ id: 'row-1', from: 'alice', text: 'Please fix this' }],
        })
      )
    );
    const fixture = mount();
    fixture.componentInstance.selectedId.set(task.id);
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    const section = root.querySelector('[data-testid="board-drawer-pull-request"]') as HTMLElement;
    const order = [
      normalizeText(section.textContent).indexOf('harness.board.pr.title'),
      normalizeText(section.textContent).indexOf('harness.board.pr.open'),
      normalizeText(section.textContent).indexOf('tests'),
      normalizeText(section.textContent).indexOf('harness.board.pr.readAt'),
      normalizeText(section.textContent).indexOf('harness.board.pr.keptFrom'),
      normalizeText(section.textContent).indexOf('harness.board.pr.finish'),
      normalizeText(section.textContent).indexOf('harness.board.pr.check'),
    ];
    for (let index = 1; index < order.length; index += 1) {
      expect(order[index], `part ${index} after part ${index - 1}`).toBeGreaterThan(order[index - 1]);
    }
    const actions = section.querySelector('[data-testid="board-pr-actions"]') as HTMLElement;
    expect(actions.classList.contains('justify-end')).toBe(true);
    const ids = Array.from(actions.querySelectorAll('[data-testid]'), (element) =>
      element.getAttribute('data-testid')
    );
    expect(ids).toEqual(['board-pr-finish', 'board-pr-check']);
    expect(actions.lastElementChild?.getAttribute('data-testid')).toBe('board-pr-check');
    fixture.destroy();
  });

  it('a late answer of another task is dropped', async () => {
    const first = prTask({ id: 'pr1' });
    const second = prTask({
      id: 'pr2',
      title: 'Other pull request',
      pullRequest: { host: 'github.com', repository: 'o/r', number: 7, url: 'https://github.com/o/r/pull/7' },
    });
    api.board.mockReturnValue(of(boardView([boardColumn('in_review', ['in_review'], [first, second])])));
    const pending = new Subject<TaskPullRequestView>();
    api.taskPullRequest.mockImplementation((id: string) =>
      id === first.id ? pending.asObservable() : of(prView({ number: 7, url: 'https://github.com/o/r/pull/7' }))
    );
    const fixture = mount();
    fixture.componentInstance.selectedId.set(first.id);
    await flushBoard(fixture);
    fixture.componentInstance.selectedId.set(second.id);
    await flushBoard(fixture);
    pending.next(prView({ number: 42 }));
    pending.complete();
    await flushBoard(fixture);
    const root = harnessRoot(fixture);
    const badge = normalizeText(root.querySelector('[data-testid="board-pr-badge"]')?.textContent);
    expect(badge).toContain('n=7');
    fixture.destroy();
  });

  it('the card shows how its pull request stands, and nothing without one', () => {
    const withPr = prTask({ pullRequestNow: { state: 'open', checks: 'fail', conflict: false } });
    const without = taskView({ id: 'plain', title: 'No pull request', status: 'in_review' });
    api.board.mockReturnValue(of(boardView([boardColumn('in_review', ['in_review'], [withPr, without])])));
    const fixture = mount();
    const root = harnessRoot(fixture);
    const badge = root.querySelector('[data-testid="board-card-pull-request"]');
    expect(badge).not.toBeNull();
    expect(normalizeText(badge?.textContent)).toContain('harness.board.pr.failed n=42');
    const plain = root.querySelector('[data-testid="board-card-plain"]');
    expect(plain?.querySelector('[data-testid="board-card-pull-request"]')).toBeNull();
    fixture.destroy();
  });
  it('the card says its estimate, time, checks, reviews and comments', async () => {
    const now = Date.now();
    const standing = { checks: { passed: 1, total: 2 }, reviews: { approved: 0, changes: 2 } };
    const waiting = taskView({
      id: 't-estimate',
      title: 'Waits with an estimate',
      status: 'todo',
      agentProfileId: 'agent-1',
      costEstimate: { amount: 12.5, currency: 'USD' },
      comments: 4,
      standing,
    });
    const priced = taskView({
      id: 't-priced',
      title: 'Has its cost',
      status: 'todo',
      agentProfileId: 'agent-1',
      costEstimate: { amount: 9, currency: 'USD' },
    });
    const finished = taskView({
      id: 't-finished',
      title: 'Finished',
      status: 'done',
      workedMs: 95 * 60_000,
      standing: { checks: { passed: 2, total: 2 }, reviews: { approved: 1, changes: 0 } },
    });
    const review = taskView({
      id: 't-review',
      title: 'In review',
      status: 'in_review',
      workedMs: 6 * 60_000,
      standing,
    });
    const plain = taskView({ id: 't-plain', title: 'Plain', status: 'todo' });
    const restarted = taskView({
      id: 't-restarted',
      title: 'Restarted',
      status: 'in_progress',
      startedAt: now - 5 * 60_000,
      workedMs: 95 * 60_000,
      agentProfileId: 'agent-1',
    });
    api.aiCostRows.mockReturnValue(
      of([
        {
          provider: 'mock',
          model: 'm',
          inputTokens: 1,
          outputTokens: 1,
          totalCost: 3,
          currency: 'USD',
          taskId: 't-priced',
          createdAt: now,
        } as HarnessCostRow,
      ])
    );
    api.board.mockReturnValue(
      of(
        boardView([
          boardColumn('done', ['done'], [finished]),
          boardColumn('in_review', ['in_review'], [review]),
          boardColumn('in_progress', ['in_progress'], [restarted]),
          boardColumn('todo', ['todo'], [waiting, priced, plain]),
        ])
      )
    );
    const fixture = mount();
    await flushBoard(fixture);
    const root = harnessRoot(fixture);

    const waitingCard = root.querySelector('[data-testid="board-card-t-estimate"]')!;
    const estimate = waitingCard.querySelector('[data-testid="board-card-estimate"]')!;
    expect(estimate).not.toBeNull();
    expect(estimate.tagName).toBe('NGX-DECAF-BADGE');
    const money = new Intl.NumberFormat([], { style: 'currency', currency: 'USD' }).format(12.5);
    expect(estimate.getAttribute('title')).toBe('harness.board.card.estimateFrom');
    expect(normalizeText(estimate.textContent)).toBe(`harness.board.card.estimate amount=${money}`);
    expect(waitingCard.querySelector('[data-testid="board-card-checks"]')).toBeNull();
    expect(waitingCard.querySelector('[data-testid="board-card-reviews"]')).toBeNull();
    expect(normalizeText(waitingCard.querySelector('[data-slot="card-meta"]')?.textContent)).toContain(
      'harness.board.card.comments n=4'
    );

    const pricedCard = root.querySelector('[data-testid="board-card-t-priced"]')!;
    expect(pricedCard.querySelector('[data-testid="board-card-estimate"]')).toBeNull();
    expect(pricedCard.querySelector('[data-testid="board-card-cost"]')).not.toBeNull();
    expect(normalizeText(pricedCard.querySelector('[data-slot="card-meta"]')?.textContent)).not.toContain(
      'harness.board.card.comments'
    );

    const finishedCard = root.querySelector('[data-testid="board-card-t-finished"]')!;
    expect(normalizeText(finishedCard.querySelector('[data-slot="card-meta"]')?.textContent)).toContain(
      'harness.board.card.took'
    );
    const checks = finishedCard.querySelector('[data-testid="board-card-checks"]')!;
    expect(checks).not.toBeNull();
    expect(checks.tagName).toBe('NGX-DECAF-BADGE');
    expect(normalizeText(checks.textContent)).toBe('harness.board.card.checks passed=2 total=2');
    expect(checks.querySelector('span')!.className).toContain('text-success-700');
    const reviews = finishedCard.querySelector('[data-testid="board-card-reviews"]')!;
    expect(reviews).not.toBeNull();
    expect(normalizeText(reviews.textContent)).toBe('harness.board.card.reviewsDone n=1');
    expect(reviews.querySelector('span')!.className).toContain('text-success-700');

    const reviewCard = root.querySelector('[data-testid="board-card-t-review"]')!;
    expect(normalizeText(reviewCard.querySelector('[data-slot="card-meta"]')?.textContent)).toContain(
      'harness.board.card.took'
    );
    const reviewChecks = reviewCard.querySelector('[data-testid="board-card-checks"]')!;
    expect(normalizeText(reviewChecks.textContent)).toBe('harness.board.card.checks passed=1 total=2');
    expect(reviewChecks.querySelector('span')!.className).toContain('text-error-600');
    const reviewVotes = reviewCard.querySelector('[data-testid="board-card-reviews"]')!;
    expect(normalizeText(reviewVotes.textContent)).toBe('harness.board.card.reviewsOpen n=2');
    expect(reviewVotes.querySelector('span')!.className).toContain('text-warning-700');

    const plainCard = root.querySelector('[data-testid="board-card-t-plain"]')!;
    expect(plainCard.querySelector('[data-testid="board-card-estimate"]')).toBeNull();
    expect(plainCard.querySelector('[data-testid="board-card-checks"]')).toBeNull();
    expect(plainCard.querySelector('[data-testid="board-card-reviews"]')).toBeNull();
    expect(normalizeText(plainCard.querySelector('[data-slot="card-meta"]')?.textContent)).not.toContain(
      'harness.board.card.comments'
    );

    const restartedCard = root.querySelector('[data-testid="board-card-t-restarted"]')!;
    const restartedMeta = normalizeText(restartedCard.querySelector('[data-slot="card-meta"]')?.textContent);
    expect(restartedMeta).toContain('harness.board.card.elapsed');
    expect(restartedMeta).not.toContain('harness.board.card.took');
    fixture.destroy();
  });

  it('only a running card has the mark of work', () => {
    const running = taskView({ id: 'r1', title: 'Running', status: 'in_progress', agentProfileId: 'agent-1' });
    const workflow = taskView({ id: 'r2', title: 'Workflow', status: 'in_progress', workflowId: 'wf-1' });
    const idle = taskView({ id: 'r3', title: 'Started by hand', status: 'in_progress' });
    const todo = taskView({ id: 'r4', title: 'Todo with an agent', status: 'todo', agentProfileId: 'agent-1' });
    api.board.mockReturnValue(
      of(
        boardView([
          boardColumn('in_progress', ['in_progress'], [running, workflow, idle]),
          boardColumn('todo', ['todo'], [todo]),
        ])
      )
    );
    const fixture = mount();
    const root = harnessRoot(fixture);
    const mark = (id: string) =>
      root.querySelector(`[data-testid="board-card-${id}"] [data-testid="board-card-running"]`);
    expect(mark('r1')).not.toBeNull();
    expect(mark('r1')!.tagName).toBe('NGX-DECAF-SPINNER');
    expect(mark('r1')!.getAttribute('aria-hidden')).toBe('true');
    expect(mark('r2')).not.toBeNull();
    expect(mark('r3')).toBeNull();
    expect(mark('r4')).toBeNull();
    const card = root.querySelector('[data-testid="board-card-r1"]')!;
    const spinner = card.querySelector('[data-testid="board-card-running"]')!;
    const state = card.querySelector('[data-slot="status-pill"]')!;
    expect(spinner.compareDocumentPosition(state) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fixture.destroy();
  });

  it('a plugin puts its button in the bar, and turned off it is gone', async () => {
    const removeSlots = registerPanelSlots(BOARD_SLOTS);
    let removePanels = registerPluginPanels(
      [TestToolbarPanel, TestToolbarSecondPanel, TestToolbarThirdPanel, TestToolbarFourthPanel],
      TestBed.inject(EnvironmentInjector)
    );
    try {
      api.board.mockReturnValue(
        of(
          boardView(
            [boardColumn('todo', ['todo'], [taskView({ id: 't1', title: 'Card', status: 'todo' })])],
            [{ id: 'jira-1', title: 'Jira', provider: 'jira' }]
          )
        )
      );
      api.boardSourceSettings.mockReturnValue(
        of([
          boardSourceSettingsView({
            sourceId: 'jira',
            title: 'Jira',
            on: true,
            binding: { id: 'b-jira', enabled: true, keySaved: true, config: boardSourceConfig() },
          }),
        ])
      );
      const fixture = mount({ projectId: 'p1', workspaceId: 'w1', sessionId: 's1' });
      const root = harnessRoot(fixture);
      await vi.waitFor(async () => {
        await fixture.whenStable();
        fixture.detectChanges();
        expect(root.querySelector('[data-testid="test-toolbar-button"]')).not.toBeNull();
        expect(root.querySelector('[data-testid="test-toolbar-third"]')).not.toBeNull();
      });
      expect(
        normalizeText(root.querySelector('[data-testid="test-toolbar-button"]')?.textContent)
      ).toBe('p1|w1|s1');
      const sync = root.querySelector('[data-testid="board-sync"]')!;
      const first = root.querySelector('[data-testid="test-toolbar-button"]')!;
      const second = root.querySelector('[data-testid="test-toolbar-second"]')!;
      const third = root.querySelector('[data-testid="test-toolbar-third"]')!;
      const newTask = root.querySelector('[data-testid="board-new-task"]')!;
      for (const [before, after] of [
        [sync, first],
        [first, second],
        [second, third],
        [third, newTask],
      ]) {
        expect(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      }
      const bar = root.querySelector('[data-testid="test-toolbar-fourth"]');
      expect(bar).toBeNull();
      const more = root.querySelector('[data-testid="board-toolbar-more"]')!;
      expect(more).not.toBeNull();
      (more.querySelector('button') as HTMLButtonElement).click();
      fixture.detectChanges();
      const row = root.querySelector('[data-testid="board-toolbar-test.toolbar.4"]') as HTMLButtonElement;
      expect(row).not.toBeNull();
      expect(normalizeText(row.textContent)).toBe('test.toolbar.4.menu');
      row.click();
      fixture.detectChanges();
      await vi.waitFor(async () => {
        await fixture.whenStable();
        fixture.detectChanges();
        expect(
          normalizeText(
            root.querySelector(
              '[data-testid="board-toolbar-panel"] [data-testid="test-toolbar-fourth"]'
            )?.textContent
          )
        ).toBe('fourth s1');
      });

      fixture.componentRef.setInput('sessionId', 's2');
      fixture.detectChanges();
      await vi.waitFor(async () => {
        await fixture.whenStable();
        fixture.detectChanges();
        expect(
          normalizeText(root.querySelector('[data-testid="test-toolbar-button"]')?.textContent)
        ).toBe('p1|w1|s2');
        expect(
          normalizeText(
            root.querySelector(
              '[data-testid="board-toolbar-panel"] [data-testid="test-toolbar-fourth"]'
            )?.textContent
          )
        ).toBe('fourth s2');
      });

      removePanels();
      removePanels = registerPluginPanels(
        [TestToolbarPanel, TestToolbarSecondPanel, TestToolbarThirdPanel, TestToolbarFourthPanel],
        null
      );
      fixture.detectChanges();
      await vi.waitFor(async () => {
        await fixture.whenStable();
        fixture.detectChanges();
        expect(root.querySelector('[data-testid="test-toolbar-button"]')).toBeNull();
        expect(root.querySelector('[data-testid="test-toolbar-third"]')).toBeNull();
        expect(root.querySelector('[data-testid="board-toolbar-more"]')).toBeNull();
        expect(root.querySelector('[data-testid="test-toolbar-fourth"]')).toBeNull();
      });
      fixture.destroy();
    } finally {
      removePanels();
      removeSlots();
    }
  });

  it('a button that fails leaves the bar whole', async () => {
    const original = Logging.for.bind(Logging);
    const warn = vi.fn();
    const spy = vi.spyOn(Logging, 'for').mockImplementation(((...args: Parameters<typeof Logging.for>) => {
      const logger = original(...args);
      return new Proxy(logger, {
        get(target, prop) {
          if (prop === 'warn') return warn;
          const value = Reflect.get(target, prop, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    }) as typeof Logging.for);
    const removeSlots = registerPanelSlots(BOARD_SLOTS);
    const removePanels = registerPluginPanels(
      [TestToolbarPanel, TestToolbarThrowPanel, TestToolbarPartialPanel],
      TestBed.inject(EnvironmentInjector)
    );
    try {
      api.board.mockReturnValue(
        of(
          boardView([
            boardColumn('todo', ['todo'], [taskView({ id: 't1', title: 'Card', status: 'todo' })]),
          ])
        )
      );
      const fixture = mount({ projectId: 'p1' });
      const root = harnessRoot(fixture);
      await vi.waitFor(async () => {
        await fixture.whenStable();
        fixture.detectChanges();
        expect(root.querySelector('[data-testid="test-toolbar-button"]')).not.toBeNull();
        expect(warn).toHaveBeenCalledTimes(1);
      });
      expect(root.querySelector('[data-testid="test-toolbar-throw"]')).toBeNull();
      const partial = root.querySelector('[data-testid="test-toolbar-partial"]');
      expect(partial).not.toBeNull();
      expect(normalizeText(partial?.textContent)).toBe('p1');
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toContain('test.toolbar.bad');
      expect(String(warn.mock.calls[0][0])).toContain('could not be made');
      expect(root.querySelector('[data-testid="board-new-task"]')).not.toBeNull();
      expect(root.querySelector('[data-testid="board-card-t1"]')).not.toBeNull();
      fixture.destroy();
    } finally {
      removePanels();
      removeSlots();
      spy.mockRestore();
    }
  });

  it('moves the card that has the focus with Cmd or Ctrl and the arrows', async () => {
    const first = taskView({ id: 'a', title: 'First', status: 'todo' });
    const second = taskView({ id: 'b', title: 'Second', status: 'in_progress' });
    const last = taskView({ id: 'c', title: 'Last', status: 'cancelled' });
    api.board.mockReturnValue(
      of(
        boardView([
          boardColumn('todo', ['todo'], [first]),
          boardColumn('in_progress', ['in_progress'], [second]),
          boardColumn('cancelled', ['cancelled'], [last]),
        ])
      )
    );
    api.moveTaskToColumn.mockReturnValue(
      of(taskView({ id: 'a', title: 'First', status: 'in_progress', columnId: 'in_progress' }))
    );
    const originalPlatform = Object.getOwnPropertyDescriptor(Navigator.prototype, 'platform');
    const setPlatform = (value: string) =>
      Object.defineProperty(navigator, 'platform', { configurable: true, get: () => value });
    const press = (card: HTMLElement, init: KeyboardEventInit): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
      card.dispatchEvent(event);
      return event;
    };
    try {
      setPlatform('Linux x86_64');
      const fixture = mount();
      const root = harnessRoot(fixture);
      const cardOf = (column: string, id: string) =>
        root.querySelector(`[data-column-id="${column}"] [data-testid="board-card-${id}"]`) as HTMLElement;
      const handleOf = (id: string) =>
        root.querySelector(`[data-kanban-task-id="${id}"]`) as HTMLElement;
      const live = () => normalizeText(root.querySelector('[data-testid="board-live"]')?.textContent);

      // library keys continue: Space grabs, ArrowRight previews the next column, Enter commits.
      handleOf('a').focus();
      press(handleOf('a'), { key: ' ', code: 'Space' });
      press(handleOf('a'), { key: 'ArrowRight' });
      press(handleOf('a'), { key: 'Enter' });
      fixture.detectChanges();
      expect(api.moveTaskToColumn).toHaveBeenCalledWith('a', 'in_progress', undefined);
      api.moveTaskToColumn.mockClear();
      fixture.componentInstance.movedMessage.set('');

      // At the first column nothing happens.
      handleOf('a').focus();
      press(handleOf('a'), { key: 'ArrowUp', ctrlKey: true });
      fixture.detectChanges();
      expect(api.moveTaskToColumn).not.toHaveBeenCalled();
      expect(live()).toBe('');

      // A key outside a card is left alone.
      const outside = root.querySelector('[data-testid="board-new-task"]') as HTMLElement;
      const outsideKey = press(outside, { key: 'ArrowDown', ctrlKey: true });
      fixture.detectChanges();
      expect(outsideKey.defaultPrevented).toBe(false);
      expect(api.moveTaskToColumn).not.toHaveBeenCalled();

      // Ctrl and the arrow down moves the card to the next column; the focus stays on it.
      handleOf('a').focus();
      const down = press(handleOf('a'), { key: 'ArrowDown', ctrlKey: true });
      fixture.detectChanges();
      expect(down.defaultPrevented).toBe(true);
      expect(api.moveTaskToColumn).toHaveBeenCalledTimes(1);
      expect(api.moveTaskToColumn).toHaveBeenCalledWith('a', 'in_progress', undefined);
      expect(document.activeElement).toBe(handleOf('a'));
      expect(live()).toContain('harness.board.card.movedTo');
      expect(live()).toContain('title=First');
      expect(live()).toContain('column=in_progress');
      api.moveTaskToColumn.mockClear();

      // Outside a Mac Cmd alone does nothing.
      handleOf('b').focus();
      press(handleOf('b'), { key: 'ArrowDown', metaKey: true });
      fixture.detectChanges();
      expect(api.moveTaskToColumn).not.toHaveBeenCalled();
      expect(confirmBoard).not.toHaveBeenCalled();

      // At the last column nothing happens.
      handleOf('c').focus();
      press(handleOf('c'), { key: 'ArrowDown', ctrlKey: true });
      fixture.detectChanges();
      expect(api.moveTaskToColumn).not.toHaveBeenCalled();

      // A column that cancels asks first; No sends nothing and says nothing.
      fixture.componentInstance.movedMessage.set('');
      confirmBoard.mockResolvedValue(false);
      handleOf('b').focus();
      press(handleOf('b'), { key: 'ArrowDown', ctrlKey: true });
      await flushBoard(fixture);
      expect(confirmBoard).toHaveBeenCalledTimes(1);
      expect(api.moveTaskToColumn).not.toHaveBeenCalled();
      expect(live()).toBe('');

      // Yes sends the column; a refusal shows in the alert, says nothing and the card stays.
      confirmBoard.mockResolvedValue(true);
      api.moveTaskToColumn.mockReturnValueOnce(
        throwError(() => ({ status: 409, error: { message: 'Choose an agent first' } }))
      );
      handleOf('b').focus();
      press(handleOf('b'), { key: 'ArrowDown', ctrlKey: true });
      await flushBoard(fixture);
      expect(api.moveTaskToColumn).toHaveBeenCalledWith('b', 'cancelled', undefined);
      const alert = harnessRoot(fixture).querySelector('ngx-decaf-alert[data-testid="board-alert"]');
      expect(normalizeText(alert?.textContent)).toContain('Choose an agent first');
      expect(cardOf('in_progress', 'b')).not.toBeNull();
      expect(live()).toBe('');
      api.moveTaskToColumn.mockClear();

      // On a Mac it is Cmd, not Ctrl.
      setPlatform('MacIntel');
      handleOf('a').focus();
      press(handleOf('a'), { key: 'ArrowDown', ctrlKey: true });
      fixture.detectChanges();
      expect(api.moveTaskToColumn).not.toHaveBeenCalled();
      const macDown = press(handleOf('a'), { key: 'ArrowDown', metaKey: true });
      fixture.detectChanges();
      expect(macDown.defaultPrevented).toBe(true);
      expect(api.moveTaskToColumn).toHaveBeenCalledWith('a', 'in_progress', undefined);
      fixture.destroy();
    } finally {
      delete (navigator as unknown as Record<string, unknown>)['platform'];
      if (!originalPlatform) delete (Navigator.prototype as unknown as Record<string, unknown>)['platform'];
    }
  });
});