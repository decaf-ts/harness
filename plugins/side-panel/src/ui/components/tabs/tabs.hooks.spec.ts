import { Component, input, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HARNESS_UI_API_BASE, HarnessPreferencesService } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessSidePanelStateService, PANEL_WORKSPACES_MAX } from '../../services/state.service';
import { DcfHarnessSidePanelTabsComponent } from './tabs.component';
import {
  forgetRightPanelSession,
  mayLeaveRightPanelWorkspace,
  registerRightPanelEntry,
  registerRightPanelPage,
  requestRightPanelEntry,
  setRightPanelGuests,
  updateRightPanelTabs,
} from '../../registry';
import type { RightPanelEntry } from '../../registry';

const activeWorkspaceId = signal('w1');
const activeSessionId = signal('s1');
const sessions = signal([{ sessionId: 's1' }, { sessionId: 's2' }]);
const activeWorkspace = signal<{ path: string } | null>(null);

@Component({ standalone: true, template: `<div data-testid="term">{{ instanceKey() }}|{{ workspacePath() }}</div>` })
class TestTerminalComponent {
  readonly instanceKey = input<string>();
  readonly workspacePath = input<string>();
}

const disposers: Array<() => void> = [];
const closed: Array<[string | undefined, string | undefined]> = [];
let sequence = 0;
let disposePage: (() => void) | undefined;

function register(extra: Partial<RightPanelEntry> = {}): void {
  disposers.push(
    registerRightPanelEntry({
      id: 'test.term',
      labelKey: 'term',
      descriptionKey: 'term.description',
      icon: 'terminal-2',
      order: 1,
      component: TestTerminalComponent,
      hostInputs: ['instanceKey', 'workspacePath'],
      newInstance: () => ({ key: `t${(sequence += 1)}`, title: `t${sequence}` }),
      closed: (key, context) => closed.push([key, context.sessionId]),
      ...extra,
    })
  );
}

function mount(open = true) {
  Element.prototype.scrollIntoView ??= () => undefined;
  disposePage?.();
  disposePage = registerRightPanelPage({
    sessionId: activeSessionId,
    workspaceId: activeWorkspaceId,
    workspacePath: () => activeWorkspace()?.path,
    hasSession: (id) => sessions().some((session) => session.sessionId === id),
  });
  TestBed.configureTestingModule({
    imports: [DcfHarnessSidePanelTabsComponent],
    providers: [
      provideTranslateService(),
      { provide: HARNESS_UI_API_BASE, useValue: 'http://127.0.0.1:9' },
      { provide: HarnessPreferencesService, useValue: { workspace: signal({ defaultEditor: '' }) } },
    ],
  });
  const fixture = TestBed.createComponent(DcfHarnessSidePanelTabsComponent);
  fixture.detectChanges();
  const store = TestBed.inject(DcfHarnessSidePanelStateService);
  if (open) store.patch(store.key(), { open: true });
  TestBed.tick();
  fixture.detectChanges();
  return fixture;
}

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let turn = 0; turn < 3; turn += 1) {
    TestBed.tick();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  fixture.detectChanges();
}

