/**
 * @module harness-ui/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec
 * @summary Message ids sent by Fork and Roll back of {@link HarnessWorkspaceChatComponent}: the durable
 * id of a live message, and the message id itself for a reopened one. Roll back retracts the first user
 * message that the session log, not the screen, holds after the reply.
 */
import { ElementRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NgxTranslateService } from '@decaf-ts/for-angular';
import { AgentChatService } from '@harness/agent';
import type { AgentChatMessageView } from '@harness/agent';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HarnessPreferencesService } from '../../settings/harness-preferences.service';
import { HARNESS_WORKSPACE_API } from '../workspace-api';
import { WorkspaceService } from '../workspace.service';
import { HarnessWorkspaceChatComponent } from './harness-workspace-chat.component';

/** Handlers the template binds to the message actions. */
interface MessageHandlers {
  handleFork(message: AgentChatMessageView): void;
  handleRollback(message: AgentChatMessageView): void;
}

function message(role: AgentChatMessageView['role'], id: string, durableId?: string): AgentChatMessageView {
  return { id, role, content: id, attachments: [], knowledgeSourceIds: [], createdAt: '', durableId };
}

describe('HarnessWorkspaceChatComponent message ids', () => {
  const page = {
    activeSessionId: signal('session-1'),
    pendingApproval: signal(null),
    init: vi.fn(() => Promise.resolve()),
    forkFromMessage: vi.fn(),
    rollbackToMessage: vi.fn(),
  };
  const messages = signal<AgentChatMessageView[]>([]);
  let component: MessageHandlers;

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ElementRef, useValue: new ElementRef(document.createElement('div')) },
        { provide: HARNESS_WORKSPACE_API, useValue: {} },
        { provide: HarnessPreferencesService, useValue: {} },
        { provide: WorkspaceService, useValue: page },
        {
          provide: AgentChatService,
          useValue: { messages, running: signal(false), error: signal(null), sessionId: 'session-1' },
        },
      ],
    });
    component = TestBed.runInInjectionContext(
      () => new HarnessWorkspaceChatComponent()
    ) as unknown as MessageHandlers;
  });

  it('sends the durable ids of live messages, across a stopped turn', () => {
    const [first, last] = [message('assistant', 'run-1', 'event-3'), message('assistant', 'run-3', 'event-20')];
    messages.set([
      message('user', 'client-1', 'user-1'),
      first,
      message('user', 'client-2', 'user-2'),
      message('error', 'run-2'),
      message('user', 'client-3', 'user-3'),
      last,
    ]);

    component.handleFork(last);
    component.handleRollback(first);

    expect(page.forkFromMessage).toHaveBeenCalledWith('session-1', 'event-20');
    expect(page.rollbackToMessage).toHaveBeenCalledWith('session-1', 'event-3');
  });

  it('forks a stopped live reply, which the server never stored, at the message that opened its turn', () => {
    const stopped = message('assistant', 'run-2');
    messages.set([
      message('user', 'client-1', 'user-1'),
      message('assistant', 'run-1', 'event-3'),
      message('user', 'client-2', 'user-2'),
      stopped,
    ]);

    component.handleFork(stopped);

    expect(page.forkFromMessage).toHaveBeenCalledWith('session-1', 'user-2');
  });

  it('sends the message ids of a reopened session', () => {
    const reply = message('assistant', 'session-1:3');
    messages.set([message('user', 'user-1'), reply, message('user', 'user-2')]);

    component.handleFork(reply);
    component.handleRollback(reply);

    expect(page.forkFromMessage).toHaveBeenCalledWith('session-1', 'session-1:3');
    expect(page.rollbackToMessage).toHaveBeenCalledWith('session-1', 'session-1:3');
  });

  it('starts the workspace page data load even when the sidebar host is not mounted', () => {
    (component as unknown as HarnessWorkspaceChatComponent).ngOnInit();

    expect(page.init).toHaveBeenCalledTimes(1);
  });
});

