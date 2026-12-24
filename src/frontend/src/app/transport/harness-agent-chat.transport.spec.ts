/**
 * @module app/transport/harness-agent-chat.transport.spec
 * @description A session opened while its turn runs follows it: the real service, chat, transport and client
 * against the mock server of the Workspace story.
 */
import { provideHttpClient, withFetch } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { NgxTranslateService } from '@decaf-ts/for-angular';
import { AgentChatService, provideHarnessChat } from '@decaf-ts/harness-chat/ui';
import { GenuiActionEvents, HARNESS_PROVIDERS_API, HARNESS_WORKSPACE_API, WorkspaceService } from '@harness/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HarnessApiClient, resolveHarnessApiBase } from '../services/harness-api.client';
import { HarnessAgentChatTransport } from './harness-agent-chat.transport';
import { HarnessAgentCommandTransport } from './harness-agent-command.transport';
import type { HarnessSessionEvent } from '../services/harness-api.client';
import { turnEvents } from '../../../../ui/stories/pages/session-fixture';
import { SESSIONS } from '../../../../ui/stories/pages/sessions';
import { WorkspaceMockServer } from '../../../../ui/stories/pages/workspace-mock-server';

const PERMISSION = 'waiting-for-permission';
const RUNNING = 'empty';
const ANSWER = 'The first half, and the second half.';
const STEP = `${RUNNING}:turn:0:0`;

/** The story server, with a hand on the events and on the open session streams. */
class TestServer extends WorkspaceMockServer {
  /** Method and path of every request. */
  readonly calls: string[] = [];
  /** Session streams opened so far. */
  opened = 0;
  /** Runs before a session stream answers. */
  beforeStream: (() => void) | null = null;
  /** Runs when a session stream is open and nobody read it yet. */
  afterStream: (() => void) | null = null;

  protected override openPluginStream(
    path: string,
    url: URL,
    method: string,
    signal?: AbortSignal | null
  ): Response | null {
    if (/^\/sessions\/[^/]+\/stream$/.test(path)) {
      this.opened += 1;
      this.beforeStream?.();
    }
    const response = super.openPluginStream(path, url, method, signal);
    if (/^\/sessions\/[^/]+\/stream$/.test(path)) this.afterStream?.();
    return response;
  }

  /** Sessions with a stream open now. */
  get following(): string[] {
    return [...this.streams].flatMap((entry) => (entry.sessionId ? [entry.sessionId] : []));
  }

  write(events: HarnessSessionEvent[]): void {
    for (const event of events) this.appendEvent(event.sessionId, event);
  }

  lengthOf(sessionId: string): number {
    return this.sessionEventsOf(sessionId).length;
  }

  delta(text: string, stepId = STEP): void {
    this.broadcast(RUNNING, 'llm/stream', { chunk: { type: 'text-delta', text }, stepId, sessionId: RUNNING });
  }

  /** The connection drops: what happens until the client is back is only in the log. */
  drop(): void {
    for (const entry of [...this.streams]) {
      this.streams.delete(entry);
      entry.controller.close();
    }
  }
}