const find = (fixture: ComponentFixture<unknown>, id: string) =>
  (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
const titles = (fixture: ComponentFixture<unknown>) =>
  Array.from(
    (fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="harness-right-panel-tab"] span.truncate'),
    (tab) => tab.textContent?.trim()
  );

async function rightClick(fixture: ComponentFixture<unknown>, title: string, item: string): Promise<void> {
  const tab = Array.from(
    (fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="harness-right-panel-tab"]')
  ).find((candidate) => candidate.textContent?.trim() === title)!;
  tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  await settle(fixture);
  find(fixture, `harness-right-panel-menu-${item}`)!.click();
  await settle(fixture);
}

describe('right panel entry hooks', () => {
  afterEach(() => {
    for (const dispose of disposers.splice(0)) dispose();
    disposePage?.();
    disposePage = undefined;
    setRightPanelGuests('test.term', []);
    TestBed.resetTestingModule();
    activeSessionId.set('s1');
    activeWorkspace.set(null);
    closed.length = 0;
    sequence = 0;
  });

  it('a lazy entry shows loading, a failure with Retry, then takes the inputs asked for before it loaded', async () => {
    const loadComponent = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(TestTerminalComponent);
    register({ component: undefined, loadComponent, newInstance: undefined, hostInputs: [] });
    const fixture = mount();
    requestRightPanelEntry('test.term', { instanceKey: 'asked' });
    await settle(fixture);
    requestRightPanelEntry('test.term', { workspacePath: '/later' });
    await settle(fixture);
    expect(find(fixture, 'harness-right-panel-load-failed')).not.toBeNull();
    find(fixture, 'harness-right-panel-load-retry')!.querySelector('button')!.click();
    await settle(fixture);
    expect(find(fixture, 'term')!.textContent).toContain('asked|/later');
  });

  it('asks before closing an unsaved tab whose plugin is off, and keeps it on Cancel', async () => {
    // No component: what the panel has of a plugin that is off.
    register({ component: undefined, unsaved: () => true });
    const fixture = mount();
    const ask = vi
      .spyOn(fixture.componentInstance as unknown as { askCloseUnsaved(): Promise<boolean> }, 'askCloseUnsaved')
      .mockResolvedValue(false);
    requestRightPanelEntry('test.term', {});
    await settle(fixture);
    find(fixture, 'harness-right-panel-tab-close')!.click();
    await settle(fixture);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(find(fixture, 'harness-right-panel-tab')).not.toBeNull();
    ask.mockResolvedValue(true);
    find(fixture, 'harness-right-panel-tab-close')!.click();
    await settle(fixture);
    expect(find(fixture, 'harness-right-panel-tab')).toBeNull();
  });

  it('a tab with a tooltip of its own shows it, also in "Recently closed"', async () => {
    register({ newInstance: () => ({ key: 'raw-key', title: 'a.ts', tooltip: 'src/a.ts' }) });
    const fixture = mount();
    const hover = (testId: string) => find(fixture, testId)!.querySelector('span.truncate')!.getAttribute('title');
    find(fixture, 'harness-right-panel-card-test.term')!.click();
    await settle(fixture);
    expect(hover('harness-right-panel-tab')).toBe('src/a.ts');
    find(fixture, 'harness-right-panel-tab-close')!.click();
    await settle(fixture);
    const store = TestBed.inject(DcfHarnessSidePanelStateService);
    store.patch(store.key(), { open: true });
    await settle(fixture);
    expect(hover('harness-right-panel-reopen')).toBe('src/a.ts');
  });

  it('a tab, a closed tab and a card show their whole text on hover, never the key', async () => {
    register({ newInstance: () => ({ key: 'raw-key', title: 'A long title' }) });
    const fixture = mount();
    const hover = (testId: string, selector: string) =>
      find(fixture, testId)!.querySelector(selector)!.getAttribute('title');
    expect(find(fixture, 'harness-right-panel-card-test.term')!.querySelector('[title="term.description"]')).not.toBeNull();
    find(fixture, 'harness-right-panel-card-test.term')!.click();
    await settle(fixture);
    expect(hover('harness-right-panel-tab', 'span.truncate')).toBe('A long title');
    find(fixture, 'harness-right-panel-tab-close')!.click();
    await settle(fixture);
    const store = TestBed.inject(DcfHarnessSidePanelStateService);
    store.patch(store.key(), { open: true });
    await settle(fixture);
    expect(hover('harness-right-panel-reopen', 'span.truncate')).toBe('A long title');
  });

  it('opens a tab per pick, runs `closed` only on a close of the person and on archive, also off screen', async () => {
    const run: string[] = [];
    register({ tabActions: (key) => [{ id: 'pin', labelKey: 'pin', run: () => run.push(key!) }] });
    const fixture = mount();
    for (let index = 0; index < 3; index += 1) {
      if (index) find(fixture, 'harness-right-panel-add')!.click();
      await settle(fixture);
      find(fixture, 'harness-right-panel-card-test.term')!.click();
      await settle(fixture);
    }
    expect(titles(fixture)).toEqual(['t1', 't2', 't3']);
    expect(find(fixture, 'term')!.textContent).toContain('t1|');
    await rightClick(fixture, 't2', 'pin');
    expect(run).toEqual(['t2']);

    // Another session: nothing is closed.
    activeSessionId.set('s2');
    await settle(fixture);
    expect(closed).toEqual([]);
    activeSessionId.set('s1');
    await settle(fixture);

    await rightClick(fixture, 't2', 'others');
    expect(titles(fixture)).toEqual(['t2']);
    expect(closed).toEqual([['t1', 's1'], ['t3', 's1']]);

    closed.length = 0;
    activeSessionId.set('s2');
    await settle(fixture);
    forgetRightPanelSession('s1');
    await settle(fixture);
    expect(closed).toEqual([['t2', 's1']]);
    fixture.destroy();
    expect(closed).toHaveLength(1);
  });

  it('shows the guests of the server, without `closed` when they leave the list', async () => {
    register();
    const fixture = mount();
    setRightPanelGuests('test.term', [{ key: 'a', title: 'agent' }]);
    await settle(fixture);
    expect(titles(fixture)).toContain('agent');
    setRightPanelGuests('test.term', []);
    await settle(fixture);
    expect(titles(fixture)).not.toContain('agent');
    expect(closed).toEqual([]);
    fixture.destroy();
  });

  it('keeps one guest tab per key in each session panel and dismisses it only there', async () => {
    register();
    const fixture = mount();
    setRightPanelGuests('test.term', [
      { key: 'g', title: 'guest-s1', sessionId: 's1' },
      { key: 'g', title: 'guest-s2', sessionId: 's2' },
    ]);
    await settle(fixture);
    expect(titles(fixture)).toContain('guest-s1');
    activeSessionId.set('s2');
    await settle(fixture);
    expect(titles(fixture)).toEqual(['guest-s2']);
    activeSessionId.set('s1');
    await settle(fixture);
    expect(titles(fixture)).toContain('guest-s1');

    activeSessionId.set('s2');
    await settle(fixture);
    find(fixture, 'harness-right-panel-tab-close')!.click();
    await settle(fixture);
    expect(titles(fixture)).toEqual([]);
    activeSessionId.set('s1');
    await settle(fixture);
    expect(titles(fixture)).toContain('guest-s1');

    // Gone from the list, the dismissal is forgotten and the guest may come back.
    setRightPanelGuests('test.term', [{ key: 'g', title: 'guest-s1', sessionId: 's1' }]);
    await settle(fixture);
    setRightPanelGuests('test.term', [
      { key: 'g', title: 'guest-s1', sessionId: 's1' },
      { key: 'g', title: 'guest-again', sessionId: 's2' },
    ]);
    await settle(fixture);
    activeSessionId.set('s2');
    await settle(fixture);
    expect(titles(fixture)).toEqual(['guest-again']);
    fixture.destroy();
  });

  it('hands unavailable only the open tabs of the panel on screen and its context', async () => {
    const seen: Array<{ open: string[]; sessionId?: string; workspaceId?: string }> = [];
    register({
      unavailable: (open, context) => {
        seen.push({ open: [...open], sessionId: context.sessionId, workspaceId: context.workspaceId });
        return open.length >= 1 ? 'term.limit' : null;
      },
    });
    const fixture = mount();
    find(fixture, 'harness-right-panel-card-test.term')!.click();
    await settle(fixture);
    find(fixture, 'harness-right-panel-add')!.click();
    await settle(fixture);
    const card = () =>
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="harness-right-panel-card-test.term"]')!;
    expect(card().getAttribute('aria-disabled')).toBe('true');
    expect(card().textContent).toContain('term.limit');
    expect(seen.at(-1)).toMatchObject({ sessionId: 's1', workspaceId: 'w1' });
    expect(seen.at(-1)!.open).toHaveLength(1);

    TestBed.inject(DcfHarnessSidePanelStateService).patch('s2', { open: true });
    activeSessionId.set('s2');
    await settle(fixture);
    expect(card().getAttribute('aria-disabled')).toBeNull();
    expect(seen.at(-1)).toMatchObject({ open: [], sessionId: 's2', workspaceId: 'w1' });
    fixture.destroy();
  });

  it('shows again what the server holds, asked once per session', async () => {
    const asked: string[] = [];
    register({
      restore: async ({ sessionId }) => {
        asked.push(sessionId!);
        return [{ instance: { key: `kept-${sessionId}`, title: `kept-${sessionId}` } }];
      },
    });
    const fixture = mount();
    await settle(fixture);
    expect(titles(fixture)).toContain('kept-s1');
    activeSessionId.set('s2');
    await settle(fixture);
    activeSessionId.set('s1');
    await settle(fixture);
    expect(asked).toEqual(['s1', 's2']);
    fixture.destroy();
  });

  it('fills the folder of a tab made while the workspaces were still loading', async () => {
    register();
    const fixture = mount();
    requestRightPanelEntry('test.term');
    await settle(fixture);
    activeWorkspace.set({ path: '/repo' });
    await settle(fixture);
    expect(find(fixture, 'term')!.textContent).toContain('|/repo');
    activeWorkspace.set({ path: '/other' });
    await settle(fixture);
    expect(find(fixture, 'term')!.textContent).toContain('|/repo');
    fixture.destroy();
  });

  it('a tab of a page with no workspace keeps its folder when another page is on screen', async () => {
    @Component({
      standalone: true,
      template: `<div data-testid="folder-tab">{{ workspaceId() ?? 'none' }}|{{ workspacePath() }}</div>`,
    })
    class TestFolderComponent {
      readonly workspaceId = input<string>();
      readonly workspacePath = input<string>();
    }
    register({ component: TestFolderComponent, hostInputs: ['workspaceId', 'workspacePath'], newInstance: undefined });
    const fixture = mount();
    const dispose = registerRightPanelPage({
      sessionId: () => 'p1',
      workspaceId: () => null,
      workspacePath: () => '/project',
    });
    disposers.push(dispose);
    await settle(fixture);
    requestRightPanelEntry('test.term');
    await settle(fixture);
    expect(find(fixture, 'folder-tab')!.textContent).toBe('none|/project');
    activeWorkspace.set({ path: '/repo' });
    dispose();
    await settle(fixture);
    expect(find(fixture, 'folder-tab')!.textContent).toBe('none|/project');
    fixture.destroy();
  });
});

