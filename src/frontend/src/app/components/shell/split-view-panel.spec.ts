/**
 * @module app/components/shell/split-view-panel.spec
 * @summary C24: the side panel keeps open state and width when the focus moves between two panes.
 */
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { NgxTranslateService } from '@decaf-ts/for-angular';
import { HARNESS_CHAT_ENGINE } from '@decaf-ts/harness-chat/ui/shell';
import { HARNESS_PROVIDERS_API, HARNESS_WORKSPACE_API } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessSidePanelStateService } from '@decaf-ts/harness-side-panel/ui/shell';
import { DcfHarnessPanesService, WorkspaceService } from '@decaf-ts/harness-workspaces/ui/shell';
import { describe, expect, it, vi } from 'vitest';

describe('split view and the side panel', () => {
  it('the panel keeps its place when the focus moves between two panes', async () => {
    const api = {
      listWorkspaces: vi.fn(async () => []), listSessions: vi.fn(async () => []),
      history: vi.fn(async () => []), branch: vi.fn(async () => ({ branch: null })),
      pendingInteractions: vi.fn(async () => []), terminalInteractions: vi.fn(async () => []),
      sessionApprovals: vi.fn(async () => []), sessionPermission: vi.fn(async () => ({ mode: 'edits', enforced: true })),
      aiProviders: vi.fn(async () => []), providerDefault: vi.fn(async () => null),
      lastUsedModels: vi.fn(async () => ({ workspaces: {}, providers: {} })),
    };
    const docs = new Map<string, { open?: boolean; width?: number; expanded?: boolean }>();
    const panel = {
      state: (key: string) => docs.get(key),
      patch: (key: string, change: { open?: boolean; width?: number; expanded?: boolean }) => {
        docs.set(key, { ...(docs.get(key) ?? {}), ...change });
      },
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: HARNESS_WORKSPACE_API, useValue: api },
        { provide: HARNESS_PROVIDERS_API, useValue: api },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
        { provide: DcfHarnessSidePanelStateService, useValue: panel },
        { provide: HARNESS_CHAT_ENGINE, useValue: { running: signal(false), error: signal(null), transcript: () => null, reset: vi.fn(), configure: vi.fn() } },
      ],
    });
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const page = TestBed.inject(WorkspaceService);
    const panes = TestBed.inject(DcfHarnessPanesService);
    page.workspaces.set([{ workspaceId: 'ws-1', title: 'One' }] as never);
    const first = panes.focused();
    first.activeWorkspaceId.set('ws-1');
    first.activeSessionId.set('source');
    await panes.openSplit('child', undefined, 'ws-1');
    await panes.focusPane(0);
    panel.patch('source', { open: true, width: 420 });
    const docsBefore = docs.get('source');
    await panes.focusPane(1);
    expect(docs.get('source')).toEqual(docsBefore);
    expect(docs.get('child')).toEqual({ open: true, width: 420 });
  });
});
