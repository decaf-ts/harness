import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommandsLayoutModel } from '@decaf-ts/harness-commands/ui';
import { ProvidersLayoutModel } from '@decaf-ts/harness-providers/ui';
import { GitSettings, getGitCommitModelOptions } from '@decaf-ts/harness-git/ui';
import { DEFAULT_TERMINAL_SETTINGS, TerminalSettings } from '@decaf-ts/harness-terminal/ui';
import { WebhookSettingsForm } from '@decaf-ts/harness-webhook/ui';
import { SkillSettings } from '@decaf-ts/harness/shared';
import type { HarnessApiClient, HarnessSettingsSection } from '../../services/harness-api.client';
import { PLUGIN_SETTINGS, findPluginSettings, settingsEntries } from './plugin-settings.registry';
import { workspaceSettingsValues } from '@decaf-ts/harness-workspaces/ui';

// The browser entry pulls packages the runner cannot load; its section is not looked at here.
vi.mock('@decaf-ts/harness-browser/ui', () => ({ BrowserSettings: class {} }));

/** What the server publishes for the terminal plugin, with texts that are not those of the compiled model. */
const TERMINAL: HarnessSettingsSection = {
  pluginId: 'terminal', id: 'terminal.settings', title: 'Shells', description: 'About shells', order: 60, enabled: false,
};

