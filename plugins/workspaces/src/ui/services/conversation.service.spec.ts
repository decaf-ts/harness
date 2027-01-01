/**
 * @module harness-workspaces/ui/services/conversation.service.spec
 * @summary One conversation: approvals, questions, turns, transcript, queue, worktree move, model and goal of {@link DcfHarnessConversationService}.
 */
import { inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { NgxTranslateService, getNgxToast } from '@decaf-ts/for-angular';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HARNESS_CHAT_ENGINE, provideHarnessChat } from '@decaf-ts/harness-chat/ui/shell';
import { GenuiActionEvents } from '@decaf-ts/harness-core/ui/common';
import { HARNESS_WORKSPACE_API } from '@decaf-ts/harness-core/ui/common';
import { HARNESS_WORKSPACE_NOTICES } from '@decaf-ts/harness-core/ui/common';
import { HARNESS_SESSION_FOLLOWER } from '@decaf-ts/harness-core/ui/common';
import { HARNESS_PROVIDERS_API } from '@decaf-ts/harness-core/ui/common';
import { registerNewSessionIsolation } from '@decaf-ts/harness-core/ui/common';
import { registerNewSessionCreator } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessComposerInsertService } from '@decaf-ts/harness-core/ui/common';
import { WorkspaceService } from './workspace.service';
import { DcfHarnessPanesService } from './panes.service';
import { DcfHarnessDraftsService } from './drafts.service';
import { onRightPanelSessionEnd } from '@decaf-ts/harness-side-panel/ui/registry';
import { workspaceQueueStorageKey } from '../helpers/workspace-queue-state';
import { loadFastMode, hasFastModeChoice, workspaceFastModeStorageKey } from '../helpers/workspace-fast-state';
import {
  loadStoredDraft,
  saveDraft,
  workspaceDraftStorageKey,
} from '../helpers/workspace-draft-state';
import { mergeActionTranscript, mergeCommandTranscript, sessionTranscript } from '../helpers/harness-session-transcript';
import type { HarnessChatEngine } from '@decaf-ts/harness-chat/ui/shell';

const TABS = [
  { sessionId: 'before', title: 'Before' },
  { sessionId: 'source', title: 'Conversation' },
  { sessionId: 'after', title: 'After' },
];

function row(sessionId: string, title: string): Record<string, unknown> {
  return { sessionId, title, workspaceId: 'ws-1', status: 'active' };
}

