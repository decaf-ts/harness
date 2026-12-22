/**
 * @module harness-ui/workspaces/workspace.service.spec
 * @summary Fork and rewind of {@link WorkspaceService}: a fork opens the child in a tab of its own
 * and switches to it; a rewind continues in the tab of the archived source.
 */
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { NgxTranslateService } from '@decaf-ts/for-angular';
import { AgentChatService } from '@harness/agent';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HARNESS_WORKSPACE_API } from './workspace-api';
import { WorkspaceService } from './workspace.service';

const TABS = [
  { sessionId: 'before', title: 'Before' },
  { sessionId: 'source', title: 'Conversation' },
  { sessionId: 'after', title: 'After' },
];

function row(sessionId: string, title: string): Record<string, unknown> {
  return { sessionId, title, workspaceId: 'ws-1', status: 'active' };
}

describe('WorkspaceService fork and rewind', () => {
  let service: WorkspaceService;
  let navigate: ReturnType<typeof vi.fn>;
  let error: ReturnType<typeof signal<string | null>>;
  const api = {
    listSessions: vi.fn(),
    history: vi.fn(),
    branch: vi.fn(),
    terminalInteractions: vi.fn(),
    forkSession: vi.fn(),
    rewindSession: vi.fn(),
  };

  beforeEach(() => {
    api.listSessions.mockReset().mockResolvedValue([
      row('source', 'Conversation'),
      row('child', 'Conversation'),
    ]);
    api.history.mockReset().mockResolvedValue([
      { id: 'source:3', sessionId: 'source', seq: 3, type: 'assistant/message', payload: {}, ts: 3 },
      { id: 'source:5', sessionId: 'source', seq: 5, type: 'user/message', payload: { id: 'user-2' }, ts: 5 },
    ]);
    api.branch.mockReset().mockResolvedValue({ branch: null });
    api.terminalInteractions.mockReset().mockResolvedValue([]);
    api.forkSession.mockReset().mockResolvedValue({ sessionId: 'child' });
    api.rewindSession.mockReset().mockResolvedValue({ childSessionId: 'child' });
    error = signal<string | null>(null);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: HARNESS_WORKSPACE_API, useValue: api },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
        {
          provide: AgentChatService,
          useValue: { running: signal(false), error, reset: vi.fn(), configure: vi.fn() },
        },
      ],
    });
    service = TestBed.inject(WorkspaceService);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true) as never;
    service.activeWorkspaceId.set('ws-1');
    service.activeSessionId.set('source');
    service.openTabs.set(TABS);
  });

  it('opens a fork in its own tab and switches to it', async () => {
    await expect(service.forkFromMessage('source', 'message')).resolves.toBe('child');

    expect(service.activeSessionId()).toBe('child');
    expect(service.openTabs()).toEqual([...TABS, { sessionId: 'child', title: 'Conversation' }]);
    expect(navigate).toHaveBeenCalledWith(['/workspace', 'ws-1'], { queryParams: { sessionId: 'child' } });
  });

  it('continues a rewind in the tab of its source', async () => {
    await expect(service.rollbackToMessage('source', 'source:3')).resolves.toBe('child');

    expect(service.activeSessionId()).toBe('child');
    expect(service.openTabs()).toEqual([TABS[0], { sessionId: 'child', title: 'Conversation' }, TABS[2]]);
    expect(navigate).toHaveBeenCalledWith(['/workspace', 'ws-1'], { queryParams: { sessionId: 'child' } });
  });

  it('keeps the tabs and the session when the rewind fails', async () => {
    api.rewindSession.mockRejectedValue(new Error('no boundary'));
    await expect(service.rollbackToMessage('source', 'source:3')).resolves.toBeNull();

    expect(service.activeSessionId()).toBe('source');
    expect(service.openTabs()).toEqual(TABS);
    expect(error()).toBe('no boundary');
  });
});
