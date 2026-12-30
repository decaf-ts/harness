/**
 * @module stories/pages/workspace-mock-server.spec
 * @description The Workspace mock answers the routes the page panels and settings call.
 */
import type { ProviderSettingsView } from '@decaf-ts/harness-providers/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { BROWSER_VIEW_UPDATES, browserViewId } from '@decaf-ts/harness-browser/shared';
import { TERMINAL_UPDATES } from '@decaf-ts/harness-terminal/shared';
import type { HarnessCostRow } from '@decaf-ts/harness-core/ui/common';
import type { CostTotals, HarnessSessionEvent } from '@decaf-ts/harness-core/ui/common';
import { SESSIONS } from './sessions';
import { WorkspaceMockServer } from './workspace-mock-server';

const BASE = 'http://mock.test';
const realFetch = (async () => new Response('', { status: 404 })) as typeof fetch;

function makeServer(): WorkspaceMockServer {
  return new WorkspaceMockServer(BASE, SESSIONS, ['browser', 'terminal'], realFetch);
}

async function get<T>(server: WorkspaceMockServer, path: string): Promise<T> {
  const response = await server.fetch(`${BASE}${path}`);
  expect(response.status).toBe(200);
  return (await response.json()) as T;
}

async function post<T>(server: WorkspaceMockServer, path: string, body: unknown = {}): Promise<T> {
  const response = await server.fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  expect(response.status).toBe(200);
  return (await response.json()) as T;
}

