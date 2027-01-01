/**
 * @module harness-ui/projects/harness-projects-page/harness-projects-page.component.spec
 * @description Component contract of the harness projects page.
 * @summary Proves the regions of the base and their order, the server numbers, money and time
 * formatting, pinned and archived rows, the search, the address and inspector, the new-project
 * window with registered and disk folders, the key conflict, the pause window, the resume approval
 * question, the activity filters, the stale-answer guard, loading/failure/empty/no-result states
 * and the accessibility checks in light and dark.
 */
import { ElementRef, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import type { Event as RouterEvent } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AngularEngineKeys, NgxMediaService } from '@decaf-ts/for-angular';
import {
  HARNESS_PAGE_UPDATES,
  setActivePlugins,
  type HarnessPageUpdates,
} from '@decaf-ts/harness-core/ui/common';
import type {
  ProjectDetail,
  ProjectLine,
  ProjectTaskRow,
  ProjectsOverview,
} from '@decaf-ts/harness/shared';
import { HarnessProjectsPage } from './harness-projects-page.component';
import {
  createFakeHarnessApi,
  expectNoAxeViolations,
  harnessRoot,
  harnessTestProviders,
  mountHarness,
  normalizeText,
  projectDetail,
  projectLine,
  workspaceView,
} from '@harness/testing/harness-ui-testing';

const WORKSPACES = [
  workspaceView({ workspaceId: 'ws-1', title: 'Main workspace', path: '/main' }),
  workspaceView({ workspaceId: 'ws-2', title: 'Scratch workspace', path: '/scratch' }),
];

function line(overrides: Partial<ProjectLine> & { id: string; name: string; key: string }): ProjectLine {
  return projectLine(overrides);
}

const ALPHA = line({
  id: 'p1',
  name: 'Alpha',
  key: 'ALP',
  pinned: true,
  folder: 'alpha',
  folders: 2,
  openTasks: 3,
  running: 2,
  blocked: 1,
  agents: [{ id: 'a1', name: 'Mara', open: 2, running: 1 }],
  spend: [{ amount: 6, currency: 'USD' }],
  budget: { limit: 100, spent: 6, left: 94, currency: 'USD', state: 'ok', alertAt: 80 },
  health: 'healthy',
});

const BETA = line({
  id: 'p2',
  name: 'Beta',
  key: 'BET',
  folder: 'beta',
  folders: 1,
  openTasks: 1,
  running: 1,
  blocked: 0,
  agents: [{ id: 'a2', name: 'Ivo', open: 1, running: 1 }],
  spend: [{ amount: 12, currency: 'USD' }],
  budget: { limit: 50, spent: 12, left: 38, currency: 'USD', state: 'ok', alertAt: 80 },
  topAgent: 'Ivo',
  lastRunAt: 1_699_999_880_000,
  health: 'attention',
  reasons: ['blocked'],
});

function task(overrides: Partial<ProjectTaskRow> & { id: string }): ProjectTaskRow {
  return {
    title: `Task ${overrides.id}`,
    status: 'todo',
    priority: 'medium',
    updatedAt: 1_699_999_880_000,
    ...overrides,
  };
}

function detailOf(overrides: Partial<ProjectDetail> = {}): ProjectDetail {
  return projectDetail({
    ...ALPHA,
    branch: 'main',
    waiting: 1,
    folderList: [
      { id: 'ws-1', title: 'Harness', path: '/work/harness', main: true, missing: false },
      { id: 'ws-2', title: 'Careers', path: '/work/careers', main: false, missing: false },
    ],
    tasks: [
      task({
        id: 't1',
        title: 'Ship it',
        status: 'in_progress',
        projectId: 'p1',
        projectName: 'Alpha',
        folderId: 'ws-1',
        agent: 'Mara',
      }),
    ],
    conversations: [
      {
        id: 's1',
        title: 'Fix the build',
        folderId: 'ws-1',
        updatedAt: 1_699_999_800_000,
        running: false,
      },
    ],
    integrations: [{ provider: 'github' }],
    ...overrides,
  });
}

interface ITestRouter {
  url: string;
  events: Subject<RouterEvent>;
  readonly navigateByUrl: ReturnType<typeof vi.fn>;
}

