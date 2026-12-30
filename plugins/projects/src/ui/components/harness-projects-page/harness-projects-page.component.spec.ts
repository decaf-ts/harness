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
import { Router } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AngularEngineKeys, NgxMediaService } from '@decaf-ts/for-angular';
import { HARNESS_PAGE_UPDATES, type HarnessPageUpdates } from '@decaf-ts/harness-core/ui/common';
import type { ProjectLine, ProjectsOverview } from '@decaf-ts/harness/shared';
import { HarnessProjectsPage } from './harness-projects-page.component';
import {
  createFakeHarnessApi,
  expectNoAxeViolations,
  harnessRoot,
  harnessTestProviders,
  mountHarness,
  normalizeText,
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
  budget: { limit: 100, spent: 6, currency: 'USD', state: 'ok', alertAt: 80 },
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
  budget: { limit: 50, spent: 12, currency: 'USD', state: 'ok', alertAt: 80 },
  topAgent: 'Ivo',
  lastRunAt: 1_699_999_880_000,
  health: 'attention',
  reasons: ['blocked'],
});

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
    TestBed.resetTestingModule();
  });

  function mount(inputs: Record<string, unknown> = {}): ComponentFixture<HarnessProjectsPage> {
    return mountHarness(HarnessProjectsPage, inputs);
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
    expect(api.createWorkspace).toHaveBeenCalledWith({ path: '/disk' });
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
});
