import { Component, input, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HARNESS_UI_API_BASE } from '../../api/harness-api.service';
import { HarnessPreferencesService } from '../../settings/harness-preferences.service';
import { WorkspaceService } from '../../workspaces/workspace.service';
import { HarnessRightPanelComponent } from './harness-right-panel.component';
import {
  acknowledgeRightPanelRequest,
  pendingRightPanelRequest,
  registerRightPanelEntry,
  requestRightPanelEntry,
} from './right-panel.registry';
import type { RightPanelEntry } from './right-panel.registry';

const SKILL_SOURCE_ID = 'skill.source';
const WORKSPACE_INPUTS_ID = 'test.workspace-inputs';
const FILES_PANEL_ID = 'files.panel';

const activeWorkspaceId = signal<string | null>(null);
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

function configure(): void {
  TestBed.configureTestingModule({
    imports: [HarnessRightPanelComponent],
    providers: [
      provideTranslateService(),
      {
        provide: WorkspaceService,
        useValue: {
          activeSessionId: signal<string | null>(null),
          activeWorkspaceId,
          activeWorkspace,
        },
      },
      {
        provide: HarnessPreferencesService,
        useValue: { workspace: workspacePreferences },
      },
      { provide: HARNESS_UI_API_BASE, useValue: 'http://127.0.0.1:9' },
    ],
  });
}

function mount(): ComponentFixture<HarnessRightPanelComponent> {
  const fixture = TestBed.createComponent(HarnessRightPanelComponent);
  fixture.detectChanges();
  return fixture;
}

function element(fixture: ComponentFixture<HarnessRightPanelComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function previewName(fixture: ComponentFixture<HarnessRightPanelComponent>): string | null {
  return (
    element(fixture).querySelector('[data-testid="test-skill-preview"]')?.textContent?.trim() ?? null
  );
}

describe('HarnessRightPanelComponent external requests', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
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
    activeWorkspace.set(null);
    workspacePreferences.set({ defaultEditor: '' });
    TestBed.resetTestingModule();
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

    const remounted = mount();
    expect(previewName(remounted)).toBeNull();
    expect(element(remounted).querySelector('[data-testid="harness-right-panel-panel"]')).toBeNull();
    expect(element(remounted).querySelector('[data-testid="harness-right-panel-launcher"]')).not.toBeNull();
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

function shortcutFocus(fixture: ComponentFixture<HarnessRightPanelComponent>): string | null {
  return (
    element(fixture).querySelector('[data-testid="test-shortcut-preview"]')?.textContent?.trim() ?? null
  );
}

function previewInputs(fixture: ComponentFixture<HarnessRightPanelComponent>): string | null {
  return (
    element(fixture).querySelector('[data-testid="test-workspace-inputs"]')?.textContent?.trim() ?? null
  );
}