describe('DcfHarnessConversationService fork and rewind', () => {
  let service: ReturnType<DcfHarnessPanesService['focused']>;
  let page: WorkspaceService;
  let navigate: ReturnType<typeof vi.fn>;
  let error: ReturnType<typeof signal<string | null>>;
  let notify: (notice: { type: string; sessionId: string }) => void;
  const api = {
    listWorkspaces: vi.fn(),
    getSession: vi.fn(),
    history: vi.fn(),
    branch: vi.fn(),
    pendingInteractions: vi.fn(),
    answerInteraction: vi.fn(),
    cancelInteraction: vi.fn(),
    terminalInteractions: vi.fn(),
    answerTerminalInteraction: vi.fn(),
    cancelTerminalInteraction: vi.fn(),
    sessionPermission: vi.fn(),
    selectSessionPermission: vi.fn(),
    sessionApprovals: vi.fn(),
    respondApproval: vi.fn(),
    approvalAccess: vi.fn(),
    forkSession: vi.fn(),
    rewindSession: vi.fn(),
  };

  beforeEach(() => {
    api.getSession.mockReset().mockImplementation(async (id: string) => row(id, 'Conversation'));
    api.history.mockReset().mockResolvedValue([
      { id: 'source:3', sessionId: 'source', seq: 3, type: 'assistant/message', payload: {}, ts: 3 },
      { id: 'source:5', sessionId: 'source', seq: 5, type: 'user/message', payload: { id: 'user-2' }, ts: 5 },
    ]);
    api.branch.mockReset().mockResolvedValue({ branch: null });
    api.pendingInteractions.mockReset().mockResolvedValue([]);
    api.answerInteraction.mockReset().mockResolvedValue({});
    api.cancelInteraction.mockReset().mockResolvedValue({});
    api.terminalInteractions.mockReset().mockResolvedValue([]);
    api.sessionPermission.mockReset().mockResolvedValue({ mode: 'edits', enforced: true });
    api.selectSessionPermission.mockReset();
    api.sessionApprovals.mockReset().mockResolvedValue([]);
    api.respondApproval.mockReset().mockResolvedValue({});
    api.approvalAccess.mockReset().mockResolvedValue({ secret: 'token' });
    api.forkSession.mockReset().mockResolvedValue({ sessionId: 'child' });
    api.rewindSession.mockReset().mockResolvedValue({ childSessionId: 'child' });
    error = signal<string | null>(null);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: HARNESS_WORKSPACE_API, useValue: api },
        { provide: HARNESS_PROVIDERS_API, useValue: api },
        {
          provide: HARNESS_WORKSPACE_NOTICES,
          useValue: { onNotice: (listener: typeof notify) => ((notify = listener), () => undefined), onConnected: () => () => undefined },
        },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
        {
          provide: HARNESS_CHAT_ENGINE,
          useValue: { running: signal(false), error, reset: vi.fn(), configure: vi.fn(), transcript: () => null },
        },
      ],
    });
    page = TestBed.inject(WorkspaceService);
    service = TestBed.inject(DcfHarnessPanesService).focused();
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true) as never;
    service.activeWorkspaceId.set('ws-1');
    service.activeSessionId.set('source');
    page.openTabs.set(TABS);
  });

  // A typed token is kept for the tab: without this it reaches the specs that run after in the same worker.
  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    delete (globalThis as Record<string, unknown>)['HARNESS_APPROVAL_TOKEN'];
  });

  it('shows the mode the server applies, and asks for what the server wants to widen it', async () => {
    api.selectSessionPermission.mockRejectedValueOnce({ code: 401 });
    service.selectApprovalMode('full');
    await vi.waitFor(() => expect(service.approvalSecret()).toBe('token'));
    expect(service.approvalMode()).toBe('edits');

    api.selectSessionPermission.mockResolvedValueOnce({ mode: 'full', enforced: false });
    service.submitApprovalSecret('secret');
    await vi.waitFor(() => expect(service.approvalMode()).toBe('full'));
    expect(api.selectSessionPermission).toHaveBeenLastCalledWith('source', 'full');
  });

  it('repeats a widening with the PIN for that call only, and says why a wrong one failed', async () => {
    api.approvalAccess.mockResolvedValue({ secret: 'pin' });
    api.selectSessionPermission.mockRejectedValueOnce({ code: 401 });
    service.selectApprovalMode('full');
    await vi.waitFor(() => expect(service.approvalSecret()).toBe('pin'));

    api.selectSessionPermission.mockRejectedValueOnce({ code: 401, message: 'Wrong PIN' });
    service.submitApprovalSecret('0000');
    await vi.waitFor(() => expect(error()).toBe('Wrong PIN'));
    expect(service.approvalSecret()).toBe('pin');

    api.selectSessionPermission.mockResolvedValueOnce({ mode: 'full', enforced: false });
    service.submitApprovalSecret('4821');
    await vi.waitFor(() => expect(service.approvalMode()).toBe('full'));
    expect(api.selectSessionPermission).toHaveBeenLastCalledWith('source', 'full', { credential: { pin: '4821' } });
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('4821');
  });

  it('applies the default mode with the first message of a new conversation, and only there', async () => {
    const chat = TestBed.inject(HARNESS_CHAT_ENGINE) as unknown as { send: ReturnType<typeof vi.fn>; sessionId?: string };
    chat.send = vi.fn().mockResolvedValue(undefined);
    api.selectSessionPermission.mockImplementation(async (_id: string, mode: string) => ({ mode, enforced: true }));
    service.setNewSessionMode('agent');
    await service.sendMessage('in a conversation that exists');
    expect(api.selectSessionPermission).not.toHaveBeenCalled();

    await service.newSession();
    const id = service.activeSessionId()!;
    TestBed.tick();
    await vi.waitFor(() => expect(service.approvalMode()).toBe('agent'));
    expect(api.selectSessionPermission).not.toHaveBeenCalled();
    await service.sendMessage('first');
    expect(api.selectSessionPermission).toHaveBeenCalledExactlyOnceWith(id, 'agent');
    await service.sendMessage('second');
    expect(api.selectSessionPermission).toHaveBeenCalledTimes(1);

    await service.newSession();
    service.selectApprovalMode('auto');
    await service.sendMessage('chosen by hand');
    expect(api.selectSessionPermission).toHaveBeenLastCalledWith(service.activeSessionId(), 'auto');
    expect(api.selectSessionPermission).toHaveBeenCalledTimes(2);
  });

  it('queues a message during a turn, or stops the turn and sends it next', async () => {
    const chat = TestBed.inject(HARNESS_CHAT_ENGINE) as unknown as { cancel: ReturnType<typeof vi.fn>; running: ReturnType<typeof signal<boolean>> };
    chat.cancel = vi.fn().mockResolvedValue(undefined);
    chat.running.set(true);
    await service.sendMessage('later');
    expect(chat.cancel).not.toHaveBeenCalled();
    await service.sendMessage('now', [], true);
    expect(chat.cancel).toHaveBeenCalledTimes(1);
    expect(service.queued().map(({ text }) => text)).toEqual(['now', 'later']);
  });

  it('never applies the waiting mode to a conversation opened after the request', async () => {
    api.selectSessionPermission.mockRejectedValue({ code: 401 });
    service.selectApprovalMode('full');
    await vi.waitFor(() => expect(service.approvalSecret()).toBe('token'));
    api.selectSessionPermission.mockClear();

    service.activeSessionId.set('child');
    service.submitApprovalSecret('secret');
    expect(api.selectSessionPermission).not.toHaveBeenCalled();
    TestBed.tick();
    expect(service.approvalSecret()).toBeNull();

    service.activeSessionId.set('source');
    service.selectApprovalMode('full');
    service.activeSessionId.set('child');
    await new Promise((resolve) => setTimeout(resolve));
    expect(service.approvalSecret()).toBeNull();
  });

  it('keeps the answer of a selection when the mode is read while it is on its way', async () => {
    await service.selectWorkspace('ws-1');
    service.activeSessionId.set('source');
    TestBed.tick();
    let answer!: (view: { mode: string; enforced: boolean }) => void;
    api.selectSessionPermission.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    service.selectApprovalMode('agent');
    // The server still answers the old mode until the selection is stored.
    const chat = TestBed.inject(HARNESS_CHAT_ENGINE);
    (chat.running as ReturnType<typeof signal<boolean>>).set(true);
    TestBed.tick();
    (chat.running as ReturnType<typeof signal<boolean>>).set(false);
    TestBed.tick();
    api.sessionPermission.mockResolvedValue({ mode: 'agent', enforced: true });
    answer({ mode: 'agent', enforced: true });
    await vi.waitFor(() => expect(service.approvalMode()).toBe('agent'));
  });

  it('never shows the mode of the previous conversation as the one of the next', async () => {
    api.sessionPermission.mockResolvedValue({ mode: 'full', enforced: true });
    TestBed.tick();
    await vi.waitFor(() => expect(service.approvalMode()).toBe('full'));
    api.sessionPermission.mockRejectedValueOnce(new Error('offline'));
    api.sessionPermission.mockResolvedValue({ mode: 'agent', enforced: true });
    service.activeSessionId.set('child');
    TestBed.tick();
    await vi.waitFor(() => expect(service.approvalMode()).toBe('edits'));
    // Read again by the next poll.
    await vi.waitFor(() => expect(service.approvalMode()).toBe('agent'), { timeout: 4000 });
  });

  it('stops polling the terminal plugin once it answers 404', async () => {
    api.terminalInteractions.mockRejectedValue({ code: 404 });
    TestBed.tick();
    await vi.waitFor(() => expect(api.sessionApprovals.mock.calls.length).toBeGreaterThan(1), { timeout: 4000 });
    expect(api.terminalInteractions).toHaveBeenCalledTimes(1);
    // The next conversation asks again: the plugin may have been turned on.
    service.activeSessionId.set('child');
    TestBed.tick();
    await vi.waitFor(() => expect(api.terminalInteractions).toHaveBeenCalledTimes(2));
  });

  it('keeps polling the terminal plugin after any other failure', async () => {
    api.terminalInteractions.mockRejectedValue({ code: 500 });
    TestBed.tick();
    await vi.waitFor(() => expect(api.terminalInteractions.mock.calls.length).toBeGreaterThan(1), { timeout: 4000 });
  });

  it('shows and answers the approval a tool is waiting for', async () => {
    api.sessionApprovals.mockResolvedValue([{ id: 'a1', tool: 'shell', args: {}, createdAt: 1 }]);
    TestBed.tick();
    await vi.waitFor(() => expect(service.pendingApproval()?.id).toBe('a1'));

    api.sessionApprovals.mockResolvedValue([]);
    await expect(service.answerApproval('a1', true)).resolves.toBe(true);
    expect(api.respondApproval).toHaveBeenCalledWith('a1', { approved: true });
  });

  it('says plainly when an approval waits at the computer', async () => {
    const message = 'This approval waits for the person at the computer.';
    api.sessionApprovals.mockResolvedValue([{ id: 'a1', tool: 'browser_goto', args: {}, createdAt: 1 }]);
    TestBed.tick();
    await vi.waitFor(() => expect(service.pendingApproval()?.id).toBe('a1'));
    api.respondApproval.mockRejectedValueOnce({ code: 403, message });
    await expect(service.answerApproval('a1', true)).resolves.toBe(false);
    expect(error()).toBe(message);
  });

  it('gives the card the reason the server asks for', async () => {
    const reason = '"link" goes through a link that leads outside the workspace.';
    api.sessionApprovals.mockResolvedValue([{ id: 'a1', tool: 'fs_write', args: {}, reason, createdAt: 1 }]);
    TestBed.tick();
    await vi.waitFor(() => expect(service.pendingApproval()?.payload?.['reason']).toBe(reason));
  });

  it('sends the text of a denial as its reason, within the limit of the server', async () => {
    api.sessionApprovals.mockResolvedValue([{ id: 'a1', tool: 'shell', args: {}, createdAt: 1 }]);
    TestBed.tick();
    await vi.waitFor(() => expect(service.pendingApproval()?.id).toBe('a1'));

    await expect(service.answerApproval('a1', false, 'x'.repeat(600))).resolves.toBe(true);
    expect(api.respondApproval).toHaveBeenCalledWith('a1', { approved: false, reason: 'x'.repeat(512) });
  });

  describe('question of the agent', () => {
    const question = { id: 'q1', sessionId: 'source', kind: 'question', status: 'pending', payload: { questions: [{ question: 'Which?' }] }, createdAt: 2, updatedAt: 2 };
    const answer = { answers: [{ selected: [], custom: 'this' }] };
    beforeEach(async () => {
      api.answerTerminalInteraction.mockReset().mockResolvedValue({});
      api.cancelTerminalInteraction.mockReset().mockResolvedValue({});
      api.terminalInteractions.mockResolvedValue([
        { ...question, id: 'other', sessionId: 'another' },
        { ...question, id: 'done', status: 'answered' },
        question,
        { ...question, id: 'ap', kind: 'approval', payload: { toolName: 'shell' }, createdAt: 3 },
      ]);
      TestBed.tick();
      await vi.waitFor(() => expect(service.pendingQuestion()?.id).toBe('q1'));
    });

    it('is read with the approvals of the open conversation, and kept apart from them', () => {
      expect(service.pendingQuestions().map((entry) => entry.id)).toEqual(['q1']);
      expect(service.pendingApprovals().map((entry) => entry.id)).toEqual(['ap']);
    });

    it('is answered and cancelled through the routes of the terminal plugin', async () => {
      api.terminalInteractions.mockResolvedValue([]);
      await service.answerQuestion('q1', answer);
      expect(api.answerTerminalInteraction).toHaveBeenCalledExactlyOnceWith('q1', answer, undefined, { quiet: true });
      expect(service.pendingQuestion()).toBeNull();
      await service.answerQuestion('q2', null);
      expect(api.cancelTerminalInteraction).toHaveBeenCalledExactlyOnceWith('q2', undefined, { kind: 'question', quiet: true });
    });

    it('stays after a failed answer, and leaves when the server no longer has it', async () => {
      api.answerTerminalInteraction.mockRejectedValue(new Error('offline'));
      await expect(service.answerQuestion('q1', answer)).rejects.toThrow('offline');
      expect(service.pendingQuestion()?.id).toBe('q1');
      api.terminalInteractions.mockResolvedValue([]);
      await expect(service.answerQuestion('q1', answer)).rejects.toThrow('offline');
      await vi.waitFor(() => expect(service.pendingQuestion()).toBeNull());
    });

    it('stays when a poll fails', async () => {
      api.terminalInteractions.mockClear().mockRejectedValue({ code: 500 });
      await vi.waitFor(() => expect(api.terminalInteractions).toHaveBeenCalled(), { timeout: 4000 });
      await new Promise((resolve) => setTimeout(resolve));
      expect(service.pendingQuestion()?.id).toBe('q1');
    });

    it('leaves with its conversation', () => {
      service.activeSessionId.set(null);
      TestBed.tick();
      expect(service.pendingQuestion()).toBeNull();
    });
  });

  describe('core question of the agent', () => {
    const question = { id: 'core-q1', sessionId: 'source', kind: 'question', status: 'pending', payload: { questions: [{ question: 'Core?' }] }, createdAt: 1, updatedAt: 1 };
    const second = { ...question, id: 'core-q2', createdAt: 2, updatedAt: 2 };
    const answer = { answers: [{ selected: [], custom: 'core answer' }] };

    beforeEach(async () => {
      api.pendingInteractions.mockResolvedValue([question, second]);
      api.answerInteraction.mockReset().mockResolvedValue({});
      api.cancelInteraction.mockReset().mockResolvedValue({});
      TestBed.tick();
      await vi.waitFor(() => expect(service.pendingQuestion()?.id).toBe('core-q1'));
    });

    it('is read from the core source and answered and cancelled through the core routes', async () => {
      expect(api.pendingInteractions).toHaveBeenCalledWith('source', { quiet: true });
      await service.answerQuestion('core-q1', answer);
      expect(api.answerInteraction).toHaveBeenCalledExactlyOnceWith('core-q1', answer, undefined, { quiet: true });
      expect(api.answerTerminalInteraction).not.toHaveBeenCalled();

      await service.answerQuestion('core-q2', null);
      expect(api.cancelInteraction).toHaveBeenCalledExactlyOnceWith('core-q2', undefined, { kind: 'question', quiet: true });
    });

    it('stays after a failed answer, and leaves when the server no longer has it', async () => {
      api.answerInteraction.mockRejectedValue(new Error('offline'));
      await expect(service.answerQuestion('core-q1', answer)).rejects.toThrow('offline');
      expect(service.pendingQuestion()?.id).toBe('core-q1');
      api.pendingInteractions.mockResolvedValue([]);
      await expect(service.answerQuestion('core-q1', answer)).rejects.toThrow('offline');
      await vi.waitFor(() => expect(service.pendingQuestion()).toBeNull());
    });

    it('stays when the core source fails to poll', async () => {
      api.pendingInteractions.mockClear().mockRejectedValue({ code: 500 });
      await vi.waitFor(() => expect(api.pendingInteractions).toHaveBeenCalled(), { timeout: 4000 });
      await new Promise((resolve) => setTimeout(resolve));
      expect(service.pendingQuestion()?.id).toBe('core-q1');
    });
  });

  it('opens a fork in its own tab and switches to it', async () => {
    await expect(service.forkFromMessage('source', 'message')).resolves.toBe('child');

    expect(service.activeSessionId()).toBe('child');
    expect(page.openTabs()).toEqual([...TABS, { sessionId: 'child', title: 'Conversation' }]);
    expect(navigate).toHaveBeenCalledWith(['/workspace', 'ws-1'], { queryParams: { sessionId: 'child' } });
  });

  it('continues a rewind in the tab of its source', async () => {
    await expect(service.rollbackToMessage('source', 'source:3')).resolves.toBe('child');

    expect(service.activeSessionId()).toBe('child');
    expect(page.openTabs()).toEqual([TABS[0], { sessionId: 'child', title: 'Conversation' }, TABS[2]]);
    expect(navigate).toHaveBeenCalledWith(['/workspace', 'ws-1'], { queryParams: { sessionId: 'child' } });
  });

  it('keeps the tabs and the session when the rewind fails', async () => {
    api.rewindSession.mockRejectedValue(new Error('no boundary'));
    await expect(service.rollbackToMessage('source', 'source:3')).resolves.toBeNull();

    expect(service.activeSessionId()).toBe('source');
    expect(page.openTabs()).toEqual(TABS);
    expect(error()).toBe('no boundary');
  });

  it('gives an empty conversation the id its first message uses, saving nothing', async () => {
    page.openTabs.set([]);
    await service.selectWorkspace('ws-2');
    const draft = service.draftSessionId();
    expect(draft).toBeTruthy();
    expect(service.activeSessionId()).toBeNull();
    expect(page.openTabs()).toEqual([]);
    expect(TestBed.inject(HARNESS_CHAT_ENGINE).configure).toHaveBeenLastCalledWith({ sessionId: draft });
    await service.selectWorkspace('ws-1');
    await service.selectWorkspace('ws-2');
    expect(service.draftSessionId()).toBe(draft);
  });

  it('C35 isolates a new conversation into a worktree only when its first message is sent', async () => {
    api.listWorkspaces.mockResolvedValue([
      { workspaceId: 'ws-1', title: 'one', path: '/w' },
      { workspaceId: 'ws-2', title: 'two', path: '/w/wt' },
    ]);
    const chat = TestBed.inject(HARNESS_CHAT_ENGINE) as unknown as { send: ReturnType<typeof vi.fn> };
    chat.send = vi.fn().mockResolvedValue(undefined);
    const provider = {
      inspect: vi.fn(async () => ({ available: true, defaultEnabled: true })),
      isolate: vi.fn(async () => 'ws-2'),
    };
    const dispose = registerNewSessionIsolation(provider);
    try {
      await service.newSession();
      TestBed.tick();
      expect(provider.isolate).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(service.newSessionIsolationAvailable()).toBe(true));
      expect(service.newSessionIsolate()).toBe(true);

      await service.sendMessage('first');
      expect(provider.isolate).toHaveBeenCalledWith('ws-1');
      expect(service.activeWorkspaceId()).toBe('ws-2');
      expect(chat.send).toHaveBeenCalledWith('first', [], [], undefined);
      expect(navigate).toHaveBeenLastCalledWith(['/workspace', 'ws-2'], {
        queryParams: { sessionId: service.activeSessionId() },
      });
    } finally {
      dispose();
    }
  });

  it('the mode of the preferences is not sent for an orchestration', async () => {
    const chat = TestBed.inject(HARNESS_CHAT_ENGINE) as unknown as { send: ReturnType<typeof vi.fn> };
    chat.send = vi.fn().mockResolvedValue(undefined);
    api.selectSessionPermission.mockImplementation(async (_id: string, mode: string) => ({ mode, enforced: true }));
    const dispose = registerNewSessionCreator(
      async (input) => ({ sessionId: input.sessionId }) as never
    );
    try {
      service.setNewSessionMode('agent');
      await service.newSession();
      TestBed.tick();
      await service.sendMessage('first');
      expect(api.selectSessionPermission).not.toHaveBeenCalled();

      await service.newSession();
      service.selectApprovalMode('auto');
      await service.sendMessage('chosen by hand');
      expect(api.selectSessionPermission).toHaveBeenLastCalledWith(service.activeSessionId(), 'auto');
    } finally {
      dispose();
    }
  });

  it('C35 leaves the first message in the present workspace when the worktree choice is off', async () => {
    api.listWorkspaces.mockResolvedValue([{ workspaceId: 'ws-1', title: 'one', path: '/w' }]);
    const chat = TestBed.inject(HARNESS_CHAT_ENGINE) as unknown as { send: ReturnType<typeof vi.fn> };
    chat.send = vi.fn().mockResolvedValue(undefined);
    const provider = {
      inspect: vi.fn(async () => ({ available: true, defaultEnabled: false })),
      isolate: vi.fn(async () => 'ws-2'),
    };
    const dispose = registerNewSessionIsolation(provider);
    try {
      await service.newSession();
      TestBed.tick();
      await vi.waitFor(() => expect(service.newSessionIsolationAvailable()).toBe(true));
      expect(service.newSessionIsolate()).toBe(false);
      await service.sendMessage('first');
      expect(provider.isolate).not.toHaveBeenCalled();
      expect(service.activeWorkspaceId()).toBe('ws-1');
    } finally {
      dispose();
    }
  });

  it('C35 keeps the draft and says why when the worktree cannot be created', async () => {
    api.listWorkspaces.mockResolvedValue([{ workspaceId: 'ws-1', title: 'one', path: '/w' }]);
    const chat = TestBed.inject(HARNESS_CHAT_ENGINE) as unknown as { send: ReturnType<typeof vi.fn> };
    chat.send = vi.fn().mockResolvedValue(undefined);
    const provider = {
      inspect: vi.fn(async () => ({ available: true, defaultEnabled: true })),
      isolate: vi.fn(async () => {
        throw new Error('no disk space');
      }),
    };
    const dispose = registerNewSessionIsolation(provider);
    try {
      await service.newSession();
      TestBed.tick();
      await vi.waitFor(() => expect(service.newSessionIsolationAvailable()).toBe(true));
      await expect(service.sendMessage('first')).rejects.toThrow('no disk space');
      expect(service.newSessionIsolationError()).toBe('no disk space');
      expect(service.activeWorkspaceId()).toBe('ws-1');
      expect(chat.send).not.toHaveBeenCalled();

      service.setNewSessionIsolate(false);
      await service.sendMessage('first');
      expect(provider.isolate).toHaveBeenCalledTimes(1);
      expect(chat.send).toHaveBeenCalledWith('first', [], [], undefined);
    } finally {
      dispose();
    }
  });

  describe('new-conversation worktree isolation', () => {
    const WS = [
      { workspaceId: 'ws-1', title: 'one', path: '/w' },
      { workspaceId: 'ws-2', title: 'two', path: '/w/wt' },
      { workspaceId: 'ws-3', title: 'three', path: '/x' },
    ];
    const deferred = <T,>() => {
      let resolve!: (value: T) => void;
      const promise = new Promise<T>((r) => (resolve = r));
      return { promise, resolve };
    };
    const setup = (provider: Record<string, unknown>) => {
      api.listWorkspaces.mockResolvedValue(WS);
      const chat = TestBed.inject(HARNESS_CHAT_ENGINE) as unknown as {
        send: ReturnType<typeof vi.fn>;
        configure: ReturnType<typeof vi.fn>;
        sessionId?: string;
      };
      const sent: [string, string | null, string | null][] = [];
      chat.configure = vi.fn((config: { sessionId?: string }) => {
        chat.sessionId = config.sessionId;
      });
      chat.send = vi.fn(async (message: string) => {
        sent.push([message, service.activeWorkspaceId(), service.activeSessionId()]);
      });
      return { chat, sent, dispose: registerNewSessionIsolation(provider as never) };
    };
    const ready = () => vi.waitFor(() => expect(service.newSessionIsolationAvailable()).toBe(true));

    it('a provider that answers the same workspace moves nothing and sends once', async () => {
      const provider = {
        inspect: vi.fn(async () => ({ available: true, defaultEnabled: true })),
        isolate: vi.fn(async () => 'ws-1'),
      };
      const { sent, dispose } = setup(provider);
      try {
        await service.newSession();
        TestBed.tick();
        await ready();
        expect(service.newSessionIsolate()).toBe(true);
        await service.sendMessage('first');
        expect(provider.isolate).toHaveBeenCalledWith('ws-1');
        expect(sent).toEqual([['first', 'ws-1', service.activeSessionId()]]);
        expect(service.activeWorkspaceId()).toBe('ws-1');
        // The only navigation is the one of adopting the new session; a move would add a second one.
        expect(navigate).toHaveBeenCalledTimes(1);
        expect(navigate).toHaveBeenCalledWith(['/workspace', 'ws-1'], {
          queryParams: { sessionId: service.activeSessionId() },
        });
      } finally {
        dispose();
      }
    });

    it('creates one worktree when two sends race while the choice is read', async () => {
      const info = deferred<{ available: boolean; defaultEnabled: boolean }>();
      const provider = { inspect: vi.fn(() => info.promise), isolate: vi.fn(async () => 'ws-2') };
      const { sent, dispose } = setup(provider);
      try {
        await service.newSession();
        TestBed.tick();
        const a = service.sendMessage('first').catch(() => 0);
        const b = service.sendMessage('first').catch(() => 0);
        info.resolve({ available: true, defaultEnabled: true });
        await Promise.all([a, b]);
        expect(provider.isolate).toHaveBeenCalledTimes(1);
        expect(sent).toHaveLength(1);
      } finally {
        dispose();
      }
    });

    it('does not send the first message to a conversation opened while the choice is read', async () => {
      const info = deferred<{ available: boolean; defaultEnabled: boolean }>();
      const provider = { inspect: vi.fn(() => info.promise), isolate: vi.fn(async () => 'ws-2') };
      const { sent, dispose } = setup(provider);
      try {
        await service.newSession();
        TestBed.tick();
        const a = service.sendMessage('first').catch(() => 0);
        await service.openSession('source', 'Conversation', 'ws-1');
        info.resolve({ available: true, defaultEnabled: true });
        await a;
        expect(sent).toEqual([]);
        expect(provider.isolate).not.toHaveBeenCalled();
      } finally {
        dispose();
      }
    });

    it('does not send the first message to a conversation opened while the workspaces reload', async () => {
      const provider = { inspect: vi.fn(async () => ({ available: true, defaultEnabled: true })), isolate: vi.fn(async () => 'ws-2'), discard: vi.fn() };
      const { sent, dispose } = setup(provider);
      try {
        await service.newSession();
        TestBed.tick();
        await ready();
        const list = deferred<typeof WS>();
        api.listWorkspaces.mockReturnValueOnce(list.promise);
        const before = api.listWorkspaces.mock.calls.length;
        const a = service.sendMessage('first').catch(() => 0);
        await vi.waitFor(() => expect(api.listWorkspaces.mock.calls.length).toBe(before + 1));
        await service.openSession('source', 'Conversation', 'ws-1');
        list.resolve(WS);
        await a;
        expect(sent).toEqual([]);
        expect(provider.discard).toHaveBeenCalledWith('ws-2');
      } finally {
        dispose();
      }
    });

    it('discards the worktree and names the change when the conversation is left during creation', async () => {
      const made = deferred<string>();
      const provider = { inspect: vi.fn(async () => ({ available: true, defaultEnabled: true })), isolate: vi.fn(() => made.promise), discard: vi.fn() };
      const { sent, dispose } = setup(provider);
      try {
        await service.newSession();
        TestBed.tick();
        await ready();
        let message = '';
        const a = service.sendMessage('first').catch((error: Error) => {
          message = error.message;
        });
        await vi.waitFor(() => expect(provider.isolate).toHaveBeenCalled());
        await service.selectWorkspace('ws-3');
        made.resolve('ws-2');
        await a;
        expect(sent).toEqual([]);
        expect(provider.discard).toHaveBeenCalledWith('ws-2');
        expect(message).toBe('harness.workspace.composer.conversationChanged');
        expect(service.newSessionIsolating()).toBe(false);
      } finally {
        dispose();
      }
    });

    it('ends the fresh state when a slash command adopts the session first', async () => {
      const provider = { inspect: vi.fn(async () => ({ available: true, defaultEnabled: true })), isolate: vi.fn(async () => 'ws-2') };
      const { sent, dispose } = setup(provider);
      try {
        await service.selectWorkspace('ws-3');
        TestBed.tick();
        await ready();
        const id = await service.adoptSession();
        expect(id).toBeTruthy();
        await service.sendMessage('plain');
        expect(provider.isolate).not.toHaveBeenCalled();
        expect(sent).toEqual([['plain', 'ws-3', id]]);
      } finally {
        dispose();
      }
    });

    it.each([
      ['off', false],
      ['on', true],
    ])('queues a second message sent before the first reaches the chat with the worktree %s', async (_label, worktree) => {
      const provider = { inspect: vi.fn(async () => ({ available: true, defaultEnabled: worktree })), isolate: vi.fn(async () => 'ws-2') };
      const { chat, dispose } = setup(provider);
      try {
        chat.send.mockImplementationOnce(async () => {
          await gate.promise;
        });
        const gate = deferred<void>();
        await service.newSession();
        TestBed.tick();
        await ready();
        const first = service.sendMessage('one');
        await service.sendMessage('two');
        await vi.waitFor(() => expect(chat.send).toHaveBeenCalledTimes(1));
        expect(service.queued().map((entry) => entry.text)).toEqual(['two']);
        gate.resolve();
        await first;
        expect(chat.send).toHaveBeenCalledTimes(1);
      } finally {
        dispose();
      }
    });

    it('queues a second message sent while the first existing conversation send is in flight', async () => {
      const provider = { inspect: vi.fn(async () => ({ available: false, defaultEnabled: false })), isolate: vi.fn() };
      const { chat, dispose } = setup(provider);
      try {
        const gate = deferred<void>();
        chat.send.mockImplementationOnce(async () => {
          await gate.promise;
        });
        service.activeSessionId.set('source');
        const first = service.sendMessage('one');
        await service.sendMessage('two');
        await vi.waitFor(() => expect(chat.send).toHaveBeenCalledTimes(1));
        expect(service.queued().map((entry) => entry.text)).toEqual(['two']);
        gate.resolve();
        await first;
      } finally {
        dispose();
      }
    });

    it('keeps a failure reason and the choice made by hand when the workspace list is read again', async () => {
      const provider = { inspect: vi.fn(async () => ({ available: true, defaultEnabled: true })), isolate: vi.fn(async () => { throw new Error('no'); }) };
      const { dispose } = setup(provider);
      try {
        await service.newSession();
        TestBed.tick();
        await ready();
        await service.sendMessage('x').catch(() => 0);
        expect(service.newSessionIsolationError()).toBe('no');
        page.workspaces.set([...WS] as never);
        TestBed.tick();
        await vi.waitFor(() => expect(provider.inspect.mock.calls.length).toBeGreaterThan(1));
        expect(service.newSessionIsolationError()).toBe('no');
      } finally {
        dispose();
      }
    });

    it('keeps the choice made by hand when the state is read again', async () => {
      const provider = { inspect: vi.fn(async () => ({ available: true, defaultEnabled: true })), isolate: vi.fn(async () => 'ws-2') };
      const { dispose } = setup(provider);
      try {
        await service.newSession();
        TestBed.tick();
        await ready();
        expect(service.newSessionIsolate()).toBe(true);
        service.setNewSessionIsolate(false);
        page.workspaces.set([...WS] as never);
        TestBed.tick();
        await vi.waitFor(() => expect(provider.inspect.mock.calls.length).toBeGreaterThan(1));
        await vi.waitFor(() => expect(service.newSessionIsolationAvailable()).toBe(true));
        expect(service.newSessionIsolate()).toBe(false);
      } finally {
        dispose();
      }
    });

    it('keeps the draft id, the draft map, the named draft and the draft scope when the move reaches the worktree', async () => {
      const provider = { inspect: vi.fn(async () => ({ available: true, defaultEnabled: true })), isolate: vi.fn(async () => 'ws-2') };
      const { chat, dispose } = setup(provider);
      try {
        service.activeWorkspaceId.set('ws-2');
        service.activeSessionId.set(null);
        await service.selectWorkspace('ws-1');
        TestBed.tick();
        await ready();
        const draft = service.draftSessionId();
        expect(draft).toBeTruthy();
        const composer = TestBed.inject(DcfHarnessComposerInsertService);
        const named = vi.spyOn(composer, 'nameDraft');
        const delayed = deferred<boolean>();
        navigate.mockReturnValueOnce(delayed.promise);
        const send = service.sendMessage('first');
        await vi.waitFor(() => expect(service.activeWorkspaceId()).toBe('ws-2'));
        expect(service.draftSessionId()).toBe(draft);
        const privateDrafts = (TestBed.inject(DcfHarnessDraftsService) as unknown as { drafts: Map<string, string> }).drafts;
        expect(privateDrafts.get('ws-2')).toBe(draft);
        expect(privateDrafts.has('ws-1')).toBe(false);
        expect(named).toHaveBeenCalledWith('ws-2', draft);
        expect(composer.draftScope()).toBe('ws-2');
        delayed.resolve(true);
        await send;
        expect(composer.focusRequest()).toBeGreaterThan(0);
        expect(chat.send).toHaveBeenCalledWith('first', [], [], undefined);
      } finally {
        dispose();
      }
    });

    const provided = (over: Record<string, unknown> = {}) => ({
      inspect: vi.fn(async () => ({ available: true, defaultEnabled: true })),
      isolate: vi.fn(async () => 'ws-2'),
      discard: vi.fn(),
      ...over,
    });
    const privateDrafts = () => (TestBed.inject(DcfHarnessDraftsService) as unknown as { drafts: Map<string, string> }).drafts;
    /** Composer holding one text and one file, as the page registers it. */
    const composer = (text = '', files: string[] = [], shown?: string) => {
      const conversation = shown ?? service.conversationId() ?? service.activeSessionId() ?? service.draftSessionId() ?? '';
      return {
        conversation: () => conversation,
        content: { text, attachments: files.map((name, index) => ({ id: `attachment:${index + 1}`, name })) },
        read() {
          return this.content as never;
        },
        mayFocus: vi.fn(() => true),
        show: vi.fn(),
      };
    };

    it('keeps a new conversation in its workspace when a slash command comes first', async () => {
      const provider = provided();
      const { sent, dispose } = setup(provider);
      try {
        await service.newSession();
        TestBed.tick();
        await ready();
        const id = await service.adoptSession();
        await service.sendMessage('plain');
        expect(provider.isolate).not.toHaveBeenCalled();
        expect(sent).toEqual([['plain', 'ws-1', id]]);
      } finally {
        dispose();
      }
    });

    it('frees the composer when the conversation is left while git never answers, and sends in the other one', async () => {
      const info = deferred<{ available: boolean; defaultEnabled: boolean }>();
      const inspect = vi.fn(() => info.promise);
      const { sent, dispose } = setup(provided({ inspect }));
      try {
        await service.newSession();
        TestBed.tick();
        const fresh = service.activeSessionId()!;
        const first = service.sendMessage('first').catch((error: Error) => error.message);
        expect(service.newSessionIsolating()).toBe(true);
        await service.openSession('child', 'Child', 'ws-1');
        expect(service.newSessionIsolating()).toBe(false);
        await vi.waitFor(async () => {
          await service.sendMessage('for child');
          expect(sent[0]).toEqual(['for child', 'ws-1', 'child']);
        });
        expect(service.queued()).toEqual([]);

        // Back in the first one, the send that was given up is not sent when git answers late.
        api.history.mockResolvedValue([]);
        await service.openSession(fresh, '', 'ws-1');
        expect(service.newSessionIsolating()).toBe(false);
        inspect.mockResolvedValue({ available: true, defaultEnabled: false });
        TestBed.tick();
        await ready();
        await service.sendMessage('again');
        expect(service.queued()).toEqual([]);
        expect(sent.at(-1)).toEqual(['again', 'ws-1', fresh]);
        const count = sent.length;
        info.resolve({ available: true, defaultEnabled: false });
        await expect(first).resolves.toBe('harness.workspace.composer.conversationChanged');
        expect(sent).toHaveLength(count);
      } finally {
        dispose();
      }
    });

    it('does not show the failure of a worktree in the conversation opened meanwhile', async () => {
      let refuse!: (reason: Error) => void;
      const { dispose } = setup(provided({ isolate: vi.fn(() => new Promise((_, reject) => (refuse = reject))) }));
      try {
        await service.newSession();
        TestBed.tick();
        await ready();
        const first = service.sendMessage('first').catch((error: Error) => error.message);
        await vi.waitFor(() => expect(refuse).toBeTypeOf('function'));
        await service.selectWorkspace('ws-3');
        refuse(new Error('no disk space'));
        await expect(first).resolves.toBe('harness.workspace.composer.conversationChanged');
        expect(service.newSessionIsolationError()).toBeNull();
      } finally {
        dispose();
      }
    });

    it('gives a message held by a mode write only to its own conversation', async () => {
      const { sent, dispose } = setup(provided({ inspect: vi.fn(async () => ({ available: false, defaultEnabled: false })) }));
      try {
        const write = deferred<{ mode: string; enforced: boolean }>();
        api.selectSessionPermission.mockReturnValue(write.promise);
        service.selectApprovalMode('agent');
        const held = service.sendMessage('for source').catch((error: Error) => error.message);
        await new Promise((resolve) => setTimeout(resolve));
        const opening = service.openSession('child', 'Child', 'ws-1');
        expect(service.activeSessionId()).toBe('child');
        write.resolve({ mode: 'agent', enforced: true });
        await expect(held).resolves.toBe('harness.workspace.composer.conversationChanged');
        await opening;
        expect(sent).toEqual([]);
      } finally {
        dispose();
      }
    });

    it('goes back to the workspace and its draft before a move that failed is discarded', async () => {
      const active: (string | null)[] = [];
      const provider = provided({ discard: vi.fn(() => void active.push(service.activeWorkspaceId())) });
      const { sent, dispose } = setup(provider);
      try {
        await service.selectWorkspace('ws-3');
        TestBed.tick();
        await ready();
        const draft = service.draftSessionId();
        const insert = TestBed.inject(DcfHarnessComposerInsertService);
        service.registerComposer(composer('first'));
        navigate.mockRejectedValueOnce(new Error('no route'));
        await expect(service.sendMessage('first')).rejects.toThrow('no route');
        expect(provider.discard).toHaveBeenCalledWith('ws-2');
        expect(active).toEqual(['ws-3']);
        expect(service.activeWorkspaceId()).toBe('ws-3');
        expect(service.draftSessionId()).toBe(draft);
        expect(insert.draftScope()).toBe('ws-3');
        expect(privateDrafts().get('ws-3')).toBe(draft);
        expect(privateDrafts().has('ws-2')).toBe(false);
        expect(service.newSessionIsolationError()).toBe('no route');
        expect(service.takeComposerDraft()).toEqual({ text: 'first', attachments: [] });
        expect(sent).toEqual([]);
      } finally {
        dispose();
      }
    });

    it.each(['ws-1', 'ws-3'])('finds the draft again when %s is opened while the worktree page opens', async (next) => {
      const provider = provided();
      const { sent, dispose } = setup(provider);
      try {
        await service.selectWorkspace('ws-3');
        TestBed.tick();
        await ready();
        const draft = service.draftSessionId();
        const unregister = service.registerComposer(composer('written', ['a.txt']));
        const route = deferred<boolean>();
        navigate.mockReturnValueOnce(route.promise);
        const first = service.sendMessage('written').catch((error: Error) => error.message);
        await vi.waitFor(() => expect(service.activeWorkspaceId()).toBe('ws-2'));
        await service.selectWorkspace(next);
        route.resolve(true);
        await expect(first).resolves.toBe('harness.workspace.composer.conversationChanged');
        await service.selectWorkspace('ws-3');
        expect(service.draftSessionId()).toBe(draft);
        expect(provider.discard).toHaveBeenCalledWith('ws-2');
        expect(sent).toEqual([]);
        unregister();
        expect(service.takeComposerDraft()).toEqual({
          text: 'written',
          attachments: [expect.objectContaining({ name: 'a.txt' })],
        });
      } finally {
        dispose();
      }
    });

    it('leaves the draft of the workspace alone when a conversation with a tab moves to a worktree', async () => {
      const { dispose } = setup(provided());
      try {
        await service.selectWorkspace('ws-3');
        const draft = service.draftSessionId();
        await service.newSession();
        TestBed.tick();
        await ready();
        await service.sendMessage('first');
        const started = service.activeSessionId();
        await service.selectWorkspace('ws-3');
        expect(service.draftSessionId()).toBe(draft);
        await service.selectWorkspace('ws-2');
        expect(service.draftSessionId()).not.toBe(started);
      } finally {
        dispose();
      }
    });

    it('keeps the hand-made choice of a new conversation when the user comes back to its tab', async () => {
      const provider = provided({ inspect: vi.fn(async () => ({ available: true, defaultEnabled: false })) });
      const { sent, dispose } = setup(provider);
      try {
        await service.newSession();
        TestBed.tick();
        await ready();
        service.setNewSessionIsolate(true);
        const id = service.activeSessionId()!;
        await service.openSession('source', 'Conversation', 'ws-1');
        expect(service.newSessionIsolationAvailable()).toBe(false);
        api.history.mockResolvedValue([]);
        await service.openSession(id, '', 'ws-1');
        TestBed.tick();
        await ready();
        expect(service.newSessionIsolate()).toBe(true);
        await vi.waitFor(() => expect(service.transcriptLoading()).toBe(false));
        await service.sendMessage('first');
        expect(sent).toEqual([['first', 'ws-2', id]]);

        // Once it has started, coming back offers no choice any more.
        await service.openSession('source', 'Conversation', 'ws-1');
        await service.openSession(id, '', 'ws-2');
        TestBed.tick();
        expect(service.newSessionIsolationAvailable()).toBe(false);
      } finally {
        dispose();
      }
    });

    it('moves the text, the files and the chips to the workspace picked for the message', async () => {
      const { dispose } = setup(provided());
      try {
        await service.selectWorkspace('ws-3');
        TestBed.tick();
        const insert = TestBed.inject(DcfHarnessComposerInsertService);
        insert.draftScope.set('ws-3');
        const remove = vi.fn();
        const chip = { label: 'picked', text: 'block', rows: [], removeRow: vi.fn(), remove };
        insert.writeReference('', chip, 'w');
        const old = service.draftSessionId()!;
        const unregister = service.registerComposer(composer('written', ['a.txt']));
        await service.selectWorkspace('ws-1', true);
        unregister();
        expect(insert.readReferences(old)).toEqual([]);
        expect(remove).toHaveBeenCalledTimes(1);
        expect(insert.readReferences(service.draftSessionId()!)).toEqual([{ writer: 'w', reference: chip }]);
        const moved = service.takeComposerDraft()!;
        expect(moved.text).toBe('written');
        expect(moved.attachments.map((file) => file.name)).toEqual(['a.txt']);
        // A composer numbers its files from one: a moved one must not share the id of the next.
        expect(moved.attachments[0].id).not.toBe('attachment:1');

        await service.selectWorkspace('ws-3');
        expect(service.takeComposerDraft()).toBeNull();
      } finally {
        dispose();
      }
    });

    it('moves the draft also from an empty conversation that was opened again after a reload', async () => {
      const { dispose } = setup(provided());
      try {
        const unregister = service.registerComposer(composer('written'));
        await service.selectWorkspace('ws-3', true);
        unregister();
        expect(service.takeComposerDraft()).toEqual({ text: 'written', attachments: [] });
      } finally {
        dispose();
      }
    });

    it('keeps a message that is being taken with its conversation when another workspace is picked', async () => {
      const { sent, dispose } = setup(provided());
      try {
        const write = deferred<{ mode: string; enforced: boolean }>();
        api.selectSessionPermission.mockReturnValue(write.promise);
        service.selectApprovalMode('agent');
        const unregister = service.registerComposer(composer('held'));
        const held = service.sendMessage('held').catch((error: Error) => error.message);
        await service.selectWorkspace('ws-3', true);
        unregister();
        write.resolve({ mode: 'agent', enforced: true });
        await expect(held).resolves.toBe('harness.workspace.composer.conversationChanged');
        expect(sent).toEqual([]);
        expect(service.takeComposerDraft()).toBeNull();
        await service.openSession('source', 'Conversation', 'ws-1');
        expect(service.takeComposerDraft()).toEqual({ text: 'held', attachments: [] });
      } finally {
        dispose();
      }
    });

    it('gives the message back to a conversation left after its worktree opened and before the message went', async () => {
      const { sent, dispose } = setup(provided());
      try {
        await service.newSession();
        TestBed.tick();
        await ready();
        const id = service.activeSessionId()!;
        const write = deferred<{ mode: string; enforced: boolean }>();
        api.selectSessionPermission.mockReturnValue(write.promise);
        service.selectApprovalMode('agent');
        const unregister = service.registerComposer(composer('held'));
        const first = service.sendMessage('held').catch((error: Error) => error.message);
        await vi.waitFor(() => expect(service.activeWorkspaceId()).toBe('ws-2'));
        unregister();
        await vi.waitFor(() => expect(service.newSessionIsolating()).toBe(false));
        await new Promise((resolve) => setTimeout(resolve));
        const opening = service.openSession('child', 'Child', 'ws-1');
        write.resolve({ mode: 'agent', enforced: true });
        await expect(first).resolves.toBe('harness.workspace.composer.conversationChanged');
        await opening;
        expect(sent).toEqual([]);
        api.history.mockResolvedValue([]);
        await service.openSession(id, '', 'ws-2');
        expect(service.takeComposerDraft()).toEqual({ text: 'held', attachments: [] });
      } finally {
        dispose();
      }
    });

    it('goes over a navigation still running when the user returns to the address on screen', async () => {
      const { dispose } = setup(provided());
      const router = TestBed.inject(Router);
      try {
        service.activeWorkspaceId.set('ws-2');
        vi.spyOn(page as unknown as { routeSelection(): unknown }, 'routeSelection').mockReturnValue({ workspaceId: 'ws-3', sessionId: null });
        const running = vi.fn(() => null as unknown);
        Object.defineProperty(router, 'currentNavigation', { value: running, configurable: true });
        await service.selectWorkspace('ws-3');
        expect(navigate).not.toHaveBeenCalled();
        service.activeWorkspaceId.set('ws-2');
        running.mockReturnValue({ id: 2 });
        await service.selectWorkspace('ws-3');
        expect(navigate).toHaveBeenCalledWith(['/workspace', 'ws-3'], { queryParams: {}, onSameUrlNavigation: 'reload' });
      } finally {
        dispose();
      }
    });

    it('takes the focus after a move only when the user was not working elsewhere', async () => {
      const { dispose } = setup(provided());
      try {
        await service.newSession();
        TestBed.tick();
        await ready();
        service.registerComposer({ ...composer('first'), mayFocus: () => false });
        await service.sendMessage('first');
        // Sent: the page of the worktree must not show it again as something still to send.
        expect(service.takeComposerDraft()).toBeNull();
        expect(service.activeWorkspaceId()).toBe('ws-2');
        expect(TestBed.inject(DcfHarnessComposerInsertService).focusRequest()).toBe(0);
      } finally {
        dispose();
      }
    });

    it('opens an unsent conversation by its tab in the workspace where it began, with its text and choice', async () => {
      const provider = provided({ inspect: vi.fn(async () => ({ available: true, defaultEnabled: false })) });
      const { sent, dispose } = setup(provider);
      try {
        api.history.mockResolvedValue([]);
        api.getSession.mockRejectedValue({ status: 404 });
        await service.selectWorkspace('ws-3');
        await service.newSession();
        TestBed.tick();
        await ready();
        service.setNewSessionIsolate(true);
        const id = service.activeSessionId()!;
        const unregister = service.registerComposer(composer('fix the bug in three'));
        await service.selectWorkspace('ws-1');
        unregister();
        await service.openSession(id, undefined);
        expect(service.activeWorkspaceId()).toBe('ws-3');
        expect(service.takeComposerDraft()?.text).toBe('fix the bug in three');
        TestBed.tick();
        await ready();
        expect(service.newSessionIsolate()).toBe(true);
        await vi.waitFor(() => expect(service.transcriptLoading()).toBe(false));
        await service.sendMessage('fix the bug in three');
        expect(provider.isolate).toHaveBeenCalledWith('ws-3');
        // The server does not have it yet: its tab still goes to its worktree.
        await service.selectWorkspace('ws-1');
        await service.openSession(id, undefined);
        expect(service.activeWorkspaceId()).toBe('ws-2');
        expect(sent).toEqual([['fix the bug in three', 'ws-2', id]]);
      } finally {
        dispose();
      }
    });

    it.each(['adopts', 'fails to move'])('knows the workspace of a conversation that %s', async (how) => {
      const { dispose } = setup(provided());
      try {
        await service.selectWorkspace('ws-3');
        TestBed.tick();
        await ready();
        const id = service.draftSessionId()!;
        expect(service.workspaceOf(id)).toBe('ws-3');
        if (how === 'adopts') {
          await service.adoptSession();
        } else {
          navigate.mockRejectedValueOnce(new Error('no route'));
          await expect(service.sendMessage('first')).rejects.toThrow('no route');
        }
        expect(service.workspaceOf(id)).toBe('ws-3');
        expect(service.workspaceOf('unknown')).toBeUndefined();
      } finally {
        dispose();
      }
    });

    it('keeps what is written when + opens another conversation', async () => {
      const { dispose } = setup(provided());
      try {
        const unregister = service.registerComposer(composer('for source'));
        await service.newSession();
        unregister();
        expect(service.takeComposerDraft()).toBeNull();
        await service.openSession('source', 'Conversation', 'ws-1');
        expect(service.takeComposerDraft()?.text).toBe('for source');
      } finally {
        dispose();
      }
    });

    it.each([
      ['another workspace', { workspaceId: 'ws-3', sessionId: null }],
      ['the workspace without a session', { workspaceId: 'ws-1', sessionId: null }],
    ])('keeps what is written when the address goes to %s', async (_name, next) => {
      const { dispose } = setup(provided());
      try {
        const inner = page as unknown as { routeSelection(): unknown; isWorkspaceUrl(): boolean; applyRouteSelection(): Promise<void> };
        vi.spyOn(inner, 'routeSelection').mockReturnValue(next);
        vi.spyOn(inner, 'isWorkspaceUrl').mockReturnValue(true);
        const unregister = service.registerComposer(composer('for source'));
        await inner.applyRouteSelection();
        unregister();
        expect(service.activeWorkspaceId()).toBe(next.workspaceId);
        expect(service.takeComposerDraft()).toBeNull();
        await service.openSession('source', 'Conversation', 'ws-1');
        expect(service.takeComposerDraft()?.text).toBe('for source');
      } finally {
        dispose();
      }
    });

    it('forgets a kept text that the user emptied before leaving', async () => {
      const { dispose } = setup(provided());
      try {
        service.keepDraft('source', { text: 'given back', attachments: [] });
        const unregister = service.registerComposer(composer(''));
        await service.openSession('child', 'Child', 'ws-1');
        unregister();
        await service.openSession('source', 'Conversation', 'ws-1');
        expect(service.takeComposerDraft()).toBeNull();
      } finally {
        dispose();
      }
    });

    it('gives a text back to its own conversation, and never over something newer', async () => {
      const { dispose } = setup(provided());
      try {
        const show = vi.fn();
        const written = (text: string) => service.registerComposer({ ...composer(text), show });
        written('typing here');
        service.keepDraft('child', { text: '/compact now', attachments: [] });
        service.keepDraft('child', { text: 'older', attachments: [] });
        service.keepDraft('source', { text: 'lost', attachments: [] });
        expect(show).not.toHaveBeenCalled();
        written('');
        service.keepDraft('source', { text: 'back', attachments: [] });
        expect(show).toHaveBeenCalledExactlyOnceWith({ text: 'back', attachments: [] });
        await service.openSession('child', 'Child', 'ws-1');
        expect(service.takeComposerDraft()?.text).toBe('/compact now');
      } finally {
        dispose();
      }
    });

    it('drops the kept text of a conversation that was archived or deleted', async () => {
      const { dispose } = setup(provided());
      try {
        service.keepDraft('child', { text: 'gone', attachments: [] });
        service.keepDraft('after', { text: 'stays', attachments: [] });
        notify({ type: 'session-title', sessionId: 'after' });
        notify({ type: 'session-removed', sessionId: 'child' });
        await service.openSession('child', 'Child', 'ws-1');
        expect(service.takeComposerDraft()).toBeNull();
        await service.openSession('after', 'After', 'ws-1');
        expect(service.takeComposerDraft()?.text).toBe('stays');
      } finally {
        dispose();
      }
    });

    it('keeps the model on screen in the move even when nobody picked it', async () => {
      const alpha = { id: 'alpha', name: 'alpha', provider: 'P', providerId: 'p' };
      const beta = { id: 'beta', name: 'beta', provider: 'P', providerId: 'p' };
      const { chat, dispose } = setup(provided());
      try {
        Object.assign(api, {
          aiProviders: vi.fn(async () => [{ id: 'p', label: 'P', models: ['alpha', 'beta'] }]),
          providerDefault: vi.fn(async () => null),
          lastUsedModels: vi.fn(async () => ({
            workspaces: { 'ws-1': { provider: 'p', model: 'beta' }, 'ws-2': { provider: 'p', model: 'alpha' } },
            providers: {},
          })),
        });
        await page.refresh();
        await service.newSession();
        TestBed.tick();
        await ready();
        expect(service.selectedModel()?.id).toBe(beta.id);
        const route = deferred<boolean>();
        navigate.mockReturnValueOnce(route.promise);
        const first = service.sendMessage('first');
        await vi.waitFor(() => expect(service.activeWorkspaceId()).toBe('ws-2'));
        TestBed.tick();
        route.resolve(true);
        await first;
        expect(chat.send).toHaveBeenCalledWith('first', [], [], { provider: 'p', model: beta.id });
        expect(alpha.id).not.toBe(service.selectedModel()?.id);
      } finally {
        dispose();
        for (const key of ['aiProviders', 'providerDefault', 'lastUsedModels']) delete (api as Record<string, unknown>)[key];
      }
    });

    it('keeps the picked model when the move reaches the worktree', async () => {
      const alpha = { id: 'alpha', name: 'alpha', provider: 'P', providerId: 'p' };
      const beta = { id: 'beta', name: 'beta', provider: 'P', providerId: 'p' };
      const provider = { inspect: vi.fn(async () => ({ available: true, defaultEnabled: true })), isolate: vi.fn(async () => 'ws-2') };
      const { dispose } = setup(provider);
      try {
        page.models.set([alpha, beta]);
        await service.newSession();
        TestBed.tick();
        await ready();
        const fresh = service.activeSessionId()!;
        page.sessions.set([
          { ...row(fresh, 'New'), workspaceId: 'ws-1', provider: 'p', model: 'alpha' } as never,
        ]);
        service.selectModel(beta);
        const delayed = deferred<boolean>();
        navigate.mockReturnValueOnce(delayed.promise);
        const send = service.sendMessage('first');
        await vi.waitFor(() => expect(service.activeWorkspaceId()).toBe('ws-2'));
        TestBed.tick();
        expect(service.selectedModel()).toEqual(beta);
        delayed.resolve(true);
        await send;
      } finally {
        dispose();
      }
    });
  });

  it('shows the model a session last ran on, and a queued message keeps its own', async () => {
    const alpha = { id: 'alpha', name: 'alpha', provider: 'P', providerId: 'p' };
    const beta = { id: 'beta', name: 'beta', provider: 'P', providerId: 'p' };
    page.models.set([alpha, beta]);
    page.sessions.set([{ ...row('source', 'Conversation'), provider: 'p', model: 'beta' } as never]);
    TestBed.tick();
    expect(service.selectedModel()).toEqual(beta);

    const chat = TestBed.inject(HARNESS_CHAT_ENGINE);
    (chat.running as ReturnType<typeof signal<boolean>>).set(true);
    await service.sendMessage('later');
    service.selectModel(alpha);
    expect(service.queued()[0].modelSelection).toEqual({ provider: 'p', model: 'beta' });
  });

  it('keeps a model picked before a new conversation reaches the list', () => {
    const alpha = { id: 'alpha', name: 'alpha', provider: 'P', providerId: 'p' };
    const beta = { id: 'beta', name: 'beta', provider: 'P', providerId: 'p' };
    page.models.set([alpha, beta]);
    service.activeSessionId.set('fresh');
    TestBed.tick();
    service.selectModel(beta);
    page.sessions.set([{ ...row('fresh', 'New'), provider: 'p', model: 'alpha' } as never]);
    TestBed.tick();
    expect(service.selectedModel()).toEqual(beta);
  });

  it('a new conversation starts with the model and mode of the project, and one with a message keeps its own', async () => {
    const alpha = { id: 'alpha', name: 'alpha', provider: 'P', providerId: 'p' };
    const beta = { id: 'beta', name: 'beta', provider: 'P', providerId: 'p' };
    Object.assign(api, {
      workspaceProject: vi.fn(async () => ({
        id: 'proj-1',
        name: 'Project',
        key: 'PROJ',
        defaults: { provider: 'p', model: 'beta', approvalMode: 'auto' },
      })),
    });
    const chat = TestBed.inject(HARNESS_CHAT_ENGINE) as unknown as { send: ReturnType<typeof vi.fn> };
    chat.send = vi.fn().mockResolvedValue(undefined);
    try {
      page.models.set([alpha, beta]);
      TestBed.tick();
      await vi.waitFor(() => expect(page.projectDefaults()?.approvalMode).toBe('auto'));

      service.setNewSessionMode(page.projectDefaults()?.approvalMode ?? null);
      await service.newSession();
      TestBed.tick();
      await vi.waitFor(() => expect(service.selectedModel()).toEqual(beta));
      await vi.waitFor(() => expect(service.approvalMode()).toBe('auto'));

      page.sessions.set([{ ...row('source', 'Conversation'), provider: 'p', model: 'alpha' } as never]);
      await service.openSession('source', 'Conversation', 'ws-1');
      TestBed.tick();
      await vi.waitFor(() => expect(service.selectedModel()).toEqual(alpha));
      await vi.waitFor(() => expect(service.approvalMode()).toBe('edits'));
      expect(api.selectSessionPermission).not.toHaveBeenCalledWith('source', 'auto');
    } finally {
      delete (api as Record<string, unknown>)['workspaceProject'];
    }
  });

  it('tells two providers with the same model apart and reads the efforts of the model', async () => {
    const catalogue = [
      { id: 'p', label: 'Same', models: ['m'], efforts: ['low'] },
      {
        id: 'q',
        label: 'Same',
        models: ['m'],
        efforts: ['low'],
        modelCapabilities: { m: { efforts: ['deep'], vision: false } },
      },
    ];
    Object.assign(api, {
      aiProviders: vi.fn(async () => catalogue),
      providerDefault: vi.fn(async () => ({ provider: 'q', model: 'm' })),
      lastUsedModels: vi.fn(async () => ({ workspaces: {}, providers: {} })),
    });
    service.activeSessionId.set(null);
    service.draftSessionId.set('draft');
    await page.refresh();
    expect(page.models().map((model) => model.providerId)).toEqual(['p', 'q']);
    expect(service.selectedModel()?.providerId).toBe('q');
    expect(service.selectedModel()?.reasoning?.efforts.map((effort) => effort.id)).toEqual(['deep']);
    expect(service.selectedModel()?.vision).toBe(false);

    service.selectProvider('p');
    service.selectEffort('low');
    TestBed.tick();
    expect(service.modelSelection()).toEqual({ provider: 'p', model: 'm', reasoningEffort: 'low' });

    // The level is gone from the model: it is not sent any more.
    catalogue[0].efforts = ['high'];
    await page.refresh();
    expect(service.modelSelection()).toEqual({ provider: 'p', model: 'm' });
  });

  it('gives each conversation its own pick back', () => {
    const efforts = [{ id: 'low', name: 'Low' }];
    const alpha = { id: 'alpha', name: 'alpha', providerId: 'p', reasoning: { efforts } };
    const beta = { id: 'beta', name: 'beta', providerId: 'p' };
    page.models.set([alpha, beta]);
    page.sessions.set([
      row('source', 'A') as never,
      { ...row('child', 'B'), provider: 'p', model: 'beta' } as never,
    ]);
    service.selectModel(alpha);
    service.selectEffort('low');
    service.activeSessionId.set('child');
    TestBed.tick();
    expect(service.modelSelection()).toEqual({ provider: 'p', model: 'beta' });

    service.activeSessionId.set('source');
    TestBed.tick();
    expect(service.modelSelection()).toEqual({ provider: 'p', model: 'alpha', reasoningEffort: 'low' });
  });

  it('keeps Fast mode per conversation and gates it on the model that supports it', () => {
    const fast = { id: 'fast', name: 'fast', providerId: 'p', supportsFast: true };
    const plain = { id: 'plain', name: 'plain', providerId: 'p' };
    page.models.set([fast, plain]);
    page.sessions.set([
      row('source', 'A') as never,
      { ...row('child', 'B'), provider: 'p', model: 'fast' } as never,
    ]);
    service.activeSessionId.set('source');
    TestBed.tick();
    service.selectModel(fast);
    expect(service.fastMode()).toBe(false);
    service.selectFastMode(true);
    expect(service.fastMode()).toBe(true);
    expect(service.modelSelection()).toEqual({ provider: 'p', model: 'fast', fastMode: true });

    // A model without fast support hides it and sends nothing, but the conversation keeps the choice.
    service.selectModel(plain);
    expect(service.fastMode()).toBe(false);
    expect(service.modelSelection()).toEqual({ provider: 'p', model: 'plain' });
    service.selectModel(fast);
    expect(service.fastMode()).toBe(true);

    // Another conversation starts standard, and keeping it on there does not leak back.
    service.activeSessionId.set('child');
    TestBed.tick();
    expect(service.selectedModel()?.id).toBe('fast');
    expect(service.fastMode()).toBe(false);
    service.selectFastMode(true);
    expect(service.fastMode()).toBe(true);
    service.activeSessionId.set('source');
    TestBed.tick();
    expect(service.fastMode()).toBe(true);
    service.activeSessionId.set('child');
    TestBed.tick();
    expect(service.fastMode()).toBe(true);
  });

  it('does not turn Fast mode on for a model without fast support', () => {
    const plain = { id: 'plain', name: 'plain', providerId: 'p' };
    page.models.set([plain]);
    page.sessions.set([{ ...row('source', 'A'), provider: 'p', model: 'plain' } as never]);
    service.activeSessionId.set('source');
    TestBed.tick();
    expect(service.selectedModel()?.id).toBe('plain');
    service.selectFastMode(true);
    expect(service.fastMode()).toBe(false);
    expect(service.modelSelection()).toEqual({ provider: 'p', model: 'plain' });
    expect(sessionStorage.getItem(workspaceFastModeStorageKey('source'))).toBeNull();
  });

  it('keeps the Fast choice a waiting message was written with when the switch changes later', async () => {
    const fast = { id: 'fast', name: 'fast', providerId: 'p', supportsFast: true };
    page.models.set([fast]);
    page.sessions.set([{ ...row('source', 'A'), provider: 'p', model: 'fast' } as never]);
    service.activeSessionId.set('source');
    TestBed.tick();
    service.selectFastMode(true);
    const chat = TestBed.inject(HARNESS_CHAT_ENGINE) as unknown as {
      running: ReturnType<typeof signal<boolean>>;
      send: ReturnType<typeof vi.fn>;
    };
    chat.running.set(true);
    chat.send = vi.fn(async () => undefined);
    await service.sendMessage('waiting');
    expect(service.queued()[0].modelSelection).toEqual({ provider: 'p', model: 'fast', fastMode: true });
    service.selectFastMode(false);
    expect(service.fastMode()).toBe(false);
    expect(service.queued()[0].modelSelection).toEqual({ provider: 'p', model: 'fast', fastMode: true });
  });

  it('goes to the first model of the provider when the picked one is turned off', async () => {
    const other = { id: 'o', label: 'O', models: ['o1'] };
    const own = { id: 'p', label: 'P', models: ['y', 'x'] };
    Object.assign(api, {
      aiProviders: vi.fn(async () => [other, own]),
      providerDefault: vi.fn(async () => null),
      lastUsedModels: vi.fn(async () => ({
        workspaces: { 'ws-1': { provider: 'o', model: 'o1' } },
        providers: {},
      })),
    });
    service.activeSessionId.set(null);
    service.draftSessionId.set('draft');
    await page.refresh();
    service.selectModel(page.models().find((model) => model.id === 'x')!);

    own.models = ['y'];
    await page.refresh();
    expect(service.modelSelection()).toEqual({ provider: 'p', model: 'y' });
  });
});

