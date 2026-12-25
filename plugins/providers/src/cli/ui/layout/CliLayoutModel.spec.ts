/**
 * @module harness-providers/cli/ui/layout/CliLayoutModel.spec
 * @summary The tab "CLIs" drawn for real inside the tabs of the providers section, driven as a user does.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateParser, TranslateService, provideTranslateService } from '@ngx-translate/core';
import { I18nParser } from '@decaf-ts/for-angular';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { en as appEn, pt as appPt } from '../../../../../../src/ui/harness/testing/catalogs';
import pluginEn from '../../../ui/i18n/en.json';
import pluginPt from '../../../ui/i18n/pt.json';
import { DcfHarnessProvidersTabsComponent } from '../../../ui/components/tabs/tabs.component';
import { registerProvidersTab } from '../../../ui/components/tabs/tabs.registry';
import { PROVIDERS_TRANSPORT } from '../../../ui/transport/providers.transport';
import type { CliProfileView, CliUpdateRequest, CliUsage, CliView } from '../../shared/contracts';
import { DcfHarnessProvidersQuotaComponent } from '../components/quota/quota.component';
import { CLI_TRANSPORT } from '../transport/cli.transport';

/** The texts as the application shows them: those of the plugin under its own. */
const withPlugin = (app: any, plugin: typeof pluginEn) => ({
  ...app,
  harness: {
    ...app['harness'],
    ai: {
      ...app['harness'].ai,
      cli: plugin.harness.ai.cli,
      providers: { ...plugin.harness.ai.providers, ...app['harness'].ai.providers },
    },
  },
});
const en = withPlugin(appEn, pluginEn);
const pt = withPlugin(appPt, pluginPt);
const text = en['harness'].ai.cli;

const view = (more: Partial<CliView> = {}): CliView => ({
  id: 'claude',
  label: 'Claude Code',
  installed: true,
  signedIn: true,
  version: '2.1.0',
  account: 'me@example.test',
  plan: 'max',
  on: true,
  command: '',
  way: 'auto',
  isolated: true,
  timeLimit: 30,
  profile: 'terminal',
  signInCommand: 'claude auth login',
  mcpServers: [],
  environment: [],
  models: [
    { id: 'large', name: 'Large', reasoningEfforts: ['low', 'high'] },
    { id: 'small', name: 'Small' },
  ],
  ...more,
});

const quota: CliUsage = {
  status: 'ok',
  plan: 'max',
  stale: false,
  windows: [
    { kind: '5h', usedPercent: 40, remainingPercent: 60, resetsAt: '2026-12-24T10:00:00.000Z' },
    { kind: 'week', usedPercent: 10, remainingPercent: 90, resetsAt: null },
    { kind: 'week', model: 'Large', usedPercent: 5, remainingPercent: 95, resetsAt: null },
  ],
};

const terminal: CliProfileView = { id: 'terminal', name: 'terminal', signedIn: true, isDefault: true, account: 'me@example.test' };

