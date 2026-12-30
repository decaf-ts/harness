/**
 * @module app/transport/open-running-session.spec
 * @description What a conversation shows when things happen while it opens: the real service, chat, transport and
 * client against the story server, with each of its three reads (sessions, session, events) made slow.
 */
import { provideHttpClient, withFetch } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { NgxTranslateService } from '@decaf-ts/for-angular';
import { AgentChatService, provideHarnessChat } from '@decaf-ts/harness-chat/ui';
import { HARNESS_PROVIDERS_API, HARNESS_WORKSPACE_API } from '@decaf-ts/harness-core/ui/common';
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

type Read = 'list' | 'session' | 'events';
type Row = [string, string];

/** Which read is slow, by how much, and whether the server reads late or its answer arrives late. */
interface Slow {
  read: Read;
  ms: number;
  late: 'read' | 'answer';
}

const A = 'empty';
const B = 'bug-fix-b';
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const SLOW: Slow[] = [
  { read: 'list', ms: 0, late: 'answer' },
  ...(['list', 'session', 'events'] as const).flatMap((read) =>
    [50, 120].flatMap((ms) => (['read', 'answer'] as const).map((late) => ({ read, ms, late })))
  ),
];

class SlowServer extends WorkspaceMockServer {
  slow: Slow | null = null;
  /** Accepted messages whose turn has not settled, by session. */
  readonly accepted = new Map<string, string[]>();
  /** What the server says runs; by default, the turn the log leaves open. */
  running: boolean | null = null;
  constructor() {
    super(resolveHarnessApiBase(), SESSIONS, ['terminal'], (async () => new Response('')) as typeof fetch);
    this.addSession({ ...this.sessionRow(A)!, sessionId: B, title: B });
  }

  protected override activityOf(sessionId: string): { running?: boolean; pendingMessages?: string[] } {
    return {
      running: this.running ?? super.activityOf(sessionId).running,
      pendingMessages: [...(this.accepted.get(sessionId) ?? [])],
    };
  }

  /** Every event goes at the end of the log, also the rest of a turn that another one overlaps. */
  protected override appendEvent(sessionId: string, event: HarnessSessionEvent): void {
    const seq = this.sessionEventsOf(sessionId).length;
    super.appendEvent(sessionId, { ...event, id: `${sessionId}:${seq}`, seq });
  }

  /** The replacement of `fetch`, with the slow read. */
  async answer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input));
    const get = (init?.method ?? 'GET') === 'GET';
    const read: Read | null = !get
      ? null
      : pathname === '/sessions'
        ? 'list'
        : /^\/sessions\/(?!last-used-models$)[^/]+$/.test(pathname)
          ? 'session'
          : /^\/sessions\/[^/]+\/events$/.test(pathname)
            ? 'events'
            : null;
    const slow = this.slow && this.slow.read === read ? this.slow : null;
    if (slow?.late === 'read') await wait(slow.ms);
    const response = await this.fetch(input, init);
    if (slow?.late === 'answer') await wait(slow.ms);
    return response;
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

  logOf(sessionId: string): readonly HarnessSessionEvent[] {
    return this.sessionEventsOf(sessionId);
  }

  write(events: HarnessSessionEvent[]): void {
    for (const event of events) this.appendEvent(event.sessionId, event);
  }

  /** The events of a new turn, at the end of the log of the session. */
  turn(sessionId: string, inputId: string, ask: string, answer: string): HarnessSessionEvent[] {
    return turnEvents(sessionId, this.sessionEventsOf(sessionId).length, inputId, { ask, answer }, Date.now());
  }

  /** A message of another tab: accepted, its turn starts and its turn ends, at these times. */
  async foreign(sessionId: string, name: string, accept: number, start: number, end: number): Promise<void> {
    if (accept) await wait(accept);
    this.accepted.set(sessionId, [name]);
    if (start > accept) await wait(start - accept);
    const events = this.turn(sessionId, name, `ask ${name}`, `answer ${name}`);
    this.write(events.slice(0, 3));
    await wait(end - start);
    this.write(events.slice(3));
    this.accepted.delete(sessionId);
  }
}

