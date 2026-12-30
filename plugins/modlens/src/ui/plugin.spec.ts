/**
 * @module harness-modlens/ui/plugin.spec
 * @description What the modlens form sends: the fields of the model, in the types the server takes.
 */
import 'reflect-metadata';
import { SELECT_DEFAULT_VALUE } from '@decaf-ts/harness-plugin-sdk/utils';
import { ModlensPlugin } from './plugin';

describe('modlens settings section', () => {
  it('sends the default provider as empty, numbers as numbers, and neither the id nor the switch', async () => {
    const send = vi.fn(async (_url: string, init?: RequestInit) => new Response(init?.body as string));
    vi.stubGlobal('fetch', send);
    const saved = await new ModlensPlugin().saveSettings(
      { baseUrl: 'http://x' },
      { id: 'modlens', enabled: true, provider: SELECT_DEFAULT_VALUE, timeoutMs: '5', maxImageBytes: '' },
    );
    expect(send.mock.calls[0][0]).toBe('http://x/modlens/settings');
    expect(JSON.parse(send.mock.calls[0][1]!.body as string)).toEqual({ provider: '', timeoutMs: 5, maxImageBytes: '' });
    expect(saved['provider']).toBe(SELECT_DEFAULT_VALUE);
    vi.unstubAllGlobals();
  });

  it('sends a cleared provider as the default', async () => {
    const send = vi.fn(async (_url: string, init?: RequestInit) => new Response(init?.body as string));
    vi.stubGlobal('fetch', send);
    await new ModlensPlugin().saveSettings({ baseUrl: 'http://x' }, { provider: null });
    expect(JSON.parse(send.mock.calls[0][1]!.body as string)).toEqual({ provider: '' });
    vi.unstubAllGlobals();
  });
});