describe('opening, closing and reopening tabs', () => {
  afterEach(() => {
    for (const dispose of disposers.splice(0)) dispose();
    disposePage?.();
    disposePage = undefined;
    setRightPanelGuests('test.term', []);
    TestBed.resetTestingModule();
    activeSessionId.set('s1');
    sessions.set([{ sessionId: 's1' }, { sessionId: 's2' }]);
    closed.length = 0;
    sequence = 0;
  });

  const store = () => TestBed.inject(DcfHarnessSidePanelStateService);

  it('opens an empty conversation only when the setting says so', async () => {
    register();
    activeWorkspaceId.set('w1');
    activeSessionId.set(null as unknown as string);
    const fixture = mount(false);
    await settle(fixture);
    expect(titles(fixture)).toEqual([]);
    expect(store().isOpen('draft:w1')).toBe(false);

    store().settings.set({ ...store().settings(), openInNewConversation: true });
    activeWorkspaceId.set('w2');
    await settle(fixture);
    expect(titles(fixture)).toEqual(['harness.workspace.rightPanel.newTab']);
    expect(store().isOpen('draft:w2')).toBe(true);

    activeSessionId.set('s9');
    await settle(fixture);
    expect(titles(fixture)).toEqual(['harness.workspace.rightPanel.newTab']);
    expect(store().isOpen('s9')).toBe(true);

    activeSessionId.set(null as unknown as string);
    activeWorkspaceId.set('w3');
    await settle(fixture);
    expect(titles(fixture)).toEqual(['harness.workspace.rightPanel.newTab']);
    find(fixture, 'harness-right-panel-tab-close')!.click();
    await settle(fixture);
    expect(titles(fixture)).toEqual([]);
    expect(store().isOpen('draft:w3')).toBe(false);

    store().settings.set({ ...store().settings(), openInNewConversation: false });
    activeWorkspaceId.set('w4');
    await settle(fixture);
    expect(titles(fixture)).toEqual([]);
    expect(store().isOpen('draft:w4')).toBe(false);
    store().settings.set({ ...store().settings(), openInNewConversation: true });
    await settle(fixture);
    expect(titles(fixture)).toEqual(['harness.workspace.rightPanel.newTab']);
    expect(store().isOpen('draft:w4')).toBe(true);

    activeWorkspaceId.set('w1');
    activeSessionId.set('s7');
    sessions.set([{ sessionId: 's1' }, { sessionId: 's2' }, { sessionId: 's7' }]);
    await settle(fixture);
    expect(titles(fixture)).toEqual([]);
    expect(store().isOpen('s7')).toBe(false);

    activeWorkspaceId.set(null as unknown as string);
    activeSessionId.set(null as unknown as string);
    await settle(fixture);
    expect(titles(fixture)).toEqual([]);
    expect(store().isOpen('draft:')).toBe(false);
    fixture.destroy();
  });

  it('keeps the panel open without its last tab only when the setting says so', async () => {
    register();
    activeWorkspaceId.set('w1');
    activeSessionId.set('s1');
    const fixture = mount();
    requestRightPanelEntry('test.term');
    await settle(fixture);
    find(fixture, 'harness-right-panel-tab-close')!.click();
    await settle(fixture);
    expect(titles(fixture)).toEqual([]);
    expect(store().isOpen('s1')).toBe(false);

    store().settings.set({ ...store().settings(), closeWithLastTab: false });
    store().patch('s1', { open: true });
    requestRightPanelEntry('test.term', undefined, { key: 'a', title: 'a' });
    await settle(fixture);
    find(fixture, 'harness-right-panel-tab-close')!.click();
    await settle(fixture);
    expect(titles(fixture)).toEqual(['harness.workspace.rightPanel.newTab']);
    expect(store().isOpen('s1')).toBe(true);

    activeSessionId.set('s2');
    await settle(fixture);
    setRightPanelGuests('test.term', [{ key: 'g', title: 'guest', sessionId: 's2' }]);
    await settle(fixture);
    expect(titles(fixture)).toEqual(['guest']);
    find(fixture, 'harness-right-panel-tab-close')!.click();
    await settle(fixture);
    expect(titles(fixture)).toEqual(['harness.workspace.rightPanel.newTab']);
    expect(store().isOpen('s2')).toBe(true);

    setRightPanelGuests('test.term', []);
    activeSessionId.set('s1');
    await settle(fixture);
    store().patch('s1', { open: false });
    requestRightPanelEntry('test.term', undefined, { key: 'h', title: 'h' });
    await settle(fixture);
    activeSessionId.set('s2');
    await settle(fixture);
    updateRightPanelTabs({ id: 'test.term', map: (key) => (key === 'h' ? null : undefined) });
    await settle(fixture);
    expect(store().isOpen('s1')).toBe(false);
    expect(store().tabs().filter((tab) => tab.context?.key === 's1')).toEqual([]);

    const closeTab = (title: string) => {
      const button = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
          '[data-testid="harness-right-panel-tab"]'
        )
      ).find((candidate) => candidate.textContent?.trim() === title)!;
      (button.nextElementSibling as HTMLButtonElement).click();
    };

    // Off, only the server had opened the panel: the server ends its tab, one "New tab" stays.
    activeSessionId.set('s3');
    await settle(fixture);
    setRightPanelGuests('test.term', [{ key: 'g3', title: 'guest3', sessionId: 's3' }]);
    await settle(fixture);
    expect(titles(fixture)).toEqual(['guest3']);
    setRightPanelGuests('test.term', []);
    await settle(fixture);
    expect(titles(fixture)).toEqual(['harness.workspace.rightPanel.newTab']);
    expect(store().isOpen('s3')).toBe(true);

    // Off, the person opened the panel and closed its "New tab": the server ends the last tab, one "New tab" stays.
    activeSessionId.set('s4');
    await settle(fixture);
    store().patch('s4', { open: true });
    await settle(fixture);
    setRightPanelGuests('test.term', [{ key: 'g4', title: 'guest4', sessionId: 's4' }]);
    await settle(fixture);
    closeTab('harness.workspace.rightPanel.newTab');
    await settle(fixture);
    expect(titles(fixture)).toEqual(['guest4']);
    setRightPanelGuests('test.term', []);
    await settle(fixture);
    expect(titles(fixture)).toEqual(['harness.workspace.rightPanel.newTab']);
    expect(store().isOpen('s4')).toBe(true);

    // Default options: a panel the person had open closes when the server ends its last tab.
    store().settings.set({ ...store().settings(), closeWithLastTab: true });
    activeSessionId.set('s5');
    await settle(fixture);
    store().patch('s5', { open: true });
    await settle(fixture);
    setRightPanelGuests('test.term', [{ key: 'g5', title: 'guest5', sessionId: 's5' }]);
    await settle(fixture);
    closeTab('harness.workspace.rightPanel.newTab');
    await settle(fixture);
    expect(titles(fixture)).toEqual(['guest5']);
    setRightPanelGuests('test.term', []);
    await settle(fixture);
    expect(titles(fixture)).toEqual([]);
    expect(store().isOpen('s5')).toBe(false);
    expect(store().state('s5')?.open).toBeUndefined();

    // Default options, only the server had opened the panel: it closes, and the next guest opens it again.
    activeSessionId.set('s6');
    await settle(fixture);
    setRightPanelGuests('test.term', [{ key: 'g6', title: 'guest6', sessionId: 's6' }]);
    await settle(fixture);
    expect(titles(fixture)).toEqual(['guest6']);
    setRightPanelGuests('test.term', []);
    await settle(fixture);
    expect(titles(fixture)).toEqual([]);
    expect(store().state('s6')).toBeUndefined();
    setRightPanelGuests('test.term', [{ key: 'g6b', title: 'guest6b', sessionId: 's6' }]);
    await settle(fixture);
    expect(titles(fixture)).toEqual(['guest6b']);
    setRightPanelGuests('test.term', []);
    await settle(fixture);

    // P10, default options: one list drops g and brings h; the panel stays open with h.
    activeSessionId.set('s7');
    await settle(fixture);
    store().patch('s7', { open: true });
    await settle(fixture);
    setRightPanelGuests('test.term', [{ key: 'g7', title: 'guest7', sessionId: 's7' }]);
    await settle(fixture);
    closeTab('harness.workspace.rightPanel.newTab');
    await settle(fixture);
    setRightPanelGuests('test.term', [{ key: 'h7', title: 'guest7b', sessionId: 's7' }]);
    await settle(fixture);
    expect(titles(fixture)).toEqual(['guest7b']);
    expect(store().isOpen('s7')).toBe(true);
    expect(store().state('s7')?.open).toBe(true);
    setRightPanelGuests('test.term', []);
    await settle(fixture);

    // P10, setting off: one list drops g and brings h; no "New tab" is left beside h.
    store().settings.set({ ...store().settings(), closeWithLastTab: false });
    activeSessionId.set('s8');
    await settle(fixture);
    store().patch('s8', { open: true });
    await settle(fixture);
    setRightPanelGuests('test.term', [{ key: 'g8', title: 'guest8', sessionId: 's8' }]);
    await settle(fixture);
    closeTab('harness.workspace.rightPanel.newTab');
    await settle(fixture);
    setRightPanelGuests('test.term', [{ key: 'h8', title: 'guest8b', sessionId: 's8' }]);
    await settle(fixture);
    expect(titles(fixture)).toEqual(['guest8b']);
    expect(store().isOpen('s8')).toBe(true);
    setRightPanelGuests('test.term', []);
    await settle(fixture);

    // P9, default options: the list becomes empty, the panel closes and forgets the open state; a later h opens it.
    store().settings.set({ ...store().settings(), closeWithLastTab: true });
    activeSessionId.set('s9');
    await settle(fixture);
    store().patch('s9', { open: true });
    await settle(fixture);
    setRightPanelGuests('test.term', [{ key: 'g9', title: 'guest9', sessionId: 's9' }]);
    await settle(fixture);
    closeTab('harness.workspace.rightPanel.newTab');
    await settle(fixture);
    setRightPanelGuests('test.term', []);
    await settle(fixture);
    expect(titles(fixture)).toEqual([]);
    expect(store().isOpen('s9')).toBe(false);
    expect(store().state('s9')?.open).toBeUndefined();
    setRightPanelGuests('test.term', [{ key: 'h9', title: 'guest9b', sessionId: 's9' }]);
    await settle(fixture);
    expect(titles(fixture)).toEqual(['guest9b']);
    expect(store().isOpen('s9')).toBe(true);
    setRightPanelGuests('test.term', []);
    await settle(fixture);

    // P9, setting off: the empty list keeps the panel on "New tab"; a later h joins it.
    store().settings.set({ ...store().settings(), closeWithLastTab: false });
    activeSessionId.set('s10');
    await settle(fixture);
    store().patch('s10', { open: true });
    await settle(fixture);
    setRightPanelGuests('test.term', [{ key: 'g10', title: 'guest10', sessionId: 's10' }]);
    await settle(fixture);
    closeTab('harness.workspace.rightPanel.newTab');
    await settle(fixture);
    setRightPanelGuests('test.term', []);
    await settle(fixture);
    expect(titles(fixture)).toEqual(['harness.workspace.rightPanel.newTab']);
    expect(store().isOpen('s10')).toBe(true);
    setRightPanelGuests('test.term', [{ key: 'h10', title: 'guest10b', sessionId: 's10' }]);
    await settle(fixture);
    expect(titles(fixture)).toEqual(['guest10b', 'harness.workspace.rightPanel.newTab']);
    expect(store().isOpen('s10')).toBe(true);
    setRightPanelGuests('test.term', []);
    fixture.destroy();
  });

  it('closes the panel with its last tab and offers the closed one again, only in its session', async () => {
    register();
    const fixture = mount();
    requestRightPanelEntry('test.term');
    await settle(fixture);
    find(fixture, 'harness-right-panel-tab-close')!.click();
    await settle(fixture);
    expect(titles(fixture)).toEqual([]);
    expect(store().isOpen('s1')).toBe(false);

    // An empty panel the person opens shows one "New tab", with the recently closed list.
    store().patch('s1', { open: true });
    await settle(fixture);
    expect(titles(fixture)).toHaveLength(1);
    activeSessionId.set('s2');
    await settle(fixture);
    expect(find(fixture, 'harness-right-panel-reopen')).toBeNull();
    expect(store().isOpen('s2')).toBe(false);
    activeSessionId.set('s1');
    await settle(fixture);
    find(fixture, 'harness-right-panel-reopen')!.click();
    await settle(fixture);
    expect(titles(fixture)).toEqual(['t2']);
    expect(find(fixture, 'harness-right-panel-reopen')).toBeNull();
    fixture.destroy();
  });

  it('removes only the chosen tab, in its own session, when the answer to a close comes late', async () => {
    let answer!: (yes: boolean) => void;
    @Component({ standalone: true, template: '' })
    class TestSlowComponent {
      canClose(): Promise<boolean> {
        return new Promise((resolve) => (answer = resolve));
      }
    }
    register({ component: TestSlowComponent, hostInputs: [] });
    const fixture = mount();
    requestRightPanelEntry('test.term');
    await settle(fixture);
    find(fixture, 'harness-right-panel-tab-close')!.click();
    activeSessionId.set('s2');
    await settle(fixture);
    store().patch('s2', { open: true });
    await settle(fixture);
    const other = titles(fixture);
    answer(true);
    await settle(fixture);
    expect(titles(fixture)).toEqual(other);
    expect(store().tabs().filter((tab) => tab.context?.key === 's1')).toEqual([]);
    expect(store().isOpen('s1')).toBe(false);
    expect(store().isOpen('s2')).toBe(true);
    fixture.destroy();
  });

  it('keeps an untouched "New tab" of the draft out of the session of the first message', async () => {
    register();
    sessions.set([]);
    activeSessionId.set(null as unknown as string);
    const fixture = mount();
    await settle(fixture);
    requestRightPanelEntry('test.term');
    await settle(fixture);
    find(fixture, 'harness-right-panel-add')!.click();
    await settle(fixture);
    activeSessionId.set('s9');
    await settle(fixture);
    expect(titles(fixture)).toEqual(['t1']);
    expect(store().isOpen('s9')).toBe(true);
    fixture.destroy();
  });

  it('Close of the menu closes the tab right clicked, not the one on screen', async () => {
    register();
    const fixture = mount();
    for (const key of ['a', 'b']) {
      requestRightPanelEntry('test.term', undefined, { key, title: key });
      await settle(fixture);
    }
    expect(titles(fixture)).toEqual(['a', 'b']);
    await rightClick(fixture, 'a', 'close');
    expect(titles(fixture)).toEqual(['b']);
    fixture.destroy();
  });
});