describe('DcfHarnessConversationService and the chat engine', () => {
  const event = (seq: number, type: string, payload: Record<string, unknown>) =>
    ({ id: `s:${seq}`, sessionId: 's', seq, type, payload, ts: seq });
  const reopened = [event(1, 'user/message', { id: 'u1', content: 'hello' })];
  const command = [
    event(2, 'command/run', { commandId: 'c1', name: 'compact' }),
    event(3, 'command/done', { commandId: 'c1', result: { kind: 'text', text: 'done' } }),
  ];
  const action = [event(4, 'genui/action', { id: 'a1' }), event(5, 'user/message', { id: 'u2', content: 'clicked' })];
  let messages: unknown[];
  let transcript: { messages: unknown[] } | null;
  const engine = {
    running: signal(false),
    error: signal<string | null>(null),
    sessionId: 'engine-session',
    configure: vi.fn(),
    send: vi.fn(async () => undefined),
    cancel: vi.fn(async () => undefined),
    reset: vi.fn(),
    transcript: () => transcript,
  };
  const api = {
    history: vi.fn(),
    branch: vi.fn(async () => ({ branch: null })),
    pendingInteractions: vi.fn(async () => []),
    answerInteraction: vi.fn(async () => ({})),
    cancelInteraction: vi.fn(async () => ({})),
    terminalInteractions: vi.fn(async () => []),
    sessionPermission: vi.fn(async () => ({ mode: 'edits', enforced: true })),
    sessionApprovals: vi.fn(async () => []),
    listWorkspaces: vi.fn(async () => []),
    listSessions: vi.fn(async () => []),
  };
  const follower = {
    follow: vi.fn(
      (
        _sessionId: string,
        _handlers: { onDurable?: (event: unknown) => void; onRead?: () => void; onError?: (error: unknown) => void },
        _options?: { after?: number }
      ) => ({ ready: Promise.resolve(), cursor: undefined, close: vi.fn() })
    ),
  };
  let service: ReturnType<DcfHarnessPanesService['focused']>;

  beforeEach(() => {
    vi.clearAllMocks();
    messages = [];
    transcript = {
      get messages() {
        return messages;
      },
      set messages(value: unknown[]) {
        messages = value;
      },
    };
    engine.running.set(false);
    engine.error.set(null);
    follower.follow.mockReset();
    follower.follow.mockImplementation(() => ({ ready: Promise.resolve(), cursor: undefined, close: vi.fn() }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: HARNESS_WORKSPACE_API, useValue: api },
        { provide: HARNESS_PROVIDERS_API, useValue: api },
        { provide: HARNESS_SESSION_FOLLOWER, useValue: follower },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
        { provide: HARNESS_CHAT_ENGINE, useValue: engine as unknown as HarnessChatEngine },
      ],
    });
    TestBed.inject(WorkspaceService);
    service = TestBed.inject(DcfHarnessPanesService).focused();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  it('C1 the workspace service drives the chat through HARNESS_CHAT_ENGINE', async () => {
    api.history.mockResolvedValue([]);
    await service.openSession('s', 'Title', 'ws-1');
    expect(engine.reset).toHaveBeenCalledWith();
    expect(engine.configure).toHaveBeenLastCalledWith({ sessionId: 's' });
    await service.sendMessage('hello');
    expect(engine.send).toHaveBeenLastCalledWith('hello', [], [], undefined);
    engine.running.set(true);
    await service.sendMessage('now', [], true);
    expect(engine.cancel).toHaveBeenCalledWith();

    // With no active session the chat's own session id is the conversation that is adopted.
    engine.running.set(false);
    service.activeSessionId.set(null);
    await expect(service.adoptSession()).resolves.toBe('engine-session');
    // A rollback the log cannot resolve is reported on the chat.
    await expect(service.rollbackToMessage('s', 'unknown')).resolves.toBeNull();
    expect(engine.error()).toBe('harness.workspace.chat.error.rollback_unavailable');
  });

  it('GU7: an accepted action makes the service follow the session of that action', async () => {
    api.history.mockResolvedValue(reopened);
    await service.openSession('s', 'Title', 'ws-1');
    follower.follow.mockReset();
    follower.follow.mockImplementation(() => ({ ready: Promise.resolve(), cursor: undefined, close: vi.fn() }));
    TestBed.inject(GenuiActionEvents).notify({ sessionId: 's', name: 'go', blockId: 'b', specId: 'p' });
    TestBed.tick();
    await vi.waitFor(() => expect(follower.follow).toHaveBeenCalled());
    expect(follower.follow.mock.calls[0]![0]).toBe('s');
    expect(follower.follow.mock.calls[0]![2]).toEqual({ after: 1 });
  });

  it('GU8: closes a drawn action follower when the session no longer runs its turn', async () => {
    api.history.mockResolvedValue(reopened);
    (api as unknown as Record<string, unknown>)['getSession'] = vi.fn(async () => ({
      running: false,
      pendingMessages: [],
    }));
    await service.openSession('s', 'Title', 'ws-1');
    let handlers: { onRead?: () => void } | undefined;
    const close = vi.fn();
    follower.follow.mockReset();
    follower.follow.mockImplementation(((_id: string, given: { onRead?: () => void }) => {
      handlers = given;
      return { ready: Promise.resolve(), cursor: undefined, close, read: vi.fn(async () => true) };
    }) as never);
    try {
      TestBed.inject(GenuiActionEvents).notify({ sessionId: 's', name: 'go', blockId: 'b', specId: 'p' });
      TestBed.tick();
      await vi.waitFor(() => expect(handlers).toBeDefined());
      const reads = api.history.mock.calls.length;
      handlers!.onRead?.();
      handlers!.onRead?.();
      await vi.waitFor(() => expect(close).toHaveBeenCalled());
      await vi.waitFor(() => expect(api.history.mock.calls.length).toBeGreaterThan(reads));
    } finally {
      delete (api as unknown as Record<string, unknown>)['getSession'];
    }
  });

  it('C3 transcript writes: reopened session, command, generated UI action, running chat, no transcript', async () => {
    api.history.mockResolvedValue(reopened);
    await service.openSession('s', 'Title', 'ws-1');
    await vi.waitFor(() => expect(messages).toEqual(sessionTranscript(reopened).messages));
    expect(messages.length).toBeGreaterThan(0);

    let before = messages;
    api.history.mockResolvedValue([...reopened, ...command]);
    await service.refreshCommandTranscript('s');
    expect(messages).toEqual(mergeCommandTranscript([...reopened, ...command], before as never));
    expect(messages.length).toBeGreaterThan(before.length);

    before = messages;
    api.history.mockResolvedValue([...reopened, ...action]);
    follower.follow.mockImplementation((_id: string, handlers: { onDurable?: (event: unknown) => void }) => {
      queueMicrotask(() => handlers.onDurable?.(event(6, 'turn/end', {})));
      return { ready: Promise.resolve(), cursor: undefined, close: vi.fn() };
    });
    TestBed.inject(GenuiActionEvents).notify({ sessionId: 's' } as never);
    TestBed.tick();
    await vi.waitFor(() => expect(messages.length).toBeGreaterThan(before.length));
    expect(messages).toEqual(mergeActionTranscript([...reopened, ...action], before as never));

    before = messages;
    engine.running.set(true);
    api.history.mockResolvedValue([...reopened, event(7, 'command/run', { commandId: 'c2', name: 'x' })]);
    await service.refreshCommandTranscript('s');
    await service.openSession('s', 'Title', 'ws-1');
    expect(messages).toBe(before);

    const actionFinished = async () => {
      const reads = api.history.mock.calls.length;
      api.history.mockResolvedValue([...reopened, ...action, event(8, 'user/message', { id: 'u3', content: 'again' })]);
      TestBed.inject(GenuiActionEvents).notify({ sessionId: 's' } as never);
      TestBed.tick();
      await vi.waitFor(() => expect(api.history.mock.calls.length).toBeGreaterThan(reads));
      await new Promise((resolve) => setTimeout(resolve));
    };
    await actionFinished();
    expect(messages).toBe(before);

    engine.running.set(false);
    transcript = null;
    await expect(service.refreshCommandTranscript('s')).resolves.toBeUndefined();
    expect(engine.error()).toBeNull();
    expect(messages).toBe(before);
    await actionFinished();
    expect(engine.error()).toBeNull();
    expect(messages).toBe(before);
  });
});

