import { afterEach, describe, expect, it, vi } from 'vitest';
import { GitSettings, getGitCommitModelOptions } from '@decaf-ts/harness-git/ui';
import { WebhookSettingsForm } from '@decaf-ts/harness-webhook/ui';
import { SkillSettings } from '@decaf-ts/harness/shared';
import type { HarnessApiClient } from '../../services/harness-api.client';
import { findPluginSettings } from './plugin-settings.registry';

// The browser entry pulls packages the runner cannot load; its section is not looked at here.
vi.mock('@decaf-ts/harness-browser/ui', () => ({ BrowserSettings: class {} }));

describe('git settings section', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('C36 git settings save their fields', async () => {
    const entry = findPluginSettings('git')!;
    expect(entry.model).toBe(GitSettings);
    const api = {
      baseUrl: 'http://x',
      pluginStatuses: async () => [
        { id: 'git', name: '@decaf-ts/harness-git', enabled: false, config: { current: { commitModel: 'gone/m' } } },
      ],
      aiProviders: async () => [{ id: 'p', label: 'P', models: ['m'] }],
    } as unknown as HarnessApiClient;
    const values = await entry.load!(api);
    expect(values).toMatchObject({ enabled: false, autoIsolate: false, commitModel: 'gone/m' });
    // The default first, and the stored model that left the list last.
    expect(getGitCommitModelOptions().map(({ value }) => value)).toEqual(['default', 'p/m', 'gone/m']);
    // An empty value leaves the select blank: the default has a value of its own, stored as ''.
    const chosen = vi.fn(async (..._args: unknown[]) => new Response('{}', { status: 201 }));
    vi.stubGlobal('fetch', chosen);
    await entry.save!(api, { ...values, commitModel: 'default' });
    expect(JSON.parse((chosen.mock.calls[0][1] as RequestInit).body as string).config.commitModel).toBe('');
    const empty = { ...api, pluginStatuses: async () => [] } as unknown as HarnessApiClient;
    expect(await entry.load!(empty)).toMatchObject({ commitModel: 'default' });
    await entry.load!(api);

    const send = vi.fn(async (..._args: unknown[]) => new Response('{}', { status: 201 }));
    vi.stubGlobal('fetch', send);
    await entry.save!(api, { ...values, autoIsolate: true, worktreesPath: 'trees' });
    expect(send.mock.calls[0][0]).toBe('http://x/plugins/git/config');
    expect(JSON.parse((send.mock.calls[0][1] as RequestInit).body as string).config).toEqual({
      autoIsolate: true,
      autoBaseline: 'current',
      worktreesPath: 'trees',
      agentTool: false,
      commitAiEnabled: true,
      commitModel: 'gone/m',
    });

    // A folder the server refuses reaches it as typed, never replaced by the default.
    await entry.save!(api, { ...values, worktreesPath: '../x' });
    expect(JSON.parse((send.mock.calls[1][1] as RequestInit).body as string).config.worktreesPath).toBe('../x');

    vi.stubGlobal('fetch', async () => new Response('{"message":"refused"}', { status: 400 }));
    await expect(entry.save!(api, values)).rejects.toThrow('refused');
    // The plugin routes give the reason as `error`.
    vi.stubGlobal('fetch', async () => new Response('{"error":"bad folder"}', { status: 400 }));
    await expect(entry.save!(api, values)).rejects.toThrow('bad folder');
  });
});

describe('skills settings section', () => {
  it('saves the form fields and keeps the switched-off names', async () => {
    const entry = findPluginSettings('skills')!;
    expect(entry.model).toBe(SkillSettings);
    const stored = { catalogDescriptionMaxLength: 500, excludedSkills: ['beta'], customRoots: ['/a', '/b'], watch: true };
    const saveSkillPreferences = vi.fn(async () => undefined);
    const api = { skillPreferences: async () => stored, saveSkillPreferences } as unknown as HarnessApiClient;
    const values = await entry.load!(api);
    expect(values).toEqual({ catalogDescriptionMaxLength: 500, customRoots: '/a, /b', watch: true });

    await entry.save!(api, { ...values, catalogDescriptionMaxLength: '900', customRoots: '/x, /y,', watch: false });
    expect(saveSkillPreferences).toHaveBeenCalledWith({
      catalogDescriptionMaxLength: 900,
      excludedSkills: ['beta'],
      customRoots: ['/x', '/y'],
      watch: false,
    });
  });
});

describe('webhooks settings section', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('maps the ingress switch to `enabled` and never sends the rules', async () => {
    const entry = findPluginSettings('webhooks')!;
    expect(entry.model).toBe(WebhookSettingsForm);
    const settings = { enabled: false, source: 'primary', path: '/webhooks/github/primary', secretEnv: 'HOOK', maxBodyBytes: 2048 };
    const send = vi.fn(async (..._args: unknown[]) => new Response(JSON.stringify({ settings, rules: ['r1', 'r2'] })));
    vi.stubGlobal('fetch', send);
    const api = { baseUrl: 'http://x' } as unknown as HarnessApiClient;
    const values = await entry.load!(api);
    expect(values).toMatchObject({ ingress: false, source: 'primary', rules: 'r1, r2' });
    // The name `enabled` belongs to the switch of the plugin.
    expect(values).not.toHaveProperty('enabled');

    await entry.save!(api, { ...values, ingress: true, maxBodyBytes: '4096' });
    expect(send.mock.calls[1][0]).toBe('http://x/webhooks/settings');
    expect(JSON.parse((send.mock.calls[1][1] as RequestInit).body as string)).toEqual({
      ...settings,
      enabled: true,
      maxBodyBytes: 4096,
    });
  });
});
