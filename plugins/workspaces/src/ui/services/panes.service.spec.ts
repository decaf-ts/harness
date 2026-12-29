/**
 * @module harness-workspaces/ui/services/panes.service.spec
 * @summary The one pane of this slice: its injector made at first use, even inside a `computed`,
 * the address written in one place and the draft scope of the first pane.
 */
import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { NgxTranslateService } from '@decaf-ts/for-angular';
import { HARNESS_PROVIDERS_API, HARNESS_WORKSPACE_API, DcfHarnessComposerInsertService } from '@decaf-ts/harness-core/ui/common';
import { HARNESS_CHAT_ENGINE } from '@decaf-ts/harness-chat/ui/shell';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HARNESS_PANE } from '../helpers/workspace-pane';
import { DcfHarnessConversationService } from './conversation.service';
import { DcfHarnessPanesService } from './panes.service';
import { WorkspaceService } from './workspace.service';

describe('DcfHarnessPanesService', () => {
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

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: HARNESS_WORKSPACE_API, useValue: api },
        { provide: HARNESS_PROVIDERS_API, useValue: api },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
        { provide: HARNESS_CHAT_ENGINE, useValue: { running: signal(false), error: signal(null), transcript: () => null, reset: vi.fn(), configure: vi.fn() } },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads activeSessionId for the first time inside a computed without writing a signal', () => {
    const page = TestBed.inject(WorkspaceService);
    const read = computed(() => page.activeSessionId());
    expect(() => read()).not.toThrow();
    expect(read()).toBeNull();
  });

  it('makes one pane and its injector lazily, and keeps both for every use', () => {
    const page = TestBed.inject(WorkspaceService);
    const panes = TestBed.inject(DcfHarnessPanesService);
    expect(() => page.activeSessionId()).not.toThrow();
    const conversation = panes.focused();
    expect(conversation).toBeInstanceOf(DcfHarnessConversationService);
    expect(panes.focused()).toBe(conversation);
    expect(panes.focusedInjector().get(DcfHarnessConversationService)).toBe(conversation);
    expect(panes.focusedInjector().get(HARNESS_PANE)).toBeTruthy();
  });

  it('writes the address of the pane and skips the same one unless a navigation runs', async () => {
    const panes = TestBed.inject(DcfHarnessPanesService);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const conversation = panes.focused();
    const pane = panes.focusedInjector().get(HARNESS_PANE);
    conversation.activeWorkspaceId.set('ws-1');
    conversation.activeSessionId.set('s1');
    await pane.goTo('ws-1', 's1');
    expect(navigate).toHaveBeenCalledWith(['/workspace', 'ws-1'], { queryParams: { sessionId: 's1' } });

    navigate.mockClear();
    const running = vi.fn(() => null as unknown);
    Object.defineProperty(router, 'currentNavigation', { value: running, configurable: true });
    vi.spyOn(TestBed.inject(WorkspaceService), 'routeSelection').mockReturnValue({ workspaceId: 'ws-1', sessionId: 's1', split: null, splitWorkspace: null });
    await pane.goTo('ws-1', 's1');
    expect(navigate).not.toHaveBeenCalled();
    running.mockReturnValue({ id: 1 });
    await pane.goTo('ws-1', 's1');
    expect(navigate).toHaveBeenCalledWith(['/workspace', 'ws-1'], { queryParams: { sessionId: 's1' }, onSameUrlNavigation: 'reload' });
  });

  it('keeps the composer draft scope on the workspace of the first pane, written in one place', () => {
    const panes = TestBed.inject(DcfHarnessPanesService);
    const conversation = panes.focused();
    const insert = TestBed.inject(DcfHarnessComposerInsertService);
    conversation.activeWorkspaceId.set('ws-2');
    TestBed.tick();
    expect(insert.draftScope()).toBe('ws-2');
    panes.focusedInjector().get(HARNESS_PANE).workspaceChanged('ws-3');
    expect(insert.draftScope()).toBe('ws-3');
  });

  it('a pane without room rests, and is back with its conversation', async () => {
    const panes = TestBed.inject(DcfHarnessPanesService);
    await panes.applyAddress({ workspaceId: 'ws-1', sessionId: 'one', split: 'two', splitWorkspace: 'ws-2' });
    await panes.focusPane(1);
    const injector = panes.injectorAt(0);
    panes.setRoom(false);
    expect(panes.paneInfos()[0]).toMatchObject({ workspaceId: 'ws-1', sessionId: 'one', hasObjects: false });
    expect(injector.destroyed).toBe(true);
    panes.setRoom(true);
    expect(panes.conversationAt(0).activeSessionId()).toBe('one');
  });

  it('on the orchestration page the address stays there, with its view', async () => {
    const panes = TestBed.inject(DcfHarnessPanesService);
    const router = TestBed.inject(Router);
    Object.defineProperty(router, 'url', {
      value: '/orchestration/ws-1?view=board&task=t-1',
      configurable: true,
    });
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const conversation = panes.focused();
    const pane = panes.focusedInjector().get(HARNESS_PANE);
    conversation.activeWorkspaceId.set('ws-1');
    conversation.activeSessionId.set('s1');
    await pane.goTo('ws-1', 's1');
    expect(navigate).toHaveBeenCalledWith(['/orchestration', 'ws-1'], {
      queryParams: { sessionId: 's1', view: 'board' },
    });
  });

  it('on the Workspace page nothing changed', async () => {
    const panes = TestBed.inject(DcfHarnessPanesService);
    const router = TestBed.inject(Router);
    Object.defineProperty(router, 'url', {
      value: '/workspace/ws-1?view=board&task=t-1',
      configurable: true,
    });
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const conversation = panes.focused();
    const pane = panes.focusedInjector().get(HARNESS_PANE);
    conversation.activeWorkspaceId.set('ws-1');
    conversation.activeSessionId.set('s1');
    await pane.goTo('ws-1', 's1');
    expect(navigate).toHaveBeenCalledWith(['/workspace', 'ws-1'], {
      queryParams: { sessionId: 's1' },
    });
  });
});
