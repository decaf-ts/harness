import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router, type Event } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { DcfHarnessNoticesService } from '@decaf-ts/harness-core/ui/shell';
import { HarnessApiClient } from '../../services/harness-api.client';
import { MenuService } from '../../services/menu.service';
import { PageService } from '../../services/page.service';
import { PLUGIN_SETTINGS } from '../../pages/settings/plugin-settings.registry';
import type { PluginSettingsEntry } from '../../pages/settings/plugin-settings.registry';
import { SETTINGS_REQUEST_LIMIT_MS, SettingsMenuService } from './settings-menu.component';

describe('SettingsMenuService on the bare settings route', () => {
  let saved: PluginSettingsEntry[] = [];

  beforeEach(() => {
    saved = (PLUGIN_SETTINGS as PluginSettingsEntry[]).splice(0);
    vi.stubGlobal('fetch', async () => new Response('{}'));
  });

  afterEach(() => {
    (PLUGIN_SETTINGS as PluginSettingsEntry[]).splice(0, PLUGIN_SETTINGS.length, ...saved);
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
  });

  it('waits for the menu entries before opening the first one', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const sections = signal<readonly unknown[]>([]);
    const notices = {
      settingsSections: sections.asReadonly(),
      readSettingsSections: vi.fn(async () => {
        await gate;
        sections.set([{ pluginId: 'workflow', id: 'workflow.preferences', title: 'Workflow', order: 1 }]);
      }),
      pluginStatuses: vi.fn(async () => []),
      statuses: signal([]).asReadonly(),
    };
    const router = {
      url: '/settings',
      events: new Subject<Event>(),
      navigateByUrl: vi.fn(async () => true),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: MenuService, useValue: { set: vi.fn(), setTop: vi.fn(), clear: vi.fn() } },
        { provide: TranslateService, useValue: { instant: (key: string) => key, onLangChange: new Subject() } },
        { provide: HarnessApiClient, useValue: { baseUrl: 'http://harness.test' } },
        { provide: DcfHarnessNoticesService, useValue: notices },
      ],
    });
    const pages = TestBed.inject(PageService);
    TestBed.inject(SettingsMenuService);
    await Promise.resolve();
    expect(notices.readSettingsSections).toHaveBeenCalledTimes(1);
    expect(pages.select('settings', 'section')()).toBeUndefined();
    release();
    await vi.waitFor(() => expect(pages.select('settings', 'section')()).toBe('workflow'));
  });
});

describe('SettingsMenuService retry', () => {
  let saved: PluginSettingsEntry[] = [];

  beforeEach(() => {
    saved = (PLUGIN_SETTINGS as PluginSettingsEntry[]).splice(0);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    (PLUGIN_SETTINGS as PluginSettingsEntry[]).splice(0, PLUGIN_SETTINGS.length, ...saved);
    TestBed.resetTestingModule();
  });

  function configure(notices: Record<string, unknown>, router: Record<string, unknown>): void {
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: MenuService, useValue: { set: vi.fn(), setTop: vi.fn(), clear: vi.fn() } },
        { provide: TranslateService, useValue: { instant: (key: string) => key, onLangChange: new Subject() } },
        { provide: HarnessApiClient, useValue: { baseUrl: 'http://harness.test' } },
        { provide: DcfHarnessNoticesService, useValue: notices },
      ],
    });
  }

  it('ends the menu read behind Retry within the limit, so the screen does not stay loading', async () => {
    const sections = signal<readonly unknown[]>([]);
    const readSettingsSections = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockReturnValueOnce(new Promise(() => undefined));
    configure(
      {
        settingsSections: sections.asReadonly(),
        readSettingsSections,
        pluginStatuses: vi.fn(async () => []),
        statuses: signal([]).asReadonly(),
      },
      { url: '/settings', events: new Subject<Event>(), navigateByUrl: vi.fn(async () => true) }
    );
    const pages = TestBed.inject(PageService);
    TestBed.inject(SettingsMenuService);
    await vi.advanceTimersByTimeAsync(0);
    expect(pages.select('settings', 'state')()).toBe('error');
    const retry = pages.select<() => Promise<void>>('settings', 'retry')();
    void retry!();
    await vi.advanceTimersByTimeAsync(SETTINGS_REQUEST_LIMIT_MS + 10);
    expect(pages.select('settings', 'state')()).toBe('error');
    expect(pages.select('settings', 'error')()).toBe('settings.failure.offline');
  });

  it('ends a section read behind Retry within the limit', async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockReturnValueOnce(new Promise(() => undefined));
    (PLUGIN_SETTINGS as PluginSettingsEntry[]).push({ key: 'demo', label: 'Demo', load } as PluginSettingsEntry);
    configure(
      {
        settingsSections: signal([]).asReadonly(),
        readSettingsSections: vi.fn(async () => undefined),
        pluginStatuses: vi.fn(async () => []),
        statuses: signal([]).asReadonly(),
      },
      { url: '/settings/demo', events: new Subject<Event>(), navigateByUrl: vi.fn(async () => true) }
    );
    const pages = TestBed.inject(PageService);
    TestBed.inject(SettingsMenuService);
    await vi.advanceTimersByTimeAsync(0);
    expect(pages.select('settings', 'state')()).toBe('error');
    const retry = pages.select<() => Promise<void>>('settings', 'retry')();
    void retry!();
    await vi.advanceTimersByTimeAsync(SETTINGS_REQUEST_LIMIT_MS + 10);
    expect(pages.select('settings', 'state')()).toBe('error');
    expect(pages.select('settings', 'error')()).toBe('settings.failure.offline');
  });
});

