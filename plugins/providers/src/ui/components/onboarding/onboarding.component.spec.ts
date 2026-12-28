/**
 * @module harness-providers/ui/components/onboarding/onboarding.component.spec
 * @summary The content of the default provider step over the real service: the required fields and
 * their focus, the key kept out of the step after the save, the model field of each answer and the
 * keyboard of the two cards.
 */
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { TranslateParser, TranslateService, provideTranslateService } from '@ngx-translate/core';
import { I18nParser } from '@decaf-ts/for-angular';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CliSummary, CliView } from '../../../cli/shared/contracts';
import { CLI_TRANSPORT } from '../../../cli/ui/transport/cli.transport';
import type { ProviderModelsResult, ProviderSettingsView, ProviderWriteRequest } from '../../../shared/contracts';
import en from '../../i18n/en.json';
import { DcfHarnessProvidersOnboardingService } from '../../services/onboarding.service';
import { PROVIDERS_TRANSPORT } from '../../transport/providers.transport';
import { DcfHarnessOnboardingService, OnboardingStepScope } from '@decaf-ts/harness-core/ui/shell';
import { DcfHarnessProvidersOnboardingComponent } from './onboarding.component';

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 8; turn += 1) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

type MockFn = ReturnType<typeof vi.fn>;

const summary = (over: Partial<CliSummary> = {}): CliSummary => ({
  id: 'claude',
  label: 'Claude Code',
  installed: true,
  signedIn: true,
  on: false,
  ...over,
});

const cliView = (over: Partial<CliView> = {}): CliView =>
  ({
    ...summary(),
    command: '',
    way: 'auto',
    isolated: true,
    timeLimit: 30,
    profile: 'default',
    mcpServers: [],
    environment: [],
    models: [{ id: 'model-a' }],
    ...over,
  }) as CliView;

