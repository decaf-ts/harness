import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HarnessUpdates } from '@decaf-ts/harness-core/ui/shell';
import { BROWSER_STATUS_TIMEOUT_MS, BROWSER_VIEW_UPDATES } from '../../shared/constants.js';
import type { BrowserViewEvent } from '../../shared/protocol.js';
import { browserViewId } from '../../shared/view-source.js';
import {
  closeCodeForHttpStatus,
  closeCodeForServerCode,
  createHttpBrowserFeed,
  type IBrowserFeedHandlers,
  type IHttpBrowserFeedOptions,
} from '../transport/feed';

const STARTED = { ok: true };

/** A pretended server for the commands; the events arrive through the updates entry. */
class FakeServer {
  readonly calls: { method: string; url: string; authorization: string | null }[] = [];
  readonly fetch = vi.fn(async (url: string, init: RequestInit = {}): Promise<Response> => {
    const method = init.method ?? 'GET';
    this.calls.push({ method, url, authorization: new Headers(init.headers).get('authorization') });
    return new Response(JSON.stringify(STARTED), { status: 202 });
  });
}

interface Observation {
  name: string;
  id: string;
  changed: (piece?: unknown) => void;
  options?: { lost?: () => void };
  stopped: boolean;
}

/** The updates entry of the test: one item observed, and what the server would tell it. */
function fakeUpdates() {
  const observed: Observation[] = [];
  const updates: HarnessUpdates = {
    read: (_name, _key, load) => load(),
    drop: () => undefined,
    observe: (name, id, changed, options) => {
      const entry: Observation = { name, id, changed, options, stopped: false };
      observed.push(entry);
      return () => {
        entry.stopped = true;
      };
    },
  };
  const last = (): Observation => observed.at(-1)!;
  return {
    updates,
    observed,
    last,
    read: () => last().changed(),
    piece: (event: BrowserViewEvent) => last().changed(event),
    lost: () => last().options?.lost?.(),
  };
}

function handlers(): IBrowserFeedHandlers & { closed: Array<{ code: number; reason?: string }>; events: unknown[] } {
  return {
    closed: [],
    events: [],
    onOpen: vi.fn(),
    onEvent(event): void {
      this.events.push(event);
    },
    onClose(code, reason): void {
      this.closed.push({ code, reason });
    },
  };
}

