/**
 * @module harness-workspaces/ui/components/list/list.component.spec
 * @summary Unit and contract coverage for {@link DcfHarnessWorkspacesListComponent}: scoped and
 * all-workspaces modes, the hidden-by-default orchestration pill, Fixadas/Sessões folding,
 * the open conversation outside the first ones, the search of the server, refresh/loading/error states, every output,
 * every `theme.ts` slot through the rendered DOM, the `IDecafComponent` surface and the dark
 * palette reaction. The axe A/AA check is skipped because the optional `axe-core` package is
 * not installed in this checkout; the spec stays self-contained on `harness-fixtures`.
 */
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { ChangeDetectionStrategy, Component, ElementRef, effect, input, isSignal, output, signal } from '@angular/core';
import type { Provider, Type, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { Subject, firstValueFrom, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';

import { NgxMediaService, getNgxToast } from '@decaf-ts/for-angular';
import { DcfHarnessNoticesService, HARNESS_UPDATES } from '@decaf-ts/harness-core/ui/shell';
import { NOTICE_UPDATES } from '@decaf-ts/harness/shared';
import { HARNESS_UI_API_BASE, HARNESS_WORKSPACE_NOTICES, HarnessPreferencesService, HarnessUiApi } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessWorkspacesListComponent } from './list.component';
import { registerWorkspaceSidebarViewEntry } from './view.registry';
import type { SessionSummary, WorkspaceView } from '@decaf-ts/harness-core/ui/common';
import { agentConversationRow, createHarnessApi, sessionSummary, workspaceView } from '@harness/testing/harness-fixtures';
import type { HarnessApiMethod } from '@harness/testing/harness-fixtures';
import { stubInView } from '@harness/testing/in-view';
import { harnessWorkspacesListTheme } from './theme';
import { harnessWorkspacesRowTheme } from '../row/theme';
import { harnessWorkspacesFilterTheme } from '../filter/theme';
import { harnessWorkspacesFolderTheme } from '../folder/theme';
import { harnessWorkspacesPinnedTheme } from '../pinned/theme';
import { harnessWorkspacesConversationsTheme } from '../conversations/theme';
import { harnessWorkspacesArchiveDialogTheme } from '../archive-dialog/theme';
import { onRightPanelSessionEnd } from '@decaf-ts/harness-side-panel/ui/registry';

function createFakeHarnessApi(overrides: Partial<Record<HarnessApiMethod, Mock>> = {}): Record<HarnessApiMethod, Mock> {
  const base = createHarnessApi<Mock>((implementation) => vi.fn(implementation));
  for (const [method, override] of Object.entries(overrides)) {
    if (!override) continue;
    (base as unknown as Record<string, Mock>)[method] = override;
  }
  return base;
}

function createTranslateStub(): Record<string, unknown> {
  return {
    instant: vi.fn((key: string, params?: Record<string, unknown>) => {
      if (!key) return key;
      if (!params) return key;
      const rendered = Object.keys(params)
        .sort()
        .map((name) => `${name}=${String(params[name])}`)
        .join(' ');
      return rendered ? `${key} ${rendered}` : key;
    }),
    get: vi.fn((key: string) => of(key)),
    getCurrentLang: () => 'en',
    getFallbackLang: () => 'en',
    onLangChange: of({ lang: 'en' }),
    onTranslationChange: of({}),
    onDefaultLangChange: of({}),
    onFallbackLangChange: of({}),
  };
}

function testProviders(api: Record<HarnessApiMethod, Mock>): Provider[] {
  const routeStub = {
    snapshot: {
      params: {},
      queryParams: {},
      paramMap: convertToParamMap({}),
      queryParamMap: convertToParamMap({}),
    },
    paramMap: of(convertToParamMap({})),
    queryParamMap: of(convertToParamMap({})),
  };
  return [
    { provide: ActivatedRoute, useValue: routeStub },
    { provide: HarnessUiApi, useValue: api },
    { provide: TranslateService, useValue: createTranslateStub() },
  ];
}

function mountHarness<T>(type: Type<T>, inputs: Record<string, unknown> = {}): ComponentFixture<T> {
  const fixture = TestBed.createComponent(type);
  for (const [key, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(key, value);
  }
  fixture.detectChanges();
  return fixture;
}

function harnessRoot<T>(fixture: ComponentFixture<T>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function normalizeText(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

const NOW = Date.now();
const HOUR = 3_600_000;

const WORKSPACES: WorkspaceView[] = [
  workspaceView({
    workspaceId: 'ws-1',
    title: 'Angular',
    path: '/home/user/angular',
    sessionIds: ['s1', 's2', 's3', 's-archived'],
    activity: {
      archivedSessionIds: ['s-archived'],
      activeSessions: [
        { sessionId: 's1', state: 'running' },
        { sessionId: 's2', state: 'waiting' },
      ],
    },
  }),
  workspaceView({
    workspaceId: 'ws-2',
    title: 'Other',
    path: '/home/user/other',
    sessionIds: ['s4'],
  }),
];

const SESSIONS: SessionSummary[] = [
  sessionSummary({ sessionId: 's1', title: 'Deploy pipeline', updatedAt: NOW - 60_000 }),
  sessionSummary({ sessionId: 's2', title: 'Deploy docs', updatedAt: NOW - 2 * HOUR }),
  sessionSummary({ sessionId: 's3', title: 'Fix tests', updatedAt: NOW - 3 * HOUR }),
  sessionSummary({ sessionId: 's4', title: 'Other task', updatedAt: NOW - 4 * HOUR }),
  sessionSummary({ sessionId: 's-archived', title: 'Archived task', updatedAt: NOW }),
  sessionSummary({
    sessionId: 's-loose',
    title: 'Loose session',
    updatedAt: NOW - 5 * HOUR,
    parentSessionId: 'gone',
    origin: 'fork',
  }),
];

let mediaDark: WritableSignal<boolean>;

const WORKSPACE_OPTIONS = [
  { workspaceId: 'ws-1', label: 'Angular', path: '/home/user/angular' },
  { workspaceId: 'ws-2', label: 'Other', path: '/home/user/other' },
];

function mediaProvider(): { provide: unknown; useValue: unknown } {
  mediaDark = signal(false);
  return {
    provide: NgxMediaService,
    useValue: {
      isDarkModeSignal: mediaDark,
      toggleClass: (host: ElementRef<HTMLElement>, name: string, enabled: boolean) =>
        host.nativeElement.classList.toggle(name, enabled),
    },
  };
}

function expectSlotRendered(elements: Element[], classes: string): void {
  const tokens = classes.split(/\s+/).filter(Boolean);
  const rendered = elements.find((candidate) => tokens.every((token) => candidate.classList.contains(token)));
  expect(rendered, `theme slot classes: ${classes}`).toBeTruthy();
}

function elementsOf(fixtures: ComponentFixture<DcfHarnessWorkspacesListComponent>[]): Element[] {
  return fixtures.flatMap((fixture) => Array.from(harnessRoot(fixture).querySelectorAll('*')));
}

function byTestId<T extends HTMLElement = HTMLElement>(
  fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>,
  testId: string
): T | null {
  return harnessRoot(fixture).querySelector(`[data-testid="${testId}"]`);
}

function clickable(fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>, testId: string): HTMLButtonElement {
  const host = byTestId(fixture, testId);
  expect(host, `missing testid ${testId}`).not.toBeNull();
  const button = host!.matches('button') ? (host as HTMLButtonElement) : host!.querySelector('button');
  expect(button, `missing button inside ${testId}`).not.toBeNull();
  return button as HTMLButtonElement;
}

function clickTestId(fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>, testId: string): void {
  clickable(fixture, testId).click();
  fixture.detectChanges();
}

function searchInput(fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>): HTMLInputElement {
  const host = byTestId(fixture, 'sessions-list-search-input');
  const input = host?.querySelector('input') ?? null;
  expect(input, 'inner search input').not.toBeNull();
  return input as HTMLInputElement;
}

function typeSearch(fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>, value: string): void {
  const input = searchInput(fixture);
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  fixture.detectChanges();
}

/** Waits for what the search draws once the server answered. */
function answered(fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>, testId: string): Promise<void> {
  return vi.waitFor(() => {
    fixture.detectChanges();
    expect(byTestId(fixture, testId)).not.toBeNull();
  });
}

function rowsOf(fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>, containerTestId: string): HTMLButtonElement[] {
  const container = byTestId(fixture, containerTestId);
  expect(container).not.toBeNull();
  return Array.from(container!.querySelectorAll<HTMLButtonElement>('[role="listitem"]'));
}

@Component({
  selector: 'dcf-test-sidebar-tree',
  template:
    '<p data-testid="stub-tree">{{ workspaceId() }}|{{ workspacePath() }}|{{ treeOnly() }}|{{ treeTitle() }}</p>' +
    '<p data-testid="stub-tree-focus">{{ asked() }}</p>' +
    '<p data-testid="stub-tree-request">{{ focusRequest() }}</p>' +
    '<button type="button" data-testid="sessions-list-view-close" (click)="closeEvent.emit()">x</button>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class StubTreeComponent {
  readonly workspaceId = input('');
  readonly workspacePath = input('');
  readonly treeOnly = input(false);
  readonly treeTitle = input('');
  readonly focusRequest = input<number | string | null>(null);
  readonly closeEvent = output<void>();
  /** Last non-null focus request this tree received. */
  readonly asked = signal<number | string | null>(null);
  constructor() {
    effect(() => {
      const request = this.focusRequest();
      if (request !== null && request !== undefined) this.asked.set(request);
    });
  }
}

describe('side menu view', () => {
  let remove: (() => void) | undefined;

  beforeEach(() => {
    localStorage.clear();
    const api = createFakeHarnessApi({
      workspaces: vi.fn(() => of(WORKSPACES)),
      sessions: vi.fn(() => of(SESSIONS)),
    });
    TestBed.configureTestingModule({
      imports: [DcfHarnessWorkspacesListComponent],
      providers: [...testProviders(api), mediaProvider()],
    });
  });

  afterEach(() => {
    remove?.();
    remove = undefined;
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  const register = (): void => {
    remove = registerWorkspaceSidebarViewEntry({
      id: 'files.sidebar',
      labelKey: 'harness.workspaces.files.sidebarView',
      icon: 'folders',
      pluginId: 'files',
      loadComponent: async () => StubTreeComponent,
      hostInputs: ['workspaceId', 'workspacePath', 'treeOnly', 'treeTitle', 'focusRequest'],
    });
  };

  const open = async (): Promise<ComponentFixture<DcfHarnessWorkspacesListComponent>> => {
    const fixture = mountHarness(DcfHarnessWorkspacesListComponent, { workspaceId: 'ws-1' });
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  };

  const toggle = async (fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>): Promise<void> => {
    clickTestId(fixture, 'sessions-list-view-toggle');
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const close = async (fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>): Promise<void> => {
    clickTestId(fixture, 'sessions-list-view-close');
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const shown = (fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>) => ({
    pinned: !!byTestId(fixture, 'sessions-list-pinned-toggle'),
    sessions: !!byTestId(fixture, 'sessions-list-sessions-toggle'),
    header: !!byTestId(fixture, 'sessions-list-header'),
    filter: !!byTestId(fixture, 'sessions-list-search'),
    toggle: !!byTestId(fixture, 'sessions-list-view-toggle'),
    tree: byTestId(fixture, 'stub-tree')?.textContent?.trim() ?? null,
  });

  it('in tree mode only the tree shows, with the name of the repository once', async () => {
    register();
    const fixture = await open();
    await toggle(fixture);
    expect(shown(fixture)).toEqual({
      pinned: false,
      sessions: false,
      header: false,
      filter: false,
      toggle: false,
      tree: 'ws-1|/home/user/angular|true|Angular',
    });
  });

  it('the close button goes back to sessions, with Pinned and the filter', async () => {
    register();
    const fixture = await open();
    await toggle(fixture);
    await close(fixture);
    expect(shown(fixture)).toEqual({
      pinned: true,
      sessions: true,
      header: true,
      filter: true,
      toggle: true,
      tree: null,
    });
    expect(document.activeElement).toBe(clickable(fixture, 'sessions-list-view-toggle'));
  });

  it('the button changes sessions for the tree and back', async () => {
    register();
    const fixture = await open();
    expect(shown(fixture)).toEqual({
      pinned: true,
      sessions: true,
      header: true,
      filter: true,
      toggle: true,
      tree: null,
    });
    await toggle(fixture);
    expect(shown(fixture).tree).toBe('ws-1|/home/user/angular|true|Angular');
    await close(fixture);
    expect(shown(fixture)).toEqual({
      pinned: true,
      sessions: true,
      header: true,
      filter: true,
      toggle: true,
      tree: null,
    });
  });

  it('without the files plugin there is no button and the sessions show', async () => {
    localStorage.setItem('dcf-harness-sidebar-view.v1', 'files');
    const fixture = await open();
    expect(byTestId(fixture, 'sessions-list-view-toggle')).toBeNull();
    expect(shown(fixture)).toEqual({
      pinned: true,
      sessions: true,
      header: true,
      filter: true,
      toggle: false,
      tree: null,
    });
  });

  it('the choice is kept', async () => {
    register();
    const first = await open();
    await toggle(first);
    expect(localStorage.getItem('dcf-harness-sidebar-view.v1')).toBe('files');
    first.destroy();
    expect(shown(await open()).tree).not.toBeNull();
    localStorage.setItem('dcf-harness-sidebar-view.v1', 'other');
    expect(shown(await open()).tree).toBeNull();
  });

  it('the search of the side menu closes the tree and shows the search box', async () => {
    register();
    localStorage.setItem('dcf-harness-sidebar-view.v1', 'files');
    const fixture = await open();
    expect(shown(fixture).tree).not.toBeNull();
    fixture.componentInstance.handleToggleSearch();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(shown(fixture)).toMatchObject({ header: true, filter: true, tree: null });
    expect(byTestId(fixture, 'sessions-list-search-input')).not.toBeNull();
  });

  it('pressing search from the tree leaves it and opens the search box with the focus', async () => {
    register();
    const fixture = await open();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, 'sessions-list-view-toggle')).not.toBeNull();
    });
    fixture.componentInstance.handleToggleSearch();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(byTestId(fixture, 'sessions-list-search-input')).not.toBeNull();
    await toggle(fixture);
    expect(shown(fixture).tree).not.toBeNull();
    fixture.componentInstance.handleToggleSearch();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(shown(fixture)).toMatchObject({ header: true, filter: true, tree: null });
    expect(document.activeElement).toBe(searchInput(fixture));
  });

  it('keeps the header while the tree is loading or failed, and closes the failed tree', async () => {
    let fail!: () => void;
    let settle!: (component: Type<unknown>) => void;
    remove = registerWorkspaceSidebarViewEntry({
      id: 'files.sidebar',
      labelKey: 'harness.workspaces.files.sidebarView',
      icon: 'folders',
      pluginId: 'files',
      loadComponent: () =>
        new Promise<Type<unknown>>((resolve, reject) => {
          settle = resolve;
          fail = () => reject(new Error('no'));
        }),
      hostInputs: ['workspaceId', 'workspacePath', 'treeOnly', 'treeTitle', 'focusRequest'],
    });
    localStorage.setItem('dcf-harness-sidebar-view.v1', 'files');
    const fixture = await open();
    expect(byTestId(fixture, 'workspaces-view-loading')).not.toBeNull();
    expect(shown(fixture).header).toBe(true);
    fail();
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();
    expect(byTestId(fixture, 'workspaces-view-failed')).not.toBeNull();
    expect(shown(fixture).header).toBe(true);
    expect(byTestId(fixture, 'workspaces-view-retry')).not.toBeNull();
    expect(byTestId(fixture, 'workspaces-view-close')).not.toBeNull();
    clickTestId(fixture, 'workspaces-view-close');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(shown(fixture).tree).toBeNull();
    expect(shown(fixture).header).toBe(true);
    expect(shown(fixture).sessions).toBe(true);
    // A later successful load is not needed to leave the failed tree behind.
    settle(StubTreeComponent);
  });

  it('keeps the focus wish while the tree loads and clears it once the tree is drawn', async () => {
    let settle!: (component: Type<unknown>) => void;
    remove = registerWorkspaceSidebarViewEntry({
      id: 'files.sidebar',
      labelKey: 'harness.workspaces.files.sidebarView',
      icon: 'folders',
      pluginId: 'files',
      loadComponent: () =>
        new Promise<Type<unknown>>((resolve) => {
          settle = resolve;
        }),
      hostInputs: ['workspaceId', 'workspacePath', 'treeOnly', 'treeTitle', 'focusRequest'],
    });
    localStorage.removeItem('dcf-harness-sidebar-view.v1');
    const fixture = await open();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, 'sessions-list-view-toggle')).not.toBeNull();
    });
    await toggle(fixture);
    expect(byTestId(fixture, 'workspaces-view-loading')).not.toBeNull();
    settle(StubTreeComponent);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(Number(byTestId(fixture, 'stub-tree-focus')?.textContent?.trim())).toBeGreaterThan(0);
    });
    expect(byTestId(fixture, 'stub-tree-request')?.textContent?.trim()).toBe('');
    await fixture.whenStable();
    fixture.componentRef.setInput('workspaceId', 'ws-2');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(byTestId(fixture, 'stub-tree')?.textContent?.trim()).toContain('ws-2|');
    expect(byTestId(fixture, 'stub-tree-focus')?.textContent?.trim()).toBe('');
    expect(byTestId(fixture, 'stub-tree-request')?.textContent?.trim()).toBe('');
  });

  it('asks the tree for the search focus only after the button press, never on load', async () => {
    register();
    localStorage.setItem('dcf-harness-sidebar-view.v1', 'files');
    const loaded = await open();
    expect(byTestId(loaded, 'stub-tree-focus')?.textContent?.trim()).toBe('');
    loaded.destroy();
    localStorage.removeItem('dcf-harness-sidebar-view.v1');
    const fixture = await open();
    await toggle(fixture);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, 'stub-tree-request')?.textContent?.trim()).toBe('');
    });
    expect(Number(byTestId(fixture, 'stub-tree-focus')?.textContent?.trim())).toBeGreaterThan(0);
  });

  it('uses the focus wish once: another workspace opens the tree without taking the focus to its search', async () => {
    register();
    localStorage.removeItem('dcf-harness-sidebar-view.v1');
    const fixture = await open();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, 'sessions-list-view-toggle')).not.toBeNull();
    });
    await toggle(fixture);
    expect(shown(fixture).tree).not.toBeNull();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, 'stub-tree-request')?.textContent?.trim()).toBe('');
    });
    expect(Number(byTestId(fixture, 'stub-tree-focus')?.textContent?.trim())).toBeGreaterThan(0);
    expect(byTestId(fixture, 'stub-tree')?.textContent?.trim()).toContain('ws-1|');
    await fixture.whenStable();
    fixture.componentRef.setInput('workspaceId', 'ws-2');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(byTestId(fixture, 'stub-tree')?.textContent?.trim()).toContain('ws-2|');
    expect(byTestId(fixture, 'stub-tree-focus')?.textContent?.trim()).toBe('');
    expect(byTestId(fixture, 'stub-tree-request')?.textContent?.trim()).toBe('');
  });
});

