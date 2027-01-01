/**
 * @module app/transport/harness-agent-chat.transport.spec
 * @description A session opened while its turn runs follows it: the real service, chat, transport and client
 * against the mock server of the Workspace story.
 */
import { provideHttpClient, withFetch } from '@angular/common/http';
import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { NgxTranslateService } from '@decaf-ts/for-angular';
import { AgentChatService, provideHarnessChat } from '@decaf-ts/harness-chat/ui';
import type { HarnessNotice } from '@decaf-ts/harness/shared';
import { GenuiActionEvents, HARNESS_PROVIDERS_API, HARNESS_WORKSPACE_API, HARNESS_WORKSPACE_NOTICES } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessPanesService, WorkspaceService } from '@decaf-ts/harness-workspaces/ui/shell';
import { HARNESS_UPDATES } from '@decaf-ts/harness-core/ui/shell';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HarnessApiClient, resolveHarnessApiBase } from '../services/harness-api.client';
import { HarnessAgentChatTransport } from './harness-agent-chat.transport';
import { HarnessAgentCommandTransport } from './harness-agent-command.transport';
import type { HarnessSessionEvent } from '../services/harness-api.client';
import { turnEvents } from '../../../../ui/stories/pages/session-fixture';
import { SESSIONS } from '../../../../ui/stories/pages/sessions';
import { WorkspaceMockServer } from '../../../../ui/stories/pages/workspace-mock-server';
import { json, type MockRoute } from '../../../../ui/stories/pages/mock-server';

const PERMISSION = 'waiting-for-permission';
const RUNNING = 'empty';
const ANSWER = 'The first half, and the second half.';
const STEP = `${RUNNING}:turn:0:0`;

/** The story server, with a hand on the turns and on the session reads. */
class TestServer extends WorkspaceMockServer {
  /** Method and path of every request. */
  readonly calls: string[] = [];
  /** Runs before a session history read is answered. */
  beforeRead: ((sessionId: string) => void) | null = null;
  /** Runs when a session history read is answered. */
  afterRead: ((sessionId: string) => void) | null = null;
  /** Status of the next session history reads, before they answer. */
  refusals: number[] = [];
  /** The `after` cursor of every session history read, in order. */
  readAfters: string[] = [];
  /** What the server says runs; by default, the turn the log leaves open. */
  running: boolean | null = null;
  /** Accepted messages whose turn has not settled. */
  accepted: string[] = [];
  /** Bodies of the cancel requests. */
  readonly cancelled: unknown[] = [];
  /** Takes the place of the cancel route when it returns something. */
  onCancel: () => Promise<Response> | undefined = () => undefined;
  /** Sessions whose live updates are cut now. */
  private readonly dropped = new Set<string>();

  protected override routes(): MockRoute[] {
    return [
      {
        method: 'GET',
        pattern: /^\/sessions\/([^/]+)\/history$/,
        handler: (match, { url }) => {
          const id = decodeURIComponent(match[1] ?? '');
          const raw = url.searchParams.get('after');
          const requested = raw !== null && raw !== '' ? Number(raw) : -1;
          const after = Number.isFinite(requested) ? requested : -1;
          this.readAfters.push(raw ?? "");
          this.beforeRead?.(id);
          const refusal = this.refusals.shift();
          if (refusal) return json({ message: 'session refused' }, refusal);
          const answer = this.historyAnswer(id, after);
          queueMicrotask(() => this.afterRead?.(id));
          return answer;
        },
      },
      ...super.routes(),
    ];
  }

  protected override notifySession(sessionId: string, channel: string, data: unknown): void {
    if (this.dropped.has(sessionId)) return;
    super.notifySession(sessionId, channel, data);
  }

  protected override activityOf(sessionId: string): { running?: boolean; pendingMessages?: string[] } {
    return { running: this.running ?? super.activityOf(sessionId).running, pendingMessages: this.accepted };
  }

  /** Session items observed now. */
  get following(): string[] {
    return this.followingSessions;
  }

  /** Session items observed so far. */
  get opened(): number {
    return this.sessionItemsObserved;
  }

