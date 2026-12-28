import { Component, input, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TranslateService, provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HARNESS_UI_API_BASE, HarnessPreferencesService, setActivePlugins } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessSidePanelStateService } from '../../services/state.service';
import { DcfHarnessSidePanelTabsComponent } from './tabs.component';
import {
  acknowledgeRightPanelRequest,
  mayLeaveRightPanelWorkspace,
  pendingRightPanelRequest,
  registerRightPanelEntry,
  registerRightPanelPage,
  requestRightPanelEntry,
  updateRightPanelTabs,
} from '../../registry';
import type { RightPanelEntry } from '../../registry';

const SKILL_SOURCE_ID = 'skill.source';
const WORKSPACE_INPUTS_ID = 'test.workspace-inputs';
const FILES_PANEL_ID = 'files.panel';

const activeWorkspaceId = signal<string | null>(null);
const activeSessionId = signal<string | null>(null);
const sessions = signal<Array<{ sessionId: string }>>([]);
const activeWorkspace = signal<{ workspaceId: string; title: string; path: string } | null>(null);
const workspacePreferences = signal({ defaultEditor: '' });

@Component({
  standalone: true,
  selector: 'ngx-test-skill-preview',
  template: `<div data-testid="test-skill-preview">{{ name() }}</div>`,
})
class TestSkillPreviewComponent {
  readonly name = input('');
}

@Component({
  standalone: true,
  selector: 'ngx-test-workspace-inputs',
  template: `<div data-testid="test-workspace-inputs">{{ workspaceId() }}|{{ workspacePath() }}|{{ defaultEditor() }}</div>`,
})
class TestWorkspaceInputsComponent {
  readonly workspaceId = input<string | null>(null);
  readonly workspacePath = input<string | null>(null);
  readonly defaultEditor = input<string | null>(null);
  readonly sessionId = input<string | null>(null);
  readonly apiBaseUrl = input<string | null>(null);
}

@Component({
  standalone: true,
  selector: 'ngx-test-shortcut-preview',
  template: `<div data-testid="test-shortcut-preview">{{ focusRequest() }}</div>`,
})
class TestShortcutPreviewComponent {
  readonly focusRequest = input<number | null>(null);
}

function entry(): RightPanelEntry {
  return {
    id: SKILL_SOURCE_ID,
    labelKey: 'test.skillSource.label',
    descriptionKey: 'test.skillSource.description',
    icon: 'sparkles',
    order: 40,
    registrant: 'test',
    component: TestSkillPreviewComponent,
    showInLauncher: false,
  };
}

let disposeEntry: (() => void) | undefined;
let disposeExtraEntries: Array<() => void> = [];
let disposePage: (() => void) | undefined;

function configure(): void {
  TestBed.configureTestingModule({
    imports: [DcfHarnessSidePanelTabsComponent],
    providers: [
      provideTranslateService(),
      {
        provide: HarnessPreferencesService,
        useValue: { workspace: workspacePreferences },
      },
      { provide: HARNESS_UI_API_BASE, useValue: 'http://127.0.0.1:9' },
    ],
  });
  disposePage ??= registerRightPanelPage({
    sessionId: activeSessionId,
    workspaceId: activeWorkspaceId,
    workspacePath: () => activeWorkspace()?.path,
    hasSession: (id) => sessions().some((session) => session.sessionId === id),
  });
}

function mount(): ComponentFixture<DcfHarnessSidePanelTabsComponent> {
  const fixture = TestBed.createComponent(DcfHarnessSidePanelTabsComponent);
  fixture.detectChanges();
  openPanel();
  fixture.detectChanges();
  return fixture;
}

/** The person opens the panel of the session on screen, as the shell records it. */
function openPanel(): void {
  const store = TestBed.inject(DcfHarnessSidePanelStateService);
  store.patch(store.key(), { open: true });
  TestBed.tick();
}