describe('HarnessWorkspaceSessionsList', () => {
  let api: Record<HarnessApiMethod, Mock>;

  beforeEach(() => {
    api = createFakeHarnessApi({
      workspaces: vi.fn(() => of(WORKSPACES)),
      sessions: vi.fn(() => of(SESSIONS)),
    });
    TestBed.configureTestingModule({
      imports: [DcfHarnessWorkspacesListComponent],
      providers: [...testProviders(api), mediaProvider()],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('reads the workspaces and sessions once when it mounts after the entry told the present state', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: unknown) => {
      const url = String(input);
      if (url.endsWith('/plugins/ui-contributions')) {
        return new Response(JSON.stringify({ settings: [] }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url.endsWith('/plugins')) {
        return new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response('{}', { status: 404 });
    }));
    const listeners: Array<(data?: unknown) => void> = [];
    const updates = {
      observe: vi.fn((_name: string, _id: string, changed: (data?: unknown) => void) => {
        listeners.push(changed);
        return () => undefined;
      }),
    };
    api = createFakeHarnessApi({
      workspaces: vi.fn(() => of(WORKSPACES)),
      sessions: vi.fn(() => of(SESSIONS)),
      sessionsPage: vi.fn(() => of({ rows: SESSIONS, total: SESSIONS.length, pinned: [] })),
    });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DcfHarnessWorkspacesListComponent],
      providers: [
        ...testProviders(api),
        mediaProvider(),
        { provide: HARNESS_UI_API_BASE, useValue: 'http://127.0.0.1:3999' },
        { provide: HARNESS_WORKSPACE_NOTICES, useExisting: DcfHarnessNoticesService },
        { provide: HARNESS_UPDATES, useValue: updates },
      ],
    });
    const notices = TestBed.inject(DcfHarnessNoticesService);
    notices.start();
    expect(updates.observe).toHaveBeenCalledWith(NOTICE_UPDATES, 'all', expect.any(Function));
    for (const listener of listeners) listener();
    await new Promise((resolve) => setTimeout(resolve, 0));
    mount({ workspaceId: 'ws-1' });
    await Promise.resolve();
    expect(api.workspaceBaseline).toHaveBeenCalledTimes(1);
    expect(api.sessionsPage).toHaveBeenCalledTimes(1);
    expect(api.sessions).not.toHaveBeenCalled();
  });

  function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfHarnessWorkspacesListComponent> {
    return mountHarness(DcfHarnessWorkspacesListComponent, inputs);
  }

  describe('scoped mode', () => {
    it('renders the fixed header with workspace title and only its non-archived sessions', () => {
      const fixture = mount({ workspaceId: 'ws-1' });

      expect(normalizeText(byTestId(fixture, 'sessions-list-workspace-title')?.textContent)).toBe('Angular');
      expect(byTestId(fixture, 'sessions-list-workspace-trigger')).toBeNull();
      expect(byTestId(fixture, 'sessions-list-workspace-menu')).toBeNull();
      expect(byTestId(fixture, 'sessions-list-header')?.getAttribute('role')).toBeNull();
      expect(normalizeText(byTestId(fixture, 'sessions-list-pinned-empty')?.textContent)).toBe(
        'harness.sessionsList.pinned.empty'
      );
      expect(normalizeText(byTestId(fixture, 'sessions-list-pinned-toggle')?.textContent)).toContain(
        'harness.sessionsList.section.pinned'
      );
      expect(normalizeText(byTestId(fixture, 'sessions-list-sessions-toggle')?.textContent)).toContain(
        'harness.sessionsList.section.sessions'
      );

      const rows = rowsOf(fixture, 'sessions-list-sessions');
      expect(rows.map((row) => row.closest('ngx-decaf-button')?.getAttribute('data-testid'))).toEqual([
        'sessions-list-session-s1',
        'sessions-list-session-s2',
        'sessions-list-session-s3',
      ]);
      expect(byTestId(fixture, 'sessions-list-session-s4')).toBeNull();
      expect(byTestId(fixture, 'sessions-list-session-s-archived')).toBeNull();
      expect(byTestId(fixture, 'sessions-list-session-s-loose')).toBeNull();

      const root = byTestId(fixture, 'sessions-list');
      expect(root?.getAttribute('role')).toBe('region');
      expect(root?.getAttribute('aria-label')).toBe('harness.sessionsList.aria');
    });

    it('hides the orchestration pill by default and shows it only when enabled', () => {
      const hidden = mount({ workspaceId: 'ws-1' });
      expect(byTestId(hidden, 'sessions-list-orchestration')).toBeNull();
      expect(normalizeText(harnessRoot(hidden).textContent)).not.toContain('harness.sessionsList.orchestration');

      const shown = mount({ workspaceId: 'ws-1', showOrchestration: true });
      const pill = byTestId(shown, 'sessions-list-orchestration');
      expect(pill).not.toBeNull();
      expect(normalizeText(pill?.textContent)).toBe('harness.sessionsList.orchestration');

      const clicks: { workspaceId: string }[] = [];
      shown.componentInstance.orchestrationClick.subscribe((event) => clicks.push(event));
      clickTestId(shown, 'sessions-list-orchestration');
      expect(clicks).toEqual([{ workspaceId: 'ws-1' }]);
    });

    it('the section is between the pinned and the ordinary ones', () => {
      api.sessions.mockReturnValue(
        of([
          ...SESSIONS,
          sessionSummary({
            sessionId: 'orch-1',
            title: 'Orchestration 1',
            workspaceId: 'ws-1',
            updatedAt: NOW,
            orchestration: { teamId: 'team-1', worktrees: false },
          }),
        ])
      );
      const fixture = mount({ workspaceId: 'ws-1' });
      const order = Array.from(
        harnessRoot(fixture).querySelectorAll(
          '[data-testid="sessions-list-pinned-toggle"], [data-testid="sessions-list-orchestrations-toggle"], [data-testid="sessions-list-sessions-toggle"]'
        )
      ).map((element) => element.getAttribute('data-testid'));
      expect(order).toEqual([
        'sessions-list-pinned-toggle',
        'sessions-list-orchestrations-toggle',
        'sessions-list-sessions-toggle',
      ]);
      const orchestrationRows = rowsOf(fixture, 'sessions-list-orchestrations-list');
      expect(
        orchestrationRows.map((row) => row.closest('ngx-decaf-button')?.getAttribute('data-testid'))
      ).toEqual(['sessions-list-session-orch-1']);
      expect(
        rowsOf(fixture, 'sessions-list-sessions').map((row) =>
          row.closest('ngx-decaf-button')?.getAttribute('data-testid')
        )
      ).not.toContain('sessions-list-session-orch-1');
    });

    it('toggles the Fixadas and Sessões sections without persistence', () => {
      const fixture = mount({ workspaceId: 'ws-1' });
      const pinnedToggle = clickable(fixture, 'sessions-list-pinned-toggle');
      const sessionsToggle = clickable(fixture, 'sessions-list-sessions-toggle');
      expect(pinnedToggle.getAttribute('aria-expanded')).toBe('true');
      expect(sessionsToggle.getAttribute('aria-expanded')).toBe('true');

      clickTestId(fixture, 'sessions-list-pinned-toggle');
      expect(clickable(fixture, 'sessions-list-pinned-toggle').getAttribute('aria-expanded')).toBe('false');
      expect(byTestId(fixture, 'sessions-list-pinned-empty')).toBeNull();

      clickTestId(fixture, 'sessions-list-sessions-toggle');
      expect(clickable(fixture, 'sessions-list-sessions-toggle').getAttribute('aria-expanded')).toBe('false');
      expect(byTestId(fixture, 'sessions-list-sessions')).toBeNull();
    });

    it('shows the open conversation when the first 10 leave it out, and never an archived one', async () => {
      const many = Array.from({ length: 30 }, (_, index) =>
        sessionSummary({ sessionId: `m${index}`, title: `Session ${index}`, workspaceId: 'ws-many', updatedAt: NOW - index * HOUR })
      );
      api.workspaces.mockReturnValue(of([workspaceView({ workspaceId: 'ws-many', title: 'Many', sessionIds: [] })]));
      api.sessions.mockReturnValue(of(many));
      api.session.mockImplementation((id: string) =>
        id === 'gone' ? throwError(() => ({ status: 404 })) : of(id === 'old' ? { ...many[29], sessionId: 'old', status: 'archived' } : many.find((row) => row.sessionId === id))
      );
      const fixture = mount({ workspaceId: 'ws-many', activeSessionId: 'm20' });
      fixture.detectChanges();
      expect(rowsOf(fixture, 'sessions-list-sessions')).toHaveLength(11);
      expect(clickable(fixture, 'sessions-list-session-m20').getAttribute('aria-current')).toBe('true');
      for (const [active, rows] of [['m3', 10], ['old', 10], ['gone', 10], ['m25', 11]] as const) {
        fixture.componentRef.setInput('activeSessionId', active);
        fixture.detectChanges();
        fixture.detectChanges();
        expect(rowsOf(fixture, 'sessions-list-sessions'), active).toHaveLength(rows);
      }
      expect(api.session.mock.calls.map(([id]) => id)).toEqual(['m20', 'old', 'gone', 'm25']);
    });

    it('reads another workspace when it is chosen, and shows at once what it read of the first', () => {
      const fixture = mount({ workspaceId: 'ws-1' });
      const asked = () => api.sessionsPage.mock.calls.map(([query]) => query.workspace);
      expect(asked()).toEqual(['ws-1']);
      fixture.componentRef.setInput('workspaceId', 'ws-2');
      fixture.detectChanges();
      expect(asked()).toEqual(['ws-1', 'ws-2']);
      expect(byTestId(fixture, 'sessions-list-session-s4')).not.toBeNull();
      const answer = api.sessionsPage.getMockImplementation()!;
      api.sessionsPage.mockReturnValue(new Subject());
      fixture.componentRef.setInput('workspaceId', 'ws-1');
      fixture.detectChanges();
      expect(byTestId(fixture, 'sessions-list-session-s1')).not.toBeNull();
      api.sessionsPage.mockImplementation(answer);
    });

    it('reads nothing while the page has no workspace yet', () => {
      mount({ workspaceId: '' });
      expect(api.sessionsPage).not.toHaveBeenCalled();
    });

    it('highlights the active row and emits sessionSelected on click', () => {
      const fixture = mount({ workspaceId: 'ws-1', activeSessionId: 's2' });
      const selected = clickable(fixture, 'sessions-list-session-s2');
      const other = clickable(fixture, 'sessions-list-session-s1');
      expect(selected.getAttribute('aria-current')).toBe('true');
      expect(other.getAttribute('aria-current')).toBeNull();
      for (const token of harnessWorkspacesRowTheme.sessionRowSelected.split(/\s+/).filter(Boolean)) {
        expect(selected.classList.contains(token)).toBe(true);
      }

      const selectedEvents: { sessionId: string; workspaceId?: string }[] = [];
      fixture.componentInstance.sessionSelected.subscribe((event) => selectedEvents.push(event));
      clickTestId(fixture, 'sessions-list-session-s2');
      expect(selectedEvents).toEqual([{ sessionId: 's2', workspaceId: 'ws-1' }]);
    });

    it('nests a forked session below its source with one labelled fork icon', () => {
      const [first, second] = WORKSPACES;
      api.workspaces.mockReturnValue(of([{ ...first, sessionIds: ['fork-1', ...first.sessionIds] }, second]));
      api.sessions.mockReturnValue(
        of([
          ...SESSIONS,
          sessionSummary({
            sessionId: 'fork-1',
            title: 'Deploy docs',
            parentSessionId: 's2',
            origin: 'fork',
            updatedAt: NOW,
          }),
        ])
      );
      const fixture = mount({ workspaceId: 'ws-1' });
      const hosts = rowsOf(fixture, 'sessions-list-sessions').map((row) => row.closest('ngx-decaf-button'));
      expect(hosts.map((host) => host?.getAttribute('data-testid'))).toEqual([
        'sessions-list-session-s2',
        'sessions-list-session-fork-1',
        'sessions-list-session-s1',
        'sessions-list-session-s3',
      ]);
      expect(hosts.map((host) => (host as HTMLElement).style.paddingInlineStart)).toEqual(['0px', '16px', '0px', '0px']);
      expect(clickable(fixture, 'sessions-list-session-fork-1').getAttribute('aria-level')).toBe('2');

      const icons = harnessRoot(fixture).querySelectorAll('[data-testid="sessions-list-fork-icon"]');
      expect(icons).toHaveLength(1);
      expect(hosts[1]?.contains(icons[0])).toBe(true);
      expect(normalizeText(icons[0].textContent)).toBe('harness.sessionsList.session.forked');

      clickTestId(fixture, 'sessions-list-search');
      typeSearch(fixture, 'deploy docs');
      expect(
        byTestId(fixture, 'sessions-list-search-result-fork-1')?.querySelector('[data-testid="sessions-list-fork-icon"]')
      ).not.toBeNull();
    });

    it('renders the compact relative time and status slot semantics', () => {
      const fixture = mount({ workspaceId: 'ws-1' });
      const time = byTestId(fixture, 'sessions-list-session-time-s1');
      expect(normalizeText(time?.textContent)).toContain('harness.sessionsList.time.minutes');

      const running = byTestId(fixture, 'sessions-list-session-s1');
      const waiting = byTestId(fixture, 'sessions-list-session-s2');
      expect(normalizeText(running?.textContent)).toContain('harness.sessionsList.status.running');
      expect(normalizeText(waiting?.textContent)).toContain('harness.sessionsList.status.waiting');
    });

    it('emits newSession from the header and has no inert 4th switch button in scoped mode', () => {
      const fixture = mount({ workspaceId: 'ws-1' });
      const newEvents: { workspaceId?: string }[] = [];
      fixture.componentInstance.newSession.subscribe((event) => newEvents.push(event));

      expect(clickable(fixture, 'sessions-list-new').getAttribute('aria-label')).toBe(
        'harness.sessionsList.actions.newSession.aria name=Angular'
      );
      expect(byTestId(fixture, 'sessions-list-switch')).toBeNull();
      clickTestId(fixture, 'sessions-list-new');

      expect(newEvents).toEqual([{ workspaceId: 'ws-1' }]);
    });

    it('disables the search toggle when the scope has no sessions', () => {
      api.workspaces.mockReturnValue(of([workspaceView({ workspaceId: 'ws-empty', title: 'Empty', sessionIds: [] })]));
      api.sessions.mockReturnValue(of([]));
      const fixture = mount({ workspaceId: 'ws-empty' });
      expect(clickable(fixture, 'sessions-list-search').disabled).toBe(true);
      expect(normalizeText(byTestId(fixture, 'sessions-list-sessions-empty')?.textContent)).toBe(
        'harness.sessionsList.sessions.empty'
      );
    });

    it('keeps the title plain with a single workspace option', () => {
      const fixture = mount({ workspaceId: 'ws-1', workspaceOptions: [WORKSPACE_OPTIONS[0]] });
      expect(byTestId(fixture, 'sessions-list-workspace-trigger')).toBeNull();
      expect(normalizeText(byTestId(fixture, 'sessions-list-workspace-title')?.textContent)).toBe('Angular');
    });

    it('turns the scoped header title into a workspace selector that emits workspaceSelected', () => {
      const fixture = mount({ workspaceId: 'ws-1', workspaceOptions: WORKSPACE_OPTIONS });
      const selected: { workspaceId?: string }[] = [];
      fixture.componentInstance.workspaceSelected.subscribe((event) => selected.push(event));

      const trigger = clickable(fixture, 'sessions-list-workspace-trigger');
      expect(trigger.getAttribute('aria-label')).toBe('harness.sessionsList.workspace.selector.aria');
      expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      expect(byTestId(fixture, 'sessions-list-workspace-option-ws-1')).toBeNull();

      clickTestId(fixture, 'sessions-list-workspace-trigger');
      expect(clickable(fixture, 'sessions-list-workspace-trigger').getAttribute('aria-expanded')).toBe('true');
      expect(byTestId(fixture, 'sessions-list-workspace-option-ws-1')).not.toBeNull();
      expect(clickable(fixture, 'sessions-list-workspace-option-ws-1').getAttribute('aria-checked')).toBe('true');
      expect(clickable(fixture, 'sessions-list-workspace-option-ws-2').getAttribute('aria-checked')).toBe('false');

      clickTestId(fixture, 'sessions-list-workspace-option-ws-2');
      expect(selected).toEqual([{ workspaceId: 'ws-2' }]);
      expect(byTestId(fixture, 'sessions-list-workspace-option-ws-1')).toBeNull();
      expect(clickable(fixture, 'sessions-list-workspace-trigger').getAttribute('aria-expanded')).toBe('false');
    });
  });

  describe('workspace selector search', () => {
    const options = [
      { workspaceId: 'ws-1', label: 'Angular', path: '/home/user/angular' },
      { workspaceId: 'ws-2', label: 'Other', path: '/srv/Clients/other' },
      { workspaceId: 'ws-3', label: 'Third' },
    ];

    async function openMenu(): Promise<ComponentFixture<DcfHarnessWorkspacesListComponent>> {
      const fixture = mount({ workspaceId: 'ws-1', workspaceOptions: options });
      document.body.appendChild(harnessRoot(fixture));
      await toggleMenu(fixture);
      return fixture;
    }

    async function toggleMenu(fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>): Promise<void> {
      clickable(fixture, 'sessions-list-workspace-trigger').focus();
      clickTestId(fixture, 'sessions-list-workspace-trigger');
      await fixture.whenStable();
    }

    function field(fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>): HTMLInputElement {
      return byTestId(fixture, 'sessions-list-workspace-search')!.querySelector('input')!;
    }

    function type(fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>, value: string): void {
      field(fixture).value = value;
      field(fixture).dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
    }

    function press(fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>, key: string): KeyboardEvent {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      document.activeElement!.dispatchEvent(event);
      fixture.detectChanges();
      return event;
    }

    function labels(fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>): (string | null)[] {
      return Array.from(harnessRoot(fixture).querySelectorAll('[role="menuitemradio"]')).map((item) =>
        item.getAttribute('aria-label')
      );
    }

    it('filters by name and by path ignoring case', async () => {
      const fixture = await openMenu();
      expect(labels(fixture)).toEqual(['Angular', 'Other', 'Third']);

      type(fixture, ' THIRD ');
      expect(labels(fixture)).toEqual(['Third']);

      type(fixture, 'clients');
      expect(labels(fixture)).toEqual(['Other']);
    });

    it('shows a short text when nothing matches', async () => {
      const fixture = await openMenu();
      expect(byTestId(fixture, 'sessions-list-workspace-empty')).toBeNull();

      type(fixture, 'zzz');
      expect(labels(fixture)).toEqual([]);
      const empty = byTestId(fixture, 'sessions-list-workspace-empty');
      expect(empty?.getAttribute('role')).toBe('status');
      expect(normalizeText(empty?.textContent)).toBe('harness.workspaces.list.emptyFiltered');
      expectSlotRendered([empty!], harnessWorkspacesListTheme.searchEmpty);

      press(fixture, 'Enter');
      expect(byTestId(fixture, 'sessions-list-workspace-empty')).not.toBeNull();
    });

    it('focuses a named field on open and empties it on every opening', async () => {
      const fixture = await openMenu();
      expect(document.activeElement).toBe(field(fixture));
      expect(field(fixture).getAttribute('aria-label')).toBe('harness.projects.workspace.search');

      type(fixture, 'third');
      await toggleMenu(fixture);
      expect(byTestId(fixture, 'sessions-list-workspace-search')).toBeNull();

      await toggleMenu(fixture);
      expect(field(fixture).value).toBe('');
      expect(labels(fixture)).toEqual(['Angular', 'Other', 'Third']);
      expect(document.activeElement).toBe(field(fixture));
    });

    it('walks the list with the arrows and returns to the field', async () => {
      const fixture = await openMenu();
      const item = (id: string) => clickable(fixture, `sessions-list-workspace-option-${id}`);

      press(fixture, 'ArrowDown');
      expect(document.activeElement).toBe(item('ws-1'));
      press(fixture, 'ArrowDown');
      expect(document.activeElement).toBe(item('ws-2'));
      press(fixture, 'ArrowUp');
      press(fixture, 'ArrowUp');
      expect(document.activeElement).toBe(field(fixture));

      expect(press(fixture, 'End').defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(field(fixture));
    });

    it('picks the first match with Enter, closes and returns the focus to the trigger', async () => {
      const fixture = await openMenu();
      const selected: { workspaceId?: string }[] = [];
      fixture.componentInstance.workspaceSelected.subscribe((event) => selected.push(event));

      press(fixture, 'Enter');
      expect(selected).toEqual([]);

      type(fixture, 'oth');
      press(fixture, 'Enter');
      expect(selected).toEqual([{ workspaceId: 'ws-2' }]);
      expect(byTestId(fixture, 'sessions-list-workspace-search')).toBeNull();
      expect(document.activeElement).toBe(clickable(fixture, 'sessions-list-workspace-trigger'));
    });

    it('closes on Escape with the focus back on the trigger, and on an outside press', async () => {
      const fixture = await openMenu();
      press(fixture, 'Escape');
      expect(byTestId(fixture, 'sessions-list-workspace-search')).toBeNull();
      expect(document.activeElement).toBe(clickable(fixture, 'sessions-list-workspace-trigger'));

      await toggleMenu(fixture);
      field(fixture).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      fixture.detectChanges();
      expect(byTestId(fixture, 'sessions-list-workspace-search')).not.toBeNull();
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      fixture.detectChanges();
      expect(byTestId(fixture, 'sessions-list-workspace-search')).toBeNull();
    });
  });

  describe('search', () => {
    it('expands, has the server search the titles, renders results and emits selection', async () => {
      const fixture = mount({ workspaceId: 'ws-1' });
      expect(byTestId(fixture, 'sessions-list-search-input')).toBeNull();
      clickTestId(fixture, 'sessions-list-search');
      expect(clickable(fixture, 'sessions-list-search').getAttribute('aria-expanded')).toBe('true');
      const input = searchInput(fixture);
      expect(input.getAttribute('aria-label')).toBe('harness.sessionsList.search.sessions.aria');
      expect(input.getAttribute('placeholder')).toBe('harness.sessionsList.search.placeholder');

      typeSearch(fixture, 'deploy');
      expect(byTestId(fixture, 'sessions-list-sessions')).toBeNull();
      // Nothing is said before the server answers.
      expect(byTestId(fixture, 'sessions-list-search-empty')).toBeNull();
      await answered(fixture, 'sessions-list-search-results');
      expect(api.sessionsPage).toHaveBeenLastCalledWith({ page: 1, limit: 50, search: 'deploy', workspace: 'ws-1' });
      const results = rowsOf(fixture, 'sessions-list-search-results');
      expect(results.map((row) => row.closest('ngx-decaf-button')?.getAttribute('data-testid'))).toEqual([
        'sessions-list-search-result-s1',
        'sessions-list-search-result-s2',
      ]);
      expect(normalizeText(byTestId(fixture, 'sessions-list-search-result-s1')?.textContent)).toContain('Angular');

      const selected: { sessionId: string; workspaceId?: string }[] = [];
      fixture.componentInstance.sessionSelected.subscribe((event) => selected.push(event));
      clickTestId(fixture, 'sessions-list-search-result-s2');
      expect(selected).toEqual([{ sessionId: 's2', workspaceId: 'ws-1' }]);

      expect(byTestId(fixture, 'sessions-list-search-clear')).not.toBeNull();
      clickTestId(fixture, 'sessions-list-search-clear');
      expect(byTestId(fixture, 'sessions-list-search-results')).toBeNull();
      expect(byTestId(fixture, 'sessions-list-sessions')).not.toBeNull();
      expect(searchInput(fixture).value).toBe('');
    });

    it('shows the no-match state and caps results with the overflow line', async () => {
      const fixture = mount({ workspaceId: 'ws-1', searchResultLimit: 1 });
      clickTestId(fixture, 'sessions-list-search');

      typeSearch(fixture, 'zzz');
      await answered(fixture, 'sessions-list-search-empty');
      expect(normalizeText(byTestId(fixture, 'sessions-list-search-empty')?.textContent)).toBe(
        'harness.sessionsList.search.noMatches'
      );

      typeSearch(fixture, 'deploy');
      await answered(fixture, 'sessions-list-search-results');
      expect(rowsOf(fixture, 'sessions-list-search-results')).toHaveLength(1);
      const more = byTestId(fixture, 'sessions-list-search-more');
      expect(more).not.toBeNull();
      expect(normalizeText(more?.textContent)).toContain('harness.sessionsList.search.hasMore');
      expect(normalizeText(more?.textContent)).toContain('n=1');
    });

    it('clears and collapses the search box on Escape', () => {
      const fixture = mount({ workspaceId: 'ws-1' });
      clickTestId(fixture, 'sessions-list-search');
      typeSearch(fixture, 'deploy');
      const input = searchInput(fixture);
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();

      expect(byTestId(fixture, 'sessions-list-search-input')).toBeNull();
      expect(clickable(fixture, 'sessions-list-search').getAttribute('aria-expanded')).toBe('false');
      expect(byTestId(fixture, 'sessions-list-sessions')).not.toBeNull();
    });

    it('focusSearch expands the search box', () => {
      const fixture = mount({ workspaceId: 'ws-1' });
      fixture.componentInstance.focusSearch();
      fixture.detectChanges();
      expect(byTestId(fixture, 'sessions-list-search-input')).not.toBeNull();
    });

    it('keeps the focus outside when the search box comes back after a failed read', () => {
      const connected = new Set<() => void>();
      const notices = {
        onNotice: () => () => undefined,
        onConnected: (listener: () => void) => {
          connected.add(listener);
          return () => void connected.delete(listener);
        },
        connect: () => {
          for (const listener of [...connected]) listener();
        },
      };
      api = createFakeHarnessApi({
        workspaces: vi.fn(() => of(WORKSPACES)),
        sessions: vi.fn(() => of(SESSIONS)),
      });
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [DcfHarnessWorkspacesListComponent],
        providers: [...testProviders(api), mediaProvider(), { provide: HARNESS_WORKSPACE_NOTICES, useValue: notices }],
      });
      const fixture = mount({ workspaceId: 'ws-1' });
      clickTestId(fixture, 'sessions-list-search');
      expect(byTestId(fixture, 'sessions-list-search-input')).not.toBeNull();

      api.workspaces.mockReturnValue(throwError(() => ({ status: 500, error: 'boom' })));
      fixture.componentInstance.refresh();
      fixture.detectChanges();
      expect(byTestId(fixture, 'sessions-list-error')).not.toBeNull();
      expect(byTestId(fixture, 'sessions-list-search-input')).toBeNull();

      const outside = document.createElement('textarea');
      document.body.appendChild(outside);
      try {
        outside.focus();
        expect(document.activeElement).toBe(outside);
        api.workspaces.mockReturnValue(of(WORKSPACES));
        notices.connect();
        fixture.detectChanges();
        expect(byTestId(fixture, 'sessions-list-error')).toBeNull();
        expect(byTestId(fixture, 'sessions-list-search-input')).not.toBeNull();
        expect(document.activeElement).toBe(outside);
      } finally {
        outside.remove();
      }
    });
  });

  describe('loading, error and refresh', () => {
    it('renders the loading state while both lists are pending', () => {
      api.workspaces.mockReturnValue(new Subject<never>().asObservable());
      api.sessions.mockReturnValue(new Subject<never>().asObservable());
      const fixture = mount({ workspaceId: 'ws-1' });

      expect(fixture.componentInstance.loading()).toBe(true);
      expect(byTestId(fixture, 'sessions-list')?.getAttribute('aria-busy')).toBe('true');
      const status = byTestId(fixture, 'sessions-list-loading');
      expect(status?.getAttribute('role')).toBe('status');
      expect(normalizeText(status?.textContent)).toContain('harness.sessionsList.loading');
    });

    it('renders the error state and retries through refresh', () => {
      api.workspaces.mockReturnValue(throwError(() => ({ status: 500, error: 'boom' })));
      const fixture = mount({ workspaceId: 'ws-1' });
      const error = byTestId(fixture, 'sessions-list-error');
      expect(error).not.toBeNull();
      expect(normalizeText(error?.textContent)).toContain('boom');

      api.workspaces.mockReturnValue(of(WORKSPACES));
      const refreshed: number[] = [];
      fixture.componentInstance.refreshDone.subscribe(() => refreshed.push(1));
      clickTestId(fixture, 'sessions-list-error');

      expect(api.workspaceBaseline).toHaveBeenCalledTimes(2);
      expect(refreshed).toEqual([1]);
      expect(byTestId(fixture, 'sessions-list-sessions')).not.toBeNull();
    });

    it('reloads through the refresh button and emits refreshDone', () => {
      const fixture = mount({ workspaceId: 'ws-1' });
      const refreshed: number[] = [];
      fixture.componentInstance.refreshDone.subscribe(() => refreshed.push(1));
      clickTestId(fixture, 'sessions-list-refresh');

      expect(api.workspaceBaseline).toHaveBeenCalledTimes(2);
      expect(api.sessions).toHaveBeenCalledTimes(2);
      expect(refreshed).toEqual([1]);
    });
  });

  describe('all-workspaces mode', () => {
    it('groups sessions by workspace in host order plus the ungrouped bucket', () => {
      const fixture = mount();

      expect(byTestId(fixture, 'sessions-list-pinned-toggle')).toBeNull();
      expect(normalizeText(byTestId(fixture, 'sessions-list-group-title-ws-1')?.textContent)).toBe('Angular');
      expect(normalizeText(byTestId(fixture, 'sessions-list-group-title-ws-2')?.textContent)).toBe('Other');
      expect(normalizeText(byTestId(fixture, 'sessions-list-group-title-ungrouped')?.textContent)).toBe(
        'harness.sessionsList.group.ungrouped'
      );

      expect(
        rowsOf(fixture, 'sessions-list-group-rows-ws-1').map((row) =>
          row.closest('ngx-decaf-button')?.getAttribute('data-testid')
        )
      ).toEqual([
        'sessions-list-session-s1',
        'sessions-list-session-s2',
        'sessions-list-session-s3',
      ]);
      expect(rowsOf(fixture, 'sessions-list-group-rows-ws-2')).toHaveLength(1);
      expect(rowsOf(fixture, 'sessions-list-group-rows-ungrouped')).toHaveLength(1);
      expect(byTestId(fixture, 'sessions-list-group-toggle-ungrouped')).not.toBeNull();
    });

    it('folds a group header and emits workspaceSelected', () => {
      const fixture = mount();
      const selected: { workspaceId?: string }[] = [];
      fixture.componentInstance.workspaceSelected.subscribe((event) => selected.push(event));

      expect(clickable(fixture, 'sessions-list-group-toggle-ws-1').getAttribute('aria-expanded')).toBe('true');
      clickTestId(fixture, 'sessions-list-group-toggle-ws-1');
      expect(clickable(fixture, 'sessions-list-group-toggle-ws-1').getAttribute('aria-expanded')).toBe('false');
      expect(byTestId(fixture, 'sessions-list-group-rows-ws-1')).toBeNull();
      expect(selected).toEqual([{ workspaceId: 'ws-1' }]);

      clickTestId(fixture, 'sessions-list-group-toggle-ungrouped');
      expect(selected).toEqual([{ workspaceId: 'ws-1' }]);
    });

    it('emits newSession for the clicked workspace group', () => {
      const fixture = mount();
      const created: { workspaceId?: string }[] = [];
      fixture.componentInstance.newSession.subscribe((event) => created.push(event));

      clickable(fixture, 'sessions-list-new-ws-2').click();
      fixture.detectChanges();
      expect(created).toEqual([{ workspaceId: 'ws-2' }]);
      expect(byTestId(fixture, 'sessions-list-new-ungrouped')).toBeNull();
    });

    it('emits workspaceSelected from the first group 4th switch button', () => {
      const fixture = mount();
      const selected: { workspaceId?: string }[] = [];
      fixture.componentInstance.workspaceSelected.subscribe((event) => selected.push(event));
      clickTestId(fixture, 'sessions-list-switch');
      expect(selected).toEqual([{ workspaceId: 'ws-1' }]);
    });

    it('shows the empty group text, the global empty state and the shared search box', async () => {
      api.workspaces.mockReturnValue(of([workspaceView({ workspaceId: 'ws-empty', title: 'Empty', sessionIds: [] })]));
      api.sessions.mockReturnValue(of([]));
      const emptyGroup = mount();
      expect(normalizeText(byTestId(emptyGroup, 'sessions-list-group-empty-ws-empty')?.textContent)).toBe(
        'harness.sessionsList.sessions.empty'
      );

      api.workspaces.mockReturnValue(of([]));
      api.sessions.mockReturnValue(of([]));
      const empty = mount();
      expect(normalizeText(byTestId(empty, 'sessions-list-empty')?.textContent)).toBe(
        'harness.sessionsList.empty.none'
      );

      api.workspaces.mockReturnValue(of(WORKSPACES));
      api.sessions.mockReturnValue(of(SESSIONS));
      const search = mount();
      clickTestId(search, 'sessions-list-search');
      typeSearch(search, 'other');
      await answered(search, 'sessions-list-search-results');
      const results = rowsOf(search, 'sessions-list-search-results');
      expect(
        results.map((row) => row.closest('ngx-decaf-button')?.getAttribute('data-testid'))
      ).toEqual(['sessions-list-search-result-s4']);
    });
  });

  describe('archive', () => {
    const dialogRoot = (fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>): HTMLElement | null =>
      byTestId(fixture, 'sessions-list-archive-dialog')?.querySelector<HTMLElement>('[role="dialog"]') ?? null;
    const menuRoot = (fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>, sessionId: string): HTMLElement | null =>
      byTestId(fixture, `sessions-list-session-menu-panel-${sessionId}`)?.querySelector<HTMLElement>('[role="menu"]') ?? null;

    it('archives a session from its row menu, closes its right panel and it leaves the list', () => {
      const ended: string[] = [];
      const disposeEnd = onRightPanelSessionEnd((id) => ended.push(id));
      try {
        api.archiveWorkspaceSession.mockReturnValue(of({ archivedSessionIds: ['s1', 's-archived'] }));
        const fixture = mount({ workspaceId: 'ws-1' });
        const archived: { sessionId: string }[] = [];
        fixture.componentInstance.sessionArchived.subscribe((event) => archived.push(event));

        const trigger = clickable(fixture, 'sessions-list-session-menu-s1');
        expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
        expect(menuRoot(fixture, 's1')).toBeNull();

        clickTestId(fixture, 'sessions-list-session-menu-s1');
        expect(clickable(fixture, 'sessions-list-session-menu-s1').getAttribute('aria-expanded')).toBe('true');
        expect(normalizeText(byTestId(fixture, 'sessions-list-session-archive')?.textContent)).toBe(
          'harness.sessionsList.session.archive A'
        );
        clickTestId(fixture, 'sessions-list-session-archive');

        expect(api.archiveWorkspaceSession).toHaveBeenCalledExactlyOnceWith('s1', { stopActivity: false });
        expect(ended).toEqual(['s1']);
        expect(archived).toEqual([{ sessionId: 's1' }]);
        expect(byTestId(fixture, 'sessions-list-session-s1')).toBeNull();
        expect(menuRoot(fixture, 's1')).toBeNull();
      } finally {
        disposeEnd();
      }
    });

    it('never shows an archived conversation, nor offers to, also in a search', async () => {
      const fixture = mount({ workspaceId: 'ws-1' });
      expect(byTestId(fixture, 'sessions-list-session-s-archived')).toBeNull();
      expect(byTestId(fixture, 'sessions-list-view-options')).toBeNull();
      clickTestId(fixture, 'sessions-list-search');
      typeSearch(fixture, 'archived');
      await answered(fixture, 'sessions-list-search-empty');
    });

    it('asks before archiving a running session, stops its work and hides it after success', () => {
      const refused = () => throwError(() => ({
        status: 409,
        error: {
          status: 409,
          error: 'Cannot archive session: the session is active (turn, job)',
          reason: 'WORKSPACE_SESSION_ACTIVE',
          activity: [
            { kind: 'turn' },
            { kind: 'job', items: [{ id: 'job-1', label: 'Build tests' }] },
          ],
        },
      }));
      api.archiveWorkspaceSession.mockImplementation(refused);
      const fixture = mount({ workspaceId: 'ws-1' });
      const archived: { sessionId: string }[] = [];
      fixture.componentInstance.sessionArchived.subscribe((event) => archived.push(event));

      clickTestId(fixture, 'sessions-list-session-menu-s1');
      clickTestId(fixture, 'sessions-list-session-archive');
      expect(api.archiveWorkspaceSession).toHaveBeenCalledExactlyOnceWith('s1', { stopActivity: false });
      const dialog = dialogRoot(fixture);
      expect(dialog).not.toBeNull();
      expect(dialog?.getAttribute('aria-modal')).toBe('true');
      expect(dialog?.getAttribute('aria-label')).toBe(
        'harness.sessionsList.archive.confirm.title'
      );
      expect(normalizeText(byTestId(fixture, 'sessions-list-archive-dialog')?.textContent)).toContain(
        'harness.sessionsList.archive.confirm.description title=Deploy pipeline'
      );
      const activity = normalizeText(byTestId(fixture, 'sessions-list-archive-activity')?.textContent);
      expect(activity).toContain('harness.sessionsList.archive.confirm.turn');
      expect(activity).toContain('harness.sessionsList.archive.confirm.jobs.one');
      expect(activity).toContain('names=Build tests');
      expect(clickable(fixture, 'sessions-list-archive-cancel').hasAttribute('data-dialog-autofocus')).toBe(false);
      const cancelHost = byTestId(fixture, 'sessions-list-archive-cancel');
      expect(cancelHost?.hasAttribute('data-dialog-autofocus')).toBe(true);

      clickTestId(fixture, 'sessions-list-archive-cancel');
      expect(dialogRoot(fixture)).toBeNull();
      expect(api.archiveWorkspaceSession).toHaveBeenCalledTimes(1);
      expect(archived).toEqual([]);

      api.archiveWorkspaceSession
        .mockImplementationOnce(refused)
        .mockReturnValueOnce(of({ archivedSessionIds: ['s1'] }));
      clickTestId(fixture, 'sessions-list-session-menu-s1');
      clickTestId(fixture, 'sessions-list-session-archive');
      expect(dialogRoot(fixture)).not.toBeNull();
      clickTestId(fixture, 'sessions-list-archive-confirm');

      expect(api.archiveWorkspaceSession).toHaveBeenLastCalledWith('s1', { stopActivity: true });
      expect(dialogRoot(fixture)).toBeNull();
      expect(byTestId(fixture, 'sessions-list-session-s1')).toBeNull();
      expect(archived).toEqual([{ sessionId: 's1' }]);
    });

    it('shows pending progress while stopping and archiving', () => {
      const pending = new Subject<{ archivedSessionIds: string[] }>();
      api.archiveWorkspaceSession
        .mockImplementationOnce(() => throwError(() => ({
          status: 409,
          error: { status: 409, reason: 'WORKSPACE_SESSION_ACTIVE', activity: [{ kind: 'turn' }] },
        })))
        .mockReturnValueOnce(pending.asObservable());
      const fixture = mount({ workspaceId: 'ws-1' });
      clickTestId(fixture, 'sessions-list-session-menu-s1');
      clickTestId(fixture, 'sessions-list-session-archive');
      clickTestId(fixture, 'sessions-list-archive-confirm');
      expect(normalizeText(byTestId(fixture, 'sessions-list-archive-pending')?.textContent)).toBe(
        'harness.sessionsList.archive.confirm.pending'
      );
      expect(clickable(fixture, 'sessions-list-archive-cancel').disabled).toBe(true);
      expect(clickable(fixture, 'sessions-list-archive-confirm').disabled).toBe(true);

      pending.next({ archivedSessionIds: ['s1'] });
      pending.complete();
      fixture.detectChanges();
      expect(dialogRoot(fixture)).toBeNull();
      expect(byTestId(fixture, 'sessions-list-session-s1')).toBeNull();
    });

    it('shows the server error in the confirmation when the stop-and-archive request fails', () => {
      api.archiveWorkspaceSession
        .mockImplementationOnce(() => throwError(() => ({
          status: 409,
          error: { status: 409, reason: 'WORKSPACE_SESSION_ACTIVE', activity: [{ kind: 'job', items: [{ id: 'job-1', label: 'Build' }] }] },
        })))
        .mockReturnValueOnce(throwError(() => ({ status: 500, error: 'stop failed' })));
      const fixture = mount({ workspaceId: 'ws-1' });
      clickTestId(fixture, 'sessions-list-session-menu-s1');
      clickTestId(fixture, 'sessions-list-session-archive');
      clickTestId(fixture, 'sessions-list-archive-confirm');
      expect(normalizeText(byTestId(fixture, 'sessions-list-archive-error')?.textContent)).toBe('stop failed');
      expect(dialogRoot(fixture)).not.toBeNull();
    });

    it('ignores archive requests for the wrong row state or while a request is busy', () => {
      api.archiveWorkspaceSession.mockReturnValue(of({ archivedSessionIds: ['s1'] }));
      const fixture = mount({ workspaceId: 'ws-1' });
      const component = fixture.componentInstance;
      component.handleArchiveSession({
        sessionId: 's-archived',
        title: 'Archived task',
        archived: true,
        blank: false,
      } as never);
      expect(api.archiveWorkspaceSession).not.toHaveBeenCalled();

      component.archiveBusy.set(true);
      component.handleArchiveSession({
        sessionId: 's1',
        title: 'Deploy pipeline',
        archived: false,
        blank: false,
      } as never);
      expect(api.archiveWorkspaceSession).not.toHaveBeenCalled();
    });

    it('keeps the confirmation open when dismissed while stop-and-archive is busy', () => {
      const pending = new Subject<{ archivedSessionIds: string[] }>();
      api.archiveWorkspaceSession
        .mockImplementationOnce(() => throwError(() => ({
          status: 409,
          error: { status: 409, reason: 'WORKSPACE_SESSION_ACTIVE', activity: [{ kind: 'turn' }] },
        })))
        .mockReturnValueOnce(pending.asObservable());
      const fixture = mount({ workspaceId: 'ws-1' });
      clickTestId(fixture, 'sessions-list-session-menu-s1');
      clickTestId(fixture, 'sessions-list-session-archive');
      clickTestId(fixture, 'sessions-list-archive-confirm');
      expect(dialogRoot(fixture)).not.toBeNull();

      fixture.componentInstance.dismissArchiveDialog();
      fixture.detectChanges();
      expect(dialogRoot(fixture)).not.toBeNull();

      pending.next({ archivedSessionIds: ['s1'] });
      pending.complete();
      fixture.detectChanges();
      expect(dialogRoot(fixture)).toBeNull();
    });

    it('surfaces row actions in flow only on hover, focus, open menu or a coarse pointer', () => {
      const fixture = mount({ workspaceId: 'ws-1' });
      const row = clickable(fixture, 'sessions-list-session-s1');
      expect(row.className).toContain('px-2');
      expect(row.className).not.toContain('pr-8');
      const rowHost = byTestId(fixture, 'sessions-list-session-s1');
      expect(rowHost?.className).toContain('flex-1');
      expect(rowHost?.className).toContain('min-w-0');
      const actions = byTestId(fixture, 'sessions-list-session-menu-s1')?.parentElement;
      expect(actions?.className).not.toContain('absolute');
      expect(actions?.className).toContain('relative');
      expect(actions?.className).toContain('shrink-0');
      expect(actions?.className).toContain('hidden');
      expect(actions?.className).toContain('group-hover:flex');
      expect(actions?.className).toContain('group-focus-within:flex');
      expect(actions?.className).toContain('[@media(pointer:coarse)]:flex');
      expect(actions?.getAttribute('data-menu-open')).toBeNull();
      const time = byTestId(fixture, 'sessions-list-session-time-s1');
      expect(time?.className).toContain('group-hover:hidden');
      expect(time?.className).toContain('group-focus-within:hidden');
      expect(time?.className).toContain('[@media(pointer:coarse)]:hidden');

      clickTestId(fixture, 'sessions-list-session-menu-s1');
      expect(actions?.getAttribute('data-menu-open')).toBe('true');
      expect(actions?.parentElement?.getAttribute('data-menu-open')).toBe('true');
    });
  });

  describe('theme contract', () => {
    it('renders every theme slot through the DOM', async () => {
      stubInView();
      const main = mount({
        workspaceId: 'ws-1',
        activeSessionId: 's1',
        showOrchestration: true,
        searchResultLimit: 1,
        workspaceOptions: WORKSPACE_OPTIONS,
      });
      clickTestId(main, 'sessions-list-workspace-trigger');
      clickTestId(main, 'sessions-list-search');
      typeSearch(main, 'deploy');
      await answered(main, 'sessions-list-search-more');
      const rowMenu = mount({ workspaceId: 'ws-1' });
      clickTestId(rowMenu, 'sessions-list-session-menu-s1');
      const dialog = mount({ workspaceId: 'ws-1' });
      dialog.componentInstance.archiveDialog.set({
        sessionId: 's1',
        title: 'Deploy pipeline',
        activity: [{ kind: 'job', items: [{ id: 'job-1', label: 'Build' }] }],
      });
      dialog.componentInstance.archiveBusy.set(true);
      dialog.componentInstance.archiveError.set('failed');
      dialog.detectChanges();
      const sections = mount({ workspaceId: 'ws-1', activeSessionId: 's1' });
      const noMatch = mount({ workspaceId: 'ws-1' });
      clickTestId(noMatch, 'sessions-list-search');
      typeSearch(noMatch, 'zzz');
      await answered(noMatch, 'sessions-list-search-empty');

      api.workspaces.mockReturnValue(throwError(() => ({ status: 500, error: 'boom' })));
      const error = mount({ workspaceId: 'ws-1' });

      api.workspaces.mockReturnValue(new Subject<never>().asObservable());
      api.sessions.mockReturnValue(new Subject<never>().asObservable());
      const loading = mount({ workspaceId: 'ws-1' });

      api.workspaces.mockReturnValue(of(WORKSPACES));
      const overflowing = Array.from({ length: 75 }, (_, index) => sessionSummary({ sessionId: `loose-${index}` }));
      api.sessions.mockReturnValue(of([...SESSIONS, ...overflowing]));
      const more = mount();
      const multi = mount();
      clickTestId(multi, 'sessions-list-more-ungrouped');

      api.workspaces.mockReturnValue(of([]));
      api.sessions.mockReturnValue(of([]));
      const empty = mount();

      const unreadWorkspace = workspaceView({
        workspaceId: 'ws-unread',
        title: 'Unread',
        sessionIds: ['u1'],
        activity: { archivedSessionIds: [], activeSessions: [] },
      });
      const unreadSession = sessionSummary({ sessionId: 'u1', title: 'Unread row', workspaceId: 'ws-unread' });
      const unreadBaseline = {
        items: [unreadWorkspace],
        workspaceIds: ['ws-unread'],
        archivedSessionIds: [],
        pinnedSessionIds: [],
        unreadSessionIds: ['u1'],
      };
      api.sessions.mockReturnValue(of([unreadSession]));
      api.workspaceBaseline.mockReturnValueOnce(of(unreadBaseline));
      const unreadTheme = mount({ workspaceId: 'ws-unread' });
      api.workspaceBaseline.mockReturnValueOnce(of(unreadBaseline));
      const unreadSearch = mount({ workspaceId: 'ws-unread' });
      clickTestId(unreadSearch, 'sessions-list-search');
      typeSearch(unreadSearch, 'unread');
      await answered(unreadSearch, 'sessions-list-search-results');

      api.workspaces.mockReturnValue(of([workspaceView({ workspaceId: 'ws-agents', title: 'Agents', sessionIds: ['agent-main-1'] })]));
      api.sessions.mockReturnValue(
        of([
          sessionSummary({
            sessionId: 'agent-main-1',
            title: 'Agent main',
            workspaceId: 'ws-agents',
            agentMain: true,
            agentProfileId: 'a1',
          }),
        ])
      );
      api.agentConversations.mockReturnValue(of([agentConversationRow({ agentId: 'a1', name: 'Reviewer' })]));
      const agentsSection = mount({ workspaceId: 'ws-agents' });
      agentsSection.detectChanges();
      api.agentConversations.mockReturnValue(of([]));

      const elements = elementsOf([
        main,
        rowMenu,
        dialog,
        sections,
        noMatch,
        error,
        loading,
        more,
        multi,
        empty,
        unreadTheme,
        unreadSearch,
        agentsSection,
      ]);
      const componentThemes = [
        harnessWorkspacesRowTheme,
        harnessWorkspacesFilterTheme,
        harnessWorkspacesFolderTheme,
        harnessWorkspacesPinnedTheme,
        harnessWorkspacesConversationsTheme,
        harnessWorkspacesArchiveDialogTheme,
      ];
      for (const classes of [
        ...Object.values(harnessWorkspacesListTheme),
        ...componentThemes.flatMap((theme) => Object.values(theme)),
      ]) {
        expectSlotRendered(elements, classes);
      }
    });
  });

  describe('component contract', () => {
    it('implements IDecafComponent with its signal members and joins caller classes', () => {
      const fixture = mount({ className: 'caller-class' });
      const component = fixture.componentInstance;

      for (const name of ['className', 'uid', 'locale', 'refreshing', 'enableDarkMode'] as const) {
        expect(isSignal(component[name])).toBe(true);
      }
      expect(isSignal(component.elementClass)).toBe(true);
      expect(isSignal(component.workspaceId)).toBe(true);
      expect(isSignal(component.workspaceOptions)).toBe(true);
      expect(isSignal(component.activeSessionId)).toBe(true);
      expect(isSignal(component.showOrchestration)).toBe(true);
      expect(component.elementClass()).toContain(harnessWorkspacesListTheme.root);
      expect(component.elementClass()).toContain('caller-class');
      expect(component.uid()).toMatch(/^dcf-harness-workspace-sessions-list-/);

      const root = byTestId(fixture, 'sessions-list');
      expect(root).not.toBeNull();
      expect(root!.classList.contains('caller-class')).toBe(true);
    });

    it('follows the media service dark palette and honours enableDarkMode', () => {
      const fixture = mount({ workspaceId: 'ws-1' });
      mediaDark.set(true);
      fixture.detectChanges();
      expect(harnessRoot(fixture).classList.contains('dcf-palette-dark')).toBe(true);

      fixture.componentRef.setInput('enableDarkMode', false);
      fixture.detectChanges();
      expect(harnessRoot(fixture).classList.contains('dcf-palette-dark')).toBe(false);
    });
  });

});