describe('DcfHarnessConversationService transcript opening while a turn ends', () => {
  const event = (sessionId: string, seq: number, type: string, payload: Record<string, unknown>) => ({
    id: `${sessionId}:${seq}`,
    sessionId,
    seq,
    type,
    payload,
    ts: seq,
  });
  const finishedB = [
    event('b', 0, 'turn/start', { turnId: 'tb1', inputId: 'u1' }),
    event('b', 1, 'user/message', { id: 'u1', content: 'o1' }),
    event('b', 2, 'assistant/message', { message: { id: 'a1', role: 'assistant', content: 'old one' } }),
    event('b', 3, 'turn/end', { turnId: 'tb1', status: 'done' }),
    event('b', 4, 'turn/start', { turnId: 'tb2', inputId: 'u2' }),
    event('b', 5, 'user/message', { id: 'u2', content: 'o2' }),
    event('b', 6, 'assistant/message', { message: { id: 'a2', role: 'assistant', content: 'old two' } }),
    event('b', 7, 'turn/end', { turnId: 'tb2', status: 'done' }),
  ];
  let messages: unknown[];
  let transcript: { messages: unknown[] } | null;
  const engine = {
    running: signal(false),
    error: signal<string | null>(null),
    sessionId: 'engine-session',
    configure: vi.fn(),
    send: vi.fn(async () => undefined),
    cancel: vi.fn(async () => undefined),
    detach: vi.fn(),
    reset: vi.fn(),
    replay: vi.fn(),
    transcript: () => transcript,
  };
  const api = {
    history: vi.fn(),
    getSession: vi.fn(),
    branch: vi.fn(async () => ({ branch: null })),
    pendingInteractions: vi.fn(async () => []),
    answerInteraction: vi.fn(async () => ({})),
    cancelInteraction: vi.fn(async () => ({})),
    terminalInteractions: vi.fn(async () => []),
    sessionPermission: vi.fn(async () => ({ mode: 'edits', enforced: true })),
    selectSessionPermission: vi.fn(),
    sessionApprovals: vi.fn(async () => []),
    respondApproval: vi.fn(async () => ({})),
    approvalAccess: vi.fn(async () => ({ secret: 'token' })),
    lastUsedModels: vi.fn(async () => ({ workspaces: {}, providers: {} })),
    listWorkspaces: vi.fn(async () => []),
    listSessions: vi.fn(async () => []),
  };
  let service: ReturnType<DcfHarnessPanesService['focused']>;

  beforeEach(() => {
    vi.clearAllMocks();
    messages = [];
    transcript = {
      get messages() {
        return messages;
      },
      set messages(value: unknown[]) {
        messages = value;
      },
    };
    engine.running.set(false);
    engine.error.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: HARNESS_WORKSPACE_API, useValue: api },
        { provide: HARNESS_PROVIDERS_API, useValue: api },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
        { provide: HARNESS_CHAT_ENGINE, useValue: engine as unknown as HarnessChatEngine },
      ],
    });
    TestBed.inject(WorkspaceService);
    service = TestBed.inject(DcfHarnessPanesService).focused();
    service.activeWorkspaceId.set('ws-1');
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  it('does not follow a finished session that is still opening while the previous turn ends', async () => {
    api.getSession.mockImplementation(async (sessionId: string) => ({
      sessionId,
      running: false,
      pendingMessages: [],
    }));
    let release!: () => void;
    const slow = new Promise<void>((resolve) => {
      release = resolve;
    });
    let firstRead = true;
    api.history.mockImplementation(async (sessionId: string) => {
      if (sessionId === 'b' && firstRead) {
        firstRead = false;
        await slow;
      }
      return finishedB;
    });

    service.activeSessionId.set('a');
    engine.running.set(true);
    TestBed.tick();
    const opening = service.openSession('b', 'B', 'ws-1');
    await vi.waitFor(() => expect(api.history).toHaveBeenCalledWith('b'));
    engine.running.set(false);
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 20));
    // The end of an answer reads the open conversation again, and never the whole list.
    expect(api.getSession).toHaveBeenCalledWith('b');
    expect(api.listSessions).not.toHaveBeenCalled();

    release();
    await opening;
    await vi.waitFor(() => expect(messages).toEqual(sessionTranscript(finishedB).messages));
    expect(engine.replay).not.toHaveBeenCalled();
  });

  it('treats an open turn as running when pendingMessages names its input', async () => {
    const live = [
      event('s', 0, 'turn/start', { turnId: 't1', inputId: 'u-live' }),
      event('s', 1, 'user/message', { id: 'u-live', content: 'question' }),
    ];
    api.getSession.mockResolvedValue({ sessionId: 's', running: false, pendingMessages: ['u-live'] });
    api.history.mockResolvedValue(live);

    await service.openSession('s', 'S', 'ws-1');

    expect(engine.replay).toHaveBeenCalledTimes(1);
    expect(engine.replay.mock.calls[0][0]).toMatchObject({
      eventsUrl: '/events/stream?sessionId=s&after=-1',
    });
    expect(JSON.stringify(messages)).not.toContain('interrupted');
  });
});

