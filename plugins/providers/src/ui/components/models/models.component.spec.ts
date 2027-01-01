/**
 * @module harness-providers/ui/components/models/models.component.spec
 * @summary The models of the selected provider alone, over the real services: search, window, listing and an installed program.
 */
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { DcfHarnessSettingsRowsComponent } from '@decaf-ts/harness-core/ui';
import { TranslateParser, TranslateService, provideTranslateService } from '@ngx-translate/core';
import { I18nParser } from '@decaf-ts/for-angular';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en as appEn } from '@harness/testing/catalogs';
import { DcfHarnessProvidersCliService } from '../../../cli/ui/services/cli.service';
import { CLI_TRANSPORT } from '../../../cli/ui/transport/cli.transport';
import pluginEn from '../../i18n/en.json';
import { DcfHarnessProvidersService } from '../../services/providers.service';
import { PROVIDERS_STATE } from '../../services/state';
import { PROVIDERS_TRANSPORT } from '../../transport/providers.transport';
import { DcfHarnessProvidersModelsComponent } from './models.component';

const app = appEn as any;
const en = {
  ...app,
  harness: {
    ...app.harness,
    ai: { ...app.harness.ai, cli: pluginEn.harness.ai.cli, providers: { ...pluginEn.harness.ai.providers, ...app.harness.ai.providers } },
  },
};
const text = en.harness.ai.providers;

const provider = (id: string, models: object[]) => ({
  id,
  label: id,
  baseUrl: `https://${id}.test/v1`,
  protocol: 'openai-completions',
  models,
  enabled: true,
  hasCredential: false,
  createdAt: 1,
  updatedAt: 1,
});

