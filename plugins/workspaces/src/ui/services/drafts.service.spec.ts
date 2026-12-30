/**
 * @module harness-workspaces/ui/services/drafts.service.spec
 * @summary Kept drafts, shown texts, Fast choices and picks of {@link DcfHarnessDraftsService}: what survives a conversation pane.
 */
import { inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { NgxTranslateService, getNgxToast } from '@decaf-ts/for-angular';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HARNESS_CHAT_ENGINE, provideHarnessChat } from '@decaf-ts/harness-chat/ui/shell';
import { HARNESS_WORKSPACE_API } from '@decaf-ts/harness-core/ui/common';
import { HARNESS_WORKSPACE_NOTICES } from '@decaf-ts/harness-core/ui/common';
import { HARNESS_PROVIDERS_API } from '@decaf-ts/harness-core/ui/common';
import { WorkspaceService } from './workspace.service';
import { DcfHarnessPanesService } from './panes.service';
import { DcfHarnessDraftsService } from './drafts.service';
import { loadFastMode, workspaceFastModeStorageKey } from '../helpers/workspace-fast-state';
import { workspaceQueueStorageKey } from '../helpers/workspace-queue-state';
import {
  loadStoredDraft,
  saveDraft,
  workspaceDraftStorageKey,
} from '../helpers/workspace-draft-state';


function row(sessionId: string, title: string): Record<string, unknown> {
  return { sessionId, title, workspaceId: 'ws-1', status: 'active' };
}

/** Stands for what the application gives the chat; each test says what it is. */
class ChatPart {
  /** The transport object the next chat made from the parts uses. */
  static instance: object | null = null;
  constructor() {
    return (ChatPart.instance ?? {}) as ChatPart;
  }
}

