import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  closeCodeForHttpStatus,
  closeCodeForServerCode,
  createHttpBrowserFeed,
  type IBrowserFeedHandlers,
  type IHttpBrowserFeedOptions,
} from '../transport/feed';

const STARTED = { ok: true };

/** A pretended server: streams stay open until the test ends them, commands are recorded. */
class FakeServer {
  readonly streams: FakeStream[] = [];
  readonly calls: { method: string; url: string; authorization: string | null }[] = [];
  /** Answers the next requests of a method with this instead of a stream or `202`. */
  readonly answers = new Map<string, () => Response | Promise<Response>>();
  readonly fetch = vi.fn(async (url: string, init: RequestInit = {}): Promise<Response> => {
    const method = init.method ?? 'GET';
    this.calls.push({ method, url, authorization: new Headers(init.headers).get('authorization') });
    const answer = this.answers.get(method);
    if (answer) return answer();
    if (method !== 'GET') return new Response(JSON.stringify(STARTED), { status: 202 });
    const stream = new FakeStream(init.signal!);
    this.streams.push(stream);
    return stream.response;
  });
}

class FakeStream {
  private controller!: ReadableStreamDefaultController<Uint8Array>;
  readonly response = new Response(
    new ReadableStream<Uint8Array>({ start: (controller) => void (this.controller = controller) }),
    { headers: { 'content-type': 'text/event-stream' } }
  );
  constructor(readonly signal: AbortSignal) {}
  emit(event: string, data: unknown): void {
    this.controller.enqueue(new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
  }
  end(): void {
    this.controller.close();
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
  let server: FakeServer;
  beforeEach(() => {
    server = new FakeServer();
    vi.stubGlobal('fetch', server.fetch);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** A feed whose stream is open. */
  async function connect(options: Partial<IHttpBrowserFeedOptions> = {}) {
    const feed = createHttpBrowserFeed({ viewId: 'v', ...options });
    const h = handlers();
    feed.open(h);
    await vi.waitFor(() => expect(h.onOpen).toHaveBeenCalledTimes(1));
    return { feed, h, stream: server.streams.at(-1)! };
  }

  /** What a feed reports when the stream request gets this answer. */
  async function refusedWith(answer: () => Response | Promise<Response>) {
    server.answers.set('GET', answer);
    const h = handlers();
    createHttpBrowserFeed({ viewId: 'v' }).open(h);
    await vi.waitFor(() => expect(h.closed).toHaveLength(1));
    expect(h.onOpen).not.toHaveBeenCalled();
    return h.closed[0];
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

  it('sends the token in the header of the stream and of the commands, never in the address', async () => {
    const { feed } = await connect({ baseUrl: 'http://h/', sessionId: 's/1', token: 't0ken' });
    feed.send({ t: 'reload' });
    expect(server.calls).toEqual([
      { method: 'GET', url: 'http://h/browser/view/v/stream?sessionId=s%2F1', authorization: 'Bearer t0ken' },
      { method: 'POST', url: 'http://h/browser/view/v/reload?sessionId=s%2F1', authorization: 'Bearer t0ken' },
    ]);
  });

  it('addresses a view without a session by its id, and sends no empty token', async () => {
    const { feed } = await connect({ token: '' });
    feed.send({ t: 'reload' });
    expect(server.calls).toEqual([
      { method: 'GET', url: '/browser/view/v/stream', authorization: null },
      { method: 'POST', url: '/browser/view/v/reload', authorization: null },
    ]);
  });

  it('delivers the events of the stream', async () => {
    const { h, stream } = await connect();
    stream.emit('agent', { t: 'agent', busy: true });
    stream.emit('error', { t: 'error', code: 'url-blocked', message: 'harness' });
    await vi.waitFor(() =>
      expect(h.events).toEqual([
        { t: 'agent', busy: true },
        { t: 'error', code: 'url-blocked', message: 'harness' },
      ])
    );
    expect(h.closed).toEqual([]);
  });

  it('reports 1006 when the server does not answer or the stream ends', async () => {
    expect(await refusedWith(() => Promise.reject(new TypeError('network down')))).toEqual({ code: 1006 });
    server.answers.clear();
    const { h, stream } = await connect();
    stream.end();
    await vi.waitFor(() => expect(h.closed).toEqual([{ code: 1006, reason: undefined }]));
  });

  it('tells a refused token and a missing backend from a lost connection', async () => {
    expect(await refusedWith(() => new Response('{}', { status: 401 }))).toMatchObject({ code: 4401 });
    // A disabled plugin answers 404 with or without a body.
    expect(await refusedWith(() => new Response(null, { status: 404 }))).toMatchObject({ code: 4504 });
    expect(await refusedWith(() => new Response(null, { status: 418 }))).toMatchObject({ code: 1011 });
  });

  it.each([
    ['close', { code: 4503, reason: 'missing chrome' }, 4503, 'missing chrome', 0],
    ['error', { t: 'error', code: 'restarted', message: 'browser restarted' }, 1012, 'browser restarted', 1],
    ['error', { t: 'error', code: 'no-chrome', message: 'none', noChrome: {} }, 4503, 'none', 1],
  ])('honours the server %s event %o and leaves the stream', async (name, data, code, reason, events) => {
    const { h, stream } = await connect();
    stream.emit(name, data);
    await vi.waitFor(() => expect(h.closed).toEqual([{ code, reason }]));
    expect(h.events).toHaveLength(events);
    expect(stream.signal.aborted).toBe(true);
  });

  it('leaves the previous stream on reopen and on close, without reporting it', async () => {
    const { feed, h, stream } = await connect();
    feed.open(h);
    expect(stream.signal.aborted).toBe(true);
    await vi.waitFor(() => expect(h.onOpen).toHaveBeenCalledTimes(2));
    feed.close();
    expect(server.streams[1]!.signal.aborted).toBe(true);
    expect(h.closed).toEqual([]);
  });
});