describe('DcfHarnessProvidersModelsComponent', () => {
  let fixture: ComponentFixture<DcfHarnessProvidersModelsComponent>;
  let rows: ReturnType<typeof provider>[];
  let transport: Record<string, ReturnType<typeof vi.fn>>;

  const setup = (more: unknown[] = []): void => {
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ parser: { provide: TranslateParser, useClass: I18nParser } }),
        { provide: PROVIDERS_TRANSPORT, useValue: transport },
        ...(more as []),
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  };

  beforeEach(() => {
    rows = [provider('acme', [{ id: 'alpha', contextWindow: 1000 }])];
    transport = {
      list: vi.fn(async () => rows),
      update: vi.fn(async (id: string, body: object) => ({ ...rows.find((row) => row.id === id)!, ...body })),
      models: vi.fn(),
      getDefault: vi.fn(async () => undefined),
    };
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
  const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
  const until = (check: () => void): Promise<void> =>
    vi.waitFor(() => {
      fixture.detectChanges();
      check();
    }, 4000);
  const click = async (testId: string): Promise<void> => {
    await until(() => expect(find(`[data-testid="${testId}"]`)).not.toBeNull());
    const host = find(`[data-testid="${testId}"]`)!;
    (host.querySelector<HTMLElement>('button') ?? host).click();
    fixture.detectChanges();
  };
  const type = (field: HTMLInputElement, value: string): void => {
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    field.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  };
  const ids = (): string[] => all('[data-testid="provider-model-row"]').map((row) => row.dataset['model']!);

  async function mount(): Promise<void> {
    await TestBed.inject(DcfHarnessProvidersService).load();
    fixture = TestBed.createComponent(DcfHarnessProvidersModelsComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  }

  /** Mounts inside an `ion-content` page whose visible height is `height`, as the settings page scrolls it. */
  async function mountPage(height: number): Promise<HTMLElement> {
    await TestBed.inject(DcfHarnessProvidersService).load();
    const content = document.createElement("ion-content");
    Object.assign(content, { getScrollElement: () => Promise.resolve(content) });
    document.body.appendChild(content);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this === content ? height : 50;
    });
    vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this === content ? height : 0;
    });
    // jsdom has no layout: the page is as tall as the rows the list drew a page for (40px each).
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
      if (this !== content) return 0;
      const list = fixture?.debugElement.query(By.directive(DcfHarnessSettingsRowsComponent))?.componentInstance as
        | { count(): number }
        | undefined;
      return (list?.count() ?? 0) * 40;
    });
    fixture = TestBed.createComponent(DcfHarnessProvidersModelsComponent);
    content.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return content;
  }


  it('C63 searches a long list', async () => {
    const models = Array.from({ length: 8 }, (_, index) => ({ id: `m${index}` }));
    rows = [provider('eight', models), provider('nine', [...models, { id: 'm8', name: 'Zulu' }])];
    setup();
    await mount();
    await until(() => expect(ids()).toHaveLength(8));
    expect(find('[data-testid="provider-models-search"]')).toBeNull();
    TestBed.inject(DcfHarnessProvidersService).select('nine');
    await until(() => expect(find('[data-testid="provider-models-search"] input')).not.toBeNull());
    const search = find<HTMLInputElement>('[data-testid="provider-models-search"] input')!;
    type(search, 'm3');
    await until(() => expect(ids()).toEqual(['m3']));
    type(search, 'zul');
    await until(() => expect(ids()).toEqual(['m8']));
  });

  it('draws a page of 12 models at first', async () => {
    const models = Array.from({ length: 100 }, (_, index) => ({ id: `m${index}` }));
    rows = [provider('many', models)];
    setup();
    await mount();
    await until(() => expect(ids()).toHaveLength(12));
    expect(ids()[0]).toBe('m0');
    expect(ids().at(-1)).toBe('m11');
  });

  it('draws a window of a long list and loads the next pages on scroll', async () => {
    const models = Array.from({ length: 100 }, (_, index) => ({ id: `m${index}` }));
    rows = [provider('many', models)];
    setup();
    const content = await mountPage(200);
    const modelIds = models.map((model) => model.id);
    // The first page of 12 rows, of which only the window around the 200px viewport is drawn.
    await until(() => expect(ids()).toEqual(modelIds.slice(0, 9)));
    const list = (): { count(): number } =>
      fixture.debugElement.query(By.directive(DcfHarnessSettingsRowsComponent))!.componentInstance as { count(): number };
    // Keep asking the page to scroll (at the bottom of the first page) until the next page is loaded.
    const target = content.scrollHeight - 200;
    await until(() => {
      content.scrollTop = target;
      content.dispatchEvent(new Event("scroll"));
      fixture.detectChanges();
      expect(list().count()).toBe(24);
    });
    // The window moved with the scroll and is still a window.
    await until(() => expect(ids()).toEqual(modelIds.slice(3, 16)));
    expect(ids().length).toBeLessThan(24);
  });

  it('finds a row outside the drawn window by searching', async () => {
    const models = Array.from({ length: 100 }, (_, index) => ({ id: `m${index}` }));
    rows = [provider('many', models)];
    setup();
    await mountPage(200);
    await until(() => expect(ids()).toEqual(Array.from({ length: 9 }, (_, index) => `m${index}`)));
    const search = find<HTMLInputElement>('[data-testid="provider-models-search"] input')!;
    type(search, 'm99');
    await until(() => expect(ids()).toEqual(['m99']));
  });

  it('keeps the focus on the next row after deleting a model', async () => {
    const models = Array.from({ length: 100 }, (_, index) => ({ id: `m${index}` }));
    rows = [provider('many', models)];
    setup();
    await mountPage(200);
    await until(() => expect(ids()).toEqual(Array.from({ length: 9 }, (_, index) => `m${index}`)));
    const component = fixture.componentInstance as unknown as {
      deleteModel(index: number): Promise<void>;
      confirmDeletion(id: string): Promise<boolean>;
    };
    vi.spyOn(component, 'confirmDeletion').mockResolvedValue(true);
    await component.deleteModel(8);
    await until(() => expect(document.activeElement).toBe(find('[data-delete="8"] button')));
    expect(ids()).toContain('m9');
    expect(ids()).not.toContain('m8');
  });

  it('scrolls to the previous row when the deleted model is outside the drawn window', async () => {
    const models = Array.from({ length: 100 }, (_, index) => ({ id: `m${index}` }));
    rows = [provider('many', models)];
    setup();
    await mountPage(200);
    await until(() => expect(ids()).toEqual(Array.from({ length: 9 }, (_, index) => `m${index}`)));
    const list = fixture.debugElement.query(By.directive(DcfHarnessSettingsRowsComponent))!.componentInstance as {
      showAll(): void;
    };
    list.showAll();
    fixture.detectChanges();
    const component = fixture.componentInstance as unknown as {
      deleteModel(index: number): Promise<void>;
      confirmDeletion(id: string): Promise<boolean>;
    };
    vi.spyOn(component, 'confirmDeletion').mockResolvedValue(true);
    await component.deleteModel(99);
    await until(() => expect(document.activeElement).toBe(find('[data-delete="98"] button')));
    expect(ids()).toContain('m98');
    expect(ids()).not.toContain('m99');
  });

  it('scrolls to and focuses a model added at the end of a long list', async () => {
    const models = Array.from({ length: 100 }, (_, index) => ({ id: `m${index}` }));
    rows = [provider('many', models)];
    setup();
    await mountPage(200);
    await until(() => expect(ids()).toEqual(Array.from({ length: 9 }, (_, index) => `m${index}`)));
    await click('provider-models-add');
    await until(() => expect(find('[data-testid="provider-model-window"] input[name="id"]')).not.toBeNull());
    type(find<HTMLInputElement>('[data-testid="provider-model-window"] input[name="id"]')!, 'zzz');
    await click('provider-model-save');
    await until(() => expect(document.activeElement).toBe(find('[data-edit="100"] button')));
    await vi.waitFor(() =>
      expect(transport['update']).toHaveBeenCalledWith(
        'many',
        expect.objectContaining({ models: expect.arrayContaining([expect.objectContaining({ id: 'zzz' })]) })
      )
    );
    expect(ids()).toContain('zzz');
  });

  it('C64 refuses what the window cannot save', async () => {
    setup();
    await mount();
    await click('provider-models-add');
    const field = (name: string) => find<HTMLInputElement>(`[data-testid="provider-model-window"] input[name="${name}"]`)!;
    await until(() => expect(field('contextWindow')).not.toBeNull());
    const refused = async (id: string, contextWindow: string, on: string, message: string): Promise<void> => {
      type(field('id'), id);
      type(field('contextWindow'), contextWindow);
      await click('provider-model-save');
      await until(() => expect(field(on).closest('ngx-decaf-crud-field')!.textContent).toContain(message));
      expect(find('[data-testid="provider-model-window"]')).not.toBeNull();
      expect(transport['update']).not.toHaveBeenCalled();
    };
    await refused('alpha', '', 'id', text.duplicateModel);
    await refused('a b', '', 'id', text.modelIdInvalid);
    await refused('beta', '0', 'contextWindow', text.invalidTokens);
  });

  it('keeps a typed price, 0 included, and refuses one price alone', async () => {
    setup();
    await mount();
    await click('provider-models-add');
    const field = (name: string) => find<HTMLInputElement>(`[data-testid="provider-model-window"] input[name="${name}"]`)!;
    await until(() => expect(field('inputPerMillion')).not.toBeNull());
    const label = (name: string) => field(name).closest('ngx-decaf-crud-field')!.textContent;
    expect(label('inputPerMillion')).toContain(text.modelInputPrice);
    expect(label('outputPerMillion')).toContain(text.modelOutputPrice);
    expect(label('currency')).toContain(text.modelCurrency);
    type(field('id'), 'priced');
    type(field('inputPerMillion'), '0.15');
    await click('provider-model-save');
    await until(() => expect(label('outputPerMillion')).toContain(text.bothPrices));
    expect(transport['update']).not.toHaveBeenCalled();
    // The other side: an output price alone refuses the empty input field.
    type(field('inputPerMillion'), '');
    type(field('outputPerMillion'), '0');
    await click('provider-model-save');
    await until(() => expect(label('inputPerMillion')).toContain(text.bothPrices));
    expect(transport['update']).not.toHaveBeenCalled();
    type(field('inputPerMillion'), '0.15');
    await click('provider-model-save');
    await vi.waitFor(() => expect(transport['update']).toHaveBeenCalled());
    expect(transport['update'].mock.calls[0][1]).toMatchObject({
      models: [{ id: 'alpha' }, { id: 'priced', inputPerMillion: 0.15, outputPerMillion: 0, currency: 'USD' }],
    });
  });

  it('C65 adds what the provider lists', async () => {
    transport['models'].mockResolvedValueOnce({ supported: true, models: [{ id: 'alpha', contextWindow: 9 }, { id: 'gamma' }] });
    setup();
    await mount();
    const notice = () => find('[data-testid="provider-models-notice"]')!.textContent!.trim();
    await click('provider-models-fetch');
    await vi.waitFor(() =>
      expect(transport['update']).toHaveBeenCalledExactlyOnceWith('acme', {
        models: [{ id: 'alpha', contextWindow: 1000 }, { id: 'gamma', enabled: false }],
      }),
    );
    transport['models'].mockResolvedValueOnce({ supported: true, models: [], reason: 'bad key' });
    await click('provider-models-fetch');
    await until(() => expect(notice()).toContain('bad key'));
    transport['models'].mockRejectedValueOnce(new Error('host is down'));
    await click('provider-models-fetch');
    await until(() => expect(notice()).toContain('host is down'));
    expect(transport['update']).toHaveBeenCalledOnce();
  });

  it('C66 only fetches and switches for a program', async () => {
    const view = {
      id: 'claude', label: 'Claude Code', installed: true, signedIn: true, on: true, command: '', way: 'auto', isolated: true,
      timeLimit: 30, profile: 'terminal', mcpServers: [], environment: [], models: [{ id: 'large', name: 'Large' }],
    };
    const cli = {
      list: vi.fn(async () => [view]),
      get: vi.fn(async () => view),
      update: vi.fn(async () => view),
      fetchModels: vi.fn(async () => view),
    };
    setup([
      { provide: CLI_TRANSPORT, useValue: cli },
      { provide: PROVIDERS_STATE, useExisting: DcfHarnessProvidersCliService },
    ]);
    const state = TestBed.inject(DcfHarnessProvidersCliService);
    await state.load();
    state.select('claude');
    fixture = TestBed.createComponent(DcfHarnessProvidersModelsComponent);
    document.body.appendChild(fixture.nativeElement);
    await until(() => expect(ids()).toEqual(['large']));
    for (const id of ['provider-models-add', 'provider-model-edit', 'provider-model-test', 'provider-model-default', 'provider-model-row-delete'])
      expect(find(`[data-testid="${id}"]`)).toBeNull();
    await click('provider-models-fetch');
    await vi.waitFor(() => expect(cli.fetchModels).toHaveBeenCalledExactlyOnceWith('claude'));
    find<HTMLInputElement>('[data-testid="provider-model-enabled"] input')!.click();
    await vi.waitFor(() => expect(cli.update).toHaveBeenCalledExactlyOnceWith('claude', { models: [{ id: 'large', enabled: false }] }));
  });
});
