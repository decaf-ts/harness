/**
 * @module harness-providers/cli/ui/layout/CliLayoutModel.codex.spec
 * @summary The tab "CLIs" with the row of Codex beside Claude Code: its mark, fields, texts and saves.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateParser, TranslateService, provideTranslateService } from '@ngx-translate/core';
import { I18nParser } from '@decaf-ts/for-angular';
import { en as appEn, pt as appPt } from '@harness/testing/catalogs';
import pluginEn from '../../../ui/i18n/en.json';
import pluginPt from '../../../ui/i18n/pt.json';
import { DcfHarnessProvidersTabsComponent } from '../../../ui/components/tabs/tabs.component';
import { PROVIDERS_TRANSPORT } from '../../../ui/transport/providers.transport';
import type { CliProfileView, CliUpdateRequest, CliUsage, CliView } from '../../shared/contracts';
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
const ptText = pt['harness'].ai.cli;

const claude: CliView = {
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
};

const codex: CliView = {
  id: 'codex',
  label: 'Codex',
  installed: true,
  signedIn: true,
  version: '0.180.0',
  account: 'me@example.test',
  plan: 'plus',
  on: true,
  command: '',
  way: 'auto',
  isolated: true,
  timeLimit: 30,
  profile: 'terminal',
  signInCommand: 'codex login',
  mcpServers: [],
  environment: [],
  models: [
    { id: 'gpt-6', name: 'GPT-6' },
    { id: 'gpt-6-mini', name: 'GPT-6 mini' },
  ],
};

const quota: CliUsage = {
  status: 'ok',
  plan: 'plus',
  stale: false,
  windows: [
    { kind: '5h', usedPercent: 25, remainingPercent: 75, resetsAt: '2026-12-24T10:00:00.000Z' },
    { kind: 'week', usedPercent: 40, remainingPercent: 60, resetsAt: null },
  ],
};

const terminal: CliProfileView = { id: 'terminal', name: 'terminal', signedIn: true, isDefault: true, account: 'me@example.test' };

describe('the tab of the CLIs with Codex', () => {
  let fixture: ComponentFixture<DcfHarnessProvidersTabsComponent>;
  let stored: Record<string, CliView>;
  let cli: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    stored = { claude: { ...claude }, codex: { ...codex } };
    cli = {
      list: vi.fn(async () => Object.values(stored)),
      get: vi.fn(async (id: string) => stored[id]),
      update: vi.fn(async (id: string, { models, mcpServers, environment, ...body }: CliUpdateRequest) => {
        stored[id] = {
          ...stored[id],
          ...body,
          ...(mcpServers ? { mcpServers: mcpServers.map((server) => ({ ...server, enabled: server.enabled !== false })) } : {}),
          ...(environment
            ? { environment: environment.map(({ name, value, secret }) => ({ name, ...(secret ? {} : { value }), secret: !!secret })) }
            : {}),
          ...(models ? { models: models.map(({ id: model, enabled }) => ({ ...stored[id].models.find((entry) => entry.id === model)!, enabled })) } : {}),
        };
        return stored[id];
      }),
      fetchModels: vi.fn(async (id: string) => stored[id]),
      usage: vi.fn(async () => quota),
      profiles: vi.fn(async () => [terminal, { id: 'work', name: 'work', signedIn: false, isDefault: false }]),
      createProfile: vi.fn(),
      updateProfile: vi.fn(),
      removeProfile: vi.fn(),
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
  const settle = async (): Promise<void> => {
    for (let turn = 0; turn < 2; turn += 1) {
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  };
  const click = async (testId: string): Promise<void> => {
    const host = find(`[data-testid="${testId}"]`)!;
    (host.querySelector<HTMLElement>('button') ?? host).click();
    await settle();
  };
  const tabs = (): HTMLElement[] => all('ngx-decaf-tab > div > [role="tablist"] [role="tab"]');
  const renderer = (): HTMLElement => find('ngx-decaf-renderer[dcfHarnessProvidersCli]')!;
  const field = <T extends HTMLElement = HTMLInputElement>(name: string): T =>
    renderer().querySelector<T>(`form [name="${name}"]`)!;
  const fieldNames = (): string[] =>
    [...renderer().querySelectorAll<HTMLElement>('form [name]')].map((element) => element.getAttribute('name')!);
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
    tabs()[1].click();
    await until(() => expect(row('claude')).not.toBeNull());
  }

  async function openCli(id: string): Promise<void> {
    await click(`cli-row-${id}`);
    await until(() => expect(field('timeLimit')?.value).toBe(String(stored[id].timeLimit)));
    await settle();
  }

  it('[C49] draws and saves the row of Codex', async () => {
    await mount();
    expect(row('claude')).not.toBeNull();
    expect(row('codex')).not.toBeNull();
    for (const [id, mark] of [
      ['claude', 'claude.svg'],
      ['codex', 'codex.svg'],
    ] as const) {
      expect(row(id)!.querySelector('img')!.getAttribute('src')).toContain(mark);
      expect(row(id)!.querySelector('[data-status]')!.getAttribute('data-status')).toBe('ready');
      expect(row(id)!.textContent).toContain(en['harness'].ai.providers.status.ready);
    }
    expect(row('codex')!.textContent).toContain('Codex');

    // The same fields as the row of Claude Code.
    await openCli('claude');
    const claudeFields = fieldNames();
    expect(claudeFields).toEqual(expect.arrayContaining(['command', 'isolated', 'mcpServers', 'environment', 'timeLimit']));
    expect(renderer().querySelector('form [role="combobox"]')).not.toBeNull();
    await openCli('codex');
    expect(fieldNames()).toEqual(claudeFields);
    expect(renderer().querySelector('form [role="combobox"]')).not.toBeNull();

    await type(field('timeLimit'), '45');
    expect(cli['update']).toHaveBeenCalledExactlyOnceWith('codex', { timeLimit: 45 });
    expect(cli['update']).not.toHaveBeenCalledWith('claude', expect.anything());
  });

  it('[C50] says how to install and sign in', async () => {
    const write = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: write } });
    stored['codex'] = {
      ...stored['codex'],
      installed: false,
      signedIn: false,
      on: false,
      version: undefined,
      account: undefined,
      plan: undefined,
      signInCommand: undefined,
      models: [],
    };
    await mount();
    await openCli('codex');
    const command = () => find('[data-testid="provider-command"]')!;
    await until(() => expect(command().querySelector('code')!.textContent).toBe('npm install -g @openai/codex'));
    expect(command().textContent).toContain(text.installHint);
    await click('provider-command-copy');
    expect(write).toHaveBeenLastCalledWith('npm install -g @openai/codex');
    expect(command().querySelector('button')!.textContent).toContain(text.copied);

    stored['codex'] = { ...stored['codex'], installed: true, version: '0.180.0', signInCommand: 'codex login' };
    [...all('button')].find((button) => button.textContent!.trim() === text.refresh)!.click();
    await until(() => expect(command().querySelector('code')!.textContent).toBe('codex login'));
    expect(command().textContent).toContain(text.signInHint);
    await click('provider-command-copy');
    expect(write).toHaveBeenLastCalledWith('codex login');
  });

  it('[C52] draws the help of the Isolated, MCP servers and Login token rows once, in the row', async () => {
    await mount();
    const rows = () => all('[data-testid="cli-panel"] [data-testid="settings-item"]');
    const itemOf = (label: string): HTMLElement =>
      rows().find((item) => item.querySelector('[data-testid="settings-item-label"]')!.textContent!.trim().startsWith(label))!;
    const check = (item: HTMLElement, help: string): void => {
      expect(item.querySelectorAll('[data-testid="settings-item-helper"]')).toHaveLength(1);
      expect(item.querySelector('[data-testid="settings-item-helper"]')!.textContent!.trim()).toBe(help);
      expect(item.textContent!.split(help)).toHaveLength(2);
      const control = item.querySelector('ngx-decaf-checkbox, ngx-decaf-crud-field, ngx-decaf-input')!;
      expect(control.textContent).not.toContain(help);
    };
    for (const [id, help] of [
      ['claude', en['harness'].ai.cli.help.claude],
      ['codex', en['harness'].ai.cli.help.codex],
    ] as const) {
      await openCli(id);
      await until(() => expect(itemOf(text.isolated).querySelector('[data-testid="settings-item-helper"]')!.textContent!.trim()).toBe(help.isolated));
      check(itemOf(text.isolated), help.isolated);
      check(itemOf(text.mcpServers), help.mcpServers);
      check(itemOf(text.token), help.token);
    }
  });

  it('[C51] names its own program', async () => {
    await mount();
    await openCli('codex');
    const panel = () => find('[data-testid="cli-panel"]')!;
    const helperOf = (label: string): string =>
      all('[data-testid="cli-panel"] [data-testid="settings-item"]')
        .find((item) => item.querySelector('[data-testid="settings-item-label"]')!.textContent!.trim().startsWith(label))
        ?.querySelector('[data-testid="settings-item-helper"]')?.textContent?.trim() ?? '';
    await until(() => expect(helperOf(text.isolated)).toContain('AGENTS.md'));
    expect(helperOf(text.isolated)).toContain('rules/*.rules');
    expect(helperOf(text.mcpServers)).not.toMatch(/claude/i);
    expect(helperOf(text.token)).not.toMatch(/claude/i);
    expect(panel().textContent).not.toMatch(/claude/i);

    TestBed.inject(TranslateService).use('pt');
    await until(() => expect(helperOf(ptText.isolated)).toContain('AGENTS.md'));
    expect(helperOf(ptText.isolated)).toContain('rules/*.rules');
    expect(panel().textContent).not.toMatch(/claude/i);

    TestBed.inject(TranslateService).use('en');
    await openCli('claude');
    await until(() => expect(helperOf(text.token)).toContain('claude setup-token'));
  });
});
