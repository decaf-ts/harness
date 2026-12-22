/**
 * @module harness-ui/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec
 * @summary Message ids sent by Fork and Roll back of {@link HarnessWorkspaceChatComponent}: the durable
 * id of a live message, and the message id itself for a reopened one.
 */
import { ElementRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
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
    expect(page.rollbackToMessage).toHaveBeenCalledWith('session-1', 'user-2');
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
    expect(page.rollbackToMessage).toHaveBeenCalledWith('session-1', 'user-2');
  });
});
