/**
 * @module harness-workspaces/ui/services/workspace.service.spec
 * @summary Lists, route, open tabs and removed workspaces of {@link WorkspaceService}: what stays in the page service.
 */
import { inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NgxTranslateService, getNgxToast } from '@decaf-ts/for-angular';
import { workspaceQueueStorageKey } from '../helpers/workspace-queue-state';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HARNESS_CHAT_ENGINE, provideHarnessChat, DcfHarnessChatModelFavoritesService } from '@decaf-ts/harness-chat/ui/shell';
import { HARNESS_WORKSPACE_API } from '@decaf-ts/harness-core/ui/common';
import { HARNESS_WORKSPACE_NOTICES } from '@decaf-ts/harness-core/ui/common';
import { HARNESS_PROVIDERS_API } from '@decaf-ts/harness-core/ui/common';
import { registerRightPanelLeaveGuard } from '@decaf-ts/harness-side-panel/ui/registry';
import { WorkspaceService } from './workspace.service';
import { DcfHarnessPanesService } from './panes.service';
import {
  WORKSPACE_DRAFT_ATTACHMENTS_PREFIX,
  markDraftAttachmentsUnloaded,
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

describe('WorkspaceService lists, route and removed workspaces', () => {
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


  it('C21 applies a session-title notice to the sessions and the open tab at once', async () => {
    build('ws-1', 'source');
    page.sessions.set([row('source', 'Old name')] as never);
    page.openTabs.set([{ sessionId: 'source', title: 'Old name' }]);
    TestBed.tick();
    api.getSession.mockResolvedValue({ ...row('source', 'New name'), running: false, pendingMessages: [] } as never);
    notify({ type: 'session-title', sessionId: 'source' });
    await vi.waitFor(() => expect(page.openTabs()[0].title).toBe('New name'));
    expect(service.activeTitle()).toBe('New name');
    expect(page.sessions()[0].title).toBe('New name');
  });

  it('C21 gives an open tab its title as soon as the session answers, and never asks for the whole list', async () => {
    build('ws-1', null);
    page.sessions.set([]);
    page.openTabs.set([{ sessionId: 'fresh', title: '' }]);
    api.getSession.mockResolvedValue({ ...row('fresh', 'From the server'), running: false, pendingMessages: [] } as never);
    await page.loadSessions();
    expect(page.openTabs()).toEqual([{ sessionId: 'fresh', title: 'From the server' }]);

    page.sessions.set([]);
    page.openTabs.set([{ sessionId: 'other', title: '' }]);
    api.getSession.mockRejectedValue({ status: 404 } as never);
    await page.loadSessions();
    expect(page.openTabs()).toEqual([{ sessionId: 'other', title: '' }]);
    api.getSession.mockResolvedValue({ ...row('other', 'From session'), running: false, pendingMessages: [] } as never);
    api.history.mockResolvedValue([] as never);
    await service.openSession('other', undefined, 'ws-1');
    expect(page.openTabs()).toEqual([{ sessionId: 'other', title: 'From session' }]);
    expect(api.listSessions).not.toHaveBeenCalled();
  });

  it('C21 a session-title notice that changes nothing leaves the sessions and tabs signals as they are', async () => {
    build('ws-1', 'source');
    page.sessions.set([row('source', 'Same')] as never);
    page.openTabs.set([{ sessionId: 'source', title: 'Same' }]);
    TestBed.tick();
    const sessions = page.sessions();
    const tabs = page.openTabs();
    api.getSession.mockResolvedValue({
      ...row('source', 'Same'),
      running: false,
      pendingMessages: [],
    } as never);
    notify({ type: 'session-title', sessionId: 'source' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(page.sessions()).toBe(sessions);
    expect(page.openTabs()).toBe(tabs);
    api.getSession.mockResolvedValue({
      ...row('other', 'Other'),
      running: false,
      pendingMessages: [],
    } as never);
    notify({ type: 'session-title', sessionId: 'other' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(page.sessions()).toBe(sessions);
    expect(page.openTabs()).toBe(tabs);
  });

  it('removes the drafts of a deleted workspace, pending writes included, and keeps other workspaces', async () => {
    build('ws-1', 'source');
    service.noteComposerDraft({ text: 'draft of deleted workspace', attachments: [] });
    await waitForDraft('ws-1', 'source', 'draft of deleted workspace');
    markDraftAttachmentsUnloaded(localStorage, 'ws-1', 'source');
    saveDraft(localStorage, 'ws-2', 'source', 'draft of other workspace');
    service.noteComposerDraft({ text: 'pending of deleted workspace', attachments: [] });

    notify({ type: 'workspace-removed', workspaceId: 'ws-1' });
    window.dispatchEvent(new Event('pagehide'));
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(read('ws-1', 'source')).toBeNull();
    expect(localStorage.getItem(`${WORKSPACE_DRAFT_ATTACHMENTS_PREFIX}ws-1:source`)).toBeNull();
    expect(read('ws-2', 'source')).toContain('draft of other workspace');
  });

  it('keeps a draft and saves new text when a workspace is missing from a settled list', async () => {
    build('ws-1', 'source');
    saveDraft(localStorage, 'ws-1', 'source', 'draft of a workspace missing from the list');
    api.listWorkspaces.mockResolvedValueOnce([{ workspaceId: 'ws-2', title: 'Workspace two' }] as never);
    const navigateByUrl = TestBed.inject(Router).navigateByUrl as unknown as ReturnType<typeof vi.fn>;
    navigateByUrl.mockClear();
    await page.refresh();

    service.noteComposerDraft({ text: 'typed after the list omitted it', attachments: [] });
    window.dispatchEvent(new Event('pagehide'));
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(read('ws-1', 'source')).toContain('typed after the list omitted it');
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('ignores an older workspace list answer that resolves after a newer one', async () => {
    build('ws-3', 's3');
    saveDraft(localStorage, 'ws-3', 's3', 'draft of the newer workspace');
    const deferred = <T,>() => {
      let resolve!: (value: T) => void;
      const promise = new Promise<T>((done) => (resolve = done));
      return { promise, resolve };
    };
    const older = deferred<never[]>();
    const newer = deferred<never[]>();
    api.listWorkspaces
      .mockReturnValueOnce(older.promise)
      .mockReturnValueOnce(newer.promise);
    const navigateByUrl = TestBed.inject(Router).navigateByUrl as unknown as ReturnType<typeof vi.fn>;
    navigateByUrl.mockClear();
    const first = page.refresh();
    const second = page.refresh();
    newer.resolve([
      { workspaceId: 'ws-1', title: 'Workspace one' },
      { workspaceId: 'ws-3', title: 'Workspace three' },
    ] as never);
    await second;
    older.resolve([{ workspaceId: 'ws-1', title: 'Workspace one' }] as never);
    await first;

    expect(page.workspaces().map((workspace) => workspace.workspaceId)).toEqual(['ws-1', 'ws-3']);
    expect(read('ws-3', 's3')).toContain('draft of the newer workspace');
    service.noteComposerDraft({ text: 'typed after the stale answer', attachments: [] });
    window.dispatchEvent(new Event('pagehide'));
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(read('ws-3', 's3')).toContain('typed after the stale answer');
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('ignores an older workspace list rejection that arrives after a newer success', async () => {
    build('ws-1', 'source');
    const deferred = <T,>() => {
      let resolve!: (value: T) => void;
      let reject!: (reason: unknown) => void;
      const promise = new Promise<T>((done, fail) => {
        resolve = done;
        reject = fail;
      });
      return { promise, resolve, reject };
    };
    const older = deferred<never[]>();
    const newer = deferred<never[]>();
    api.listWorkspaces
      .mockReturnValueOnce(older.promise)
      .mockReturnValueOnce(newer.promise);
    const first = page.refresh();
    const second = page.refresh();
    newer.resolve([{ workspaceId: 'ws-1', title: 'Workspace one' }] as never);
    await second;
    older.reject(new Error('older list failed'));
    await first;

    expect(page.loadError()).toBeNull();
    expect(page.workspaces().map((workspace) => workspace.workspaceId)).toEqual(['ws-1']);
  });

  it('keeps a previously listed open workspace when a later list omits it and route selection runs', async () => {
    build('ws-1', 'source');
    saveDraft(localStorage, 'ws-1', 'source', 'draft of a listed workspace');
    api.listWorkspaces.mockResolvedValueOnce([
      { workspaceId: 'ws-1', title: 'Workspace one' },
      { workspaceId: 'ws-2', title: 'Workspace two' },
    ] as never);
    await page.refresh();
    api.listWorkspaces.mockResolvedValueOnce([{ workspaceId: 'ws-2', title: 'Workspace two' }] as never);
    await page.refresh();
    const inner = page as unknown as {
      routeSelection(): unknown;
      isWorkspaceUrl(): boolean;
      applyRouteSelection(): Promise<void>;
    };
    vi.spyOn(inner, 'routeSelection').mockReturnValue({ workspaceId: 'ws-1', sessionId: 'source' });
    vi.spyOn(inner, 'isWorkspaceUrl').mockReturnValue(true);
    const navigateByUrl = TestBed.inject(Router).navigateByUrl as unknown as ReturnType<typeof vi.fn>;
    navigateByUrl.mockClear();

    await inner.applyRouteSelection();

    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(service.activeWorkspaceId()).toBe('ws-1');
    expect(read('ws-1', 'source')).toContain('draft of a listed workspace');
  });

  it('keeps the open workspace while a list refresh is in flight', async () => {
    build('ws-1', 'source');
    page.workspaces.set([{ workspaceId: 'ws-2', title: 'Workspace two' }] as never);
    let resolveList!: (value: never[]) => void;
    const pending = new Promise<never[]>((resolve) => (resolveList = resolve as never));
    api.listWorkspaces.mockReturnValueOnce(pending);
    const refreshing = page.refresh();
    await Promise.resolve();
    const inner = page as unknown as {
      routeSelection(): unknown;
      isWorkspaceUrl(): boolean;
      applyRouteSelection(): Promise<void>;
    };
    vi.spyOn(inner, 'routeSelection').mockReturnValue({ workspaceId: 'ws-1', sessionId: 'source' });
    vi.spyOn(inner, 'isWorkspaceUrl').mockReturnValue(true);
    const navigateByUrl = TestBed.inject(Router).navigateByUrl as unknown as ReturnType<typeof vi.fn>;
    navigateByUrl.mockClear();

    await inner.applyRouteSelection();

    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(service.activeWorkspaceId()).toBe('ws-1');
    resolveList([{ workspaceId: 'ws-1', title: 'Workspace one' }] as never);
    await refreshing;
  });

  it('keeps an explicitly removed workspace removed when a stale list still has it', async () => {
    build('ws-1', 'source');
    api.listWorkspaces.mockResolvedValueOnce([
      { workspaceId: 'ws-1', title: 'Workspace one' },
      { workspaceId: 'ws-2', title: 'Workspace two' },
    ] as never);
    await page.refresh();
    const navigateByUrl = TestBed.inject(Router).navigateByUrl as unknown as ReturnType<typeof vi.fn>;
    navigateByUrl.mockClear();
    notify({ type: 'workspace-removed', workspaceId: 'ws-1' });
    await vi.waitFor(() => expect(navigateByUrl).toHaveBeenCalledWith('/home'));
    expect(service.activeWorkspaceId()).toBeNull();

    page.workspaces.set([{ workspaceId: 'ws-1', title: 'Workspace one' }] as never);
    navigateByUrl.mockClear();
    const inner = page as unknown as {
      routeSelection(): unknown;
      isWorkspaceUrl(): boolean;
      applyRouteSelection(): Promise<void>;
    };
    vi.spyOn(inner, 'routeSelection').mockReturnValue({ workspaceId: 'ws-1', sessionId: 'source' });
    vi.spyOn(inner, 'isWorkspaceUrl').mockReturnValue(true);

    await inner.applyRouteSelection();

    await vi.waitFor(() => expect(navigateByUrl).toHaveBeenCalledWith('/home'));
    expect(toastError).toHaveBeenCalledWith('harness.workspace.route.unknownWorkspace');
  });

  it('keeps the stored draft and saves new text while the workspace list is loading', async () => {
    build('ws-1', 'source');
    saveDraft(localStorage, 'ws-1', 'source', 'saved draft one');
    page.workspaces.set([]);
    let resolveList!: (value: unknown[]) => void;
    const pending = new Promise<never[]>((resolve) => (resolveList = resolve as never));
    api.listWorkspaces.mockReturnValueOnce(pending);
    const navigateByUrl = TestBed.inject(Router).navigateByUrl as unknown as ReturnType<typeof vi.fn>;
    navigateByUrl.mockClear();
    const refreshing = page.refresh();
    await Promise.resolve();

    service.noteComposerDraft({ text: 'typed while list is loading', attachments: [] });
    window.dispatchEvent(new Event('pagehide'));
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(read('ws-1', 'source')).toContain('typed while list is loading');
    expect(navigateByUrl).not.toHaveBeenCalled();
    resolveList([{ workspaceId: 'ws-1', title: 'Workspace one' }]);
    await refreshing;
  });

  it('saves under the route workspace while the list is still loading before the route applies', async () => {
    build('ws-1', 'source');
    service.activeWorkspaceId.set(null);
    page.workspaces.set([]);
    vi.spyOn(page as unknown as { routeWorkspaceId(): string | null }, 'routeWorkspaceId').mockReturnValue('ws-1');
    let resolveList!: (value: unknown[]) => void;
    const pending = new Promise<never[]>((resolve) => (resolveList = resolve as never));
    api.listWorkspaces.mockReturnValueOnce(pending);
    const refreshing = page.refresh();
    await Promise.resolve();

    service.noteComposerDraft({ text: 'typed before the route applies', attachments: [] });
    window.dispatchEvent(new Event('pagehide'));
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(read('ws-1', 'source')).toContain('typed before the route applies');
    resolveList([{ workspaceId: 'ws-1', title: 'Workspace one' }]);
    await refreshing;
  });

  it('keeps the stored draft and saves new text when the workspace list fails', async () => {
    build('ws-1', 'source');
    saveDraft(localStorage, 'ws-1', 'source', 'saved draft one');
    page.workspaces.set([]);
    api.listWorkspaces.mockRejectedValueOnce(new Error('list failed'));
    const navigateByUrl = TestBed.inject(Router).navigateByUrl as unknown as ReturnType<typeof vi.fn>;
    navigateByUrl.mockClear();
    await page.refresh();

    service.noteComposerDraft({ text: 'typed while list failed', attachments: [] });
    window.dispatchEvent(new Event('pagehide'));
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(read('ws-1', 'source')).toContain('typed while list failed');
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('keeps the stored draft, saves new text and stays on the page when the list is empty for a moment', async () => {
    build('ws-1', 'source');
    saveDraft(localStorage, 'ws-1', 'source', 'saved draft one');
    api.listWorkspaces.mockResolvedValueOnce([]);
    const navigateByUrl = TestBed.inject(Router).navigateByUrl as unknown as ReturnType<typeof vi.fn>;
    navigateByUrl.mockClear();
    await page.refresh();

    service.noteComposerDraft({ text: 'typed with an empty list', attachments: [] });
    window.dispatchEvent(new Event('pagehide'));
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(read('ws-1', 'source')).toContain('typed with an empty list');
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('reads the conversation of an orchestration address and does not rest', async () => {
    build('ws-1', null);
    const router = TestBed.inject(Router);
    Object.defineProperty(router, 'url', {
      value: '/orchestration/ws-1?sessionId=orchestration-1',
      configurable: true,
    });
    const inner = page as unknown as { isWorkspaceUrl(url: string): boolean; applyRouteSelection(): Promise<void> };
    expect(inner.isWorkspaceUrl('/orchestration/ws-1?sessionId=orchestration-1')).toBe(true);
    vi.spyOn(page, 'routeSelection').mockReturnValue({
      workspaceId: 'ws-1',
      sessionId: 'orchestration-1',
      split: null,
      splitWorkspace: null,
    });

    await inner.applyRouteSelection();

    const panes = TestBed.inject(DcfHarnessPanesService);
    expect(panes.onPage()).toBe(true);
    expect(panes.paneInfos()[0]).toMatchObject({
      workspaceId: 'ws-1',
      sessionId: 'orchestration-1',
      hasObjects: true,
    });
    expect(service.activeSessionId()).toBe('orchestration-1');
  });

  it('leaves an empty successful route selection on the page instead of treating it as removed', async () => {
    build('ws-1', 'source');
    api.listWorkspaces.mockResolvedValueOnce([]);
    await page.refresh();
    const inner = page as unknown as { routeSelection(): unknown; isWorkspaceUrl(): boolean; applyRouteSelection(): Promise<void> };
    vi.spyOn(inner, 'routeSelection').mockReturnValue({ workspaceId: 'ws-1', sessionId: 'source' });
    vi.spyOn(inner, 'isWorkspaceUrl').mockReturnValue(true);
    const navigateByUrl = TestBed.inject(Router).navigateByUrl as unknown as ReturnType<typeof vi.fn>;
    navigateByUrl.mockClear();

    await inner.applyRouteSelection();

    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(service.activeWorkspaceId()).toBe('ws-1');
  });

  it('keeps the draft and stays on the page when a settled successful list lacks the open workspace', async () => {
    build('ws-1', 'source');
    saveDraft(localStorage, 'ws-1', 'source', 'draft of a workspace missing from the list');
    api.listWorkspaces.mockResolvedValueOnce([{ workspaceId: 'ws-2', title: 'Workspace two' }] as never);
    const navigateByUrl = TestBed.inject(Router).navigateByUrl as unknown as ReturnType<typeof vi.fn>;
    navigateByUrl.mockClear();

    await page.refresh();

    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(read('ws-1', 'source')).toContain('draft of a workspace missing from the list');
    service.noteComposerDraft({ text: 'typed after the list omitted it', attachments: [] });
    window.dispatchEvent(new Event('pagehide'));
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(read('ws-1', 'source')).toContain('typed after the list omitted it');
  });

  it('redirects a truly gone workspace address to /home while keeping its draft', async () => {
    build('ws-1', 'source');
    saveDraft(localStorage, 'ws-gone', 'source', 'draft of a truly gone workspace');
    page.workspaces.set([{ workspaceId: 'ws-2', title: 'Workspace two' }] as never);
    service.activeWorkspaceId.set(null);
    service.activeSessionId.set(null);
    vi.spyOn(page as unknown as { routeWorkspaceId(): string | null }, 'routeWorkspaceId').mockReturnValue('ws-gone');
    api.listWorkspaces.mockResolvedValueOnce([{ workspaceId: 'ws-2', title: 'Workspace two' }] as never);
    const inner = page as unknown as { isWorkspaceUrl(): boolean; applyRouteSelection(): Promise<void> };
    vi.spyOn(inner, 'isWorkspaceUrl').mockReturnValue(true);
    const navigateByUrl = TestBed.inject(Router).navigateByUrl as unknown as ReturnType<typeof vi.fn>;
    navigateByUrl.mockClear();
    await page.refresh();

    await inner.applyRouteSelection();

    await vi.waitFor(() => expect(navigateByUrl).toHaveBeenCalledWith('/home'));
    expect(toastError).toHaveBeenCalledWith('harness.workspace.route.unknownWorkspace');
    expect(read('ws-gone', 'source')).toContain('draft of a truly gone workspace');
    window.dispatchEvent(new Event('pagehide'));
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(read('ws-gone', 'source')).toContain('draft of a truly gone workspace');
  });

  it('redirects a truly gone workspace even when the route selected it before the list arrived', async () => {
    build('ws-gone', 'source');
    saveDraft(localStorage, 'ws-gone', 'source', 'draft of a workspace gone before the tab opened');
    api.listWorkspaces.mockResolvedValueOnce([{ workspaceId: 'ws-2', title: 'Workspace two' }] as never);
    await page.refresh();
    const inner = page as unknown as {
      routeSelection(): unknown;
      isWorkspaceUrl(): boolean;
      applyRouteSelection(): Promise<void>;
    };
    vi.spyOn(inner, 'routeSelection').mockReturnValue({ workspaceId: 'ws-gone', sessionId: 'source' });
    vi.spyOn(inner, 'isWorkspaceUrl').mockReturnValue(true);
    const navigateByUrl = TestBed.inject(Router).navigateByUrl as unknown as ReturnType<typeof vi.fn>;
    navigateByUrl.mockClear();

    await inner.applyRouteSelection();

    await vi.waitFor(() => expect(navigateByUrl).toHaveBeenCalledWith('/home'));
    expect(toastError).toHaveBeenCalledWith('harness.workspace.route.unknownWorkspace');
    expect(read('ws-gone', 'source')).toContain('draft of a workspace gone before the tab opened');
  });

  it('clears an explicit removal when the workspace reappears in a later successful list', async () => {
    build('ws-1', 'source');
    page.workspaces.set([{ workspaceId: 'ws-1', title: 'Workspace one' }] as never);
    const navigateByUrl = TestBed.inject(Router).navigateByUrl as unknown as ReturnType<typeof vi.fn>;
    navigateByUrl.mockClear();
    notify({ type: 'workspace-removed', workspaceId: 'ws-1' });
    await vi.waitFor(() => expect(navigateByUrl).toHaveBeenCalledWith('/home'));
    expect(service.activeWorkspaceId()).toBeNull();

    api.listWorkspaces.mockResolvedValueOnce([{ workspaceId: 'ws-1', title: 'Workspace one' }] as never);
    await page.refresh();
    expect(page.workspaces().map((workspace) => workspace.workspaceId)).toContain('ws-1');
    navigateByUrl.mockClear();
    const inner = page as unknown as {
      routeSelection(): unknown;
      isWorkspaceUrl(): boolean;
      applyRouteSelection(): Promise<void>;
    };
    vi.spyOn(inner, 'routeSelection').mockReturnValue({ workspaceId: 'ws-1', sessionId: null });
    vi.spyOn(inner, 'isWorkspaceUrl').mockReturnValue(true);
    await inner.applyRouteSelection();
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(service.activeWorkspaceId()).toBe('ws-1');

    service.activeSessionId.set('source');
    service.noteComposerDraft({ text: 'written after the workspace reappeared', attachments: [] });
    window.dispatchEvent(new Event('pagehide'));
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(read('ws-1', 'source')).toContain('written after the workspace reappeared');
  });

  it('leaves the page at once with a removed notice when another tab removes the open workspace', async () => {
    build('ws-1', 'source');
    page.openTabs.set([{ sessionId: 'source', title: 'Source' }]);
    service.noteComposerDraft({ text: 'draft in removed workspace', attachments: [] });
    await waitForDraft('ws-1', 'source', 'draft in removed workspace');
    engine.running.set(true);
    await service.sendMessage('queued in removed workspace');
    expect(localStorage.getItem(workspaceQueueStorageKey('source'))).not.toBeNull();
    const navigateByUrl = TestBed.inject(Router).navigateByUrl as unknown as ReturnType<typeof vi.fn>;
    navigateByUrl.mockClear();

    notify({ type: 'workspace-removed', workspaceId: 'ws-1' });

    await vi.waitFor(() => expect(navigateByUrl).toHaveBeenCalledWith('/home'));
    expect(toastError).toHaveBeenCalledWith('harness.workspace.route.removedWorkspace');
    expect(service.activeWorkspaceId()).toBeNull();
    expect(service.activeSessionId()).toBeNull();
    expect(page.workspaces().some((workspace) => workspace.workspaceId === 'ws-1')).toBe(false);
    expect(read('ws-1', 'source')).toBeNull();
    expect(localStorage.getItem(workspaceQueueStorageKey('source'))).toBeNull();
    expect(service.queued()).toEqual([]);
    expect(engine.reset).toHaveBeenCalled();

    service.noteComposerDraft({ text: 'typed after removal', attachments: [] });
    window.dispatchEvent(new Event('pagehide'));
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(read('ws-1', 'source')).toBeNull();
  });

  it('keeps the open workspace and draft when another tab removes a different workspace', () => {
    build('ws-1', 'source');
    service.noteComposerDraft({ text: 'safe draft', attachments: [] });
    const navigateByUrl = TestBed.inject(Router).navigateByUrl as unknown as ReturnType<typeof vi.fn>;
    navigateByUrl.mockClear();

    notify({ type: 'workspace-removed', workspaceId: 'ws-2' });

    expect(service.activeWorkspaceId()).toBe('ws-1');
    expect(page.workspaces().some((workspace) => workspace.workspaceId === 'ws-2')).toBe(false);
    expect(toastError).not.toHaveBeenCalled();
    expect(navigateByUrl).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('pagehide'));
    expect(read('ws-1', 'source')).toContain('safe draft');
  });

  it('C12 opens in the second pane, and never makes a third', async () => {
    build('ws-1', 'source');
    const panes = TestBed.inject(DcfHarnessPanesService);
    const navigate = TestBed.inject(Router).navigate as unknown as ReturnType<typeof vi.fn>;
    await panes.openSplit('child', undefined, 'ws-1');
    expect(panes.count()).toBe(2);
    expect(panes.focusedIndex()).toBe(1);
    expect(panes.focused().activeSessionId()).toBe('child');
    expect(navigate).toHaveBeenLastCalledWith(['/workspace', 'ws-1'], {
      queryParams: { sessionId: 'source', split: 'child' },
    });
    await panes.openSplit('third', undefined, 'ws-1');
    expect(panes.count()).toBe(2);
    expect(panes.paneInfos().map((pane) => pane.sessionId)).toContain('third');
    expect(panes.paneInfos().map((pane) => pane.sessionId)).toContain('child');
    expect(panes.paneInfos().map((pane) => pane.sessionId)).not.toContain('source');
    expect(panes.paneInfos().filter((pane) => pane.focused)).toHaveLength(1);
  });

  it('C13 never shows a conversation twice', async () => {
    build('ws-1', 'source');
    const panes = TestBed.inject(DcfHarnessPanesService);
    await panes.openSplit('child', undefined, 'ws-1');
    await panes.openSplit('source', undefined, 'ws-1');
    expect(panes.count()).toBe(2);
    expect(panes.focusedIndex()).toBe(0);
    await panes.applyAddress({ workspaceId: 'ws-1', sessionId: 'source', split: 'source' });
    expect(panes.count()).toBe(1);
    const navigate = TestBed.inject(Router).navigate as unknown as ReturnType<typeof vi.fn>;
    expect(navigate).toHaveBeenLastCalledWith(['/workspace', 'ws-1'], { queryParams: { sessionId: 'source' } });
  });

  it('C14 opens in the pane with the focus', async () => {
    build('ws-1', 'source');
    const panes = TestBed.inject(DcfHarnessPanesService);
    await panes.openSplit('child', undefined, 'ws-1');
    const first = panes.conversationAt(0);
    const second = panes.focused();
    await page.selectWorkspace('ws-2');
    expect(second.activeWorkspaceId()).toBe('ws-2');
    expect(second.activeSessionId()).toBeTruthy();
    expect(second.activeSessionId()).not.toBe(second.draftSessionId());
    expect(second.draftSessionId()).toBeNull();
    expect(first.activeWorkspaceId()).toBe('ws-1');
    expect(first.activeSessionId()).toBe('source');
    expect(panes.focusedIndex()).toBe(1);
  });

  it('C15 gives back the two panes of an address', async () => {
    build('ws-1', 'source');
    const panes = TestBed.inject(DcfHarnessPanesService);
    await panes.openSplit('child', undefined, 'ws-1');
    await panes.applyAddress({
      workspaceId: 'ws-1',
      sessionId: 'source',
      split: 'child',
      splitWorkspace: 'ws-2',
    });
    expect(panes.count()).toBe(2);
    expect(panes.focusedIndex()).toBe(0);
    expect(panes.paneInfos()[1]).toMatchObject({ workspaceId: 'ws-2', sessionId: 'child' });
    await panes.focusPane(1);
    expect(panes.focused().activeWorkspaceId()).toBe('ws-2');
    build('ws-1', 'source');
    const secondRun = TestBed.inject(DcfHarnessPanesService);
    await secondRun.openSplit('child', undefined, 'ws-1');
    await secondRun.focusPane(1);
    const navigate = TestBed.inject(Router).navigate as unknown as ReturnType<typeof vi.fn>;
    navigate.mockClear();
    await page.selectWorkspace('ws-2');
    const created = secondRun.focused().activeSessionId();
    expect(created).toBeTruthy();
    expect(navigate).toHaveBeenLastCalledWith(['/workspace', 'ws-1'], {
      queryParams: { sessionId: 'source', split: created, splitWorkspace: 'ws-2' },
    });
  });

  it('C16 follows the history of the browser', async () => {
    build('ws-1', 'source');
    const panes = TestBed.inject(DcfHarnessPanesService);
    await panes.applyAddress({ workspaceId: 'ws-1', sessionId: 'source', split: 'child' });
    expect(panes.count()).toBe(2);
    await panes.applyAddress({ workspaceId: 'ws-1', sessionId: 'source' });
    expect(panes.count()).toBe(1);
    await panes.applyAddress({ workspaceId: 'ws-1', sessionId: 'source', split: 'child' });
    expect(panes.count()).toBe(2);
  });

  it('C18 closes a pane and stops nothing', async () => {
    build('ws-1', 'source');
    const panes = TestBed.inject(DcfHarnessPanesService);
    const navigate = TestBed.inject(Router).navigate as unknown as ReturnType<typeof vi.fn>;
    await panes.openSplit('child', undefined, 'ws-1');
    const first = panes.conversationAt(0);
    engine.running.set(true);
    await page.closePane(1);
    expect(panes.count()).toBe(1);
    expect(panes.focused()).toBe(first);
    expect(panes.focused().activeSessionId()).toBe('source');
    expect(engine.running()).toBe(true);
    expect(navigate).toHaveBeenLastCalledWith(['/workspace', 'ws-1'], { queryParams: { sessionId: 'source' } });

    await panes.openSplit('child', undefined, 'ws-1');
    const second = panes.focused();
    await page.closePane(0);
    expect(panes.count()).toBe(1);
    expect(panes.focused()).toBe(second);
    expect(second.activeSessionId()).toBe('child');
    expect(engine.running()).toBe(true);
    expect(navigate).toHaveBeenLastCalledWith(['/workspace', 'ws-1'], { queryParams: { sessionId: 'child' } });
  });

  it('C19 a conversation that is gone closes its pane', async () => {
    build('ws-1', 'source');
    const panes = TestBed.inject(DcfHarnessPanesService);
    await panes.openSplit('child', undefined, 'ws-1');
    page.forgetArchivedSession('source');
    expect(panes.count()).toBe(1);
    expect(panes.focused().activeSessionId()).toBe('child');
    await panes.openSplit('source', undefined, 'ws-1');
    notify({ type: 'workspace-removed', workspaceId: 'ws-1' });
    const navigateByUrl = TestBed.inject(Router).navigateByUrl as unknown as ReturnType<typeof vi.fn>;
    await vi.waitFor(() => expect(navigateByUrl).toHaveBeenCalledWith('/home'));
    expect(page.activeWorkspaceId()).toBeNull();
  });

  it('C20 asks about unsaved files once', async () => {
    const guard = vi.fn(async () => true);
    const stop = registerRightPanelLeaveGuard(guard);
    try {
      build('ws-1', 'source');
      const panes = TestBed.inject(DcfHarnessPanesService);
      await page.selectWorkspace('ws-2');
      expect(guard).toHaveBeenCalledTimes(1);
      guard.mockClear();
      await panes.openSplit('child', undefined, 'ws-2');
      await panes.focusPane(0);
      await panes.focusPane(1);
      await panes.applyAddress({
        workspaceId: 'ws-2',
        sessionId: 'child',
        split: 'other',
        splitWorkspace: 'ws-1',
      });
      expect(guard).not.toHaveBeenCalled();
    } finally {
      stop();
    }
  });

  it('[C66] shares model favourites with the chat service and loads models from the chat catalogue', async () => {
    build('ws-1', 'source');
    const favourites = TestBed.inject(DcfHarnessChatModelFavoritesService);
    page.toggleFavorite({ provider: 'openai', model: 'gpt-5' });
    expect(favourites.favorites()).toEqual([{ provider: 'openai', model: 'gpt-5' }]);
    expect(page.favorites()).toEqual([{ provider: 'openai', model: 'gpt-5' }]);
    expect(JSON.parse(localStorage.getItem('dcf-harness.chat.model-favorites') ?? 'null')).toEqual([
      { provider: 'openai', model: 'gpt-5' },
    ]);
    api.aiProviders.mockResolvedValueOnce([
      { id: 'openai', label: 'OpenAI', models: ['gpt-5'], modelCapabilities: { 'gpt-5': { contextWindow: 128000 } } },
    ] as never);
    await page.loadModels();
    expect(page.models()).toEqual([
      expect.objectContaining({ id: 'gpt-5', provider: 'OpenAI', providerId: 'openai', contextWindow: 128000 }),
    ]);
    const source = readFileSync(resolve(__dirname, 'workspace.service.ts'), 'utf8');
    expect(source).toMatch(
      /import\s*\{[^}]*\bDcfHarnessChatModelFavoritesService\b[^}]*\}\s*from\s*['"]@decaf-ts\/harness-chat\/ui\/shell['"]/
    );
    expect(source).toMatch(/import\s*\{[^}]*\bmodelsOf\b[^}]*\}\s*from\s*['"]@decaf-ts\/harness-chat\/ui\/shell['"]/);
    expect(source).not.toMatch(/function\s+modelsOf\b/);
    expect(source).not.toMatch(/function\s+loadFavorites\b/);
    expect(source).not.toMatch(/function\s+saveFavorites\b/);
    expect(source).not.toMatch(/MODEL_FAVORITES_STORAGE_KEY/);
    expect(source).not.toMatch(/dcf-harness\.chat\.model-favorites/);
  });
});