function element(fixture: ComponentFixture<DcfHarnessSidePanelTabsComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function previewName(fixture: ComponentFixture<DcfHarnessSidePanelTabsComponent>): string | null {
  return (
    element(fixture).querySelector('[data-testid="test-skill-preview"]')?.textContent?.trim() ?? null
  );
}

describe('DcfHarnessSidePanelTabsComponent external requests', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    sessionStorage.clear();
    requestRightPanelEntry('skill.source', undefined);
    const stale = pendingRightPanelRequest();
    if (stale) acknowledgeRightPanelRequest(stale.token);
    disposeEntry = registerRightPanelEntry(entry());
  });

  afterEach(() => {
    const stale = pendingRightPanelRequest();
    if (stale) acknowledgeRightPanelRequest(stale.token);
    disposeEntry?.();
    disposeEntry = undefined;
    for (const dispose of disposeExtraEntries) dispose();
    disposeExtraEntries = [];
    activeWorkspaceId.set(null);
    activeSessionId.set(null);
    sessions.set([]);
    activeWorkspace.set(null);
    workspacePreferences.set({ defaultEditor: '' });
    disposePage?.();
    disposePage = undefined;
    TestBed.resetTestingModule();
  });

  it('[C85] opens one tab per instance, restores them and lists them in their workspace only', async () => {
    configure();
    activeWorkspaceId.set('w1');
    activeWorkspace.set({ workspaceId: 'w1', title: 'one', path: '/one' });
    const tabs = (fixture: ComponentFixture<DcfHarnessSidePanelTabsComponent>): string[] =>
      Array.from(element(fixture).querySelectorAll('[data-testid="harness-right-panel-tab"]')).map(
        (tab) => tab.textContent?.trim() ?? ''
      );
    const open = async (fixture: ComponentFixture<DcfHarnessSidePanelTabsComponent>, key: string) => {
      requestRightPanelEntry(SKILL_SOURCE_ID, { name: key }, { key, title: key });
      TestBed.tick();
      fixture.detectChanges();
    };
    Element.prototype.scrollIntoView ??= () => undefined;
    const fixture = mount();
    await open(fixture, 'a.ts');
    await open(fixture, 'b.ts');
    await open(fixture, 'a.ts');
    expect(tabs(fixture)).toEqual(['a.ts', 'b.ts']);
    activeWorkspaceId.set('w2');
    fixture.detectChanges();
    expect(tabs(fixture)).not.toContain('a.ts');
    fixture.destroy();

    activeWorkspaceId.set('w1');
    const restored = mount();
    // The restored tabs alone: no extra "New tab" after a reload.
    expect(tabs(restored)).toEqual(['a.ts', 'b.ts']);
    expect(element(restored).querySelector('[data-testid="harness-right-panel-launcher"]:not([hidden])')).toBeNull();
    element(restored)
      .querySelector<HTMLButtonElement>('[data-testid="harness-right-panel-tab-close"][aria-label*="a.ts"], [data-testid="harness-right-panel-tab-close"]')
      ?.click();
    restored.detectChanges();
    expect(tabs(restored).length).toBeGreaterThan(0);
    restored.destroy();
  });

  it('lists file tabs before panel tabs, each with its own icon', () => {
    disposeExtraEntries.push(registerRightPanelEntry({ ...entry(), id: 'test.panel', labelKey: 'test.panel' }));
    Element.prototype.scrollIntoView ??= () => undefined;
    configure();
    const fixture = mount();
    requestRightPanelEntry('test.panel');
    TestBed.tick();
    requestRightPanelEntry(SKILL_SOURCE_ID, {}, { key: 'a.ts', title: 'a.ts', icon: 'file-code', iconClass: 'text-blue-600' });
    TestBed.tick();
    fixture.detectChanges();
    const tabs = Array.from(element(fixture).querySelectorAll('[data-testid="harness-right-panel-tab"]'));
    expect(tabs.map((tab) => tab.textContent?.trim())).toEqual(['a.ts', 'test.panel']);
    expect(tabs[0].querySelector('ngx-decaf-icon.text-blue-600')).not.toBeNull();
    fixture.destroy();
  });

  it('gives a tab back its saved state after a reload', () => {
    @Component({ standalone: true, template: `<button type="button" (click)="saveState()?.({ path: 'x' })">{{ savedState()?.path }}</button>` })
    class TestStateComponent {
      readonly savedState = input<{ path: string } | undefined>(undefined);
      readonly saveState = input<((state: unknown) => void) | undefined>(undefined);
    }
    disposeExtraEntries.push(
      registerRightPanelEntry({ ...entry(), id: 'test.state', component: TestStateComponent, hostInputs: ['savedState', 'saveState'] })
    );
    Element.prototype.scrollIntoView ??= () => undefined;
    configure();
    const fixture = mount();
    requestRightPanelEntry('test.state');
    TestBed.tick();
    fixture.detectChanges();
    element(fixture).querySelector<HTMLButtonElement>('[role="tabpanel"] button')?.click();
    TestBed.tick();
    fixture.detectChanges();
    fixture.destroy();

    const restored = mount();
    TestBed.tick();
    restored.detectChanges();
    expect(element(restored).querySelector('[role="tabpanel"] button')?.textContent?.trim()).toBe('x');
    restored.destroy();
  });

  it('gives each session its own panel and keeps the panels of a workspace that is left', async () => {
    disposeExtraEntries.push(registerRightPanelEntry({ ...entry(), id: 'test.counted' }));
    Element.prototype.scrollIntoView ??= () => undefined;
    activeWorkspaceId.set('w1');
    sessions.set([{ sessionId: 's1' }, { sessionId: 's2' }]);
    activeSessionId.set('s1');
    configure();
    const fixture = mount();
    const titles = () =>
      Array.from(element(fixture).querySelectorAll('[data-testid="harness-right-panel-tab"] span.truncate')).map(
        (tab) => tab.textContent?.trim()
      );
    const mounted = () => element(fixture).querySelectorAll('[data-testid="test-skill-preview"]').length;
    const settle = async () => {
      for (let turn = 0; turn < 3; turn += 1) {
        TestBed.tick();
        fixture.detectChanges();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      fixture.detectChanges();
    };
    const open = async (key: string) => {
      requestRightPanelEntry('test.counted', { name: key }, { key, title: key });
      await settle();
    };

    await open('a');
    activeSessionId.set('s2');
    await settle();
    expect(titles()).not.toContain('a');
    await open('b');
    expect(titles()).toEqual(['b']);
    // The tab of the hidden session stays mounted.
    expect(mounted()).toBe(2);
    activeSessionId.set('s1');
    await settle();
    expect(titles()).toEqual(['a']);
    activeWorkspaceId.set('w2');
    activeSessionId.set(null);
    await settle();
    // Left, not ended: nothing of it is listed, both tabs stay mounted.
    expect(titles()).not.toContain('a');
    expect(mounted()).toBe(2);
    activeWorkspaceId.set('w1');
    activeSessionId.set('s1');
    await settle();
    expect(titles()).toEqual(['a']);
    fixture.destroy();
  });

  it('asks every mounted tab before the workspace is left', async () => {
    @Component({ standalone: true, template: '' })
    class TestBusyComponent {
      canClose(): boolean {
        return false;
      }
    }
    disposeExtraEntries.push(registerRightPanelEntry({ ...entry(), id: 'test.busy', component: TestBusyComponent }));
    Element.prototype.scrollIntoView ??= () => undefined;
    configure();
    const fixture = mount();
    expect(await mayLeaveRightPanelWorkspace()).toBe(true);
    requestRightPanelEntry('test.busy');
    TestBed.tick();
    fixture.detectChanges();
    expect(await mayLeaveRightPanelWorkspace()).toBe(false);
    fixture.destroy();
  });

  it('discards nothing until every tab agrees, and a deleted file leaves the other sessions too', async () => {
    const discarded: string[] = [];
    @Component({ standalone: true, template: '' })
    class TestEditorComponent {
      readonly name = input('');
      confirmClose(): boolean {
        return this.name() !== 'b';
      }
      discard(): void {
        discarded.push(this.name());
      }
    }
    disposeExtraEntries.push(registerRightPanelEntry({ ...entry(), id: 'test.editor', component: TestEditorComponent }));
    Element.prototype.scrollIntoView ??= () => undefined;
    activeWorkspaceId.set('w1');
    sessions.set([{ sessionId: 's1' }, { sessionId: 's2' }]);
    activeSessionId.set('s1');
    configure();
    const fixture = mount();
    const settle = async () => {
      for (let turn = 0; turn < 3; turn += 1) {
        TestBed.tick();
        fixture.detectChanges();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    };
    for (const key of ['a', 'b']) {
      requestRightPanelEntry('test.editor', { name: key }, { key, title: key });
      await settle();
    }
    expect(await mayLeaveRightPanelWorkspace()).toBe(false);
    expect(discarded).toEqual([]);

    activeSessionId.set('s2');
    await settle();
    updateRightPanelTabs({ id: 'test.editor', map: (key) => (key === 'a' ? null : undefined) });
    await settle();
    const kept = TestBed.inject(DcfHarnessSidePanelStateService).tabs();
    expect(kept.filter((tab) => tab.instance).map((tab) => tab.instance!.key)).toEqual(['b']);
    fixture.destroy();
  });

  it('draws the title component of an entry inside its tab, and the tab without it when it fails', async () => {
    @Component({ selector: 'app-test-title', template: '7' })
    class TitleComponent {}
    configure();
    disposeExtraEntries.push(
      registerRightPanelEntry({ ...entry(), id: 'test.titled', loadTitle: () => Promise.resolve(TitleComponent) }),
      registerRightPanelEntry({ ...entry(), id: 'test.untitled', loadTitle: () => Promise.reject(new Error('lost')) })
    );
    const fixture = mount();
    for (const id of ['test.titled', 'test.untitled']) {
      requestRightPanelEntry(id);
      TestBed.tick();
      await fixture.whenStable();
      fixture.detectChanges();
    }
    const tabs = [...element(fixture).querySelectorAll('[data-testid="harness-right-panel-tab"]')];
    expect(tabs.map((tab) => tab.querySelector('app-test-title')?.textContent)).toEqual(['7', undefined]);
  });

  it('[C87] opens to the side and below in their own panes, with a badge and a saved state', async () => {
    configure();
    disposeExtraEntries.push(
      registerRightPanelEntry({ ...entry(), id: 'test.counted', badge: () => 3 })
    );
    Element.prototype.scrollIntoView ??= () => undefined;
    const fixture = mount();
    const strips = () =>
      Array.from(element(fixture).querySelectorAll('[role="tablist"]')).map((strip) =>
        Array.from(strip.querySelectorAll('[role="tab"] span.truncate')).map((tab) => tab.textContent?.trim())
      );
    const open = (key: string, side?: 'right' | 'down') => {
      requestRightPanelEntry('test.counted', { name: key }, { key, title: key, side });
      TestBed.tick();
      fixture.detectChanges();
    };
    open('a');
    open('b', 'right');
    expect(strips()).toEqual([['a'], ['b']]);
    open('c', 'down');
    open('d', 'down');
    expect(strips()).toEqual([['a'], ['b'], ['c', 'd']]);
    expect(element(fixture).querySelector('[data-testid="harness-right-panel-badge"]')?.textContent?.trim()).toBe('3');
    expect(element(fixture).querySelectorAll('[data-testid="shell-resize-handle"]')).toHaveLength(2);
    updateRightPanelTabs({
      id: 'test.counted',
      map: (key) => (key === 'c' ? null : key === 'd' ? { instance: { key: 'e', title: 'e' } } : undefined),
    });
    TestBed.tick();
    fixture.detectChanges();
    expect(strips()).toEqual([['a'], ['b'], ['e']]);
    fixture.destroy();
  });

  it('opens a file beside the tree and never over a pane below it', async () => {
    configure();
    disposeExtraEntries.push(registerRightPanelEntry(entry()));
    Element.prototype.scrollIntoView ??= () => undefined;
    const fixture = mount();
    const strips = () =>
      Array.from(element(fixture).querySelectorAll('[role="tablist"]')).map((strip) =>
        Array.from(strip.querySelectorAll('[role="tab"] span.truncate')).map((tab) => tab.textContent?.trim())
      );
    const open = (key: string, side?: 'right' | 'down') => {
      requestRightPanelEntry(SKILL_SOURCE_ID, { name: key }, { key, title: key, side });
      TestBed.tick();
      fixture.detectChanges();
    };
    open('tree');
    open('terminal', 'down');
    expect(strips()).toEqual([['tree'], ['terminal']]);
    // The tree pane takes the focus again, as a click on its tab does.
    Array.from(element(fixture).querySelectorAll<HTMLElement>('[role="tab"]'))
      .find((tab) => tab.textContent?.trim() === 'tree')
      ?.click();
    fixture.detectChanges();
    open('a.ts', 'right');
    expect(strips()).toEqual([['tree'], ['a.ts'], ['terminal']]);
    fixture.destroy();
  });

  it('a side request with a minWidth opens beside the tree when the final width is 560 px or more, and stays a tab under it', async () => {
    configure();
    disposeExtraEntries.push(registerRightPanelEntry(entry()));
    Element.prototype.scrollIntoView ??= () => undefined;
    const fixture = mount();
    const store = TestBed.inject(DcfHarnessSidePanelStateService);
    const strips = () =>
      Array.from(element(fixture).querySelectorAll('[role="tablist"]')).map((strip) =>
        Array.from(strip.querySelectorAll('[role="tab"] span.truncate')).map((tab) => tab.textContent?.trim())
      );
    // The browser is still animating the column: the measured width is not the final one the shell gave.
    let measured = 200;
    Object.defineProperty(element(fixture), 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ width: measured } as DOMRect),
    });
    store.panelWidth.set(640);
    requestRightPanelEntry(SKILL_SOURCE_ID, {}, { key: 'tree', title: 'tree' });
    TestBed.tick();
    fixture.detectChanges();
    requestRightPanelEntry(SKILL_SOURCE_ID, { name: 'a' }, { key: 'a.ts', title: 'a.ts', side: 'right', minWidth: 640 });
    TestBed.tick();
    fixture.detectChanges();
    fixture.detectChanges();
    expect(strips()).toEqual([['tree'], ['a.ts']]);

    // The final width is under 560 even though the measured one is far above it.
    measured = 900;
    store.panelWidth.set(500);
    requestRightPanelEntry(SKILL_SOURCE_ID, { name: 'b' }, { key: 'b.ts', title: 'b.ts', side: 'right', minWidth: 640 });
    TestBed.tick();
    fixture.detectChanges();
    fixture.detectChanges();
    expect(strips()).toEqual([['tree'], ['a.ts', 'b.ts']]);
    fixture.destroy();
  });

  it('moves a file already open in the pane of the tree to the side when side is asked', async () => {
    configure();
    disposeExtraEntries.push(registerRightPanelEntry(entry()));
    Element.prototype.scrollIntoView ??= () => undefined;
    const fixture = mount();
    const store = TestBed.inject(DcfHarnessSidePanelStateService);
    const strips = () =>
      Array.from(element(fixture).querySelectorAll('[role="tablist"]')).map((strip) =>
        Array.from(strip.querySelectorAll('[role="tab"] span.truncate')).map((tab) => tab.textContent?.trim())
      );
    store.panelWidth.set(500);
    requestRightPanelEntry(SKILL_SOURCE_ID, {}, { key: 'tree', title: 'tree' });
    TestBed.tick();
    fixture.detectChanges();
    requestRightPanelEntry(SKILL_SOURCE_ID, { name: 'a' }, { key: 'a.ts', title: 'a.ts', side: 'right', minWidth: 640 });
    TestBed.tick();
    fixture.detectChanges();
    fixture.detectChanges();
    expect(strips()).toEqual([['tree', 'a.ts']]);

    store.panelWidth.set(640);
    requestRightPanelEntry(SKILL_SOURCE_ID, { name: 'a' }, { key: 'a.ts', title: 'a.ts', side: 'right', minWidth: 640 });
    TestBed.tick();
    fixture.detectChanges();
    fixture.detectChanges();
    expect(strips()).toEqual([['tree'], ['a.ts']]);
    expect(element(fixture).querySelectorAll('[data-testid="harness-right-panel-tab"]')).toHaveLength(2);
    fixture.destroy();
  });

  it('shows a file already open in its own pane again without moving it into the pane of the tree', async () => {
    configure();
    disposeExtraEntries.push(registerRightPanelEntry(entry()));
    Element.prototype.scrollIntoView ??= () => undefined;
    const fixture = mount();
    const store = TestBed.inject(DcfHarnessSidePanelStateService);
    const strips = () =>
      Array.from(element(fixture).querySelectorAll('[role="tablist"]')).map((strip) =>
        Array.from(strip.querySelectorAll('[role="tab"] span.truncate')).map((tab) => tab.textContent?.trim())
      );
    store.panelWidth.set(640);
    requestRightPanelEntry(SKILL_SOURCE_ID, {}, { key: 'tree', title: 'tree' });
    TestBed.tick();
    fixture.detectChanges();
    requestRightPanelEntry(SKILL_SOURCE_ID, { name: 'a' }, { key: 'a.ts', title: 'a.ts', side: 'right', minWidth: 640 });
    TestBed.tick();
    fixture.detectChanges();
    fixture.detectChanges();
    requestRightPanelEntry(SKILL_SOURCE_ID, { name: 'b' }, { key: 'b.ts', title: 'b.ts' });
    TestBed.tick();
    fixture.detectChanges();
    expect(strips()).toEqual([['tree'], ['a.ts', 'b.ts']]);
    // A click on the tree tab makes the pane of the tree the active one again.
    Array.from(element(fixture).querySelectorAll<HTMLElement>('[role="tab"]'))
      .find((tab) => tab.textContent?.trim() === 'tree')
      ?.click();
    fixture.detectChanges();
    requestRightPanelEntry(SKILL_SOURCE_ID, { name: 'a' }, { key: 'a.ts', title: 'a.ts', side: 'right', minWidth: 640 });
    TestBed.tick();
    fixture.detectChanges();
    fixture.detectChanges();
    expect(strips()).toEqual([['tree'], ['a.ts', 'b.ts']]);
    fixture.destroy();
  });

  it('splits the pane where a tab is dropped', () => {
    Element.prototype.scrollIntoView ??= () => undefined;
    configure();
    const fixture = mount();
    const root = element(fixture);
    for (const key of ['a', 'b']) {
      requestRightPanelEntry(SKILL_SOURCE_ID, { name: key }, { key, title: key });
      TestBed.tick();
      fixture.detectChanges();
    }
    const store = new Map<string, string>();
    const dataTransfer = {
      get types(): string[] {
        return [...store.keys()];
      },
      setData(type: string, value: string): void {
        store.set(type, value);
      },
      getData(type: string): string {
        return store.get(type) ?? '';
      },
    };
    const withData = <T extends Event>(event: T): T => {
      Object.defineProperty(event, 'dataTransfer', { value: dataTransfer });
      return event;
    };
    const tab = (title: string): HTMLElement =>
      Array.from(root.querySelectorAll<HTMLElement>('[data-testid="harness-right-panel-tab"]')).find(
        (candidate) => candidate.textContent?.trim() === title
      )!;
    const strips = (): HTMLElement[] =>
      Array.from(root.querySelectorAll<HTMLElement>('[role="tablist"]'));
    const stripOf = (title: string): HTMLElement =>
      strips().find((strip) =>
        Array.from(strip.querySelectorAll('[data-testid="harness-right-panel-tab"]')).some(
          (candidate) => candidate.textContent?.trim() === title
        )
      )!;
    const panel = root.querySelector<HTMLElement>('[data-testid="harness-right-panel-panel"]')!;
    panel.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        right: 400,
        bottom: 300,
        width: 400,
        height: 300,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    expect(strips()).toHaveLength(1);
    expect(tab('a')).toBeTruthy();
    tab('a').dispatchEvent(withData(new Event('dragstart')));
    panel.dispatchEvent(withData(new MouseEvent('dragover', { bubbles: true, cancelable: true, clientX: 350, clientY: 150 })));
    panel.dispatchEvent(withData(new Event('drop', { bubbles: true, cancelable: true })));
    fixture.detectChanges();
    expect(strips()).toHaveLength(2);
    expect(root.querySelectorAll('[data-testid="harness-right-panel-tab"]')).toHaveLength(2);
    tab('a').dispatchEvent(withData(new Event('dragstart')));
    stripOf('b').dispatchEvent(withData(new MouseEvent('dragover', { bubbles: true, cancelable: true })));
    stripOf('b').dispatchEvent(withData(new Event('drop', { bubbles: true, cancelable: true })));
    fixture.detectChanges();
    expect(strips()).toHaveLength(1);
    expect(root.querySelectorAll('[data-testid="harness-right-panel-tab"]')).toHaveLength(2);
    fixture.destroy();
  });

  it('takes the pointer off every frame of the panel while a tab is dragged', () => {
    Element.prototype.scrollIntoView ??= () => undefined;
    configure();
    const fixture = mount();
    requestRightPanelEntry(SKILL_SOURCE_ID, {}, { key: 'a.ts', title: 'a.ts' });
    TestBed.tick();
    fixture.detectChanges();
    const root = element(fixture);
    const content = root.querySelector('[data-testid="harness-right-panel"] > div')!;
    const off = () => {
      fixture.detectChanges();
      return content.classList.contains('[&_iframe]:pointer-events-none');
    };
    const tab = root.querySelector('[data-testid="harness-right-panel-tab"]')!;
    const panel = root.querySelector('[data-testid="harness-right-panel-panel"]')!;
    expect(off()).toBe(false);
    // Cancelled, or ended outside the window: the source gets `dragend`.
    tab.dispatchEvent(new Event('dragstart'));
    expect(off()).toBe(true);
    tab.dispatchEvent(new Event('dragend'));
    expect(off()).toBe(false);
    // Dropped: the tab may be gone from the page before it could get `dragend`.
    tab.dispatchEvent(new Event('dragstart'));
    panel.dispatchEvent(new Event('drop'));
    expect(off()).toBe(false);
    fixture.destroy();
  });

  it('[C35] opens the requested entry tab, hides it from the launcher and updates its data', async () => {
    configure();
    const fixture = mount();
    const host = element(fixture);

    expect(host.querySelector('[data-testid="harness-right-panel-launcher"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="harness-right-panel-card-skill.source"]')).toBeNull();

    requestRightPanelEntry(SKILL_SOURCE_ID, { name: 'review-pr' });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(previewName(fixture)).toBe('review-pr');
    });
    expect(host.querySelector('[data-testid="harness-right-panel-card-skill.source"]')).toBeNull();
    expect(host.querySelectorAll('[data-testid="harness-right-panel-tab"]')).toHaveLength(1);
    expect(pendingRightPanelRequest()).toBeNull();

    requestRightPanelEntry(SKILL_SOURCE_ID, { name: 'only-user' });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(previewName(fixture)).toBe('only-user');
    });
    expect(host.querySelectorAll('[data-testid="harness-right-panel-tab"]')).toHaveLength(1);
    expect(pendingRightPanelRequest()).toBeNull();
    fixture.destroy();
  });

  it('[C35] serves a request issued before the panel mounted and not again on a remount', async () => {
    configure();
    requestRightPanelEntry(SKILL_SOURCE_ID, { name: 'review-pr' });
    const fixture = mount();

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(previewName(fixture)).toBe('review-pr');
    });
    expect(pendingRightPanelRequest()).toBeNull();
    fixture.destroy();

    // The session keeps its panel: the same tab comes back, the request is not served again.
    const remounted = mount();
    expect(pendingRightPanelRequest()).toBeNull();
    expect(element(remounted).querySelectorAll('[data-testid="harness-right-panel-tab"]')).toHaveLength(1);
    remounted.destroy();
  });

  it('[C35] opens a new tab when the tab was closed in between', async () => {
    configure();
    const fixture = mount();
    requestRightPanelEntry(SKILL_SOURCE_ID, { name: 'review-pr' });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(previewName(fixture)).toBe('review-pr');
    });

    const close = element(fixture).querySelector(
      '[data-testid="harness-right-panel-tab-close"]'
    ) as HTMLButtonElement;
    close.click();
    fixture.detectChanges();
    expect(previewName(fixture)).toBeNull();

    requestRightPanelEntry(SKILL_SOURCE_ID, { name: 'second-skill' });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(previewName(fixture)).toBe('second-skill');
    });
    expect(element(fixture).querySelectorAll('[data-testid="harness-right-panel-tab"]')).toHaveLength(1);
    fixture.destroy();
  });

  it('[C36] the right panel forwards the workspace inputs', async () => {
    activeWorkspaceId.set('w1');
    activeWorkspace.set({ workspaceId: 'w1', title: 'One', path: '/repo/ws' });
    workspacePreferences.set({ defaultEditor: 'code' });
    disposeExtraEntries.push(
      registerRightPanelEntry({
        id: WORKSPACE_INPUTS_ID,
        labelKey: 'test.workspaceInputs.label',
        descriptionKey: 'test.workspaceInputs.description',
        icon: 'folder-open',
        order: 30,
        registrant: 'test',
        component: TestWorkspaceInputsComponent,
        hostInputs: ['workspaceId', 'workspacePath', 'defaultEditor'],
      })
    );
    configure();
    const fixture = mount();
    requestRightPanelEntry(WORKSPACE_INPUTS_ID);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(previewInputs(fixture)).not.toBeNull();
    });
    const component = fixture.debugElement
      .query(By.directive(TestWorkspaceInputsComponent))
      .componentInstance as TestWorkspaceInputsComponent;
    expect(component.workspaceId()).toBe('w1');
    expect(component.workspacePath()).toBe('/repo/ws');
    expect(component.defaultEditor()).toBe('code');
    expect(component.sessionId()).toBeNull();
    expect(component.apiBaseUrl()).toBeNull();
    expect(element(fixture).querySelector('[data-testid="test-workspace-inputs"]')?.textContent).toBe(
      'w1|/repo/ws|code'
    );
    fixture.destroy();
  });

  it('[C41] Mod+P uses a capture listener when a focused child stops propagation', async () => {
    disposeExtraEntries.push(
      registerRightPanelEntry({
        id: FILES_PANEL_ID,
        labelKey: 'test.files.label',
        descriptionKey: 'test.files.description',
        icon: 'folder-open',
        order: 20,
        registrant: 'test',
        component: TestShortcutPreviewComponent,
        shortcut: 'Mod+P',
      })
    );
    configure();
    const fixture = mount();
    const textarea = document.createElement('textarea');
    document.body.appendChild(textarea);
    textarea.addEventListener('keydown', (event) => event.stopPropagation());
    textarea.focus();
    const event = new KeyboardEvent('keydown', {
      key: 'p',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    try {
      textarea.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(shortcutFocus(fixture)).toBe('1');
      });
    } finally {
      textarea.remove();
      fixture.destroy();
    }
  });

  it('[C41] Mod+P does not steal the key from an open modal', async () => {
    disposeExtraEntries.push(
      registerRightPanelEntry({
        id: FILES_PANEL_ID,
        labelKey: 'test.files.label',
        descriptionKey: 'test.files.description',
        icon: 'folder-open',
        order: 20,
        registrant: 'test',
        component: TestShortcutPreviewComponent,
        shortcut: 'Mod+P',
      })
    );
    configure();
    const fixture = mount();
    const modal = document.createElement('div');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    const button = document.createElement('button');
    modal.appendChild(button);
    document.body.appendChild(modal);
    button.focus();
    const event = new KeyboardEvent('keydown', {
      key: 'p',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    try {
      button.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      fixture.detectChanges();
      expect(shortcutFocus(fixture)).toBeNull();
      expect(pendingRightPanelRequest()).toBeNull();
    } finally {
      modal.remove();
      fixture.destroy();
    }
  });

  it('[C41] Mod+P does not steal the key from an open modal when dispatch target is the document', async () => {
    disposeExtraEntries.push(
      registerRightPanelEntry({
        id: FILES_PANEL_ID,
        labelKey: 'test.files.label',
        descriptionKey: 'test.files.description',
        icon: 'folder-open',
        order: 20,
        registrant: 'test',
        component: TestShortcutPreviewComponent,
        shortcut: 'Mod+P',
      })
    );
    configure();
    const fixture = mount();
    const modal = document.createElement('div');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    document.body.appendChild(modal);
    const event = new KeyboardEvent('keydown', {
      key: 'p',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    try {
      document.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      fixture.detectChanges();
      expect(shortcutFocus(fixture)).toBeNull();
    } finally {
      modal.remove();
      fixture.destroy();
    }
  });

  it('[C41] Mod+P listener is removed when the panel is destroyed', () => {
    disposeExtraEntries.push(
      registerRightPanelEntry({
        id: FILES_PANEL_ID,
        labelKey: 'test.files.label',
        descriptionKey: 'test.files.description',
        icon: 'folder-open',
        order: 20,
        registrant: 'test',
        component: TestShortcutPreviewComponent,
        shortcut: 'Mod+P',
      })
    );
    configure();
    const fixture = mount();
    fixture.destroy();
    const event = new KeyboardEvent('keydown', {
      key: 'p',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('[C41] Mod+P opens one entry tab with a new focus request and ignores Shift or Alt', async () => {
    const disposes = [
      registerRightPanelEntry({
        id: FILES_PANEL_ID,
        labelKey: 'test.files.label',
        descriptionKey: 'test.files.description',
        icon: 'folder-open',
        order: 20,
        registrant: 'test',
        component: TestShortcutPreviewComponent,
        shortcut: 'Mod+P',
      }),
    ];
    disposeExtraEntries.push(...disposes);
    configure();
    const fixture = mount();

    const first = new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, bubbles: true, cancelable: true });
    document.dispatchEvent(first);
    expect(first.defaultPrevented).toBe(true);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(shortcutFocus(fixture)).toBe('1');
    });
    expect(element(fixture).querySelectorAll('[data-testid="harness-right-panel-tab"]')).toHaveLength(1);
    expect(pendingRightPanelRequest()).toBeNull();

    for (const modifier of [{ shiftKey: true }, { altKey: true }]) {
      const ignored = new KeyboardEvent('keydown', {
        key: 'p',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
        ...modifier,
      });
      document.dispatchEvent(ignored);
      expect(ignored.defaultPrevented).toBe(false);
    }
    fixture.detectChanges();
    expect(shortcutFocus(fixture)).toBe('1');

    const second = new KeyboardEvent('keydown', { key: 'p', metaKey: true, bubbles: true, cancelable: true });
    document.dispatchEvent(second);
    expect(second.defaultPrevented).toBe(true);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(shortcutFocus(fixture)).toBe('2');
    });
    expect(element(fixture).querySelectorAll('[data-testid="harness-right-panel-tab"]')).toHaveLength(1);
    fixture.destroy();
  });
});