describe('HarnessWorkspaceChatComponent roll back against the session log', () => {
  const messages = signal<AgentChatMessageView[]>([]);
  const error = signal<string | null>(null);
  const api = {
    history: vi.fn(),
    rewindSession: vi.fn(),
    listSessions: vi.fn().mockResolvedValue([]),
    branch: vi.fn().mockResolvedValue({ branch: null }),
    terminalInteractions: vi.fn().mockResolvedValue([]),
  };
  let component: MessageHandlers;

  /** Session log given as `[seq, 'user' | 'assistant', stored id]`, one turn per user message. */
  function log(...entries: [number, 'user' | 'assistant', string][]): void {
    api.history.mockResolvedValue(
      entries.map(([seq, role, id]) => ({
        id: `session-1:${seq}`,
        sessionId: 'session-1',
        seq,
        ts: seq,
        type: `${role}/message`,
        payload: role === 'user' ? { id, role, content: id } : { message: { role, content: id } },
      }))
    );
  }

  beforeEach(() => {
    api.history.mockReset();
    api.rewindSession.mockReset().mockResolvedValue({ childSessionId: '' });
    error.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ElementRef, useValue: new ElementRef(document.createElement('div')) },
        { provide: HARNESS_WORKSPACE_API, useValue: api },
        { provide: HarnessPreferencesService, useValue: {} },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
        {
          provide: AgentChatService,
          useValue: { messages, running: signal(false), error, sessionId: 'session-1', reset: vi.fn(), configure: vi.fn() },
        },
      ],
    });
    TestBed.inject(WorkspaceService).activeSessionId.set('session-1');
    component = TestBed.runInInjectionContext(
      () => new HarnessWorkspaceChatComponent()
    ) as unknown as MessageHandlers;
  });

  it('cuts before a failed turn that Retry took off the screen', async () => {
    log([3, 'user', 'user-f1'], [7, 'assistant', 'f1'], [13, 'user', 'user-failed'], [21, 'user', 'user-retried'], [25, 'user', 'user-f3']);
    const reply = message('assistant', 'run-1', 'session-1:7');
    messages.set([
      message('user', 'client-1', 'user-f1'),
      reply,
      message('user', 'client-3', 'user-retried'),
      message('error', 'run-3'),
      message('user', 'client-4', 'user-f3'),
    ]);

    component.handleRollback(reply);

    await vi.waitFor(() =>
      expect(api.rewindSession).toHaveBeenCalledWith('session-1', { retractedUserMessageId: 'user-failed' })
    );
  });

  it('cuts before a turn sent from another tab', async () => {
    log([3, 'user', 'user-a1'], [7, 'assistant', 'a1'], [13, 'user', 'user-b2'], [17, 'assistant', 'b2'], [23, 'user', 'user-a4'], [27, 'assistant', 'a4']);
    const reply = message('assistant', 'run-1', 'session-1:7');
    messages.set([
      message('user', 'client-1', 'user-a1'),
      reply,
      message('user', 'client-2', 'user-a4'),
      message('assistant', 'run-2', 'session-1:27'),
    ]);

    component.handleRollback(reply);

    await vi.waitFor(() =>
      expect(api.rewindSession).toHaveBeenCalledWith('session-1', { retractedUserMessageId: 'user-b2' })
    );
  });

  it('cuts after the turn of a stopped reply, which the log does not hold', async () => {
    log([3, 'user', 'user-1'], [7, 'assistant', 'one'], [13, 'user', 'user-stopped'], [21, 'user', 'user-other-tab'], [29, 'user', 'user-3']);
    const stopped = message('assistant', 'run-2');
    messages.set([
      message('user', 'client-1', 'user-1'),
      message('assistant', 'run-1', 'session-1:7'),
      message('user', 'client-2', 'user-stopped'),
      stopped,
      message('user', 'client-3', 'user-3'),
    ]);

    component.handleRollback(stopped);

    await vi.waitFor(() =>
      expect(api.rewindSession).toHaveBeenCalledWith('session-1', { retractedUserMessageId: 'user-other-tab' })
    );
  });

  it('reports an error and rewinds nothing when the log does not know the reply', async () => {
    log([3, 'user', 'user-1'], [13, 'user', 'user-2']);
    const reply = message('assistant', 'run-1');
    messages.set([message('user', 'client-1'), reply, message('user', 'client-2', 'user-2')]);

    component.handleRollback(reply);

    await vi.waitFor(() => expect(error()).toBeTruthy());
    expect(api.rewindSession).not.toHaveBeenCalled();
  });
});