describe('a conversation that opens while things happen in it', () => {
  let server: SlowServer;
  let service: ReturnType<DcfHarnessPanesService['focused']>;
  let chat: AgentChatService;

  beforeEach(() => {
    localStorage.clear();
    server = new SlowServer();
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => server.answer(input, init));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withFetch()),
        { provide: HARNESS_WORKSPACE_API, useExisting: HarnessApiClient },
        { provide: HARNESS_PROVIDERS_API, useValue: { aiProviders: async () => [], providerDefault: async () => null } },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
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
    server.write(server.turn(A, 'a0', 'ask a0', 'answer a0'));
    server.write(server.turn(B, 'b0', 'ask b0', 'answer b0'));
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    server.stop();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  const rows = (): Row[] => chat.messages().map((message) => [message.role, message.content]);
  const said = (...names: string[]): Row[] =>
    names.flatMap((name): Row[] => [['user', `ask ${name}`], ['assistant', `answer ${name}`]]);
  const open = (sessionId: string): Promise<void> => service.openSession(sessionId, sessionId, 'ws-ops');
  const settle = (check: () => void): Promise<void> =>
    vi.waitFor(
      () => {
        TestBed.tick();
        check();
      },
      { timeout: 4000, interval: 10 }
    );
  /** The whole transcript, and that it stays so with nothing running, waiting or connected. */
  const ends = async (expected: Row[]): Promise<void> => {
    const check = (): void => {
      expect(rows()).toEqual(expected);
      expect(chat.running()).toBe(false);
      expect(service.queued()).toEqual([]);
      expect(server.following).toEqual([]);
    };
    await settle(check);
    await wait(150);
    TestBed.tick();
    check();
  };
  /** Opens A in the middle of its turn `a1`, and gives the rest of the turn. */
  const runningA = async (): Promise<HarnessSessionEvent[]> => {
    const turn = server.turn(A, 'a1', 'ask a1', 'answer a1');
    server.write(turn.slice(0, 3));
    await open(A);
    await settle(() => expect(server.following).toEqual([A]));
    return turn.slice(3);
  };

  describe.each(SLOW)('$read $ms ms, late $late', (slow) => {
    /**
     * BUG-25-12-2026-02: a turn that begins in an idle page is not followed. Nothing waits for the list, so with
     * it slower than this the turn of these cases begins once the page is idle. Remove it with that bug.
     */
    const beginsWhenIdle = (ms: number): boolean => slow.read === 'list' && slow.ms > ms;

    it('A to B, finished: shows B and follows nothing', async () => {
      await runningA();
      server.slow = slow;
      server.opened = 0;
      await open(B);
      await ends(said('b0'));
      expect(server.opened).toBe(0);
    });

    it.skipIf(beginsWhenIdle(0))('A to B, with a message accepted and its turn started during the load', async () => {
      await runningA();
      server.slow = slow;
      const other = server.foreign(B, 'b1', slow.ms * 0.15, slow.ms * 0.3, slow.ms + 200);
      await open(B);
      await other;
      await ends(said('b0', 'b1'));
    });

    it.skipIf(beginsWhenIdle(0))('idle page to B, with a message accepted and its turn started during the load', async () => {
      server.slow = slow;
      const other = server.foreign(B, 'b1', slow.ms * 0.15, slow.ms * 0.3, slow.ms + 200);
      await open(B);
      await other;
      await ends(said('b0', 'b1'));
    });

    it('A to B, with a whole turn during the load', async () => {
      await runningA();
      server.slow = slow;
      const other = server.foreign(B, 'b1', 0, slow.ms * 0.2, slow.ms * 0.6);
      await open(B);
      await other;
      await ends(said('b0', 'b1'));
    });

    it('A to B, whose running turn ends during the load', async () => {
      await runningA();
      const turn = server.turn(B, 'b1', 'ask b1', 'answer b1');
      server.write(turn.slice(0, 3));
      server.slow = slow;
      const opening = open(B);
      await wait(slow.ms * 0.4);
      server.write(turn.slice(3));
      await opening;
      await ends(said('b0', 'b1'));
    });

    it.skipIf(beginsWhenIdle(50))('A to B to A, whose turn ended and whose next one starts meanwhile', async () => {
      const rest = await runningA();
      server.slow = slow;
      server.write(rest);
      await settle(() => expect(chat.running()).toBe(false));
      const other = server.foreign(A, 'a2', slow.ms * 0.1, slow.ms * 0.3, slow.ms + 200);
      const first = open(B);
      await wait(5);
      await Promise.all([first, open(A)]);
      await other;
      await ends(said('a0', 'a1', 'a2'));
    });

    it('a message the user sends during the load comes after the history, once, with its answer', async () => {
      await runningA();
      server.slow = slow;
      const opening = open(B);
      await wait(slow.ms * 0.3);
      await service.sendMessage('zzz');
      await opening;
      await ends([...said('b0'), ['user', 'zzz'], ['assistant', expect.stringContaining('mock environment') as never]]);
    });

    it('messages the user sends while a turn of another tab starts wait for it, in order', async () => {
      server.slow = slow;
      const other = server.foreign(B, 'b1', 0, slow.ms * 0.2, slow.ms + 150);
      const opening = open(B);
      await service.sendMessage('zzz 1');
      await service.sendMessage('zzz 2');
      await Promise.all([opening, other]);
      const answer = expect.stringContaining('mock environment') as never;
      await ends([...said('b0', 'b1'), ['user', 'zzz 1'], ['assistant', answer], ['user', 'zzz 2'], ['assistant', answer]]);
    });
  });

  it('a new conversation opened during the load is not shown as loading', async () => {
    server.slow = { read: 'events', ms: 120, late: 'answer' };
    const opening = open(B);
    await settle(() => expect(service.transcriptLoading()).toBe(true));
    await service.newSession();
    expect(service.transcriptLoading()).toBe(false);
    await opening;
    await ends([]);
  });

  it('sends a typed message although the list never answers', async () => {
    await open(B);
    await ends(said('b0'));
    server.slow = { read: 'list', ms: 60000, late: 'answer' };
    await service.sendMessage('zzz 1');
    await settle(() => expect(chat.running()).toBe(true));
    await service.sendMessage('zzz 2');
    const answer = expect.stringContaining('mock environment') as never;
    await ends([...said('b0'), ['user', 'zzz 1'], ['assistant', answer], ['user', 'zzz 2'], ['assistant', answer]]);
  });

  it('sends a message typed during the load as soon as it ends, and a restored one after its delay', async () => {
    const opening = open(B);
    await service.sendMessage('zzz');
    await opening;
    expect(service.queued()).toEqual([]);
    await settle(() => expect(chat.running()).toBe(false));

    localStorage.setItem(`dcf-harness-workspace-queue:${A}`, JSON.stringify([{ id: 'queued:9', text: 'old', attachments: [] }]));
    await open(A);
    expect(service.queued()).toHaveLength(1);
    await settle(() => expect(service.queued()).toEqual([]));
  });

  it('a command row read before the session is opened again is not put in the new load', async () => {
    await open(B);
    await ends(said('b0'));
    server.write([
      { type: 'command/run', payload: { commandId: 'c1', name: 'help', rawInput: '/help' } },
      { type: 'command/done', payload: { commandId: 'c1', result: { kind: 'success' } } },
    ].map((event) => ({ ...event, id: '', seq: 0, sessionId: B, ts: Date.now() })));
    server.slow = { read: 'events', ms: 50, late: 'answer' };
    const row = service.refreshCommandTranscript(B);
    server.slow = { read: 'events', ms: 200, late: 'answer' };
    void open(A);
    const opening = open(B);
    await row;
    expect(service.transcriptLoading()).toBe(true);
    expect(rows()).toEqual([]);
    await opening;
    await settle(() => expect(rows()).toHaveLength(3));
  });

  describe('a long turn open behind a finished short one', () => {
    /** The log: the long turn starts, the short one runs whole, the long one is still open. */
    const overlap = (): HarnessSessionEvent[] => {
      const long = server.turn(B, 'long', 'ask long', 'answer long');
      server.write(long.slice(0, 3));
      server.write(server.turn(B, 'short', 'ask short', 'answer short'));
      return long.slice(3);
    };

    it('is followed until its end, and never shows as interrupted', async () => {
      const rest = overlap();
      server.running = true;
      await open(B);
      await settle(() => expect(server.following).toEqual([B]));
      const before: Row[] = [...said('b0'), ['user', 'ask long'], ...said('short')];
      await settle(() => expect(rows().filter(([, text]) => text)).toEqual(before));
      expect(service.turns().map(({ status }) => status)).toEqual(['completed', 'live', 'completed']);
      server.running = null;
      server.write(rest);
      await ends([...before, ['assistant', 'answer long']]);
      expect(service.turns().map(({ status }) => status)).toEqual(['completed', 'completed', 'completed']);
    });

    it('goes on after a short turn that begins and ends while it is followed', async () => {
      const long = server.turn(B, 'long', 'ask long', 'answer long');
      server.write(long.slice(0, 3));
      server.running = true;
      await open(B);
      await settle(() => expect(server.following).toEqual([B]));
      const short = server.turn(B, 'short', 'ask short', 'answer short');
      server.write(short.slice(0, 3));
      await settle(() => expect(rows()).toContainEqual(['user', 'ask short']));
      await wait(50);
      server.write(short.slice(3));
      await settle(() => expect(rows().filter(([, text]) => text === 'answer short')).toHaveLength(1));
      await settle(() => {
        expect(chat.running()).toBe(true);
        expect(rows().filter(([role]) => role === 'error')).toEqual([]);
      });
      server.running = null;
      server.write(long.slice(3));
      await ends([...said('b0'), ['user', 'ask long'], ...said('short'), ['assistant', 'answer long']]);
    });

    /** What the log says once the long turn ended inside the short one. */
    const crossed: Row[] = [
      ...said('b0'),
      ['user', 'ask long'],
      ['user', 'ask short'],
      ['assistant', 'answer long'],
      ['assistant', 'answer short'],
    ];

    it.each(['before it is opened', 'while the long one is followed'])(
      'shows the answer of the long one when it ends first, with the short one begun %s',
      async (when) => {
        const long = server.turn(B, 'long', 'ask long', 'answer long');
        server.write(long.slice(0, 3));
        server.running = true;
        let short: HarnessSessionEvent[] = [];
        const begin = (): void => {
          short = server.turn(B, 'short', 'ask short', 'answer short');
          server.write(short.slice(0, 3));
        };
        if (when === 'before it is opened') begin();
        await open(B);
        await settle(() => expect(server.following).toEqual([B]));
        if (!short.length) begin();
        await settle(() => expect(rows()).toContainEqual(['user', 'ask short']));
        await wait(50);
        server.write(long.slice(3));
        await wait(50);
        server.running = null;
        server.write(short.slice(3));
        await ends(crossed);
        expect(service.turns().map(({ status }) => status)).toEqual(['completed', 'completed', 'completed']);
      }
    );

    it('follows a turn of another tab that outlives the one of this page', async () => {
      await open(B);
      await ends(said('b0'));
      await service.sendMessage('zzz');
      const started = (): number => server.logOf(B).filter(({ type }) => type === 'turn/start').length;
      await settle(() => expect(started()).toBe(2));
      const other = server.turn(B, 'b1', 'ask b1', 'answer b1');
      server.write(other.slice(0, 3));
      server.running = true;
      const own = (): number => server.logOf(B).filter(({ type }) => type === 'turn/end').length;
      await settle(() => expect(own()).toBe(2));
      await settle(() => expect(server.following).toEqual([B]));
      server.running = null;
      server.write(other.slice(3));
      await ends([
        ...said('b0'),
        ['user', 'zzz'],
        ['user', 'ask b1'],
        ['assistant', expect.stringContaining('mock environment') as never],
        ['assistant', 'answer b1'],
      ]);
    });

    it('shows as interrupted when nothing runs', async () => {
      overlap();
      server.running = false;
      await open(B);
      await ends([
        ...said('b0'),
        ['user', 'ask long'],
        ['error', 'harness.workspace.chat.error.interrupted'],
        ...said('short'),
      ]);
      expect(server.opened).toBe(0);
    });
  });
});
