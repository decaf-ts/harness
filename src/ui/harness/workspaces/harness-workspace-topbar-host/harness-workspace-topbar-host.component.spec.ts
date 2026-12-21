import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, signal } from '@angular/core';
import { provideTranslateService } from '@ngx-translate/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from '../../api/harness-api.service';
import { OpenWithButtonComponent } from '../../open-with/open-with-button.component';
import { HarnessPreferencesService } from '../../settings/harness-preferences.service';
import { WorkspaceService } from '../workspace.service';
import { DEFAULT_WORKSPACE_PREFERENCES } from '@decaf-ts/harness/shared';
import { HarnessWorkspaceTopbarHostComponent } from './harness-workspace-topbar-host.component';
import { registerWorkspaceTopbarEntry } from './workspace-topbar.registry';

registerWorkspaceTopbarEntry({
  id: 'open-with.action',
  order: 100,
  component: OpenWithButtonComponent,
  hostInputs: ['workspaceId', 'workspacePath', 'defaultEditor', 'apiBaseUrl', 'apiToken'],
});

function fakeResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => 'application/json' },
    json: async () => body,
    arrayBuffer: async () => new Uint8Array().buffer,
  } as unknown as Response;
}

describe('HarnessWorkspaceTopbarHostComponent', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    (globalThis as Record<string, unknown>)['HARNESS_API_TOKEN'] = 'host-token';
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    delete (globalThis as Record<string, unknown>)['HARNESS_API_TOKEN'];
    vi.restoreAllMocks();
  });

  it('C17 the topbar renders the open-with action after the new-session button', async () => {
    const launchBodies: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/open-with/apps')) {
        return fakeResponse(
          {
            apps: [
              { id: 'files.desktop', name: 'Files', kind: 'file-manager', icon: null },
              { id: 'cursor.desktop', name: 'Cursor', kind: 'editor', icon: null },
            ],
          },
          200
        );
      }
      if (url.endsWith('/open-with/launch')) {
        launchBodies.push(JSON.parse(String(init?.body ?? '{}')));
        return fakeResponse({ opened: true, appId: 'cursor.desktop', appName: 'Cursor' }, 201);
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    Object.defineProperty(globalThis, 'fetch', { value: fetchMock, configurable: true, writable: true });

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
        ...DEFAULT_WORKSPACE_PREFERENCES,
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
      expect(el.querySelector('[data-testid="open-with-control"]')).not.toBeNull();
    });

    const newSession = el.querySelector('[data-testid="workspace-topbar-new"]')!;
    const action = el.querySelector('[data-testid="workspace-topbar-host"] [data-testid="open-with-control"]')!;
    expect(newSession.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const buttons = Array.from(el.querySelectorAll('button'));
    const newIndex = buttons.indexOf(newSession.querySelector('button') as HTMLButtonElement);
    const mainIndex = buttons.indexOf(
      el.querySelector('[data-testid="open-with-main"] button') as HTMLButtonElement
    );
    expect(newIndex).toBeGreaterThanOrEqual(0);
    expect(mainIndex).toBeGreaterThan(newIndex);

    const main = el.querySelector('[data-testid="open-with-main"] button') as HTMLButtonElement;
    main.click();
    await vi.waitFor(() => expect(launchBodies.length).toBe(1));
    expect(launchBodies[0]).toEqual({ workspaceId: 'ws-1', appId: 'cursor.desktop' });
    const launchCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/open-with/launch'));
    expect(String(launchCall?.[0])).toBe('http://127.0.0.1:3999/open-with/launch');
    expect(((launchCall?.[1] as RequestInit).headers as Record<string, string>)['authorization']).toBe(
      'Bearer host-token'
    );

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(globalThis.navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    (el.querySelector('[data-testid="open-with-menu-trigger"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    (el.querySelector('[data-testid="open-with-copy-path"]') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('/tmp/workspace-a'));
  });
});