describe('SettingsMenuService search', () => {
  let saved: PluginSettingsEntry[] = [];

  beforeEach(() => {
    saved = (PLUGIN_SETTINGS as PluginSettingsEntry[]).splice(0);
    vi.stubGlobal('fetch', async () => new Response('{}'));
  });

  afterEach(() => {
    (PLUGIN_SETTINGS as PluginSettingsEntry[]).splice(0, PLUGIN_SETTINGS.length, ...saved);
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
  });

  it('filters the sections ignoring case and accents, and drops the text when the page is left', () => {
    (PLUGIN_SETTINGS as PluginSettingsEntry[]).push(
      { key: 'alpha', label: 'Configurações' } as PluginSettingsEntry,
      { key: 'git', label: 'Git' } as PluginSettingsEntry
    );
    const router = { url: '/settings/git', events: new Subject<Event>(), navigateByUrl: vi.fn() };
    const menu = { set: vi.fn(), setTop: vi.fn(), clear: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: MenuService, useValue: menu },
        { provide: HarnessApiClient, useValue: { baseUrl: 'http://harness.test' } },
        { provide: TranslateService, useValue: { instant: (key: string) => key, onLangChange: new Subject() } },
        {
          provide: DcfHarnessNoticesService,
          useValue: { settingsSections: signal([]), pluginStatuses: vi.fn(async () => []), statuses: signal([]) },
        },
      ],
    });
    const service = TestBed.inject(SettingsMenuService);
    const items = (): { label: string; separator?: boolean; url?: string }[] => menu.set.mock.lastCall![0];
    const shown = (): string[] => items().filter((item) => !item.separator).map((item) => item.label);
    TestBed.tick();
    expect(shown()).toEqual(['Configurações', 'Git']);
    expect(items().filter((item) => item.separator)).toEqual([{ label: 'settings.groups.tools', separator: true }]);

    service.query.set('CONFIGURACOES');
    TestBed.tick();
    expect(shown()).toEqual(['Configurações']);
    expect(items().filter((item) => item.separator)).toEqual([{ label: 'settings.groups.tools', separator: true }]);
    expect(service.nothingFound()).toBe(false);

    service.query.set('zzz');
    TestBed.tick();
    expect(items()).toEqual([]);
    expect(service.nothingFound()).toBe(true);
    expect(router.navigateByUrl).not.toHaveBeenCalled();

    router.url = '/home';
    router.events.next(new NavigationEnd(1, '/home', '/home'));
    expect(service.query()).toBe('');
    expect(menu.setTop).toHaveBeenLastCalledWith(null);
  });
});