/** Stands for what the application gives the chat; each test says what it is. */
class ChatPart {
  /** The transport object the next chat made from the parts uses. */
  static instance: object | null = null;
  constructor() {
    return (ChatPart.instance ?? {}) as ChatPart;
  }
}

describe('DcfHarnessConversationService queue, deletion and drafts across reloads', () => {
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
  let reconnect: () => void;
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
            onConnected: (l: () => void) => ((reconnect = l), () => undefined),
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

  const finishedTurn = [
    { id: 'source:0', sessionId: 'source', seq: 0, type: 'turn/start', payload: { turnId: 't1', inputId: 'u1' }, ts: 0 },
    { id: 'source:1', sessionId: 'source', seq: 1, type: 'user/message', payload: { id: 'u1', content: 'earlier', role: 'user' }, ts: 1 },
    { id: 'source:2', sessionId: 'source', seq: 2, type: 'assistant/message', payload: { message: { id: 'a1', role: 'assistant', content: 'answer' } }, ts: 2 },
    { id: 'source:3', sessionId: 'source', seq: 3, type: 'turn/end', payload: { turnId: 't1', status: 'done' }, ts: 3 },
  ];

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });






  it('uploads a queued attachment before queueing and keeps only its server reference', async () => {
    build('ws-1', 'source');
    engine.running.set(true);
    const file = new File(['hello'], 'note.txt', { type: 'text/plain' });
    engine.uploadAttachments = vi.fn(async (items: Array<Record<string, unknown>>) =>
      items.map((item) => ({ ...item, attachmentId: 'att-queued' }))
    );

    await service.sendMessage('waiting with file', [
      { id: 'attachment:1', name: 'note.txt', mime: 'text/plain', size: 5, file },
    ]);

    expect(engine.uploadAttachments).toHaveBeenCalledTimes(1);
    expect(service.queued()[0].attachments[0].attachmentId).toBe('att-queued');
    const stored = JSON.parse(localStorage.getItem(workspaceQueueStorageKey('source'))!) as Array<{
      attachments: Array<Record<string, unknown>>;
    }>;
    expect(stored[0].attachments[0]).toMatchObject({
      id: 'attachment:1',
      name: 'note.txt',
      attachmentId: 'att-queued',
    });
    expect(stored[0].attachments[0]).not.toHaveProperty('file');
  });

  it('restores a queued attachment reference after a reload and sends it', async () => {
    localStorage.setItem(
      workspaceQueueStorageKey('source'),
      JSON.stringify([
        {
          id: 'queued:1',
          text: 'with file',
          attachments: [
            {
              id: 'attachment:1',
              name: 'note.txt',
              mime: 'text/plain',
              size: 5,
              attachmentId: 'att-restored',
            },
          ],
        },
      ])
    );
    build('ws-1', null);
    page.sessions.set([{ ...row('source', 'Conversation') } as never]);
    await service.openSession('source', 'Conversation', 'ws-1');

    await vi.waitFor(() => expect(engine.send).toHaveBeenCalled(), { timeout: 2000 });
    const [text, attachments] = engine.send.mock.calls[0] as unknown as [
      string,
      Array<{ attachmentId?: string }>,
    ];
    expect(text).toBe('with file');
    expect(attachments.map((entry) => entry.attachmentId)).toEqual(['att-restored']);
  });

  it('tells the user an old queued entry lost its bytes and does not block the next entry', async () => {
    localStorage.setItem(
      workspaceQueueStorageKey('source'),
      JSON.stringify([
        {
          id: 'queued:1',
          text: '',
          attachments: [
            { id: 'attachment:1', name: 'old.png', mime: 'image/png', size: 5, file: {} },
          ],
        },
        { id: 'queued:2', text: 'next message', attachments: [] },
      ])
    );
    build('ws-1', null);
    page.sessions.set([{ ...row('source', 'Conversation') } as never]);
    await service.openSession('source', 'Conversation', 'ws-1');

    await vi.waitFor(() => expect(engine.send).toHaveBeenCalled(), { timeout: 2000 });
    expect((engine.send.mock.calls[0] as unknown[])[0]).toBe('next message');
    expect(engine.error()).toBe('harness.workspace.composer.queueAttachmentsUnavailable');
    expect(service.queued()).toEqual([]);
  });

  it('keeps an old queued message with a lost attachment in the composer marked and never sends it alone', async () => {
    localStorage.setItem(
      workspaceQueueStorageKey('source'),
      JSON.stringify([
        {
          id: 'queued:1',
          text: 'old waiting message',
          attachments: [
            { id: 'attachment:1', name: 'old.png', mime: 'image/png', size: 5, file: {} },
          ],
        },
      ])
    );
    build('ws-1', null);
    page.sessions.set([{ ...row('source', 'Conversation') } as never]);
    await service.openSession('source', 'Conversation', 'ws-1');

    await vi.waitFor(
      () => expect(engine.error()).toBe('harness.workspace.composer.queueAttachmentsUnavailable'),
      { timeout: 2000 }
    );
    expect(engine.send).not.toHaveBeenCalled();
    expect(service.queued()).toEqual([]);
    expect(localStorage.getItem(workspaceQueueStorageKey('source'))).toBeNull();
    expect(service.takeComposerDraft()).toMatchObject({
      text: 'old waiting message',
      attachments: [],
    });
  });

  it('recovers an old queued entry of a restored conversation with a transcript and sends a normal waiting message', async () => {
    api.history.mockResolvedValue(finishedTurn);
    localStorage.setItem(
      workspaceQueueStorageKey('source'),
      JSON.stringify([
        {
          id: 'queued:old',
          text: 'old waiting message',
          attachments: [{ id: 'attachment:old', name: 'old.txt', mime: 'text/plain', size: 5 }],
        },
      ])
    );
    build('ws-1', null);
    page.sessions.set([{ ...row('source', 'Conversation') } as never]);
    await service.openSession('source', 'Conversation', 'ws-1');

    await vi.waitFor(
      () => expect(engine.error()).toBe('harness.workspace.composer.queueAttachmentsUnavailable'),
      { timeout: 2000 }
    );
    expect(engine.send).not.toHaveBeenCalled();
    expect(service.takeComposerDraft()).toMatchObject({ text: 'old waiting message', attachments: [] });
    expect(localStorage.getItem(workspaceQueueStorageKey('source'))).toBeNull();

    localStorage.setItem(
      workspaceQueueStorageKey('source'),
      JSON.stringify([{ id: 'queued:next', text: 'normal waiting message', attachments: [] }])
    );
    build('ws-1', null);
    await service.openSession('source', 'Conversation', 'ws-1');

    await vi.waitFor(
      () => expect(engine.send).toHaveBeenCalledWith('normal waiting message', [], [], undefined),
      { timeout: 2000 }
    );
  });

  it('goes on with the restored queue once a conversation that still follows a turn settles', async () => {
    api.history.mockResolvedValue(finishedTurn);
    api.getSession
      .mockResolvedValueOnce({ sessionId: 'source', running: false, pendingMessages: ['u-pending'] })
      .mockImplementation(async (sessionId: string) => ({
        sessionId,
        running: false,
        pendingMessages: [],
      }));
    localStorage.setItem(
      workspaceQueueStorageKey('source'),
      JSON.stringify([{ id: 'queued:next', text: 'sent after settle', attachments: [] }])
    );
    build('ws-1', null);
    page.sessions.set([{ ...row('source', 'Conversation') } as never]);
    await service.openSession('source', 'Conversation', 'ws-1');

    await vi.waitFor(
      () => expect(engine.send).toHaveBeenCalledWith('sent after settle', [], [], undefined),
      { timeout: 1400 }
    );
  });

  it('keeps a queued message and shows its error when a queued flush fails', async () => {
    localStorage.setItem(
      workspaceQueueStorageKey('source'),
      JSON.stringify([
        { id: 'queued:1', text: 'fails to send', attachments: [] },
      ])
    );
    build('ws-1', null);
    engine.send = vi.fn(async () => {
      throw new Error('upload failed');
    });
    page.sessions.set([{ ...row('source', 'Conversation') } as never]);
    await service.openSession('source', 'Conversation', 'ws-1');

    await vi.waitFor(() => expect(engine.error()).toBe('upload failed'), { timeout: 2000 });
    expect(service.queued().map((entry) => entry.text)).toEqual(['fails to send']);
    expect(JSON.parse(localStorage.getItem(workspaceQueueStorageKey('source'))!)).toHaveLength(1);
  });






  it('forgets the right panel, draft, queue and tab of an archived conversation and returns the screen to a new conversation', async () => {
    build('ws-1', 'source');
    const ended: string[] = [];
    const disposeEnd = onRightPanelSessionEnd((id) => ended.push(id));
    try {
      page.openTabs.set([
        { sessionId: 'source', title: 'Source' },
        { sessionId: 'keep', title: 'Keep' },
      ]);
      saveDraft(localStorage, 'ws-1', 'keep', 'draft of keep');
      service.noteComposerDraft({ text: 'unsent archived draft', attachments: [] });
      await waitForDraft('ws-1', 'source', 'unsent archived draft');
      engine.running.set(true);
      await service.sendMessage('queued archived message');
      expect(localStorage.getItem(workspaceQueueStorageKey('source'))).not.toBeNull();
      const resetCalls = engine.reset.mock.calls.length;

      service.forgetArchivedSession('source');
      window.dispatchEvent(new Event('pagehide'));
      await new Promise((resolve) => setTimeout(resolve, 400));

      expect(ended).toEqual(['source']);
      expect(read('ws-1', 'source')).toBeNull();
      expect(read('ws-1', 'keep')).toContain('draft of keep');
      expect(localStorage.getItem(workspaceQueueStorageKey('source'))).toBeNull();
      expect(service.queued()).toEqual([]);
      expect(page.openTabs()).toEqual([{ sessionId: 'keep', title: 'Keep' }]);
      expect(service.activeSessionId()).toBeNull();
      expect(service.draftSessionId()).toBeTruthy();
      expect(engine.reset.mock.calls.length).toBeGreaterThan(resetCalls);
      expect(engine.configure).toHaveBeenLastCalledWith({
        sessionId: service.draftSessionId(),
      });
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
        ['/workspace', 'ws-1'],
        { queryParams: {} }
      );
      // What was not sent goes to the conversation that takes its place.
      expect(service.takeComposerDraft()?.text).toBe('queued archived message\n\nunsent archived draft');
    } finally {
      disposeEnd();
    }
  });

  it('leaves the open conversation and its queue alone when another conversation is archived', async () => {
    build('ws-1', 'active');
    const ended: string[] = [];
    const disposeEnd = onRightPanelSessionEnd((id) => ended.push(id));
    try {
      page.openTabs.set([
        { sessionId: 'source', title: 'Source' },
        { sessionId: 'active', title: 'Active' },
      ]);
      saveDraft(localStorage, 'ws-1', 'source', 'draft of source');
      saveDraft(localStorage, 'ws-1', 'active', 'draft of active');
      engine.running.set(true);
      await service.sendMessage('queued active message');
      const resetCalls = engine.reset.mock.calls.length;
      const navigate = TestBed.inject(Router).navigate as unknown as ReturnType<typeof vi.fn>;
      navigate.mockClear();

      service.forgetArchivedSession('source');

      expect(ended).toEqual(['source']);
      expect(read('ws-1', 'source')).toBeNull();
      expect(read('ws-1', 'active')).toContain('draft of active');
      expect(localStorage.getItem(workspaceQueueStorageKey('active'))).not.toBeNull();
      expect(service.queued().map(({ text }) => text)).toEqual(['queued active message']);
      expect(page.openTabs()).toEqual([{ sessionId: 'active', title: 'Active' }]);
      expect(service.activeSessionId()).toBe('active');
      expect(service.draftSessionId()).toBeNull();
      expect(engine.reset.mock.calls.length).toBe(resetCalls);
      expect(navigate).not.toHaveBeenCalled();
    } finally {
      disposeEnd();
    }
  });

  it('follows another tab archiving the open conversation through the session-removed notice', async () => {
    build('ws-1', 'source');
    const ended: string[] = [];
    const disposeEnd = onRightPanelSessionEnd((id) => ended.push(id));
    try {
      page.openTabs.set([{ sessionId: 'source', title: 'Source' }]);
      service.noteComposerDraft({ text: 'draft from the other tab', attachments: [] });
      await waitForDraft('ws-1', 'source', 'draft from the other tab');
      engine.running.set(true);
      await service.sendMessage('queued from the other tab');

      notify({ type: 'session-removed', sessionId: 'source' });
      await vi.waitFor(() => expect(service.draftSessionId()).toBeTruthy());

      expect(ended).toEqual(['source']);
      expect(read('ws-1', 'source')).toBeNull();
      expect(localStorage.getItem(workspaceQueueStorageKey('source'))).toBeNull();
      expect(service.queued()).toEqual([]);
      expect(page.openTabs()).toEqual([]);
      expect(service.activeSessionId()).toBeNull();
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
        ['/workspace', 'ws-1'],
        { queryParams: {} }
      );
    } finally {
      disposeEnd();
    }
  });

  it('C23 marks a conversation as read when it is opened, silently ignoring a refusal, and opens it again', async () => {
    build('ws-1', null);
    await service.openSession('source', 'Conversation', 'ws-1');
    expect(api.markSessionRead).toHaveBeenCalledExactlyOnceWith('source');

    // The open conversation stays open without another mark: putting unread on it keeps the mark.
    api.markSessionRead.mockClear();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.markSessionRead).not.toHaveBeenCalled();

    await service.openSession('source', 'Conversation', 'ws-1');
    expect(api.markSessionRead).toHaveBeenCalledExactlyOnceWith('source');

    api.markSessionRead.mockRejectedValueOnce(new Error('refused'));
    await service.openSession('child', 'Child', 'ws-1');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.markSessionRead).toHaveBeenLastCalledWith('child');
    expect(toastError).not.toHaveBeenCalled();
  });

  it('C25 follows another tab deleting a conversation through session-deleted, forgetting draft, queue, fast mode and side panel tabs', async () => {
    const fast = { id: 'fast', name: 'fast', providerId: 'p', supportsFast: true };
    build('ws-1', 'source');
    const ended: string[] = [];
    const disposeEnd = onRightPanelSessionEnd((id) => ended.push(id));
    try {
      page.sessions.set([{ ...row('source', 'Source'), provider: 'p', model: 'fast' }] as never);
      page.models.set([fast]);
      TestBed.tick();
      service.selectFastMode(true);
      expect(loadFastMode(sessionStorage, 'source')).toBe(true);
      page.openTabs.set([
        { sessionId: 'source', title: 'Source' },
        { sessionId: 'keep', title: 'Keep' },
      ]);
      service.noteComposerDraft({ text: 'draft of the deleted one', attachments: [] });
      await waitForDraft('ws-1', 'source', 'draft of the deleted one');
      engine.running.set(true);
      await service.sendMessage('queued before the delete');
      expect(localStorage.getItem(workspaceQueueStorageKey('source'))).not.toBeNull();

      notify({ type: 'session-deleted', sessionId: 'source' });
      await vi.waitFor(() => expect(service.draftSessionId()).toBeTruthy());

      expect(ended).toEqual(['source']);
      expect(read('ws-1', 'source')).toBeNull();
      expect(localStorage.getItem(workspaceQueueStorageKey('source'))).toBeNull();
      expect(service.queued()).toEqual([]);
      expect(hasFastModeChoice(sessionStorage, 'source')).toBe(false);
      expect(page.openTabs()).toEqual([{ sessionId: 'keep', title: 'Keep' }]);
      expect(service.activeSessionId()).toBeNull();
      expect(page.sessions().some((session) => session.sessionId === 'source')).toBe(false);
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
        ['/workspace', 'ws-1'],
        { queryParams: {} }
      );
    } finally {
      disposeEnd();
    }
  });

  it('C25 has one way for a conversation that is gone: forgetDeletedSession drops it from the list and the page', async () => {
    build('ws-1', 'source');
    page.sessions.set([row('source', 'Source'), row('keep', 'Keep')] as never);
    page.openTabs.set([
      { sessionId: 'source', title: 'Source' },
      { sessionId: 'keep', title: 'Keep' },
    ]);
    service.forgetDeletedSession('source');
    await vi.waitFor(() => expect(service.draftSessionId()).toBeTruthy());
    expect(page.sessions().map((session) => session.sessionId)).toEqual(['keep']);
    expect(page.openTabs()).toEqual([{ sessionId: 'keep', title: 'Keep' }]);
    expect(service.activeSessionId()).toBeNull();
  });

  it('C25 leaves the open conversation when the connection comes back and the server answers 404', async () => {
    build('ws-1', 'source');
    const ended: string[] = [];
    const disposeEnd = onRightPanelSessionEnd((id) => ended.push(id));
    try {
      page.sessions.set([row('source', 'Source')] as never);
      page.openTabs.set([{ sessionId: 'source', title: 'Source' }]);
      engine.running.set(true);
      await service.sendMessage('queued in the deleted one');
      const gone = Object.assign(new Error('Session not found'), { code: 404, status: 404 });
      api.getSession.mockRejectedValue(gone);
      api.history.mockRejectedValue(gone);
      api.listSessions.mockResolvedValue([]);
      reconnect();
      await vi.waitFor(() => expect(service.activeSessionId()).toBeNull());
      expect(service.draftSessionId()).toBeTruthy();
      expect(page.openTabs()).toEqual([]);
      expect(page.sessions().some((session) => session.sessionId === 'source')).toBe(false);
      expect(localStorage.getItem(workspaceQueueStorageKey('source'))).toBeNull();
      expect(ended).toEqual(['source']);
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(
        ['/workspace', 'ws-1'],
        { queryParams: {} }
      );
    } finally {
      disposeEnd();
    }
  });

  it('C25 keeps the open conversation when the connection comes back and the server fails another way', async () => {
    build('ws-1', 'source');
    page.sessions.set([row('source', 'Source')] as never);
    page.openTabs.set([{ sessionId: 'source', title: 'Source' }]);
    api.getSession.mockRejectedValue(Object.assign(new Error('offline'), { status: 503 }));
    reconnect();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(service.activeSessionId()).toBe('source');
    expect(page.openTabs()).toEqual([{ sessionId: 'source', title: 'Source' }]);
  });


  const newConversationState = async (): Promise<{
    service: ReturnType<DcfHarnessPanesService['focused']>;
    id: string;
  }> => {
    build('ws-1', null);
    await service.newSession();
    const id = service.activeSessionId()!;
    const attachment = { id: 'attachment:1', name: 'notes.txt', mime: 'text/plain', size: 5 };
    service.keepDraft(id, {
      text: 'typed and not sent',
      attachments: [attachment as never],
    });
    await waitForDraft('ws-1', id, 'typed and not sent');
    engine.running.set(true);
    await service.sendMessage('queued while new');
    return { service, id };
  };

  const expectNewConversationKept = (
    id: string,
    draft: { text: string; attachments: readonly unknown[] } | null
  ): void => {
    expect(service.activeSessionId()).toBe(id);
    expect(service.draftSessionId()).toBeNull();
    expect(page.openTabs()).toEqual([{ sessionId: id, title: '' }]);
    expect(read('ws-1', id)).toContain('typed and not sent');
    expect(service.queued().map((entry) => entry.text)).toEqual(['queued while new']);
    expect(localStorage.getItem(workspaceQueueStorageKey(id))).not.toBeNull();
    expect(draft?.text).toContain('typed and not sent');
    expect(draft?.attachments).toHaveLength(1);
  };

  it('C25 keeps an unsent new conversation draft, queue, tab and attachments when the tab is shown again', async () => {
    await newConversationState();
    const id = service.activeSessionId()!;
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(read('ws-1', id)).toContain('typed and not sent');
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    const gone = Object.assign(new Error('Session not found'), { code: 404, status: 404 });
    api.getSession.mockRejectedValue(gone);
    api.history.mockRejectedValue(gone);
    api.listSessions.mockResolvedValue([]);
    reconnect();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expectNewConversationKept(id, service.takeComposerDraft());
  });

  it('C25 keeps an unsent new conversation draft, queue, tab and attachments after a cut of the connection comes back', async () => {
    await newConversationState();
    const id = service.activeSessionId()!;
    api.getSession.mockRejectedValueOnce(Object.assign(new Error('offline'), { status: 0 }));
    reconnect();
    await new Promise((resolve) => setTimeout(resolve, 50));
    const gone = Object.assign(new Error('Session not found'), { code: 404, status: 404 });
    api.getSession.mockRejectedValue(gone);
    api.history.mockRejectedValue(gone);
    reconnect();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expectNewConversationKept(id, service.takeComposerDraft());
  });

  it('C25 keeps an unsent new conversation draft, queue, tab and attachments after the server restarts', async () => {
    await newConversationState();
    const id = service.activeSessionId()!;
    const gone = Object.assign(new Error('Session not found'), { code: 404, status: 404 });
    api.getSession.mockRejectedValue(gone);
    api.history.mockRejectedValue(gone);
    api.listSessions.mockResolvedValue([]);
    reconnect();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expectNewConversationKept(id, service.takeComposerDraft());
  });

  describe('a conversation is deleted only by the word of the server', () => {
    /** Conversations the server has; every other id is a 404 from the start. */
    let onServer: Set<string>;
    const settle = (ms = 60): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
    const gone = (): Error => Object.assign(new Error('Session not found'), { code: 404, status: 404 });
    const offline = (): Error => Object.assign(new Error('offline'), { status: 0 });
    const file = (name: string): never =>
      ({ id: `attachment:${name}`, name, mime: 'text/plain', size: 5, attachmentId: `stored-${name}` }) as never;

    /** Transport of the real chat: each send takes the next answer, and waits when there is none. */
    const transportOf = (...answers: Array<() => Promise<unknown>>) => ({
      send: vi.fn(() => (answers.shift() ?? (() => new Promise(() => undefined)))()),
      stream: vi.fn(),
      cancel: vi.fn(async () => undefined),
      stop: vi.fn(async () => true),
      detach: vi.fn(),
    });

    const compose = (conversation: string, text: string, attachments: never[] = []): (() => void) =>
      service.registerComposer({
        conversation: () => conversation,
        read: () => ({ text, attachments }),
        show: vi.fn(),
        mayFocus: () => true,
      });

    const liveEvent = (sessionId: string): void =>
      service.recordLiveFrame({
        kind: 'session',
        channel: 'session/event',
        sessionId,
        data: { id: `${sessionId}:0`, sessionId, seq: 0, type: 'user/message', payload: { id: 'u1', content: 'first', role: 'user' }, ts: 0 },
      } as never);

    beforeEach(() => {
      onServer = new Set();
      api.getSession.mockImplementation(async (sessionId: string) => {
        if (!onServer.has(sessionId)) throw gone();
        return { sessionId, running: false, pendingMessages: [] };
      });
      api.history.mockImplementation((async (sessionId: string) => {
        if (!onServer.has(sessionId)) throw gone();
        return [];
      }) as never);
      api.listSessions.mockImplementation((async () => [...onServer].map((id) => row(id, id))) as never);
    });

    afterEach(() => {
      api.listSessions.mockReset().mockResolvedValue([]);
    });

    const expectKept = (id: string): void => {
      expect(service.activeSessionId()).toBe(id);
      expect(page.openTabs().map((tab) => tab.sessionId)).toEqual([id]);
    };

    it.each(['loaded again', 'opened in a second tab'])('keeps a new conversation whose address is %s', async (how) => {
      build('ws-1', null, transportOf());
      await service.newSession();
      const id = service.activeSessionId()!;
      service.noteComposerDraft({ text: 'typed before', attachments: [] });
      if (how === 'loaded again') window.dispatchEvent(new Event('pagehide'));
      else await waitForDraft('ws-1', id, 'typed before');

      build('ws-1', null, transportOf());
      await service.openSession(id, undefined, 'ws-1');
      expect(service.takeComposerDraft()?.text).toBe('typed before');
      reconnect();
      await settle();
      expectKept(id);
      expect(read('ws-1', id)).toContain('typed before');
    });

    it('keeps a refused first message on screen, also after a second reconnection', async () => {
      build('ws-1', null, transportOf(() => Promise.reject(offline())));
      const chat = TestBed.inject(HARNESS_CHAT_ENGINE);
      await service.newSession();
      const id = service.activeSessionId()!;
      await service.sendMessage('my first long message');
      await vi.waitFor(() => expect(chat.error()).toBe('offline'));
      reconnect();
      await settle();
      reconnect();
      await settle();
      expectKept(id);
      expect(JSON.stringify(chat.transcript()?.messages)).toContain('my first long message');
    });

    it('keeps a first message on its way and the one queued behind it', async () => {
      build('ws-1', null, transportOf());
      const chat = TestBed.inject(HARNESS_CHAT_ENGINE);
      await service.newSession();
      const id = service.activeSessionId()!;
      await service.sendMessage('first on its way');
      await vi.waitFor(() => expect(chat.running()).toBe(true));
      await service.sendMessage('queued behind it');
      reconnect();
      await settle();
      expectKept(id);
      expect(JSON.stringify(chat.transcript()?.messages)).toContain('first on its way');
      expect(service.queued().map(({ text }) => text)).toEqual(['queued behind it']);
      expect(localStorage.getItem(workspaceQueueStorageKey(id))).toContain('queued behind it');
    });

    it('keeps the text of a first message stopped before it left', async () => {
      let release!: (view: unknown) => void;
      const held = new Promise((resolve) => (release = resolve));
      const permission = api as unknown as { selectSessionPermission?: unknown };
      permission.selectSessionPermission = vi.fn(() => held);
      onServer.add('source');
      const transport = transportOf();
      try {
        build('ws-1', null, transport);
        service.setNewSessionMode('agent');
        await service.newSession();
        const id = service.activeSessionId()!;
        service.keepDraft(id, { text: 'never left', attachments: [] });
        await waitForDraft('ws-1', id, 'never left');
        const sending = service.sendMessage('never left').then(() => 'sent', () => 'refused');
        await settle();
        const opening = service.openSession('source', 'Source', 'ws-1');
        await vi.waitFor(() => expect(service.activeSessionId()).toBe('source'));
        release({ mode: 'agent', enforced: true });
        expect(await sending).toBe('refused');
        await opening;
        expect(transport.send).not.toHaveBeenCalled();
        await service.openSession(id, undefined, 'ws-1');
        reconnect();
        await settle();
        expect(service.activeSessionId()).toBe(id);
        expect(read('ws-1', id)).toContain('never left');
        expect(service.takeComposerDraft()?.text).toBe('never left');
      } finally {
        delete permission.selectSessionPermission;
      }
    });

    it('obeys a real delete after a refused first message and a good retry', async () => {
      build('ws-1', null, transportOf(() => Promise.reject(offline())));
      const chat = TestBed.inject(HARNESS_CHAT_ENGINE);
      await service.newSession();
      const id = service.activeSessionId()!;
      await service.sendMessage('one');
      await vi.waitFor(() => expect(chat.running()).toBe(false));
      await settle();
      await service.sendMessage('one');
      await vi.waitFor(() => expect(chat.running()).toBe(true));
      notify({ type: 'session-deleted', sessionId: id });
      expect(service.activeSessionId()).toBeNull();
      expect(page.openTabs()).toEqual([]);
    });

    it('obeys a real delete after an attachment of the first message was refused', async () => {
      const upload = vi.fn().mockRejectedValueOnce(new Error('upload refused')).mockImplementation(async (files: unknown[]) => files);
      build('ws-1', null, { ...transportOf(), uploadAttachments: upload });
      await service.newSession();
      const id = service.activeSessionId()!;
      const picked = { id: 'attachment:1', name: 'a.txt', mime: 'text/plain', size: 1 } as never;
      await expect(service.sendMessage('one', [picked])).rejects.toThrow('upload refused');
      await service.sendMessage('one', [picked]);
      notify({ type: 'session-deleted', sessionId: id });
      expect(service.activeSessionId()).toBeNull();
    });

    it('keeps everything through a cut and a restart of the server', async () => {
      onServer.add('known');
      build('ws-1', null, transportOf());
      await service.newSession();
      const id = service.activeSessionId()!;
      service.noteComposerDraft({ text: 'typed in the new one', attachments: [] });
      await waitForDraft('ws-1', id, 'typed in the new one');
      build('ws-1', null, transportOf());
      await service.openSession(id, undefined, 'ws-1');
      api.getSession.mockRejectedValueOnce(offline());
      reconnect();
      await settle();
      reconnect();
      await settle();
      expectKept(id);
      expect(read('ws-1', id)).toContain('typed in the new one');

      await service.openSession('known', 'Known', 'ws-1');
      service.noteComposerDraft({ text: 'typed in the known one', attachments: [] });
      await waitForDraft('ws-1', 'known', 'typed in the known one');
      api.getSession.mockRejectedValueOnce(Object.assign(new Error('restarting'), { status: 503 }));
      reconnect();
      await settle();
      reconnect();
      await settle();
      expect(service.activeSessionId()).toBe('known');
      expect(read('ws-1', 'known')).toContain('typed in the known one');
    });

    it('never takes a 404 that arrives after the first message was accepted', async () => {
      build('ws-1', null, transportOf());
      await service.newSession();
      const id = service.activeSessionId()!;
      await service.sendMessage('first');
      const refusals: Array<(error: Error) => void> = [];
      api.getSession.mockImplementation(() => new Promise<never>((_, reject) => refusals.push(reject)));
      reconnect();
      onServer.add(id);
      liveEvent(id);
      for (const answer of refusals) answer(gone());
      await settle();
      expectKept(id);
    });

    it('leaves a conversation begun here that was stored and then deleted while the tab slept', async () => {
      build('ws-1', null, transportOf());
      await service.newSession();
      const id = service.activeSessionId()!;
      await service.sendMessage('first');
      onServer.add(id);
      liveEvent(id);
      onServer.delete(id);
      reconnect();
      await vi.waitFor(() => expect(service.activeSessionId()).toBeNull());
      expect(page.openTabs()).toEqual([]);
    });

    it.each(['a 404 after the tab slept', 'the notice', 'the answer to the delete'])(
      'takes what was typed, queued and attached to a new conversation when the open one is deleted by %s',
      async (how) => {
        onServer.add('source');
        build('ws-1', null, transportOf());
        const chat = TestBed.inject(HARNESS_CHAT_ENGINE);
        saveDraft(localStorage, 'ws-1', '', 'already waiting');
        await service.openSession('source', 'Source', 'ws-1');
        await service.sendMessage('being answered');
        await vi.waitFor(() => expect(chat.running()).toBe(true));
        await service.sendMessage('queued one', [file('queued.txt')]);
        const dispose = compose('source', 'half written', [file('draft.txt')]);
        onServer.delete('source');
        if (how === 'the notice') notify({ type: 'session-deleted', sessionId: 'source' });
        else if (how === 'the answer to the delete') service.forgetDeletedSession('source');
        else reconnect();
        await vi.waitFor(() => expect(service.activeSessionId()).toBeNull());
        dispose();

        const whole = 'already waiting\n\nqueued one\n\nhalf written';
        expect(loadStoredDraft(localStorage, 'ws-1', '').text).toBe(whole);
        const draft = service.takeComposerDraft();
        expect(draft?.text).toBe(whole);
        expect(draft?.attachments.map(({ name }) => name)).toEqual(['queued.txt', 'draft.txt']);
        expect(service.queued()).toEqual([]);
        expect(page.openTabs()).toEqual([]);
        expect(read('ws-1', 'source')).toBeNull();
        expect(localStorage.getItem(workspaceQueueStorageKey('source'))).toBeNull();
      }
    );

    it('does not write the same text twice when two tabs had the deleted conversation open', async () => {
      onServer.add('source');
      for (let tab = 0; tab < 2; tab += 1) {
        build('ws-1', null, transportOf());
        await service.openSession('source', 'Source', 'ws-1');
        const dispose = compose('source', 'half written');
        notify({ type: 'session-deleted', sessionId: 'source' });
        dispose();
      }
      expect(service.takeComposerDraft()?.text).toBe('half written');
    });
  });

  describe('a refused message stays with its draft', () => {
    const settle = (ms = 60): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
    const offline = (): Error => Object.assign(new Error('offline'), { status: 0 });
    const pendingTransport = () => {
      let handlers: { onUserMessageStored?: (durableId: string) => void } | undefined;
      let settleResolve!: (value: { runId: string }) => void;
      let settleReject!: (error: unknown) => void;
      const transport = {
        send: vi.fn(
          (
            _request: unknown,
            received: { onUserMessageStored?: (durableId: string) => void }
          ) => {
            handlers = received;
            return new Promise<{ runId: string }>((res, rej) => {
              settleResolve = res;
              settleReject = rej;
            });
          }
        ),
        stream: vi.fn(),
        cancel: vi.fn(async () => undefined),
        stop: vi.fn(async () => true),
        detach: vi.fn(),
      };
      return {
        transport,
        stored: () => handlers?.onUserMessageStored?.('durable-1'),
        resolve: () => settleResolve({ runId: 'r1' }),
        reject: (error: unknown) => settleReject(error),
      };
    };

    it('keeps the stored draft until the server stores the message', async () => {
      const pending = pendingTransport();
      build('ws-1', 'source', pending.transport);
      service.noteComposerDraft({ text: 'kept until stored', attachments: [] });
      await waitForDraft('ws-1', 'source', 'kept until stored');
      await service.sendMessage('kept until stored');
      await settle();
      expect(read('ws-1', 'source')).toContain('"pending":"kept until stored"');

      pending.stored();
      await vi.waitFor(() => expect(read('ws-1', 'source')).toBeNull());
    });

    it('keeps a refused message with the draft and gives it back after a reload', async () => {
      const pending = pendingTransport();
      build('ws-1', 'source', pending.transport);
      service.noteComposerDraft({ text: 'refused text', attachments: [] });
      await waitForDraft('ws-1', 'source', 'refused text');
      await service.sendMessage('refused text');
      await settle();
      expect(read('ws-1', 'source')).toContain('"pending":"refused text"');
      pending.reject(offline());
      await settle();
      expect(read('ws-1', 'source')).toContain('refused text');
      expect(read('ws-1', 'source')).not.toContain('"pending"');

      build('ws-1', 'source');
      expect(service.takeComposerDraft()?.text).toBe('refused text');
    });

    it('does not take a refused message for stored when the same text was sent before', async () => {
      const old = {
        id: 'source:1',
        sessionId: 'source',
        seq: 1,
        type: 'user/message',
        payload: { id: 'u1', role: 'user', content: 'continue' },
        ts: 1,
      };
      const pending = pendingTransport();
      build('ws-1', null, pending.transport);
      api.history.mockResolvedValue([old] as never);
      await service.openSession('source', 'Source', 'ws-1');
      service.noteComposerDraft({ text: 'continue', attachments: [] });
      await waitForDraft('ws-1', 'source', 'continue');
      await service.sendMessage('continue');
      await settle();
      expect(read('ws-1', 'source')).toContain('"pending":"continue"');

      build('ws-1', null);
      api.history.mockResolvedValue([old] as never);
      await service.openSession('source', 'Source', 'ws-1');
      expect(service.takeComposerDraft()?.text).toBe('continue');
    });

  it('stops every timer and poll once its pane injector is destroyed', async () => {
    build('ws-1', 'source');
    TestBed.tick();
    await vi.waitFor(() => expect(api.sessionApprovals.mock.calls.length).toBeGreaterThan(0));
    let settle!: (value: never[]) => void;
    api.sessionApprovals.mockImplementationOnce(() => new Promise<never[]>((resolve) => (settle = resolve)));
    await vi.waitFor(() => expect(api.sessionApprovals.mock.calls.length).toBeGreaterThan(1), { timeout: 4000 });
    const calls = api.sessionApprovals.mock.calls.length;
    const injector = TestBed.inject(DcfHarnessPanesService).focusedInjector();
    injector.destroy();
    settle([]);
    await new Promise((resolve) => setTimeout(resolve, 1700));
    expect(api.sessionApprovals.mock.calls.length).toBe(calls);
  });

  it('does not read again once its pane injector is destroyed while a load is on its way', async () => {
    build('ws-1', null);
    let session!: (value: never) => void;
    let events!: (value: never[]) => void;
    api.getSession.mockImplementationOnce(() => new Promise<never>((resolve) => (session = resolve)));
    api.history.mockImplementationOnce(() => new Promise<never[]>((resolve) => (events = resolve)));
    const opening = service.openSession('source', 'Source', 'ws-1');
    await vi.waitFor(() => expect(events).toBeDefined());
    const reads = api.getSession.mock.calls.length;
    const histories = api.history.mock.calls.length;
    TestBed.inject(DcfHarnessPanesService).focusedInjector().destroy();
    session(row('source', 'Source') as never);
    events([]);
    await opening;
    await new Promise((resolve) => setTimeout(resolve));
    expect(api.getSession.mock.calls.length).toBe(reads);
    expect(api.history.mock.calls.length).toBe(histories);
  });

    it('a refused message of a room keeps its text', async () => {
      const cases = [
        [400, 'Name an agent with @ to bring it into the room.', 'RoomEmptyError'],
        [403, 'This action is not open to a remote device', 'ComputerOnlyError'],
        [409, 'The agent is paused and cannot answer now.', 'AgentPausedError'],
      ] as const;
      for (const [status, serverText, name] of cases) {
        const pending = pendingTransport();
        build('ws-1', 'room-1', pending.transport);
        page.sessions.set([
          { ...row('room-1', 'New room'), room: { members: [] }, model: '', createdAt: 1, updatedAt: 1 } as never,
        ]);
        service.noteComposerDraft({ text: 'anyone here?', attachments: [] });
        await waitForDraft('ws-1', 'room-1', 'anyone here?');
        await service.sendMessage('anyone here?');
        await settle();
        pending.reject(
          Object.assign(
            new Error(`Harness REST POST /sessions/room-1/messages failed: ${serverText} (${name}) (HTTP ${status})`),
            { code: status, status }
          )
        );
        await vi.waitFor(() => expect(TestBed.inject(HARNESS_CHAT_ENGINE).error()).toBe(serverText));
        expect(service.takeComposerDraft()?.text).toBe('anyone here?');
        expect(read('ws-1', 'room-1')).toContain('anyone here?');
      }
    });

    it('a refused queued message of a room keeps its text and shows the server reason', async () => {
      const pending = pendingTransport();
      build('ws-1', null, pending.transport);
      page.sessions.set([
        { ...row('room-1', 'New room'), room: { members: [] }, model: '', createdAt: 1, updatedAt: 1 } as never,
      ]);
      localStorage.setItem(
        workspaceQueueStorageKey('room-1'),
        JSON.stringify([{ id: 'queued:1', text: 'anyone here?', attachments: [] }])
      );
      await service.openSession('room-1', 'New room', 'ws-1');
      await vi.waitFor(() => expect(pending.transport.send).toHaveBeenCalled(), { timeout: 4000 });
      const serverText = 'Name an agent with @ to bring it into the room.';
      pending.reject(
        Object.assign(
          new Error(`Harness REST POST /sessions/room-1/messages failed: ${serverText} (RoomEmptyError) (HTTP 400)`),
          { code: 400, status: 400 }
        )
      );
      await vi.waitFor(() => expect(TestBed.inject(HARNESS_CHAT_ENGINE).error()).toBe(serverText));
      expect(service.queued()).toEqual([]);
      expect(service.takeComposerDraft()?.text).toBe('anyone here?');
    });

    it('keeps a message the server never stored after a reload, and drops one already stored while the page was closed', async () => {
      for (const stored of [false, true]) {
        const pending = pendingTransport();
        const text = stored ? 'accepted while closed' : 'never stored';
        build('ws-1', 'source', pending.transport);
        service.noteComposerDraft({ text, attachments: [] });
        await waitForDraft('ws-1', 'source', text);
        await service.sendMessage(text);
        await settle();
        expect(read('ws-1', 'source')).toContain(`"pending":"${text}"`);

        build('ws-1', null);
        api.history.mockResolvedValue(
          stored
            ? ([
                {
                  id: 'source:1',
                  sessionId: 'source',
                  seq: 1,
                  type: 'user/message',
                  payload: { id: 'u1', role: 'user', content: text },
                  ts: 1,
                },
              ] as never)
            : ([] as never)
        );
        await service.openSession('source', 'Source', 'ws-1');
        if (stored) {
          expect(read('ws-1', 'source')).toBeNull();
          expect(service.takeComposerDraft()).toBeNull();
        } else {
          expect(read('ws-1', 'source')).toContain(text);
          expect(service.takeComposerDraft()?.text).toBe(text);
        }
      }
    });
  });
});