/** Observes one item of the mock's updates entry, keeping its pieces. */
function observeItem(server: WorkspaceMockServer, name: string, id: string) {
  const pieces: any[] = [];
  const stop = server.updates().observe(name, id, (piece) => {
    if (piece !== undefined) pieces.push(piece);
  });
  const until = async (check: (piece: any) => boolean): Promise<any> => {
    const deadline = Date.now() + 3000;
    for (;;) {
      const found = pieces.find(check);
      if (found) return found;
      if (Date.now() > deadline) throw new Error(`No matching piece among: ${JSON.stringify(pieces)}`);
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  };
  return { pieces, until, stop };
}

function lastType(events: readonly HarnessSessionEvent[]): string | undefined {
  return events[events.length - 1]?.type;
}

describe('WorkspaceMockServer', () => {
  let server: WorkspaceMockServer | null = null;

  afterEach(() => {
    server?.stop();
    server = null;
  });

  it('forks and rolls back only to a completed turn', async () => {
    server = makeServer();
    const source = await get<HarnessSessionEvent[]>(server, '/sessions/sales-report/events');
    const users = source.filter((event) => event.type === 'user/message');
    const assistant = source.find((event) => event.type === 'assistant/message')!;

    for (const messageId of [users[0]!.id, assistant.id]) {
      const fork = await post<{ sessionId: string; boundarySeq: number }>(server, '/sessions/sales-report/fork', { messageId });
      const copied = await get<HarnessSessionEvent[]>(server, `/sessions/${fork.sessionId}/events`);
      expect(copied).toHaveLength(6);
      expect(lastType(copied)).toBe('turn/end');
      expect(fork.boundarySeq).toBe(5);
    }

    const rewound = await post<{ childSessionId: string }>(server, '/sessions/sales-report/rewind', {
      retractedUserMessageId: users[1]!.id,
    });
    const previousTurn = await get<HarnessSessionEvent[]>(server, `/sessions/${rewound.childSessionId}/events`);
    expect(previousTurn).toHaveLength(6);
    expect(lastType(previousTurn)).toBe('turn/end');

    const firstRewound = await post<{ childSessionId: string }>(server, '/sessions/sales-report/rewind', {
      retractedUserMessageId: users[0]!.id,
    });
    const empty = await get<HarnessSessionEvent[]>(server, `/sessions/${firstRewound.childSessionId}/events`);
    expect(empty).toEqual([]);
  });

  it('reports the browser no-chrome state and answers view commands', async () => {
    server = makeServer();
    const item = observeItem(server, BROWSER_VIEW_UPDATES, browserViewId('view-1'));
    try {
      expect(await item.until((piece) => piece.t === 'error' && piece.code === 'no-chrome')).toMatchObject({
        t: 'error',
        code: 'no-chrome',
        noChrome: { state: 'no-chrome' },
      });
      for (const command of ['open', 'resize', 'live']) {
        const answer = await post<{ ok: boolean }>(server, `/browser/view/view-1/${command}`);
        expect(answer).toEqual({ ok: true });
      }
    } finally {
      item.stop();
    }
  });

  it('computes the session cost rows and totals from the durable events and lists Demo', async () => {
    server = makeServer();
    const rows = await get<HarnessCostRow[]>(server, '/ai/cost?sessionId=sales-report');
    expect(rows).toHaveLength(4);
    const inputTokens = rows.reduce((sum, row) => sum + row.inputTokens, 0);
    const outputTokens = rows.reduce((sum, row) => sum + row.outputTokens, 0);
    expect(inputTokens).toBeGreaterThan(0);
    expect(outputTokens).toBeGreaterThan(0);
    expect(rows.every((row) => row.provider === 'demo' && row.model === 'demo-large' && row.currency === 'USD')).toBe(true);

    const totals = await get<CostTotals>(server, '/ai/cost/totals?sessionId=sales-report');
    expect(totals).toMatchObject({ currency: 'USD', inputTokens, outputTokens, calls: 4 });
    expect(totals.totalCost).toBeGreaterThan(0);
    expect(totals.totalCost).toBeCloseTo(rows.reduce((sum, row) => sum + row.totalCost, 0), 5);

    const providers = await get<ProviderSettingsView[]>(server, '/providers');
    expect(providers.map(({ id }) => id)).toEqual(['demo']);
    expect(providers[0]).toMatchObject({
      label: 'Demo',
      protocol: 'openai-completions',
      enabled: true,
      defaultModel: 'demo-large',
      hasCredential: false,
    });
  });

  it('answers the core interaction routes for a pending question', async () => {
    interface PendingInteractionView {
      id: string;
      kind: string;
      status?: string;
      reason?: string;
    }
    server = makeServer();
    const pending = await get<PendingInteractionView[]>(
      server,
      '/interactions?sessionId=waiting-for-permission'
    );
    expect(pending.map((entry) => entry.kind)).toEqual(['approval', 'approval', 'question']);
    const question = pending.find((entry) => entry.kind === 'question')!;
    const answered = await post<PendingInteractionView>(server, `/interactions/${question.id}/answer`, {
      answer: { answers: [{ selected: ['Tonight at 23:00'] }] },
    });
    expect(answered.status).toBe('answered');
    const after = await get<PendingInteractionView[]>(
      server,
      '/interactions?sessionId=waiting-for-permission'
    );
    expect(after.some((entry) => entry.id === question.id)).toBe(false);

    server.stop();
    server = makeServer();
    const fresh = await get<PendingInteractionView[]>(
      server,
      '/interactions?sessionId=waiting-for-permission'
    );
    const second = fresh.find((entry) => entry.kind === 'question')!;
    const cancelled = await post<PendingInteractionView>(server, `/interactions/${second.id}/cancel`, {
      reason: 'dismissed in story',
    });
    expect(cancelled).toMatchObject({ status: 'cancelled', reason: 'dismissed in story' });
  });

  it('prints the terminal ready line before its prompt', async () => {
    server = makeServer();
    const item = observeItem(server, TERMINAL_UPDATES, 'client-1');
    try {
      expect(await item.until((piece) => piece.type === 'ready')).toEqual({ type: 'ready', client: 'client-1' });
      const info = await post<{ id: string }>(server, '/terminal/live/client-1/attach', { id: 'terminal-1' });
      expect(info.id).toBe('terminal-1');
      const replay = await item.until((piece) => piece.type === 'replay');
      expect(replay.data).toBe('Mock terminal ready. Type a command.\r\n' + 'demo@harness:/workspaces/ops-hub$ ');
    } finally {
      item.stop();
    }
  });
});