describe('SettingsMenuService groups', () => {
  let saved: PluginSettingsEntry[] = [];

  beforeEach(() => {
    saved = (PLUGIN_SETTINGS as PluginSettingsEntry[]).splice(0);
    vi.stubGlobal('fetch', async () => new Response('{}'));
  });

  afterEach(() => {
    (PLUGIN_SETTINGS as PluginSettingsEntry[]).splice(0, PLUGIN_SETTINGS.length, ...saved);
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
  });

  function configure(url: string): { menu: { set: ReturnType<typeof vi.fn> }; router: { url: string; events: Subject<Event>; navigateByUrl: ReturnType<typeof vi.fn> } } {
    const router = { url, events: new Subject<Event>(), navigateByUrl: vi.fn(async () => true) };
    const menu = { set: vi.fn(), setTop: vi.fn(), clear: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: MenuService, useValue: menu },
        { provide: HarnessApiClient, useValue: { baseUrl: 'http://harness.test' } },
        { provide: TranslateService, useValue: { instant: (key: string) => key, onLangChange: new Subject() } },
        {
          provide: DcfHarnessNoticesService,
          useValue: { settingsSections: signal([]), readSettingsSections: vi.fn(async () => undefined), pluginStatuses: vi.fn(async () => []), statuses: signal([]).asReadonly() },
        },
      ],
    });
    return { menu, router };
  }

  it('a heading for each group with sections', async () => {
    (PLUGIN_SETTINGS as PluginSettingsEntry[]).push(
      { key: 'providers', label: 'Providers', group: 'agents' } as PluginSettingsEntry,
      { key: 'browser', label: 'Browser', group: 'tools' } as PluginSettingsEntry,
      { key: 'terminal', label: 'Terminal', group: 'tools' } as PluginSettingsEntry
    );
    const { menu } = configure('/settings/browser');
    TestBed.inject(SettingsMenuService);
    await vi.waitFor(() => expect(menu.set).toHaveBeenCalled());
    const items = menu.set.mock.lastCall![0] as { label: string; separator?: boolean; url?: string }[];
    expect(items.map(({ label, separator }) => [label, !!separator])).toEqual([
      ['settings.groups.agents', true],
      ['Providers', false],
      ['settings.groups.tools', true],
      ['Browser', false],
      ['Terminal', false],
    ]);
    expect(items.filter((item) => item.separator).every((item) => !item.url)).toBe(true);
  });

  it('the search keeps only the groups with results', async () => {
    (PLUGIN_SETTINGS as PluginSettingsEntry[]).push(
      { key: 'providers', label: 'Providers', group: 'agents' } as PluginSettingsEntry,
      { key: 'browser', label: 'Browser', group: 'tools' } as PluginSettingsEntry
    );
    const { menu } = configure('/settings/browser');
    const service = TestBed.inject(SettingsMenuService);
    await vi.waitFor(() => expect(menu.set).toHaveBeenCalled());
    service.query.set('brow');
    TestBed.tick();
    const items = menu.set.mock.lastCall![0] as { label: string; separator?: boolean }[];
    expect(items.map(({ label, separator }) => [label, !!separator])).toEqual([
      ['settings.groups.tools', true],
      ['Browser', false],
    ]);
  });

  it('takes an old address with the usage tab of the providers to the usage section', async () => {
    const { router } = configure('/settings/providers#usage');
    TestBed.inject(SettingsMenuService);
    await vi.waitFor(() => expect(router.navigateByUrl).toHaveBeenCalledWith('/settings/usage', { replaceUrl: true }));
  });

  it('the bare address opens the first section of the first group', async () => {
    (PLUGIN_SETTINGS as PluginSettingsEntry[]).push(
      { key: 'providers', label: 'Providers', group: 'agents' } as PluginSettingsEntry,
      { key: 'browser', label: 'Browser', group: 'tools' } as PluginSettingsEntry
    );
    configure('/settings');
    const pages = TestBed.inject(PageService);
    TestBed.inject(SettingsMenuService);
    await vi.waitFor(() => expect(pages.select('settings', 'section')()).toBe('providers'));
  });
});

describe('SettingsMenuService load', () => {
  let saved: PluginSettingsEntry[] = [];

  beforeEach(() => {
    saved = (PLUGIN_SETTINGS as PluginSettingsEntry[]).splice(0);
  });

  afterEach(() => {
    (PLUGIN_SETTINGS as PluginSettingsEntry[]).splice(0, PLUGIN_SETTINGS.length, ...saved);
    TestBed.resetTestingModule();
  });

  it('waits for the statuses only for a plugin section', async () => {
    const plainLoad = vi.fn(async () => ({ value: 1 }));
    const pluggedLoad = vi.fn(async () => ({ value: 2 }));
    (PLUGIN_SETTINGS as PluginSettingsEntry[]).push(
      { key: 'plain', label: 'Plain', load: plainLoad } as PluginSettingsEntry,
      { key: 'plugged', label: 'Plugged', plugin: 'demo', load: pluggedLoad } as PluginSettingsEntry
    );
    let releaseStatuses!: (statuses: unknown[]) => void;
    const statusesGate = new Promise<unknown[]>((resolve) => {
      releaseStatuses = resolve;
    });
    const pluginStatuses = vi.fn(() => statusesGate);
    const sections = signal<readonly unknown[]>([]);
    const router = {
      url: '/settings/plain',
      events: new Subject<Event>(),
      navigateByUrl: vi.fn(async () => true),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: MenuService, useValue: { set: vi.fn(), setTop: vi.fn(), clear: vi.fn() } },
        { provide: TranslateService, useValue: { instant: (key: string) => key, onLangChange: new Subject() } },
        { provide: HarnessApiClient, useValue: { baseUrl: 'http://harness.test' } },
        {
          provide: DcfHarnessNoticesService,
          useValue: {
            settingsSections: sections.asReadonly(),
            readSettingsSections: vi.fn(async () => undefined),
            pluginStatuses,
            statuses: signal([]).asReadonly(),
          },
        },
      ],
    });
    TestBed.inject(SettingsMenuService);
    await vi.waitFor(() => expect(plainLoad).toHaveBeenCalledTimes(1));
    expect(pluginStatuses).not.toHaveBeenCalled();
    router.url = '/settings/plugged';
    router.events.next(new NavigationEnd(1, '/settings/plugged', '/settings/plugged'));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(pluginStatuses).toHaveBeenCalledTimes(1);
    expect(pluggedLoad).not.toHaveBeenCalled();
    releaseStatuses([]);
    await vi.waitFor(() => expect(pluggedLoad).toHaveBeenCalledTimes(1));
  });
});
