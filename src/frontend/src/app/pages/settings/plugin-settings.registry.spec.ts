import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommandsLayoutModel } from '@decaf-ts/harness-commands/ui';
import { ProvidersTabsLayoutModel } from '@decaf-ts/harness-providers/ui';
import { AgentsTabsLayoutModel } from '@decaf-ts/harness-agents/ui';
import { BoardLayoutModel } from '@decaf-ts/harness-board/ui';
import { GitSettings } from '@decaf-ts/harness-git/ui';
import { DEFAULT_TERMINAL_SETTINGS, TerminalSettings } from '@decaf-ts/harness-terminal/ui';
import { WebhookSettingsForm } from '@decaf-ts/harness-webhook/ui';
import type { HarnessApiClient, HarnessSettingsSection } from '../../services/harness-api.client';
import { PLUGIN_SETTINGS, findPluginSettings, settingsEntries } from './plugin-settings.registry';
import { workspaceSettingsValues } from '@decaf-ts/harness-workspaces/ui';
import { ARCHIVED_SETTINGS_FIELDS } from '../../../../../../plugins/workspaces/src/ui/helpers/settings-section';
import { getEditorOptions, setEditorOptions } from '../../../../../../plugins/workspaces/src/shared/models/WorkspaceSettings';
import { generalSettingsValues } from '@decaf-ts/harness-core/ui';
import { HARNESS_PLUGINS } from '../../plugins/plugins.generated';

/** What the server publishes for the terminal plugin, with texts that are not those of the compiled model. */
const TERMINAL: HarnessSettingsSection = {
  pluginId: 'terminal', id: 'terminal.settings', title: 'Shells', description: 'About shells', order: 60, enabled: false,
};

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
    expect(values).toEqual({ ...DEFAULT_TERMINAL_SETTINGS, shell: '/bin/zsh', fontFamily: 'default' });
    const body = () => JSON.parse(send.mock.calls.at(-1)![1].body as string);

    // The form gives text for every input; zero turns the timer off.
    const changed = { ...values, fontSize: '14', approvalTimeoutMs: '0' };
    await entry.save!(api, changed);
    expect(send.mock.calls.at(-1)).toMatchObject(['http://x/terminal/settings', { method: 'PUT' }]);
    expect(body()).toEqual({ fontSize: 14, approvalTimeoutMs: 0 });
    await entry.save!(api, { ...changed, shell: '' });
    expect(body()).toEqual({ shell: '' });

    vi.stubGlobal('fetch', async () => new Response('{"message":"fontSize refused"}', { status: 400 }));
    await expect(entry.save!(api, { ...changed, fontSize: 99 })).rejects.toThrow('fontSize refused');
  });
});