describe('DcfHarnessSidePanelTabsComponent inactive plugins', () => {
  const OFF_ID = 'test.files';
  const OFF_LABEL = 'test.files.label';
  let dispose: (() => void) | undefined;

  beforeEach(() => {
    TestBed.resetTestingModule();
    sessionStorage.clear();
    setActivePlugins(null);
  });

  afterEach(() => {
    const stale = pendingRightPanelRequest();
    if (stale) acknowledgeRightPanelRequest(stale.token);
    dispose?.();
    dispose = undefined;
    setActivePlugins(null);
    disposePage?.();
    disposePage = undefined;
    TestBed.resetTestingModule();
  });

  it('[C20] a card of a plugin that is off does not open', async () => {
    configure();
    TestBed.inject(TranslateService).setTranslation('en', {
      [OFF_LABEL]: 'Files',
      'test.files.description': 'Browse files',
      'harness.workspace.rightPanel.enableToUse': 'Enable to use',
      'harness.workspace.rightPanel.enableToUseAria': 'Enable to use {{entry}}. Opens the {{entry}} settings.',
    });
    TestBed.inject(TranslateService).use('en');
    dispose = registerRightPanelEntry({
      id: OFF_ID,
      labelKey: OFF_LABEL,
      descriptionKey: 'test.files.description',
      icon: 'folder-open',
      order: 5,
      registrant: 'test',
      component: TestSkillPreviewComponent,
      shortcut: 'Mod+P',
      pluginId: 'files',
      settingsKey: 'files',
    });
    setActivePlugins(['git']);
    const fixture = mount();
    const host = element(fixture);
    const card = host.querySelector(`[data-testid="harness-right-panel-card-${OFF_ID}"]`) as HTMLElement;
    expect(card).not.toBeNull();
    expect(card.tagName).not.toBe('BUTTON');
    expect(card.classList.contains('card')).toBe(false);
    const controls = card.querySelectorAll('a, button');
    expect(controls).toHaveLength(1);
    const link = controls[0] as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/settings/files');
    expect(link.textContent?.trim()).toBe('Enable to use');
    expect(link.getAttribute('aria-label')).toBe('Enable to use Files. Opens the Files settings.');

    card.click();
    fixture.detectChanges();
    expect(previewName(fixture)).toBeNull();
    expect(host.querySelector(`[data-testid="harness-right-panel-card-${OFF_ID}"]`)).not.toBeNull();

    requestRightPanelEntry(OFF_ID);
    TestBed.tick();
    fixture.detectChanges();
    expect(pendingRightPanelRequest()).toBeNull();
    expect(previewName(fixture)).toBeNull();

    const shortcut = new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, bubbles: true, cancelable: true });
    document.dispatchEvent(shortcut);
    expect(shortcut.defaultPrevented).toBe(false);
    expect(pendingRightPanelRequest()).toBeNull();
    expect(previewName(fixture)).toBeNull();

    setActivePlugins(null);
    fixture.detectChanges();
    const open = host.querySelector(`button[data-testid="harness-right-panel-card-${OFF_ID}"]`);
    expect(open).not.toBeNull();
    fixture.destroy();
  });
});

function shortcutFocus(fixture: ComponentFixture<DcfHarnessSidePanelTabsComponent>): string | null {
  return (
    element(fixture).querySelector('[data-testid="test-shortcut-preview"]')?.textContent?.trim() ?? null
  );
}

function previewInputs(fixture: ComponentFixture<DcfHarnessSidePanelTabsComponent>): string | null {
  return (
    element(fixture).querySelector('[data-testid="test-workspace-inputs"]')?.textContent?.trim() ?? null
  );
}