describe('DcfHarnessDraftsService kept drafts, picks and Fast mode', () => {
  const api = {
    listWorkspaces: vi.fn(async () => []),
    listSessions: vi.fn(async () => []),
    history: vi.fn(async () => [] as Array<Record<string, unknown>>),
    getSession: vi.fn(async (sessionId: string) => ({
      sessionId,
      running: false,
      pendingMessages: [] as string[],
    })),
    branch: vi.fn(async () => ({ branch: null })),
    pendingInteractions: vi.fn(async () => []),
    terminalInteractions: vi.fn(async () => []),
    sessionApprovals: vi.fn(async () => []),
    sessionPermission: vi.fn(async () => ({ mode: 'edits', enforced: true })),
    approvalAccess: vi.fn(async () => ({ secret: null })),
    aiProviders: vi.fn(async () => []),
    providerDefault: vi.fn(async () => null),
    lastUsedModels: vi.fn(async () => ({ workspaces: {}, providers: {} })),
    isPluginEnabled: vi.fn(async () => false),
    markSessionRead: vi.fn(async () => ({ unreadSessionIds: [] })),
  };
  let engine: {
    running: ReturnType<typeof signal<boolean>>;
    error: ReturnType<typeof signal<string | null>>;
    send: ReturnType<typeof vi.fn>;
    uploadAttachments?: ReturnType<typeof vi.fn>;
    reset: ReturnType<typeof vi.fn>;
    configure: ReturnType<typeof vi.fn>;
    transcript: () => null;
  };
  let service: ReturnType<DcfHarnessPanesService['focused']>;
  let page: WorkspaceService;
  let notify: (notice: { type: string; sessionId?: string; workspaceId?: string }) => void;
  let toastError: ReturnType<typeof vi.spyOn>;

  const read = (workspaceId: string, conversationId: string): string | null =>
    localStorage.getItem(workspaceDraftStorageKey(workspaceId, conversationId));

  /** Builds the page again; with `transport` the chat is the real one of the application over it. */
  const build = (workspaceId = 'ws-1', sessionId: string | null = 'source', transport?: object): ReturnType<DcfHarnessPanesService['focused']> => {
    TestBed.resetTestingModule();
    ChatPart.instance = transport ?? null;
    engine = {
      running: signal(false),
      error: signal<string | null>(null),
      send: vi.fn(async () => undefined),
      reset: vi.fn(),
      configure: vi.fn(),
      transcript: () => null,
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: HARNESS_WORKSPACE_API, useValue: api },
        { provide: HARNESS_PROVIDERS_API, useValue: api },
        {
          provide: HARNESS_WORKSPACE_NOTICES,
          useValue: {
            onNotice: (listener: typeof notify) => ((notify = listener), () => undefined),
            onConnected: () => () => undefined,
          },
        },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
        ...(transport
          ? [
              provideHarnessChat({
                transport: ChatPart as never,
                commands: ChatPart as never,
                skills: ChatPart as never,
                openSkill: () => undefined,
              }),
              { provide: ChatPart, useValue: transport },
              { provide: HARNESS_CHAT_ENGINE, useFactory: () => inject(DcfHarnessPanesService).focusedInjector().get(HARNESS_CHAT_ENGINE) },
            ]
          : [{ provide: HARNESS_CHAT_ENGINE, useValue: engine }]),
      ],
    });
    page = TestBed.inject(WorkspaceService);
    service = TestBed.inject(DcfHarnessPanesService).focused();
    page.workspaces.set([
      { workspaceId: 'ws-1', title: 'Workspace one' },
      { workspaceId: 'ws-2', title: 'Workspace two' },
    ] as never);
    service.activeWorkspaceId.set(workspaceId);
    if (sessionId) service.activeSessionId.set(sessionId);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    return service;
  };

  const waitForDraft = (workspaceId: string, conversationId: string, text: string): Promise<void> =>
    vi.waitFor(() => expect(read(workspaceId, conversationId)).toContain(text), { timeout: 2000 });

  beforeEach(() => {
    vi.clearAllMocks();
    api.markSessionRead.mockReset().mockResolvedValue({ unreadSessionIds: [] });
    api.history.mockReset().mockResolvedValue([]);
    api.getSession.mockReset().mockImplementation(async (sessionId: string) => ({
      sessionId,
      running: false,
      pendingMessages: [],
    }));
    localStorage.clear();
    sessionStorage.clear();
    toastError = vi.spyOn(getNgxToast(), 'error').mockResolvedValue(undefined as never);
  });


  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });


  it('keeps Fast mode per conversation across a reload and never for another conversation', () => {
    const fast = { id: 'fast', name: 'fast', providerId: 'p', supportsFast: true };
    const plain = { id: 'plain', name: 'plain', providerId: 'p' };
    const sessions = [
      { ...row('source', 'A'), provider: 'p', model: 'fast' },
      { ...row('child', 'B'), provider: 'p', model: 'fast' },
    ];
    build('ws-1', 'source');
    page.models.set([fast, plain]);
    page.sessions.set(sessions as never);
    TestBed.tick();
    expect(service.selectedModel()?.id).toBe('fast');
    service.selectFastMode(true);
    expect(service.fastMode()).toBe(true);
    expect(loadFastMode(sessionStorage, 'source')).toBe(true);

    build('ws-1', 'source');
    page.models.set([fast, plain]);
    page.sessions.set(sessions as never);
    TestBed.tick();
    expect(service.fastMode()).toBe(true);

    service.activeSessionId.set('child');
    TestBed.tick();
    expect(service.fastMode()).toBe(false);
    service.activeSessionId.set('source');
    TestBed.tick();
    expect(service.fastMode()).toBe(true);
  });

  it('persists an explicit Standard choice across a reload', () => {
    const fast = { id: 'fast', name: 'fast', providerId: 'p', supportsFast: true };
    const sessions = [{ ...row('source', 'A'), provider: 'p', model: 'fast' }];
    build('ws-1', 'source');
    page.models.set([fast]);
    page.sessions.set(sessions as never);
    TestBed.tick();
    service.selectFastMode(true);
    expect(service.fastMode()).toBe(true);
    service.selectFastMode(false);
    expect(service.fastMode()).toBe(false);
    expect(sessionStorage.getItem(workspaceFastModeStorageKey('source'))).toBe('standard');

    build('ws-1', 'source');
    page.models.set([fast]);
    page.sessions.set(sessions as never);
    TestBed.tick();
    expect(service.fastMode()).toBe(false);
  });

  it('restores the Fast switch to the choice of a waiting message after a reload', async () => {
    const fast = { id: 'fast', name: 'fast', providerId: 'p', supportsFast: true };
    localStorage.setItem(
      workspaceQueueStorageKey('source'),
      JSON.stringify([
        {
          id: 'queued:1',
          text: 'waiting',
          attachments: [],
          modelSelection: { provider: 'p', model: 'fast', fastMode: true },
        },
      ])
    );
    build('ws-1', null);
    page.models.set([fast]);
    page.sessions.set([{ ...row('source', 'Conversation'), provider: 'p', model: 'fast' } as never]);
    await service.openSession('source', 'Conversation', 'ws-1');
    TestBed.tick();
    expect(service.fastMode()).toBe(true);
    await vi.waitFor(
      () =>
        expect(engine.send).toHaveBeenCalledWith('waiting', [], [], {
          provider: 'p',
          model: 'fast',
          fastMode: true,
        }),
      { timeout: 2000 }
    );
  });

  it('keeps the user Fast choice over the first waiting message after a reload', async () => {
    const fast = { id: 'fast', name: 'fast', providerId: 'p', supportsFast: true };
    localStorage.setItem(
      workspaceQueueStorageKey('source'),
      JSON.stringify([
        {
          id: 'queued:1',
          text: 'waiting standard',
          attachments: [],
          modelSelection: { provider: 'p', model: 'fast' },
        },
      ])
    );
    sessionStorage.setItem(workspaceFastModeStorageKey('source'), 'fast');
    build('ws-1', null);
    page.models.set([fast]);
    page.sessions.set([{ ...row('source', 'Conversation'), provider: 'p', model: 'fast' } as never]);
    await service.openSession('source', 'Conversation', 'ws-1');
    TestBed.tick();
    expect(service.fastMode()).toBe(true);
    await vi.waitFor(
      () =>
        expect(engine.send).toHaveBeenCalledWith('waiting standard', [], [], {
          provider: 'p',
          model: 'fast',
        }),
      { timeout: 2000 }
    );
  });

  it('keeps the user Standard choice over a first waiting Fast message after a reload', async () => {
    const fast = { id: 'fast', name: 'fast', providerId: 'p', supportsFast: true };
    localStorage.setItem(
      workspaceQueueStorageKey('source'),
      JSON.stringify([
        {
          id: 'queued:1',
          text: 'waiting fast',
          attachments: [],
          modelSelection: { provider: 'p', model: 'fast', fastMode: true },
        },
        {
          id: 'queued:2',
          text: 'second standard',
          attachments: [],
          modelSelection: { provider: 'p', model: 'fast' },
        },
      ])
    );
    sessionStorage.setItem(workspaceFastModeStorageKey('source'), 'standard');
    build('ws-1', null);
    page.models.set([fast]);
    page.sessions.set([{ ...row('source', 'Conversation'), provider: 'p', model: 'fast' } as never]);
    await service.openSession('source', 'Conversation', 'ws-1');
    TestBed.tick();
    expect(service.fastMode()).toBe(false);
    expect(service.queued().map((entry) => entry.modelSelection?.fastMode === true)).toEqual([true, false]);
    await vi.waitFor(
      () =>
        expect(engine.send).toHaveBeenCalledWith('waiting fast', [], [], {
          provider: 'p',
          model: 'fast',
          fastMode: true,
        }),
      { timeout: 2000 }
    );
  });

  it('stores the text after a short pause and restores it on a fresh page', async () => {
    build('ws-1', 'source');
    service.noteComposerDraft({ text: 'half typed message', attachments: [] });
    expect(read('ws-1', 'source')).toBeNull();

    await waitForDraft('ws-1', 'source', 'half typed message');

    build('ws-1', 'source');
    expect(service.takeComposerDraft()).toEqual({ text: 'half typed message', attachments: [] });
    expect(service.takeComposerDraft()).toBeNull();
  });

  it('writes the pending text when the page is hidden', () => {
    build('ws-1', 'source');
    service.noteComposerDraft({ text: 'written before leaving', attachments: [] });
    window.dispatchEvent(new Event('pagehide'));
    expect(read('ws-1', 'source')).toContain('written before leaving');

    service.noteComposerDraft({ text: 'written before hiding', attachments: [] });
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(read('ws-1', 'source')).toContain('written before hiding');
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  });

  it('keeps one text per conversation and includes the workspace of an unstarted one', async () => {
    build('ws-1', null);
    service.noteComposerDraft({ text: 'for the workspace one draft', attachments: [] });
    await waitForDraft('ws-1', '', 'for the workspace one draft');

    build('ws-2', null);
    expect(service.takeComposerDraft()).toBeNull();
    build('ws-1', 'other-conversation');
    expect(service.takeComposerDraft()).toBeNull();
    build('ws-1', null);
    expect(service.takeComposerDraft()).toEqual({ text: 'for the workspace one draft', attachments: [] });

    // An unsent `+` tab keeps its workspace too.
    build('ws-1', 'fresh-tab');
    service.noteComposerDraft({ text: 'plus tab draft', attachments: [] });
    await waitForDraft('ws-1', 'fresh-tab', 'plus tab draft');
    build('ws-2', 'fresh-tab');
    expect(service.takeComposerDraft()).toBeNull();
    build('ws-1', 'fresh-tab');
    expect(service.takeComposerDraft()).toEqual({ text: 'plus tab draft', attachments: [] });
  });

  it('removes the text when it is emptied or sent', async () => {
    build('ws-1', 'source');
    service.noteComposerDraft({ text: 'to empty', attachments: [] });
    await waitForDraft('ws-1', 'source', 'to empty');
    service.noteComposerDraft({ text: '', attachments: [] });
    expect(read('ws-1', 'source')).toBeNull();

    service.noteComposerDraft({ text: 'to send', attachments: [] });
    await waitForDraft('ws-1', 'source', 'to send');
    service.noteComposerDraft({ text: 'to send again', attachments: [] });
    await service.sendMessage('to send again');
    expect(read('ws-1', 'source')).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(read('ws-1', 'source')).toBeNull();
  });

  it('forgets the text of a deleted or archived conversation', async () => {
    build('ws-1', 'source');
    service.noteComposerDraft({ text: 'to archive', attachments: [] });
    await waitForDraft('ws-1', 'source', 'to archive');
    notify({ type: 'session-removed', sessionId: 'source' });
    expect(read('ws-1', 'source')).toBeNull();
    build('ws-1', 'source');
    expect(service.takeComposerDraft()).toBeNull();
  });

  it('says once that draft attachments were lost after a reload', async () => {
    build('ws-1', 'source');
    service.noteComposerDraft({ text: 'with a file', attachments: [] });
    const attachment = { id: 'attachment:1', name: 'notes.txt', mime: 'text/plain', size: 5 } as never;
    const dispose = service.registerComposer({
      conversation: () => 'source',
      read: () => ({ text: 'with a file', attachments: [attachment] }),
      show: vi.fn(),
      mayFocus: () => true,
    });
    window.dispatchEvent(new Event('pagehide'));
    dispose();
    expect(read('ws-1', 'source')).toContain('with a file');

    build('ws-1', 'source');
    expect(service.takeComposerDraft()).toEqual({ text: 'with a file', attachments: [] });
    expect(toastError).toHaveBeenCalledExactlyOnceWith(
      'harness.workspace.composer.attachmentsUnavailable'
    );
    service.takeComposerDraft();
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it('does not let an untouched tab erase what another tab typed', async () => {
    saveDraft(localStorage, 'ws-1', 'source', 'from the other tab');
    build('ws-1', 'source');
    expect(service.takeComposerDraft()).toEqual({ text: 'from the other tab', attachments: [] });
    service.registerComposer({
      conversation: () => 'source',
      read: () => ({ text: 'from the other tab', attachments: [] }),
      show: vi.fn(),
      mayFocus: () => true,
    });
    saveDraft(localStorage, 'ws-1', 'source', 'newer text from the other tab');
    await service.selectWorkspace('ws-2');
    expect(read('ws-1', 'source')).toContain('newer text from the other tab');
  });

  it('files a draft under the conversation the registered composer shows, not under the one selected meanwhile', async () => {
    build('ws-1', 'A');
    saveDraft(localStorage, 'ws-1', 'B', 'draft of B');
    service.keepDraft('B', { text: 'draft of B', attachments: [] });
    const file = { id: 'attachment:1', name: 'a.txt', mime: 'text/plain', size: 1 } as never;
    const unregister = service.registerComposer({
      conversation: () => 'A',
      read: () => ({ text: 'draft of A', attachments: [file] }),
      show: vi.fn(),
      mayFocus: () => true,
    } as never);
    const first = service.openSession('B', 'B', 'ws-1');
    const second = service.openSession('C', 'C', 'ws-1');
    await Promise.all([first, second]);
    unregister();
    const drafts = (TestBed.inject(DcfHarnessDraftsService) as unknown as { composerDrafts: Map<string, { text: string; attachments: unknown[] }> }).composerDrafts;
    expect(drafts.get('A')?.text).toBe('draft of A');
    expect(drafts.get('A')?.attachments.map((item: any) => item.name)).toEqual(['a.txt']);
    expect(drafts.get('B')?.text).toBe('draft of B');
    expect(read('ws-1', 'A')).toContain('draft of A');
    expect(read('ws-1', 'B')).toContain('draft of B');
  });

  it('does not erase the other conversation when the registered composer is empty during two changes', async () => {
    build('ws-1', 'A');
    service.keepDraft('B', { text: 'draft of B', attachments: [] });
    const unregister = service.registerComposer({
      conversation: () => 'A',
      read: () => ({ text: '', attachments: [] }),
      show: vi.fn(),
      mayFocus: () => true,
    } as never);
    const first = service.openSession('B', 'B', 'ws-1');
    const second = service.openSession('C', 'C', 'ws-1');
    await Promise.all([first, second]);
    unregister();
    const drafts = (TestBed.inject(DcfHarnessDraftsService) as unknown as { composerDrafts: Map<string, { text: string }> }).composerDrafts;
    expect(drafts.get('B')?.text).toBe('draft of B');
    expect(drafts.has('A')).toBe(false);
    service.activeSessionId.set('B');
    expect(service.takeComposerDraft()).toEqual({ text: 'draft of B', attachments: [] });
  });

  it('overwrites a malformed stored draft instead of staying blocked', async () => {
    build('ws-1', 'source');
    localStorage.setItem(workspaceDraftStorageKey('ws-1', 'source'), '{broken json');
    service.noteComposerDraft({ text: 'new text over broken', attachments: [] });
    await waitForDraft('ws-1', 'source', 'new text over broken');
    build('ws-1', 'source');
    expect(service.takeComposerDraft()).toEqual({ text: 'new text over broken', attachments: [] });
  });

  it('stores the command claim with the draft and drops it when the claim is removed', async () => {
    build('ws-1', 'source');
    service.noteComposerDraft({ text: '/goal ship it', attachments: [], command: '/goal' });
    await waitForDraft('ws-1', 'source', '/goal ship it');
    expect(loadStoredDraft(localStorage, 'ws-1', 'source')).toEqual({
      text: '/goal ship it',
      command: '/goal',
    });
    build('ws-1', 'source');
    expect(service.takeComposerDraft()).toEqual({
      text: '/goal ship it',
      attachments: [],
      command: '/goal',
    });

    service.noteComposerDraft({ text: 'ship it', attachments: [] });
    await vi.waitFor(
      () => expect(loadStoredDraft(localStorage, 'ws-1', 'source')).toEqual({ text: 'ship it' }),
      { timeout: 2000 }
    );
  });

  it('keeps the composer working when browser storage is full, off or broken', async () => {
    build('ws-1', 'source');
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(() =>
      service.noteComposerDraft({ text: 'still typable', attachments: [] })
    ).not.toThrow();
    window.dispatchEvent(new Event('pagehide'));
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(service.takeComposerDraft()).toBeNull();
    expect(engine.error()).toBeNull();
    setItem.mockRestore();
    getItem.mockRestore();
  });
});