describe('git settings section', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('C36 git settings save their fields', async () => {
    const entry = findPluginSettings('git')!;
    expect(entry).toMatchObject({ plugin: 'git', label: 'Git' });
    expect(entry.model).toBe(GitSettings);
    const api = {
      baseUrl: 'http://x',
      pluginStatuses: async () => [
        { id: 'git', name: '@decaf-ts/harness-git', enabled: false, config: { current: { commitModel: 'gone/m' } } },
      ],
    } as unknown as HarnessApiClient;
    const catalogue = async () => new Response('[{"id":"p","label":"P","models":["m"]}]');
    vi.stubGlobal('fetch', catalogue);
    const values = await entry.load!(api);
    expect(values).toMatchObject({ enabled: false, autoIsolate: false, commitModel: 'gone/m' });
    // The default first, and the stored model that left the list last.
    expect(getGitCommitModelOptions().map(({ value }) => value)).toEqual(['default', 'p/m', 'gone/m']);
    // The default has a value of its own, stored as it is.
    const chosen = vi.fn(async (..._args: unknown[]) => new Response('{}', { status: 201 }));
    vi.stubGlobal('fetch', chosen);
    await entry.save!(api, { ...values, commitModel: 'default' });
    expect(JSON.parse((chosen.mock.calls[0][1] as RequestInit).body as string).config.commitModel).toBe('default');
    const empty = { ...api, pluginStatuses: async () => [] } as unknown as HarnessApiClient;
    vi.stubGlobal('fetch', catalogue);
    expect(await entry.load!(empty)).toMatchObject({ commitModel: 'default' });
    const old = { ...api, pluginStatuses: async () => [{ id: 'git', config: { current: { commitModel: '' } } }] };
    expect(await entry.load!(old as unknown as HarnessApiClient)).toMatchObject({ commitModel: 'default' });
    expect(getGitCommitModelOptions().map(({ value }) => value)).toEqual(['default', 'p/m']);
    vi.stubGlobal('fetch', catalogue);
    await entry.load!(api);

    const send = vi.fn(async (..._args: unknown[]) => new Response('{}', { status: 201 }));
    vi.stubGlobal('fetch', send);
    // The configuration takes no other field: `id` and `enabled` are values of the form.
    await entry.save!(api, { ...values, redactDiff: false, updatedAt: 1, autoIsolate: true, worktreesPath: 'trees' });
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

describe('terminal settings section', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is the form of its model, and a save sends only what changed since the last answer', async () => {
    const entry = findPluginSettings('terminal', settingsEntries([TERMINAL]))!;
    expect(entry).toMatchObject({ plugin: 'terminal', label: 'Shells', title: 'Shells', description: 'About shells' });
    expect(entry.model).toBe(TerminalSettings);
    let stored: Record<string, unknown> = { ...DEFAULT_TERMINAL_SETTINGS, shell: '/bin/zsh' };
    const send = vi.fn(async (_url: string, init: RequestInit) => {
      if (init.method === 'PUT') stored = { ...stored, ...JSON.parse(init.body as string) };
      return new Response(JSON.stringify(stored));
    });
    vi.stubGlobal('fetch', send);
    const api = { baseUrl: 'http://x' } as unknown as HarnessApiClient;
    const values = await entry.load!(api);
    expect(values).toEqual({ ...DEFAULT_TERMINAL_SETTINGS, shell: '/bin/zsh' });
    const body = () => JSON.parse(send.mock.calls.at(-1)![1].body as string);

    // The form gives text for every input; zero turns the timer off.
    const changed = { ...values, fontSize: '14', questionTimeoutMs: '0', approvalTimeoutMs: '300000' };
    await entry.save!(api, changed);
    expect(send.mock.calls.at(-1)).toMatchObject(['http://x/terminal/settings', { method: 'PUT' }]);
    expect(body()).toEqual({ fontSize: 14, questionTimeoutMs: 0 });
    await entry.save!(api, { ...changed, shell: '' });
    expect(body()).toEqual({ shell: '' });

    vi.stubGlobal('fetch', async () => new Response('{"message":"fontSize refused"}', { status: 400 }));
    await expect(entry.save!(api, { ...changed, fontSize: 99 })).rejects.toThrow('fontSize refused');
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

describe('workspace settings block', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks the providers plugin for the models, and stores the default with no preferences given', async () => {
    const block = findPluginSettings('general')!.tabs![0].blocks![0];
    const answers: Record<string, string> = {
      'GET http://x/ai/providers': '[{"id":"p","label":"P","models":["m"]}]',
      'GET http://x/providers/default': '{"provider":"p","model":"m","updatedAt":1}',
      'PUT http://x/providers/default': '{"provider":"p","model":"m","updatedAt":2}',
    };
    const send = vi.fn(async (url: string, init: RequestInit) => new Response(answers[`${init.method} ${url}`]));
    vi.stubGlobal('fetch', send);
    const api = {
      baseUrl: 'http://x',
      workspaceSettings: async () => workspaceSettingsValues(),
      saveWorkspaceSettings: vi.fn(async () => workspaceSettingsValues()),
      openWithApps: async () => ({ apps: [] }),
    } as unknown as HarnessApiClient;
    const values = await block.load!(api);
    expect(values['defaultModel']).toBeTruthy();
    await block.save!(api, values);
    const [url, init] = send.mock.calls.at(-1)!;
    expect([init.method, url, init.body]).toEqual(['PUT', 'http://x/providers/default', '{"provider":"p","model":"m"}']);
  });
});

describe('providers settings section', () => {
  it('is the layout of its plugin, which reads no settings route and saves nothing', async () => {
    const entry = findPluginSettings('providers')!;
    expect(entry).toMatchObject({ plugin: 'providers', label: 'settings.menu.providers' });
    expect(entry.model).toBeUndefined();
    expect(entry.save).toBeUndefined();
    const values = await entry.load!({} as never);
    expect(values['model']).toBeInstanceOf(ProvidersLayoutModel);
  });
});

describe('commands settings section', () => {
  it('is registered once, by its plugin, at the address it had', async () => {
    const entries = settingsEntries([]).filter(({ key }) => key === 'commands');
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ plugin: 'commands', label: 'settings.menu.commands' });
    expect((await entries[0].load!({} as never))['model']).toBeInstanceOf(CommandsLayoutModel);
  });
});

describe('settings menu', () => {
  it('lists a plugin with a settings model only when the catalogue does', () => {
    expect(findPluginSettings('terminal', settingsEntries([]))).toBeUndefined();
    // Unknown to the application, drawn as a layout, or still written by hand: no second or broken entry.
    const others = ['unknown', 'providers', 'workflow'].map((pluginId) => ({ ...TERMINAL, pluginId }));
    expect(settingsEntries(others)).toEqual(PLUGIN_SETTINGS);
  });

  it('keeps each plugin section in its place', () => {
    expect(settingsEntries([TERMINAL]).map(({ key }) => key)).toEqual([
      'general', 'hooks', 'webhooks', 'skills', 'commands', 'providers', 'browser', 'genui', 'memory',
      'modlens', 'git', 'terminal', 'workflow',
    ]);
  });
});
