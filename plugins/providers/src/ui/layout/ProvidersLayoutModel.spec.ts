/**
 * @module harness-providers/ui/layout/ProvidersLayoutModel.spec
 * @summary The providers screen drawn for real from its layout model: the tabs, the form that is the
 * model `CustomProvider`, and the models with their window, driven as a user does.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Component } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateParser, TranslateService, provideTranslateService } from '@ngx-translate/core';
import { AngularEngineKeys, DcfRendererComponent, I18nParser, NgxMediaService } from '@decaf-ts/for-angular';
import { harnessProvidersListTheme } from '../components/list/theme';
import { harnessProvidersModelsTheme } from '../components/models/theme';
import { harnessProvidersPaneTheme } from '../components/pane/theme';
import { en as appEn, pt as appPt } from '../../../../../src/ui/harness/testing/catalogs';
import pluginEn from '../i18n/en.json';
import pluginPt from '../i18n/pt.json';
import { DcfHarnessProvidersPaneComponent } from '../components/pane/pane.component';
import { DcfHarnessProvidersModelsComponent } from '../components/models/models.component';
import { DcfHarnessProvidersService } from '../services/providers.service';
import { PROVIDERS_TRANSPORT } from '../transport/providers.transport';
import { ProvidersLayoutModel } from './ProvidersLayoutModel';

@Component({
  standalone: true,
  imports: [DcfRendererComponent],
  template: '<ngx-decaf-renderer [model]="layout" />',
})
class HostComponent {
  readonly layout = new ProvidersLayoutModel();
}

/** The texts as the application shows them: those of the plugin under its own. */
const withPlugin = (app: any, plugin: typeof pluginEn) => ({
  ...app,
  harness: { ...app['harness'], ai: { ...app['harness'].ai, providers: { ...plugin.harness.ai.providers, ...app['harness'].ai.providers } } },
});
const en = withPlugin(appEn, pluginEn);
const pt = withPlugin(appPt, pluginPt);

const provider = (id: string, more: Record<string, unknown> = {}) => ({
  id,
  label: `Provider ${id}`,
  baseUrl: `https://${id}.test/v1`,
  protocol: 'openai-completions',
  models: [{ id: 'alpha', contextWindow: 1000 }, { id: 'beta' }],
  defaultModel: 'alpha',
  enabled: true,
  hasCredential: true,
  createdAt: 1,
  updatedAt: 1,
  ...more,
});

