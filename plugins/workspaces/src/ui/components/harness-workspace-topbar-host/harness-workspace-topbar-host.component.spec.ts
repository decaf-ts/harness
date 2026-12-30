import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { provideTranslateService } from '@ngx-translate/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from '@decaf-ts/harness-core/ui/common';
import { HarnessPreferencesService } from '@decaf-ts/harness-core/ui/common';
import { WorkspaceService } from '../../services/workspace.service';
import { HarnessWorkspaceTopbarHostComponent } from './harness-workspace-topbar-host.component';
import { registerWorkspaceTopbarEntry } from './workspace-topbar.registry';

/** First action: names `workspaceId` and `apiToken`, leaves `workspacePath` unset. */
@Component({
  selector: 'ngx-test-topbar-first',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button data-testid="topbar-first">{{ workspaceId() ?? 'none' }}|{{ apiToken() ?? 'none' }}|{{ workspacePath() }}</button>`,
})
class FirstActionComponent {
  readonly workspaceId = input<string | null>(null);
  readonly apiToken = input<string | undefined>(undefined);
  readonly workspacePath = input<string>('unset');
}

/** Second action: names `workspacePath` only, leaves the token unset. */
@Component({
  selector: 'ngx-test-topbar-second',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button data-testid="topbar-second">{{ workspacePath() }}|{{ apiToken() ?? 'none' }}</button>`,
})
class SecondActionComponent {
  readonly workspacePath = input<string>('');
  readonly apiToken = input<string | undefined>(undefined);
}

const loadFirst = async () => FirstActionComponent;
const loadSecond = async () => SecondActionComponent;

describe('HarnessWorkspaceTopbarHostComponent', () => {
  let dispose: Array<() => void> = [];

  beforeEach(() => {
    TestBed.resetTestingModule();
    (globalThis as Record<string, unknown>)['HARNESS_API_TOKEN'] = 'host-token';
  });

  afterEach(() => {
    for (const remove of dispose) remove();
    dispose = [];
    TestBed.resetTestingModule();
    delete (globalThis as Record<string, unknown>)['HARNESS_API_TOKEN'];
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('C17 the topbar draws two actions by order after the new conversation button, each with only the inputs it names', async () => {
    dispose.push(
      registerWorkspaceTopbarEntry({
        id: 'second.action',
        order: 20,
        loadComponent: loadSecond,
        hostInputs: ['workspacePath'],
      }),
      registerWorkspaceTopbarEntry({
        id: 'first.action',
        order: 10,
        loadComponent: loadFirst,
        hostInputs: ['workspaceId', 'apiToken'],
      })
    );

    const workspaceId = signal<string | null>('ws-1');
    const activeWorkspace = computed(() =>
      workspaceId() ? { workspaceId: 'ws-1', title: 'Workspace', path: '/tmp/workspace-a' } : null
    );
    const page = {
      activeWorkspaceId: workspaceId,
      activeWorkspace,
      openTabs: signal([]),
      activeSessionId: signal<string | null>(null),
      openSession: async () => undefined,
      newSession: async () => undefined,
    };
    const preferences = {
      workspace: signal({
        defaultEditor: 'cursor.desktop',
      }),
    };

    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideRouter([]),
        { provide: HARNESS_UI_API_BASE, useValue: 'http://127.0.0.1:3999' },
        {
          provide: HARNESS_UI_API_TOKEN,
          useValue: () => (globalThis as Record<string, unknown>)['HARNESS_API_TOKEN'] as string,
        },
        { provide: WorkspaceService, useValue: page },
        { provide: HarnessPreferencesService, useValue: preferences },
      ],
    });
    const fixture = TestBed.createComponent(HarnessWorkspaceTopbarHostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="topbar-first"]')).not.toBeNull();
      expect(el.querySelector('[data-testid="topbar-second"]')).not.toBeNull();
    });

    const newSession = el.querySelector('[data-testid="workspace-topbar-new"]')!;
    const first = el.querySelector('[data-testid="topbar-first"]')!;
    const second = el.querySelector('[data-testid="topbar-second"]')!;
    expect(newSession.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // The first names the workspace id and the token, and gets no path; the second names the path only.
    expect(first.textContent).toBe('ws-1|host-token|unset');
    expect(second.textContent).toBe('/tmp/workspace-a|none');
  });
});