describe('the tab of the CLIs', () => {
  let fixture: ComponentFixture<DcfHarnessProvidersTabsComponent>;
  let stored: CliView;
  let profiles: CliProfileView[];
  let cli: Record<string, ReturnType<typeof vi.fn>>;
  const cleanups: (() => void)[] = [];

  beforeEach(() => {
    stored = view();
    profiles = [terminal];
    cli = {
      list: vi.fn(async () => [stored]),
      get: vi.fn(async () => stored),
      update: vi.fn(async (_id: string, { models, mcpServers, environment, ...body }: CliUpdateRequest) => {
        stored = {
          ...stored,
          ...body,
          ...(mcpServers ? { mcpServers: mcpServers.map((server) => ({ ...server, enabled: server.enabled !== false })) } : {}),
          ...(environment
            ? { environment: environment.map(({ name, value, secret }) => ({ name, ...(secret ? {} : { value }), secret: !!secret })) }
            : {}),
          ...(models ? { models: models.map(({ id, enabled }) => ({ ...stored.models.find((model) => model.id === id)!, enabled })) } : {}),
        };
        return stored;
      }),
      fetchModels: vi.fn(async () => stored),
      usage: vi.fn(async () => quota),
      profiles: vi.fn(async () => profiles),
      createProfile: vi.fn(async (_id: string, name: string) => {
        profiles = [...profiles, { id: 'p1', name, signedIn: false, isDefault: false, signInCommand: 'login-of-p1' }];
        return profiles.at(-1);
      }),
      updateProfile: vi.fn(async () => profiles.at(-1)),
      removeProfile: vi.fn(async (_id: string, profile: string) => {
        profiles = profiles.filter(({ id }) => id !== profile);
        return {};
      }),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideTranslateService({ parser: { provide: TranslateParser, useClass: I18nParser } }),
        { provide: PROVIDERS_TRANSPORT, useValue: { list: async () => [], getDefault: async () => undefined } },
        { provide: CLI_TRANSPORT, useValue: cli },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.setTranslation('pt', pt);
    translate.use('en');
  });

  afterEach(() => {
    fixture?.destroy();
    cleanups.splice(0).forEach((clean) => clean());
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null => root().querySelector<T>(selector);
  const all = (selector: string): HTMLElement[] => [...root().querySelectorAll<HTMLElement>(selector)];
  const until = (check: () => void): Promise<void> =>
    vi.waitFor(() => {
      fixture.detectChanges();
      check();
    }, 4000);
  /** Lets the pending requests and renders of one action finish. */
  const settle = async (): Promise<void> => {
    for (let turn = 0; turn < 2; turn += 1) {
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  };
  const click = async (testId: string, scope = ''): Promise<void> => {
    const host = find(`${scope}[data-testid="${testId}"]`)!;
    (host.querySelector<HTMLElement>('button') ?? host).click();
    await settle();
  };
  /** The tabs of the section, not the ones of its lists. */
  const tabs = (): HTMLElement[] => all('ngx-decaf-tab > div > [role="tablist"] [role="tab"]');
  const field = <T extends HTMLElement = HTMLInputElement>(name: string): T => find<T>(`[data-testid="cli-tab"] form [name="${name}"]`)!;
  const type = async (element: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<void> => {
    element.value = value;
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    element.dispatchEvent(new Event('blur'));
    await settle();
  };

  const row = (id: string): HTMLButtonElement | null => find<HTMLButtonElement>(`[data-testid="cli-row-${id}"] button`);

  async function mount(): Promise<void> {
    fixture = TestBed.createComponent(DcfHarnessProvidersTabsComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  }

  /** Opens the tab and waits for the form filled with the CLI. */
  async function open(more: Partial<CliView> = {}): Promise<void> {
    stored = view(more);
    await mount();
    tabs()[1].click();
    await until(() => expect(row('claude')).not.toBeNull());
    await click('cli-row-claude');
    await until(() => expect(find('ngx-decaf-renderer[dcfHarnessProvidersCli] form [name="timeLimit"]')).not.toBeNull());
    find('ngx-decaf-renderer[dcfHarnessProvidersCli]')!.setAttribute('data-testid', 'cli-tab');
    await until(() => expect(field('timeLimit').value).toBe(String(stored.timeLimit)));
    await settle();
  }

  it('C51 adds its tab and keeps the first', async () => {
    cleanups.push(registerProvidersTab({ id: 'other', title: 'Other plugin', order: -1000 }));
    await mount();
    expect(tabs().map((tab) => tab.textContent!.trim())).toEqual([en['harness'].ai.providers.byKey, text.tab, 'Other plugin']);
    await until(() => expect(find('[data-testid="provider-empty"]')).not.toBeNull());
    expect(find('ngx-decaf-harness-providers-list')).not.toBeNull();
    expect(root().textContent).toContain(en['harness'].ai.providers.heading);
    expect(root().textContent).toContain(en['harness'].ai.providers.addProvider);
    // Nothing is asked about a CLI before its tab is opened.
    expect(cli['list']).not.toHaveBeenCalled();
    expect(find('ngx-decaf-harness-providers-quota')).toBeNull();
  });

  it('C52 draws one row for each program, closed until it is chosen', async () => {
    stored = view();
    await mount();
    tabs()[1].click();
    await until(() => expect(row('claude')).not.toBeNull());
    expect(row('claude')!.textContent).toContain('Claude Code');
    expect(row('claude')!.querySelector('[data-status]')!.getAttribute('data-status')).toBe('ready');
    expect(row('claude')!.textContent).toContain(en['harness'].ai.providers.status.ready);
    expect(row('claude')!.getAttribute('aria-expanded')).toBe('false');
    expect(find('[data-testid="cli-panel"]')).toBeNull();
    fixture.destroy();
    document.body.replaceChildren();

    await open();
    const panel = find('[data-testid="cli-tab"]')!;
    expect(row('claude')!.getAttribute('aria-expanded')).toBe('true');
    expect(find(`[id="${row('claude')!.getAttribute('aria-controls')}"]`)!.getAttribute('aria-label')).toBe('Claude Code');
    // The row names the program: no second title inside it.
    expect(panel.querySelector('[data-testid="provider-name"]')).toBeNull();
    const parts = ['[data-testid="provider-fact"]', 'form', '[data-testid="cli-quota"]', '[data-testid="provider-models"]'].map(
      (selector) => panel.querySelector(`[data-testid="cli-panel"] ${selector}`)!,
    );
    for (const [index, part] of parts.slice(1).entries())
      expect(parts[index].compareDocumentPosition(part) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const facts = all('[data-testid="cli-tab"] [data-testid="provider-fact"]').map((fact) => fact.textContent!.trim());
    expect(facts).toEqual(['Installed, version 2.1.0', 'Signed in as me@example.test', 'Plan: max']);
    // Neither a connection test nor the menu of a provider by key.
    expect(panel.querySelector('[data-testid="provider-test"]')).toBeNull();
    expect(panel.querySelector('[data-testid="provider-menu"]')).toBeNull();
    await until(() => expect(all('[data-testid="cli-quota-row"]')).toHaveLength(3));
    const rows = all('[data-testid="cli-quota-row"]').map((row) => row.textContent!.replace(/\s+/g, ' ').trim());
    expect(rows[0]).toMatch(/^5 hours ?40% used ?resets /);
    expect(rows[1]).toMatch(/^Week ?10% used$/);
    expect(rows[2]).toMatch(/^Week, Large ?5% used$/);
    const bars = all('[data-testid="cli-quota-row"] [role="progressbar"]');
    expect(bars.map((bar) => bar.getAttribute('aria-valuenow'))).toEqual(['40', '10', '5']);
    expect(bars[2].getAttribute('aria-label')).toBe('Week, Large');
  });

  it('C53 every field says what it is for', async () => {
    profiles = [terminal, { id: 'p1', name: 'Work', signedIn: false, isDefault: false }];
    await open();
    const helpOf = (catalog: typeof en) => {
      const help = catalog['harness'].ai.cli.help;
      return [help.on, help.command, help.isolated, help.way, help.mcpServers, help.environment, help.timeLimit, help.profile, help.token, help.newProfile, help.quota, help.models];
    };
    const shown = () => all('[data-testid="cli-tab"] [data-testid="settings-item-helper"]').map((help) => help.textContent!.trim());
    await until(() => expect(shown()).toEqual(helpOf(en)));
    expect(en['harness'].ai.cli.help.isolated).toContain('runs without asking');

    // Each control is named by its label and described by its help.
    for (const name of ['command', 'way', 'mcpServers', 'environment', 'timeLimit']) {
      const control = find(`[data-testid="cli-tab"] form [name="${name}"]`) ?? find('[data-testid="cli-tab"] form [role="combobox"]')!;
      const described = control.getAttribute('aria-describedby')!.split(' ');
      expect(described.some((id) => root().querySelector(`[id="${id}"]`)?.textContent!.trim())).toBe(true);
      expect(root().querySelector(`[id="${control.getAttribute('aria-labelledby')}"]`)!.textContent!.trim()).toBeTruthy();
    }

    TestBed.inject(TranslateService).use('pt');
    await until(() => expect(shown()).toEqual(helpOf(pt)));
    expect(pt['harness'].ai.cli.help.isolated).toContain('roda sem pedir aprovação');
    expect(root().textContent).not.toContain('harness.ai.');
  });

  it('C54 saves on change and offers a retry', async () => {
    await open();
    await type(field('command'), '/opt/tool');
    expect(cli['update']).toHaveBeenCalledExactlyOnceWith('claude', { command: '/opt/tool' });
    await until(() => expect(find('[data-testid="cli-tab"] [data-testid="provider-notice"]')!.textContent).toContain('Claude Code saved'));

    cli['update'].mockRejectedValueOnce(new Error('refused by the server'));
    await type(field('timeLimit'), '45');
    await until(() => expect(find('[data-testid="provider-save-error"]')!.textContent).toContain('refused by the server'));
    expect(field('timeLimit').value).toBe('45');
    await click('provider-save-retry');
    expect(cli['update']).toHaveBeenLastCalledWith('claude', { timeLimit: 45 });
    expect(find('[data-testid="provider-save-error"]')).toBeNull();

    // A list is one entry for each line; the value of a secret is not written back.
    await type(field<HTMLTextAreaElement>('mcpServers'), 'docs tool --root "a b"\n# web https://mcp.example.test/sse');
    expect(cli['update']).toHaveBeenLastCalledWith('claude', {
      mcpServers: [
        { name: 'docs', command: ['tool', '--root', 'a b'], enabled: true },
        { name: 'web', url: 'https://mcp.example.test/sse', enabled: false },
      ],
    });
    await type(field<HTMLTextAreaElement>('environment'), 'A=1\n!KEY=hidden');
    expect(cli['update']).toHaveBeenLastCalledWith('claude', {
      environment: [
        { name: 'A', value: '1', secret: false },
        { name: 'KEY', secret: true, value: 'hidden' },
      ],
    });
    await until(() => expect(field<HTMLTextAreaElement>('environment').value).toBe('A=1\n!KEY='));
    const sent = cli['update'].mock.calls.length;
    await type(field<HTMLTextAreaElement>('environment'), 'A=1\n!KEY=\nbroken');
    await type(field('timeLimit'), '1.5');
    expect(cli['update']).toHaveBeenCalledTimes(sent);
    expect(root().textContent).toContain('Line 3');
    expect(root().textContent).toContain('whole minutes');

    const isolated = find<HTMLInputElement>('[data-testid="cli-tab"] form input[type="checkbox"]')!;
    isolated.click();
    await settle();
    expect(cli['update']).toHaveBeenLastCalledWith('claude', { isolated: false });
    find<HTMLInputElement>('[data-testid="cli-tab"] [data-testid="provider-enabled"] input')!.click();
    await settle();
    expect(cli['update']).toHaveBeenLastCalledWith('claude', { on: false });
  });

  it('clears quota rows and model switches when the CLI is turned off', async () => {
    await open();
    await until(() => expect(all('[data-testid="cli-quota-row"]')).toHaveLength(3));
    expect(all('[data-testid="cli-tab"] [data-testid="provider-model-enabled"]')).toHaveLength(2);
    find<HTMLInputElement>('[data-testid="cli-tab"] [data-testid="provider-enabled"] input')!.click();
    await settle();
    expect(cli['update']).toHaveBeenLastCalledWith('claude', { on: false });
    await until(() => expect(all('[data-testid="cli-quota-row"]')).toHaveLength(0));
    expect(all('[data-testid="cli-tab"] [data-testid="provider-model-enabled"]')).toHaveLength(0);
  });

  it('C55 says what is missing and how to fix it', async () => {
    const write = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: write } });
    await open({ installed: false, signedIn: false, on: false, version: undefined, account: undefined, plan: undefined, signInCommand: undefined, models: [] });
    const command = () => find('[data-testid="cli-tab"] [data-testid="provider-command"]')!;
    const facts = () => all('[data-testid="cli-tab"] [data-testid="provider-fact"]').map((fact) => fact.textContent!.trim());
    expect(facts()).toEqual([text.notInstalled]);
    expect(command().textContent).toContain(text.installHint);
    expect(command().querySelector('code')!.textContent).toBe(text.install.claude);
    await click('provider-command-copy');
    expect(write).toHaveBeenLastCalledWith(text.install.claude);
    expect(command().querySelector('button')!.textContent).toContain(text.copied);
    expect(cli['usage']).not.toHaveBeenCalled();
    expect(find('[data-testid="cli-quota-status"]')!.textContent).toContain(text.quotaSignIn);

    // After the installation, the refresh button of the heading sees it: signed out now.
    stored = view({ signedIn: false, account: undefined, plan: undefined });
    [...all('[data-testid="cli-tab"] button')].find((button) => button.textContent!.trim() === text.refresh)!.click();
    await until(() => expect(command().querySelector('code')!.textContent).toBe('claude auth login'));
    expect(facts()).toEqual(['Installed, version 2.1.0', text.signedOut]);
    expect(command().textContent).toContain(text.signInHint);
    await click('provider-command-copy');
    expect(write).toHaveBeenLastCalledWith('claude auth login');
  });

  it('C56 the models behave as the ones by key', async () => {
    await open();
    const ids = () => all('[data-testid="cli-tab"] [data-testid="provider-model-row"]').map((row) => row.dataset['model']);
    expect(ids()).toEqual(['large', 'small']);
    expect(find('[data-model="large"] [data-testid="provider-model-levels"]')!.textContent).toContain('low, high');
    expect(find('[data-model="small"] [data-testid="provider-model-levels"]')).toBeNull();
    // The same list of rows as the ones by key, and none of them moves.
    expect(all('[data-testid="cli-tab"] ngx-decaf-harness-settings-rows [data-testid="provider-model-row"]')).toHaveLength(2);
    expect(find('[data-testid="cli-tab"] [data-handle]')).toBeNull();
    // They come from the CLI: none is added, edited, tested, deleted or made the default of the application here.
    for (const id of ['provider-models-add', 'provider-model-edit', 'provider-model-test', 'provider-model-row-delete', 'provider-model-default']) expect(find(`[data-testid="cli-tab"] [data-testid="${id}"]`)).toBeNull();

    find<HTMLInputElement>('[data-model="large"] [data-testid="provider-model-enabled"] input')!.click();
    await settle();
    expect(cli['update']).toHaveBeenLastCalledWith('claude', {
      models: [
        { id: 'large', enabled: false },
        { id: 'small', enabled: true },
      ],
    });
    stored = { ...stored, models: [...stored.models, { id: 'new', name: 'New' }] };
    await click('provider-models-fetch', '[data-testid="cli-tab"] ');
    expect(cli['fetchModels']).toHaveBeenCalledExactlyOnceWith('claude');
    expect(ids()).toEqual(['large', 'small', 'new']);
    expect(find('[data-testid="cli-tab"] [data-testid="provider-models-notice"]')!.textContent).toContain(text.fetched);
    cli['fetchModels'].mockRejectedValueOnce(new Error('no login'));
    await click('provider-models-fetch', '[data-testid="cli-tab"] ');
    expect(find('[data-testid="cli-tab"] [data-testid="provider-models-notice"]')!.textContent).toContain('no login');
  });

  it('manages the profiles from their settings rows', async () => {
    await open();
    const create = find<HTMLInputElement>('input[name="cli-new-profile"]')!;
    create.value = 'Work';
    create.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    // Enter on the button is its click alone, or the profile would be asked for twice.
    find('[data-testid="cli-profile-create"] button')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(cli['createProfile']).not.toHaveBeenCalled();
    await click('cli-profile-create');
    expect(cli['createProfile']).toHaveBeenCalledExactlyOnceWith('claude', 'Work');
    // The button is off again: the focus stays on the field.
    await until(() => expect(document.activeElement).toBe(create));
    const row = () => find('[data-testid="cli-profile-row"][data-profile="p1"]')!;
    expect(row().querySelector('code')!.textContent).toBe('login-of-p1');
    expect(row().querySelector('[data-testid="cli-profile-remove"] button')!.getAttribute('aria-label')).toBe('Remove the profile Work');
    // The login of this computer takes no token and is never removed.
    expect(find('[data-profile="terminal"] input[type="password"]')).toBeNull();
    expect(find('[data-profile="terminal"] [data-testid="cli-profile-remove"]')).toBeNull();

    const token = row().querySelector<HTMLInputElement>('input[type="password"]')!;
    token.value = 'a-token';
    token.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    await click('cli-token-save', '[data-profile="p1"] ');
    expect(cli['updateProfile']).toHaveBeenLastCalledWith('claude', 'p1', { token: 'a-token' });
    await until(() => expect(row().textContent).toContain(text.tokenSaved));

    // The library confirmation does not answer in jsdom: its answer is given here.
    const confirm = vi
      .spyOn(DcfHarnessProvidersQuotaComponent.prototype as unknown as { confirmRemoval: () => Promise<boolean> }, 'confirmRemoval')
      .mockResolvedValue(false);
    await click('cli-profile-remove', '[data-profile="p1"] ');
    expect(cli['removeProfile']).not.toHaveBeenCalled();
    confirm.mockResolvedValue(true);
    await click('cli-profile-remove', '[data-profile="p1"] ');
    await until(() => expect(row()).toBeNull());
    expect(cli['removeProfile']).toHaveBeenCalledExactlyOnceWith('claude', 'p1');
    await until(() => expect(document.activeElement).toBe(find('input[name="cli-new-profile"]')));
  });

  it('keeps one row open, saves to its own program and fills it again', async () => {
    const other = view({ id: 'other', label: 'Other CLI', command: '/opt/other' });
    cli['list'].mockImplementation(async () => [stored, other]);
    cli['get'].mockImplementation(async (id: string) => (id === 'other' ? other : stored));
    await open();
    expect(all('[data-testid="cli-panel"]')).toHaveLength(1);
    // Typed and not left: opening another row saves it to the first program.
    field('command').value = '/opt/tool';
    field('command').dispatchEvent(new Event('input', { bubbles: true }));
    await click('cli-row-other');
    expect(cli['update']).toHaveBeenCalledExactlyOnceWith('claude', { command: '/opt/tool' });
    const shown = () => find<HTMLInputElement>('[data-testid="cli-panel"] form [name="command"]')!;
    await until(() => expect(shown().value).toBe('/opt/other'));
    expect(all('[data-testid="cli-panel"]')).toHaveLength(1);
    expect(row('claude')!.getAttribute('aria-expanded')).toBe('false');

    // Closed, the refresh button still reads the programs.
    await click('cli-row-other');
    expect(find('[data-testid="cli-panel"]')).toBeNull();
    const reads = cli['list'].mock.calls.length;
    [...all('button')].find((button) => button.textContent!.trim() === text.refresh)!.click();
    await settle();
    expect(cli['list']).toHaveBeenCalledTimes(reads + 1);
    expect(find('[data-testid="cli-panel"]')).toBeNull();

    // Opened again, it shows what was saved and still saves by itself.
    await click('cli-row-claude');
    await until(() => expect(shown().value).toBe('/opt/tool'));
    await type(shown(), '/opt/next');
    expect(cli['update']).toHaveBeenLastCalledWith('claude', { command: '/opt/next' });
  });

  it('C57 reuses the parts that exist', () => {
    const folder = join(process.cwd(), '../../plugins/providers/src/cli/ui');
    const sources = readdirSync(folder, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
      .map((file) => ({ file: file.replace(/\\/g, '/'), source: readFileSync(join(folder, file), 'utf8') }));
    const imports = sources.flatMap(({ source }) =>
      [...source.matchAll(/^(?:import|export)\s+(type\s+)?([^;]*?)from\s+['"]([^'"]+)['"]/gm)].map(([, , names, from]) => ({
        from,
        names: names.replace(/[{}]/g, '').split(',').map((name) => name.trim()).filter(Boolean),
      })),
    );
    const named = (match: (from: string) => boolean) => [...new Set(imports.filter(({ from }) => match(from)).flatMap(({ names }) => names))].sort();

    // The header and models of the providers plugin.
    expect(named((from) => from.includes('/ui/components/'))).toEqual(['DcfHarnessProvidersModelsComponent', 'DcfHarnessProvidersPaneComponent']);
    // The settings item of the core plugin, with the save queue of the settings.
    expect(named((from) => from === '@decaf-ts/harness-core/ui')).toEqual(['DcfHarnessSettingsCardComponent', 'DcfHarnessSettingsEmptyComponent', 'DcfHarnessSettingsFormComponent', 'DcfHarnessSettingsItemComponent', 'DcfHarnessSettingsSaveQueueService', 'harnessSettingsRowTheme', 'withinLimit']);
    // The progress bar of the library.
    expect(named((from) => from === '@decaf-ts/for-angular')).toContain('DcfProgressComponent');
    const allowed = /^(@angular\/(core|forms)|rxjs|@ngx-translate\/core|@decaf-ts\/(for-angular|ui-decorators|decorator-validation|harness-core\/ui|harness-chat\/shared)|@angular\/common|@harness\/(agent|ui|slots)|\.\.?\/)/;
    expect(imports.map(({ from }) => from).filter((from) => !allowed.test(from))).toEqual([]);
    // The only new components: the collapsible rows and the rows of the quota.
    expect(sources.filter(({ source }) => source.includes('@Component(')).map(({ file }) => file).sort()).toEqual([
      'components/accordion/accordion.component.ts',
      'components/quota/quota.component.ts',
    ]);
  });
});