describe('http browser feed', () => {
  let server: FakeServer;
  let entry: ReturnType<typeof fakeUpdates>;
  beforeEach(() => {
    server = new FakeServer();
    entry = fakeUpdates();
    vi.stubGlobal('fetch', server.fetch);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function connect(options: Partial<Omit<IHttpBrowserFeedOptions, 'updates'>> = {}) {
    const feed = createHttpBrowserFeed({ viewId: 'v', updates: entry.updates, ...options });
    const h = handlers();
    feed.open(h);
    return { feed, h };
  }

  it('maps HTTP statuses and server close reasons to close codes', () => {
    expect(closeCodeForHttpStatus(401)).toBe(4401);
    expect(closeCodeForHttpStatus(403)).toBe(4401);
    expect(closeCodeForHttpStatus(404)).toBe(4504);
    expect(closeCodeForHttpStatus(410)).toBe(4404);
    expect(closeCodeForHttpStatus(4503)).toBe(4503);
    expect(closeCodeForHttpStatus(503)).toBe(1013);
    expect(closeCodeForHttpStatus(429)).toBe(1013);
    expect(closeCodeForHttpStatus(502)).toBe(1012);
    expect(closeCodeForHttpStatus(500)).toBe(1011);
    expect(closeCodeForHttpStatus(0)).toBeUndefined();
    expect(closeCodeForServerCode('session-gone')).toBe(4404);
    expect(closeCodeForServerCode('no-chrome')).toBe(4503);
    expect(closeCodeForServerCode('restarted')).toBe(1012);
    expect(closeCodeForServerCode('url-blocked')).toBeUndefined();
  });

  it('observes the JSON item of the view and sends the token in the header of the commands, never in the address', () => {
    const { feed } = connect({ baseUrl: 'http://h/', sessionId: 's/1', token: 't0ken' });
    expect(entry.observed).toHaveLength(1);
    expect(entry.last()).toMatchObject({ name: BROWSER_VIEW_UPDATES, id: browserViewId('v', 's/1') });
    feed.send({ t: 'reload' });
    expect(server.calls).toEqual([
      { method: 'POST', url: 'http://h/browser/view/v/reload?sessionId=s%2F1', authorization: 'Bearer t0ken' },
    ]);
  });

  it('addresses a view without a session by its id, and sends no empty token', () => {
    const { feed } = connect({ token: '' });
    expect(entry.last().id).toBe(browserViewId('v', null));
    feed.send({ t: 'reload' });
    expect(server.calls).toEqual([
      { method: 'POST', url: '/browser/view/v/reload', authorization: null },
    ]);
  });

  it('opens on changed() or on the first piece, once', () => {
    const { h } = connect();
    expect(h.onOpen).not.toHaveBeenCalled();
    entry.read();
    expect(h.onOpen).toHaveBeenCalledTimes(1);
    entry.read();
    expect(h.onOpen).toHaveBeenCalledTimes(1);
    const second = connect();
    entry.piece({ t: 'agent', busy: true });
    expect(second.h.onOpen).toHaveBeenCalledTimes(1);
    expect(second.h.events).toEqual([{ t: 'agent', busy: true }]);
  });

  it('closes with 1012 when the source changes again after opening', () => {
    const { h } = connect();
    entry.read();
    expect(h.onOpen).toHaveBeenCalledTimes(1);
    entry.read();
    expect(h.closed).toEqual([{ code: 1012, reason: undefined }]);
    expect(entry.last().stopped).toBe(true);
  });

  it('gives up on a status fetch that never answers', async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => undefined)));
      const { h } = connect({ baseUrl: 'http://h' });
      entry.read();
      entry.lost();
      expect(h.closed).toEqual([]);
      await vi.advanceTimersByTimeAsync(BROWSER_STATUS_TIMEOUT_MS);
      expect(h.closed).toEqual([{ code: 1006, reason: undefined }]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('delivers the pieces of the item', () => {
    const { h } = connect();
    entry.read();
    entry.piece({ t: 'agent', busy: true });
    entry.piece({ t: 'error', code: 'url-blocked', message: 'harness' });
    expect(h.events).toEqual([
      { t: 'agent', busy: true },
      { t: 'error', code: 'url-blocked', message: 'harness' },
    ]);
    expect(h.closed).toEqual([]);
  });

  it('tells a refused token and a missing backend from a lost connection', async () => {
    const asked: Array<{ url: string; authorization: string | null }> = [];
    for (const [status, code] of [[401, 4401], [404, 4504], [200, 1006]] as const) {
      vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
        asked.push({ url, authorization: new Headers(init.headers).get('authorization') });
        return new Response('{}', { status });
      }));
      const entry = fakeUpdates();
      const feed = createHttpBrowserFeed({ viewId: 'v', baseUrl: 'http://h', token: 't0ken', updates: entry.updates });
      const h = handlers();
      feed.open(h);
      entry.read();
      entry.lost();
      await vi.waitFor(() => expect(h.closed).toHaveLength(1));
      expect([status, h.closed[0]]).toEqual([status, { code, reason: undefined }]);
      expect(asked.at(-1)).toEqual({ url: 'http://h/browser/chrome/status', authorization: 'Bearer t0ken' });
    }
  });

  it('reports 1006 when the connection is lost', async () => {
    const { h } = connect();
    entry.read();
    entry.lost();
    expect(entry.last().stopped).toBe(true);
    await vi.waitFor(() => expect(h.closed).toEqual([{ code: 1006, reason: undefined }]));
  });

  it.each([
    ['close', { t: 'close', code: 4503, reason: 'missing chrome' }, 4503, 'missing chrome', 0],
    [
      'error',
      { t: 'error', code: 'restarted', message: 'browser restarted' },
      1012,
      'browser restarted',
      1,
    ],
    ['error', { t: 'error', code: 'no-chrome', message: 'none', noChrome: {} }, 4503, 'none', 1],
  ])('honours the server %s piece %o and leaves the item', (name, data, code, reason, events) => {
    const { h } = connect();
    entry.read();
    entry.piece(data as BrowserViewEvent);
    expect(h.closed).toEqual([{ code, reason }]);
    expect(h.events).toHaveLength(events);
    expect(entry.last().stopped).toBe(true);
  });

  it('leaves the previous item on reopen and on close, without reporting it', () => {
    const { feed, h } = connect();
    const first = entry.last();
    feed.open(h);
    expect(first.stopped).toBe(true);
    expect(h.onOpen).not.toHaveBeenCalled();
    entry.read();
    expect(h.onOpen).toHaveBeenCalledTimes(1);
    feed.close();
    expect(entry.last().stopped).toBe(true);
    expect(h.closed).toEqual([]);
  });
});