  set opened(value: number) {
    this.sessionItemsObserved = value;
  }

  /** Ends the open turn of a session, as the server does with one that is stopped. */
  endOpenTurn(sessionId: string): void {
    const log = this.sessionEventsOf(sessionId);
    const last = log.filter(({ type }) => type === 'turn/start' || type === 'turn/end').at(-1);
    if (last?.type !== 'turn/start') return;
    const seq = log.at(-1)!.seq + 1;
    const payload = { turnId: last.payload['turnId'], status: 'cancelled', steps: 0 };
    this.write([{ id: `${sessionId}:${seq}`, sessionId, seq, type: 'turn/end', payload, ts: Date.now() }]);
  }

  write(events: HarnessSessionEvent[]): void {
    for (const event of events) this.appendEvent(event.sessionId, event);
  }

  lengthOf(sessionId: string): number {
    return this.sessionEventsOf(sessionId).length;
  }

  live(channel: string, data: Record<string, unknown>): void {
    this.broadcast(RUNNING, channel, { sessionId: RUNNING, ...data });
  }

  delta(text: string, stepId = STEP): void {
    this.broadcast(RUNNING, 'llm/stream', { chunk: { type: 'text-delta', text }, stepId, sessionId: RUNNING });
  }

  /** The connection drops: what happens until the client is back is only in the log. */
  drop(): void {
    const ids = this.followingSessions;
    for (const id of ids) this.dropped.add(id);
    setTimeout(() => {
      for (const id of ids) this.dropped.delete(id);
      this.refreshItem('Session');
    }, 10);
  }
}