describe('closing several tabs and changes that answer late', () => {
  afterEach(() => {
    for (const dispose of disposers.splice(0)) dispose();
    disposePage?.();
    disposePage = undefined;
    TestBed.resetTestingModule();
    activeWorkspaceId.set('w1');
    activeSessionId.set('s1');
    closed.length = 0;
    sequence = 0;
  });

  const store = () => TestBed.inject(DcfHarnessSidePanelStateService);

  it('asks every tab of Close all, and remembers each with its own reopen data', async () => {
    const asked: string[] = [];
    @Component({ standalone: true, template: '' })
    class TestAskComponent {
      readonly instanceKey = input<string>();
      async canClose(): Promise<boolean> {
        asked.push(this.instanceKey()!);
        return true;
      }
      reopenData(): Record<string, unknown> {
        return { from: this.instanceKey() };
      }
    }
    register({ component: TestAskComponent, hostInputs: ['instanceKey'] });
    const fixture = mount();
    for (const key of ['a', 'b', 'c']) {
      requestRightPanelEntry('test.term', undefined, { key, title: key });
      await settle(fixture);
    }
    await rightClick(fixture, 'b', 'all');
    expect(asked).toEqual(['a', 'b', 'c']);
    expect(store().closedTabs()['s1'].map((tab) => [tab.instance!.key, tab.data?.['from']])).toEqual([
      ['c', 'c'],
      ['b', 'b'],
      ['a', 'a'],
    ]);
    fixture.destroy();
  });

  it('renames in the workspace of the action only, the open tab and the recently closed one', async () => {
    register();
    const fixture = mount();
    for (const key of ['a', 'b']) {
      requestRightPanelEntry('test.term', undefined, { key, title: key });
      await settle(fixture);
    }
    find(fixture, 'harness-right-panel-tab-close')!.click();
    await settle(fixture);
    activeWorkspaceId.set('w2');
    activeSessionId.set('s2');
    await settle(fixture);
    updateRightPanelTabs({
      id: 'test.term',
      workspaceId: 'w1',
      map: (key) => ({ instance: { key: `new-${key}`, title: `new-${key}` } }),
    });
    await settle(fixture);
    expect(store().tabs().filter((tab) => tab.instance).map((tab) => tab.instance!.key)).toEqual(['new-b']);
    expect(store().closedTabs()['s1'].map((tab) => tab.instance!.key)).toEqual(['new-a']);
    fixture.destroy();
  });
});