describe('live notices', () => {
  /** One `session-live` notice, in the shape of the server. */
  const live = (sessionId: string, rev: number, state: { running?: boolean; waiting?: boolean } = {}) => ({
    type: 'session-live',
    sessionId,
    running: false,
    waiting: false,
    rev,
    ...state,
  });
  let api: Record<HarnessApiMethod, Mock>;
  let notices: {
    onNotice: (listener: (notice: { type: string; [key: string]: unknown }) => void) => () => void;
    onConnected: (listener: () => void) => () => void;
    emit: (notice: { type: string; [key: string]: unknown }) => void;
    connect: () => void;
  };

  beforeEach(() => {
    const noticeListeners = new Set<(notice: { type: string; [key: string]: unknown }) => void>();
    const connectedListeners = new Set<() => void>();
    notices = {
      onNotice: (listener) => {
        noticeListeners.add(listener);
        return () => void noticeListeners.delete(listener);
      },
      onConnected: (listener) => {
        connectedListeners.add(listener);
        return () => void connectedListeners.delete(listener);
      },
      emit: (notice) => {
        for (const listener of [...noticeListeners]) listener(notice);
      },
      connect: () => {
        for (const listener of [...connectedListeners]) listener();
      },
    };
    const rows = Array.from({ length: 20 }, (_, index) =>
      sessionSummary({
        sessionId: `s${index + 1}`,
        title: `Session ${index + 1}`,
        workspaceId: 'ws-live',
        updatedAt: NOW - index * 60_000,
      })
    );
    api = createFakeHarnessApi({
      workspaces: vi.fn(() => of([workspaceView({ workspaceId: 'ws-live', title: 'Live', sessionIds: rows.map((row) => row.sessionId) })])),
      sessions: vi.fn(() => of(rows)),
      session: vi.fn((id: string) => of(rows.find((row) => row.sessionId === id) ?? sessionSummary({ sessionId: id, workspaceId: 'ws-live' }))),
    });
    TestBed.configureTestingModule({
      imports: [DcfHarnessWorkspacesListComponent],
      providers: [...testProviders(api), mediaProvider(), { provide: HARNESS_WORKSPACE_NOTICES, useValue: notices }],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('lists the first of 20 sessions and marks one that starts waiting for a permission', () => {
    const fixture = mountHarness(DcfHarnessWorkspacesListComponent, { workspaceId: 'ws-live' });
    expect(fixture.componentInstance.groups()[0].rows).toHaveLength(10);
    expect(fixture.componentInstance.groups()[0].rows.every((row) => row.status === 'idle')).toBe(true);

    notices.emit(live('s1', 1, { waiting: true }));
    fixture.detectChanges();
    const waiting = fixture.componentInstance.groups()[0].rows.find((row) => row.sessionId === 's1');
    expect(waiting?.status).toBe('waiting');
    expect(waiting?.waiting).toBe(true);
    expect(waiting?.running).toBe(false);

    notices.emit(live('s1', 2));
    fixture.detectChanges();
    expect(fixture.componentInstance.groups()[0].rows.find((row) => row.sessionId === 's1')?.status).toBe('idle');
  });

  it('marks a running session and drops the mark when its turn ends', () => {
    const fixture = mountHarness(DcfHarnessWorkspacesListComponent, { workspaceId: 'ws-live' });
    notices.emit(live('s2', 1, { running: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.groups()[0].rows.find((row) => row.sessionId === 's2')?.running).toBe(true);
    notices.emit(live('s2', 2));
    fixture.detectChanges();
    expect(fixture.componentInstance.groups()[0].rows.find((row) => row.sessionId === 's2')?.status).toBe('idle');
  });

  it('keeps running and waiting separate, and takes the newest reading in any order of arrival', () => {
    const fixture = mountHarness(DcfHarnessWorkspacesListComponent, { workspaceId: 'ws-live' });
    const row = () => {
      fixture.detectChanges();
      return fixture.componentInstance.groups()[0].rows.find((entry) => entry.sessionId === 's2');
    };
    notices.emit(live('s2', 3, { running: true, waiting: true }));
    notices.emit(live('s2', 1, { running: true }));
    expect(row()).toMatchObject({ running: true, waiting: true, status: 'waiting' });
    notices.emit(live('s2', 5, { running: true }));
    notices.emit(live('s2', 4, { running: true, waiting: true }));
    expect(row()).toMatchObject({ running: true, waiting: false, status: 'running' });
    notices.emit(live('s2', 6));
    expect(row()).toMatchObject({ running: false, waiting: false, status: 'idle' });
  });

  it('returns to idle, not running, when a question outside a turn is answered', () => {
    const fixture = mountHarness(DcfHarnessWorkspacesListComponent, { workspaceId: 'ws-live' });
    notices.emit(live('s5', 1, { waiting: true }));
    notices.emit(live('s5', 2));
    fixture.detectChanges();
    const row = fixture.componentInstance.groups()[0].rows.find((entry) => entry.sessionId === 's5');
    expect(row?.waiting).toBe(false);
    expect(row?.running).toBe(false);
    expect(row?.status).toBe('idle');
  });

  it('keeps the waiting mark from the workspace activity after a load', () => {
    api.workspaces.mockReturnValue(
      of([
        workspaceView({
          workspaceId: 'ws-live',
          title: 'Live',
          sessionIds: ['s1'],
          activity: {
            activeSessions: [
              { sessionId: 's1', state: 'running', running: true, waiting: true, waitingCount: 1 },
            ],
          },
        }),
      ])
    );
    api.sessions.mockReturnValue(of([sessionSummary({ sessionId: 's1', title: 'Waiting', workspaceId: 'ws-live' })]));
    const fixture = mountHarness(DcfHarnessWorkspacesListComponent, { workspaceId: 'ws-live' });
    let row = fixture.componentInstance.groups()[0].rows.find((entry) => entry.sessionId === 's1');
    expect(row?.running).toBe(true);
    expect(row?.waiting).toBe(true);

    notices.connect();
    fixture.detectChanges();
    row = fixture.componentInstance.groups()[0].rows.find((entry) => entry.sessionId === 's1');
    expect(row?.waiting).toBe(true);
  });

  it('joins the loaded activity and the notices by their order', () => {
    const active = { sessionId: 's1', state: 'running', running: true, waiting: true, waitingCount: 1 };
    const answers = (rev: number, activeSessions: (typeof active)[]) =>
      api.workspaces.mockReturnValue(
        of([workspaceView({ workspaceId: 'ws-live', title: 'Live', sessionIds: ['s1', 's2'], activity: { rev, activeSessions } })])
      );
    answers(10, [active]);
    const fixture = mountHarness(DcfHarnessWorkspacesListComponent, { workspaceId: 'ws-live' });
    const statusOf = (sessionId: string) =>
      fixture.componentInstance.groups()[0].rows.find((entry) => entry.sessionId === sessionId)?.status;
    expect(statusOf('s1')).toBe('waiting');

    // Read before the list was, delivered after it.
    notices.emit(live('s1', 9));
    expect(statusOf('s1')).toBe('waiting');
    notices.emit(live('s1', 11));
    expect(statusOf('s1')).toBe('idle');

    // A later load that leaves a session out says it is idle, whatever an older notice said.
    notices.emit(live('s2', 12, { running: true }));
    expect(statusOf('s2')).toBe('running');
    answers(20, []);
    fixture.componentInstance.refresh();
    expect(statusOf('s2')).toBe('idle');
    expect(statusOf('s1')).toBe('idle');
  });

  it('does not mark background work as waiting', () => {
    api.workspaces.mockReturnValue(
      of([
        workspaceView({
          workspaceId: 'ws-live',
          title: 'Live',
          sessionIds: ['s1'],
          activity: { rev: 1, activeSessions: [{ sessionId: 's1', state: 'waiting', running: false, waiting: false }] },
        }),
      ])
    );
    const fixture = mountHarness(DcfHarnessWorkspacesListComponent, { workspaceId: 'ws-live' });
    expect(fixture.componentInstance.groups()[0].rows.find((entry) => entry.sessionId === 's1')?.status).toBe('idle');
  });

  it('drops the mark of a session of no workspace when the list is loaded again', () => {
    api.workspaces.mockReturnValue(of([]));
    api.sessions.mockReturnValue(of([sessionSummary({ sessionId: 'loose', title: 'Loose' })]));
    const fixture = mountHarness(DcfHarnessWorkspacesListComponent);
    const statusOf = () => fixture.componentInstance.allRows().find((entry) => entry.sessionId === 'loose')?.status;
    notices.emit(live('loose', 1, { running: true }));
    expect(statusOf()).toBe('running');
    notices.connect();
    expect(statusOf()).toBe('idle');
    notices.emit(live('loose', 2, { running: true }));
    expect(statusOf()).toBe('running');
  });

  it('reads a session again after a read that failed, also for a rename that came meanwhile', async () => {
    const fixture = mountHarness(DcfHarnessWorkspacesListComponent, { workspaceId: 'ws-live' });
    const titleOf = () => fixture.componentInstance.sessions().find((row) => row.sessionId === 's3')?.title;
    const rename = async (title: string) => {
      api.session.mockReturnValueOnce(of(sessionSummary({ sessionId: 's3', title, workspaceId: 'ws-live' })));
      notices.emit({ type: 'session-title', sessionId: 's3' });
      await Promise.resolve();
    };
    api.session.mockReturnValueOnce(throwError(() => new Error('no answer')));
    notices.emit({ type: 'session-title', sessionId: 's3' });
    await Promise.resolve();
    await rename('After');
    expect(titleOf()).toBe('After');

    const slow = new Subject<SessionSummary>();
    api.session.mockReturnValueOnce(slow);
    notices.emit({ type: 'session-title', sessionId: 's3' });
    await Promise.resolve();
    await rename('Meanwhile');
    expect(titleOf()).toBe('After');
    slow.error(new Error('no answer'));
    await Promise.resolve();
    expect(titleOf()).toBe('Meanwhile');
  });

  it('patches one title from a single session read without reloading the list', async () => {
    const fixture = mountHarness(DcfHarnessWorkspacesListComponent, { workspaceId: 'ws-live' });
    const listCalls = api.sessions.mock.calls.length;
    api.session.mockReturnValueOnce(of(sessionSummary({ sessionId: 's3', title: 'Renamed', workspaceId: 'ws-live' })));
    notices.emit({ type: 'session-title', sessionId: 's3' });
    await Promise.resolve();
    fixture.detectChanges();

    expect(api.session).toHaveBeenCalledWith('s3');
    expect(api.sessions.mock.calls.length).toBe(listCalls);
    expect(fixture.componentInstance.sessions().find((row) => row.sessionId === 's3')?.title).toBe('Renamed');
  });

  it('adds a created session and removes a removed one without reloading the list', async () => {
    const fixture = mountHarness(DcfHarnessWorkspacesListComponent, { workspaceId: 'ws-live' });
    const listCalls = api.sessions.mock.calls.length;
    api.session.mockReturnValueOnce(of(sessionSummary({ sessionId: 's-new', title: 'New one', workspaceId: 'ws-live' })));
    notices.emit({ type: 'session-created', sessionId: 's-new' });
    await Promise.resolve();
    fixture.detectChanges();
    expect(fixture.componentInstance.groups()[0].rows.some((row) => row.sessionId === 's-new')).toBe(true);

    notices.emit({ type: 'session-removed', sessionId: 's4' });
    fixture.detectChanges();
    expect(fixture.componentInstance.groups()[0].rows.some((row) => row.sessionId === 's4')).toBe(false);
    expect(api.sessions.mock.calls.length).toBe(listCalls);
  });

  it('coalesces notices for one session into one read and skips children and other workspaces', async () => {
    const fixture = mountHarness(DcfHarnessWorkspacesListComponent, { workspaceId: 'ws-live' });
    api.session.mockClear();
    for (let index = 0; index < 50; index += 1) {
      const sessionId = `bulk-${index}`;
      api.session.mockReturnValueOnce(
        of(sessionSummary({ sessionId, title: sessionId, workspaceId: 'ws-live' }))
      );
      notices.emit({ type: 'session-created', sessionId, workspaceId: 'ws-live' });
      notices.emit({ type: 'session-title', sessionId, workspaceId: 'ws-live' });
      notices.emit({ type: 'session-title', sessionId, workspaceId: 'ws-live' });
    }
    notices.emit({ type: 'session-created', sessionId: 'other-ws', workspaceId: 'ws-other' });
    notices.emit({ type: 'session-title', sessionId: 'other-ws', workspaceId: 'ws-other' });
    notices.emit({
      type: 'session-created',
      sessionId: 'child-1',
      workspaceId: 'ws-live',
      parentSessionId: 's1',
      origin: 'subagent',
    });
    await Promise.resolve();
    fixture.detectChanges();
    expect(api.session).toHaveBeenCalledTimes(50);
    expect(api.session).not.toHaveBeenCalledWith('other-ws');
    expect(api.session).not.toHaveBeenCalledWith('child-1');
  });

  it('keeps a notice that arrives during a load and ignores an older load answer', async () => {
    const firstWorkspaces = new Subject<WorkspaceView[]>();
    const firstSessions = new Subject<SessionSummary[]>();
    const secondWorkspaces = new Subject<WorkspaceView[]>();
    const secondSessions = new Subject<SessionSummary[]>();
    api.workspaces.mockReturnValueOnce(firstWorkspaces).mockReturnValueOnce(secondWorkspaces);
    api.sessions.mockReturnValueOnce(firstSessions).mockReturnValueOnce(secondSessions);
    const fixture = mountHarness(DcfHarnessWorkspacesListComponent, { workspaceId: 'ws-live' });
    fixture.componentInstance.refresh();

    notices.emit(live('s1', 1, { waiting: true }));
    const secondWs = workspaceView({
      workspaceId: 'ws-live',
      title: 'Live',
      sessionIds: ['s1', 's2'],
    });
    const secondSessionsRows = [
      sessionSummary({ sessionId: 's1', title: 'One', workspaceId: 'ws-live' }),
      sessionSummary({ sessionId: 's2', title: 'Two', workspaceId: 'ws-live' }),
    ];
    secondWorkspaces.next([secondWs]);
    secondWorkspaces.complete();
    secondSessions.next(secondSessionsRows);
    secondSessions.complete();
    fixture.detectChanges();

    // The older load answers later and must not replace the newer one.
    firstWorkspaces.next([
      workspaceView({ workspaceId: 'ws-live', title: 'Stale', sessionIds: ['s-old'] }),
    ]);
    firstWorkspaces.complete();
    firstSessions.next([sessionSummary({ sessionId: 's-old', title: 'Old', workspaceId: 'ws-live' })]);
    firstSessions.complete();
    fixture.detectChanges();

    const rows = fixture.componentInstance.groups()[0].rows;
    expect(rows.map((row) => row.sessionId)).toEqual(['s1', 's2']);
    expect(rows.find((row) => row.sessionId === 's1')?.waiting).toBe(true);
  });

  it('keeps a removed session archived when its title read ends later', async () => {
    const fixture = mountHarness(DcfHarnessWorkspacesListComponent, { workspaceId: 'ws-live' });
    const pending = new Subject<SessionSummary>();
    api.session.mockReturnValueOnce(pending.asObservable());
    notices.emit({ type: 'session-title', sessionId: 's3' });
    await Promise.resolve();
    expect(api.session).toHaveBeenCalledWith('s3');
    notices.emit({ type: 'session-removed', sessionId: 's3' });
    pending.next(sessionSummary({ sessionId: 's3', title: 'Renamed', workspaceId: 'ws-live' }));
    pending.complete();
    fixture.detectChanges();
    expect(fixture.componentInstance.groups()[0].rows.some((row) => row.sessionId === 's3')).toBe(false);
    expect(fixture.componentInstance.archivedSessionIds().has('s3')).toBe(true);
  });

  it('shows a restored session once its created notice is read', async () => {
    api.workspaces.mockReturnValue(
      of([
        workspaceView({
          workspaceId: 'ws-live',
          title: 'Live',
          sessionIds: ['s1', 's4'],
          activity: { archivedSessionIds: ['s4'], activeSessions: [] },
        }),
      ])
    );
    api.sessions.mockReturnValue(of([sessionSummary({ sessionId: 's1', title: 'One', workspaceId: 'ws-live' })]));
    const fixture = mountHarness(DcfHarnessWorkspacesListComponent, { workspaceId: 'ws-live' });
    expect(fixture.componentInstance.groups()[0].rows.some((row) => row.sessionId === 's4')).toBe(false);
    api.session.mockReturnValueOnce(of(sessionSummary({ sessionId: 's4', title: 'Restored', workspaceId: 'ws-live' })));
    notices.emit({ type: 'session-created', sessionId: 's4', workspaceId: 'ws-live' });
    await Promise.resolve();
    fixture.detectChanges();
    expect(fixture.componentInstance.groups()[0].rows.some((row) => row.sessionId === 's4')).toBe(true);
  });

  it('fills the place of a conversation that left, with one read for many notices', async () => {
    const fixture = mountHarness(DcfHarnessWorkspacesListComponent, { workspaceId: 'ws-live' });
    const rows = () => fixture.componentInstance.groups()[0].rows.map((row) => row.sessionId);
    const left = ['s2', 's3', 's4'];
    const archived = await firstValueFrom(api.sessions());
    api.sessions.mockReturnValue(of((archived as SessionSummary[]).filter(({ sessionId }) => !left.includes(sessionId))));
    const before = api.sessionsPage.mock.calls.length;
    for (const sessionId of left) notices.emit({ type: 'session-removed', sessionId });
    expect(rows()).toHaveLength(7);
    await vi.waitFor(() => expect(rows()).toEqual(['s1', 's5', 's6', 's7', 's8', 's9', 's10', 's11', 's12', 's13']));
    expect(api.sessionsPage).toHaveBeenCalledTimes(before + 1);
  });

  it('reads the list once when the notice stream comes back', () => {
    mountHarness(DcfHarnessWorkspacesListComponent, { workspaceId: 'ws-live' });
    const before = api.sessions.mock.calls.length;
    notices.connect();
    expect(api.sessions.mock.calls.length).toBe(before + 1);
  });
});

describe('conversation marks, rename and delete', () => {
  const MENU_NOW = Date.now();
  const MENU_WORKSPACES = [
    workspaceView({
      workspaceId: 'ws-1',
      title: 'Angular',
      path: '/repo',
      sessionIds: ['s1', 's2', 's3'],
      activity: {
        archivedSessionIds: [],
        activeSessions: [
          {
            sessionId: 's3',
            state: 'running',
            running: true,
            waiting: false,
            activity: [{ kind: 'turn' }],
          },
        ],
      },
    }),
  ];
  const MENU_SESSIONS = [
    sessionSummary({ sessionId: 's1', title: 'Deploy pipeline', workspaceId: 'ws-1', updatedAt: MENU_NOW - 60_000 }),
    sessionSummary({ sessionId: 's2', title: 'Deploy docs', workspaceId: 'ws-1', updatedAt: MENU_NOW - 120_000 }),
    sessionSummary({ sessionId: 's3', title: 'Fix tests', workspaceId: 'ws-1', updatedAt: MENU_NOW - 180_000 }),
  ];
  const marks = (overrides: Record<string, unknown[]> = {}) => ({
    items: MENU_WORKSPACES,
    workspaceIds: ['ws-1'],
    archivedSessionIds: [],
    pinnedSessionIds: [],
    unreadSessionIds: [],
    ...overrides,
  });
  let api: Record<HarnessApiMethod, Mock>;
  let preferences: WritableSignal<{ deleteConversations: boolean }>;
  let notices: {
    emit: (notice: { type: string; sessionId: string }) => void;
  };

  beforeEach(() => {
    const noticeListeners = new Set<(notice: { type: string; sessionId: string }) => void>();
    notices = {
      emit: (notice) => {
        for (const listener of [...noticeListeners]) listener(notice);
      },
    };
    preferences = signal({ deleteConversations: false });
    api = createFakeHarnessApi({
      workspaceBaseline: vi.fn(() => of(marks())),
      sessions: vi.fn(() => of(MENU_SESSIONS)),
      session: vi.fn((id: string) =>
        of(MENU_SESSIONS.find((entry) => entry.sessionId === id) ?? sessionSummary({ sessionId: id, workspaceId: 'ws-1' }))
      ),
    });
    TestBed.configureTestingModule({
      imports: [DcfHarnessWorkspacesListComponent],
      providers: [
        ...testProviders(api),
        mediaProvider(),
        {
          provide: HARNESS_WORKSPACE_NOTICES,
          useValue: {
            onNotice: (listener: (notice: { type: string; sessionId: string }) => void) => {
              noticeListeners.add(listener);
              return () => void noticeListeners.delete(listener);
            },
            onConnected: () => () => undefined,
          },
        },
        { provide: HarnessPreferencesService, useValue: { workspace: preferences } },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  const mount = (inputs: Record<string, unknown> = {}) =>
    mountHarness(DcfHarnessWorkspacesListComponent, { workspaceId: 'ws-1', ...inputs });

  const settle = async (fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>): Promise<void> => {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };

  const dialogRoot = (fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>, testId: string): HTMLElement | null =>
    byTestId(fixture, testId)?.querySelector<HTMLElement>('[role="dialog"]') ?? null;

  const rowIn = (
    fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>,
    container: string,
    sessionId: string
  ): HTMLElement | null =>
    byTestId(fixture, container)?.querySelector<HTMLElement>(`[data-testid="sessions-list-session-${sessionId}"]`) ?? null;

  it('C4 loads pins and unread marks from the baseline and follows a session-marks notice', async () => {
    api.workspaceBaseline.mockReturnValue(
      of(marks({ pinnedSessionIds: ['s1'], unreadSessionIds: ['s2'] }))
    );
    const fixture = mount();
    expect(api.workspaceBaseline).toHaveBeenCalledTimes(1);
    expect(api.sessions).toHaveBeenCalledTimes(1);
    expect(api.workspaces).not.toHaveBeenCalled();
    expect(rowIn(fixture, 'sessions-list-pinned-list', 's1')).not.toBeNull();
    expect(rowIn(fixture, 'sessions-list-sessions', 's1')).toBeNull();
    expect(rowIn(fixture, 'sessions-list-sessions', 's2')?.textContent).toContain(
      'harness.sessionsList.session.unread'
    );

    api.workspaceBaseline.mockReturnValue(
      of(marks({ pinnedSessionIds: ['s2'], unreadSessionIds: ['s1'] }))
    );
    notices.emit({ type: 'session-marks', sessionId: 's1' });
    notices.emit({ type: 'session-marks', sessionId: 's2' });
    await Promise.resolve();
    fixture.detectChanges();
    expect(api.workspaceBaseline).toHaveBeenCalledTimes(2);
    expect(rowIn(fixture, 'sessions-list-pinned-list', 's2')).not.toBeNull();
    const unreadRow = rowIn(fixture, 'sessions-list-sessions', 's1')!;
    const title = Array.from(unreadRow.querySelectorAll('span')).find((span) => span.textContent === 'Deploy pipeline');
    expect(title?.classList.contains('font-semibold')).toBe(true);
  });

  it('C4 takes an archived row and a deleted one away, and forgets the mark of the deleted one', () => {
    const fixture = mount();
    expect(rowIn(fixture, 'sessions-list-sessions', 's2')).not.toBeNull();

    notices.emit({ type: 'session-removed', sessionId: 's3' });
    fixture.detectChanges();
    expect(rowIn(fixture, 'sessions-list-sessions', 's3')).toBeNull();
    expect(fixture.componentInstance.archivedSessionIds().has('s3')).toBe(true);

    notices.emit({ type: 'session-deleted', sessionId: 's3' });
    notices.emit({ type: 'session-deleted', sessionId: 's2' });
    fixture.detectChanges();
    expect(rowIn(fixture, 'sessions-list-sessions', 's3')).toBeNull();
    expect(rowIn(fixture, 'sessions-list-sessions', 's2')).toBeNull();
    expect(fixture.componentInstance.archivedSessionIds().has('s3')).toBe(false);
  });

  it('C4 replays a deletion that arrives while the list loads', async () => {
    const loadBaseline = new Subject<ReturnType<typeof marks>>();
    const loadSessions = new Subject<SessionSummary[]>();
    api.workspaceBaseline.mockReturnValueOnce(loadBaseline.asObservable());
    api.sessions.mockReturnValueOnce(loadSessions.asObservable());
    const fixture = mount();
    notices.emit({ type: 'session-deleted', sessionId: 's2' });
    loadBaseline.next(marks({ pinnedSessionIds: ['s1'] }));
    loadSessions.next(MENU_SESSIONS);
    loadBaseline.complete();
    loadSessions.complete();
    fixture.detectChanges();
    expect(byTestId(fixture, 'sessions-list-session-s2')).toBeNull();
    expect(fixture.componentInstance.store.pinnedSessionIds()).toEqual(['s1']);
  });

  it('C21 renames from the menu with the title selected and Enter, and gives the focus back to the row', async () => {
    api.renameSession.mockReturnValue(of({ sessionId: 's3', title: 'New title' }));
    const fixture = mount();
    const trigger = clickable(fixture, 'sessions-list-session-menu-s3');
    clickTestId(fixture, 'sessions-list-session-menu-s3');
    clickTestId(fixture, 'sessions-list-session-rename');
    await settle(fixture);
    expect(dialogRoot(fixture, 'sessions-list-rename-dialog')).not.toBeNull();
    const input = byTestId(fixture, 'sessions-list-rename-input')!.querySelector('input') as HTMLInputElement;
    expect(input.value).toBe('Fix tests');
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe('Fix tests'.length);

    input.value = 'New title';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await settle(fixture);
    expect(api.renameSession).toHaveBeenCalledExactlyOnceWith('s3', 'New title');
    expect(dialogRoot(fixture, 'sessions-list-rename-dialog')).toBeNull();
    expect(byTestId(fixture, 'sessions-list-session-s3')?.textContent).toContain('New title');
    expect(document.activeElement).toBe(trigger);
  });

  it('C21 shows a refusal beside the field and leaves with Escape without renaming', async () => {
    api.renameSession.mockReturnValueOnce(throwError(() => ({ status: 400, error: 'Title cannot be empty' })));
    const fixture = mount();
    clickTestId(fixture, 'sessions-list-session-menu-s3');
    clickTestId(fixture, 'sessions-list-session-rename');
    await settle(fixture);
    const input = byTestId(fixture, 'sessions-list-rename-input')!.querySelector('input') as HTMLInputElement;
    input.value = '   ';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(normalizeText(byTestId(fixture, 'sessions-list-rename-error')?.textContent)).toBe('Title cannot be empty');
    expect(dialogRoot(fixture, 'sessions-list-rename-dialog')).not.toBeNull();

    await settle(fixture);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle(fixture);
    expect(dialogRoot(fixture, 'sessions-list-rename-dialog')).toBeNull();
    expect(api.renameSession).toHaveBeenCalledTimes(1);
  });

  it('C4 marks a conversation as unread and read at once and goes back when the server refuses', async () => {
    const fixture = mount();
    clickTestId(fixture, 'sessions-list-session-menu-s2');
    clickTestId(fixture, 'sessions-list-session-unread');
    await Promise.resolve();
    fixture.detectChanges();
    expect(api.markSessionUnread).toHaveBeenCalledExactlyOnceWith('s2');
    expect(api.markSessionRead).not.toHaveBeenCalled();
    expect(fixture.componentInstance.store.unreadSessionIds()).toEqual(['s2']);
    expect(rowIn(fixture, 'sessions-list-sessions', 's2')?.textContent).toContain(
      'harness.sessionsList.session.unread'
    );

    api.markSessionUnread.mockReturnValueOnce(throwError(() => ({ status: 500, error: 'nope' })));
    clickTestId(fixture, 'sessions-list-session-menu-s2');
    clickTestId(fixture, 'sessions-list-session-read');
    await Promise.resolve();
    fixture.detectChanges();
    expect(api.markSessionRead).toHaveBeenCalledExactlyOnceWith('s2');
    expect(fixture.componentInstance.store.unreadSessionIds()).toEqual([]);

    const toast = vi.spyOn(getNgxToast(), 'error').mockResolvedValue(undefined as never);
    clickTestId(fixture, 'sessions-list-session-menu-s2');
    clickTestId(fixture, 'sessions-list-session-unread');
    await Promise.resolve();
    fixture.detectChanges();
    expect(toast).toHaveBeenCalledWith('nope');
    expect(fixture.componentInstance.store.unreadSessionIds()).toEqual([]);
  });

  it('C24 offers Delete only while the setting is on, asks with the name and what stops, and starts on Cancel', async () => {
    const fixture = mount();
    clickTestId(fixture, 'sessions-list-session-menu-s3');
    expect(byTestId(fixture, 'sessions-list-session-delete')).toBeNull();
    clickTestId(fixture, 'sessions-list-session-menu-s3');

    preferences.set({ deleteConversations: true });
    fixture.detectChanges();
    expect(api.workspaceBaseline).toHaveBeenCalledTimes(1);
    expect(api.sessions).toHaveBeenCalledTimes(1);
    clickTestId(fixture, 'sessions-list-session-menu-s3');
    expect(byTestId(fixture, 'sessions-list-session-delete')).not.toBeNull();

    clickTestId(fixture, 'sessions-list-session-delete');
    await settle(fixture);
    expect(dialogRoot(fixture, 'sessions-list-delete-dialog')).not.toBeNull();
    const text = normalizeText(byTestId(fixture, 'sessions-list-delete-dialog')?.textContent);
    expect(text).toContain('harness.sessionsList.delete.confirm.title');
    expect(text).toContain('title=Fix tests');
    expect(normalizeText(byTestId(fixture, 'sessions-list-delete-activity')?.textContent)).toContain(
      'harness.sessionsList.archive.confirm.turn'
    );
    const cancel = byTestId(fixture, 'sessions-list-delete-cancel')!;
    expect(cancel.hasAttribute('data-dialog-autofocus')).toBe(true);
    expect(document.activeElement).toBe(cancel.querySelector('button'));

    clickTestId(fixture, 'sessions-list-delete-cancel');
    await settle(fixture);
    expect(dialogRoot(fixture, 'sessions-list-delete-dialog')).toBeNull();
    expect(api.deleteSession).not.toHaveBeenCalled();
  });

  it('C24 sends no stopActivity first, shows what runs on 409, sends it on the next press and removes the row', async () => {
    preferences.set({ deleteConversations: true });
    api.deleteSession
      .mockReturnValueOnce(
        throwError(() => ({
          status: 409,
          error: {
            code: 'WORKSPACE_SESSION_ACTIVE',
            activity: [{ kind: 'job', items: [{ id: 'job-1', label: 'Build tests' }] }],
          },
        }))
      )
      .mockReturnValueOnce(of({ sessionId: 's3', removed: ['s3'] }));
    const fixture = mount();
    clickTestId(fixture, 'sessions-list-session-menu-s3');
    clickTestId(fixture, 'sessions-list-session-delete');
    await settle(fixture);
    clickTestId(fixture, 'sessions-list-delete-confirm');
    expect(api.deleteSession).toHaveBeenLastCalledWith('s3', { stopActivity: false });
    expect(dialogRoot(fixture, 'sessions-list-delete-dialog')).not.toBeNull();
    expect(normalizeText(byTestId(fixture, 'sessions-list-delete-activity')?.textContent)).toContain(
      'harness.sessionsList.archive.confirm.jobs.one'
    );
    expect(normalizeText(byTestId(fixture, 'sessions-list-delete-error')?.textContent)).toContain(
      'harness.sessionsList.delete.confirm.running'
    );

    clickTestId(fixture, 'sessions-list-delete-confirm');
    await settle(fixture);
    expect(api.deleteSession).toHaveBeenLastCalledWith('s3', { stopActivity: true });
    expect(dialogRoot(fixture, 'sessions-list-delete-dialog')).toBeNull();
    expect(byTestId(fixture, 'sessions-list-session-s3')).toBeNull();
    expect(document.activeElement).toBe(byTestId(fixture, 'sessions-list-sessions-toggle')!.querySelector('button'));
    expect(api.workspaceBaseline).toHaveBeenCalledTimes(1);
  });

  it('C24 stays on a refusal with its message', async () => {
    preferences.set({ deleteConversations: true });
    api.deleteSession.mockReturnValueOnce(throwError(() => ({ status: 500, error: 'delete failed' })));
    const fixture = mount();
    clickTestId(fixture, 'sessions-list-session-menu-s3');
    clickTestId(fixture, 'sessions-list-session-delete');
    await settle(fixture);
    clickTestId(fixture, 'sessions-list-delete-confirm');
    expect(dialogRoot(fixture, 'sessions-list-delete-dialog')).not.toBeNull();
    expect(normalizeText(byTestId(fixture, 'sessions-list-delete-error')?.textContent)).toBe('delete failed');
    expect(byTestId(fixture, 'sessions-list-session-s3')).not.toBeNull();
  });

  const pressDetail = (
    fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>,
    testId: string,
    detail: number
  ): void => {
    clickable(fixture, testId).dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, detail })
    );
    fixture.detectChanges();
  };

  const activeTestId = (): string => {
    const active = document.activeElement as HTMLElement | null;
    return active?.closest<HTMLElement>('[data-testid]')?.getAttribute('data-testid') ?? active?.tagName ?? '';
  };

  it('C4 a late refusal of a pin undoes only the conversation of that request', async () => {
    const first = new Subject<{ pinnedSessionIds: string[] }>();
    api.pinSession
      .mockReturnValueOnce(first.asObservable())
      .mockReturnValueOnce(of({ pinnedSessionIds: ['s2'] }));
    const toast = vi.spyOn(getNgxToast(), 'error').mockResolvedValue(undefined as never);
    const fixture = mount();
    clickTestId(fixture, 'sessions-list-session-menu-s1');
    clickTestId(fixture, 'sessions-list-session-pin');
    await settle(fixture);
    clickTestId(fixture, 'sessions-list-session-menu-s2');
    clickTestId(fixture, 'sessions-list-session-pin');
    await settle(fixture);
    expect(fixture.componentInstance.store.pinnedSessionIds()).toEqual(['s2']);
    first.error({ status: 500, error: 'late' });
    await settle(fixture);
    expect(fixture.componentInstance.store.pinnedSessionIds()).toEqual(['s2']);
    expect(toast).toHaveBeenCalledWith('late');
  });

  it('C4 a late refusal of an unread mark undoes only the conversation of that request', async () => {
    const first = new Subject<{ unreadSessionIds: string[] }>();
    api.markSessionUnread
      .mockReturnValueOnce(first.asObservable())
      .mockReturnValueOnce(of({ unreadSessionIds: ['s2'] }));
    const toast = vi.spyOn(getNgxToast(), 'error').mockResolvedValue(undefined as never);
    const fixture = mount();
    clickTestId(fixture, 'sessions-list-session-menu-s1');
    clickTestId(fixture, 'sessions-list-session-unread');
    await settle(fixture);
    clickTestId(fixture, 'sessions-list-session-menu-s2');
    clickTestId(fixture, 'sessions-list-session-unread');
    await settle(fixture);
    expect(fixture.componentInstance.store.unreadSessionIds()).toEqual(['s2']);
    first.error({ status: 404, error: 'gone' });
    await settle(fixture);
    expect(fixture.componentInstance.store.unreadSessionIds()).toEqual(['s2']);
    expect(toast).toHaveBeenCalledWith('gone');
  });

  it('C24 after a 409 asks for a new act: focuses Cancel, ignores the second click of a double click and says it stops the work', async () => {
    preferences.set({ deleteConversations: true });
    const answer = new Subject<{ sessionId: string; removed: string[] }>();
    api.deleteSession
      .mockReturnValueOnce(answer.asObservable())
      .mockReturnValueOnce(of({ sessionId: 's1', removed: ['s1'] }));
    const fixture = mount();
    clickTestId(fixture, 'sessions-list-session-menu-s1');
    clickTestId(fixture, 'sessions-list-session-delete');
    await settle(fixture);
    clickable(fixture, 'sessions-list-delete-confirm').focus();
    pressDetail(fixture, 'sessions-list-delete-confirm', 1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    answer.error({
      status: 409,
      error: { code: 'WORKSPACE_SESSION_ACTIVE', activity: [{ kind: 'turn' }] },
    });
    fixture.detectChanges();
    await settle(fixture);
    await settle(fixture);
    expect(api.deleteSession).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(
      byTestId(fixture, 'sessions-list-delete-cancel')?.querySelector('button')
    );
    expect(normalizeText(byTestId(fixture, 'sessions-list-delete-confirm')?.textContent)).toContain(
      'harness.sessionsList.delete.confirm.actionStop'
    );
    pressDetail(fixture, 'sessions-list-delete-confirm', 2);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(api.deleteSession).toHaveBeenCalledTimes(1);
    pressDetail(fixture, 'sessions-list-delete-confirm', 1);
    await settle(fixture);
    expect(api.deleteSession).toHaveBeenLastCalledWith('s1', { stopActivity: true });
  });

  it('C19 gives the focus back to the row after a pin moves it to Pinned', async () => {
    api.pinSession.mockReturnValue(of({ pinnedSessionIds: ['s1'] }));
    const fixture = mount();
    clickTestId(fixture, 'sessions-list-session-menu-s1');
    await settle(fixture);
    clickTestId(fixture, 'sessions-list-session-pin');
    await settle(fixture);
    await settle(fixture);
    expect(document.activeElement).not.toBe(document.body);
    expect(activeTestId()).toBe('sessions-list-session-s1');
  });

  it('C19 gives the focus to the row after an archived one', async () => {
    api.archiveWorkspaceSession.mockReturnValue(of({ archivedSessionIds: ['s1'] }));
    const fixture = mount();
    clickTestId(fixture, 'sessions-list-session-menu-s1');
    await settle(fixture);
    clickTestId(fixture, 'sessions-list-session-archive');
    await settle(fixture);
    await settle(fixture);
    expect(activeTestId()).toBe('sessions-list-session-s2');
  });

  for (const [name, conflict] of [['plain', false], ['409', true]] as const) {
    it(`C24 gives the focus to the row after a deleted one (${name})`, async () => {
      preferences.set({ deleteConversations: true });
      if (conflict) {
        api.deleteSession.mockReturnValueOnce(
          throwError(() => ({
            status: 409,
            error: { code: 'WORKSPACE_SESSION_ACTIVE', activity: [{ kind: 'turn' }] },
          }))
        );
      }
      api.deleteSession.mockReturnValueOnce(of({ sessionId: 's1', removed: ['s1'] }));
      const fixture = mount();
      clickTestId(fixture, 'sessions-list-session-menu-s1');
      clickTestId(fixture, 'sessions-list-session-delete');
      await settle(fixture);
      clickTestId(fixture, 'sessions-list-delete-confirm');
      await settle(fixture);
      if (conflict) clickTestId(fixture, 'sessions-list-delete-confirm');
      await settle(fixture);
      await settle(fixture);
      expect(byTestId(fixture, 'sessions-list-session-s1')).toBeNull();
      expect(activeTestId()).toBe('sessions-list-session-s2');
    });
  }

  it('C24 tells the host of the list when a conversation is deleted, as archive does', async () => {
    preferences.set({ deleteConversations: true });
    api.deleteSession.mockReturnValue(of({ sessionId: 's1', removed: ['s1'] }));
    const fixture = mount();
    const deleted: { sessionId: string }[] = [];
    fixture.componentInstance.sessionDeleted.subscribe((event) => deleted.push(event));
    clickTestId(fixture, 'sessions-list-session-menu-s1');
    clickTestId(fixture, 'sessions-list-session-delete');
    await settle(fixture);
    clickTestId(fixture, 'sessions-list-delete-confirm');
    await settle(fixture);
    expect(deleted).toEqual([{ sessionId: 's1' }]);
  });

  it('C24 takes the row away when the server answers 404 to the delete', async () => {
    preferences.set({ deleteConversations: true });
    api.deleteSession.mockReturnValue(throwError(() => ({ status: 404, error: 'Session not found' })));
    const fixture = mount();
    const deleted: { sessionId: string }[] = [];
    fixture.componentInstance.sessionDeleted.subscribe((event) => deleted.push(event));
    clickTestId(fixture, 'sessions-list-session-menu-s1');
    clickTestId(fixture, 'sessions-list-session-delete');
    await settle(fixture);
    clickTestId(fixture, 'sessions-list-delete-confirm');
    await settle(fixture);
    await settle(fixture);
    expect(dialogRoot(fixture, 'sessions-list-delete-dialog')).toBeNull();
    expect(byTestId(fixture, 'sessions-list-session-s1')).toBeNull();
    expect(deleted).toEqual([{ sessionId: 's1' }]);
    expect(activeTestId()).toBe('sessions-list-session-s2');
  });

  it('C19 a late pin refusal leaves the focus in the rename field of another row', async () => {
    const late = new Subject<{ pinnedSessionIds: string[] }>();
    api.pinSession.mockReturnValueOnce(late.asObservable());
    vi.spyOn(getNgxToast(), 'error').mockResolvedValue(undefined as never);
    const fixture = mount();
    clickTestId(fixture, 'sessions-list-session-menu-s1');
    await settle(fixture);
    clickTestId(fixture, 'sessions-list-session-pin');
    await settle(fixture);
    clickTestId(fixture, 'sessions-list-session-menu-s2');
    await settle(fixture);
    clickTestId(fixture, 'sessions-list-session-rename');
    await settle(fixture);
    expect(activeTestId()).toBe('sessions-list-rename-input');
    late.error({ status: 500, error: 'late' });
    await settle(fixture);
    await settle(fixture);
    expect(dialogRoot(fixture, 'sessions-list-rename-dialog')).not.toBeNull();
    expect(activeTestId()).toBe('sessions-list-rename-input');
  });

  it('C19 a late archive leaves the focus in the rename field of another row', async () => {
    const late = new Subject<{ archivedSessionIds: string[] }>();
    api.archiveWorkspaceSession.mockReturnValueOnce(late.asObservable());
    const fixture = mount();
    clickTestId(fixture, 'sessions-list-session-menu-s1');
    await settle(fixture);
    clickTestId(fixture, 'sessions-list-session-archive');
    await settle(fixture);
    clickTestId(fixture, 'sessions-list-session-menu-s2');
    await settle(fixture);
    clickTestId(fixture, 'sessions-list-session-rename');
    await settle(fixture);
    expect(activeTestId()).toBe('sessions-list-rename-input');
    late.next({ archivedSessionIds: ['s1'] });
    late.complete();
    await settle(fixture);
    await settle(fixture);
    expect(activeTestId()).toBe('sessions-list-rename-input');
  });

  it('C24 a late pin refusal never takes the focus out of the open delete question', async () => {
    preferences.set({ deleteConversations: true });
    const late = new Subject<{ pinnedSessionIds: string[] }>();
    api.pinSession.mockReturnValueOnce(late.asObservable());
    vi.spyOn(getNgxToast(), 'error').mockResolvedValue(undefined as never);
    const fixture = mount();
    clickTestId(fixture, 'sessions-list-session-menu-s1');
    await settle(fixture);
    clickTestId(fixture, 'sessions-list-session-pin');
    await settle(fixture);
    clickTestId(fixture, 'sessions-list-session-menu-s2');
    await settle(fixture);
    clickTestId(fixture, 'sessions-list-session-delete');
    await settle(fixture);
    expect(activeTestId()).toBe('sessions-list-delete-cancel');
    late.error({ status: 500, error: 'late' });
    await settle(fixture);
    await settle(fixture);
    expect(activeTestId()).toBe('sessions-list-delete-cancel');
  });

  it('C19 a late pin refusal leaves the focus in the open search field', async () => {
    const late = new Subject<{ pinnedSessionIds: string[] }>();
    api.pinSession.mockReturnValueOnce(late.asObservable());
    vi.spyOn(getNgxToast(), 'error').mockResolvedValue(undefined as never);
    const fixture = mount();
    clickTestId(fixture, 'sessions-list-session-menu-s1');
    await settle(fixture);
    clickTestId(fixture, 'sessions-list-session-pin');
    await settle(fixture);
    clickTestId(fixture, 'sessions-list-search');
    await settle(fixture);
    const input = searchInput(fixture);
    input.focus();
    expect(activeTestId()).toBe('sessions-list-search-input');
    late.error({ status: 500, error: 'late' });
    await settle(fixture);
    await settle(fixture);
    expect(activeTestId()).toBe('sessions-list-search-input');
  });
});


describe('agents in the side menu', () => {
  const AGENTS_NOW = Date.now();
  const agentMain = (sessionId: string, overrides: Partial<SessionSummary> = {}) =>
    sessionSummary({
      sessionId,
      title: 'Agent conversation',
      workspaceId: 'ws-1',
      updatedAt: AGENTS_NOW,
      agentMain: true,
      agentProfileId: 'a1',
      ...overrides,
    });
  const pinned = sessionSummary({ sessionId: 'p1', title: 'Pinned', workspaceId: 'ws-1', updatedAt: AGENTS_NOW - 1000 });
  const ordinary = sessionSummary({ sessionId: 'ord-1', title: 'Ordinary', workspaceId: 'ws-1', updatedAt: AGENTS_NOW - 2000 });
  const orchestration = sessionSummary({
    sessionId: 'orch-1',
    title: 'Orchestration',
    workspaceId: 'ws-1',
    updatedAt: AGENTS_NOW - 3000,
    orchestration: { teamId: 'team-1', worktrees: false },
  });
  const main = agentMain('main-1');
  let api: Record<HarnessApiMethod, Mock>;
  let notices: { emit: (notice: Record<string, unknown>) => void };

  beforeEach(() => {
    const noticeListeners = new Set<(notice: Record<string, unknown>) => void>();
    notices = {
      emit: (notice) => {
        for (const listener of [...noticeListeners]) listener(notice);
      },
    };
    api = createFakeHarnessApi({
      workspaces: vi.fn(() =>
        of([
          workspaceView({
            workspaceId: 'ws-1',
            title: 'Angular',
            sessionIds: ['p1', 'ord-1', 'main-1', 'orch-1'],
          }),
        ])
      ),
      sessionsPage: vi.fn(() =>
        of({
          rows: [ordinary],
          total: 1,
          pinned: [pinned],
          orchestrations: [orchestration],
          agents: [main],
        })
      ),
      workspaceBaseline: vi.fn(() =>
        of({
          items: [
            workspaceView({
              workspaceId: 'ws-1',
              title: 'Angular',
              sessionIds: ['p1', 'ord-1', 'main-1', 'orch-1'],
            }),
          ],
          workspaceIds: ['ws-1'],
          archivedSessionIds: [],
          pinnedSessionIds: ['p1'],
          unreadSessionIds: [],
        })
      ),
      agentConversations: vi.fn(() => of([agentConversationRow({ agentId: 'a1', name: 'Reviewer', role: 'Code review' })])),
      session: vi.fn((id: string) =>
        of(
          id === 'main-new'
            ? agentMain('main-new', { title: 'New agent main', agentProfileId: 'a2' })
            : sessionSummary({ sessionId: id, workspaceId: 'ws-1' })
        )
      ),
    });
    TestBed.configureTestingModule({
      imports: [DcfHarnessWorkspacesListComponent],
      providers: [
        ...testProviders(api),
        mediaProvider(),
        {
          provide: HARNESS_WORKSPACE_NOTICES,
          useValue: {
            onNotice: (listener: (notice: Record<string, unknown>) => void) => {
              noticeListeners.add(listener);
              return () => void noticeListeners.delete(listener);
            },
            onConnected: () => () => undefined,
          },
        },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  const mount = (inputs: Record<string, unknown> = {}) =>
    mountHarness(DcfHarnessWorkspacesListComponent, { workspaceId: 'ws-1', ...inputs });

  const settle = async (fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>): Promise<void> => {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };

  const rowIn = (
    fixture: ComponentFixture<DcfHarnessWorkspacesListComponent>,
    container: string,
    sessionId: string
  ): HTMLElement | null =>
    byTestId(fixture, container)?.querySelector<HTMLElement>(`[data-testid="sessions-list-session-${sessionId}"]`) ?? null;

  it('the agents are between the pinned and the orchestrations', () => {
    const fixture = mount();
    const order = Array.from(
      harnessRoot(fixture).querySelectorAll(
        '[data-testid="sessions-list-pinned-toggle"], [data-testid="sessions-list-agents-toggle"], [data-testid="sessions-list-orchestrations-toggle"], [data-testid="sessions-list-sessions-toggle"]'
      )
    ).map((element) => element.getAttribute('data-testid'));
    expect(order).toEqual([
      'sessions-list-pinned-toggle',
      'sessions-list-agents-toggle',
      'sessions-list-orchestrations-toggle',
      'sessions-list-sessions-toggle',
    ]);
    expect(rowIn(fixture, 'sessions-list-agents-list', 'main-1')).not.toBeNull();
    expect(rowIn(fixture, 'sessions-list-sessions', 'main-1')).toBeNull();
    expect(rowIn(fixture, 'sessions-list-pinned-list', 'p1')).not.toBeNull();
    expect(rowIn(fixture, 'sessions-list-orchestrations-list', 'orch-1')).not.toBeNull();
    expect(rowIn(fixture, 'sessions-list-agents-list', 'main-1')?.textContent).toContain('Reviewer');
  });

  it('the open main conversation that no page has is in the section', async () => {
    const openMain = agentMain('main-open', { title: 'Open agent main', updatedAt: AGENTS_NOW + 1000 });
    api['session'] = vi.fn((id: string) =>
      of(id === 'main-open' ? openMain : sessionSummary({ sessionId: id, workspaceId: 'ws-1' }))
    );
    const fixture = mount({ activeSessionId: 'main-open' });
    expect(rowIn(fixture, 'sessions-list-agents-list', 'main-open')).not.toBeNull();
    expect(rowIn(fixture, 'sessions-list-sessions', 'main-open')).toBeNull();
  });

  it('a main conversation of the first page is in the section and the count of the others does not change', async () => {
    const fixture = mount();
    expect(rowIn(fixture, 'sessions-list-agents-list', 'main-1')).not.toBeNull();
    expect(rowsOf(fixture, 'sessions-list-sessions')).toHaveLength(1);

    notices.emit({ type: 'session-created', sessionId: 'main-new', workspaceId: 'ws-1' });
    await settle(fixture);
    expect(rowIn(fixture, 'sessions-list-agents-list', 'main-new')).not.toBeNull();
    expect(rowsOf(fixture, 'sessions-list-sessions')).toHaveLength(1);

    api.session.mockReturnValue(
      of(agentMain('main-new', { title: 'Renamed agent', agentProfileId: 'a2' }))
    );
    notices.emit({ type: 'session-title', sessionId: 'main-new', workspaceId: 'ws-1' });
    await settle(fixture);
    expect(rowIn(fixture, 'sessions-list-agents-list', 'main-new')?.textContent).toContain('Renamed agent');
    expect(rowsOf(fixture, 'sessions-list-sessions')).toHaveLength(1);

    notices.emit({ type: 'session-removed', sessionId: 'main-new' });
    fixture.detectChanges();
    expect(rowIn(fixture, 'sessions-list-agents-list', 'main-new')).toBeNull();
    expect(rowIn(fixture, 'sessions-list-agents-list', 'main-1')).not.toBeNull();
    expect(rowsOf(fixture, 'sessions-list-sessions')).toHaveLength(1);
  });
});
