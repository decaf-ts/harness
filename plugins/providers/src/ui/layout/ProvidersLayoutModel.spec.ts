/**
 * @module harness-providers/ui/layout/ProvidersLayoutModel.spec
 * @summary The providers settings drawn for real: the layout model, the form that is the model
 * `CustomProvider` with its handler, the models section with its dialog, and the list.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Component } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { TranslateParser, TranslateService, provideTranslateService } from '@ngx-translate/core';
import { DcfRendererComponent, I18nParser, getNgxToast } from '@decaf-ts/for-angular';
import { en, pt } from '../../../../../src/ui/harness/testing/catalogs';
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

const PROTOCOLS = ['OpenAI Chat Completions', 'OpenAI Responses', 'Anthropic Messages', 'Gemini API'];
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
  let failure: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    rows = [];
    transport = {
      list: vi.fn(async () => [...rows]),
      getDefault: vi.fn(async () => undefined),
      create: vi.fn(async (body) => {
        rows.push(provider(body.id, body));
        return rows.at(-1);
      }),
      update: vi.fn(async (id, body) => {
        rows = rows.map((row) => (row.id === id ? { ...row, ...body } : row));
        return rows.find((row) => row.id === id);
      }),
      remove: vi.fn(async (id) => {
        rows = rows.filter((row) => row.id !== id);
      }),
      test: vi.fn(async () => ({ ok: true, latencyMs: 12, models: 2 })),
      models: vi.fn(),
      setDefault: vi.fn(async (id, model) => ({ provider: id, model, updatedAt: 1 })),
      pinnedSessions: vi.fn(async () => []),
    };
    vi.spyOn(getNgxToast(), 'success').mockResolvedValue(undefined as never);
    failure = vi.spyOn(getNgxToast(), 'error').mockResolvedValue(undefined as never) as never;
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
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
  const settle = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    fixture.detectChanges();
  };
  const click = async (testId: string): Promise<void> => {
    const host = find(`[data-testid="${testId}"]`)!;
    (host.querySelector<HTMLElement>('button') ?? host).click();
    await settle();
  };
  const input = (name: string): HTMLInputElement => find<HTMLInputElement>(`form input[name="${name}"]`)!;
  const type = async (field: HTMLInputElement, value: string): Promise<void> => {
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
  };
  const submit = async (): Promise<void> => {
    root().querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await settle();
  };
  const modelIds = (): string[] =>
    all('[data-testid="provider-model-id"] input').map((field) => (field as HTMLInputElement).value);
  const boxes = (): HTMLInputElement[] =>
    all('[data-testid="provider-picker-model"] input[type="checkbox"]') as HTMLInputElement[];
  const checked = (): string[] => boxes().filter((box) => box.checked).map((box) => box.name);
  const toggle = async (box: HTMLInputElement): Promise<void> => {
    box.click();
    await settle();
  };

  async function open(...saved: ReturnType<typeof provider>[]): Promise<void> {
    rows = saved;
    fixture = TestBed.createComponent(HostComponent);
    document.body.appendChild(fixture.nativeElement);
    await until(() => {
      expect(input('baseUrl')).not.toBeNull();
      expect(find(saved.length ? '[data-testid^="provider-row-"]' : '[data-testid="provider-empty"]')).not.toBeNull();
    });
  }
  async function fill(values: Record<string, string>): Promise<void> {
    for (const [name, value] of Object.entries(values)) await type(input(name), value);
  }

  it('[C17] shows an empty state whose button goes to the form', async () => {
    await open();
    const empty = find('[data-testid="provider-empty"]')!;
    expect(empty.textContent).toContain(en['harness'].ai.providers.emptyRecords);
    await click('provider-empty');
    await until(() => expect(document.activeElement).toBe(input('id')));
  });

  it('[C18] draws the form of the settings pages from the model: one row per field, then the models', async () => {
    await open();
    const form = root().querySelector('form')!;
    expect(form.closest('ngx-decaf-harness-settings-form')).not.toBeNull();
    const rows = [...form.querySelectorAll('[data-testid="settings-item"]')];
    expect(rows.map((row) => row.querySelector('input')?.name ?? row.querySelector('[data-name]')?.getAttribute('data-name'))).toEqual(
      ['id', 'label', 'protocol', 'baseUrl', 'apiKey']
    );
    expect(rows.every((row) => row.querySelector('[data-testid="settings-item-label"]')?.textContent?.trim())).toBe(true);
    expect(input('id').placeholder).toBe('acme-gateway');
    expect(rows[0].textContent).toContain('lowercase identifier starting with a letter');
    expect([input('apiKey').type, input('apiKey').autocomplete]).toEqual(['password', 'new-password']);
    // The list of models is no row: it takes the width of the form.
    const section = find('[data-testid="provider-models"]')!;
    expect(section.closest('[data-testid="settings-item"]')).toBeNull();
    const texts = [...section.querySelectorAll('h3, button')].map((node) => node.textContent?.trim());
    expect(texts).toEqual(['Models', 'Fetch available models', expect.stringMatching(/^\+\s*Add model$/)]);
    expect(root().textContent).not.toContain('harness.ai.');
  });

  it('empties the form on cancel and saves a double submit once', async () => {
    let answer!: (value: unknown) => void;
    transport['update'].mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await open(provider('acme'));
    await click('provider-edit-acme');
    await until(() => expect(input('label').value).toBe('Provider acme'));
    await click('secondary-btn');
    await until(() => expect(input('label').value).toBe(''));
    expect(input('id').disabled).toBe(false);

    await click('provider-edit-acme');
    await submit();
    await submit();
    expect(transport['update']).toHaveBeenCalledOnce();
    answer(provider('acme'));
  });

  it('[C19] offers four protocols, one of them usable, and keeps the choice of the user', async () => {
    await open();
    await fill({ baseUrl: 'https://api.anthropic.test/v1/messages' });
    const combo = root().querySelector<HTMLElement>('[data-name="protocol"] [role="combobox"]')!;
    expect(combo.textContent?.trim()).toBe(PROTOCOLS[0]);
    combo.click();
    await settle();
    const options = [...root().querySelectorAll<HTMLElement>('[data-name="protocol"] [role="option"]')];
    expect(options.map((option) => [option.textContent?.trim(), option.getAttribute('aria-disabled')])).toEqual([
      [PROTOCOLS[0], null],
      ...PROTOCOLS.slice(1).map((name) => [name, 'true']),
    ]);
    options[2].click();
    await settle();
    expect(combo.textContent?.trim()).toBe(PROTOCOLS[0]);
  });

  it('[C20] saves an edit, sends no untouched key, and shows the new values', async () => {
    await open(provider('acme'));
    await click('provider-edit-acme');
    await until(() => expect(input('label').value).toBe('Provider acme'));
    expect(input('id').disabled || input('id').readOnly).toBe(true);
    expect(input('apiKey').value).toBe('');
    await fill({ label: 'Renamed' });
    await submit();
    await until(() => expect(find('[data-testid="provider-row-acme"] [data-testid="settings-item-label"]')?.textContent?.trim()).toBe('Renamed'));
    expect(transport['update']).toHaveBeenCalledExactlyOnceWith('acme', {
      label: 'Renamed',
      protocol: 'openai-completions',
      baseUrl: 'https://acme.test/v1',
      models: [{ id: 'alpha', contextWindow: 1000 }, { id: 'beta' }],
    });
    expect(input('id').value).toBe('');
  });

  it('[C37-form] corrects the address, and refuses http on the field', async () => {
    await open();
    await fill({ id: 'acme', label: 'Acme', baseUrl: 'http://acme.test/v1', apiKey: 'typed-key' });
    await click('provider-models-add');
    await type(find<HTMLInputElement>('[data-testid="provider-model-id"] input')!, 'alpha');
    await submit();
    await until(() =>
      expect(input('baseUrl').closest('[data-testid="settings-item"]')?.textContent).toContain('http:// is not accepted')
    );
    expect(transport['create']).not.toHaveBeenCalled();

    await fill({ baseUrl: 'acme.test/v1/chat/completions/' });
    await submit();
    await until(() => expect(find('[data-testid="provider-row-acme"]')).not.toBeNull());
    expect(transport['create']).toHaveBeenCalledExactlyOnceWith({
      id: 'acme',
      label: 'Acme',
      protocol: 'openai-completions',
      baseUrl: 'https://acme.test/v1',
      apiKey: 'typed-key',
      models: [{ id: 'alpha' }],
    });
    expect(input('apiKey').value).toBe('');
  });

  it('asks for the key again, on its field, when the host changes', async () => {
    await open(provider('acme'));
    await click('provider-edit-acme');
    await fill({ baseUrl: 'https://moved.test/v1' });
    await submit();

    const message = en['harness'].ai.providers.keyForNewHost;
    await until(() => expect(input('apiKey').closest('[data-testid="settings-item"]')?.textContent).toContain(message));
    expect(pt['harness'].ai.providers.keyForNewHost).toBeTruthy();
    expect(transport['update']).not.toHaveBeenCalled();

    // Back to the saved host: the stored key stays and the save goes through.
    await fill({ baseUrl: 'https://acme.test/v2' });
    await submit();
    await until(() => expect(transport['update']).toHaveBeenCalledOnce());
  });

  it('keeps what was typed when the server refuses the save', async () => {
    transport['update'].mockRejectedValue(new Error('refused by the server'));
    await open(provider('acme'));
    await click('provider-edit-acme');
    await fill({ label: 'Renamed' });
    await submit();
    await until(() => expect(failure).toHaveBeenCalledWith(expect.stringContaining('refused by the server')));
    expect(input('label').value).toBe('Renamed');
  });

  it('[C21-remove] names the sessions of the provider and removes only on confirm', async () => {
    transport['pinnedSessions'].mockResolvedValue([{ sessionId: 's1', title: 'My session', model: 'alpha' }]);
    await open(provider('acme'), provider('other'));
    await click('provider-remove-acme');
    await until(() => expect(find('[data-testid="provider-removal"]')?.textContent).toContain('My session'));
    await click('provider-removal-cancel');
    expect(transport['remove']).not.toHaveBeenCalled();
    await click('provider-remove-acme');
    await click('provider-removal-confirm');
    await until(() => expect(find('[data-testid="provider-row-acme"]')).toBeNull());
    expect(transport['remove']).toHaveBeenCalledExactlyOnceWith('acme');
    expect(find('[data-testid="provider-row-other"]')).not.toBeNull();
    // The row is gone: the title of the list takes the focus.
    await until(() => expect(document.activeElement?.textContent?.trim()).toBe(en['harness'].ai.providers.listTitle));
  });

  it('[C21-test] shows the result of the test in the row', async () => {
    await open(provider('acme'));
    await click('provider-test-acme');
    await until(() =>
      expect(find('[data-testid="provider-test-result-acme"]')?.textContent).toContain('2 models')
    );
  });

  it('[C21-default] makes the provider the default', async () => {
    await open(provider('acme'));
    await click('provider-set-default-acme');
    await until(() => expect(find('[data-testid="provider-default-badge"]')).not.toBeNull());
    expect(transport['setDefault']).toHaveBeenCalledExactlyOnceWith('acme', 'alpha');
  });

  describe('fetching the models', () => {
    it.each([
      ['the address', () => fill({ baseUrl: 'https://moved.test/v1' })],
      ['the key', () => fill({ apiKey: 'other-key' })],
      ['the provider', () => click('provider-edit-other')],
    ])('drops a listing that answers after %s changed', async (_what, move) => {
      let answer!: (result: unknown) => void;
      transport['models'].mockImplementation(() => new Promise((resolve) => (answer = resolve)));
      await open(provider('acme'), provider('other'));
      await click('provider-edit-acme');
      await click('provider-models-fetch');
      await move();

      answer({ supported: true, models: [{ id: 'stale' }] });
      await settle();

      expect(boxes()).toEqual([]);
    });

    const listing = [
      { id: 'alpha', name: 'Listed alpha', contextWindow: 9 },
      { id: 'gamma', contextWindow: 32000 },
      { id: 'delta' },
    ];
    async function fetchModels(): Promise<void> {
      transport['models'].mockResolvedValue({ supported: true, models: listing });
      await click('provider-models-fetch');
      await until(() => expect(find('[data-testid="provider-picker"]')).not.toBeNull());
    }
    async function edit(): Promise<void> {
      await open(provider('acme'));
      await click('provider-edit-acme');
      await until(() => expect(modelIds()).toEqual(['alpha', 'beta']));
    }

    it('[C30] asks with what the form holds, once there is an address', async () => {
      await open();
      const button = () => find<HTMLButtonElement>('[data-testid="provider-models-fetch"] button')!;
      expect(button().disabled).toBe(true);
      await fill({ baseUrl: 'acme.test/v1/', apiKey: 'typed-key' });
      expect(button().disabled).toBe(false);
      await fetchModels();
      expect(transport['models']).toHaveBeenCalledExactlyOnceWith({
        baseUrl: 'https://acme.test/v1',
        protocol: 'openai-completions',
        apiKey: 'typed-key',
      });
      await type(find<HTMLInputElement>('[data-testid="provider-picker-search"] input')!, 'gam');
      expect(boxes().map((box) => box.name)).toEqual(['gamma']);
      await toggle(find<HTMLInputElement>('[data-testid="provider-picker-all"] input')!);
      await type(find<HTMLInputElement>('[data-testid="provider-picker-search"] input')!, '');
      expect(checked()).toEqual(['alpha', 'delta']);
    });

    it('[C31-empty] checks every model when the list is empty', async () => {
      await open();
      await fill({ baseUrl: 'https://acme.test/v1' });
      await fetchModels();
      expect(checked()).toEqual(['alpha', 'gamma', 'delta']);
    });

    it('[C31-existing] checks only the ones already in the list', async () => {
      await edit();
      await fetchModels();
      expect(checked()).toEqual(['alpha']);
    });

    it('[C32-add] adds the checked ones', async () => {
      await edit();
      await fetchModels();
      await toggle(boxes()[1]);
      await click('provider-picker-confirm');
      expect(modelIds()).toEqual(['alpha', 'beta', 'gamma']);
      const windows = all('[data-testid="provider-model-contextWindow"] input') as HTMLInputElement[];
      expect(windows[2].value).toBe('32000');
    });

    it('[C32-drop] drops the listed ones left unchecked', async () => {
      await edit();
      await fetchModels();
      await toggle(boxes()[0]);
      await click('provider-picker-confirm');
      expect(modelIds()).not.toContain('alpha');
    });

    it('[C32-unlisted] keeps the ones the listing does not name', async () => {
      await edit();
      await fetchModels();
      await toggle(boxes()[0]);
      await click('provider-picker-confirm');
      expect(modelIds()).toEqual(['beta']);
    });

    it('[C32-edits] keeps what the user wrote in a row', async () => {
      await edit();
      await type(find<HTMLInputElement>('[data-testid="provider-model-name"] input')!, 'My name');
      await fetchModels();
      await click('provider-picker-confirm');
      await submit();
      await until(() => expect(transport['update']).toHaveBeenCalled());
      expect(transport['update'].mock.calls[0][1].models[0]).toEqual({
        id: 'alpha',
        name: 'My name',
        contextWindow: 1000,
      });
    });

    it('[C33] saves models typed by hand when the provider lists none', async () => {
      await open();
      await fill({ id: 'acme', label: 'Acme', baseUrl: 'https://acme.test/v1' });
      transport['models'].mockResolvedValue({ supported: false, models: [] });
      await click('provider-models-fetch');
      await until(() =>
        expect(find('[data-testid="provider-models-notice"]')?.textContent).toContain('no model listing')
      );
      await submit();
      expect(find('[data-testid="provider-models-error"]')).not.toBeNull();
      await click('provider-models-add');
      expect(modelIds()).toEqual(['']);
      await type(find<HTMLInputElement>('[data-testid="provider-model-id"] input')!, 'by-hand');
      await type(find<HTMLInputElement>('[data-testid="provider-model-contextWindow"] input')!, '64000');
      await submit();
      await until(() => expect(transport['create']).toHaveBeenCalled());
      expect(transport['create'].mock.calls[0][0].models).toEqual([{ id: 'by-hand', contextWindow: 64000 }]);
    });
  });

  it('has the same texts in Portuguese', () => {
    const keys = (tree: object, prefix = ''): string[] =>
      Object.entries(tree).flatMap(([key, value]) =>
        typeof value === 'object' ? keys(value, `${prefix}${key}.`) : [prefix + key]
      );
    expect(keys(pt['harness'].ai.providers).sort()).toEqual(keys(en['harness'].ai.providers).sort());
  });
});
