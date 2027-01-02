/**
 * @module app/components/main/main.component.spec
 * @summary Save contract of the settings form: {@link SettingsMenuService} publishes the section and
 * {@link MainComponent} renders it. A save keeps the form elements mounted and refreshes only their
 * values; the loading state belongs to section changes.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { getNgxToast } from '@decaf-ts/for-angular';
import { HarnessPreferencesService, HarnessUiApi, setActivePlugins } from '@decaf-ts/harness-core/ui/common';
import type { HarnessGeneralValues } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessOnboardingRowComponent, DcfHarnessSettingsFormComponent, HarnessBrandingAssetRowComponent, generalSettingsValues } from '@decaf-ts/harness-core/ui';
import { DcfHarnessNoticesService, applyPluginStatuses } from '@decaf-ts/harness-core/ui/shell';
import { HarnessApiClient } from '../../services/harness-api.client';
import { WORKSPACE_FILES_EXTRAS } from '@decaf-ts/harness-files/ui';
import { workspaceSettingsValues } from '@decaf-ts/harness-workspaces/ui';
import { FILES_FORM, FILES_SECTION } from '@decaf-ts/harness-files/ui';
import { MenuService } from '../../services/menu.service';
import { PageService } from '../../services/page.service';
import { SettingsMenuComponent } from '../settings-menu/settings-menu.component';
import { PROVIDERS_TRANSPORT } from '@decaf-ts/harness-providers/ui';
import { SKILL_LIBRARY_TRANSPORT, SkillsLayoutModel } from '@decaf-ts/harness-skills/ui';
import { MainComponent } from './main.component';
import { PLUGIN_SETTINGS, findPluginSettings } from '../../pages/settings/plugin-settings.registry';
import type { PluginSettingsEntry } from '../../pages/settings/plugin-settings.registry';

// Sections with an Update button (no installed section has one), made from models whose real section saves on change.
const textsGroup = findPluginSettings('general')!.tabs![1].blocks!.find(({ key }) => key === 'texts')!;
const FORM_SECTIONS: PluginSettingsEntry[] = [
  { ...textsGroup, key: 'branding-form', label: 'Texts', heading: undefined, autosave: false },
  {
    key: 'files-form',
    plugin: 'files',
    label: 'settings.general.sections.files',
    model: FILES_SECTION.model as unknown as PluginSettingsEntry['model'],
    load: FILES_FORM.load,
    save: FILES_FORM.save,
  },
];
// The list belongs to the module, which every spec of the worker shares.
beforeAll(() => void (PLUGIN_SETTINGS as PluginSettingsEntry[]).push(...FORM_SECTIONS));
afterAll(() => {
  const all = PLUGIN_SETTINGS as PluginSettingsEntry[];
  all.splice(0, all.length, ...all.filter((entry) => !FORM_SECTIONS.includes(entry)));
});

@Component({
  imports: [SettingsMenuComponent, MainComponent],
  template: `<app-settings-menu /><app-main model="settings" title="settings" plugin="settings" />`,
})
class SettingsHostComponent {}

@Component({ template: '' })
class BlankComponent {}

/** Promise settled by the test. */
function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (error: Error) => void } {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

const branding = (heroHeadline: string) => generalSettingsValues({ heroHeadline, appTitle: 'Tab' });
const workflow = (budget: string) => ({
  potetoDefault: false,
  budget,
  checkpoint: { contextPercent: 50, triggerTurns: 10, repeatTurns: 10 },
});
/** The Workflow section as the catalogue of the server lists it. */
const WORKFLOW_SECTION = { pluginId: 'workflow', id: 'workflow.preferences', title: 'Workflow', order: 100, enabled: true };
const files = (ignoreFiles: string[]) => ({ enabled: true, ignoreFiles, workspaceIgnoreFiles: [] });

describe('settings form save', () => {
  let api: Record<string, Mock>;
  let preferences: Record<string, Mock>;
  let fixture: ComponentFixture<SettingsHostComponent>;
  let success: Mock;
  /** Sends a frame of the catalogue stream. */
  let catalogueFrame: () => void;
  let failure: Mock;

  beforeEach(() => {
    api = {
      settings: vi.fn().mockResolvedValue({ values: {} }),
      generalSettings: vi.fn().mockResolvedValue(branding('Hello')),
      workspaceSettings: vi.fn().mockResolvedValue(workspaceSettingsValues()),
      workflowPreferences: vi.fn().mockResolvedValue(workflow('100')),
      filesSettings: vi.fn().mockResolvedValue(files(['dist'])),
      saveFilesSetting: vi.fn().mockResolvedValue(undefined),
      pluginStatuses: vi.fn().mockResolvedValue([]),
      setPluginEnabled: vi.fn(),
      hostDirectoryPickAvailable: vi.fn(() => of({ available: false })),
      authSession: vi.fn(() =>
        of({ admitted: true, account: true, session: true, token: false, limited: false, username: 'owner' })
      ),
      uiContributions: vi.fn().mockResolvedValue({ settings: [WORKFLOW_SECTION] }),
      // The sections ask the providers plugin over `fetch`, on this address.
      baseUrl: 'http://harness.test' as unknown as Mock,
    };
    // The shared notices service of the core plugin, on the same API mocks this spec drives.
    const sections = signal<readonly unknown[]>([]);
    const notices = {
      settingsSections: sections.asReadonly(),
      statuses: signal([]).asReadonly(),
      ready: Promise.resolve(),
      start: vi.fn(),
      pageEntered: vi.fn(async () => {
        await notices.pluginStatuses().catch(() => undefined);
        await notices.readSettingsSections().catch(() => undefined);
      }),
      pluginStatuses: vi.fn(async () => {
        const list = await api['pluginStatuses']();
        applyPluginStatuses((Array.isArray(list) ? list : []) as never);
        return list;
      }),
      readSettingsSections: vi.fn(async () => {
        const catalog = await api['uiContributions']();
        sections.set(Array.isArray(catalog?.settings) ? catalog.settings : []);
      }),
      setPluginEnabled: vi.fn((id: string, enabled: boolean) => api['setPluginEnabled'](id, enabled)),
      onNotice: vi.fn(() => () => undefined),
      onConnected: vi.fn(() => () => undefined),
    };
    catalogueFrame = () => void notices.pageEntered();
    // The workflow plugin calls its route itself; a test that stubs `fetch` again leaves it out.
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (!url.endsWith('/workflow/settings')) return new Response('', { status: 404 });
      const answer = init?.method === 'PUT'
        ? await api['updateWorkflowPreferences']?.(JSON.parse(init.body as string))
        : await api['workflowPreferences']();
      return new Response(JSON.stringify(answer ?? {}));
    });
    preferences = {
      branding: vi.fn().mockReturnValue({}),
      saveGeneral: vi.fn().mockResolvedValue(undefined),
      saveWorkspace: vi.fn().mockResolvedValue(undefined),
      saveDefaultProvider: vi.fn().mockResolvedValue(undefined),
      general: signal<HarnessGeneralValues>(generalSettingsValues()) as unknown as Mock,
      loaded: Promise.resolve() as unknown as Mock,
    };
    success = vi.spyOn(getNgxToast(), 'success').mockResolvedValue(undefined as never) as unknown as Mock;
    failure = vi.spyOn(getNgxToast(), 'error').mockResolvedValue(undefined as never) as unknown as Mock;
    TestBed.configureTestingModule({
      imports: [SettingsHostComponent],
      providers: [
        provideRouter([{ path: '**', component: BlankComponent }]),
        provideTranslateService(),
        // Row of the branding model: the settings page registers it the same way.
        HarnessBrandingAssetRowComponent,
        DcfHarnessOnboardingRowComponent,
        { provide: HarnessApiClient, useValue: api },
        { provide: HarnessUiApi, useValue: api },
        { provide: DcfHarnessNoticesService, useValue: notices },
        { provide: HarnessPreferencesService, useValue: preferences },
        {
          provide: WORKSPACE_FILES_EXTRAS,
          useValue: {
            list: vi.fn().mockResolvedValue([]),
            events: vi.fn().mockResolvedValue(undefined),
            file: vi.fn(),
          },
        },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    fixture?.destroy();
    setActivePlugins(null);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const loading = (): Element | null => root().querySelector('[data-testid="main-loading"]');
  const field = (name: string): HTMLInputElement | null =>
    root().querySelector<HTMLInputElement>(`[data-name="${name}"] input`);

  async function until(assertion: () => void): Promise<void> {
    await vi.waitFor(() => {
      fixture.detectChanges();
      assertion();
    });
  }

  /** Mounts the settings screen on a section and waits for a field to show its loaded value. */
  async function open(section: string, name: string, value: string): Promise<HTMLInputElement> {
    await TestBed.inject(Router).navigateByUrl(`/settings/${section}`);
    fixture = TestBed.createComponent(SettingsHostComponent);
    await until(() => expect(field(name)?.value).toBe(value));
    return field(name)!;
  }

  function type(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
  }

  /** Text still being typed: the field was not left, so a section that saves on change sends nothing yet. */
  function typing(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }

  function submit(): void {
    const button = root().querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(button, 'submit button').toBeTruthy();
    button!.click();
    fixture.detectChanges();
  }

  /** What could not be saved, over the page. */
  const alert = (): HTMLElement | null => root().querySelector('[data-testid="settings-failure"] [role="alert"]');

  it('opens the first settings menu entry on the bare /settings route', async () => {
    await TestBed.inject(Router).navigateByUrl('/settings');
    fixture = TestBed.createComponent(SettingsHostComponent);
    await until(() => expect(api['generalSettings']).toHaveBeenCalled());
    const pages = TestBed.inject(PageService);
    await until(() => expect(pages.select<string[]>('settings', 'tabs')()).toBeDefined());
    expect(pages.select<number>('settings', 'activeTab')()).toBe(0);
    expect(TestBed.inject(Router).url).toBe('/settings');
  });

  it('does not clip the menus and select panels that open past the card', async () => {
    await open('branding-form', 'heroHeadline', 'Hello');
    expect(root().querySelector('[data-testid="main"] .dcf-card')?.classList).toContain('overflow-visible!');
  });

  /** Level-one headings on screen. */
  const headings = (): string[] =>
    [...root().querySelectorAll('h1, [role="heading"][aria-level="1"]')].map((heading) => heading.textContent!.trim());
  /** Title over each card on screen, in order; `null` for a card without one. */
  const cards = (within: Element = root()): (string | null)[] =>
    [...within.querySelectorAll('ngx-decaf-harness-settings-card')].map(
      (card) => card.querySelector('[data-testid="settings-card-title"]')?.textContent?.trim() ?? null
    );

  it('draws a section without groups as its heading and one card with no title of its own', async () => {
    await open('branding-form', 'heroHeadline', 'Hello');
    expect(headings()).toEqual(['Texts']);
    expect(cards()).toEqual([null]);
    expect(root().querySelector('[data-testid="settings-page-title"]')!.closest('.dcf-card')).toBeNull();
    expect(root().querySelector('.dcf-card form button[type="submit"]')).not.toBeNull();
    expect(root().querySelector('.dcf-card .dcf-card')).toBeNull();
  });

  it('draws every model field as a settings item whose control has no label or helper of its own', async () => {
    await open('branding-form', 'heroHeadline', 'Hello');
    const items = [...root().querySelectorAll<HTMLElement>('[data-testid="settings-item"]')];
    expect(items).toHaveLength(3);
    for (const item of items) {
      const label = item.querySelector('[data-testid="settings-item-label"]')!;
      expect(label.textContent!.trim()).toMatch(/^settings\.branding\./);
      expect(
        [...item.querySelectorAll('ngx-decaf-label, .dcf-input-helper')].filter(
          (node) => !node.closest('ngx-decaf-harness-folder-field')
        )
      ).toHaveLength(0);
      for (const labelNode of item.querySelectorAll('ngx-decaf-harness-folder-field ngx-decaf-label'))
        expect(labelNode.querySelector('label')?.classList.contains('sr-only')).toBe(true);
      expect(item.querySelector('input')!.getAttribute('aria-labelledby')).toBe(label.id);
    }
    expect(
      root().querySelector('[data-name="heroHeadline"] input')!.getAttribute('placeholder')
    ).toContain('harness.workspace.greeting.title');
  });

  it('draws and saves the browser settings, whose fields are declared with the settings item', async () => {
    const status = { name: '@decaf-ts/harness-browser', id: 'browser', enabled: true };
    api['pluginStatuses'].mockResolvedValue([status]);
    api['uiContributions'].mockResolvedValue({
      settings: [{ pluginId: 'browser', id: 'browser.settings', title: 'Browser', order: 5, enabled: true }],
    });
    let stored: Record<string, unknown> = { headless: false, approvalMode: 'always', viewportWidth: 1440 };
    const send = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') stored = { ...stored, ...JSON.parse(init.body as string).settings };
      return new Response(JSON.stringify({ settings: stored }));
    });
    vi.stubGlobal('fetch', send);
    const width = await open('browser', 'viewportWidth', '1440');

    const items = [...root().querySelectorAll<HTMLElement>('form [data-testid="settings-item"]')];
    // Every field of the model but the hidden id and `enabled`, which is the row of the page.
    expect(items).toHaveLength(12);
    for (const item of items) {
      expect(item.querySelector('[data-testid="settings-item"]')).toBeNull();
      const label = item.querySelector('[data-testid="settings-item-label"]')!;
      expect(label.textContent!.trim()).toMatch(/^browser\.settings\./);
      expect(
        [...item.querySelectorAll('ngx-decaf-label, .dcf-input-helper')].filter(
          (node) => !node.closest('ngx-decaf-harness-folder-field')
        )
      ).toHaveLength(0);
      for (const labelNode of item.querySelectorAll('ngx-decaf-harness-folder-field ngx-decaf-label'))
        expect(labelNode.querySelector('label')?.classList.contains('sr-only')).toBe(true);
      const controls = item.querySelectorAll('[role="combobox"], input:not([type="hidden"])');
      expect(controls).toHaveLength(1);
      expect(controls[0].getAttribute('aria-labelledby')).toBe(label.id);
    }
    const toggle = (name: string) => root().querySelector<HTMLInputElement>(`input[role="switch"][name="${name}"]`)!;
    expect(width.type).toBe('number');
    expect(field('chromePath')!.type).toBe('text');
    expect(toggle('headless').checked).toBe(false);
    expect(toggle('enabled').checked).toBe(true);
    const mode = root().querySelector<HTMLElement>('[data-name="approvalMode"] [role="combobox"]')!;
    expect(mode.textContent).toContain('browser.settings.approvalModes.always');
    expect(mode.closest('[data-testid="settings-item"]')!.textContent).toContain('*');

    type(width, '1600');
    toggle('headless').click();
    expect(root().querySelector('button[type="submit"]')).toBeNull();
    await until(() =>
      expect(stored).toMatchObject({ viewportWidth: 1600, headless: true, approvalMode: 'always' })
    );
    // The switch of the form is the plugin's, never the stored setting.
    expect(stored).not.toHaveProperty('enabled');
    await until(() => expect(success).toHaveBeenCalled());

    api['setPluginEnabled'].mockRejectedValue(new Error('toggle refused'));
    toggle('enabled').click();
    await until(() => expect(failure).toHaveBeenCalledTimes(1));
    await until(() => expect(toggle('enabled').checked).toBe(true));
    expect(api['setPluginEnabled']).toHaveBeenCalledTimes(1);
  });

  it('refuses a blank number with a default and saves nothing until a number is typed', async () => {
    const status = { name: '@decaf-ts/harness-browser', id: 'browser', enabled: true };
    api['pluginStatuses'].mockResolvedValue([status]);
    api['uiContributions'].mockResolvedValue({
      settings: [{ pluginId: 'browser', id: 'browser.settings', title: 'Browser', order: 5, enabled: true }],
    });
    let stored: Record<string, unknown> = { headless: false, approvalMode: 'always', viewportWidth: 1440 };
    let body: Record<string, unknown> | undefined;
    const send = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        body = JSON.parse(init.body as string);
        stored = { ...stored, ...(body!['settings'] as Record<string, unknown>) };
      }
      return new Response(JSON.stringify({ settings: stored }));
    });
    vi.stubGlobal('fetch', send);
    const width = await open('browser', 'viewportWidth', '1440');
    const row = width.closest('ngx-decaf-harness-settings-item')!;
    const error = (): string | undefined =>
      row.querySelector('ngx-decaf-field-error, [role="alert"]')?.textContent?.trim();

    type(width, '');
    await until(() => expect(error()).toBeTruthy());
    expect(body).toBeUndefined();
    expect(width.value).not.toBe('0');

    type(width, '1600');
    await until(() => expect((body?.['settings'] as Record<string, unknown> | undefined)?.['viewportWidth']).toBe(1600));
    await until(() => expect(success).toHaveBeenCalledTimes(1));
  });

  it('shows the error under a blank workflow cadence field and still saves the Budget', async () => {
    api['updateWorkflowPreferences'] = vi.fn().mockResolvedValue(workflow('250'));
    await open('workflow', 'budget', '100');
    const cadence = field('checkpointContextPercent')!;
    const row = cadence.closest('ngx-decaf-harness-settings-item')!;

    type(cadence, '');
    await until(() =>
      expect(row.querySelector('ngx-decaf-field-error, [role="alert"]')?.textContent?.trim()).toBeTruthy()
    );
    expect(api['updateWorkflowPreferences']).not.toHaveBeenCalled();

    type(field('budget')!, '250');
    await until(() => expect(api['updateWorkflowPreferences']).toHaveBeenCalledTimes(1));
    await until(() => expect(success).toHaveBeenCalledTimes(1));
    expect(api['updateWorkflowPreferences']).toHaveBeenCalledWith(
      expect.objectContaining({
        budget: '250',
        checkpoint: { contextPercent: 50, triggerTurns: 10, repeatTurns: 10 },
      })
    );
  });

  it('keeps the form mounted without the spinner and shows the values the server returns', async () => {
    const input = await open('branding-form', 'heroHeadline', 'Hello');
    const refresh = deferred<unknown>();
    api['generalSettings'].mockReturnValue(refresh.promise);

    type(input, 'Typed');
    submit();
    await until(() => expect(api['generalSettings']).toHaveBeenCalledTimes(2));
    expect(preferences['saveGeneral']).toHaveBeenCalledWith(expect.objectContaining({ heroHeadline: 'Typed' }));
    expect(loading()).toBeNull();
    expect(field('heroHeadline')).toBe(input);

    refresh.resolve(branding('Normalised'));
    await until(() => expect(field('heroHeadline')?.value).toBe('Normalised'));
    expect(field('heroHeadline')).toBe(input);
    expect(input.isConnected).toBe(true);
    await until(() => expect(success).toHaveBeenCalledTimes(1));
  });

  it('keeps a form whose enabled field follows the plugin status, also after a failed toggle', async () => {
    api['pluginStatuses'].mockResolvedValue([{ name: '@decaf-ts/harness-files', id: 'files', enabled: true }]);
    const input = await open('files-form', 'ignoreFiles', 'dist');
    api['filesSettings'].mockResolvedValueOnce(files(['dist'])).mockResolvedValue(files(['saved']));

    type(input, 'build');
    submit();
    await until(() => expect(success).toHaveBeenCalledTimes(1));
    await until(() => expect(field('ignoreFiles')?.value).toBe('saved'));
    expect(field('ignoreFiles')).toBe(input);

    api['setPluginEnabled'].mockRejectedValue(new Error('toggle refused'));
    root().querySelector<HTMLElement>('input[name="enabled"]')!.click();
    await until(() => expect(failure).toHaveBeenCalledTimes(1));
    await until(() => expect(field('ignoreFiles')?.value).toBe('saved'));
  });

  describe('section of a plugin that is off', () => {
    /** Layouts that did not say they can be drawn while off. */
    const LAYOUTS: Array<[string, string]> = [['hooks', 'hooks'], ['skills', 'skills']];
    const FORMS = ['browser', 'genui', 'memory', 'modlens', 'terminal', 'workflow'];
    const sections = FORMS.map((pluginId) => ({ pluginId, id: `${pluginId}.settings`, title: pluginId, enabled: false }));
    const active = (): HTMLInputElement | null => root().querySelector('input[name="enabled"]');
    const controls = (): HTMLElement[] =>
      [...root().querySelectorAll<HTMLElement>('form input:not([type="hidden"]), form textarea, form [role="combobox"]')];
    const disabled = (control: HTMLElement): boolean =>
      control.matches(':disabled') || control.getAttribute('aria-disabled') === 'true';
    const status = (plugin: string, enabled: boolean) => ({ name: `@decaf-ts/harness-${plugin}`, id: plugin, enabled });
    const toggle = (): HTMLInputElement | null => root().querySelector('[data-testid="settings-off"] input');

    it.each(LAYOUTS)('shows only the switch of the layout of %s and reads nothing', async (key, plugin) => {
      api['pluginStatuses'].mockResolvedValue([status(plugin, false)]);
      await TestBed.inject(Router).navigateByUrl(`/settings/${key}`);
      fixture = TestBed.createComponent(SettingsHostComponent);
      await until(() => expect(toggle()?.checked).toBe(false));
      expect(root().querySelector('[data-testid="settings-off"]')!.textContent).toContain(`settings.off.about.${plugin}`);
      expect(root().querySelector('[data-testid="settings-error"]')).toBeNull();
      expect(headings()).toHaveLength(1);
      expect(cards()).toEqual([null]);
      expect(api['workflowPreferences']).not.toHaveBeenCalled();
      expect(api['filesSettings']).not.toHaveBeenCalled();
    });

    async function mount(plugin: string, more: object = {}): Promise<Mock> {
      const send = vi.fn(async (_url: string, init?: RequestInit) => new Response(init?.body ? (init.body as string) : '{}'));
      vi.stubGlobal('fetch', send);
      api['pluginStatuses'].mockResolvedValue([{ ...status(plugin, false), ...more }]);
      api['uiContributions'].mockResolvedValue({ settings: sections });
      await TestBed.inject(Router).navigateByUrl(`/settings/${plugin}`);
      fixture = TestBed.createComponent(SettingsHostComponent);
      await until(() => expect(controls().length).toBeGreaterThan(0));
      // The renderer draws the other fields after the first one; let it end before a short test destroys the page.
      await new Promise((resolve) => setTimeout(resolve, 50));
      fixture.detectChanges();
      return send;
    }

    it.each(FORMS)('draws the whole form of %s, disabled, under the row that says it is off, and asks nothing', async (plugin) => {
      const send = await mount(plugin);
      await until(() => expect(controls().filter((control) => !disabled(control))).toEqual([]));
      const [first] = root().querySelectorAll('[data-testid="settings-card-body"] [data-testid="settings-item"]');
      expect(first.contains(active())).toBe(true);
      expect([active()!.checked, active()!.disabled]).toEqual([false, false]);
      expect(first.querySelector('[role="status"]')!.textContent).toContain('settings.active.off');
      expect(root().querySelectorAll('input[name="enabled"]')).toHaveLength(1);
      expect(toggle()).toBeNull();
      expect(headings()).toHaveLength(1);
      expect(send).not.toHaveBeenCalled();
    });

    it('saves nothing while off, even when a control still answers', async () => {
      const send = await mount('terminal');
      const shell = field('shell')!;
      shell.disabled = false;
      type(shell, '/bin/fish');
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(send).not.toHaveBeenCalled();
      expect([success.mock.calls, failure.mock.calls]).toEqual([[], []]);
      expect(alert()).toBeNull();
    });

    it('draws no row for a plugin that is always on', async () => {
      await mount('terminal', { enabled: true, locked: true });
      expect(active()).toBeNull();
      await until(() => expect(controls().filter(disabled)).toEqual([]));
    });

    it('reads the values once the plugin is on, in the same place, and saves from then on', async () => {
      await mount('workflow');
      const card = root().querySelector('[data-testid="settings-card-body"]');
      const stored = vi.fn(async (_url: string, init?: RequestInit) => new Response(JSON.stringify(init?.body ? {} : workflow('100'))));
      vi.stubGlobal('fetch', stored);
      api['setPluginEnabled'].mockResolvedValue(status('workflow', true));
      api['pluginStatuses'].mockResolvedValue([status('workflow', true)]);
      active()!.click();
      await until(() => expect(field('budget')?.value).toBe('100'));
      await until(() => expect(disabled(field('budget')!)).toBe(false));
      expect(active()!.checked).toBe(true);
      expect(root().querySelector('[data-testid="settings-active"] [role="status"]')!.textContent!.trim()).toBe('settings.active.on');
      expect(root().querySelector('[data-testid="settings-card-body"]')).toBe(card);
      expect(api['setPluginEnabled']).toHaveBeenCalledWith('@decaf-ts/harness-workflow', true);
      type(field('budget')!, '250');
      await until(() => expect(stored.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(true));
      await until(() => expect(success).toHaveBeenCalledTimes(2));
    });

    /** Turns a plugin on whose settings answer after a wait, as a server does. */
    async function turnOnSlowly(plugin: string, answer: () => Response): Promise<{ reads: Mock; positions: boolean[] }> {
      await mount(plugin);
      const reads = vi.fn(async () => {
        await new Promise((resolve) => setTimeout(resolve, 60));
        return answer();
      });
      vi.stubGlobal('fetch', reads);
      api['setPluginEnabled'].mockResolvedValue(status(plugin, true));
      api['pluginStatuses'].mockClear().mockResolvedValue([status(plugin, true)]);
      active()!.click();
      const positions: boolean[] = [];
      for (let step = 0; step < 40; step += 1) {
        // The notice of the server makes the tab read the statuses and the catalogue meanwhile.
        if (step === 3) catalogueFrame();
        await new Promise((resolve) => setTimeout(resolve, 10));
        fixture.detectChanges();
        const control = active();
        if (control) positions.push(control.checked);
      }
      return { reads, positions };
    }

    it.each(FORMS)('keeps the switch of %s on, and reads its settings once, when they take a while to answer', async (plugin) => {
      const { reads, positions } = await turnOnSlowly(plugin, () => new Response('{}'));
      expect(new Set(positions)).toEqual(new Set([true]));
      expect(active()!.disabled).toBe(false);
      expect(root().querySelector('[data-testid="settings-active"] [role="status"]')!.textContent!.trim()).toBe('settings.active.on');
      // The form asks for nothing twice.
      const asked = reads.mock.calls.map((call) => String((call as unknown[])[0]));
      expect(asked.filter((url) => url.endsWith('/settings') || url.endsWith('/preferences')).length).toBeLessThanOrEqual(1);
      expect(api['pluginStatuses'].mock.calls.length).toBeLessThanOrEqual(2);
      await until(() => expect(success).toHaveBeenCalledTimes(1));
    });

    it('says why, with a way to try again, when the settings of a plugin just turned on cannot be read', async () => {
      await turnOnSlowly('browser', () => new Response('{"message":"not ready"}', { status: 500 }));
      // Not the form of a plugin that is off: it is on.
      expect(active()).toBeNull();
      expect(root().querySelector('[data-testid="settings-error"]')!.textContent).toContain('not ready');
      vi.stubGlobal('fetch', vi.fn(async () => new Response('{}')));
      root().querySelector<HTMLElement>('[data-testid="settings-retry"] button, button[data-testid="settings-retry"]')!.click();
      await until(() => expect(active()?.checked).toBe(true));
    });

    it('ends on when the turn-on is slow and the settings could not be read before it ended', async () => {
      await mount('browser');
      const pending = deferred<unknown>();
      api['setPluginEnabled'].mockReturnValue(pending.promise);
      active()!.click();
      catalogueFrame();
      await new Promise((resolve) => setTimeout(resolve, 20));
      fixture.detectChanges();
      expect([active()!.checked, active()!.disabled]).toEqual([true, true]);
      // The server says it is on before the request of the switch ends, and its route is not there yet.
      api['pluginStatuses'].mockResolvedValue([status('browser', true)]);
      vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 503 })));
      catalogueFrame();
      await until(() => expect(root().querySelector('[data-testid="settings-error"]')).not.toBeNull());
      vi.stubGlobal('fetch', vi.fn(async () => new Response('{}')));
      pending.resolve(status('browser', true));
      await until(() => expect([active()?.checked, active()?.disabled]).toEqual([true, false]));
      expect(root().querySelector('[data-testid="settings-error"]')).toBeNull();
    });

    it('says so when the settings of a plugin just turned on never answer, and reads them again on the next click', async () => {
      await mount('browser');
      vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => undefined)));
      api['setPluginEnabled'].mockResolvedValue(status('browser', true));
      api['pluginStatuses'].mockResolvedValue([status('browser', true)]);
      vi.useFakeTimers();
      active()!.click();
      await vi.advanceTimersByTimeAsync(29_000);
      fixture.detectChanges();
      expect([active()!.checked, active()!.disabled]).toEqual([true, true]);
      await vi.advanceTimersByTimeAsync(1_000);
      vi.useRealTimers();
      await until(() => expect(root().querySelector('[data-testid="settings-error"]')?.textContent).toContain('settings.failure.offline'));
      // Not the switch of a plugin that is off: it is on.
      expect(active()).toBeNull();
      const again = vi.fn(async () => new Response('{}'));
      vi.stubGlobal('fetch', again);
      root().querySelector<HTMLElement>('[data-testid="settings-retry"] button, button[data-testid="settings-retry"]')!.click();
      await until(() => expect([active()?.checked, active()?.disabled]).toEqual([true, false]));
      expect(again).toHaveBeenCalledTimes(1);
    });

    it('is disabled in place when it is turned off, keeps what was typed and does not save it', async () => {
      api['pluginStatuses'].mockResolvedValue([status('workflow', true)]);
      await open('workflow', 'budget', '100');
      await until(() => expect(active()?.checked).toBe(true));
      const budget = field('budget')!;
      api['updateWorkflowPreferences'] = vi.fn();
      typing(budget, '250');
      api['setPluginEnabled'].mockResolvedValue(status('workflow', false));
      api['pluginStatuses'].mockResolvedValue([status('workflow', false)]);
      active()!.click();
      await until(() => expect(success).toHaveBeenCalledTimes(1));
      await until(() => expect(budget.disabled).toBe(true));
      budget.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect([field('budget') === budget, budget.value]).toEqual([true, '250']);
      expect(api['updateWorkflowPreferences']).not.toHaveBeenCalled();
    });

    it('drops the failure of a save when the plugin is turned off', async () => {
      api['pluginStatuses'].mockResolvedValue([status('workflow', true)]);
      const budget = await open('workflow', 'budget', '100');
      api['updateWorkflowPreferences'] = vi.fn().mockRejectedValue(new Error('refused'));
      type(budget, '250');
      await until(() => expect(alert()).not.toBeNull());
      api['setPluginEnabled'].mockResolvedValue(status('workflow', false));
      api['pluginStatuses'].mockResolvedValue([status('workflow', false)]);
      active()!.click();
      await until(() => expect(success).toHaveBeenCalledTimes(1));
      await until(() => expect(alert()).toBeNull());
    });

    it('moves the row back when it could not be turned on', async () => {
      await mount('terminal');
      api['setPluginEnabled'].mockRejectedValue(new Error('refused'));
      active()!.click();
      await until(() => expect(failure).toHaveBeenCalledTimes(1));
      await until(() => expect([active()!.checked, active()!.disabled]).toEqual([false, false]));
    });
  });

  describe('plugin toggle', () => {
    const status = (enabled: boolean) => ({ name: '@decaf-ts/harness-files', id: 'files', enabled });
    const toggle = (): HTMLInputElement => root().querySelector<HTMLInputElement>('input[name="enabled"]')!;
    // Sorted: a class binding that changes back appends its classes in another order.
    const track = (): string => [...toggle().nextElementSibling!.classList].sort().join(' ');

    beforeEach(() => api['pluginStatuses'].mockResolvedValue([status(true)]));

    it('keeps the form and the unsaved text when the plugin is switched off and on', async () => {
      const input = await open('files-form', 'ignoreFiles', 'dist');
      const on = track();
      type(input, 'unsaved');
      for (const enabled of [false, true]) {
        success.mockClear();
        api['setPluginEnabled'].mockResolvedValue(status(enabled));
        api['pluginStatuses'].mockResolvedValue([status(enabled)]);
        toggle().click();
        await until(() => expect(success).toHaveBeenCalledTimes(1));
        await fixture.whenStable();
        fixture.detectChanges();
        expect(api['setPluginEnabled']).toHaveBeenLastCalledWith('@decaf-ts/harness-files', enabled);
        expect(field('ignoreFiles')).toBe(input);
        expect(input.value).toBe('unsaved');
        expect(toggle().checked).toBe(enabled);
        await until(() => expect(track() === on).toBe(enabled));
      }
      expect(api['setPluginEnabled']).toHaveBeenCalledTimes(2);
    });

    it('moves only the switch back when the toggle fails', async () => {
      const input = await open('files-form', 'ignoreFiles', 'dist');
      const on = track();
      type(input, 'unsaved');
      api['setPluginEnabled'].mockRejectedValue(new Error('toggle refused'));
      toggle().click();
      await until(() => expect(failure).toHaveBeenCalledTimes(1));
      await until(() => expect(toggle().checked).toBe(true));
      await until(() => expect(track()).toBe(on));
      expect(field('ignoreFiles')).toBe(input);
      expect(input.value).toBe('unsaved');
      expect(api['setPluginEnabled']).toHaveBeenCalledTimes(1);
    });

    const go = async (section: string, name: string, value: string): Promise<void> => {
      await TestBed.inject(Router).navigateByUrl(`/settings/${section}`);
      await until(() => expect(field(name)?.value).toBe(value));
    };

    it.each([
      ['succeeds', false],
      ['fails', true],
    ])('shows the resulting status on the form returned to while the toggle was pending: %s', async (_name, enabled) => {
      await open('files-form', 'ignoreFiles', 'dist');
      const pending = deferred<unknown>();
      api['setPluginEnabled'].mockReturnValue(pending.promise);
      toggle().click();
      await go('workflow', 'budget', '100');
      await go('files-form', 'ignoreFiles', 'dist');
      const returned = field('ignoreFiles')!;
      type(returned, 'unsaved');
      toggle().click();
      expect(api['setPluginEnabled']).toHaveBeenCalledTimes(1);

      if (enabled) pending.reject(new Error('toggle refused'));
      else {
        api['pluginStatuses'].mockResolvedValue([status(false)]);
        pending.resolve(status(false));
      }
      await until(() => expect(enabled ? failure : success).toHaveBeenCalledTimes(1));
      await until(() => expect(toggle().checked).toBe(enabled));
      expect(field('ignoreFiles')).toBe(returned);
      expect(returned.value).toBe('unsaved');
    });

    it('does not show the status read before the toggle when the section is still loading', async () => {
      await open('files-form', 'ignoreFiles', 'dist');
      const pending = deferred<unknown>();
      const stale = deferred<unknown>();
      api['setPluginEnabled'].mockReturnValue(pending.promise);
      toggle().click();
      await go('workflow', 'budget', '100');
      api['pluginStatuses'].mockReturnValueOnce(stale.promise).mockResolvedValue([status(false)]);
      await TestBed.inject(Router).navigateByUrl('/settings/files-form');
      await until(() => expect(loading()).not.toBeNull());
      pending.resolve(status(false));
      await until(() => expect(success).toHaveBeenCalledTimes(1));
      stale.resolve([status(true)]);
      await until(() => expect(toggle()?.checked).toBe(false));
      await until(() => expect(field('ignoreFiles')?.disabled).toBe(true));
    });

    it('leaves another section alone when the toggle ends', async () => {
      await open('files-form', 'ignoreFiles', 'dist');
      const pending = deferred<unknown>();
      api['setPluginEnabled'].mockReturnValue(pending.promise);
      toggle().click();
      await go('workflow', 'budget', '100');
      const budget = field('budget')!;
      typing(budget, '250');
      pending.resolve(status(false));
      await until(() => expect(success).toHaveBeenCalledTimes(1));
      expect(field('budget')).toBe(budget);
      expect(budget.value).toBe('250');
    });

    const screen = (): HTMLElement => root().querySelector<HTMLElement>('[data-testid="settings-screen"]')!;
    const busy = (): HTMLElement => root().querySelector<HTMLElement>('[data-testid="settings-busy"]')!;

    it('locks the screen with an announced loading state until the answer, then gives the focus back', async () => {
      await open('files-form', 'ignoreFiles', 'dist');
      const pending = deferred<unknown>();
      api['setPluginEnabled'].mockReturnValue(pending.promise);
      expect([screen().hasAttribute('inert'), busy().textContent!.trim()]).toEqual([false, '']);
      toggle().focus();
      toggle().click();
      // What `inert` does in a browser.
      toggle().blur();
      await until(() => expect(screen().hasAttribute('inert')).toBe(true));
      expect(screen().contains(toggle())).toBe(true);
      expect(busy().getAttribute('role')).toBe('status');
      expect(busy().textContent).toContain('main.loading');
      expect(screen().contains(busy())).toBe(false);
      api['pluginStatuses'].mockResolvedValue([status(false)]);
      pending.resolve(status(false));
      await until(() => expect(screen().hasAttribute('inert')).toBe(false));
      expect(busy().textContent!.trim()).toBe('');
      await until(() => expect(document.activeElement).toBe(toggle()));
    });

    it('never says it was done when the answer keeps the old position', async () => {
      await open('files-form', 'ignoreFiles', 'dist');
      api['setPluginEnabled'].mockResolvedValue({ ...status(true), error: 'kept on' });
      toggle().click();
      await until(() => expect(failure).toHaveBeenCalledTimes(1));
      await until(() => expect(toggle().checked).toBe(true));
      expect(success).not.toHaveBeenCalled();
    });

    it('reads the real status when the toggle never answers, says it failed, and moves the switch from the read', async () => {
      await open('files-form', 'ignoreFiles', 'dist');
      api['setPluginEnabled'].mockReturnValue(deferred<unknown>().promise);
      api['pluginStatuses'].mockResolvedValue([status(false)]);
      vi.useFakeTimers();
      toggle().click();
      await vi.advanceTimersByTimeAsync(30_000);
      vi.useRealTimers();
      await until(() => expect(failure).toHaveBeenCalledTimes(1));
      expect(failure.mock.calls[0][0]).toContain('settings.failure.offline');
      await until(() => expect([toggle().checked, screen().hasAttribute('inert')]).toEqual([false, false]));
      expect(success).not.toHaveBeenCalled();
    });

    it('says why when the request fails, even when the status read matches the asked position', async () => {
      await open('files-form', 'ignoreFiles', 'dist');
      api['setPluginEnabled'].mockRejectedValue(new Error('persist refused'));
      api['pluginStatuses'].mockResolvedValue([status(false)]);
      toggle().click();
      await until(() => expect(failure).toHaveBeenCalledTimes(1));
      expect(failure.mock.calls[0][0]).toContain('persist refused');
      await until(() => expect([toggle().checked, screen().hasAttribute('inert')]).toEqual([false, false]));
      expect(success).not.toHaveBeenCalled();
    });

    it('never takes an empty answer as the position asked for', async () => {
      await open('files-form', 'ignoreFiles', 'dist');
      api['setPluginEnabled'].mockResolvedValue(undefined);
      api['pluginStatuses'].mockResolvedValue([status(true)]);
      toggle().click();
      await until(() => expect(failure).toHaveBeenCalledTimes(1));
      await until(() => expect([toggle().checked, screen().hasAttribute('inert')]).toEqual([true, false]));
      expect(success).not.toHaveBeenCalled();
    });

    it('is released with an error when neither the toggle nor the status answers', async () => {
      await open('files-form', 'ignoreFiles', 'dist');
      api['setPluginEnabled'].mockReturnValue(deferred<unknown>().promise);
      // Once: the hook of the block returns this mock, so Vitest calls it again as its cleanup.
      api['pluginStatuses'].mockReturnValueOnce(deferred<unknown>().promise);
      vi.useFakeTimers();
      toggle().click();
      await vi.advanceTimersByTimeAsync(60_000);
      vi.useRealTimers();
      await until(() => expect(failure).toHaveBeenCalledTimes(1));
      await until(() => expect([toggle().checked, screen().hasAttribute('inert')]).toEqual([true, false]));
    });

    it('moves the switch back when the toggle never answers', async () => {
      await open('files-form', 'ignoreFiles', 'dist');
      api['setPluginEnabled'].mockReturnValue(deferred<unknown>().promise);
      vi.useFakeTimers();
      toggle().click();
      await vi.advanceTimersByTimeAsync(30_000);
      await until(() => expect(failure).toHaveBeenCalledTimes(1));
      await until(() => expect(toggle().checked).toBe(true));
    });

    it('shows the plugin status, not the settings document, when the section opens', async () => {
      // The settings document says enabled; the plugin is off.
      api['pluginStatuses'].mockResolvedValue([status(true)]);
      api['filesSettings'].mockResolvedValue({ ...files(['dist']), enabled: false });
      await open('files-form', 'ignoreFiles', 'dist');
      expect(toggle().checked).toBe(true);
    });
  });

  it('hides the commit model of the git settings while its switch is off', async () => {
    api['pluginStatuses'].mockResolvedValue([{ id: 'git', name: '@decaf-ts/harness-git', enabled: true }]);
    api['uiContributions'].mockResolvedValue({ settings: [{ pluginId: 'git', id: 'git.settings', title: 'Git', order: 10, enabled: true }] });
    vi.stubGlobal('fetch', async (url: string) =>
      new Response(url.endsWith('/ai/providers') ? '[]' : JSON.stringify({ commitAiEnabled: true, commitModel: 'default' }))
    );
    await TestBed.inject(Router).navigateByUrl('/settings/git');
    fixture = TestBed.createComponent(SettingsHostComponent);
    const model = (): Element | null => root().querySelector('[data-name="commitModel"]');
    await until(() => expect(model()?.hasAttribute('hidden')).toBe(false));
    // A stored field of the row is not a field of the form.
    expect(root().querySelector('[data-name="updatedAt"]')).toBeNull();
    root().querySelector<HTMLInputElement>('input[name="commitAiEnabled"]')!.click();
    await until(() => expect(model()!.hasAttribute('hidden')).toBe(true));
    // The switch is saved at once; let that save end before the screen goes.
    await until(() => expect(success).toHaveBeenCalled());
  });

  it('C14 the Files settings show the fields and save only what changed', async () => {
    const full = {
      enabled: true,
      ignoreFiles: ['dist'],
      workspaceIgnoreFiles: [],
      excludedPatterns: ['.DS_Store', 'Thumbs.db'],
      compactFolders: false,
      gitGutter: true,
      pinnedApps: [],
      openInPlace: false,
      splitView: true,
    };
    api['filesSettings'].mockResolvedValue(full);
    const input = await open('files-form', 'excludedPatterns', '.DS_Store, Thumbs.db');
    const control = (name: string): Element | null =>
      field(name) ?? root().querySelector(`input[name="${name}"]`);
    expect(control('compactFolders')).not.toBeNull();
    expect(control('gitGutter')).not.toBeNull();
    expect(field('pinnedApps')).not.toBeNull();
    expect(control('openInPlace')).not.toBeNull();
    expect(control('splitView')).not.toBeNull();
    type(input, '*.log');
    submit();
    await until(() => expect(api['saveFilesSetting']).toHaveBeenCalledWith('excludedPatterns', ['*.log']));
    expect(api['saveFilesSetting']).toHaveBeenCalledTimes(1);

    api['saveFilesSetting'].mockClear();
    type(input, 'a'.repeat(300));
    submit();
    await until(() => expect(root().textContent).toContain('exceeds 256'));
    expect(api['saveFilesSetting']).not.toHaveBeenCalled();
  });

  it('keeps the form and what the user typed when the save fails', async () => {
    const input = await open('branding-form', 'heroHeadline', 'Hello');
    preferences['saveGeneral'].mockRejectedValue(new Error('save refused'));

    type(input, 'Typed');
    submit();
    await until(() => expect(alert()?.textContent).toContain('settings.failure.save save refused'));
    expect(failure).not.toHaveBeenCalled();
    expect(field('heroHeadline')).toBe(input);
    expect(input.value).toBe('Typed');
    // Over the page: before its title, and in no card.
    expect(alert()!.compareDocumentPosition(root().querySelector('[data-testid="settings-page-title"]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(root().querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(alert()!.closest('.dcf-card')).toBeNull();
    expect(api['generalSettings']).toHaveBeenCalledTimes(1);
    preferences['saveGeneral'].mockResolvedValue(undefined);
    type(input, 'Typed again');
    alert()!.querySelector('button')!.click();
    await until(() => expect(success).toHaveBeenCalledTimes(1));
    expect(preferences['saveGeneral'].mock.lastCall![0]).toMatchObject({ heroHeadline: 'Typed again' });
    await until(() => expect(alert()).toBeNull());
  });

  it('drops the failure when another section is opened, and tells one of a section that was left with a toast', async () => {
    const input = await open('branding-form', 'heroHeadline', 'Hello');
    preferences['saveGeneral'].mockRejectedValueOnce(new Error('save refused'));
    type(input, 'Typed');
    submit();
    await until(() => expect(alert()).not.toBeNull());
    const late = deferred<void>();
    preferences['saveGeneral'].mockReturnValueOnce(late.promise);
    submit();
    await TestBed.inject(Router).navigateByUrl('/settings/workflow');
    await until(() => expect(field('budget')?.value).toBe('100'));
    expect(alert()).toBeNull();
    late.reject(new Error('refused later'));
    await until(() => expect(failure).toHaveBeenCalledExactlyOnceWith('settings.failure.save refused later'));
    expect(alert()).toBeNull();
  });

  it('keeps the saved form when the refresh after the save fails', async () => {
    const input = await open('branding-form', 'heroHeadline', 'Hello');
    api['generalSettings'].mockRejectedValue(new Error('refresh refused'));

    type(input, 'Typed');
    submit();
    await until(() => expect(success).toHaveBeenCalledTimes(1));
    expect(field('heroHeadline')).toBe(input);
    expect(input.value).toBe('Typed');
    expect(root().querySelector('[data-testid="settings-error"]')).toBeNull();
    expect(failure).not.toHaveBeenCalled();
  });

  it('keeps what the user types while the refresh is pending', async () => {
    const input = await open('branding-form', 'heroHeadline', 'Hello');
    const refresh = deferred<unknown>();
    api['generalSettings'].mockReturnValue(refresh.promise);

    type(input, 'Typed');
    submit();
    await until(() => expect(api['generalSettings']).toHaveBeenCalledTimes(2));
    type(input, 'Typed again');
    refresh.resolve(branding('Typed'));
    await until(() => expect(success).toHaveBeenCalledTimes(1));
    expect(field('heroHeadline')).toBe(input);
    expect(input.value).toBe('Typed again');
  });

  it('shows only the new section when it changes during the refresh', async () => {
    const input = await open('branding-form', 'heroHeadline', 'Hello');
    const refresh = deferred<unknown>();
    api['generalSettings'].mockReturnValue(refresh.promise);

    type(input, 'Typed');
    submit();
    await until(() => expect(api['generalSettings']).toHaveBeenCalledTimes(2));
    const next = deferred<unknown>();
    api['workflowPreferences'].mockReturnValue(next.promise);
    await TestBed.inject(Router).navigateByUrl('/settings/workflow');
    await until(() => expect(loading()).not.toBeNull());

    refresh.resolve(branding('Late'));
    await until(() => expect(success).toHaveBeenCalledTimes(1));
    expect(loading()).not.toBeNull();
    next.resolve(workflow('100'));
    await until(() => expect(field('budget')?.value).toBe('100'));
    await until(() => expect(field('heroHeadline')).toBeNull());
  });

  it('leaves the new section alone when it changes while the save is pending', async () => {
    const input = await open('branding-form', 'heroHeadline', 'Hello');
    const save = deferred<void>();
    preferences['saveGeneral'].mockReturnValue(save.promise);

    type(input, 'Typed');
    submit();
    await until(() => expect(preferences['saveGeneral']).toHaveBeenCalledTimes(1));
    await TestBed.inject(Router).navigateByUrl('/settings/workflow');
    await until(() => expect(field('budget')?.value).toBe('100'));
    const budget = field('budget')!;
    typing(budget, '250');

    save.reject(new Error('save refused'));
    await until(() => expect(failure).toHaveBeenCalledTimes(1));
    expect(field('budget')).toBe(budget);
    expect(budget.value).toBe('250');
    expect(api['workflowPreferences']).toHaveBeenCalledTimes(1);
    expect(root().querySelector('[data-testid="main-save-error"]')).toBeNull();
  });

  it('refreshes the section the user left and returned to while the save was pending', async () => {
    const input = await open('branding-form', 'heroHeadline', 'Hello');
    const save = deferred<void>();
    preferences['saveGeneral'].mockReturnValue(save.promise);

    type(input, 'Typed');
    submit();
    await until(() => expect(preferences['saveGeneral']).toHaveBeenCalledTimes(1));
    await TestBed.inject(Router).navigateByUrl('/settings/workflow');
    await until(() => expect(field('budget')?.value).toBe('100'));
    await TestBed.inject(Router).navigateByUrl('/settings/branding-form');
    await until(() => expect(field('heroHeadline')?.value).toBe('Hello'));
    const returned = field('heroHeadline')!;
    type(field('appTitle')!, 'Typed on return');

    api['generalSettings'].mockResolvedValue(branding('Typed'));
    save.resolve();
    await until(() => expect(field('heroHeadline')?.value).toBe('Typed'));
    expect(field('heroHeadline')).toBe(returned);
    expect(field('appTitle')?.value).toBe('Typed on return');

    submit();
    await until(() => expect(preferences['saveGeneral']).toHaveBeenCalledTimes(2));
    expect(preferences['saveGeneral']).toHaveBeenLastCalledWith(
      expect.objectContaining({ heroHeadline: 'Typed', appTitle: 'Typed on return' })
    );
  });

  it('does not show the values read before the save when the section is still loading', async () => {
    const input = await open('branding-form', 'heroHeadline', 'Hello');
    const save = deferred<void>();
    preferences['saveGeneral'].mockReturnValue(save.promise);

    type(input, 'Typed');
    submit();
    await until(() => expect(preferences['saveGeneral']).toHaveBeenCalledTimes(1));
    await TestBed.inject(Router).navigateByUrl('/settings/workflow');
    await until(() => expect(field('budget')?.value).toBe('100'));
    const stale = deferred<unknown>();
    api['generalSettings'].mockReturnValueOnce(stale.promise).mockResolvedValue(branding('Typed'));
    await TestBed.inject(Router).navigateByUrl('/settings/branding-form');
    await until(() => expect(loading()).not.toBeNull());

    save.resolve();
    await until(() => expect(success).toHaveBeenCalledTimes(1));
    stale.resolve(branding('Hello'));
    await until(() => expect(field('heroHeadline')?.value).toBe('Typed'));
  });

  it('keeps the saved values on the returned form when the refresh fails', async () => {
    const input = await open('branding-form', 'heroHeadline', 'Hello');
    const save = deferred<void>();
    preferences['saveGeneral'].mockReturnValue(save.promise);

    type(input, 'Typed');
    submit();
    await until(() => expect(preferences['saveGeneral']).toHaveBeenCalledTimes(1));
    await TestBed.inject(Router).navigateByUrl('/settings/workflow');
    await until(() => expect(field('budget')?.value).toBe('100'));
    await TestBed.inject(Router).navigateByUrl('/settings/branding-form');
    await until(() => expect(field('heroHeadline')?.value).toBe('Hello'));

    api['generalSettings'].mockRejectedValue(new Error('refresh refused'));
    save.resolve();
    await until(() => expect(field('heroHeadline')?.value).toBe('Typed'));
  });

  it('moves a switch of the returned form to the saved value', async () => {
    const pasted = (): HTMLInputElement => root().querySelector<HTMLInputElement>('input[name="ignorePastedMentions"]')!;
    await open('files-form', 'ignoreFiles', 'dist');
    const on = pasted().nextElementSibling!.className;
    const save = deferred<void>();
    api['saveFilesSetting'].mockReturnValue(save.promise);

    pasted().click();
    fixture.detectChanges();
    const off = pasted().nextElementSibling!.className;
    expect(off).not.toBe(on);
    submit();
    await until(() => expect(api['saveFilesSetting']).toHaveBeenCalledWith('ignorePastedMentions', false));
    await TestBed.inject(Router).navigateByUrl('/settings/workflow');
    await until(() => expect(field('budget')?.value).toBe('100'));
    await TestBed.inject(Router).navigateByUrl('/settings/files-form');
    await until(() => expect(field('ignoreFiles')?.value).toBe('dist'));
    expect(pasted().checked).toBe(true);

    api['filesSettings'].mockResolvedValue({ ...files(['dist']), ignorePastedMentions: false });
    save.resolve();
    await until(() => expect(pasted().checked).toBe(false));
    await until(() => expect(pasted().nextElementSibling!.className).toBe(off));
  });

  describe('one save at a time', () => {
    const button = (): HTMLButtonElement => root().querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const pressEnter = (): void => {
      root().querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      fixture.detectChanges();
    };
    const go = async (section: string, name: string, value: string): Promise<void> => {
      await TestBed.inject(Router).navigateByUrl(`/settings/${section}`);
      await until(() => expect(field(name)?.value).toBe(value));
    };

    it('never puts an older value back when the refresh of a first save arrives late', async () => {
      const input = await open('branding-form', 'heroHeadline', 'Hello');
      const late = deferred<unknown>();
      api['generalSettings'].mockReturnValueOnce(late.promise).mockResolvedValue(branding('Second'));
      type(input, 'First');
      submit();
      await until(() => expect(api['generalSettings']).toHaveBeenCalledTimes(2));
      type(input, 'Second');
      submit();
      // Fixed turns, not a condition: whether the second save runs is what differs without the lock.
      const settle = async (): Promise<void> => {
        for (let turn = 0; turn < 10; turn++) {
          await new Promise((resolve) => setTimeout(resolve));
          fixture.detectChanges();
        }
      };
      await settle();
      late.resolve(branding('First'));
      await settle();
      expect(success).toHaveBeenCalled();
      expect(input.value).toBe('Second');
    });

    it('ignores a second submit until the save and its refresh end, then sends what was typed', async () => {
      const input = await open('branding-form', 'heroHeadline', 'Hello');
      const save = deferred<void>();
      const refresh = deferred<unknown>();
      preferences['saveGeneral'].mockReturnValueOnce(save.promise);
      api['generalSettings'].mockReturnValueOnce(refresh.promise);

      type(input, 'First');
      submit();
      await until(() => expect(button().disabled).toBe(true));
      expect(root().querySelector('app-main')?.getAttribute('aria-busy')).toBe('true');
      type(input, 'Second');
      submit();
      pressEnter();
      save.resolve();
      await until(() => expect(api['generalSettings']).toHaveBeenCalledTimes(2));
      expect(button().disabled).toBe(true);
      pressEnter();
      expect(preferences['saveGeneral']).toHaveBeenCalledTimes(1);

      refresh.resolve(branding('First'));
      await until(() => expect(button().disabled).toBe(false));
      expect(root().querySelector('app-main')?.hasAttribute('aria-busy')).toBe(false);
      expect(input.value).toBe('Second');
      expect(field('heroHeadline')).toBe(input);
      api['generalSettings'].mockResolvedValue(branding('Second'));
      submit();
      await until(() => expect(success).toHaveBeenCalledTimes(2));
      await until(() => expect(button().disabled).toBe(false));
      type(field('appTitle')!, 'Other');
      submit();
      await until(() => expect(preferences['saveGeneral']).toHaveBeenCalledTimes(3));
      expect(preferences['saveGeneral']).toHaveBeenLastCalledWith(
        expect.objectContaining({ heroHeadline: 'Second', appTitle: 'Other' })
      );
    });

    it('holds across leaving and returning, while another section saves', async () => {
      const input = await open('branding-form', 'heroHeadline', 'Hello');
      const save = deferred<void>();
      preferences['saveGeneral'].mockReturnValueOnce(save.promise);
      api['updateWorkflowPreferences'] = vi.fn().mockResolvedValue(undefined);

      type(input, 'Typed');
      submit();
      await go('workflow', 'budget', '100');
      expect(root().querySelector('button[type="submit"]')).toBeNull();
      type(field('budget')!, '250');
      await until(() => expect(api['updateWorkflowPreferences']).toHaveBeenCalledTimes(1));

      await go('branding-form', 'heroHeadline', 'Hello');
      await until(() => expect(button().disabled).toBe(true));
      type(field('appTitle')!, 'Typed on return');
      pressEnter();
      expect(preferences['saveGeneral']).toHaveBeenCalledTimes(1);

      api['generalSettings'].mockResolvedValue(branding('Typed'));
      save.resolve();
      await until(() => expect(button().disabled).toBe(false));
      submit();
      await until(() => expect(preferences['saveGeneral']).toHaveBeenCalledTimes(2));
      expect(preferences['saveGeneral']).toHaveBeenLastCalledWith(
        expect.objectContaining({ heroHeadline: 'Typed', appTitle: 'Typed on return' })
      );
    });

    it.each(['save', 'refresh'])('releases when the %s fails', async (step) => {
      const input = await open('branding-form', 'heroHeadline', 'Hello');
      const pending = deferred<never>();
      (step === 'save' ? preferences['saveGeneral'] : api['generalSettings']).mockReturnValueOnce(pending.promise);
      type(input, 'Typed');
      submit();
      await until(() => expect(button().disabled).toBe(true));
      pending.reject(new Error('refused'));
      await until(() => expect(button().disabled).toBe(false));
      expect(input.value).toBe('Typed');
    });

    it('releases a save that never answers and keeps what was typed', async () => {
      const input = await open('branding-form', 'heroHeadline', 'Hello');
      preferences['saveGeneral'].mockReturnValueOnce(deferred<void>().promise);
      vi.useFakeTimers();
      type(input, 'Typed');
      submit();
      await until(() => expect(button().disabled).toBe(true));
      await vi.advanceTimersByTimeAsync(30_000);
      await until(() => expect(button().disabled).toBe(false));
      expect(alert()!.textContent).toContain('settings.failure.save settings.failure.offline');
      expect(input.value).toBe('Typed');
    });

    it('drops the answer of a refresh that arrives after the limit and after a second save', async () => {
      const input = await open('branding-form', 'heroHeadline', 'Hello');
      const late = deferred<unknown>();
      api['generalSettings'].mockReturnValueOnce(late.promise);
      vi.useFakeTimers();
      type(input, 'First');
      submit();
      await until(() => expect(button().disabled).toBe(true));
      await vi.advanceTimersByTimeAsync(30_000);
      await until(() => expect(button().disabled).toBe(false));
      expect(success).toHaveBeenCalledTimes(1);

      api['generalSettings'].mockResolvedValue(branding('Second'));
      type(input, 'Second');
      submit();
      await until(() => expect(success).toHaveBeenCalledTimes(2));
      late.resolve(branding('First'));
      await vi.advanceTimersByTimeAsync(100);
      fixture.detectChanges();
      expect(input.value).toBe('Second');
    });
  });

  describe('General section', () => {
    const FILES = { name: '@decaf-ts/harness-files', id: 'files' };
    const byName = (name: string): HTMLInputElement => root().querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
    const panels = (): HTMLElement[] => [...root().querySelectorAll<HTMLElement>('[role="tabpanel"]')];
    const settle = async (): Promise<void> => {
      for (let turn = 0; turn < 10; turn++) {
        await new Promise((resolve) => setTimeout(resolve));
        fixture.detectChanges();
      }
    };
    const key = (input: HTMLInputElement, value: string): void => {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
    };

    beforeEach(() => {
      api['pluginStatuses'].mockResolvedValue([{ ...FILES, enabled: true }]);
      api['workspaceSettings'].mockResolvedValue(workspaceSettingsValues({ workFolder: 'notes' }));
    });

    it.each([
      ['workspace', 0], ['files', 0], ['appearance', 1], ['branding', 1], ['general', 0],
    ])('/settings/%s lands on General, tab %i, with each group in its card', async (section, tab) => {
      await open(section, 'fontSize', '14');
      expect(TestBed.inject(Router).url.split('#')[0]).toBe('/settings/general');
      expect(panels().map((panel) => panel.hidden)).toEqual([tab !== 0, tab !== 1]);
      expect(panels()[0].querySelectorAll('form')).toHaveLength(4);
      const group = (name: string): string => `settings.general.sections.${name}`;
      expect(cards(panels()[0])).toEqual([group('preferences'), group('account'), group('workspace'), group('files'), 'harness.files.extras.title']);
      expect(cards(panels()[1])).toEqual([group('appearance'), group('branding'), group('texts')]);
      expect(headings()).toEqual(['settings.menu.general']);
      expect(root().querySelector('[role="tablist"]')!.closest('.dcf-card')).toBeNull();
      expect(root().querySelector('.dcf-card .dcf-card')).toBeNull();
      const rows = [...panels()[1].querySelectorAll<HTMLElement>('ngx-decaf-harness-settings-card')].map((card) =>
        [...card.querySelectorAll('[data-testid="settings-item-label"]')].map((label) => label.textContent!.trim().split('.').at(-2))
      );
      expect(rows).toEqual([['theme', 'fontSize', 'wideFontSize'], ['harnessName', 'logo', 'favicon'], ['heroHeadline', 'heroBadge', 'appTitle']]);
      expect(panels()[0].querySelector('[data-name="fontSize"]')).toBeNull();
      expect(panels()[1].querySelector('[data-name="fontSize"]')).not.toBeNull();
      expect(field('workFolder')?.value).toBe('notes');
      expect(field('ignoreFiles')?.value).toBe('dist');
      expect(root().querySelector('button[type="submit"]')).toBeNull();
    });

    it('C56 the row of settings opens it again', async () => {
      await open('general', 'fontSize', '14');
      const button = root().querySelector<HTMLButtonElement>('[data-testid="onboarding-open"]');
      expect(button).not.toBeNull();
      const item = button!.closest('[data-testid="settings-item"]')!;
      expect(item.textContent).toContain('onboarding.settings.label');
      expect(item.textContent).toContain('onboarding.settings.description');
      expect(preferences['saveGeneral']).not.toHaveBeenCalled();
      button!.click();
      await until(() => expect(TestBed.inject(Router).url).toBe('/onboarding'));
      expect(preferences['saveGeneral']).not.toHaveBeenCalled();
    });

    it('keeps the title of a group that failed, and draws no empty card while the groups load', async () => {
      const slow = deferred<unknown>();
      api['generalSettings'].mockReturnValue(slow.promise);
      api['workspaceSettings'].mockRejectedValue(new Error('down'));
      await TestBed.inject(Router).navigateByUrl('/settings/general');
      fixture = TestBed.createComponent(SettingsHostComponent);
      const failed = (): Element | null => root().querySelector('[data-testid="settings-error"]');
      await until(() => expect(failed()).not.toBeNull());
      expect(failed()!.closest('ngx-decaf-harness-settings-card')!.querySelector('h2')!.textContent).toContain('sections.workspace');
      for (const card of root().querySelectorAll('[data-testid="settings-card-body"]'))
        expect(card.textContent!.trim()).not.toBe('');
      // One spinner per tab: the other groups wait in silence.
      expect(root().querySelectorAll('[data-testid="main-loading"]')).toHaveLength(2);
      slow.resolve(branding('Hello'));
      await until(() => expect(field('heroHeadline')?.value).toBe('Hello'));
      expect(cards(panels()[1])).toHaveLength(3);
    });

    it('saves a text when the field is left, not at each key, and only its own group', async () => {
      const input = await open('branding', 'fontSize', '14');
      key(input, '18');
      await settle();
      expect(preferences['saveGeneral']).not.toHaveBeenCalled();
      type(input, '18');
      await until(() => expect(preferences['saveGeneral']).toHaveBeenCalledWith({ fontSize: 18 }));
      await until(() => expect(success).toHaveBeenCalledTimes(1));
      expect(preferences['saveGeneral']).toHaveBeenCalledTimes(1);
      expect(preferences['saveWorkspace']).not.toHaveBeenCalled();
      expect(api['saveFilesSetting']).not.toHaveBeenCalled();
    });

    it('saves a text on Enter once', async () => {
      const input = await open('branding', 'heroHeadline', 'Hello');
      key(input, 'Typed');
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await until(() => expect(success).toHaveBeenCalledTimes(1));
      await settle();
      expect(preferences['saveGeneral']).toHaveBeenCalledTimes(1);
      expect(preferences['saveGeneral']).toHaveBeenCalledWith(expect.objectContaining({ heroHeadline: 'Typed' }));
    });

    it('saves a switch and a list at once', async () => {
      await open('general', 'fontSize', '14');
      byName('compactFolders').click();
      await until(() => expect(api['saveFilesSetting']).toHaveBeenCalledWith('compactFolders', true));
      root().querySelector<HTMLElement>('[data-name="busySend"] [role="combobox"]')!.click();
      const options = (): HTMLElement[] => [...root().querySelectorAll<HTMLElement>('[data-name="busySend"] [role="option"]')];
      await until(() => expect(options().length).toBeGreaterThan(1));
      options().find((row) => row.textContent!.includes('interrupt'))!.click();
      await until(() => expect(preferences['saveGeneral']).toHaveBeenCalledWith({ busySend: 'interrupt' }));
    });

    it('does not save an invalid value, shows its error, and still saves the others', async () => {
      const input = await open('branding', 'fontSize', '14');
      type(input, '99');
      await settle();
      expect(preferences['saveGeneral']).not.toHaveBeenCalled();
      expect(root().querySelector('[data-name="fontSize"]')!.closest('ngx-decaf-harness-settings-item')!
        .querySelector('ngx-decaf-field-error, [role="alert"]')?.textContent?.trim()).toBeTruthy();
      type(field('appTitle')!, 'Other');
      await until(() => expect(preferences['saveGeneral']).toHaveBeenCalledWith(expect.objectContaining({ appTitle: 'Other' })));
      expect(preferences['saveGeneral']).toHaveBeenCalledTimes(1);
      expect(preferences['saveGeneral']).toHaveBeenCalledWith({ appTitle: 'Other' });
      await settle();
      expect(input.value).toBe('99');
    });

    it('sends the values changed during a save after it, also when the page was left', async () => {
      const input = await open('branding', 'heroHeadline', 'Hello');
      const save = deferred<void>();
      preferences['saveGeneral'].mockReturnValueOnce(save.promise);
      type(input, 'First');
      await until(() => expect(preferences['saveGeneral']).toHaveBeenCalledTimes(1));
      type(input, 'Second');
      type(field('appTitle')!, 'Other');
      await TestBed.inject(Router).navigateByUrl('/settings/workflow');
      await until(() => expect(field('budget')?.value).toBe('100'));
      save.resolve();
      await until(() => expect(preferences['saveGeneral']).toHaveBeenCalledTimes(2));
      expect(preferences['saveGeneral']).toHaveBeenLastCalledWith(
        expect.objectContaining({ heroHeadline: 'Second', appTitle: 'Other' })
      );
    });

    it('keeps the failure on screen with the typed value until it is saved', async () => {
      const input = await open('branding', 'heroHeadline', 'Hello');
      preferences['saveGeneral'].mockRejectedValueOnce(new Error('save refused'));
      type(input, 'Typed');
      await until(() => expect(alert()?.textContent).toContain('save refused'));
      await settle();
      // One for the whole page, whichever of its groups failed.
      expect(root().querySelectorAll('ngx-decaf-harness-settings-failure')).toHaveLength(1);
      expect(alert()).not.toBeNull();
      expect(input.value).toBe('Typed');
      alert()!.querySelector('button')!.click();
      await until(() => expect(preferences['saveGeneral']).toHaveBeenCalledTimes(2));
      await until(() => expect(alert()).toBeNull());
    });

    it('shows a refused field in its row', async () => {
      await open('general', 'fontSize', '14');
      preferences['saveWorkspace'].mockRejectedValue(new Error('Work folder must be a relative path'));
      type(field('workFolder')!, '/abs');
      await until(() =>
        expect(root().querySelector('[data-name="workFolder"]')!.closest('ngx-decaf-harness-settings-item')!.textContent)
          .toContain('Work folder must be a relative path')
      );
      await settle();
      expect(preferences['saveWorkspace']).toHaveBeenCalledTimes(1);
      expect([alert(), failure.mock.calls]).toEqual([null, []]);
    });

    it('keeps what was typed in a tab after visiting the other', async () => {
      const input = await open('general', 'workFolder', 'notes');
      key(input, 'typed');
      const tabs = (): HTMLElement[] => [...root().querySelectorAll<HTMLElement>('[role="tab"]')];
      tabs()[1].click();
      await until(() => expect(panels()[0].hidden).toBe(true));
      tabs()[0].click();
      await until(() => expect(panels()[0].hidden).toBe(false));
      expect(field('workFolder')).toBe(input);
      expect(input.value).toBe('typed');
    });

    it('shows no switch for the core and workspaces plugins, whatever their status says', async () => {
      api['pluginStatuses'].mockResolvedValue([
        { name: '@decaf-ts/harness-core', id: 'core', enabled: false },
        { name: '@decaf-ts/harness-workspaces', id: 'workspaces', enabled: false },
        { ...FILES, enabled: true },
      ]);
      await open('general', 'workFolder', 'notes');
      await until(() => expect(field('fontSize')?.value).toBe('14'));
      expect(root().querySelector('[data-testid="settings-off"]')).toBeNull();
      expect(root().querySelectorAll('input[name="enabled"]')).toHaveLength(1);
    });

    it('opens with the Files plugin off, and reads its values when it is switched on', async () => {
      api['pluginStatuses'].mockResolvedValue([{ ...FILES, enabled: false }]);
      const input = await open('general', 'workFolder', 'notes');
      // The section hides the renderer around a row declared as a settings item.
      const hidden = (name: string): boolean => !!root().querySelector(`[data-name="${name}"]`)!.closest('[hidden]');
      await until(() => expect(hidden('ignoreFiles')).toBe(true));
      expect(hidden('workFolder')).toBe(false);
      expect(api['filesSettings']).not.toHaveBeenCalled();
      type(input, 'other');
      api['workspaceSettings'].mockResolvedValue(workspaceSettingsValues({ workFolder: 'other' }));
      api['setPluginEnabled'].mockResolvedValue({ ...FILES, enabled: true });
      api['pluginStatuses'].mockResolvedValue([{ ...FILES, enabled: true }]);
      byName('enabled').click();
      await until(() => expect(hidden('ignoreFiles')).toBe(false));
      await until(() => expect(field('ignoreFiles')?.value).toBe('dist'));
      expect(input.value).toBe('other');
      expect(api['saveFilesSetting']).not.toHaveBeenCalled();
    });
  });

  describe('pages kept by the router outlet', () => {
    const go = (section: string): Promise<boolean> => TestBed.inject(Router).navigateByUrl(`/settings/${section}`);
    const menuUrls = (): unknown[] | undefined => TestBed.inject(MenuService).items()?.map((item) => item.url);
    let kept: ComponentFixture<SettingsHostComponent>;
    let left: ComponentFixture<SettingsHostComponent>;

    /** Opens branding, then workflow in a second page while the first one stays mounted. */
    async function openTwoPages(): Promise<void> {
      await open('branding-form', 'heroHeadline', 'Hello');
      kept = fixture;
      await go('workflow');
      left = TestBed.createComponent(SettingsHostComponent);
      fixture = left;
      await until(() => expect(field('budget')?.value).toBe('100'));
    }

    afterEach(() => {
      kept.destroy();
      left.destroy();
    });

    it('loads a section once per navigation', async () => {
      await openTwoPages();
      expect(api['workflowPreferences']).toHaveBeenCalledTimes(1);
      api['generalSettings'].mockClear();
      await go('branding-form');
      fixture = kept;
      await until(() => expect(field('heroHeadline')?.value).toBe('Hello'));
      expect(api['generalSettings']).toHaveBeenCalledTimes(1);
    });

    it('never replaces the form with the values of an older load', async () => {
      await openTwoPages();
      const late = deferred<unknown>();
      api['generalSettings'].mockResolvedValueOnce(branding('Newest')).mockReturnValueOnce(late.promise);
      await go('branding-form');
      fixture = kept;
      await until(() => expect(field('heroHeadline')?.value).toBe('Newest'));
      const shown = field('heroHeadline');
      late.resolve(branding('Older'));
      for (let turn = 0; turn < 10; turn++) {
        await new Promise((resolve) => setTimeout(resolve));
        fixture.detectChanges();
      }
      expect(field('heroHeadline')).toBe(shown);
      expect(field('heroHeadline')?.value).toBe('Newest');
    });

    it('keeps the settings menu when the page left behind is destroyed', async () => {
      await openTwoPages();
      await go('branding-form');
      await new Promise((resolve) => setTimeout(resolve));
      left.destroy();
      expect(menuUrls() ?? []).toContain('/settings/workflow');
      await TestBed.inject(Router).navigateByUrl('/home');
      expect(menuUrls()).toBeUndefined();
    });
  });

  describe('section of the server catalogue', () => {
    const section = { pluginId: 'terminal', id: 'terminal.settings', title: 'Shells', order: 60, enabled: true };
    const terminal = (enabled: boolean) => ({ id: 'terminal', name: '@decaf-ts/harness-terminal', enabled });
    const menu = (): (string | undefined)[] =>
      TestBed.inject(MenuService).items()?.map(({ label }) => label) ?? [];
    const enabledSwitch = (): HTMLInputElement | null => root().querySelector('input[name="enabled"]');
    let send: Mock;

    /** Publishes what the server answers from now on. */
    function serve(enabled: boolean): void {
      api['pluginStatuses'].mockResolvedValue([terminal(enabled)]);
      api['uiContributions'].mockResolvedValue({ settings: [{ ...section, enabled }] });
    }

    async function mount(key: string): Promise<void> {
      await TestBed.inject(Router).navigateByUrl(`/settings/${key}`);
      fixture = TestBed.createComponent(SettingsHostComponent);
      fixture.detectChanges();
    }

    beforeEach(() => {
      send = vi.fn(async () => new Response(JSON.stringify({ shell: '/bin/zsh', fontSize: 12, approvalTimeoutMs: 30000 })));
      vi.stubGlobal('fetch', send);
    });

    it('is in the menu with the title of the catalogue, and opens its form when the plugin is on', async () => {
      serve(true);
      await mount('terminal');
      await until(() => expect(field('shell')?.value).toBe('/bin/zsh'));
      expect(menu()).toContain('Shells');
      expect(headings()).toEqual(['Shells']);
    });

    it('is in the menu with the plugin off, and opens its form when the plugin is turned on elsewhere', async () => {
      serve(false);
      await mount('terminal');
      await until(() => expect(field('shell')?.disabled).toBe(true));
      expect(menu()).toContain('Shells');
      expect(send).not.toHaveBeenCalled();
      serve(true);
      catalogueFrame();
      await until(() => expect(field('shell')?.value).toBe('/bin/zsh'));
    });

    it('saves a field of a plugin section when it is left, with no Update button', async () => {
      serve(true);
      await mount('terminal');
      await until(() => expect(field('shell')?.value).toBe('/bin/zsh'));
      expect(root().querySelector('button[type="submit"]')).toBeNull();
      const puts = (): unknown[] => send.mock.calls.filter(([, init]) => init?.method === 'PUT');
      typing(field('shell')!, '/bin/fish');
      expect(puts()).toHaveLength(0);
      type(field('shell')!, '/bin/fish');
      await until(() => expect(success).toHaveBeenCalledTimes(1));
      expect(puts()).toHaveLength(1);
      expect(JSON.parse((send.mock.calls.find(([, init]) => init?.method === 'PUT')![1] as RequestInit).body as string)).toEqual(
        expect.objectContaining({ shell: '/bin/fish' })
      );
    });

    it('keeps the open form and what was typed when the catalogue changes, and moves only the switch', async () => {
      serve(true);
      await mount('terminal');
      await until(() => expect(field('shell')?.value).toBe('/bin/zsh'));
      const input = field('shell')!;
      const reads = send.mock.calls.length;
      typing(input, '/bin/fish');
      api['pluginStatuses'].mockResolvedValue([terminal(false)]);
      api['uiContributions'].mockResolvedValue({ settings: [{ ...section, title: 'Consoles', enabled: false }] });
      catalogueFrame();
      await until(() => {
        expect(menu()).toContain('Consoles');
        expect(enabledSwitch()?.checked).toBe(false);
      });
      expect(field('shell')).toBe(input);
      expect(input.value).toBe('/bin/fish');
      expect(send.mock.calls.length).toBe(reads);
    });

    it('leaves the other sections working when the catalogue cannot be read, and tries again on demand', async () => {
      api['uiContributions'].mockRejectedValue(new Error('catalogue down'));
      await mount('branding-form');
      await until(() => expect(field('heroHeadline')?.value).toBe('Hello'));
      expect(menu()).toContain('settings.menu.general');
      expect(menu()).not.toContain('Workflow');
      expect(menu()).not.toContain('Shells');

      await TestBed.inject(Router).navigateByUrl('/settings/terminal');
      await until(() =>
        expect(root().querySelector('[data-testid="settings-error"]')?.textContent).toContain('catalogue down')
      );
      serve(true);
      root().querySelector<HTMLButtonElement>('[data-testid="settings-retry"] button')!.click();
      await until(() => expect(field('shell')?.value).toBe('/bin/zsh'));
    });

    it('says that a section nobody lists was not found', async () => {
      await mount('terminal');
      await until(() => expect(root().querySelector('[data-testid="settings-not-found"]')).not.toBeNull());
    });

    it('refuses a blank required number instead of saving 0, and saves the number typed after it', async () => {
      serve(true);
      await mount('terminal');
      await until(() => expect(field('approvalTimeoutMs')?.value).toBe('30000'));
      const input = field('approvalTimeoutMs')!;
      const row = input.closest('ngx-decaf-harness-settings-item')!;
      const puts = (): unknown[] => send.mock.calls.filter(([, init]) => init?.method === 'PUT');
      const error = (): string | undefined =>
        row.querySelector('ngx-decaf-field-error, [role="alert"]')?.textContent?.trim();

      type(input, '');
      expect(puts()).toHaveLength(0);
      await until(() => expect(error()).toBeTruthy());
      expect(input.value).toBe('');

      type(input, '15000');
      await until(() => expect(puts()).toHaveLength(1));
      expect(JSON.parse((puts()[0] as [unknown, RequestInit])[1].body as string)).toEqual(
        expect.objectContaining({ approvalTimeoutMs: 15000 })
      );
      await until(() => expect(success).toHaveBeenCalledTimes(1));
    });

    it('counts spaces as blank on a required number', async () => {
      serve(true);
      await mount('terminal');
      await until(() => expect(field('approvalTimeoutMs')?.value).toBe('30000'));
      const input = field('approvalTimeoutMs')!;
      const form = fixture.debugElement.query(By.directive(DcfHarnessSettingsFormComponent))
        .componentInstance as DcfHarnessSettingsFormComponent;
      const control = form.resolvedFormGroup.get('approvalTimeoutMs')!;
      const row = input.closest('ngx-decaf-harness-settings-item')!;
      const puts = (): unknown[] => send.mock.calls.filter(([, init]) => init?.method === 'PUT');

      control.setValue('   ');
      fixture.detectChanges();
      expect(control.value).toBe('   ');
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      fixture.detectChanges();
      expect(control.value).toBeUndefined();
      expect(control.invalid).toBe(true);
      await until(() => expect(row.querySelector('ngx-decaf-field-error, [role="alert"]')?.textContent?.trim()).toBeTruthy());
      expect(puts()).toHaveLength(0);
    });

    it('saves 0 only when 0 is typed', async () => {
      serve(true);
      await mount('terminal');
      await until(() => expect(field('approvalTimeoutMs')?.value).toBe('30000'));
      const input = field('approvalTimeoutMs')!;
      const puts = (): unknown[] => send.mock.calls.filter(([, init]) => init?.method === 'PUT');

      type(input, '0');
      await until(() => expect(puts()).toHaveLength(1));
      expect(JSON.parse((puts()[0] as [unknown, RequestInit])[1].body as string)).toEqual(
        expect.objectContaining({ approvalTimeoutMs: 0 })
      );
      await until(() => expect(success).toHaveBeenCalledTimes(1));
    });

    it('keeps a stored 0 valid and does not send it again', async () => {
      serve(true);
      send.mockImplementation(async (_url: string, init?: RequestInit) => {
        const stored = { shell: '/bin/zsh', fontSize: 12, approvalTimeoutMs: 0 };
        return new Response(JSON.stringify(init?.method === 'PUT' ? { ...stored, ...JSON.parse(init.body as string) } : stored));
      });
      await mount('terminal');
      await until(() => expect(field('approvalTimeoutMs')?.value).toBe('0'));
      const input = field('approvalTimeoutMs')!;
      expect(input.closest('ngx-decaf-harness-settings-item')!.querySelector('ngx-decaf-field-error, [role="alert"]')).toBeNull();
      const puts = (): unknown[] => send.mock.calls.filter(([, init]) => init?.method === 'PUT');

      type(field('shell')!, '/bin/fish');
      await until(() => expect(puts()).toHaveLength(1));
      const body = JSON.parse((puts()[0] as [unknown, RequestInit])[1].body as string);
      expect(body).toEqual(expect.objectContaining({ shell: '/bin/fish' }));
      expect(body).not.toHaveProperty('approvalTimeoutMs');
      await until(() => expect(success).toHaveBeenCalledTimes(1));
    });

    it('saves nothing while a number is cleared to type another', async () => {
      serve(true);
      await mount('terminal');
      await until(() => expect(field('approvalTimeoutMs')?.value).toBe('30000'));
      const input = field('approvalTimeoutMs')!;
      const puts = (): unknown[] => send.mock.calls.filter(([, init]) => init?.method === 'PUT');

      typing(input, '');
      typing(input, '1');
      typing(input, '15');
      expect(puts()).toHaveLength(0);
      type(input, '15000');
      await until(() => expect(puts()).toHaveLength(1));
      expect(JSON.parse((puts()[0] as [unknown, RequestInit])[1].body as string)).toEqual(
        expect.objectContaining({ approvalTimeoutMs: 15000 })
      );
      await until(() => expect(success).toHaveBeenCalledTimes(1));
    });

    it('shows the required error when a visited or saved field is cleared', async () => {
      serve(true);
      await mount('terminal');
      await until(() => expect(field('approvalTimeoutMs')?.value).toBe('30000'));
      const input = field('approvalTimeoutMs')!;
      const row = input.closest('ngx-decaf-harness-settings-item')!;
      const error = (): string | undefined =>
        row.querySelector('ngx-decaf-field-error, [role="alert"]')?.textContent?.trim();
      const puts = (): unknown[] => send.mock.calls.filter(([, init]) => init?.method === 'PUT');

      // visited: focus, leave the field, come back and clear it
      input.focus();
      input.blur();
      input.dispatchEvent(new Event('change', { bubbles: true }));
      fixture.detectChanges();
      type(input, '');
      await until(() => expect(error()).toBeTruthy());
      expect(input.value).toBe('');
      expect(puts()).toHaveLength(0);

      // saved once, then cleared
      type(input, '15000');
      await until(() => expect(puts()).toHaveLength(1));
      await until(() => expect(success).toHaveBeenCalledTimes(1));
      type(input, '');
      await until(() => expect(error()).toBeTruthy());
      expect(puts()).toHaveLength(1);
      expect(input.value).toBe('');

      // cleared again with Enter after a fresh value
      type(input, '16000');
      await until(() => expect(puts()).toHaveLength(2));
      await until(() => expect(success).toHaveBeenCalledTimes(2));
      typing(input, '');
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      fixture.detectChanges();
      await until(() => expect(error()).toBeTruthy());
      expect(puts()).toHaveLength(2);
    });

    it('normalises a blank number written without events when the field commits', async () => {
      serve(true);
      await mount('terminal');
      await until(() => expect(field('approvalTimeoutMs')?.value).toBe('30000'));
      const input = field('approvalTimeoutMs')!;
      const row = input.closest('ngx-decaf-harness-settings-item')!;
      const error = (): string | undefined =>
        row.querySelector('ngx-decaf-field-error, [role="alert"]')?.textContent?.trim();
      const puts = (): unknown[] => send.mock.calls.filter(([, init]) => init?.method === 'PUT');
      const form = fixture.debugElement.query(By.directive(DcfHarnessSettingsFormComponent))
        .componentInstance as DcfHarnessSettingsFormComponent;
      const control = form.resolvedFormGroup.get('approvalTimeoutMs')!;

      control.setValue('   ', { emitEvent: false });
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      fixture.detectChanges();
      await until(() => expect(error()).toBeTruthy());
      expect(control.value).toBeUndefined();
      expect(control.invalid).toBe(true);
      expect(puts()).toHaveLength(0);
    });
  });

  describe('Git page with the webhooks tab', () => {
    const git = (enabled: boolean) => ({ name: '@decaf-ts/harness-git', id: 'git', enabled });
    const webhook = (enabled: boolean) => ({ name: '@decaf-ts/harness-webhook', id: 'webhook', enabled });
    const panels = (): HTMLElement[] => [...root().querySelectorAll<HTMLElement>('[role="tabpanel"]')];
    const tabs = (): HTMLElement[] => [...root().querySelectorAll<HTMLElement>('[role="tab"]')];
    const live = (tab: number, name: string): boolean | undefined => {
      const input = panels()[tab].querySelector<HTMLInputElement>(`[data-name="${name}"] input`);
      return input ? !input.disabled : undefined;
    };
    const active = (tab: number): boolean | undefined => panels()[tab].querySelector<HTMLInputElement>('input[name="enabled"]')?.checked;
    const source = (): HTMLInputElement | null => field('source');
    const hooks = { enabled: false, source: 'primary', path: '/webhooks/github/primary', secretEnv: 'HOOK', maxBodyBytes: 2048 };
    let send: Mock;

    function states(gitOn: boolean, webhookOn: boolean): void {
      api['pluginStatuses'].mockResolvedValue([git(gitOn), webhook(webhookOn)]);
      api['uiContributions'].mockResolvedValue({
        settings: [{ pluginId: 'git', id: 'git.settings', title: 'Git', order: 10, enabled: gitOn }],
      });
    }

    async function mount(path: string): Promise<void> {
      await TestBed.inject(Router).navigateByUrl(path);
      fixture = TestBed.createComponent(SettingsHostComponent);
      await until(() => expect(panels()).toHaveLength(2));
    }

    beforeEach(() => {
      send = vi.fn(async (url: string) => {
        if (url.endsWith('/webhooks/settings')) return new Response(JSON.stringify({ settings: hooks, rules: ['r1'] }));
        if (url.endsWith('/ai/providers')) return new Response('[]');
        return new Response(JSON.stringify({ worktreesPath: '.trees', commitAiEnabled: true, commitModel: 'default' }));
      });
      vi.stubGlobal('fetch', send);
    });

    const asked = (route: string): boolean => send.mock.calls.some(([url]) => String(url).endsWith(route));

    it.each([
      [true, true], [true, false], [false, true], [false, false],
    ])('git %s and webhook %s: each tab shows its own row and its form, live or disabled', async (gitOn, webhookOn) => {
      states(gitOn, webhookOn);
      await mount('/settings/git');
      await until(() => {
        expect([active(0), active(1)]).toEqual([gitOn, webhookOn]);
        expect([live(0, 'worktreesPath'), live(1, 'source')]).toEqual([gitOn, webhookOn]);
      });
      expect(panels().map((panel) => panel.hidden)).toEqual([false, true]);
      expect(asked('/git/settings')).toBe(gitOn);
      expect(asked('/webhooks/settings')).toBe(webhookOn);
      expect(headings()).toEqual(['Git']);
      expect(tabs().map((tab) => tab.textContent!.trim())).toEqual(['Git', 'settings.webhooks.tab']);
      expect(TestBed.inject(MenuService).items()?.map(({ url }) => url)).not.toContain('/settings/webhooks');
    });

    it('/settings/webhooks opens the Git page on the webhooks tab', async () => {
      states(true, true);
      await mount('/settings/webhooks');
      expect(TestBed.inject(Router).url).toBe('/settings/git#webhooks');
      await until(() => expect(source()?.value).toBe('primary'));
      expect(panels().map((panel) => panel.hidden)).toEqual([true, false]);
    });

    it('keeps what was typed in a tab, also after turning on and saving the other', async () => {
      states(true, false);
      await mount('/settings/git');
      await until(() => expect(field('worktreesPath')?.value).toBe('.trees'));
      const typed = field('worktreesPath')!;
      typing(typed, 'typed');
      api['setPluginEnabled'].mockResolvedValue(webhook(true));
      api['pluginStatuses'].mockResolvedValue([git(true), webhook(true)]);
      tabs()[1].click();
      panels()[1].querySelector<HTMLInputElement>('input[name="enabled"]')!.click();
      await until(() => expect(live(1, 'source')).toBe(true));
      expect(api['setPluginEnabled']).toHaveBeenCalledWith('@decaf-ts/harness-webhook', true);
      expect(panels()[1].querySelector('button[type="submit"]')).toBeNull();
      type(source()!, 'secondary');
      await until(() => expect(success).toHaveBeenCalledTimes(2));
      expect(send.mock.calls.filter(([url, init]) => init?.method === 'PUT' && String(url).endsWith('/git/settings'))).toHaveLength(0);
      tabs()[0].click();
      await until(() => expect(panels()[0].hidden).toBe(false));
      expect(field('worktreesPath')).toBe(typed);
      expect(typed.value).toBe('typed');
    });

    it('turns the webhook plugin off from its tab, and keeps what was typed in the git one', async () => {
      states(true, true);
      await mount('/settings/git');
      await until(() => expect(field('worktreesPath')?.value).toBe('.trees'));
      await until(() => expect(source()?.value).toBe('primary'));
      const typed = field('worktreesPath')!;
      typing(typed, 'typed');
      const toggle = panels()[1].querySelector<HTMLInputElement>('input[name="enabled"]')!;
      expect(toggle.checked).toBe(true);
      api['setPluginEnabled'].mockResolvedValue(webhook(false));
      api['pluginStatuses'].mockResolvedValue([git(true), webhook(false)]);
      toggle.click();
      await until(() => expect(success).toHaveBeenCalledTimes(1));
      expect(api['setPluginEnabled']).toHaveBeenCalledWith('@decaf-ts/harness-webhook', false);
      expect(field('worktreesPath')).toBe(typed);
      expect(typed.value).toBe('typed');
    });

    it('moves the switch of the git tab when the plugin is turned off elsewhere, and keeps the text', async () => {
      states(true, true);
      await mount('/settings/git');
      await until(() => expect(field('worktreesPath')?.value).toBe('.trees'));
      const typed = field('worktreesPath')!;
      typing(typed, 'typed');
      states(false, true);
      catalogueFrame();
      await until(() => expect(panels()[0].querySelector<HTMLInputElement>('input[name="enabled"]')!.checked).toBe(false));
      expect(field('worktreesPath')).toBe(typed);
      expect(typed.value).toBe('typed');
    });
  });

  describe('providers settings', () => {
    it('[C22] offers to enable the plugin while it is off, and reads nothing from it', async () => {
      const list = vi.fn().mockResolvedValue([]);
      TestBed.overrideProvider(PROVIDERS_TRANSPORT, { useValue: { list, getDefault: list } });
      api['pluginStatuses'].mockResolvedValue([
        { id: 'providers', name: '@decaf-ts/harness-providers', enabled: false },
      ]);
      await TestBed.inject(Router).navigateByUrl('/settings/providers');
      fixture = TestBed.createComponent(SettingsHostComponent);
      await until(() => expect(root().querySelector('[data-testid="settings-off"]')).not.toBeNull());
      expect(root().querySelector('[data-testid="settings-off"] [role="switch"], [data-testid="settings-off"] input')).not.toBeNull();
      expect(root().querySelector('ngx-decaf-harness-providers-list')).toBeNull();
      // The states of a section have the heading of the page and a card.
      expect(headings()).toEqual(['settings.menu.providers']);
      expect(cards()).toEqual([null]);
      expect(list).not.toHaveBeenCalled();
    });

    it('draws the screen with its own title and frame, without those of the page', async () => {
      const list = vi.fn().mockResolvedValue([]);
      TestBed.overrideProvider(PROVIDERS_TRANSPORT, { useValue: { list } });
      api['pluginStatuses'].mockResolvedValue([
        { id: 'providers', name: '@decaf-ts/harness-providers', enabled: true },
      ]);
      await TestBed.inject(Router).navigateByUrl('/settings/providers');
      fixture = TestBed.createComponent(SettingsHostComponent);
      await until(() => expect(root().querySelector('[data-testid="provider-empty"]')).not.toBeNull());
      expect(root().querySelector('[role="tablist"]')).not.toBeNull();
      expect(root().querySelector('[data-testid="settings-page-title"]')).toBeNull();
      expect(cards()).toEqual([]);
    });
  });

  describe('skills settings', () => {
    it('draws the preferences and the list again when the section is opened again', async () => {
      const preferences = { catalogDescriptionMaxLength: 500, excludedSkills: [], customRoots: ['/a'], watch: true };
      TestBed.overrideProvider(SKILL_LIBRARY_TRANSPORT, {
        useValue: {
          skillLibrary: vi.fn().mockResolvedValue([]),
          skillPreferences: vi.fn().mockResolvedValue(preferences),
        },
      });
      api['pluginStatuses'].mockResolvedValue([{ id: 'skills', name: '@decaf-ts/harness-skills', enabled: true }]);
      for (let visit = 0; visit < 2; visit += 1) {
        await TestBed.inject(Router).navigateByUrl('/settings/skills');
        fixture = TestBed.createComponent(SettingsHostComponent);
        await until(() => expect(root().querySelector<HTMLInputElement>('[data-testid="settings-folder-root-0"] input')?.value).toBe('/a'));
        await until(() => expect(root().querySelector('[data-testid="skills-empty"]')).not.toBeNull());
        await new Promise((resolve) => setTimeout(resolve, 50));
        fixture.destroy();
        await TestBed.inject(Router).navigateByUrl('/settings/general');
      }
    });
  });

  it('draws a layout that says so while its plugin is off, with the row in its first card, and turns it on in place', async () => {
    const status = (enabled: boolean) => ({ id: 'skills', name: '@decaf-ts/harness-skills', enabled });
    const layout = new SkillsLayoutModel().constructor as { drawnWhileOff?: boolean };
    layout.drawnWhileOff = true;
    try {
      TestBed.overrideProvider(SKILL_LIBRARY_TRANSPORT, {
        useValue: { skillLibrary: vi.fn().mockResolvedValue([]), skillPreferences: vi.fn().mockRejectedValue(new Error('off')) },
      });
      api['pluginStatuses'].mockResolvedValue([status(false)]);
      await TestBed.inject(Router).navigateByUrl('/settings/skills');
      fixture = TestBed.createComponent(SettingsHostComponent);
      const active = (): HTMLInputElement | null => root().querySelector('input[name="enabled"]');
      await until(() => expect(active()?.checked).toBe(false));
      expect(root().querySelector('[data-testid="settings-off"]')).toBeNull();
      expect(root().querySelector('.dcf-card')!.contains(active())).toBe(true);
      expect(root().querySelectorAll('input[name="enabled"]')).toHaveLength(1);
      const list = root().querySelector('ngx-decaf-harness-skills-list');
      api['setPluginEnabled'].mockResolvedValue(status(true));
      api['pluginStatuses'].mockResolvedValue([status(true)]);
      active()!.click();
      await until(() => expect(success).toHaveBeenCalledTimes(1));
      await until(() => expect(root().querySelector('[data-testid="settings-active"] [role="status"]')!.textContent!.trim()).toBe('settings.active.on'));
      expect([active()!.checked, root().querySelector('ngx-decaf-harness-skills-list') === list]).toEqual([true, true]);
    } finally {
      delete layout.drawnWhileOff;
    }
  });

  describe('focus of Update', () => {
    const button = (): HTMLButtonElement => root().querySelector<HTMLButtonElement>('button[type="submit"]')!;

    it.each([
      ['returns to Update when it had it', true],
      ['stays on a field focused meanwhile', false],
    ])('%s', async (_name, expected) => {
      const input = await open('branding-form', 'heroHeadline', 'Hello');
      document.body.appendChild(fixture.nativeElement);
      const save = deferred<void>();
      preferences['saveGeneral'].mockReturnValueOnce(save.promise);
      button().focus();
      submit();
      await until(() => expect(button().disabled).toBe(true));
      // The browser moves the focus to the body when the focused button is disabled; jsdom does not.
      input.focus();
      if (expected) input.blur();
      save.resolve();
      await until(() => expect(button().disabled).toBe(false));
      await until(() => expect(document.activeElement).toBe(expected ? button() : input));
    });
  });
});