describe('webhooks settings section', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('maps the ingress switch to `enabled` and never sends the rules', async () => {
    const git = { ...TERMINAL, pluginId: 'git', id: 'git.settings', title: 'Git', order: 10 };
    const page = findPluginSettings('git', settingsEntries([git]))!;
    expect(page.tabs?.map(({ key, plugin }) => [key, plugin])).toEqual([['git', 'git'], ['webhooks', 'webhook']]);
    const entry = page.tabs![1];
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

describe('general settings command environment filter', () => {
  it('edits the list as comma-separated text and sends the list', async () => {
    const entry = findPluginSettings('general')!.tabs![0];
    const stored = { ...generalSettingsValues(), commandEnvFilter: ['KEY', 'CUSTOM'] };
    const saveGeneral = vi.fn(async (patch: Record<string, unknown>) => Object.assign(stored, patch));
    const values = await entry.load!({ generalSettings: async () => stored } as never);
    expect(values['commandEnvFilter']).toBe('KEY, CUSTOM');
    await entry.save!(
      {} as never,
      { ...values, commandEnvFilter: 'KEY, OTHER' },
      { saveGeneral } as never,
      ['commandEnvFilter']
    );
    expect(saveGeneral).toHaveBeenCalledWith({ commandEnvFilter: ['KEY', 'OTHER'] });
  });
});

describe('workspace settings block', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks the providers plugin for the models, and stores the default with no preferences given', async () => {
    const block = findPluginSettings('general')!.tabs![0].blocks!.find(({ key }) => key === 'workspace')!;
    const answers: Record<string, string> = {
      'GET http://x/ai/providers': '[{"id":"p","label":"P","models":["m"]}]',
      'GET http://x/providers/default': '{"provider":"p","model":"m","updatedAt":1}',
      'PUT http://x/providers/default': '{"provider":"p","model":"m","updatedAt":2}',
      'GET http://x/open-in-app/apps': '{"apps":[]}',
    };
    const send = vi.fn(async (url: string, init: RequestInit) => new Response(answers[`${init.method} ${url}`]));
    vi.stubGlobal('fetch', send);
    const api = {
      baseUrl: 'http://x',
      workspaceSettings: async () => workspaceSettingsValues(),
      saveWorkspaceSettings: vi.fn(async () => workspaceSettingsValues()),
    } as unknown as HarnessApiClient;
    const values = await block.load!(api);
    expect(values['defaultModel']).toBeTruthy();
    await block.save!(api, values);
    const [url, init] = send.mock.calls.at(-1)!;
    expect([init.method, url, init.body]).toEqual(['PUT', 'http://x/providers/default', '{"provider":"p","model":"m"}']);
  });

  it('neither draws nor saves what Archived conversations keeps, and every field has one screen', async () => {
    const block = findPluginSettings('general')!.tabs![0].blocks!.find(({ key }) => key === 'workspace')!;
    const saveWorkspace = vi.fn(async () => undefined);
    // Opened before the switch was turned on in the other screen.
    await block.save!({} as never, { ...workspaceSettingsValues(), deleteConversations: false }, { saveWorkspace } as never);
    expect(Object.keys(saveWorkspace.mock.calls[0][0 as never])).toEqual([
      'defaultEditor', 'sidebarCollapse', 'sidebarActions', 'workFolder', 'turnRailThreshold',
    ]);
    const drawn = [...block.fields!, ...ARCHIVED_SETTINGS_FIELDS];
    const model = new (block.model!)() as unknown as Record<string, unknown>;
    const stored = Object.keys(model).filter((field) => !['id', 'updatedAt'].includes(field) && !field.startsWith('approvalPin'));
    expect([...drawn].sort()).toEqual(stored.sort());
  });

  it('offers the editors of this computer', async () => {
    setEditorOptions([]);
    (globalThis as Record<string, unknown>)['HARNESS_API_TOKEN'] = 'tok';
    const block = findPluginSettings('general')!.tabs![0].blocks!.find(({ key }) => key === 'workspace')!;
    const send = vi.fn(async (url: string, _init: RequestInit) => {
      if (url.endsWith('/open-in-app/apps')) {
        return new Response(JSON.stringify({
          apps: [
            { id: 'code.desktop', name: 'Visual Studio Code', kind: 'editor', icon: null },
            { id: 'files.desktop', name: 'Files', kind: 'file-manager', icon: null },
          ],
        }));
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', send);
    const api = {
      baseUrl: 'http://x',
      workspaceSettings: async () => workspaceSettingsValues(),
      saveWorkspaceSettings: vi.fn(async () => workspaceSettingsValues()),
    } as unknown as HarnessApiClient;
    await block.load!(api);
    expect(getEditorOptions()).toEqual([{ value: 'code.desktop', text: 'Visual Studio Code' }]);
    const call = send.mock.calls.find(([url]) => String(url).endsWith('/open-in-app/apps'))!;
    expect(call[0]).toBe('http://x/open-in-app/apps');
    expect((call[1].headers as Record<string, string>)['authorization']).toBe('Bearer tok');
    delete (globalThis as Record<string, unknown>)['HARNESS_API_TOKEN'];
  });

  it('offers no editor while the plugin is off', async () => {
    setEditorOptions([{ value: 'gone.desktop', text: 'Gone' }]);
    const block = findPluginSettings('general')!.tabs![0].blocks!.find(({ key }) => key === 'workspace')!;
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      new Response('{}', { status: String(url).endsWith('/open-in-app/apps') ? 404 : 200 })));
    const api = {
      baseUrl: 'http://x',
      workspaceSettings: async () => workspaceSettingsValues(),
      saveWorkspaceSettings: vi.fn(async () => workspaceSettingsValues()),
    } as unknown as HarnessApiClient;
    await expect(block.load!(api)).resolves.toMatchObject({ defaultEditor: '' });
    expect(getEditorOptions()).toEqual([]);
  });
});

describe('providers settings section', () => {
  it('is the layout of its plugin, which reads no settings route and saves nothing', async () => {
    const entry = findPluginSettings('providers')!;
    expect(entry).toMatchObject({ plugin: 'providers', label: 'settings.menu.providers' });
    expect(entry.model).toBeUndefined();
    expect(entry.save).toBeUndefined();
    const values = await entry.load!({} as never);
    expect(values['model']).toBeInstanceOf(ProvidersTabsLayoutModel);
  });
});

describe('agents settings section', () => {
  it('is the layout of its plugin, which reads no settings route and saves nothing', async () => {
    const entry = findPluginSettings('agents')!;
    expect(entry).toMatchObject({ plugin: 'agents', label: 'settings.menu.agents' });
    expect(entry.model).toBeUndefined();
    expect(entry.save).toBeUndefined();
    const values = await entry.load!({} as never);
    expect(values['model']).toBeInstanceOf(AgentsTabsLayoutModel);
  });
});

describe('board settings section', () => {
  it('the board sections show only the switch while the plugin is off', async () => {
    const entry = findPluginSettings('board')!;
    expect(entry).toMatchObject({
      plugin: 'board',
      label: 'harness.board.settings.menu',
      group: 'agents',
      order: 30,
    });
    expect(entry.model).toBeUndefined();
    expect(entry.save).toBeUndefined();
    const values = await entry.load!({} as never);
    expect(values['model']).toBeInstanceOf(BoardLayoutModel);
    // Not drawn while off: the settings page leaves its switch and the about text.
    expect((BoardLayoutModel as unknown as { drawnWhileOff?: boolean }).drawnWhileOff).toBeUndefined();
    // A server section of the same plugin adds nothing beside the layout.
    const section = { ...TERMINAL, pluginId: 'board', id: 'board.settings', title: 'Board', order: 30 };
    expect(settingsEntries([section]).filter(({ key }) => key === 'board' || key === 'board.settings')).toHaveLength(1);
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

describe('workflow settings section', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads the cadence as three fields and saves it nested, with a blank budget cleared', async () => {
    const workflow = { ...TERMINAL, pluginId: 'workflow', id: 'workflow.preferences', title: 'Workflow', order: 100 };
    const entry = findPluginSettings('workflow', settingsEntries([workflow]))!;
    const stored = { potetoDefault: true, restrictSubagentModels: false, budget: '5', updatedAt: 1,
      checkpoint: { contextPercent: 40, triggerTurns: 5, repeatTurns: 2 } };
    const send = vi.fn(async (..._args: unknown[]) => new Response(JSON.stringify(stored)));
    vi.stubGlobal('fetch', send);
    const api = { baseUrl: 'http://x' } as unknown as HarnessApiClient;
    const values = await entry.load!(api);
    expect(values).toMatchObject({ budget: '5', checkpointContextPercent: 40, checkpointTriggerTurns: 5, checkpointRepeatTurns: 2 });

    await entry.save!(api, { ...values, budget: '  ', checkpointTriggerTurns: '7' });
    const [url, init] = send.mock.calls[1] as [string, RequestInit];
    expect([url, init.method]).toEqual(['http://x/workflow/settings', 'PUT']);
    expect(JSON.parse(init.body as string)).toEqual({ potetoDefault: true, budget: null, restrictSubagentModels: false,
      checkpoint: { contextPercent: 40, triggerTurns: 7, repeatTurns: 2 } });
  });
});

describe('settings menu', () => {
  it('lists a plugin with a settings model only when the catalogue does', () => {
    expect(findPluginSettings('terminal', settingsEntries([]))).toBeUndefined();
    // Unknown to the application, drawn as a layout, or still written by hand: no second or broken entry.
    const others = ['unknown', 'providers', 'hooks'].map((pluginId) => ({ ...TERMINAL, pluginId }));
    expect(settingsEntries(others)).toEqual(settingsEntries([]));
  });

  it('adds no section for the plugins that only brought screens in', () => {
    const screenOnly = ['evals', 'runners', 'session-auto-resume', 'studio.workflows'];
    const plugins = HARNESS_PLUGINS.filter(({ id }) => screenOnly.includes(id));
    expect(plugins.map(({ id }) => id)).toEqual(screenOnly);
    expect(plugins.filter(({ settings, layout, panels, providers }) =>
      Boolean(settings) || Boolean(layout) || panels.length > 0 || providers.length > 0)).toEqual([]);
    const entries = settingsEntries([]);
    expect(entries.filter(({ plugin }) => plugin && screenOnly.includes(plugin)).map(({ key }) => key)).toEqual([]);
    // A plugin with no settings model or layout shows no section, even if the catalogue names it.
    const listed = screenOnly.map((pluginId) => ({ ...TERMINAL, pluginId, id: `${pluginId}.settings`, title: pluginId }));
    expect(settingsEntries(listed)).toEqual(entries);
  });

  it('keeps each plugin section in its group and order', () => {
    const browser = { ...TERMINAL, pluginId: 'browser', id: 'browser.settings', title: 'Browser', order: 10 };
    const git = { ...TERMINAL, pluginId: 'git', id: 'git.settings', title: 'Git', order: 30 };
    const [genui, memory, modlens] = ['genui', 'memory', 'modlens'].map((pluginId) => {
      const order: Record<string, number> = { genui: 40, memory: 60, modlens: 80 };
      return { ...TERMINAL, pluginId, id: `${pluginId}.settings`, order: order[pluginId] };
    });
    const workflow = { ...TERMINAL, pluginId: 'workflow', id: 'workflow.preferences', title: 'Workflow', order: 70 };
    const terminal = { ...TERMINAL, order: 20 };
    const entries = settingsEntries([browser, genui, memory, modlens, git, terminal, workflow]);
    expect(entries.find(({ key }) => key === 'git')).toMatchObject({ plugin: 'git', label: 'Git', model: GitSettings, group: 'tools' });
    expect(entries.map(({ key }) => key)).toEqual([
      'general', 'shortcuts', 'voice', 'remote',
      'providers', 'agents', 'board', 'skills', 'board-sources', 'commands', 'hooks', 'checks', 'memory', 'workflow', 'modlens',
      'browser', 'terminal', 'git', 'genui',
      'usage', 'projects', 'worktrees', 'archived',
    ]);
  });

  it('puts each section in the group of its plugin and a section with no plugin in tools', () => {
    const git = { ...TERMINAL, pluginId: 'git', id: 'git.settings', title: 'Git', order: 30 };
    const entries = settingsEntries([git]);
    expect(entries.find(({ key }) => key === 'general')?.group).toBe('basics');
    expect(entries.find(({ key }) => key === 'providers')?.group).toBe('agents');
    expect(entries.find(({ key }) => key === 'git')?.group).toBe('tools');
    expect(entries.find(({ key }) => key === 'voice')?.group).toBe('basics');
    expect(entries.find(({ key }) => key === 'usage')).toMatchObject({ plugin: 'usage', group: 'data', order: 10 });
  });
});