function overview(projects: ProjectLine[], totals: Partial<ProjectsOverview['totals']> = {}): ProjectsOverview {
  const paused = projects.filter((entry) => entry.pausedAt !== undefined).length;
  const archived = projects.filter((entry) => entry.archivedAt !== undefined).length;
  return {
    totals: {
      active: projects.length - paused - archived,
      paused,
      archived,
      openTasks: projects.reduce((sum, entry) => sum + entry.openTasks, 0),
      running: projects.reduce((sum, entry) => sum + entry.running, 0),
      blocked: projects.reduce((sum, entry) => sum + entry.blocked, 0),
      attention: 0,
      spend: [{ amount: 42.8, currency: 'USD' }],
      priceUnknown: false,
      budgetLeft: [{ amount: 207.2, currency: 'USD' }],
      budgeted: projects.filter((entry) => entry.budget).length,
      ...totals,
    },
    projects,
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

describe('HarnessProjectsPage', () => {
  let api: ReturnType<typeof createFakeHarnessApi>;
  let updates: HarnessPageUpdates;
  let observed: Array<{ name: string; id: string; changed: (data?: unknown) => void }>;

  beforeEach(() => {
    api = createFakeHarnessApi();
    observed = [];
    updates = {
      observe: vi.fn((name: string, id: string, changed: (data?: unknown) => void) => {
        observed.push({ name, id, changed });
        return vi.fn();
      }),
    } as unknown as HarnessPageUpdates;
    TestBed.configureTestingModule({
      imports: [HarnessProjectsPage],
      providers: [
        ...harnessTestProviders(api),
        mediaProvider(),
        { provide: HARNESS_PAGE_UPDATES, useValue: updates },
      ],
    });
  });

  afterEach(() => {
    setActivePlugins(null);
    TestBed.resetTestingModule();
  });

  function mount(inputs: Record<string, unknown> = {}): ComponentFixture<HarnessProjectsPage> {
    return mountHarness(HarnessProjectsPage, inputs);
  }

  function configureWithRouter(
    url: string,
    setup?: (fake: ReturnType<typeof createFakeHarnessApi>) => void
  ): {
    fixture: ComponentFixture<HarnessProjectsPage>;
    fake: ReturnType<typeof createFakeHarnessApi>;
    router: ITestRouter;
  } {
    TestBed.resetTestingModule();
    observed = [];
    const fake = createFakeHarnessApi();
    setup?.(fake);
    const events = new Subject<RouterEvent>();
    const router: ITestRouter = { url, events, navigateByUrl: vi.fn(async () => true) };
    const routerUpdates: HarnessPageUpdates = {
      observe: vi.fn((name: string, id: string, changed: (data?: unknown) => void) => {
        observed.push({ name, id, changed });
        return vi.fn();
      }),
    } as unknown as HarnessPageUpdates;
    TestBed.configureTestingModule({
      imports: [HarnessProjectsPage],
      providers: [
        ...harnessTestProviders(fake),
        mediaProvider(),
        { provide: HARNESS_PAGE_UPDATES, useValue: routerUpdates },
        { provide: Router, useValue: router },
      ],
    });
    const fixture = mountHarness(HarnessProjectsPage);
    return { fixture, fake, router };
  }

  function navigateTo(
    fixture: ComponentFixture<HarnessProjectsPage>,
    router: ITestRouter,
    url: string
  ): void {
    router.url = url;
    router.events.next(new NavigationEnd(1, url, url));
    fixture.detectChanges();
  }

  function taskRows(fixture: ComponentFixture<HarnessProjectsPage>): HTMLElement[] {
    return Array.from(
      harnessRoot(fixture).querySelectorAll<HTMLElement>('[data-testid^="projects-task-row-"]')
    );
  }

  function byTestId<T extends HTMLElement = HTMLElement>(
    fixture: ComponentFixture<HarnessProjectsPage>,
    testId: string
  ): T | null {
    return harnessRoot(fixture).querySelector(`[data-testid="${testId}"]`);
  }

  function click(fixture: ComponentFixture<HarnessProjectsPage>, testId: string): void {
    const host = byTestId(fixture, testId);
    const button = host?.matches('button') ? host : host?.querySelector('button');
    expect(button, `button inside ${testId}`).not.toBeNull();
    (button as HTMLElement).click();
    fixture.detectChanges();
  }

  function inputIn(fixture: ComponentFixture<HarnessProjectsPage>, testId: string, selector = 'input'): HTMLInputElement {
    const host = byTestId(fixture, testId);
    const control = host?.querySelector(selector);
    expect(control, `${selector} inside ${testId}`).not.toBeNull();
    return control as HTMLInputElement;
  }

  function openCreate(fixture: ComponentFixture<HarnessProjectsPage>): void {
    click(fixture, 'projects-new');
  }

  function selectWorkspace(fixture: ComponentFixture<HarnessProjectsPage>, workspaceId: string): void {
    const host = byTestId(fixture, 'projects-create-picker-select');
    const combobox = host?.querySelector<HTMLElement>('[role="combobox"]');
    expect(combobox).not.toBeNull();
    combobox!.click();
    fixture.detectChanges();
    const labels: Record<string, string> = {
      'ws-1': 'Main workspace — /main',
      'ws-2': 'Scratch workspace — /scratch',
    };
    const option = Array.from(host?.querySelectorAll<HTMLElement>('[role="option"]') ?? []).find(
      (candidate) => normalizeText(candidate.textContent) === (labels[workspaceId] ?? workspaceId)
    );
    expect(option, `workspace option ${workspaceId}`).toBeTruthy();
    option!.click();
    fixture.detectChanges();
  }

  async function settle(): Promise<void> {
    for (let turn = 0; turn < 6; turn += 1) await Promise.resolve();
  }

  it('draws the regions of the base in order', () => {
    api.projectsOverview.mockReturnValue(of(overview([ALPHA, BETA])));
    const fixture = mount();
    const root = harnessRoot(fixture);

    const sidebar = byTestId(fixture, 'projects-sidebar');
    const summary = byTestId(fixture, 'projects-summary');
    const cards = byTestId(fixture, 'projects-cards');
    const activity = byTestId(fixture, 'projects-activity');
    const inspector = byTestId(fixture, 'projects-inspector');

    expect(sidebar?.tagName).toBe('ASIDE');
    expect(summary?.tagName).toBe('NGX-DECAF-HARNESS-SETTINGS-CARD');
    expect(cards?.tagName).toBe('UL');
    expect(activity?.tagName).toBe('NGX-DECAF-HARNESS-SETTINGS-CARD');
    expect(inspector?.tagName).toBe('ASIDE');

    for (const element of [sidebar, summary, cards, activity, inspector]) {
      expect(element).not.toBeNull();
    }
    const order = [sidebar!, summary!, cards!, activity!, inspector!];
    for (let index = 1; index < order.length; index += 1) {
      expect(
        order[index - 1].compareDocumentPosition(order[index]) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    }
    expect(root.querySelector('[data-testid="projects-header"]')).not.toBeNull();
  });

  it('the tiles show the numbers of the server', () => {
    api.projectsOverview.mockReturnValue(
      of(
        overview([ALPHA, BETA], {
          active: 2,
          paused: 1,
          archived: 1,
          openTasks: 38,
          running: 12,
          blocked: 4,
          spend: [{ amount: 42.8, currency: 'USD' }],
          budgetLeft: [{ amount: 207.2, currency: 'USD' }],
          budgeted: 4,
        })
      )
    );
    const fixture = mount();

    expect(normalizeText(byTestId(fixture, 'projects-tile-active')?.textContent)).toContain(
      'harness.projects.tile.active'
    );
    expect(normalizeText(byTestId(fixture, 'projects-tile-active')?.textContent)).toContain('2 / 2');
    expect(normalizeText(byTestId(fixture, 'projects-tile-active')?.textContent)).toContain('paused=1');
    expect(normalizeText(byTestId(fixture, 'projects-tile-open')?.textContent)).toContain('38');
    expect(normalizeText(byTestId(fixture, 'projects-tile-open')?.textContent)).toContain('running=12');
    expect(normalizeText(byTestId(fixture, 'projects-tile-spend')?.textContent)).toContain('$42.80');
    expect(normalizeText(byTestId(fixture, 'projects-tile-left')?.textContent)).toContain('$207.20');
    expect(normalizeText(byTestId(fixture, 'projects-tile-left')?.textContent)).toContain('count=4');
  });

  it('two currencies and an unknown price are written', () => {
    api.projectsOverview.mockReturnValue(
      of(
        overview([ALPHA], {
          spend: [
            { amount: 6, currency: 'USD' },
            { amount: 10, currency: 'EUR' },
          ],
          priceUnknown: true,
        })
      )
    );
    const fixture = mount();

    const spend = normalizeText(byTestId(fixture, 'projects-tile-spend')?.textContent);
    expect(spend).toContain('$6.00 + €10.00');
    expect(spend).toContain('harness.projects.priceUnknown');
  });

  it('pinned come first and archived only when asked', () => {
    const archived = line({
      id: 'p3',
      name: 'Gamma',
      key: 'GAM',
      archivedAt: 1_699_000_000_000,
      health: 'archived',
    });
    api.projectsOverview.mockReturnValue(of(overview([BETA, ALPHA, archived])));
    const fixture = mount();

    const cards = Array.from(harnessRoot(fixture).querySelectorAll('li[data-testid^="project-card-"]')).map(
      (card) => card.getAttribute('data-testid')
    );
    expect(cards).toEqual(['project-card-p1', 'project-card-p2']);
    expect(byTestId(fixture, 'projects-archived')).toBeNull();
    expect(byTestId(fixture, 'project-nav-p3')).toBeNull();

    fixture.componentInstance.setShowArchived({ value: 'true' });
    fixture.detectChanges();

    expect(byTestId(fixture, 'projects-archived')).not.toBeNull();
    expect(byTestId(fixture, 'project-nav-p3')).not.toBeNull();
    expect(byTestId(fixture, 'project-card-p3')).not.toBeNull();
    const pinned = Array.from(byTestId(fixture, 'projects-pinned')?.querySelectorAll('[data-testid^="project-nav-"]') ?? []).map(
      (row) => row.getAttribute('data-testid')
    );
    expect(pinned).toEqual(['project-nav-p1']);
  });

  it('the search filters list, cards and table', () => {
    api.projectsOverview.mockReturnValue(of(overview([ALPHA, BETA])));
    const fixture = mount();

    fixture.componentInstance.onSearch('Beta');
    fixture.detectChanges();

    expect(byTestId(fixture, 'project-nav-p1')).toBeNull();
    expect(byTestId(fixture, 'project-nav-p2')).not.toBeNull();
    expect(byTestId(fixture, 'project-card-p1')).toBeNull();
    expect(byTestId(fixture, 'project-card-p2')).not.toBeNull();
    expect(byTestId(fixture, 'project-activity-p1')).toBeNull();
    expect(byTestId(fixture, 'project-activity-p2')).not.toBeNull();
  });

  it('choosing keeps the project in the address and fills the inspector', () => {
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'url', 'get').mockReturnValue('/projects?view=tasks&project=p1');
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    api.projectsOverview.mockReturnValue(of(overview([ALPHA, BETA])));
    const fixture = mount();

    expect(normalizeText(byTestId(fixture, 'projects-inspector')?.querySelector('h2')?.textContent)).toBe('Alpha');

    click(fixture, 'project-nav-p2');

    expect(fixture.componentInstance.selectedProject()?.id).toBe('p2');
    expect(navigate).toHaveBeenCalledWith('/projects?view=tasks&project=p2', { replaceUrl: true });
    expect(normalizeText(byTestId(fixture, 'projects-inspector')?.querySelector('h2')?.textContent)).toBe('Beta');
    expect(normalizeText(byTestId(fixture, 'projects-inspector')?.textContent)).toContain('Ivo');
  });

  it('creates with a registered folder and one from the disk, once', async () => {
    api.projectsOverview.mockReturnValue(of(overview([ALPHA, BETA])));
    api.workspaces.mockReturnValue(of(WORKSPACES));
    api.createWorkspace.mockReturnValue(
      of({ workspace: workspaceView({ workspaceId: 'ws-9', title: 'Disk folder', path: '/disk' }), created: true })
    );
    const created = new Subject<unknown>();
    api.createProject.mockReturnValue(created.asObservable());

    const fixture = mount();
    openCreate(fixture);
    await settle();
    fixture.detectChanges();

    expect(api.workspaces).toHaveBeenCalled();
    expect(byTestId(fixture, 'projects-create')).not.toBeNull();
    fixture.componentInstance.form.patchValue({
      name: 'Gamma',
      description: 'A new project',
      defaultBranch: 'main',
    });
    fixture.detectChanges();
    expect(inputIn(fixture, 'projects-create-key').value).toBe('GAMMA');

    selectWorkspace(fixture, 'ws-1');
    expect(byTestId(fixture, 'projects-create-folder-ws-1')).not.toBeNull();

    fixture.componentInstance.diskPath.set('/disk');
    click(fixture, 'projects-create-add-folder');
    expect(api.createWorkspace).toHaveBeenCalledTimes(1);
    expect(api.createWorkspace).toHaveBeenCalledWith({ path: '/disk', projectId: null });
    expect(byTestId(fixture, 'projects-create-folder-ws-9')).not.toBeNull();

    click(fixture, 'projects-create-submit');
    fixture.componentInstance.create();
    expect(api.createProject).toHaveBeenCalledTimes(1);
    expect(api.createProject).toHaveBeenCalledWith({
      name: 'Gamma',
      key: 'GAMMA',
      description: 'A new project',
      defaultBranch: 'main',
      workspaceIds: ['ws-1', 'ws-9'],
    });

    created.next({});
    created.complete();
    fixture.detectChanges();
    expect(fixture.componentInstance.createOpen()).toBe(false);
    expect(api.projectsOverview).toHaveBeenCalledTimes(2);
  });

  it('a key in use shows beside the field and keeps what was typed', () => {
    api.projectsOverview.mockReturnValue(of(overview([ALPHA])));
    api.workspaces.mockReturnValue(of(WORKSPACES));
    api.createProject.mockReturnValue(
      throwError(() => ({ status: 409, error: 'Project key "GAM" is already used by "Alpha"' }))
    );

    const fixture = mount();
    openCreate(fixture);
    fixture.componentInstance.form.patchValue({ name: 'Gamma', key: 'GAM' });
    fixture.detectChanges();
    click(fixture, 'projects-create-submit');

    expect(byTestId(fixture, 'projects-create-key-error')).not.toBeNull();
    expect(normalizeText(byTestId(fixture, 'projects-create-key-error')?.textContent)).toContain('already used');
    expect(byTestId(fixture, 'projects-create-error')).toBeNull();
    expect(inputIn(fixture, 'projects-create-name').value).toBe('Gamma');
    expect(inputIn(fixture, 'projects-create-key').value).toBe('GAM');
    expect(fixture.componentInstance.createOpen()).toBe(true);
  });

  it('the switch asks, and pauses with or without stopping', () => {
    const busy = new Subject<unknown>();
    api.projectsOverview.mockReturnValue(of(overview([ALPHA, BETA])));
    api.pauseProject.mockReturnValue(busy.asObservable());

    const fixture = mount();
    fixture.componentInstance.handlePauseToggle(ALPHA, { value: 'true' });
    fixture.detectChanges();

    expect(api.pauseProject).not.toHaveBeenCalled();
    expect(fixture.componentInstance.pauseOpen()).toBe(true);
    expect(normalizeText(byTestId(fixture, 'projects-pause-text')?.textContent)).toContain('count=2');
    expect(byTestId(fixture, 'projects-pause-workflow')).not.toBeNull();
    expect(byTestId(fixture, 'projects-pause-stop')).not.toBeNull();

    click(fixture, 'projects-pause-stop');
    expect(api.pauseProject).toHaveBeenCalledWith('p1', true);
    expect(fixture.componentInstance.pausing()).toBe(true);
    expect(byTestId(fixture, 'projects-paused')).not.toBeNull();

    busy.next({ project: {}, stopped: { tasks: [], workflows: [], conversations: [] } });
    busy.complete();
    fixture.detectChanges();
    expect(fixture.componentInstance.pauseOpen()).toBe(false);

    api.pauseProject.mockClear();
    api.pauseProject.mockReturnValue(of({ project: {}, stopped: { tasks: [], workflows: [], conversations: [] } }));
    const idle = { ...BETA, running: 0 };
    fixture.componentInstance.handlePauseToggle(idle, { value: 'true' });
    fixture.detectChanges();
    expect(byTestId(fixture, 'projects-pause-stop')).toBeNull();
    click(fixture, 'projects-pause-confirm');
    expect(api.pauseProject).toHaveBeenCalledWith('p2');
  });

  it('a resume that needs the PIN asks it', async () => {
    const paused = { ...ALPHA, pausedAt: 1_699_000_000_000, health: 'paused' as const };
    api.projectsOverview.mockReturnValue(of(overview([paused])));
    api.resumeProject
      .mockReturnValueOnce(throwError(() => ({ status: 401, error: 'A PIN is required' })))
      .mockReturnValue(of({ project: {}, started: [], failed: [] }));
    api.approvalAccess.mockReturnValue(of({ secret: 'pin', pinLength: 4 }));

    const fixture = mount();
    fixture.componentInstance.handlePauseToggle(paused, { value: 'false' });
    await settle();
    fixture.detectChanges();

    expect(api.resumeProject).toHaveBeenCalledTimes(1);
    expect(byTestId(fixture, 'projects-approval')).not.toBeNull();
    expect(byTestId(fixture, 'projects-approval-pin')).not.toBeNull();

    const owner = (fixture.componentInstance as unknown as {
      approval: { submit(value: string): void };
    }).approval;
    owner.submit('1234');
    fixture.detectChanges();

    expect(api.resumeProject).toHaveBeenCalledTimes(2);
    expect(api.resumeProject).toHaveBeenLastCalledWith('p1', { pin: '1234' });
    expect(byTestId(fixture, 'projects-approval')).toBeNull();
  });

  it('the period and the agent read the table again', () => {
    const filtered = overview([{ ...ALPHA, running: 9 }, BETA]);
    api.projectsOverview.mockReturnValueOnce(of(overview([ALPHA, BETA]))).mockReturnValue(of(filtered));

    const fixture = mount();
    fixture.componentInstance.setPeriod({ value: '7' });
    fixture.detectChanges();

    expect(api.projectsOverview).toHaveBeenLastCalledWith({ days: 7 });
    expect(normalizeText(byTestId(fixture, 'project-activity-p1')?.textContent)).toContain('9');

    fixture.componentInstance.setAgent({ value: 'a1' });
    fixture.detectChanges();
    expect(api.projectsOverview).toHaveBeenLastCalledWith({ days: 7, agentId: 'a1' });
  });

  it('the card and the inspector keep the spend of the month while the table is filtered', () => {
    const filtered = overview([
      {
        ...ALPHA,
        spend: [{ amount: 20, currency: 'USD' }],
        priceUnknown: false,
        budget: undefined,
      },
      BETA,
    ]);
    api.projectsOverview.mockReturnValueOnce(of(overview([ALPHA, BETA]))).mockReturnValue(of(filtered));

    const fixture = mount();
    fixture.componentInstance.setPeriod({ value: '7' });
    fixture.detectChanges();

    expect(normalizeText(byTestId(fixture, 'project-activity-p1')?.textContent)).toContain('$20.00');
    expect(normalizeText(byTestId(fixture, 'project-card-p1')?.textContent)).toContain('$6.00');
    expect(normalizeText(byTestId(fixture, 'projects-inspector')?.textContent)).toContain('$6.00');
  });

  it('an older answer does not replace a newer one', () => {
    const first = new Subject<ProjectsOverview>();
    const second = new Subject<ProjectsOverview>();
    api.projectsOverview.mockReturnValueOnce(first.asObservable()).mockReturnValueOnce(second.asObservable());

    const fixture = mount();
    const projectChange = observed.find((entry) => entry.name === 'Project')?.changed;
    expect(projectChange).toBeTruthy();
    projectChange!();

    second.next(overview([{ ...ALPHA, name: 'Newer' }]));
    second.complete();
    first.next(overview([{ ...ALPHA, name: 'Older' }]));
    first.complete();
    fixture.detectChanges();

    expect(normalizeText(byTestId(fixture, 'project-card-p1')?.textContent)).toContain('Newer');
    expect(normalizeText(byTestId(fixture, 'project-card-p1')?.textContent)).not.toContain('Older');
  });

  it('loading, failure with Retry, no project and no result', () => {
    api.projectsOverview.mockReturnValue(new Subject<never>().asObservable());
    const loading = mount();
    expect(byTestId(loading, 'settings-card-loading')).not.toBeNull();
    expect(byTestId(loading, 'projects-sidebar')).toBeNull();
    expect(byTestId(loading, 'projects-cards')).toBeNull();
    expect(byTestId(loading, 'projects-activity')).toBeNull();
    expect(byTestId(loading, 'projects-inspector')).toBeNull();
    TestBed.resetTestingModule();

    api = createFakeHarnessApi();
    api.projectsOverview
      .mockReturnValueOnce(throwError(() => ({ status: 500, error: 'boom' })))
      .mockReturnValue(of(overview([ALPHA])));
    TestBed.configureTestingModule({
      imports: [HarnessProjectsPage],
      providers: [...harnessTestProviders(api), mediaProvider(), { provide: HARNESS_PAGE_UPDATES, useValue: updates }],
    });
    const failed = mount();
    expect(byTestId(failed, 'settings-card-error')).not.toBeNull();
    expect(byTestId(failed, 'projects-sidebar')).toBeNull();
    click(failed, 'settings-card-retry');
    expect(api.projectsOverview).toHaveBeenCalledTimes(2);
    expect(byTestId(failed, 'projects-sidebar')).not.toBeNull();
    TestBed.resetTestingModule();

    api = createFakeHarnessApi();
    api.projectsOverview.mockReturnValue(of(overview([])));
    TestBed.configureTestingModule({
      imports: [HarnessProjectsPage],
      providers: [...harnessTestProviders(api), mediaProvider(), { provide: HARNESS_PAGE_UPDATES, useValue: updates }],
    });
    const empty = mount();
    expect(byTestId(empty, 'projects-empty')).not.toBeNull();
    expect(byTestId(empty, 'projects-new-empty')).not.toBeNull();
    expect(byTestId(empty, 'projects-cards')).toBeNull();
    TestBed.resetTestingModule();

    api = createFakeHarnessApi();
    api.projectsOverview.mockReturnValue(of(overview([ALPHA, BETA])));
    TestBed.configureTestingModule({
      imports: [HarnessProjectsPage],
      providers: [...harnessTestProviders(api), mediaProvider(), { provide: HARNESS_PAGE_UPDATES, useValue: updates }],
    });
    const noResult = mount();
    noResult.componentInstance.onSearch('zzz');
    noResult.detectChanges();
    expect(byTestId(noResult, 'projects-no-result')).not.toBeNull();
    expect(byTestId(noResult, 'projects-cards')).toBeNull();
  });

  it('a pause failure from the settings stays in its work card', () => {
    const { fixture } = configureWithRouter('/projects/p1?view=settings', (fake) => {
      fake.projectsOverview.mockReturnValue(of(overview([ALPHA])));
      fake.projectDetail.mockReturnValue(of(detailOf()));
      fake.pauseProject.mockReturnValue(throwError(() => ({ status: 500, error: 'cannot pause' })));
    });
    const toggle = byTestId(fixture, 'settings-paused')?.querySelector('input') as HTMLInputElement | null;
    expect(toggle).not.toBeNull();
    toggle!.click();
    fixture.detectChanges();
    expect(byTestId(fixture, 'projects-pause')).not.toBeNull();
    click(fixture, 'projects-pause-confirm');
    fixture.detectChanges();
    expect(normalizeText(byTestId(fixture, 'settings-work-error')?.textContent)).toContain('cannot pause');
    expect(byTestId(fixture, 'projects-action-error')).toBeNull();
  });

  it('a cancelled pause restores the paused switch to the stored state', () => {
    const { fixture } = configureWithRouter('/projects/p1?view=settings', (fake) => {
      fake.projectsOverview.mockReturnValue(of(overview([ALPHA])));
      fake.projectDetail.mockReturnValue(of(detailOf()));
    });
    const toggle = byTestId(fixture, 'settings-paused')?.querySelector('input') as HTMLInputElement | null;
    expect(toggle).not.toBeNull();
    expect(toggle!.checked).toBe(false);
    toggle!.click();
    fixture.detectChanges();
    expect(byTestId(fixture, 'projects-pause')).not.toBeNull();
    click(fixture, 'projects-pause-cancel');
    fixture.detectChanges();
    const restored = byTestId(fixture, 'settings-paused')?.querySelector('input') as HTMLInputElement | null;
    expect(restored).not.toBeNull();
    expect(restored!.checked).toBe(false);
  });

  it('a resume failure from the settings stays in its work card', async () => {
    const paused = detailOf({ pausedAt: 1_699_000_000_000 });
    const { fixture } = configureWithRouter('/projects/p1?view=settings', (fake) => {
      fake.projectsOverview.mockReturnValue(of(overview([{ ...ALPHA, pausedAt: 1_699_000_000_000 }])));
      fake.projectDetail.mockReturnValue(of(paused));
      fake.resumeProject.mockReturnValue(throwError(() => ({ status: 500, error: 'cannot resume' })));
    });
    const toggle = byTestId(fixture, 'settings-paused')?.querySelector('input') as HTMLInputElement | null;
    expect(toggle).not.toBeNull();
    expect(toggle!.checked).toBe(true);
    toggle!.click();
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, 'settings-work-error')).not.toBeNull();
    });
    expect(normalizeText(byTestId(fixture, 'settings-work-error')?.textContent)).toContain('cannot resume');
    expect(byTestId(fixture, 'projects-action-error')).toBeNull();
  });

  it('no accessibility violation, light and dark', async () => {
    api.projectsOverview.mockReturnValue(of(overview([ALPHA, BETA])));
    const fixture = mount();
    await expectNoAxeViolations(harnessRoot(fixture));

    mediaDark.set(true);
    fixture.detectChanges();
    await expectNoAxeViolations(harnessRoot(fixture));
  });

  it('exposes the IDecafComponent surface and follows the media service palette', () => {
    api.projectsOverview.mockReturnValue(of(overview([ALPHA])));
    const mounted = mount({ className: 'caller-class' });
    const component = mounted.componentInstance;
    expect(isSignal(component.className)).toBe(true);
    expect(isSignal(component.uid)).toBe(true);
    expect(isSignal(component.locale)).toBe(true);
    expect(isSignal(component.refreshing)).toBe(true);
    expect(component.uid()).toMatch(/^dcf-harness-projects-page-/);

    const root = harnessRoot(mounted);
    expect(root.querySelector('section')?.classList.contains('caller-class')).toBe(true);
    expect(root.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);

    mediaDark.set(true);
    mounted.detectChanges();
    expect(root.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(true);

    mounted.componentRef.setInput('enableDarkMode', false);
    mounted.detectChanges();
    expect(root.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
  });

  it('the views lead to their address and the present one is marked', () => {
    const { fixture, router } = configureWithRouter('/projects', (fake) => {
      fake.projectsOverview.mockReturnValue(of(overview([ALPHA, BETA], { attention: 2 })));
    });

    expect(
      byTestId(fixture, 'projects-view-portfolio')?.querySelector('button')?.getAttribute('aria-current')
    ).toBe('true');
    expect(normalizeText(byTestId(fixture, 'projects-attention-count')?.textContent)).toBe('2');
    expect(normalizeText(byTestId(fixture, 'projects-view-spend')?.textContent)).toContain(
      'harness.projects.sidebar.spend'
    );

    click(fixture, 'projects-view-tasks');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/projects?view=tasks');
    click(fixture, 'projects-view-attention');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/projects?view=attention');
    click(fixture, 'projects-view-portfolio');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/projects');
    click(fixture, 'projects-view-spend');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/usage');

    navigateTo(fixture, router, '/projects?view=tasks');
    expect(
      byTestId(fixture, 'projects-view-tasks')?.querySelector('button')?.getAttribute('aria-current')
    ).toBe('true');
    expect(
      byTestId(fixture, 'projects-view-portfolio')?.querySelector('button')?.getAttribute('aria-current')
    ).toBeNull();
  });

  it('without the usage plugin its row is not there', () => {
    setActivePlugins(['projects', 'board']);
    const { fixture } = configureWithRouter('/projects', (fake) => {
      fake.projectsOverview.mockReturnValue(of(overview([ALPHA])));
    });

    expect(byTestId(fixture, 'projects-view-spend')).toBeNull();
    expect(byTestId(fixture, 'projects-view-portfolio')).not.toBeNull();
    expect(byTestId(fixture, 'projects-view-tasks')).not.toBeNull();
    expect(byTestId(fixture, 'projects-view-attention')).not.toBeNull();
  });

  it('lists 50, then 50 more, none repeated, and keeps the rows when the next page fails', () => {
    const first = Array.from({ length: 50 }, (_, index) =>
      task({ id: `t${index + 1}`, title: `Task ${index + 1}` })
    );
    const second = Array.from({ length: 50 }, (_, index) =>
      task({ id: `t${index + 51}`, title: `Task ${index + 51}` })
    );
    const overlapping = [first[49], ...second];
    const { fixture, fake } = configureWithRouter('/projects?view=tasks', (api) => {
      api.projectsOverview.mockReturnValue(of(overview([ALPHA])));
      api.projectTasks
        .mockReturnValueOnce(of({ rows: first, total: 150 }))
        .mockReturnValueOnce(throwError(() => ({ status: 500, error: 'boom' })))
        .mockReturnValueOnce(of({ rows: overlapping, total: 150 }));
    });

    expect(fake.projectTasks).toHaveBeenNthCalledWith(1, { view: 'open', page: 1, limit: 50 });
    expect(taskRows(fixture)).toHaveLength(50);
    expect(normalizeText(byTestId(fixture, 'projects-tasks-total')?.textContent)).toBe('150');

    click(fixture, 'projects-tasks-more');
    expect(taskRows(fixture)).toHaveLength(50);
    expect(normalizeText(byTestId(fixture, 'projects-tasks-more-error')?.textContent)).toContain(
      'harness.projects.moreFailed'
    );
    expect(normalizeText(byTestId(fixture, 'projects-tasks-more-error')?.textContent)).toContain(
      'reason=boom'
    );

    click(fixture, 'projects-tasks-more');
    const ids = taskRows(fixture).map((row) => row.getAttribute('data-testid'));
    expect(ids).toHaveLength(100);
    expect(new Set(ids).size).toBe(100);
    expect(byTestId(fixture, 'projects-tasks-more-error')).toBeNull();
    expect(fake.projectTasks).toHaveBeenNthCalledWith(2, { view: 'open', page: 2, limit: 50 });
    expect(fake.projectTasks).toHaveBeenNthCalledWith(3, { view: 'open', page: 2, limit: 50 });
  });

  it('a task opens its card in the page of orchestration, and one with no folder says why not', () => {
    setActivePlugins(['projects', 'board', 'usage']);
    const openable = task({
      id: 't1',
      title: 'Ship it',
      status: 'in_progress',
      projectId: 'p1',
      projectName: 'Alpha',
      folderId: 'ws-1',
      agent: 'Mara',
    });
    const loose = task({ id: 't2', title: 'Loose end', folderId: undefined });
    const { fixture, router } = configureWithRouter('/projects?view=tasks', (api) => {
      api.projectsOverview.mockReturnValue(of(overview([ALPHA])));
      api.projectTasks.mockReturnValue(of({ rows: [openable, loose], total: 2 }));
    });

    const title = byTestId(fixture, 'projects-task-title-t1');
    const button = title?.matches('button') ? title : title?.querySelector('button');
    expect(button).not.toBeNull();
    (button as HTMLElement).click();
    fixture.detectChanges();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/orchestration/ws-1?task=t1');

    expect(byTestId(fixture, 'projects-task-title-t2')?.tagName).toBe('SPAN');
    expect(normalizeText(byTestId(fixture, 'projects-task-no-folder-t2')?.textContent)).toContain(
      'harness.projects.tasks.noFolder'
    );
  });

  it('a task with a folder gets no button and no noFolder text while the board plugin is off', () => {
    setActivePlugins(['projects', 'usage']);
    const withFolder = task({
      id: 't1',
      title: 'Ship it',
      projectId: 'p1',
      projectName: 'Alpha',
      folderId: 'ws-1',
    });
    const loose = task({ id: 't2', title: 'Loose end', folderId: undefined });
    const { fixture } = configureWithRouter('/projects?view=tasks', (api) => {
      api.projectsOverview.mockReturnValue(of(overview([ALPHA])));
      api.projectTasks.mockReturnValue(of({ rows: [withFolder, loose], total: 2 }));
    });

    expect(byTestId(fixture, 'projects-task-title-t1')?.tagName).toBe('SPAN');
    expect(byTestId(fixture, 'projects-task-no-folder-t1')).toBeNull();
    expect(byTestId(fixture, 'projects-task-no-folder-t2')).not.toBeNull();
  });

  it('one project shows tiles, folders, tasks and conversations in order', () => {
    const { fixture, fake } = configureWithRouter('/projects/p1', (api) => {
      api.projectsOverview.mockReturnValue(of(overview([ALPHA, BETA])));
      api.projectDetail.mockReturnValue(of(detailOf()));
    });

    expect(fake.projectDetail).toHaveBeenCalledWith('p1');
    const tiles = byTestId(fixture, 'projects-detail-tiles');
    const folders = byTestId(fixture, 'projects-detail-folders');
    const tasks = byTestId(fixture, 'projects-detail-tasks');
    const conversations = byTestId(fixture, 'projects-detail-conversations');
    const integrations = byTestId(fixture, 'projects-detail-integrations');
    const order = [tiles!, folders!, tasks!, conversations!, integrations!];
    for (const element of order) expect(element).not.toBeNull();
    for (let index = 1; index < order.length; index += 1) {
      expect(
        order[index - 1].compareDocumentPosition(order[index]) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    }
    expect(normalizeText(byTestId(fixture, 'project-tile-waiting')?.textContent)).toContain(
      'harness.projects.tile.waiting'
    );
    expect(
      normalizeText(tasks!.querySelector('table caption')?.textContent)
    ).toContain('harness.projects.detail.tasks');
    expect(normalizeText(byTestId(fixture, 'project-tile-waiting')?.textContent)).toContain('1');
    expect(normalizeText(byTestId(fixture, 'projects-detail-folders')?.textContent)).toContain(
      'Harness'
    );
    expect(normalizeText(byTestId(fixture, 'projects-detail-folders')?.textContent)).toContain(
      '/work/harness'
    );
    expect(normalizeText(byTestId(fixture, 'projects-detail-folders')?.textContent)).toContain(
      'harness.projects.detail.main'
    );
    expect(normalizeText(byTestId(fixture, 'projects-detail-tasks')?.textContent)).toContain(
      'Ship it'
    );
    expect(normalizeText(byTestId(fixture, 'projects-detail-conversations')?.textContent)).toContain(
      'Fix the build'
    );
    expect(normalizeText(byTestId(fixture, 'project-integration-github')?.textContent)).toBe(
      'github'
    );
    expect(byTestId(fixture, 'projects-inspector-open')).toBeNull();
  });

  it('a folder that is gone says so', () => {
    const { fixture } = configureWithRouter('/projects/p1', (api) => {
      api.projectsOverview.mockReturnValue(of(overview([ALPHA])));
      api.projectDetail.mockReturnValue(
        of(
          detailOf({
            folderList: [
              { id: 'ws-1', title: 'Harness', path: '/work/harness', main: true, missing: false },
              { id: 'ws-2', title: 'Gone folder', path: '/work/gone', main: false, missing: true },
            ],
          })
        )
      );
    });

    expect(normalizeText(byTestId(fixture, 'project-folder-gone-ws-2')?.textContent)).toContain(
      'harness.projects.detail.gone'
    );
  });

  it('changing the project keeps the view', () => {
    const { fixture, router, fake } = configureWithRouter('/projects/p1?view=tasks', (api) => {
      api.projectsOverview.mockReturnValue(of(overview([ALPHA, BETA])));
      api.projectDetail.mockReturnValue(of(detailOf()));
      api.projectTasks.mockReturnValue(of({ rows: [], total: 0 }));
    });

    click(fixture, 'project-nav-p2');
    expect(router.navigateByUrl).toHaveBeenLastCalledWith('/projects/p2?view=tasks');
    fixture.componentInstance.setProject({ value: 'p2' });
    expect(router.navigateByUrl).toHaveBeenLastCalledWith('/projects/p2?view=tasks');
    fixture.componentInstance.selectProjectView('overview');
    expect(router.navigateByUrl).toHaveBeenLastCalledWith('/projects/p1');

    navigateTo(fixture, router, '/projects/p1');
    click(fixture, 'project-nav-p2');
    expect(router.navigateByUrl).toHaveBeenLastCalledWith('/projects/p2');

    navigateTo(fixture, router, '/projects/p1?view=tasks');
    expect(fake.projectDetail).toHaveBeenCalledWith('p1');
    expect(
      byTestId(fixture, 'projects-view-tasks')?.querySelector('button')?.getAttribute('aria-current')
    ).toBeNull();
    fixture.componentInstance.setProject({ value: 'p2' });
    expect(router.navigateByUrl).toHaveBeenLastCalledWith('/projects/p2?view=tasks');
  });

  it('an unknown project says so and leads back', () => {
    const { fixture, router } = configureWithRouter('/projects/missing', (api) => {
      api.projectsOverview.mockReturnValue(of(overview([ALPHA])));
      api.projectDetail.mockReturnValue(
        throwError(() => ({ status: 404, error: 'Project "missing" was not found' }))
      );
    });

    expect(byTestId(fixture, 'projects-inspector')).toBeNull();
    expect(normalizeText(byTestId(fixture, 'projects-detail-unknown')?.textContent)).toContain(
      'harness.projects.detail.unknown'
    );
    click(fixture, 'projects-detail-back');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/projects');
  });

  it('a change of the board reads again what is on screen in one request', () => {
    const page = (offset: number): ProjectTaskRow[] =>
      Array.from({ length: 50 }, (_, index) =>
        task({ id: `t${offset + index + 1}`, title: `Task ${offset + index + 1}` })
      );
    const { fixture, fake } = configureWithRouter('/projects?view=tasks', (api) => {
      api.projectsOverview.mockReturnValue(of(overview([ALPHA])));
      api.projectTasks
        .mockReturnValueOnce(of({ rows: page(0), total: 200 }))
        .mockReturnValueOnce(of({ rows: page(50), total: 200 }))
        .mockReturnValueOnce(of({ rows: page(100), total: 200 }))
        .mockReturnValue(of({ rows: [...page(0), ...page(50)], total: 200 }));
    });

    click(fixture, 'projects-tasks-more');
    click(fixture, 'projects-tasks-more');
    expect(taskRows(fixture)).toHaveLength(150);
    const before = fake.projectTasks.mock.calls.length;
    const board = observed.find((entry) => entry.name === 'Board')?.changed;
    expect(board).toBeTruthy();
    board!();
    fixture.detectChanges();

    expect(fake.projectTasks.mock.calls.length).toBe(before + 1);
    expect(fake.projectTasks).toHaveBeenLastCalledWith({ view: 'open', page: 1, limit: 100 });
    expect(taskRows(fixture)).toHaveLength(100);
  });

  function choose(fixture: ComponentFixture<HarnessProjectsPage>, id: string): void {
    const host = byTestId(fixture, `project-select-${id}`);
    const input = host?.querySelector<HTMLInputElement>('input');
    expect(input, `checkbox of ${id}`).not.toBeNull();
    input!.click();
    fixture.detectChanges();
  }

  it('pauses the chosen ones and names the one that failed', async () => {
    api.projectsOverview.mockReturnValue(
      of(overview([{ ...ALPHA, running: 1 }, { ...BETA, running: 2 }]))
    );
    api.pauseProject.mockImplementation((id: string) =>
      id === 'p1'
        ? of({ project: {}, stopped: { tasks: [], workflows: [], conversations: [] } })
        : throwError(() => ({ status: 500, error: 'cannot pause' }))
    );
    const fixture = mount();

    click(fixture, 'projects-select-toggle');
    choose(fixture, 'p1');
    choose(fixture, 'p2');
    expect(normalizeText(byTestId(fixture, 'projects-bulk-count')?.textContent)).toContain('count=2');

    click(fixture, 'projects-bulk-actions');
    await vi.waitFor(() =>
      expect(document.querySelector('[data-testid="projects-bulk-menu-pause"]')).not.toBeNull()
    );
    (document.querySelector('[data-testid="projects-bulk-menu-pause"]') as HTMLElement).click();
    fixture.detectChanges();

    expect(fixture.componentInstance.pauseOpen()).toBe(true);
    expect(normalizeText(byTestId(fixture, 'projects-pause')?.textContent)).toContain(
      'harness.projects.bulk.pauseTitle count=2'
    );
    expect(normalizeText(byTestId(fixture, 'projects-pause-text')?.textContent)).toContain('count=3');
    click(fixture, 'projects-pause-confirm');

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, 'projects-bulk-error')).not.toBeNull();
    });
    expect(api.pauseProject.mock.calls.map((call) => call[0])).toEqual(['p1', 'p2']);
    const message = normalizeText(byTestId(fixture, 'projects-bulk-error')?.textContent);
    expect(message).toContain('harness.projects.bulk.failed');
    expect(message).toContain('Beta');
    expect(message).toContain('cannot pause');
  });

  it('a search leaves out what it hides', async () => {
    api.projectsOverview.mockReturnValue(of(overview([ALPHA, BETA])));
    api.pauseProject.mockReturnValue(
      of({ project: {}, stopped: { tasks: [], workflows: [], conversations: [] } })
    );
    const fixture = mount();

    click(fixture, 'projects-select-toggle');
    choose(fixture, 'p1');
    choose(fixture, 'p2');
    expect(normalizeText(byTestId(fixture, 'projects-bulk-count')?.textContent)).toContain('count=2');

    fixture.componentInstance.onSearch('Beta');
    fixture.detectChanges();
    expect(normalizeText(byTestId(fixture, 'projects-bulk-count')?.textContent)).toContain('count=1');
    expect(byTestId(fixture, 'project-select-p1')).toBeNull();
    expect(byTestId(fixture, 'project-select-p2')).not.toBeNull();

    click(fixture, 'projects-bulk-actions');
    await vi.waitFor(() =>
      expect(document.querySelector('[data-testid="projects-bulk-menu-pause"]')).not.toBeNull()
    );
    (document.querySelector('[data-testid="projects-bulk-menu-pause"]') as HTMLElement).click();
    fixture.detectChanges();
    click(fixture, 'projects-pause-confirm');
    await vi.waitFor(() => expect(api.pauseProject).toHaveBeenCalledWith('p2'));
    expect(api.pauseProject).not.toHaveBeenCalledWith('p1');
  });

  it('Escape leaves the selection', () => {
    api.projectsOverview.mockReturnValue(of(overview([ALPHA, BETA])));
    const fixture = mount();

    click(fixture, 'projects-select-toggle');
    choose(fixture, 'p1');
    expect(byTestId(fixture, 'project-select-p1')).not.toBeNull();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();

    expect(fixture.componentInstance.selecting()).toBe(false);
    expect(byTestId(fixture, 'project-select-p1')).toBeNull();
    expect(byTestId(fixture, 'projects-bulk')).toBeNull();

    click(fixture, 'projects-select-toggle');
    choose(fixture, 'p2');
    click(fixture, 'projects-select-toggle');
    expect(fixture.componentInstance.selecting()).toBe(false);
    expect(byTestId(fixture, 'projects-bulk')).toBeNull();
  });

  it('resumes the chosen ones and asks the PIN once', async () => {
    const first = { ...ALPHA, pausedAt: 1_699_000_000_000, health: 'paused' as const };
    const second = { ...BETA, pausedAt: 1_699_000_000_000, health: 'paused' as const };
    api.projectsOverview.mockReturnValue(of(overview([first, second])));
    api.resumeProject
      .mockReturnValueOnce(throwError(() => ({ status: 401, error: 'A PIN is required' })))
      .mockReturnValue(of({ project: {}, started: [], failed: [] }));
    api.approvalAccess.mockReturnValue(of({ secret: 'pin', pinLength: 4 }));
    const fixture = mount();

    click(fixture, 'projects-select-toggle');
    choose(fixture, 'p1');
    choose(fixture, 'p2');
    click(fixture, 'projects-bulk-actions');
    await vi.waitFor(() =>
      expect(document.querySelector('[data-testid="projects-bulk-menu-resume"]')).not.toBeNull()
    );
    (document.querySelector('[data-testid="projects-bulk-menu-resume"]') as HTMLElement).click();
    await vi.waitFor(() => expect(byTestId(fixture, 'projects-approval')).not.toBeNull());

    const owner = (fixture.componentInstance as unknown as {
      approval: { submit(value: string): void };
    }).approval;
    owner.submit('1234');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(api.resumeProject).toHaveBeenCalledTimes(3);
    });
    expect(api.resumeProject).toHaveBeenNthCalledWith(2, 'p1', { pin: '1234' });
    expect(api.resumeProject).toHaveBeenNthCalledWith(3, 'p2', { pin: '1234' });
    expect(byTestId(fixture, 'projects-bulk-error')).toBeNull();
  });

  it('cancelling the PIN prompt leaves the bulk idle and the rest untouched', async () => {
    const first = { ...ALPHA, pausedAt: 1_699_000_000_000, health: 'paused' as const };
    const second = { ...BETA, pausedAt: 1_699_000_000_000, health: 'paused' as const };
    api.projectsOverview.mockReturnValue(of(overview([first, second])));
    api.resumeProject.mockReturnValue(throwError(() => ({ status: 401, error: 'A PIN is required' })));
    api.approvalAccess.mockReturnValue(of({ secret: 'pin', pinLength: 4 }));
    const fixture = mount();

    click(fixture, 'projects-select-toggle');
    choose(fixture, 'p1');
    choose(fixture, 'p2');
    click(fixture, 'projects-bulk-actions');
    await vi.waitFor(() =>
      expect(document.querySelector('[data-testid="projects-bulk-menu-resume"]')).not.toBeNull()
    );
    (document.querySelector('[data-testid="projects-bulk-menu-resume"]') as HTMLElement).click();
    await vi.waitFor(() => expect(byTestId(fixture, 'projects-approval')).not.toBeNull());

    click(fixture, 'projects-approval-cancel');
    fixture.detectChanges();
    expect(byTestId(fixture, 'projects-approval')).toBeNull();
    expect(fixture.componentInstance.bulkWorking()).toBe(false);
    expect(api.resumeProject).toHaveBeenCalledTimes(1);
    expect(api.resumeProject).toHaveBeenCalledWith('p1');
    click(fixture, 'projects-bulk-actions');
    await vi.waitFor(() =>
      expect(document.querySelector('[data-testid="projects-bulk-menu-pause"]')).not.toBeNull()
    );
  });

  it('archives the chosen ones and names the one that failed', async () => {
    api.projectsOverview.mockReturnValue(of(overview([ALPHA, BETA])));
    api.archiveProject.mockImplementation((id: string) =>
      id === 'p1'
        ? of({ project: {}, stopped: { tasks: [], workflows: [], conversations: [] } })
        : throwError(() => ({ status: 500, error: 'cannot archive' }))
    );
    const fixture = mount();

    click(fixture, 'projects-select-toggle');
    choose(fixture, 'p1');
    choose(fixture, 'p2');
    click(fixture, 'projects-bulk-actions');
    await vi.waitFor(() =>
      expect(document.querySelector('[data-testid="projects-bulk-menu-archive"]')).not.toBeNull()
    );
    (document.querySelector('[data-testid="projects-bulk-menu-archive"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.bulkArchiveOpen()).toBe(true);
    expect(normalizeText(byTestId(fixture, 'projects-bulk-archive')?.textContent)).toContain(
      'harness.projects.bulk.archiveTitle count=2'
    );
    click(fixture, 'projects-bulk-archive-confirm');

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, 'projects-bulk-error')).not.toBeNull();
    });
    expect(api.archiveProject.mock.calls.map((call) => call[0])).toEqual(['p1', 'p2']);
    const message = normalizeText(byTestId(fixture, 'projects-bulk-error')?.textContent);
    expect(message).toContain('Beta');
    expect(message).toContain('cannot archive');
  });

  it('exports what is shown', async () => {
    api.projectsOverview.mockReturnValue(of(overview([ALPHA, BETA])));
    const fixture = mount();
    fixture.componentInstance.onSearch('Beta');
    fixture.detectChanges();

    let blob: Blob | null = null;
    let filename = '';
    const createObjectURL = vi.fn((value: Blob | MediaSource) => {
      blob = value as Blob;
      return 'blob:projects';
    });
    const revokeObjectURL = vi.fn();
    const createDescriptor = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
    const revokeDescriptor = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        filename = this.download;
      });
    try {
      click(fixture, 'projects-export');
      expect(createObjectURL).toHaveBeenCalled();
      expect(filename).toMatch(/^harness-projects-\d{4}-\d{2}\.csv$/);
      const text = await blob!.text();
      expect(text.split('\r\n')[0]).toBe(
        'name,key,billingCode,state,folders,openTasks,running,blocked,spend,currency,priceUnknown,budget'
      );
      expect(text).toContain('Beta');
      expect(text).not.toContain('Alpha');
    } finally {
      clickSpy.mockRestore();
      if (createDescriptor) Object.defineProperty(URL, 'createObjectURL', createDescriptor);
      else Reflect.deleteProperty(URL, 'createObjectURL');
      if (revokeDescriptor) Object.defineProperty(URL, 'revokeObjectURL', revokeDescriptor);
      else Reflect.deleteProperty(URL, 'revokeObjectURL');
    }
  });

  it('no accessibility violation in each view', async () => {
    const views: Array<[string, (api: ReturnType<typeof createFakeHarnessApi>) => void]> = [
      [
        '/projects',
        (api) => api.projectsOverview.mockReturnValue(of(overview([ALPHA, BETA], { attention: 1 }))),
      ],
      [
        '/projects?view=tasks',
        (api) => {
          api.projectsOverview.mockReturnValue(of(overview([ALPHA])));
          api.projectTasks.mockReturnValue(
            of({ rows: [task({ id: 't1', title: 'Ship it', folderId: 'ws-1' })], total: 1 })
          );
        },
      ],
      [
        '/projects?view=attention',
        (api) => {
          api.projectsOverview.mockReturnValue(of(overview([BETA], { attention: 1 })));
          api.projectTasks.mockReturnValue(
            of({
              rows: [task({ id: 't1', title: 'Blocked', status: 'blocked', folderId: 'ws-1' })],
              total: 1,
            })
          );
        },
      ],
      [
        '/projects/p1',
        (api) => {
          api.projectsOverview.mockReturnValue(of(overview([ALPHA])));
          api.projectDetail.mockReturnValue(of(detailOf()));
        },
      ],
      [
        '/projects/p1?view=tasks',
        (api) => {
          api.projectsOverview.mockReturnValue(of(overview([ALPHA])));
          api.projectDetail.mockReturnValue(of(detailOf()));
          api.projectTasks.mockReturnValue(
            of({ rows: [task({ id: 't1', title: 'Ship it', folderId: 'ws-1' })], total: 1 })
          );
        },
      ],
      [
        '/projects/missing',
        (api) => {
          api.projectsOverview.mockReturnValue(of(overview([ALPHA])));
          api.projectDetail.mockReturnValue(throwError(() => ({ status: 404, error: 'missing' })));
        },
      ],
    ];
    for (const [url, setup] of views) {
      const { fixture } = configureWithRouter(url, setup);
      await expectNoAxeViolations(harnessRoot(fixture));
    }
    const selecting = configureWithRouter('/projects', (api) => {
      api.projectsOverview.mockReturnValue(of(overview([ALPHA])));
    });
    click(selecting.fixture, 'projects-select-toggle');
    choose(selecting.fixture, 'p1');
    await expectNoAxeViolations(harnessRoot(selecting.fixture));
  });
});