describe('DcfHarnessProvidersOnboardingComponent', () => {
  let fixture: ComponentFixture<DcfHarnessProvidersOnboardingComponent>;
  let cli: { list: MockFn; get: MockFn; update: MockFn };
  let api: {
    list: MockFn;
    getDefault: MockFn;
    models: MockFn;
    create: MockFn;
    update: MockFn;
    testModel: MockFn;
    testModelInForm: MockFn;
    setDefault: MockFn;
  };
  let summaries: CliSummary[];
  let service: DcfHarnessProvidersOnboardingService;

  beforeEach(() => {
    summaries = [summary({ installed: false, signedIn: false })];
    cli = {
      list: vi.fn(async () => summaries.map((entry) => ({ ...entry }))),
      get: vi.fn(async (id: string) => cliView({ id, on: true })),
      update: vi.fn(async (id: string, body: { on?: boolean }) => cliView({ id, on: body.on ?? false })),
    };
    const created = (body: ProviderWriteRequest): ProviderSettingsView => ({
      id: 'created-id',
      label: body.label ?? 'created-id',
      baseUrl: body.baseUrl,
      protocol: (body.protocol ?? 'openai-completions') as ProviderSettingsView['protocol'],
      models: (body.models ?? []).map((model) =>
        typeof model === 'string' ? { id: model } : { ...model }
      ) as ProviderSettingsView['models'],
      enabled: body.enabled === true,
      hasCredential: !!body.apiKey,
      createdAt: 1,
      updatedAt: 1,
    });
    api = {
      list: vi.fn(async () => []),
      getDefault: vi.fn(async () => undefined),
      models: vi.fn(async (): Promise<ProviderModelsResult> => ({ supported: true, models: [{ id: 'm1' }] })),
      create: vi.fn(async (body: ProviderWriteRequest) => created(body)),
      update: vi.fn(async (id: string, body: Record<string, unknown>) => ({ ...created(body as unknown as ProviderWriteRequest), id })),
      testModel: vi.fn(async (id: string, model: string) => ({ ok: true, providerId: id, model, latencyMs: 1 })),
      testModelInForm: vi.fn(async (body: { model: string; id?: string }) => ({ ok: true, providerId: body.id ?? 'created-id', model: body.model, latencyMs: 1 })),
      setDefault: vi.fn(async (provider: string, model?: string) => ({ provider, model: model ?? '', updatedAt: 1 })),
    };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ parser: { provide: TranslateParser, useClass: I18nParser } }),
        OnboardingStepScope,
        { provide: PROVIDERS_TRANSPORT, useValue: api },
        { provide: CLI_TRANSPORT, useValue: cli },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      onboarding: en.onboarding,
      harness: { ai: { cli: { install: en.harness.ai.cli.install } } },
    });
    translate.use('en');
    service = TestBed.inject(OnboardingStepScope).get(DcfHarnessProvidersOnboardingService);
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
    localStorage.clear();
    sessionStorage.clear();
  });

  const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(selector);
  const requested = (): string | undefined =>
    TestBed.inject(DcfHarnessOnboardingService).focusRequest()?.selector;
  const until = (check: () => void): Promise<void> =>
    vi.waitFor(() => {
      fixture.detectChanges();
      check();
    }, 4000);

  async function mount(): Promise<void> {
    fixture = TestBed.createComponent(DcfHarnessProvidersOnboardingComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await until(() => expect(find('[data-testid="connect-card-key"]')).not.toBeNull());
    await settle();
    fixture.detectChanges();
  }

  function type(selector: string, value: string): void {
    const input = find<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }

  it('C34 required fields before any call', async () => {
    await mount();
    expect(service.choice()).toBe('key');
    service.action()!.run();
    await until(() => expect(find('[data-testid="providers-onboarding"]')).not.toBeNull());
    expect(api.models).not.toHaveBeenCalled();
    expect(find('[data-testid="connect-name"] input')!.getAttribute('aria-invalid')).toBe('true');
    expect(find('[data-testid="connect-name"] input')!.getAttribute('aria-required')).toBe('true');
    expect(fixture.nativeElement.textContent).toContain('Give it a name.');
    expect(fixture.nativeElement.textContent).toContain('Type the address.');
    expect(fixture.nativeElement.textContent).toContain('Paste the API key.');
    await until(() => expect(requested()).toBe('[data-focus="name"]'));

    type('[data-testid="connect-name"] input', 'OpenRouter');
    type('[data-testid="connect-key-field"] input', 'sk-secret');
    type('[data-testid="connect-address"] input', 'https://user:pass@openrouter.test/v1');
    await fixture.whenStable();
    service.action()!.run();
    await until(() => expect(requested()).toBe('[data-focus="address"]'));
    expect(fixture.nativeElement.textContent).toContain(
      'Type an http:// or https:// address, with no user, query or fragment.'
    );
    expect(api.models).not.toHaveBeenCalled();

    type('[data-testid="connect-address"] input', '');
    type('[data-testid="connect-name"] input', '');
    await fixture.whenStable();
    expect(await service.complete()).toBe(false);
    await until(() => expect(requested()).toBe('[data-focus="name"]'));
    expect(api.models).not.toHaveBeenCalled();
  });

  it('C42 Next that only runs the test asks the window to focus the model field', async () => {
    await mount();
    type('[data-testid="connect-name"] input', 'OpenRouter');
    type('[data-testid="connect-address"] input', 'https://openrouter.ai/api/v1');
    type('[data-testid="connect-key-field"] input', 'sk-secret');
    await fixture.whenStable();
    api.models.mockResolvedValueOnce({ supported: true, models: [{ id: 'm1' }, { id: 'm2' }] });
    expect(await service.complete()).toBe(false);
    await until(() => expect(find('[data-testid="connect-model"]')).not.toBeNull());
    expect(requested()).toBe('[data-focus="model"]');
  });

  it('C28 while Claude Code reads its models the key card is reachable by keyboard', async () => {
    summaries = [summary({ on: false })];
    let release!: (view: CliView) => void;
    cli.update.mockImplementationOnce(
      () =>
        new Promise<CliView>((resolve) => {
          release = resolve;
        })
    );
    await mount();
    await until(() => expect(service.clis()[0]?.state).toBe('reading'));
    fixture.detectChanges();
    expect(find('[data-testid="connect-key"] button')!.getAttribute('tabindex')).toBe('0');
    release(cliView({ id: 'claude', on: true, models: [{ id: 'model-a' }] }));
    await until(() => expect(service.clis()[0]?.state).toBe('ready'));
  });

  it('C45 the key does not outlive the save', async () => {
    await mount();
    type('[data-testid="connect-name"] input', 'OpenRouter');
    type('[data-testid="connect-address"] input', 'https://openrouter.ai/api/v1');
    type('[data-testid="connect-key-field"] input', 'sk-secret');
    await fixture.whenStable();
    expect(service.currentKey).toBe('sk-secret');
    api.models.mockResolvedValueOnce({ supported: true, models: [{ id: 'm1' }] });
    await service.test();
    await until(() => expect(find('[data-testid="connect-model"]')).not.toBeNull());
    expect(await service.complete()).toBe(true);
    await until(() => expect(find<HTMLInputElement>('[data-testid="connect-key-field"] input')!.value).toBe(''));
    expect(service.currentKey).toBe('');
    expect(find<HTMLInputElement>('[data-testid="connect-key-field"] input')!.value).toBe('');
    expect(JSON.stringify(localStorage)).not.toContain('sk-secret');
    expect(JSON.stringify(sessionStorage)).not.toContain('sk-secret');
    expect(fixture.nativeElement.textContent).not.toContain('sk-secret');
  });

  it('draws the four fields and the model field for each answer', async () => {
    await mount();
    expect(find('[data-testid="connect-name"]')).not.toBeNull();
    expect(find('[data-testid="connect-protocol"]')).not.toBeNull();
    expect(find('[data-testid="connect-address"]')).not.toBeNull();
    expect(find('[data-testid="connect-key-field"]')).not.toBeNull();
    expect(find('[data-testid="connect-model"]')).toBeNull();
    expect(find('[data-testid="connect-model-id"]')).toBeNull();

    type('[data-testid="connect-name"] input', 'OpenRouter');
    type('[data-testid="connect-address"] input', 'https://openrouter.ai/api/v1');
    type('[data-testid="connect-key-field"] input', 'sk-secret');
    await fixture.whenStable();
    api.models.mockResolvedValueOnce({ supported: true, models: [{ id: 'a' }, { id: 'b' }] });
    await service.test();
    await until(() => expect(find('[data-testid="connect-model"]')).not.toBeNull());
    expect(find('[data-testid="connect-model-id"]')).toBeNull();

    type('[data-testid="connect-address"] input', 'https://nolist.test/v1');
    await fixture.whenStable();
    expect(find('[data-testid="connect-model"]')).toBeNull();
    api.models.mockResolvedValueOnce({ supported: false, models: [] });
    await service.test();
    await until(() => expect(find('[data-testid="connect-model-id"]')).not.toBeNull());
    expect(find('[data-testid="connect-model"]')).toBeNull();
  });

  it('moves through the cards with arrows, passing over one that cannot be chosen', async () => {
    await mount();
    const cliCard = find('[data-testid="connect-claude"] button')!;
    const keyCard = find('[data-testid="connect-key"] button')!;
    expect(service.choice()).toBe('key');
    expect(cliCard.getAttribute('role')).toBe('radio');
    expect(cliCard.getAttribute('aria-disabled')).toBe('true');
    expect(cliCard.getAttribute('tabindex')).toBe('-1');
    expect(keyCard.getAttribute('tabindex')).toBe('0');
    keyCard.focus();
    keyCard.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await settle();
    expect(service.choice()).toBe('key');
    await until(() => expect(requested()).toBe('[data-testid="connect-key"] button'));

    summaries = [summary({ on: false })];
    find('[data-testid="connect-check-claude"] button')!.click();
    await until(() => expect(service.choice()).toBe('claude'));
    await until(() => expect(requested()).toBe('[data-testid="connect-claude"] button'));
    fixture.detectChanges();
    expect(service.choice()).toBe('claude');
    expect(cliCard.getAttribute('aria-disabled')).toBeNull();
    expect(cliCard.getAttribute('tabindex')).toBe('0');
    expect(keyCard.getAttribute('tabindex')).toBe('-1');
    cliCard.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await until(() => expect(requested()).toBe('[data-testid="connect-key"] button'));
    expect(service.choice()).toBe('key');
    keyCard.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    await until(() => expect(requested()).toBe('[data-testid="connect-claude"] button'));
    expect(service.choice()).toBe('claude');
  });

  it('leaves Enter to the window: the step component does not press Next twice', async () => {
    await mount();
    const form = document.createElement('form');
    const actions = document.createElement('div');
    const next = document.createElement('button');
    next.type = 'button';
    const pressed = vi.fn();
    next.addEventListener('click', pressed);
    actions.appendChild(next);
    form.appendChild(fixture.nativeElement);
    form.appendChild(actions);
    document.body.appendChild(form);
    const name = find('[data-testid="connect-name"] input')!;
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    name.dispatchEvent(enter);
    expect(pressed).not.toHaveBeenCalled();
    expect(enter.defaultPrevented).toBe(false);
    const combobox = document.createElement('div');
    combobox.setAttribute('role', 'combobox');
    name.parentElement!.appendChild(combobox);
    const inCombobox = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    combobox.dispatchEvent(inCombobox);
    expect(pressed).not.toHaveBeenCalled();
  });
});