describe('DcfHarnessConversationService goal strip state', () => {
  const view = (over: Record<string, unknown> = {}) => ({
    id: 'g1',
    revision: 1,
    objective: 'Ship it',
    phase: 'active',
    maxGoalRounds: 4,
    roundsStarted: 0,
    createdAt: 1,
    updatedAt: 1,
    activation: 'armed',
    ...over,
  });
  const event = (sessionId: string, seq: number, type: string, payload: Record<string, unknown>) => ({
    id: `${sessionId}:${seq}`,
    sessionId,
    seq,
    type,
    payload,
    ts: seq,
  });
  const engine = {
    running: signal(false),
    error: signal<string | null>(null),
    sessionId: 'engine-session',
    configure: vi.fn(),
    send: vi.fn(async () => undefined),
    cancel: vi.fn(async () => undefined),
    reset: vi.fn(),
    transcript: () => null,
  };
  const api = {
    history: vi.fn(async () => []),
    goal: vi.fn(),
    editGoal: vi.fn(),
    pauseGoal: vi.fn(),
    resumeGoal: vi.fn(),
    clearGoal: vi.fn(),
    listWorkspaces: vi.fn(async () => []),
    listSessions: vi.fn(async () => []),
    lastUsedModels: vi.fn(async () => ({ workspaces: {}, providers: {} })),
    branch: vi.fn(async () => ({ branch: null })),
    pendingInteractions: vi.fn(async () => []),
    terminalInteractions: vi.fn(async () => []),
    sessionApprovals: vi.fn(async () => []),
    sessionPermission: vi.fn(async () => ({ mode: 'edits', enforced: true })),
  };
  let service: ReturnType<DcfHarnessPanesService['focused']>;
  let connected: (() => void) | undefined;
  let notified: ((notice: { type: string; sessionId?: string }) => void) | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    connected = undefined;
    notified = undefined;
    api.goal.mockResolvedValue(null);
    engine.running.set(false);
    engine.error.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: HARNESS_WORKSPACE_API, useValue: api },
        { provide: HARNESS_PROVIDERS_API, useValue: api },
        {
          provide: HARNESS_WORKSPACE_NOTICES,
          useValue: {
            onNotice: (listener: (notice: { type: string; sessionId?: string }) => void) => {
              notified = listener;
              return () => undefined;
            },
            onConnected: (listener: () => void) => {
              connected = listener;
              return () => undefined;
            },
          },
        },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
        { provide: HARNESS_CHAT_ENGINE, useValue: engine as unknown as HarnessChatEngine },
      ],
    });
    TestBed.inject(WorkspaceService);
    service = TestBed.inject(DcfHarnessPanesService).focused();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  it('loads the goal of the open session and never shows the previous conversation goal', async () => {
    let resolveOther!: (value: unknown) => void;
    const other = new Promise((resolve) => (resolveOther = resolve));
    api.goal.mockImplementation(async (sessionId: string) => {
      if (sessionId === 's') return view();
      if (sessionId === 't') return other;
      return null;
    });
    service.activeSessionId.set('s');
    TestBed.tick();
    await vi.waitFor(() => expect(service.goal()?.id).toBe('g1'));

    service.activeSessionId.set('t');
    TestBed.tick();
    expect(service.goal()).toBeNull();
    resolveOther(view({ id: 'g2', objective: 'Other' }));
    await vi.waitFor(() => expect(service.goal()?.id).toBe('g2'));
    expect(api.goal).toHaveBeenCalledWith('s');
    expect(api.goal).toHaveBeenCalledWith('t');
  });

  it('never shows the previous conversation goal before the next tick', async () => {
    api.goal.mockResolvedValue(view());
    service.activeSessionId.set('s');
    TestBed.tick();
    await vi.waitFor(() => expect(service.goal()?.id).toBe('g1'));
    service.activeSessionId.set('t');
    expect(service.goal()).toBeNull();
    TestBed.tick();
  });

  it('refreshes the goal on a live goal/change event and ignores another session', async () => {
    api.goal
      .mockResolvedValueOnce(view())
      .mockResolvedValueOnce(view({ revision: 2, phase: 'paused', activation: 'disarmed', objective: 'Paused' }));
    service.activeSessionId.set('s');
    TestBed.tick();
    await vi.waitFor(() => expect(service.goal()?.phase).toBe('active'));

    service.recordLiveFrame({
      kind: 'session',
      channel: 'session/event',
      sessionId: 'other',
      data: event('other', 1, 'goal/change', {}),
    });
    expect(api.goal).toHaveBeenCalledTimes(1);

    service.recordLiveFrame({
      kind: 'session',
      channel: 'session/event',
      sessionId: 's',
      data: event('s', 1, 'goal/change', {}),
    });
    await vi.waitFor(() => expect(service.goal()?.phase).toBe('paused'));
    expect(service.goal()?.objective).toBe('Paused');
    expect(service.goal()?.activation).toBe('disarmed');
  });

  it('mutates the goal with the current compare-and-set reference and updates the strip', async () => {
    api.goal.mockResolvedValue(view());
    service.activeSessionId.set('s');
    TestBed.tick();
    await vi.waitFor(() => expect(service.goal()?.revision).toBe(1));

    api.editGoal.mockResolvedValue(view({ revision: 2, objective: 'Ship v2' }));
    await service.editGoal('Ship v2');
    expect(api.editGoal).toHaveBeenCalledWith('s', { id: 'g1', revision: 1 }, 'Ship v2');
    expect(service.goal()).toMatchObject({ revision: 2, objective: 'Ship v2', activation: 'armed' });

    api.pauseGoal.mockResolvedValue(view({ revision: 3, phase: 'paused', activation: 'disarmed' }));
    await service.pauseGoal();
    expect(api.pauseGoal).toHaveBeenCalledWith('s', { id: 'g1', revision: 2 });
    expect(service.goal()).toMatchObject({ revision: 3, phase: 'paused', activation: 'disarmed' });

    api.resumeGoal.mockResolvedValue(view({ revision: 4, objective: 'Ship v2', activation: 'armed' }));
    await service.resumeGoal();
    expect(api.resumeGoal).toHaveBeenCalledWith('s', { id: 'g1', revision: 3 });
    expect(service.goal()).toMatchObject({ revision: 4, phase: 'active', activation: 'armed' });

    api.clearGoal.mockResolvedValue({ id: 'g1', revision: 5 });
    await service.clearGoal();
    expect(api.clearGoal).toHaveBeenCalledWith('s', { id: 'g1', revision: 4 });
    expect(service.goal()).toBeNull();
  });

  it('keeps the goal and re-reads it when a mutation is rejected', async () => {
    api.goal
      .mockResolvedValueOnce(view())
      .mockResolvedValueOnce(view({ revision: 2, phase: 'paused', activation: 'disarmed' }));
    service.activeSessionId.set('s');
    TestBed.tick();
    await vi.waitFor(() => expect(service.goal()?.revision).toBe(1));

    api.pauseGoal.mockRejectedValueOnce({ message: 'stale revision (GOAL_STALE_REVISION)' });
    await expect(service.pauseGoal()).rejects.toMatchObject({
      message: 'stale revision (GOAL_STALE_REVISION)',
    });
    expect(service.goal()?.id).toBe('g1');
    await vi.waitFor(() => expect(api.goal).toHaveBeenCalledTimes(2));
  });

  it('reads the goal again after a command transcript refresh and a turn end', async () => {
    api.goal.mockResolvedValue(view());
    service.activeSessionId.set('s');
    TestBed.tick();
    await vi.waitFor(() => expect(service.goal()?.id).toBe('g1'));

    await service.refreshCommandTranscript('s');
    await vi.waitFor(() => expect(api.goal).toHaveBeenCalledTimes(2));

    service.recordLiveFrame({
      kind: 'session',
      channel: 'session/event',
      sessionId: 's',
      data: event('s', 2, 'turn/end', {}),
    });
    await vi.waitFor(() => expect(api.goal).toHaveBeenCalledTimes(3));
  });

  it('reads the goal again when the notice stream comes back, not on the idle approval poll', async () => {
    api.goal.mockResolvedValue(view({ revision: 2, phase: 'paused', activation: 'disarmed' }));
    service.activeSessionId.set('s');
    TestBed.tick();
    await vi.waitFor(() => expect(service.goal()?.phase).toBe('paused'));
    const reads = api.goal.mock.calls.length;
    const polls = api.sessionApprovals.mock.calls.length;

    connected?.();
    await vi.waitFor(() => expect(api.goal).toHaveBeenCalledTimes(reads + 1));

    await vi.waitFor(
      () => expect(api.sessionApprovals.mock.calls.length).toBeGreaterThan(polls),
      { timeout: 3000 }
    );
    expect(api.goal).toHaveBeenCalledTimes(reads + 1);
  });

  it('reads its goal once when a session-goal notice names the open session, and nothing for another session', async () => {
    api.goal.mockResolvedValue(view({ revision: 2, objective: 'Edited elsewhere' }));
    service.activeSessionId.set('s');
    TestBed.tick();
    await vi.waitFor(() => expect(service.goal()?.objective).toBe('Edited elsewhere'));
    const reads = api.goal.mock.calls.length;

    notified?.({ type: 'session-goal', sessionId: 'other' });
    expect(api.goal).toHaveBeenCalledTimes(reads);

    notified?.({ type: 'session-goal', sessionId: 's' });
    await vi.waitFor(() => expect(api.goal).toHaveBeenCalledTimes(reads + 1));
    expect(service.goal()?.objective).toBe('Edited elsewhere');
  });
});
