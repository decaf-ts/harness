/**
 * @module harness-workspaces/ui/services/side-conversation.spec
 * @summary A new conversation of the same workspace opens beside the current one, with the focus.
 */
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { NgxTranslateService } from '@decaf-ts/for-angular';
import { HARNESS_PROVIDERS_API, HARNESS_WORKSPACE_API } from '@decaf-ts/harness-core/ui/common';
import { HARNESS_CHAT_ENGINE } from '@decaf-ts/harness-chat/ui/shell';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DcfHarnessPanesService } from './panes.service';
import { WorkspaceService } from './workspace.service';

describe('WorkspaceService.openSideConversation', () => {
  const api = {
    listWorkspaces: vi.fn(async () => []),
    listSessions: vi.fn(async () => []),
    history: vi.fn(async () => []),
    branch: vi.fn(async () => ({ branch: null })),
    pendingInteractions: vi.fn(async () => []),
    terminalInteractions: vi.fn(async () => []),
    sessionApprovals: vi.fn(async () => []),
    sessionPermission: vi.fn(async () => ({ mode: 'edits', enforced: true })),
    aiProviders: vi.fn(async () => []),
    providerDefault: vi.fn(async () => null),
    lastUsedModels: vi.fn(async () => ({ workspaces: {}, providers: {} })),
  };
  let navigate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: HARNESS_WORKSPACE_API, useValue: api },
        { provide: HARNESS_PROVIDERS_API, useValue: api },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
        {
          provide: HARNESS_CHAT_ENGINE,
          useValue: {
            running: signal(false),
            error: signal(null),
            transcript: () => null,
            reset: vi.fn(),
            configure: vi.fn(),
          },
        },
      ],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('[GP-C12] shows a new focused conversation of the same workspace beside the current one', async () => {
    const page = TestBed.inject(WorkspaceService);
    const panes = TestBed.inject(DcfHarnessPanesService);
    await panes.applyAddress({ workspaceId: 'ws-1', sessionId: 's1', split: null, splitWorkspace: null });
    vi.spyOn(page, 'routeSelection').mockReturnValue({
      workspaceId: 'ws-1',
      sessionId: 's1',
      split: null,
      splitWorkspace: null,
    });
    navigate.mockClear();

    await page.openSideConversation!();

    const infos = panes.paneInfos();
    expect(infos).toHaveLength(2);
    expect(infos[0]).toMatchObject({ workspaceId: 'ws-1', sessionId: 's1', focused: false });
    expect(infos[1]).toMatchObject({ workspaceId: 'ws-1', focused: true });
    const fresh = panes.conversationAt(1).activeSessionId();
    expect(fresh).toBeTruthy();
    expect(fresh).not.toBe('s1');
    expect(panes.conversationAt(0).activeSessionId()).toBe('s1');
    expect(navigate).toHaveBeenCalledWith(
      ['/workspace', 'ws-1'],
      { queryParams: { sessionId: 's1', split: fresh, splitWorkspace: 'ws-1' } }
    );
  });

  it('[GP-C12] opening it again replaces the other pane and keeps the focused conversation', async () => {
    const page = TestBed.inject(WorkspaceService);
    const panes = TestBed.inject(DcfHarnessPanesService);
    await panes.applyAddress({ workspaceId: 'ws-1', sessionId: 's1', split: null, splitWorkspace: null });
    vi.spyOn(page, 'routeSelection').mockReturnValue({
      workspaceId: 'ws-1',
      sessionId: 's1',
      split: null,
      splitWorkspace: null,
    });
    await page.openSideConversation!();
    const firstSide = panes.conversationAt(1).activeSessionId();

    await page.openSideConversation!();

    const infos = panes.paneInfos();
    expect(infos).toHaveLength(2);
    expect(infos[0]).toMatchObject({ workspaceId: 'ws-1', focused: true });
    expect(infos[1]).toMatchObject({ workspaceId: 'ws-1', focused: false, sessionId: firstSide });
    const next = panes.conversationAt(0).activeSessionId();
    expect(next).toBeTruthy();
    expect(next).not.toBe(firstSide);
  });
});
