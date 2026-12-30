/**
 * @module harness-providers/ui/components/models/models.component.spec
 * @summary The models of the selected provider alone, over the real services: search, window, listing and an installed program.
 */
import { TestBed, type ComponentFixture } from '@angular/core/testing';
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
