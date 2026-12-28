import { TestBed } from '@angular/core/testing';
import { provideGenui } from '../helpers/genui.config';
import {
  GENUI_ENGINE_SOURCE,
  GenuiAssetLoaderService,
  type GenuiEngineSource,
} from './genui-asset-loader.service';

function answer(status: number, body?: unknown, text?: string): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => text ?? (body === undefined ? '' : JSON.stringify(body)),
  } as unknown as Response;
}

function loadScriptGlobal(globalName: string): void {
  const original = document.head.appendChild.bind(document.head);
  vi.spyOn(document.head, 'appendChild').mockImplementation((node: Node) => {
    if (node instanceof HTMLScriptElement) {
      const element = node;
      queueMicrotask(() => {
        (globalThis as Record<string, unknown>)[globalName] = { loaded: true };
        element.dispatchEvent(new Event('load'));
      });
      return node;
    }
    return original(node);
  });
}

function setup(source?: GenuiEngineSource): GenuiAssetLoaderService {
  TestBed.configureTestingModule({
    providers: [
      ...provideGenui({
        assetBaseUrl: 'https://harness.test/genui/assets',
        apiToken: () => 'secret-token',
      }),
      ...(source ? [{ provide: GENUI_ENGINE_SOURCE, useValue: source }] : []),
    ],
  });
  return TestBed.inject(GenuiAssetLoaderService);
}

describe('GenuiAssetLoaderService first use', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>)['mermaid'];
    delete (globalThis as Record<string, unknown>)['THREE'];
    delete (globalThis as Record<string, unknown>)['maplibregl'];
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('uses an asset already served by the route without asking to download it', async () => {
    loadScriptGlobal('mermaid');
    const fetchMock = vi.fn(async () =>
      answer(200, undefined, 'globalThis.mermaid = { render() {} };')
    );
    vi.stubGlobal('fetch', fetchMock);
    const loader = setup();

    await expect(loader.load('mermaid')).resolves.toMatchObject({ loaded: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calls = fetchMock.mock.calls as unknown as Array<[string, RequestInit]>;
    expect(calls[0]![0]).toBe('https://harness.test/genui/assets/mermaid.js');
    expect(calls[0]![1]).toMatchObject({
      headers: { Authorization: 'Bearer secret-token' },
    });
  });

  it('loads the engine again when a tag was left without its global', async () => {
    const left = document.createElement('script');
    left.id = 'genui-engine-mermaid.js';
    document.head.appendChild(left);
    loadScriptGlobal('mermaid');

    // Its own address: loaded engines are cached by engine and address across tests.
    await expect(
      setup().load('mermaid', 'https://harness.test/left-over/mermaid.js')
    ).resolves.toMatchObject({ loaded: true });
    expect(left.isConnected).toBe(false);
  });

  it('uses a files-extra source before the route and never downloads', async () => {
    loadScriptGlobal('THREE');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const source: GenuiEngineSource = { resolve: vi.fn(async () => 'blob:extra-three') };
    const loader = setup(source);

    await expect(loader.load('three')).resolves.toMatchObject({ loaded: true });
    expect(source.resolve).toHaveBeenCalledWith('three');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('prepares one missing engine, shares the load, keeps offline failure retryable', async () => {
    loadScriptGlobal('maplibregl');
    let online = false;
    let available = false;
    const calls: Array<{ url: string; method: string; headers?: HeadersInit }> = [];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        calls.push({ url, method, headers: init?.headers });
        if (method === 'POST' && url.endsWith('/maplibre/ensure')) {
          if (!online) return answer(200, { id: 'maplibre', state: 'failed', code: 'network' });
          available = true;
          return answer(200, { id: 'maplibre', state: 'ready' });
        }
        if (url.includes('/maplibre.js')) {
          return available
            ? answer(200, undefined, 'globalThis.maplibregl = { Map() {} };')
            : answer(404);
        }
        return answer(404);
      }
    );
    vi.stubGlobal('fetch', fetchMock);
    const loader = setup();

    const first = loader.load('maplibre');
    const second = loader.load('maplibre');
    expect(second).toBe(first);
    await expect(first).rejects.toThrow(/could not be prepared/);
    expect(calls.map(({ url, method }) => `${method} ${new URL(url).pathname}`)).toEqual([
      'GET /genui/assets/maplibre.js',
      'POST /genui/assets/maplibre/ensure',
    ]);
    expect(
      calls.every(
        ({ headers }) => new Headers(headers).get('authorization') === 'Bearer secret-token'
      )
    ).toBe(true);

    online = true;
    await expect(loader.load('maplibre')).resolves.toMatchObject({ loaded: true });
    expect(
      calls.slice(2).map(({ url, method }) => `${method} ${new URL(url).pathname}`)
    ).toEqual([
      'GET /genui/assets/maplibre.js',
      'POST /genui/assets/maplibre/ensure',
      'GET /genui/assets/maplibre.js',
    ]);
  });
});