describe('a session opened while its turn runs', () => {
  let server: TestServer;
  let service: ReturnType<DcfHarnessPanesService['focused']>;
  let chat: AgentChatService;
  let notify: (notice: HarnessNotice) => void;
  let reconnect: () => void;
  /** The six events of one turn: turn/start, step/start, user/message, assistant/message, step/end, turn/end. */
  let turn: HarnessSessionEvent[];

  beforeEach(() => {
    localStorage.clear();
    server = new TestServer(resolveHarnessApiBase(), SESSIONS, ['terminal'], (async () => new Response('')) as typeof fetch);
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      server.calls.push(`${init?.method ?? 'GET'} ${url.pathname}`);
      if (url.pathname.endsWith('/cancel')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { messageId?: string };
        server.cancelled.push(body);
        const answer = server.onCancel();
        if (answer) return answer;
        // As the server does: a message that waits leaves the queue.
        server.accepted = server.accepted.filter((id) => id !== body.messageId);
        return server.fetch(input, init).then((response) => {
          server.endOpenTurn(decodeURIComponent(url.pathname.split('/').at(-4)!));
          return response;
        });
      }
      return server.fetch(input, init);
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withFetch()),
        { provide: HARNESS_WORKSPACE_API, useExisting: HarnessApiClient },
        { provide: HARNESS_PROVIDERS_API, useValue: { aiProviders: async () => [], providerDefault: async () => null } },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
        {
          provide: HARNESS_WORKSPACE_NOTICES,
          useValue: {
            onNotice: (listener: typeof notify) => ((notify = listener), () => undefined),
            onConnected: (listener: () => void) => ((reconnect = listener), () => undefined),
          },
        },
        { provide: HARNESS_UPDATES, useValue: server.updates() },
        provideHarnessChat({
          transport: HarnessAgentChatTransport,
          commands: HarnessAgentCommandTransport,
          skills: HarnessApiClient,
          openSkill: () => undefined,
        }),
      ],
    });
    TestBed.inject(WorkspaceService);
    const panes = TestBed.inject(DcfHarnessPanesService);
    service = panes.focused();
    chat = panes.focusedInjector().get(AgentChatService);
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
  const collecting = () => {
    const events: unknown[] = [];
    const terminals: unknown[] = [];
    const errors: unknown[] = [];
    const handlers = {
      onEvent: (envelope: unknown) => events.push(envelope),
      onError: (error: unknown) => errors.push(error),
      onTerminal: (envelope: unknown) => terminals.push(envelope),
    } as never;
    return { events, terminals, errors, handlers };
  };
  const paneTransport = () => {
    const pane = TestBed.inject(DcfHarnessPanesService).focusedInjector();
    return { pane, transport: pane.get(HarnessAgentChatTransport) };
  };

  it('posts a message to its conversation when the pane closes while its file goes up', async () => {
    const pane = TestBed.inject(DcfHarnessPanesService).focusedInjector();
    const transport = pane.get(HarnessAgentChatTransport);
    await transport.uploadAttachments([]);
    pane.destroy();
    await transport.send({ sessionId: PERMISSION, message: 'late' } as never, { onEvent: () => undefined, onError: () => undefined, onTerminal: () => undefined } as never);
    expect(server.calls).toContain(`POST /sessions/${PERMISSION}/messages`);
  });

  it('posts a message whose injector is destroyed while it is on its way, and follows nothing', async () => {
    const { pane, transport } = paneTransport();
    const api = TestBed.inject(HarnessApiClient);
    let release!: () => void;
    const asking = vi.spyOn(api, 'getSession').mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ sessionId: 'sales-report' } as never);
        }) as never
    );
    const fetching = vi.spyOn(server, 'fetch');
    const { events, terminals, handlers } = collecting();
    const sending = transport.send(
      {
        sessionId: 'sales-report',
        message: 'on its way',
        modelSelection: { provider: 'demo', model: 'demo-large' },
        attachments: [
          { id: 'attachment:1', name: 'note.txt', mime: 'text/plain', size: 4, attachmentId: 'att-1' },
        ],
      } as never,
      handlers
    );
    await vi.waitFor(() => expect(asking).toHaveBeenCalledTimes(1));
    const opened = server.opened;
    const reads = server.historyReads;
    pane.destroy();
    release();
    await expect(sending).resolves.toMatchObject({ runId: expect.any(String) });
    expect(asking).toHaveBeenCalledTimes(1);
    expect(server.opened).toBe(opened);
    expect(server.historyReads).toBe(reads);
    expect(server.following).toEqual([]);
    expect(server.calls.filter((call) => call === 'POST /sessions/sales-report/messages')).toHaveLength(1);
    expect(server.calls.filter((call) => call.startsWith('GET /sessions/sales-report'))).toEqual([]);
    const posted = fetching.mock.calls.find(
      ([input]) => new URL(input instanceof Request ? input.url : String(input)).pathname === '/sessions/sales-report/messages'
    );
    expect(posted).toBeTruthy();
    const body = JSON.parse(String((posted![1] as RequestInit).body));
    expect(body).toMatchObject({
      content: 'on its way',
      provider: 'demo',
      model: 'demo-large',
      attachments: [{ id: 'att-1' }],
    });
    expect(events).toEqual([]);
    expect(terminals).toEqual([]);
  });

  it('rejects a refused message after destroy and leaves no open run', async () => {
    const { pane, transport } = paneTransport();
    const api = TestBed.inject(HarnessApiClient);
    vi.spyOn(api, 'ensureSession').mockResolvedValueOnce({ sessionId: 'sales-report' } as never);
    const refused = new Error('message refused');
    const sendMessage = vi.spyOn(api, 'sendMessage').mockRejectedValueOnce(refused);
    pane.destroy();
    const { events, terminals, handlers } = collecting();
    await expect(
      transport.send(
        { sessionId: 'sales-report', message: 'refused', attachments: [], modelSelection: { model: 'demo-large' } } as never,
        handlers
      )
    ).rejects.toBe(refused);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    const calls = server.calls.length;
    await transport.stop();
    expect(server.calls.slice(calls)).toEqual([]);
    expect(events).toEqual([]);
    expect(terminals).toEqual([]);
  });

  it('rejects a refused ensureSession after destroy and leaves no open run', async () => {
    const { pane, transport } = paneTransport();
    const api = TestBed.inject(HarnessApiClient);
    const refused = new Error('session refused');
    const ensuring = vi.spyOn(api, 'ensureSession').mockRejectedValueOnce(refused);
    pane.destroy();
    const { events, terminals, handlers } = collecting();
    await expect(
      transport.send(
        { sessionId: 'sales-report', message: 'refused', attachments: [], modelSelection: { model: 'demo-large' } } as never,
        handlers
      )
    ).rejects.toBe(refused);
    expect(ensuring).toHaveBeenCalledTimes(1);
    const calls = server.calls.length;
    await transport.stop();
    expect(server.calls.slice(calls)).toEqual([]);
    expect(events).toEqual([]);
    expect(terminals).toEqual([]);
  });

  it('stops the run open when its injector is destroyed', async () => {
    const injector = createEnvironmentInjector(
      [HarnessAgentChatTransport],
      TestBed.inject(EnvironmentInjector)
    );
    const transport = injector.get(HarnessAgentChatTransport);
    const events: unknown[] = [];
    const terminals: unknown[] = [];
    let firstEvent!: () => void;
    const seenEvent = new Promise<void>((resolve) => (firstEvent = resolve));
    const handlers = {
      onEvent: (envelope: unknown) => {
        events.push(envelope);
        firstEvent();
      },
      onError: () => undefined,
      onTerminal: (envelope: unknown) => terminals.push(envelope),
    } as never;
    const descriptor = await transport.send(
      {
        sessionId: RUNNING,
        message: 'keep running',
        attachments: [],
        modelSelection: { model: 'demo-large' },
      } as never,
      handlers
    );
    expect(server.following).toEqual([RUNNING]);
    await seenEvent;
    const seen = events.length;
    const ended = terminals.length;
    injector.destroy();
    expect(server.following).toEqual([]);
    server.live('step/start', { stepId: STEP });
    server.delta('after destroy');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(events.length).toBe(seen);
    expect(terminals.length).toBe(ended);
    const calls = server.calls.length;
    await transport.cancel(descriptor.runId);
    await transport.stop();
    expect(server.calls.slice(calls).filter((call) => call.endsWith('/cancel'))).toEqual([]);
  });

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
    // The text so far is shown once, as it was before the page opened.
    expect(rows()).toEqual([['user', 'Go on'], ['assistant', 'The first half, and the second']]);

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

  it('draws only the answer of the reserve after a model that failed halfway', async () => {
    const at = (seq: number, type: string, payload: Record<string, unknown>): HarnessSessionEvent => ({
      id: `${RUNNING}:${seq}`,
      sessionId: RUNNING,
      seq,
      type,
      payload: { sessionId: RUNNING, stepId: STEP, ...payload },
      ts: Date.now(),
    });
    const think = (text: string): void =>
      server.live('llm/stream', { chunk: { type: 'reasoning-delta', text }, stepId: STEP });
    const reasoning = (): string[] =>
      chat.messages().flatMap((message) =>
        (message.parts ?? []).flatMap((part) => (part.kind === 'reasoning' ? [part.content] : []))
      );
    server.write([...turn.slice(0, 3), at(3, 'request/header', { provider: 'a', model: 'a-model' })]);
    await open(RUNNING);
    await settle(() => expect(server.following).toEqual([RUNNING]));
    think('A long thought of the first model.');
    server.delta('Half of the first');
    await settle(() => expect(rows()[1]).toEqual(['assistant', 'Half of the first']));

    server.write([at(4, 'request/header', { provider: 'b', model: 'b-model' })]);
    await settle(() => expect(rows()[1]?.[1] ?? '').toBe(''));
    expect(reasoning()).toEqual([]);
    think('Short.');
    server.delta('The answer');
    await settle(() => expect(rows()[1]).toEqual(['assistant', 'The answer']));
    expect(reasoning()).toEqual(['Short.']);
    expect(chat.messages()[1]!.streaming).toBe(true);

    server.write([
      at(5, 'assistant/message', {
        message: { content: [{ type: 'reasoning', text: 'Short.' }, { type: 'text', text: 'The answer.' }] },
      }),
      at(6, 'turn/end', { status: 'done' }),
    ]);
    await settle(() => expect(chat.running()).toBe(false));
    expect(rows()).toEqual([['user', 'Go on'], ['assistant', 'The answer.']]);
    expect(reasoning()).toEqual(['Short.']);
  });

  it('loses nothing that arrives between the read of the log and the stream, and draws it once', async () => {
    server.write(turn.slice(0, 2));
    server.beforeRead = () => {
      server.beforeRead = null;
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

    const reads = server.historyReads;
    server.drop();
    // Lost with the connection; the rest of the step alone would leave a hole in the text.
    server.delta(' and');
    // Ready with the answer of the server, before anything else happens in the page.
    server.afterRead = () => {
      server.afterRead = null;
      server.delta(' the second half.');
    };
    await settle(() => expect(server.historyReads).toBeGreaterThan(reads));
    await new Promise((resolve) => setTimeout(resolve, 30));
    // The text written during the cut comes back once with what was written after it.
    expect(rows()[1]).toEqual(['assistant', ANSWER]);
    server.write(turn.slice(3, 5));
    await settle(() => expect(rows()).toEqual([['user', 'Go on'], ['assistant', ANSWER]]));
    expect(chat.error()).toBeNull();
    expect(server.following).toEqual([RUNNING]);
    server.write(turn.slice(5));
    await settle(() => expect(chat.running()).toBe(false));
    expect(rows()).toEqual([['user', 'Go on'], ['assistant', ANSWER]]);
  });

  it('asks for what it missed after the last event of the log, not after the id of a live frame', async () => {
    server.write(turn.slice(0, 3));
    await open(RUNNING);
    await settle(() => expect(server.following).toEqual([RUNNING]));
    // Live frames that are not durable say nothing about the step.
    server.live('step/start', { stepId: STEP });
    server.live('agent/request', { request: {} });
    server.delta('The first half,');
    await settle(() => expect(rows()[1]).toEqual(['assistant', 'The first half,']));
    server.drop();
    server.write(turn.slice(3, 5));
    await settle(() => expect(rows()).toEqual([['user', 'Go on'], ['assistant', ANSWER]]));
    expect(chat.running()).toBe(true);
    expect(server.readAfters.at(-1), 'asked from the last durable event of the log').toBe('2');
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

  it('shows a turn the server left open when it stopped as interrupted, with no stream, and sends the queue', async () => {
    server.write(turn.slice(0, 3));
    await open(RUNNING);
    await settle(() => expect(chat.running()).toBe(true));
    await service.sendMessage('and then?');
    expect(service.queued()).toHaveLength(1);
    await open('sales-report');

    // Another server, with the same log: nothing runs in it.
    server.running = false;
    server.opened = 0;
    await open(RUNNING);
    expect(rows()).toEqual([['user', 'Go on'], ['error', 'harness.workspace.chat.error.interrupted']]);
    expect(service.turns().at(-1)?.status).toBe('failed');
    expect(chat.running()).toBe(false);
    expect(server.opened).toBe(0);
    await settle(() => {
      expect(service.queued()).toEqual([]);
      expect(rows()).toContainEqual(['user', 'and then?']);
    });
  });

  it('leaves the followed turn when the server that comes back does not run it, and sends the queue', async () => {
    await open(PERMISSION);
    await settle(() => expect(tools()).toHaveLength(3));
    await service.sendMessage('report');
    expect(service.queued()).toHaveLength(1);
    server.running = false;
    server.drop();
    await settle(() => expect(service.queued()).toEqual([]));
    expect(rows()).toContainEqual(['error', 'harness.workspace.chat.error.interrupted']);
    expect(tools().map(([, status]) => status)).toEqual(['failed', 'failed', 'failed']);
    await settle(() => expect(rows()).toContainEqual(['user', 'report']));
    expect(cancels()).toEqual([]);
  });

  it('goes on after a drop when the server still runs the turn', async () => {
    server.write(turn.slice(0, 3));
    await open(RUNNING);
    await settle(() => expect(server.following).toEqual([RUNNING]));
    const reads = server.historyReads;
    server.drop();
    await settle(() => expect(server.historyReads).toBeGreaterThan(reads));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(chat.running()).toBe(true);
    expect(server.following).toEqual([RUNNING]);
  });

  it('shows an accepted message that waits behind the followed turn, and its answer', async () => {
    server.write(turn.slice(0, 3));
    server.accepted = ['mine'];
    await open(RUNNING);
    await settle(() => expect(server.following).toEqual([RUNNING]));
    server.write(turn.slice(3));
    await settle(() => expect(rows().slice(0, 2)).toEqual([['user', 'Go on'], ['assistant', ANSWER]]));
    // The first turn is over and the server has not begun the next one.
    await settle(() => {
      expect(server.following).toEqual([RUNNING]);
      expect(chat.running()).toBe(true);
      expect(server.opened).toBe(2);
    });
    server.write(turnEvents(RUNNING, 6, 'mine', { ask: 'mine', answer: 'Yours.' }, Date.now()));
    server.accepted = [];
    await settle(() => expect(chat.running()).toBe(false));
    expect(rows().filter(([, text]) => text)).toEqual([
      ['user', 'Go on'],
      ['assistant', ANSWER],
      ['user', 'mine'],
      ['assistant', 'Yours.'],
    ]);
    await settle(() => expect(server.following).toEqual([]));
  });

  it('waits for an accepted message in a finished session, and stops waiting when it never gets a turn', async () => {
    server.accepted = ['mine'];
    await open('sales-report');
    await settle(() => expect(server.following).toEqual(['sales-report']));
    expect(chat.running()).toBe(true);
    // No provider, for instance: the message fails before its turn begins.
    server.accepted = [];
    await settle(() => expect(chat.running()).toBe(false));
    expect(server.following).toEqual([]);
    expect(chat.error()).toBeNull();
  });

  it('does not take up again the wait for a message after Stop, or when the stream is refused', async () => {
    server.accepted = ['mine'];
    await open('sales-report');
    await settle(() => expect(server.following).toEqual(['sales-report']));
    await chat.cancel();
    await settle(() => expect(chat.running()).toBe(false));
    expect(server.cancelled).toEqual([{ messageId: 'mine' }]);
    await new Promise((resolve) => setTimeout(resolve, 100));
    TestBed.tick();
    expect(server.opened).toBe(1);

    server.refusals = [404, 404, 404];
    server.accepted = ['mine'];
    await open(RUNNING);
    await settle(() => expect(server.opened).toBe(2));
    await settle(() => expect(chat.running()).toBe(false));
    await new Promise((resolve) => setTimeout(resolve, 100));
    TestBed.tick();
    expect(server.opened).toBe(2);
  });

  it('opens the fork of an interrupted answer as a stopped conversation', async () => {
    server.write(turn.slice(0, 4));
    server.write([{ ...turn[4]!, type: 'session/end-seed', payload: {} }]);
    server.running = true;
    await open(RUNNING);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(rows()).toEqual([['user', 'Go on'], ['assistant', ANSWER]]);
    expect(service.turns().map(({ status }) => status)).toEqual(['stopped']);
    expect(chat.running()).toBe(false);
    expect(server.opened).toBe(0);
  });

  describe('Stop', () => {
    const json = (body: unknown, status = 201): Promise<Response> =>
      Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
    const follow = async (): Promise<void> => {
      server.write(turn.slice(0, 3));
      server.running = true;
      await open(RUNNING);
      await settle(() => expect(server.following).toEqual([RUNNING]));
      await settle(() => expect(chat.running()).toBe(true));
    };
    const end = (): void => {
      server.running = false;
      server.write([{ ...turn[5]!, seq: 3, id: `${RUNNING}:3`, payload: { ...turn[5]!.payload, status: 'cancelled' } }]);
    };

    it('says that it is stopping until the end of the turn arrives, and asks once', async () => {
      await follow();
      server.onCancel = () => json({ sessionId: RUNNING, cancelled: true });
      const stopped = chat.cancel();
      const again = chat.cancel();
      await settle(() => expect(cancels()).toHaveLength(1));
      await new Promise((resolve) => setTimeout(resolve, 700));
      // A tool that does not hear the stop still runs: nothing says that it stopped.
      expect([chat.stopping(), chat.running()]).toEqual([true, true]);
      expect(chat.messages().some((message) => message.cancelled)).toBe(false);
      end();
      await Promise.all([stopped, again]);
      await settle(() => expect([chat.stopping(), chat.running()]).toEqual([false, false]));
      expect(service.turns().at(-1)?.status).toBe('stopped');
      expect(cancels()).toHaveLength(1);
      expect(chat.error()).toBeNull();
    });

    it('is offered for a turn that begins elsewhere in the conversation that is open and idle', async () => {
      await open(RUNNING);
      await settle(() => expect(service.transcriptLoading()).toBe(false));
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(server.opened).toBe(0);
      server.running = true;
      server.write(turn.slice(0, 3));
      notify({ type: 'session-live', sessionId: 'sales-report', running: true, waiting: false, rev: 1 });
      notify({ type: 'session-live', sessionId: RUNNING, running: false, waiting: true, rev: 2 });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(server.opened).toBe(0);
      notify({ type: 'session-live', sessionId: RUNNING, running: true, waiting: false, rev: 3 });
      await settle(() => expect(chat.running()).toBe(true));
      // The same notice again changes nothing.
      notify({ type: 'session-live', sessionId: RUNNING, running: true, waiting: true, rev: 4 });
      server.onCancel = () => (end(), json({ sessionId: RUNNING, cancelled: true }));
      await chat.cancel();
      await settle(() => expect(chat.running()).toBe(false));
      expect(server.cancelled).toEqual([{ messageId: 'asked' }]);
      expect(server.opened).toBe(1);
    });

    it('is offered when the tab comes back to a turn that began while it was hidden', async () => {
      await open(RUNNING);
      await settle(() => expect(service.transcriptLoading()).toBe(false));
      await new Promise((resolve) => setTimeout(resolve, 50));
      // A hidden tab has no notice stream: nothing tells it.
      server.running = true;
      server.write(turn.slice(0, 3));
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(chat.running()).toBe(false);
      reconnect();
      await settle(() => expect(chat.running()).toBe(true));
      reconnect();
      await settle(() => expect(server.following).toEqual([RUNNING]));
      expect(server.opened).toBe(1);
    });

    it('is offered for a turn that begins while the page looks at the server', async () => {
      await open(RUNNING);
      await settle(() => expect(service.transcriptLoading()).toBe(false));
      await new Promise((resolve) => setTimeout(resolve, 50));
      const api = TestBed.inject(HarnessApiClient);
      const read = api.history.bind(api);
      let answer!: () => void;
      const looked = vi.spyOn(api, 'history').mockImplementationOnce(async (id) => {
        const log = await read(id);
        await new Promise<void>((resolve) => (answer = resolve));
        return log;
      });
      reconnect();
      await settle(() => expect(looked).toHaveBeenCalled());
      await new Promise((resolve) => setTimeout(resolve, 50));
      server.running = true;
      server.write(turn.slice(0, 3));
      notify({ type: 'session-live', sessionId: RUNNING, running: true, waiting: false, rev: 1 });
      answer();
      await settle(() => expect(chat.running()).toBe(true));
      expect(server.opened).toBe(1);
    });

    it('goes on, says why, and can be asked again when the server refuses', async () => {
      await follow();
      server.onCancel = () => json({ message: 'no' }, 500);
      await chat.cancel();
      expect(chat.error()).toBe('harness.workspace.chat.error.stop_unconfirmed');
      expect([chat.stopping(), chat.running()]).toEqual([false, true]);
      expect(server.following).toEqual([RUNNING]);
      server.onCancel = () => (end(), json({ sessionId: RUNNING, cancelled: true }));
      await chat.cancel();
      await settle(() => expect(chat.running()).toBe(false));
      expect(chat.error()).toBeNull();
    });

    it('gives up on a server that does not answer', async () => {
      await follow();
      server.onCancel = () => new Promise<Response>(() => undefined);
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const stopped = chat.cancel();
        await vi.advanceTimersByTimeAsync(9_000);
        expect(chat.stopping()).toBe(true);
        await vi.advanceTimersByTimeAsync(1_100);
        await stopped;
      } finally {
        vi.useRealTimers();
      }
      expect(chat.error()).toBe('harness.workspace.chat.error.stop_unconfirmed');
      expect([chat.stopping(), chat.running()]).toEqual([false, true]);
    });

    it('settles by asking the session when the end never comes by the stream', async () => {
      await follow();
      server.onCancel = () => ((server.running = false), json({ sessionId: RUNNING, cancelled: false }));
      await chat.cancel();
      await settle(() => expect(chat.running()).toBe(false));
      expect(chat.error()).toBeNull();
    });

    it('never sends a message that had not left, while its session is created', async () => {
      await open('sales-report');
      await settle(() => expect(service.transcriptLoading()).toBe(false));
      let connect!: () => void;
      const held = new Promise<void>((resolve) => (connect = resolve));
      const api = TestBed.inject(HarnessApiClient);
      const opening = vi.spyOn(api, 'ensureSession').mockReturnValueOnce(held as never);
      await service.sendMessage('not this');
      await settle(() => expect(opening).toHaveBeenCalled());
      await settle(() => expect(chat.running()).toBe(true));
      await chat.cancel();
      await settle(() => expect(chat.running()).toBe(false));
      connect();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(server.calls.filter((call) => call.startsWith('POST') && call.endsWith('/messages'))).toEqual([]);
      expect(cancels()).toEqual([]);
    });

    it('stops a message whose answer had not come yet, also when the conversation is left', async () => {
      await open('sales-report');
      await settle(() => expect(service.transcriptLoading()).toBe(false));
      let accept!: (id: string) => void;
      const post = vi.spyOn(TestBed.inject(HarnessApiClient), 'sendMessage').mockReturnValueOnce(new Promise<string>((resolve) => (accept = resolve)));
      await service.sendMessage('too late');
      await settle(() => expect(post).toHaveBeenCalled());
      const stopped = chat.cancel();
      await open(RUNNING);
      expect(chat.stopping()).toBe(false);
      accept('late-id');
      await stopped;
      await settle(() => expect(server.cancelled).toEqual([{ messageId: 'late-id' }]));
    });
  });

  it('Stop names the message of the followed turn, so a queued one is not cancelled', async () => {
    server.write(turn.slice(0, 3));
    await open(RUNNING);
    await settle(() => expect(service.turns().at(-1)?.entries.length).toBeGreaterThan(0));
    await settle(() => expect(server.following).toEqual([RUNNING]));
    await chat.cancel();
    expect(server.cancelled).toEqual([{ messageId: 'asked' }]);
  });

  it('draws once the text of a step whose live frames come after its message', async () => {
    server.write(turn.slice(0, 2));
    // The server replays the log first, and then the live frames it kept meanwhile.
    server.beforeRead = () => server.write(turn.slice(2, 4));
    server.afterRead = () => {
      server.live('step/start', { stepId: STEP });
      server.delta(ANSWER);
    };
    await open(RUNNING);
    await settle(() => expect(rows()[1]).toEqual(['assistant', ANSWER]));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(rows()).toEqual([['user', 'Go on'], ['assistant', ANSWER]]);
  });

  it('comes back when the server answers 503, and not when it refuses', async () => {
    server.write(turn.slice(0, 3));
    server.refusals = [503];
    await open(RUNNING);
    await settle(() => expect(server.following).toEqual([RUNNING]));
    expect(chat.running()).toBe(true);
    expect(chat.error()).toBeNull();
    server.refusals = [404];
    server.drop();
    await settle(() => expect(chat.running()).toBe(false));
    const { opened } = server;
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(server.opened).toBe(opened);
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
    server.accepted = ['action'];
    server.write(turn.slice(3));
    server.write(turnEvents(RUNNING, 6, 'action', { ask: '[genui-action] go', answer: 'Done.' }, Date.now()));
    await settle(() =>
      expect(rows()).toEqual([['user', 'Go on'], ['assistant', ANSWER], ['user', '[genui-action] go'], ['assistant', 'Done.']])
    );
    await settle(() => expect(chat.running()).toBe(false));
    expect(server.following).toEqual([]);
  });
});