describe('a session opened while its turn runs', () => {
  let server: TestServer;
  let service: WorkspaceService;
  let chat: AgentChatService;
  /** The six events of one turn: turn/start, step/start, user/message, assistant/message, step/end, turn/end. */
  let turn: HarnessSessionEvent[];

  beforeEach(() => {
    localStorage.clear();
    server = new TestServer(resolveHarnessApiBase(), SESSIONS, ['terminal'], (async () => new Response('')) as typeof fetch);
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      server.calls.push(`${init?.method ?? 'GET'} ${url.pathname}`);
      return server.fetch(input, init);
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withFetch()),
        { provide: HARNESS_WORKSPACE_API, useExisting: HarnessApiClient },
        { provide: HARNESS_PROVIDERS_API, useValue: { aiProviders: async () => [], providerDefault: async () => null } },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
        provideHarnessChat({
          transport: HarnessAgentChatTransport,
          commands: HarnessAgentCommandTransport,
          skills: HarnessApiClient,
          openSkill: () => undefined,
        }),
      ],
    });
    service = TestBed.inject(WorkspaceService);
    chat = TestBed.inject(AgentChatService);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    turn = turnEvents(RUNNING, 0, 'asked', { ask: 'Go on', answer: ANSWER }, Date.now());
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    server.stop();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  const settle = (check: () => void): Promise<void> =>
    vi.waitFor(
      () => {
        TestBed.tick();
        check();
      },
      { timeout: 8000 }
    );
  const rows = (): Array<[string, string]> => chat.messages().map((message) => [message.role, message.content]);
  const tools = (): Array<[string, string]> =>
    chat.messages().flatMap((message) =>
      (message.parts ?? []).flatMap((part) => (part.kind === 'tool' ? [[part.name, part.status] as [string, string]] : []))
    );
  const cancels = (): string[] => server.calls.filter((call) => call.endsWith('/cancel'));
  const open = (sessionId: string): Promise<void> => service.openSession(sessionId, sessionId, 'ws-ops');

  it('shows the permission, its results and the answer without opening the session again', async () => {
    await open(PERMISSION);
    await settle(() => {
      expect(chat.running()).toBe(true);
      expect(tools()).toEqual([['shell', 'running'], ['fs_write', 'running'], ['ask_user_question', 'running']]);
      expect(service.pendingApprovals()).toHaveLength(2);
      expect(server.following).toEqual([PERMISSION]);
    });

    await service.answerApproval(service.pendingApproval()!.id, true);
    await settle(() => expect(tools()[0]).toEqual(['shell', 'succeeded']));
    expect(tools()[1]).toEqual(['fs_write', 'running']);
    await service.answerApproval(service.pendingApproval()!.id, false);
    await settle(() => expect(tools()[1]).toEqual(['fs_write', 'failed']));
    await service.answerQuestion(service.pendingQuestion()!.id, { answers: [{ selected: ['Immediately'] }] } as never);

    await settle(() => {
      expect(chat.running()).toBe(false);
      expect(chat.messages().map((message) => message.role)).toEqual(['user', 'assistant']);
      expect(chat.messages()[1]!.content).toContain('Staging is ready');
      expect(server.following).toEqual([]);
    });
    expect(tools()).toEqual([['shell', 'succeeded'], ['fs_write', 'failed'], ['ask_user_question', 'succeeded']]);
    expect(service.turns().at(-1)?.status).toBe('completed');
    expect(server.opened).toBe(1);
    expect(cancels()).toEqual([]);
  });

  it('opened in the middle of a step shows its text once, and streams the next step', async () => {
    server.write(turn.slice(0, 3));
    server.delta('The first half,');
    await open(RUNNING);
    await settle(() => expect(server.following).toEqual([RUNNING]));
    server.delta(' and the second');
    await new Promise((resolve) => setTimeout(resolve, 30));
    // The beginning of this text was sent before: the rest alone would be wrong.
    expect(rows()).toEqual([['user', 'Go on'], ['assistant', '']]);

    server.write(turn.slice(3, 5));
    await settle(() => expect(rows()).toEqual([['user', 'Go on'], ['assistant', ANSWER]]));
    const stepId = `${RUNNING}:turn:0:1`;
    const at = (seq: number, type: string, payload: Record<string, unknown>): HarnessSessionEvent => ({
      id: `${RUNNING}:${seq}`,
      sessionId: RUNNING,
      seq,
      type,
      payload: { sessionId: RUNNING, ...payload },
      ts: Date.now(),
    });
    server.write([at(5, 'step/start', { step: 1, stepId })]);
    server.delta(' Then', stepId);
    await settle(() => expect(rows()[1]![1]).toBe(`${ANSWER} Then`));
    expect(chat.messages()[1]!.streaming).toBe(true);
    server.write([
      at(6, 'assistant/message', { stepId, message: { content: [{ type: 'text', text: ' Then more.' }] } }),
      at(7, 'turn/end', { status: 'done' }),
    ]);
    await settle(() => expect(chat.running()).toBe(false));
    expect(rows()).toEqual([['user', 'Go on'], ['assistant', `${ANSWER} Then more.`]]);
  });

  it('loses nothing that arrives between the read of the log and the stream, and draws it once', async () => {
    server.write(turn.slice(0, 2));
    server.beforeStream = () => {
      server.beforeStream = null;
      server.write(turn.slice(2, 5));
    };
    await open(RUNNING);
    await settle(() => expect(rows()).toEqual([['user', 'Go on'], ['assistant', ANSWER]]));
    server.write(turn.slice(5));
    await settle(() => expect(chat.running()).toBe(false));
    expect(rows()).toEqual([['user', 'Go on'], ['assistant', ANSWER]]);
  });

  it('comes back after a drop from the last event it had', async () => {
    server.write(turn.slice(0, 1));
    await open(RUNNING);
    await settle(() => expect(server.following).toEqual([RUNNING]));
    server.write(turn.slice(1, 3));
    server.delta('The first half,');
    await settle(() => expect(rows()).toEqual([['user', 'Go on'], ['assistant', 'The first half,']]));

    server.drop();
    // Lost with the connection; the rest of the step alone would leave a hole in the text.
    server.delta(' and');
    // Ready with the answer of the server, before anything else happens in the page.
    server.afterStream = () => server.delta(' the second half.');
    await settle(() => expect(server.following).toEqual([RUNNING]));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(rows()[1]).toEqual(['assistant', 'The first half,']);
    server.write(turn.slice(3, 5));
    await settle(() => expect(rows()).toEqual([['user', 'Go on'], ['assistant', ANSWER]]));
    expect(chat.error()).toBeNull();
    expect(server.following).toEqual([RUNNING]);
    server.write(turn.slice(5));
    await settle(() => expect(chat.running()).toBe(false));
    expect(server.opened).toBe(2);
    expect(rows()).toEqual([['user', 'Go on'], ['assistant', ANSWER]]);
  });

  it('two quick switches leave one stream, of the open session, and cancel nothing', async () => {
    server.write(turn.slice(0, 3));
    await Promise.all([open(PERMISSION), open(RUNNING), open(PERMISSION)]);
    await settle(() => {
      expect(server.following).toEqual([PERMISSION]);
      expect(tools()).toHaveLength(3);
    });
    await open(RUNNING);
    await settle(() => expect(server.following).toEqual([RUNNING]));
    expect(rows()[0]).toEqual(['user', 'Go on']);
    expect(tools()).toEqual([]);

    await service.newSession();
    expect(server.following).toEqual([]);
    expect(chat.running()).toBe(false);
    expect(chat.messages()).toEqual([]);
    await open(RUNNING);
    await settle(() => expect(server.following).toEqual([RUNNING]));
    await service.selectWorkspace('ws-other');
    expect(server.following).toEqual([]);
    expect(cancels()).toEqual([]);
  });

  it('closes the stream when the application ends', async () => {
    await open(PERMISSION);
    await settle(() => expect(server.following).toEqual([PERMISSION]));
    TestBed.resetTestingModule();
    expect(server.following).toEqual([]);
    expect(cancels()).toEqual([]);
  });

  it('a finished session opens no stream', async () => {
    await open('sales-report');
    await settle(() => expect(rows().length).toBeGreaterThan(1));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(server.opened).toBe(0);
    expect(server.following).toEqual([]);
    expect(chat.running()).toBe(false);
  });

  it('shows a turn that fails or is cancelled in another tab', async () => {
    server.write(turn.slice(0, 3));
    await open(RUNNING);
    await settle(() => expect(chat.running()).toBe(true));
    server.write([{ ...turn[5]!, seq: 3, id: `${RUNNING}:3`, payload: { ...turn[5]!.payload, status: 'failed', error: { message: 'No credit' } } }]);
    await settle(() => expect(chat.running()).toBe(false));
    expect(rows()).toEqual([['user', 'Go on'], ['error', 'No credit']]);

    const next = turnEvents(RUNNING, 4, 'asked-2', { ask: 'Again', answer: ANSWER }, Date.now());
    server.write(next.slice(0, 3));
    await open('sales-report');
    await open(RUNNING);
    await settle(() => expect(chat.running()).toBe(true));
    server.write([{ ...next[5]!, seq: 7, id: `${RUNNING}:7`, payload: { ...next[5]!.payload, status: 'cancelled' } }]);
    await settle(() => expect(chat.running()).toBe(false));
    expect(service.turns().at(-1)?.status).toBe('stopped');
  });

  it('holds the message written while it follows, with no second stream, and sends it at the end', async () => {
    server.write(turn.slice(0, 1));
    await open(RUNNING);
    await settle(() => expect(server.following).toEqual([RUNNING]));
    server.write(turn.slice(1, 3));
    server.delta('The first half,');
    await settle(() => expect(rows()[1]).toEqual(['assistant', 'The first half,']));
    await service.sendMessage('and then?');
    expect(service.queued().map((entry) => entry.text)).toEqual(['and then?']);
    expect(server.following).toEqual([RUNNING]);
    expect(server.calls.filter((call) => call.endsWith('/messages'))).toEqual([]);

    server.write(turn.slice(3));
    await settle(() => {
      expect(service.queued()).toEqual([]);
      expect(rows().filter(([role]) => role === 'user')).toEqual([['user', 'Go on'], ['user', 'and then?']]);
      expect(server.following.length).toBeLessThanOrEqual(1);
    });
  });

  it('a turn the server left open when it stopped does not hold the next message', async () => {
    server.write(turn.slice(0, 3));
    await open(RUNNING);
    await settle(() => expect(chat.running()).toBe(true));
    await service.sendMessage('still there?');
    expect(service.queued()).toEqual([]);
    await settle(() => {
      expect(server.calls.filter((call) => call.endsWith('/messages'))).toHaveLength(1);
      expect(server.following).toEqual([RUNNING]);
    });
    await settle(() => expect(chat.running()).toBe(false));
    expect(rows().filter(([role]) => role === 'user')).toEqual([['user', 'Go on'], ['user', 'still there?']]);
    expect(server.following).toEqual([]);
  });

  it('a server that restarts in the middle of the followed turn does not hold the next message', async () => {
    server.write(turn.slice(0, 1));
    await open(RUNNING);
    await settle(() => expect(server.following).toEqual([RUNNING]));
    server.write(turn.slice(1, 3));
    server.delta('The first half,');
    await settle(() => expect(rows()[1]).toEqual(['assistant', 'The first half,']));
    server.drop();
    await settle(() => expect(server.opened).toBe(2));
    await service.sendMessage('still there?');
    expect(service.queued()).toEqual([]);
    await settle(() => expect(server.calls.filter((call) => call.endsWith('/messages'))).toHaveLength(1));
  });

  it('a message sent while a tool is quiet does not lose what the turn before writes', async () => {
    await open(PERMISSION);
    await settle(() => expect(service.pendingApprovals()).toHaveLength(2));
    // Nothing waits for the user and nothing arrives, as while a long command runs.
    service.pendingApprovals.set([]);
    service.pendingQuestions.set([]);
    await service.sendMessage('report');
    expect(service.queued()).toEqual([]);
    expect(tools()[0]).toEqual(['shell', 'running']);
    await settle(() => expect(server.calls.filter((call) => call.endsWith('/messages'))).toHaveLength(1));
    const seq = server.lengthOf(PERMISSION);
    server.write([
      {
        id: `${PERMISSION}:${seq}`,
        sessionId: PERMISSION,
        seq,
        type: 'tool/result',
        payload: { result: { callId: `${PERMISSION}:turn:0:approval:0`, name: 'shell', content: 'migrated' } },
        ts: Date.now(),
      },
    ]);
    await settle(() => {
      expect(chat.running()).toBe(false);
      expect(tools()[0]).toEqual(['shell', 'succeeded']);
    });
    expect(rows().filter(([role]) => role === 'user')).toHaveLength(2);
  });

  it('goes on with the turn that a restarted server begins', async () => {
    server.write(turn.slice(0, 3));
    await open(RUNNING);
    await settle(() => expect(server.following).toEqual([RUNNING]));
    const next = turnEvents(RUNNING, 3, 'asked-2', { ask: 'Again', answer: ANSWER }, Date.now());
    server.write(next.slice(0, 3));
    await settle(() => {
      expect(rows()).toContainEqual(['user', 'Again']);
      expect(chat.running()).toBe(true);
      expect(server.following).toEqual([RUNNING]);
    });
    server.write(next.slice(3));
    await settle(() => expect(chat.running()).toBe(false));
    expect(rows().at(-1)).toEqual(['assistant', ANSWER]);
    expect(rows().filter(([, text]) => text === ANSWER)).toHaveLength(1);
  });

  it('leaves the turn it sent running, and finds it again on the way back; Stop then stops it', async () => {
    await open(RUNNING);
    await service.sendMessage('report');
    await settle(() => expect(rows()[1]?.[1].length).toBeGreaterThan(0));
    await open('sales-report');
    expect(server.following).toEqual([]);
    await settle(() => expect(rows().some(([, text]) => text === 'report')).toBe(false));
    expect(cancels()).toEqual([]);

    await open(RUNNING);
    await settle(() => expect(server.following).toEqual([RUNNING]));
    expect(chat.running()).toBe(true);
    expect(rows()[0]).toEqual(['user', 'report']);
    await chat.cancel();
    await settle(() => expect(chat.running()).toBe(false));
    expect(cancels()).toEqual([`POST /sessions/${RUNNING}/turns/current/cancel`]);
    expect(server.following).toEqual([]);
  });

  it('follows the turn of a GenUI action accepted meanwhile, after the one on screen', async () => {
    server.write(turn.slice(0, 3));
    await open(RUNNING);
    await settle(() => expect(server.following).toEqual([RUNNING]));
    TestBed.inject(GenuiActionEvents).notify({ sessionId: RUNNING, name: 'go', blockId: 'b', specId: 's' });
    TestBed.tick();
    expect(server.following).toEqual([RUNNING]);
    server.write(turn.slice(3));
    server.write(turnEvents(RUNNING, 6, 'action', { ask: '[genui-action] go', answer: 'Done.' }, Date.now()));
    await settle(() =>
      expect(rows()).toEqual([['user', 'Go on'], ['assistant', ANSWER], ['user', '[genui-action] go'], ['assistant', 'Done.']])
    );
    await settle(() => expect(chat.running()).toBe(false));
    expect(server.following).toEqual([]);
  });
});