describe('providers settings', () => {
  let fixture: ComponentFixture<HostComponent>;
  let rows: ReturnType<typeof provider>[];
  let transport: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    rows = [];
    transport = {
      list: vi.fn(async () => [...rows]),
      create: vi.fn(async ({ apiKey, ...body }) => {
        rows.push(provider('new', { ...body, hasCredential: !!apiKey }));
        return rows.at(-1);
      }),
      update: vi.fn(async (id, sent) => {
        const body = { ...sent };
        delete body.apiKey;
        rows = rows.map((row) => (row.id === id ? { ...row, ...body } : row));
        return rows.find((row) => row.id === id);
      }),
      remove: vi.fn(async (id) => {
        rows = rows.filter((row) => row.id !== id);
      }),
      test: vi.fn(async () => ({ ok: true, latencyMs: 12, models: 2 })),
      models: vi.fn(),
      testModel: vi.fn(async () => ({ ok: true, latencyMs: 7 })),
      pinnedSessions: vi.fn(async () => []),
      getDefault: vi.fn(async () => undefined),
      setDefault: vi.fn(async (provider, model) => ({ provider, model, updatedAt: 1 })),
    };
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        provideRouter([]),
        provideTranslateService({ parser: { provide: TranslateParser, useClass: I18nParser } }),
        { provide: PROVIDERS_TRANSPORT, useValue: transport },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  /** The dialogs may sit outside the host. */
  const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null =>
    document.querySelector<T>(selector);
  const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
  const until = (check: () => void): Promise<void> =>
    vi.waitFor(() => {
      fixture.detectChanges();
      check();
    }, 4000);
  /** Lets the pending requests, renders and focus moves of one action finish. */
  const settle = async (): Promise<void> => {
    for (let turn = 0; turn < 2; turn += 1) {
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  };
  /** A button of the layout model, found by its text. */
  const press = async (text: string): Promise<void> => {
    all('button').find((button) => button.textContent!.trim() === text)!.click();
    await settle();
  };
  const click = async (testId: string, scope = ''): Promise<void> => {
    const host = find(`${scope}[data-testid="${testId}"]`)!;
    (host.querySelector<HTMLElement>('button') ?? host).click();
    await settle();
  };
  const input = (name: string, scope = ''): HTMLInputElement => find<HTMLInputElement>(`${scope}input[name="${name}"]`)!;
  /** Types and leaves the field, as a user does. */
  const type = async (field: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<void> => {
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    field.dispatchEvent(new Event('blur'));
    await settle();
  };
  const win = '[data-testid="provider-model-window"] ';
  const submitWindow = async (): Promise<void> => {
    find(`${win}form`)!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await settle();
  };
  const tabs = (): string[] => all('[role="tab"] [data-name]').map((name) => name.textContent!.trim());
  const dots = (): string[] => all('[role="tab"] [data-status]').map((dot) => dot.dataset['status']!);
  const modelIds = (): string[] => all('[data-testid="provider-model-row"]').map((row) => row.dataset['model']!);
  const switchOf = (testId: string, scope = ''): HTMLInputElement =>
    find<HTMLInputElement>(`${scope}[data-testid="${testId}"] input[type="checkbox"]`)!;
  const flip = async (box: HTMLInputElement): Promise<void> => {
    box.click();
    await settle();
  };
  const addModel = async (id: string, more: Record<string, string> = {}): Promise<void> => {
    await click('provider-models-add');
    await until(() => expect(input('id', win)).not.toBeNull());
    await type(input('id', win), id);
    for (const [name, value] of Object.entries(more))
      await type(find<HTMLInputElement>(`${win}[name="${name}"]`)!, value);
    await submitWindow();
  };

  async function open(...saved: ReturnType<typeof provider>[]): Promise<void> {
    // The service outlives the screen.
    rows = saved;
    fixture = TestBed.createComponent(HostComponent);
    document.body.appendChild(fixture.nativeElement);
    await until(() => {
      expect(find('input[name="baseUrl"]')).not.toBeNull();
      expect(find(saved.length ? '[role="tab"][aria-selected="true"]' : '[data-testid="provider-empty"]')).not.toBeNull();
      // Filled, or hidden with nothing to fill.
      expect(saved.length ? input('baseUrl').value : find('form')!.hidden).toBeTruthy();
    });
  }

  it('shows the title, the empty state and no card of the settings page', async () => {
    await open();
    expect(find('[role="heading"][aria-level="1"]')!.textContent).toContain('Providers');
    expect(pt['harness'].ai.providers.heading).toBe('Provedores');
    expect(find('form')!.hidden).toBe(true);
    expect(find('[role="tab"]')).toBeNull();
    expect(ProvidersLayoutModel.ownCard).toBe(true);
    expect(root().textContent).not.toContain('harness.ai.');
  });

  it('lays the list and the selected provider out as one quarter and three quarters of one row', async () => {
    await open(provider('acme'));
    const list = find('ngx-decaf-harness-providers-list')!;
    const column = list.closest('ngx-decaf-col')!;
    const grid = column.parentElement!;
    const columns = [...grid.children];
    expect(grid.tagName).toBe('NGX-DECAF-GRID');
    expect(grid.classList).toContain('dcf-grid-divider');
    // The library line, in the border colour of the theme; the frame is the section around the grid.
    expect(grid.classList).toContain('[&>*::before]:border-[var(--dcf-harness-color-border)]!');
    const frame = grid.closest('ngx-decaf-section')!.firstElementChild!;
    expect(frame.classList).toContain('border');
    // The surface of the settings card, on the frame only and without clipping its menus.
    expect(frame.matches('.dcf-card:not(.bg-transparent, .overflow-hidden)')).toBe(true);
    expect(all('section.dcf-card')).toEqual([frame]);
    expect(grid.classList).toContain('max-[640px]:[&>*::before]:hidden');
    expect(grid.classList).toContain('gap-y-3');
    expect(grid.classList).not.toContain('items-center');
    expect(columns.map((item) => item.tagName)).toEqual(['NGX-DECAF-COL', 'NGX-DECAF-COL']);
    expect(columns[0]).toBe(column);
    expect(columns[0].classList).toContain('dcf-width-1-4@m');
    expect(columns[1].classList).toContain('dcf-width-3-4@m');
    expect(columns[1].querySelector('form')).not.toBeNull();
  });

  it('lists the providers as tabs with their status, moved by the arrows', async () => {
    await open(provider('acme'), provider('off', { enabled: false }), provider('bare', { models: [] }));
    expect(tabs()).toEqual(['Provider acme', 'Provider off', 'Provider bare']);
    expect(dots()).toEqual(['ready', 'off', 'missing']);
    expect(find('[role="tab"]')!.textContent).toContain(en['harness'].ai.providers.status.ready);
    find('[role="tab"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await until(() => expect(input('baseUrl').value).toBe('https://off.test/v1'));
    expect(find('[data-testid="provider-name"]')!.textContent).toContain('Provider off');
    await until(() => expect(document.activeElement).toBe(all('[role="tab"]')[1]));
    expect(transport['update']).not.toHaveBeenCalled();
  });

  it('draws the three fields of the model, with no button and no id or name', async () => {
    await open(provider('acme'));
    const form = find('form')!;
    // Base URL, format, key.
    expect(form.textContent!.indexOf('Base URL')).toBeLessThan(form.textContent!.indexOf(en['harness'].ai.providers.protocolLabel));
    expect(
      form.textContent!.indexOf(en['harness'].ai.providers.protocolLabel)
    ).toBeGreaterThan(-1);
    const password = form.querySelector('ngx-decaf-password-field')!;
    const protocol = [...form.querySelectorAll('ngx-decaf-crud-field')].at(-1)!;
    expect(protocol.compareDocumentPosition(password) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(input('apiKey').type).toBe('password');
    await until(() => expect(find('ngx-decaf-password-field')!.textContent).toContain(en['harness'].ai.providers.keyStored));
    expect(find('[role="tabpanel"] form')).not.toBeNull();
    expect(find('[role="tab"]')!.getAttribute('aria-controls')).toBe(find('[role="tabpanel"]')!.id);
    // The library icon button, named in the language of the moment.
    const refresh = find<HTMLButtonElement>('ngx-decaf-icon button')!;
    expect(refresh.type).toBe('button');
    expect(refresh.querySelector('use')!.getAttribute('href')).toContain('#tabler-refresh');
    expect(refresh.getAttribute('aria-label')).toBe(en['harness'].ai.providers.refresh);
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('pt', pt);
    translate.use('pt');
    await until(() => expect(refresh.getAttribute('aria-label')).toBe(pt['harness'].ai.providers.refresh));
    translate.use('en');
    const listed = transport['list'].mock.calls.length;
    refresh.click();
    await settle();
    expect(transport['list'].mock.calls.length).toBe(listed + 1);
    await until(() => expect(switchOf('provider-enabled').getAttribute('aria-label')).toBe(en['harness'].ai.providers.enabled));
    expect(switchOf('provider-model-enabled', '[data-model="beta"] ').getAttribute('aria-label')).toBe('Use beta');
    expect(form.querySelector('[data-testid="submit-btn"]')!.closest('.hidden')).not.toBeNull();
  });

  it('creates the draft by itself once its address is valid', async () => {
    await open();
    await press(en['harness'].ai.providers.addProvider);
    await until(() => expect(input('baseUrl')).not.toBeNull());
    expect(dots()).toEqual(['missing']);
    await type(input('baseUrl'), 'ftp://acme.test/v1');
    expect(root().textContent).toContain(en['harness'].ai.providers.address.invalid);
    expect(transport['create']).not.toHaveBeenCalled();
    await type(input('baseUrl'), 'acme.test/v1/chat/completions/');
    await until(() => expect(transport['create']).toHaveBeenCalledOnce());
    expect(transport['create']).toHaveBeenCalledWith({
      label: en['harness'].ai.providers.newProvider,
      protocol: 'openai-completions',
      baseUrl: 'https://acme.test/v1',
      models: [],
      enabled: true,
    });
    await type(input('apiKey'), 'typed-key');
    expect(transport['update']).toHaveBeenLastCalledWith('new', {
      apiKey: 'typed-key',
      apiKeyOrigin: 'https://acme.test/v1',
    });
    await until(() => expect(input('apiKey').value).toBe(''));
    await addModel('alpha', { contextWindow: '64000' });
    expect(transport['update']).toHaveBeenLastCalledWith('new', { models: [{ id: 'alpha', contextWindow: 64000 }] });
    expect(dots()).toEqual(['ready']);
  });

  it('forgets a draft when the screen is left', async () => {
    await open(provider('acme'));
    await press(en['harness'].ai.providers.addProvider);
    expect(tabs()).toHaveLength(2);
    fixture.destroy();
    expect(TestBed.inject(DcfHarnessProvidersService).draft()).toBeNull();
    expect(transport['create']).not.toHaveBeenCalled();
  });

  /**
   * Presses Cancel as a browser does: unless the press is prevented, it takes the focus from the field,
   * which fires `change` before the click.
   */
  const pressCancel = async (field: HTMLInputElement): Promise<void> => {
    const button = find('[data-testid="provider-cancel"] button')!;
    if (button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))) {
      field.dispatchEvent(new Event('change', { bubbles: true }));
      field.dispatchEvent(new Event('blur'));
    }
    button.click();
    await settle();
  };
  /** Types without leaving the field. */
  const keyIn = async (field: HTMLInputElement, value: string): Promise<void> => {
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };

  it('cancels the new provider of an empty list: nothing is created and the empty state returns', async () => {
    await open();
    await press(en['harness'].ai.providers.addProvider);
    await keyIn(input('baseUrl'), 'acme.test/v1');
    await pressCancel(input('baseUrl'));
    await until(() => expect(find('[data-testid="provider-empty"]')).not.toBeNull());
    expect(find('[role="tab"]')).toBeNull();
    expect(find('form')!.hidden).toBe(true);
    expect(find('[data-testid="provider-cancel"]')).toBeNull();
    expect(transport['create']).not.toHaveBeenCalled();
    expect(transport['update']).not.toHaveBeenCalled();
    await until(() => expect(document.activeElement?.textContent?.trim()).toBe(en['harness'].ai.providers.addProvider));
    await press(en['harness'].ai.providers.addProvider);
    expect(input('baseUrl').value).toBe('');
  });

  it('cancels back to the saved provider, which keeps its address and its name', async () => {
    await open(provider('acme'));
    expect(find('[data-testid="provider-cancel"]')).toBeNull();
    await press(en['harness'].ai.providers.addProvider);
    await click('provider-menu');
    await click('provider-rename');
    await keyIn(find<HTMLInputElement>('input[name="provider-name"]')!, 'Half typed');
    await keyIn(input('baseUrl'), 'other.test/v1');
    await pressCancel(input('baseUrl'));
    expect(tabs()).toEqual(['Provider acme']);
    expect(find('input[name="provider-name"]')).toBeNull();
    expect(input('baseUrl').value).toBe('https://acme.test/v1');
    await until(() => expect(document.activeElement).toBe(find('[role="tab"]')));
    expect(transport['create']).not.toHaveBeenCalled();
    expect(transport['update']).not.toHaveBeenCalled();
  });

  it('turns Cancel off while the new provider is being created', async () => {
    let create!: () => void;
    const served = transport['create'].getMockImplementation() as (body: object) => unknown;
    transport['create'].mockImplementationOnce((body) => new Promise((resolve) => (create = () => resolve(served(body)))));
    await open();
    await press(en['harness'].ai.providers.addProvider);
    await type(input('baseUrl'), 'acme.test/v1');
    expect(find<HTMLButtonElement>('[data-testid="provider-cancel"] button')!.disabled).toBe(true);
    create();
    await until(() => expect(find('[data-testid="provider-cancel"]')).toBeNull());
    expect(tabs()).toEqual([en['harness'].ai.providers.newProvider]);
  });

  it('saves a field when it is left, one request at a time, the newest values last', async () => {
    let answer!: () => void;
    const served = transport['update'].getMockImplementation() as (id: string, body: object) => unknown;
    transport['update'].mockImplementationOnce(
      (id, body) => new Promise((resolve) => (answer = () => resolve(served(id, body))))
    );
    await open(provider('acme'));
    await type(input('baseUrl'), 'https://acme.test/v2');
    expect(find('[data-testid="provider-notice"]')!.textContent).toContain(en['harness'].ai.providers.saving);
    await type(input('baseUrl'), 'https://acme.test/v3');
    await flip(switchOf('provider-enabled'));
    expect(transport['update']).toHaveBeenCalledOnce();
    answer();
    await until(() => expect(transport['update']).toHaveBeenCalledTimes(2));
    expect(transport['update']).toHaveBeenLastCalledWith('acme', { baseUrl: 'https://acme.test/v3', enabled: false });
    await until(() => expect(find('[data-testid="provider-notice"]')!.textContent).toContain('Provider acme saved'));
    expect(input('baseUrl').value).toBe('https://acme.test/v3');
  });

  it('keeps what was typed when the save fails, and sends it again on retry', async () => {
    transport['update'].mockRejectedValueOnce(new Error('refused by the server'));
    await open(provider('acme'));
    await type(input('baseUrl'), 'https://acme.test/v2');
    await until(() => expect(find('[data-testid="provider-save-error"]')!.textContent).toContain('refused by the server'));
    expect(input('baseUrl').value).toBe('https://acme.test/v2');
    await click('provider-save-retry');
    expect(transport['update']).toHaveBeenLastCalledWith('acme', { baseUrl: 'https://acme.test/v2' });
    expect(find('[data-testid="provider-save-error"]')).toBeNull();
  });

  it('asks for the key when the host changes, holding only the address', async () => {
    await open(provider('acme'));
    await type(input('baseUrl'), 'https://moved.test/v1');
    expect(root().textContent).toContain(en['harness'].ai.providers.keyForNewHost);
    expect(pt['harness'].ai.providers.keyForNewHost).toBeTruthy();
    expect(transport['update']).not.toHaveBeenCalled();
    await flip(switchOf('provider-enabled'));
    expect(transport['update']).toHaveBeenLastCalledWith('acme', { enabled: false });
    await type(input('apiKey'), 'new-key');
    expect(transport['update']).toHaveBeenLastCalledWith('acme', {
      baseUrl: 'https://moved.test/v1',
      apiKey: 'new-key',
      apiKeyOrigin: 'https://moved.test/v1',
    });
    expect(input('apiKey').value).toBe('');
  });

  it('renames on the title and deletes only after the confirmation that names the sessions', async () => {
    transport['pinnedSessions'].mockResolvedValue([{ sessionId: 's1', title: 'My session', model: 'alpha' }]);
    await open(provider('acme'), provider('other'));
    await click('provider-menu');
    await click('provider-rename');
    const name = input('provider-name');
    await type(name, 'Renamed');
    name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    expect(transport['update']).toHaveBeenCalledExactlyOnceWith('acme', { label: 'Renamed' });
    expect(tabs()[0]).toBe('Renamed');

    // The library confirmation does not answer in jsdom: its answer is given here.
    const confirm = vi
      .spyOn(
        DcfHarnessProvidersPaneComponent.prototype as unknown as {
          confirmRemoval: (title: string, message: string) => Promise<boolean>;
        },
        'confirmRemoval'
      )
      .mockResolvedValue(false);
    await click('provider-menu');
    await click('provider-delete');
    await until(() => expect(confirm).toHaveBeenCalledOnce());
    expect(confirm.mock.calls[0][1]).toContain('<li>My session</li>');
    expect(transport['remove']).not.toHaveBeenCalled();
    confirm.mockResolvedValue(true);
    await click('provider-menu');
    await click('provider-delete');
    await until(() => expect(tabs()).toEqual(['Provider other']));
    await until(() => expect(document.activeElement).toBe(find('[role="tab"]')));
  });

  it('shows the result of the tests where they belong', async () => {
    await open(provider('acme'));
    await click('provider-test');
    expect(find('[data-testid="provider-test-result"]')!.textContent).toContain('2 models');
    await click('provider-model-test', '[data-model="beta"] ');
    expect(transport['testModel']).toHaveBeenCalledExactlyOnceWith('acme', 'beta');
    expect(find('[data-model="beta"] [role="status"]')!.textContent).toContain('7 ms');
    expect(find('[data-model="alpha"] [role="status"]')!.textContent!.trim()).toBe('');
  });

  it('adds what the endpoint lists, turned off, without touching or removing the others', async () => {
    transport['models'].mockResolvedValue({
      supported: true,
      models: [{ id: 'alpha', contextWindow: 9 }, { id: 'gamma', contextWindow: 500000, vision: true }],
    });
    await open(provider('acme'));
    await click('provider-models-fetch');
    await click('provider-models-fetch');
    expect(transport['models']).toHaveBeenCalledWith({ baseUrl: 'https://acme.test/v1', protocol: 'openai-completions', id: 'acme' });
    expect(transport['update']).toHaveBeenCalledExactlyOnceWith('acme', {
      models: [{ id: 'alpha', contextWindow: 1000 }, { id: 'beta' }, { id: 'gamma', contextWindow: 500000, vision: true, enabled: false }],
    });
    const row = find('[data-model="gamma"]')!.textContent!;
    expect(row).toContain('500K');
    expect(row).toContain(en['harness'].ai.providers.vision);
  });

  it('waits for the draft being created before asking for its models', async () => {
    let create!: () => void;
    const served = transport['create'].getMockImplementation() as (body: object) => unknown;
    transport['create'].mockImplementationOnce((body) => new Promise((resolve) => (create = () => resolve(served(body)))));
    transport['models'].mockResolvedValue({ supported: true, models: [{ id: 'alpha' }] });
    await open();
    await press(en['harness'].ai.providers.addProvider);
    await until(() => expect(input('baseUrl')).not.toBeNull());
    await type(input('baseUrl'), 'acme.test/v1');
    find<HTMLButtonElement>('[data-testid="provider-models-fetch"] button')!.click();
    fixture.detectChanges();
    expect(transport['models']).not.toHaveBeenCalled();
    create();
    await until(() => expect(modelIds()).toEqual(['alpha']));
    expect(transport['models']).toHaveBeenCalledWith(expect.objectContaining({ id: 'new' }));
    expect(transport['update']).toHaveBeenCalledWith('new', { models: [{ id: 'alpha', enabled: false }] });
  });

  it('asks nothing when another provider is selected while the draft is created', async () => {
    let create!: () => void;
    const served = transport['create'].getMockImplementation() as (body: object) => unknown;
    transport['create'].mockImplementationOnce((body) => new Promise((resolve) => (create = () => resolve(served(body)))));
    await open(provider('acme'));
    await press(en['harness'].ai.providers.addProvider);
    await until(() => expect(input('baseUrl').value).toBe(''));
    await type(input('baseUrl'), 'other.test/v1');
    find<HTMLButtonElement>('[data-testid="provider-models-fetch"] button')!.click();
    find<HTMLButtonElement>('[data-testid="provider-tab-acme"] button')!.click();
    fixture.detectChanges();
    create();
    await settle();
    expect(transport['models']).not.toHaveBeenCalled();
  });

  it('drops a listing that answers after another provider was selected', async () => {
    let answer!: (result: unknown) => void;
    transport['models'].mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await open(provider('acme'), provider('other'));
    await click('provider-models-fetch');
    await click('provider-tab-other');
    answer({ supported: true, models: [{ id: 'stale' }] });
    await settle();
    expect(transport['update']).not.toHaveBeenCalled();
    expect(modelIds()).toEqual(['alpha', 'beta']);
  });

  it('adds and edits a model in the window, with its advanced fields', async () => {
    await open(provider('acme', { models: [{ id: 'alpha', enabled: false }] }));
    await addModel('alpha');
    expect(find(`${win}form`)!.textContent).toContain(en['harness'].ai.providers.duplicateModel);
    await type(input('id', win), 'beta');
    await type(find<HTMLTextAreaElement>(`${win}textarea[name="reasoningParameters"]`)!, 'not json');
    await submitWindow();
    expect(find(win)!.textContent).toContain('Write a JSON object');
    expect(find(win)!.textContent).toContain(en['harness'].ai.providers.advancedSettings);
    await type(find<HTMLTextAreaElement>(`${win}textarea[name="reasoningEfforts"]`)!, 'low, high');
    await type(find<HTMLTextAreaElement>(`${win}textarea[name="reasoningParameters"]`)!, '{"high": {"thinking": true}}');
    await submitWindow();
    expect(transport['update']).toHaveBeenCalledExactlyOnceWith('acme', {
      models: [
        { id: 'alpha', enabled: false },
        { id: 'beta', reasoningEfforts: ['low', 'high'], reasoningParameters: { high: { thinking: true } } },
      ],
    });
    expect(find(win)).toBeNull();

    await click('provider-model-edit', '[data-model="alpha"] ');
    await until(() => expect(input('id', win).value).toBe('alpha'));
    await type(input('name', win), 'First');
    await submitWindow();
    expect(transport['update'].mock.calls.at(-1)![1].models[0]).toEqual({ id: 'alpha', name: 'First', enabled: false });
  });

  const star = (id: string): HTMLButtonElement =>
    find<HTMLButtonElement>(`[data-model="${id}"] [data-testid="provider-model-default"] button`)!;

  it('turns a model off, which then cannot be the default', async () => {
    await open(provider('acme'));
    await flip(switchOf('provider-model-enabled', '[data-model="alpha"] '));
    expect(transport['update']).toHaveBeenLastCalledWith('acme', {
      models: [{ id: 'alpha', contextWindow: 1000, enabled: false }, { id: 'beta' }],
    });
    expect(star('alpha').disabled).toBe(true);
    expect(star('beta').disabled).toBe(false);
  });

  it('sets the default model, says which one it is and shows why the server refused', async () => {
    transport['getDefault'].mockResolvedValue({ provider: 'acme', model: 'alpha', updatedAt: 1 });
    await open(provider('acme'), provider('other'));
    const badged = (): string[] =>
      all('[data-testid="provider-model-default-badge"]').map((badge) => badge.closest<HTMLElement>('[data-model]')!.dataset['model']!);
    await until(() => expect(badged()).toEqual(['alpha']));
    expect(star('alpha').getAttribute('aria-pressed')).toBe('true');
    expect(star('beta').getAttribute('aria-pressed')).toBe('false');
    expect(star('beta').getAttribute('aria-label')).toBe('Use beta as the default model');

    transport['setDefault'].mockRejectedValueOnce(new Error('not offered'));
    star('beta').click();
    await settle();
    expect(find('[data-testid="provider-models-notice"]')!.textContent).toContain('not offered');
    expect(badged()).toEqual(['alpha']);

    star('beta').click();
    await settle();
    expect(transport['setDefault']).toHaveBeenLastCalledWith('acme', 'beta');
    expect(badged()).toEqual(['beta']);
    expect(find('[data-testid="provider-models-notice"]')!.textContent!.trim()).toBe('');
    // The same model id of another provider is not the default.
    await click('provider-tab-other');
    await until(() => expect(input('baseUrl').value).toBe('https://other.test/v1'));
    expect(badged()).toEqual([]);
  });

  it('deletes a model from its row once accepted, and reads the default again', async () => {
    transport['getDefault'].mockResolvedValue({ provider: 'acme', model: 'alpha', updatedAt: 1 });
    await open(provider('acme'));
    const confirm = vi
      .spyOn(DcfHarnessProvidersModelsComponent.prototype as unknown as { confirmDeletion: (id: string) => Promise<boolean> }, 'confirmDeletion')
      .mockResolvedValue(false);
    const trash = '[data-model="alpha"] ';
    expect(find(`${trash}[data-testid="provider-model-row-delete"] button`)!.getAttribute('aria-label')).toBe('Delete model alpha');
    await click('provider-model-row-delete', trash);
    expect(confirm).toHaveBeenCalledWith('alpha');
    expect(transport['update']).not.toHaveBeenCalled();
    confirm.mockResolvedValue(true);
    // The server clears a default whose model is gone.
    transport['getDefault'].mockResolvedValue(undefined);
    await click('provider-model-row-delete', trash);
    await until(() => expect(modelIds()).toEqual(['beta']));
    expect(transport['update']).toHaveBeenCalledExactlyOnceWith('acme', { models: [{ id: 'beta' }] });
    expect(document.activeElement).toBe(find('[data-model="beta"] [data-testid="provider-model-row-delete"] button'));
    await until(() => expect(find('[data-testid="provider-model-default-badge"]')).toBeNull());
  });

  it('filters a long list', async () => {
    await open(provider('acme', { models: Array.from({ length: 9 }, (_, index) => ({ id: `m${index}` })) }));
    await type(find<HTMLInputElement>('[data-testid="provider-models-search"] input')!, 'm3');
    await until(() => expect(modelIds()).toEqual(['m3']));
    expect(find('ion-list [data-testid="provider-model-row"]')).not.toBeNull();
  });

  it('draws the models of the next provider after a search with no match', async () => {
    const models = Array.from({ length: 9 }, (_, index) => ({ id: `m${index}` }));
    await open(provider('acme', { models }), provider('other'));
    await type(find<HTMLInputElement>('[data-testid="provider-models-search"] input')!, 'zzz');
    await until(() => expect(modelIds()).toEqual([]));
    await click('provider-tab-other');
    await until(() => expect(modelIds()).toEqual(['alpha', 'beta']));
    await click('provider-tab-acme');
    await until(() => expect(modelIds()).toHaveLength(9));
  });

  it('writes nothing of one provider into another when the arrows are faster than the form', async () => {
    await open(provider('acme'), provider('other'), provider('third'));
    const tab = (index: number): void => {
      all('[role="tab"]')[index].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    };
    tab(0);
    tab(1);
    fixture.destroy();
    expect(transport['update']).not.toHaveBeenCalled();
  });

  it('saves nothing while the address is being typed', async () => {
    await open(provider('acme'));
    const field = input('baseUrl');
    for (const value of ['h', 'https://ac']) {
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
    }
    expect(field.value).toBe('https://ac');
    expect(transport['update']).not.toHaveBeenCalled();
  });

  it('tests with the key just typed, after it is saved', async () => {
    let answer!: (value: unknown) => void;
    transport['update'].mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    await open(provider('acme'));
    await type(input('apiKey'), 'new-key');
    await click('provider-test');
    expect(transport['test']).not.toHaveBeenCalled();
    answer(provider('acme'));
    await until(() => expect(transport['test']).toHaveBeenCalledOnce());
  });

  it('escapes a provider name and a model id that reach a library confirmation', async () => {
    const removal = vi
      .spyOn(
        DcfHarnessProvidersPaneComponent.prototype as unknown as {
          confirmRemoval: (title: string, message: string) => Promise<boolean>;
        },
        'confirmRemoval'
      )
      .mockResolvedValue(false);
    await open(provider('acme', { label: '<img src=x>', models: [{ id: '<b>m</b>' }] }));
    await click('provider-menu');
    await click('provider-delete');
    await until(() => expect(removal).toHaveBeenCalledOnce());
    expect(removal.mock.calls[0][0]).toContain('&lt;img src=x&gt;');
    expect(removal.mock.calls[0][0]).not.toContain('<img');

    const translate = vi.spyOn(TestBed.inject(TranslateService), 'instant');
    await click('provider-model-edit');
    await click('provider-model-delete');
    await until(() =>
      expect(translate).toHaveBeenCalledWith('harness.ai.providers.deleteModelMessage', {
        model: '&lt;b&gt;m&lt;/b&gt;',
      })
    );
  });

  it('stores a provider with no model, and deletes the last one', async () => {
    await open();
    await press(en['harness'].ai.providers.addProvider);
    await until(() => expect(input('baseUrl')).not.toBeNull());
    await type(input('baseUrl'), 'acme.test/v1');
    await until(() => expect(transport['create']).toHaveBeenCalledOnce());
    expect(transport['create'].mock.calls[0][0].models).toEqual([]);
    await until(() => expect(dots()).toEqual(['missing']));
    expect(find('[data-testid="provider-models-empty"]')!.textContent).toContain(en['harness'].ai.providers.modelsEmpty);
    expect(find<HTMLButtonElement>('[data-testid="provider-test"] button')!.disabled).toBe(false);

    await addModel('alpha');
    await until(() => expect(dots()).toEqual(['ready']));
    // The library confirmation does not answer in jsdom: its answer is given here.
    vi.spyOn(
      DcfHarnessProvidersModelsComponent.prototype as unknown as { confirmDeletion: () => Promise<boolean> },
      'confirmDeletion'
    ).mockResolvedValue(true);
    await click('provider-model-edit');
    await click('provider-model-delete');
    await until(() => expect(modelIds()).toEqual([]));
    expect(transport['update']).toHaveBeenLastCalledWith('new', { models: [] });
    expect(dots()).toEqual(['missing']);
  });

  it('keeps the advanced fields closed until one has a value or an error', async () => {
    await open(provider('acme', { models: [{ id: 'alpha' }, { id: 'beta', vision: true }] }));
    const details = () => find<HTMLDetailsElement>('[data-testid="provider-model-advanced"]')!;
    await click('provider-model-edit', '[data-model="alpha"] ');
    await until(() => expect(details()).not.toBeNull());
    expect(details().open).toBe(false);
    expect(details().querySelector('textarea[name="reasoningEfforts"]')).not.toBeNull();
    expect(details().querySelector('input[name="id"]')).toBeNull();
    await type(find<HTMLTextAreaElement>(`${win}textarea[name="reasoningEfforts"]`)!, 'low, low');
    await click('provider-model-save');
    await until(() => expect(details().open).toBe(true));
    expect(transport['update']).not.toHaveBeenCalled();
    await click('provider-model-cancel');
    await click('provider-model-edit', '[data-model="beta"] ');
    await until(() => expect(details().open).toBe(true));
  });

  it('takes the theme slots of its parts and follows the dark palette', async () => {
    vi.spyOn(TestBed.inject(NgxMediaService), 'isDarkModeSignal').mockReturnValue(true);
    await open(provider('acme'));
    const tab = find('[role="tab"]')!;
    for (const name of harnessProvidersListTheme.tab.split(' ')) expect(tab.classList).toContain(name);
    for (const name of harnessProvidersPaneTheme.name.split(' '))
      expect(find('[data-testid="provider-name"]')!.classList).toContain(name);
    for (const name of harnessProvidersModelsTheme.row.split(' '))
      expect(find('[data-testid="provider-model-row"]')!.classList).toContain(name);
    await until(() =>
      expect(find('ngx-decaf-harness-providers-list')!.classList).toContain(AngularEngineKeys.DARK_PALETTE_CLASS)
    );
  });

  it('has the same texts in Portuguese', () => {
    const keys = (tree: object, prefix = ''): string[] =>
      Object.entries(tree).flatMap(([key, value]) =>
        typeof value === 'object' ? keys(value, `${prefix}${key}.`) : [prefix + key]
      );
    expect(keys(pt['harness'].ai.providers).sort()).toEqual(keys(en['harness'].ai.providers).sort());
  });
});