describe('the page and the workspace', () => {
  beforeEach(() => {
    activeWorkspaceId.set('w1');
    activeSessionId.set('s1');
    activeWorkspace.set(null);
    sessions.set([{ sessionId: 's1' }, { sessionId: 's2' }]);
  });

  afterEach(() => {
    for (const dispose of disposers.splice(0)) dispose();
    disposePage?.();
    disposePage = undefined;
    setRightPanelGuests('test.term', []);
    TestBed.resetTestingModule();
    activeWorkspaceId.set('w1');
    activeSessionId.set('s1');
    activeWorkspace.set(null);
    sessions.set([{ sessionId: 's1' }, { sessionId: 's2' }]);
    closed.length = 0;
    sequence = 0;
  });

  const store = () => TestBed.inject(DcfHarnessSidePanelStateService);

  it('gives a tab the folder of its own session', async () => {
    register();
    activeWorkspaceId.set(null as unknown as string);
    activeSessionId.set('p1');
    const fixture = mount();
    requestRightPanelEntry('test.term');
    await settle(fixture);
    expect(find(fixture, 'term')!.textContent).toContain('t1|');
    activeWorkspace.set({ path: '/b' });
    activeSessionId.set('p2');
    await settle(fixture);
    expect(store().tabs().find((tab) => tab.instance)!.context!.workspacePath).toBe('');
    activeWorkspace.set({ path: '/a' });
    await settle(fixture);
    activeSessionId.set('p1');
    await settle(fixture);
    expect(find(fixture, 'term')!.textContent).toContain('t1|/a');
    activeWorkspace.set({ path: '/b' });
    activeSessionId.set('p2');
    await settle(fixture);
    expect(store().tabs().find((tab) => tab.instance)!.context!.workspacePath).toBe('/a');
    fixture.destroy();
  });

  it('a guest of a session that is not on screen waits for it', async () => {
    @Component({ standalone: true, template: `<div data-testid="guest-tab">{{ workspaceId() }}|{{ workspacePath() }}</div>` })
    class TestGuestComponent {
      readonly workspaceId = input<string>();
      readonly workspacePath = input<string>();
    }
    register({ component: TestGuestComponent, hostInputs: ['workspaceId', 'workspacePath'], newInstance: undefined });
    activeWorkspaceId.set('w1');
    activeWorkspace.set({ path: '/one' });
    activeSessionId.set('s1');
    const fixture = mount();
    setRightPanelGuests('test.term', [{ key: 'g', title: 'guest', sessionId: 's2' }]);
    await settle(fixture);
    expect(store().tabs().filter((tab) => tab.guest)).toHaveLength(0);
    activeWorkspaceId.set('w2');
    activeWorkspace.set({ path: '/two' });
    activeSessionId.set('s2');
    await settle(fixture);
    expect(titles(fixture)).toEqual(['guest']);
    expect(find(fixture, 'guest-tab')!.textContent).toBe('w2|/two');
    fixture.destroy();
  });

  it('renames the recently closed tabs of its own page only', async () => {
    register();
    activeWorkspaceId.set(null as unknown as string);
    activeSessionId.set('p1');
    const fixture = mount();
    requestRightPanelEntry('test.term', undefined, { key: 'a', title: 'a' });
    await settle(fixture);
    find(fixture, 'harness-right-panel-tab-close')!.click();
    await settle(fixture);
    activeSessionId.set('p2');
    await settle(fixture);
    requestRightPanelEntry('test.term', undefined, { key: 'b', title: 'b' });
    await settle(fixture);
    find(fixture, 'harness-right-panel-tab-close')!.click();
    await settle(fixture);
    const dispose = registerRightPanelPage({
      sessionId: () => 'q1',
      workspaceId: () => null,
      workspacePath: () => '',
    });
    disposers.push(dispose);
    await settle(fixture);
    requestRightPanelEntry('test.term', undefined, { key: 'a', title: 'a' });
    await settle(fixture);
    find(fixture, 'harness-right-panel-tab-close')!.click();
    await settle(fixture);
    const keys = (key: string) => (store().closedTabs()[key] ?? []).map((tab) => tab.instance!.key);
    expect(keys('p1')).toEqual(['a']);
    expect(keys('p2')).toEqual(['b']);
    expect(keys('q1')).toEqual(['a']);
    updateRightPanelTabs({ id: 'test.term', map: (key) => ({ instance: { key: `new-${key}`, title: `new-${key}` } }) });
    await settle(fixture);
    expect(keys('p1')).toEqual(['a']);
    expect(keys('p2')).toEqual(['b']);
    expect(keys('q1')).toEqual(['new-a']);
    dispose();
    await settle(fixture);
    updateRightPanelTabs({ id: 'test.term', map: (key) => ({ instance: { key: `new-${key}`, title: `new-${key}` } }) });
    await settle(fixture);
    expect(keys('p1')).toEqual(['new-a']);
    expect(keys('p2')).toEqual(['new-b']);
    expect(keys('q1')).toEqual(['new-a']);
    fixture.destroy();
  });

  it('keeps the tabs of a workspace when the session stays and the workspace changes', async () => {
    register();
    activeSessionId.set(null as unknown as string);
    activeWorkspaceId.set('w2');
    const fixture = mount();
    for (let index = 3; index <= PANEL_WORKSPACES_MAX; index += 1) {
      activeWorkspaceId.set(`w${index}`);
      await settle(fixture);
    }
    activeWorkspaceId.set('w1');
    await settle(fixture);
    activeSessionId.set('s1');
    await settle(fixture);
    activeWorkspaceId.set('w2');
    await settle(fixture);
    requestRightPanelEntry('test.term', undefined, { key: 'k', title: 'k' });
    await settle(fixture);
    activeSessionId.set(null as unknown as string);
    activeWorkspaceId.set(`w${PANEL_WORKSPACES_MAX + 1}`);
    await settle(fixture);
    activeSessionId.set('s1');
    activeWorkspaceId.set('w2');
    await settle(fixture);
    expect(titles(fixture)).toEqual(['k']);
    fixture.destroy();
  });

  it('fills the folder of a tab with no workspace only while its own page is on screen', async () => {
    register();
    activeWorkspaceId.set(null as unknown as string);
    const fixture = mount();
    requestRightPanelEntry('test.term');
    await settle(fixture);
    expect(find(fixture, 'term')!.textContent).toContain('t1|');
    const dispose = registerRightPanelPage({
      sessionId: () => 'p2',
      workspaceId: () => null,
      workspacePath: () => '/other',
    });
    disposers.push(dispose);
    await settle(fixture);
    expect(find(fixture, 'term')!.textContent).toBe('t1|');
    fixture.destroy();
  });

  it('keeps the tabs of a page with no workspace out of the updates and leave question of another page', async () => {
    const asked: string[] = [];
    @Component({ standalone: true, template: '' })
    class TestLeaveComponent {
      readonly instanceKey = input<string>();
      confirmClose(): boolean {
        asked.push(this.instanceKey()!);
        return true;
      }
    }
    register({ component: TestLeaveComponent, hostInputs: ['instanceKey'] });
    activeWorkspaceId.set(null as unknown as string);
    const fixture = mount();
    requestRightPanelEntry('test.term', undefined, { key: 'a', title: 'a' });
    await settle(fixture);
    const dispose = registerRightPanelPage({
      sessionId: () => 'p2',
      workspaceId: () => null,
      workspacePath: () => '/other',
    });
    disposers.push(dispose);
    await settle(fixture);
    requestRightPanelEntry('test.term', undefined, { key: 'b', title: 'b' });
    await settle(fixture);
    expect(await mayLeaveRightPanelWorkspace()).toBe(true);
    expect(asked).toEqual(['b']);
    updateRightPanelTabs({
      id: 'test.term',
      map: (key) => ({ instance: { key: `new-${key}`, title: `new-${key}` } }),
    });
    await settle(fixture);
    expect(store().tabs().filter((tab) => tab.instance).map((tab) => tab.instance!.key)).toEqual(['a', 'new-b']);
    fixture.destroy();
  });

  it('asks and renames every tab of one page with no workspace across its sessions', async () => {
    const asked: string[] = [];
    @Component({ standalone: true, template: '' })
    class TestLeaveComponent {
      readonly instanceKey = input<string>();
      confirmClose(): boolean {
        asked.push(this.instanceKey()!);
        return true;
      }
    }
    register({ component: TestLeaveComponent, hostInputs: ['instanceKey'] });
    activeWorkspaceId.set(null as unknown as string);
    activeSessionId.set('p1');
    const fixture = mount();
    requestRightPanelEntry('test.term', undefined, { key: 'a', title: 'a' });
    await settle(fixture);
    activeSessionId.set('p2');
    await settle(fixture);
    requestRightPanelEntry('test.term', undefined, { key: 'b', title: 'b' });
    await settle(fixture);
    expect(await mayLeaveRightPanelWorkspace()).toBe(true);
    expect(asked).toEqual(['a', 'b']);
    updateRightPanelTabs({
      id: 'test.term',
      map: (key) => ({ instance: { key: `new-${key}`, title: `new-${key}` } }),
    });
    await settle(fixture);
    expect(store().tabs().filter((tab) => tab.instance).map((tab) => tab.instance!.key)).toEqual(['new-a', 'new-b']);
    fixture.destroy();
  });

  it('keeps the tabs of two pages with no workspace apart when they share a session', async () => {
    const asked: string[] = [];
    @Component({ standalone: true, template: '' })
    class TestLeaveComponent {
      readonly instanceKey = input<string>();
      confirmClose(): boolean {
        asked.push(this.instanceKey()!);
        return true;
      }
    }
    register({ component: TestLeaveComponent, hostInputs: ['instanceKey'] });
    activeWorkspaceId.set(null as unknown as string);
    const fixture = mount();
    requestRightPanelEntry('test.term', undefined, { key: 'a', title: 'a' });
    await settle(fixture);
    const dispose = registerRightPanelPage({
      sessionId: () => 's1',
      workspaceId: () => null,
      workspacePath: () => '/other',
    });
    disposers.push(dispose);
    await settle(fixture);
    requestRightPanelEntry('test.term', undefined, { key: 'b', title: 'b' });
    await settle(fixture);
    expect(await mayLeaveRightPanelWorkspace()).toBe(true);
    expect(asked).toEqual(['b']);
    updateRightPanelTabs({
      id: 'test.term',
      map: (key) => ({ instance: { key: `new-${key}`, title: `new-${key}` } }),
    });
    await settle(fixture);
    expect(store().tabs().filter((tab) => tab.instance).map((tab) => tab.instance!.key)).toEqual(['a', 'new-b']);
    fixture.destroy();
  });
});
