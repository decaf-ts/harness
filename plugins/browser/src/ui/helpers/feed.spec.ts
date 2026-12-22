import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  closeCodeForHttpStatus,
  closeCodeForServerCode,
  createHttpBrowserFeed,
  type IBrowserFeedHandlers,
} from '../browser-feed';

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  url: string;
  onopen: ((event: Event) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  closed = false;
  listeners = new Map<string, Array<(message: MessageEvent) => void>>();

  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
  }

  addEventListener(type: string, listener: (event: MessageEvent) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  close(): void {
    this.closed = true;
  }

  emit(type: string, data: unknown): void {
    const message = { data: JSON.stringify(data) } as MessageEvent;
    // A browser gives a server event named "error" to `onerror` as well.
    if (type === 'error') this.onerror?.(message);
    for (const listener of this.listeners.get(type) ?? []) listener(message);
  }

  fail(status?: number): void {
    this.onerror?.({ status } as unknown as Event);
  }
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
  beforeEach(() => {
    FakeEventSource.instances = [];
    vi.stubGlobal('EventSource', FakeEventSource);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps HTTP statuses and server close reasons to close codes', () => {
    expect(closeCodeForHttpStatus(404)).toBe(4404);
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

  it('closes the EventSource and reports 1006 on a transport error', async () => {
    const feed = createHttpBrowserFeed({ sessionId: 's', viewId: 'v' });
    const h = handlers();
    feed.open(h);
    const source = FakeEventSource.instances[0]!;
    source.fail();
    await vi.waitFor(() => expect(h.closed).toEqual([{ code: 1006, reason: undefined }]));
    expect(source.closed).toBe(true);
  });

  it('hands a server error event over instead of taking it for a lost connection', () => {
    const feed = createHttpBrowserFeed({ viewId: 'v' });
    const h = handlers();
    feed.open(h);
    const source = FakeEventSource.instances[0]!;
    source.onopen?.({} as Event);
    const error = { t: 'error', code: 'no-chrome', message: 'none', noChrome: { state: 'no-chrome' } };
    source.emit('error', error);
    expect(h.events).toEqual([error]);
    expect(h.closed).toEqual([{ code: 4503, reason: 'none' }]);
  });

  it('addresses the stream and command routes by view id with an optional sessionId query', () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('network down'));
    vi.stubGlobal('fetch', fetchMock);
    const withSession = createHttpBrowserFeed({ baseUrl: 'http://h', sessionId: 's/1', viewId: 'v' });
    withSession.open(handlers());
    expect(FakeEventSource.instances[0]!.url).toBe('http://h/browser/view/v/stream?sessionId=s%2F1');
    withSession.send({ t: 'reload' });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://h/browser/view/v/reload?sessionId=s%2F1',
      expect.objectContaining({ method: 'POST' }),
    );
    withSession.close();
    const noSession = createHttpBrowserFeed({ baseUrl: 'http://h', viewId: 'v' });
    noSession.open(handlers());
    expect(FakeEventSource.instances[1]!.url).toBe('http://h/browser/view/v/stream');
    noSession.send({ t: 'reload' });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'http://h/browser/view/v/reload',
      expect.objectContaining({ method: 'POST' }),
    );
    noSession.close();
  });

  it('reports backend unavailable when the stream route is missing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ status: 404, error: 'Cannot GET /browser/view/v/stream?sessionId=s' }), {
          status: 404,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        }),
      ),
    );
    const feed = createHttpBrowserFeed({ sessionId: 's', viewId: 'v' });
    const h = handlers();
    feed.open(h);
    const source = FakeEventSource.instances[0]!;
    source.fail();
    await vi.waitFor(() =>
      expect(h.closed).toEqual([{ code: 4504, reason: 'backend-unavailable' }]),
    );
    expect(source.closed).toBe(true);
  });

  it('maps an HTTP status carried by the error event', () => {
    const feed = createHttpBrowserFeed({ sessionId: 's', viewId: 'v' });
    const h = handlers();
    feed.open(h);
    FakeEventSource.instances[0]!.fail(404);
    expect(h.closed).toEqual([{ code: 4404, reason: undefined }]);
  });

  it('honours server close events and closes the source', () => {
    const feed = createHttpBrowserFeed({ sessionId: 's', viewId: 'v' });
    const h = handlers();
    feed.open(h);
    const source = FakeEventSource.instances[0]!;
    source.emit('close', { code: 4503, reason: 'missing chrome' });
    expect(source.closed).toBe(true);
    expect(h.closed).toEqual([{ code: 4503, reason: 'missing chrome' }]);
  });

  it('maps server error close semantics and closes the stream', () => {
    const feed = createHttpBrowserFeed({ sessionId: 's', viewId: 'v' });
    const h = handlers();
    feed.open(h);
    const source = FakeEventSource.instances[0]!;
    source.emit('error', { t: 'error', code: 'restarted', message: 'browser restarted' });
    expect(source.closed).toBe(true);
    expect(h.closed).toEqual([{ code: 1012, reason: 'browser restarted' }]);
    expect(h.events).toHaveLength(1);
  });

  it('closes the previous source on reopen and on close', () => {
    const feed = createHttpBrowserFeed({ sessionId: 's', viewId: 'v' });
    const h = handlers();
    feed.open(h);
    const first = FakeEventSource.instances[0]!;
    feed.open(h);
    expect(first.closed).toBe(true);
    const second = FakeEventSource.instances[1]!;
    feed.close();
    expect(second.closed).toBe(true);
  });
});
