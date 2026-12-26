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
import { SettingsMenuService } from './settings-menu.component';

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
    const shown = (): string[] => menu.set.mock.lastCall![0].map((item: { label: string }) => item.label);
    TestBed.tick();
    expect(shown()).toEqual(['Configurações', 'Git']);

    service.query.set('CONFIGURACOES');
    TestBed.tick();
    expect(shown()).toEqual(['Configurações']);
    expect(service.nothingFound()).toBe(false);

    service.query.set('zzz');
    TestBed.tick();
    expect(shown()).toEqual([]);
    expect(service.nothingFound()).toBe(true);
    expect(router.navigateByUrl).not.toHaveBeenCalled();

    router.url = '/home';
    router.events.next(new NavigationEnd(1, '/home', '/home'));
    expect(service.query()).toBe('');
    expect(menu.setTop).toHaveBeenLastCalledWith(null);
  });
});
