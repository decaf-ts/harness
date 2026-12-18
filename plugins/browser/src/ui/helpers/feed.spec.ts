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
    for (const listener of this.listeners.get(type) ?? []) {
      listener({ data: JSON.stringify(data) } as MessageEvent);
    }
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

  it('closes the EventSource and reports 1006 on a transport error', () => {
    const feed = createHttpBrowserFeed({ sessionId: 's', viewId: 'v' });
    const h = handlers();
    feed.open(h);
    const source = FakeEventSource.instances[0]!;
    source.fail();
    expect(source.closed).toBe(true);
    expect(h.closed).toEqual([{ code: 1006, reason: undefined }]);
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
