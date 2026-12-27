/**
 * @module harness-providers/ui/services/onboarding.service.spec
 * @summary The rules of the default provider step without a screen: the CLI states, the test of the
 * key provider, the order of Next, a refused model and the key that does not outlive the save.
 */
import { TestBed } from '@angular/core/testing';
import { TranslateParser, TranslateService, provideTranslateService } from '@ngx-translate/core';
import { I18nParser } from '@decaf-ts/for-angular';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CliSummary, CliView } from '../../cli/shared/contracts';
import { CLI_TRANSPORT } from '../../cli/ui/transport/cli.transport';
import type {
  ProviderDefaultView,
  ProviderModelsResult,
  ProviderSettingsView,
  ProviderWriteRequest,
} from '../../shared/contracts';
import type { ProviderModelRecord } from '../../shared/models/CustomProviderModel';
import en from '../i18n/en.json';
import { PROVIDERS_TRANSPORT } from '../transport/providers.transport';
import { DcfHarnessProvidersOnboardingService, KEY_CHOICE } from './onboarding.service';

type MockFn = ReturnType<typeof vi.fn>;

interface CliMock {
  list: MockFn;
  get: MockFn;
  update: MockFn;
}

interface ApiMock {
  list: MockFn;
  getDefault: MockFn;
  models: MockFn;
  create: MockFn;
  update: MockFn;
  testModel: MockFn;
  setDefault: MockFn;
}

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 8; turn += 1) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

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
    models: [{ id: 'model-a' }, { id: 'model-b' }],
    ...over,
  }) as CliView;

const row = (over: Partial<ProviderSettingsView> = {}): ProviderSettingsView => ({
  id: 'openrouter',
  label: 'OpenRouter',
  baseUrl: 'https://openrouter.ai/api/v1',
  protocol: 'openai-completions',
  models: [{ id: 'openai/gpt-5' }],
  enabled: true,
  hasCredential: true,
  createdAt: 1,
  updatedAt: 1,
  ...over,
});

describe('DcfHarnessProvidersOnboardingService', () => {
  let cli: CliMock;
  let api: ApiMock;
  let service: DcfHarnessProvidersOnboardingService;
  let translate: TranslateService;
  let summaries: CliSummary[];
  let cliModels: ProviderModelRecord[];
  let rows: ProviderSettingsView[];
  let present: ProviderDefaultView | undefined;
  let order: string[];

  beforeEach(() => {
    order = [];
    summaries = [summary({ installed: false, signedIn: false })];
    cliModels = [{ id: 'model-a' }];
    rows = [];
    present = undefined;
    cli = {
      list: vi.fn(async () => summaries.map((entry) => ({ ...entry }))),
      get: vi.fn(async (id: string) => cliView({ id, on: true, models: cliModels })),
      update: vi.fn(async (id: string, body: { on?: boolean }) => {
        if (body.on === true) order.push('cli.on:true');
        if (body.on === false) order.push('cli.on:false');
        return cliView({ id, on: body.on ?? false, models: body.on === false ? [] : cliModels });
      }),
    };
    api = {
      list: vi.fn(async () => rows.map((entry) => ({ ...entry }))),
      getDefault: vi.fn(async () => present),
      models: vi.fn(async (): Promise<ProviderModelsResult> => ({ supported: true, models: [{ id: 'm1' }] })),
      create: vi.fn(async (body: ProviderWriteRequest) => {
        order.push('create');
        const created = row({
          id: 'created-id',
          label: body.label ?? 'created-id',
          baseUrl: body.baseUrl,
          protocol: (body.protocol ?? 'openai-completions') as ProviderSettingsView['protocol'],
          models: (body.models ?? []).map((model: string | ProviderModelRecord) => (typeof model === 'string' ? { id: model } : { ...model })),
          enabled: body.enabled === true,
          hasCredential: !!body.apiKey,
          defaultModel: undefined,
        });
        rows.push(created);
        return created;
      }),
      update: vi.fn(async (id: string, body: Record<string, unknown>) => {
        order.push('update');
        const current = rows.find((entry) => entry.id === id) ?? row({ id });
        return { ...current, ...body } as ProviderSettingsView;
      }),
      testModel: vi.fn(async (id: string, model: string) => {
        order.push('testModel');
        return { ok: true, providerId: id, model, latencyMs: 1 };
      }),
      setDefault: vi.fn(async (provider: string, model?: string) => {
        order.push('setDefault');
        return { provider, model: model ?? '', updatedAt: 1 };
      }),
    };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ parser: { provide: TranslateParser, useClass: I18nParser } }),
        DcfHarnessProvidersOnboardingService,
        { provide: PROVIDERS_TRANSPORT, useValue: api },
        { provide: CLI_TRANSPORT, useValue: cli },
      ],
    });
    translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      onboarding: en.onboarding,
      harness: { ai: { cli: { install: en.harness.ai.cli.install } } },
    });
    translate.use('en');
    service = TestBed.inject(DcfHarnessProvidersOnboardingService);
  });

  async function fillForm(): Promise<void> {
    service.choose(KEY_CHOICE);
    service.setLabel('OpenRouter');
    service.setAddress('https://openrouter.ai/api/v1');
    service.setKey('sk-secret');
  }

  it('C29 chooses Claude Code when it is ready', async () => {
    summaries = [summary({ on: false })];
    await service.open();
    await settle();
    expect(service.choice()).toBe('claude');
    expect(cli.update).toHaveBeenCalledWith('claude', { on: true });
    expect(service.clis()[0].state).toBe('ready');
    expect(service.clis()[0].models.map((model) => model.id)).toEqual(['model-a']);
    expect(service.cliModel()).toBe('model-a');

    service.closed();
    await settle();
    cli.update.mockClear();
    let answer!: (value: CliSummary[]) => void;
    cli.list.mockImplementationOnce(() => new Promise<CliSummary[]>((resolve) => (answer = resolve)));
    const opening = service.open();
    await settle();
    service.choose(KEY_CHOICE);
    answer([summary({ on: false })]);
    await opening;
    await settle();
    expect(service.choice()).toBe(KEY_CHOICE);
    expect(cli.update).not.toHaveBeenCalled();
    expect(service.clis()[0].state).toBe('ready');
  });

  it.each([
    {
      name: 'absent',
      over: { installed: false, signedIn: false },
      state: 'absent',
      textKey: 'onboarding.provider.absent',
      command: 'npm install -g @anthropic-ai/claude-code',
    },
    {
      name: 'signed out',
      over: { installed: true, signedIn: false, signInCommand: 'claude auth login' },
      state: 'signed-out',
      textKey: 'onboarding.provider.signedOut',
      command: 'claude auth login',
    },
    {
      name: 'to renew',
      over: { stale: true, reason: 'renewal' as const },
      state: 'renewal',
      textKey: 'onboarding.provider.renewal',
    },
    {
      name: 'no answer',
      over: { stale: true, reason: 'unanswered' as const },
      state: 'unanswered',
      textKey: 'onboarding.provider.unanswered',
    },
    {
      name: 'no model',
      over: { on: false },
      models: [] as ProviderModelRecord[],
      state: 'no-model',
      textKey: 'onboarding.provider.noModel',
    },
  ])('C33 states of Claude Code: $name', async ({ over, models, state, textKey, command }) => {
    cliModels = models ?? [{ id: 'model-a' }];
    summaries = [summary({ installed: false, signedIn: false })];
    await service.open();
    await settle();
    service.closed();
    await settle();
    cli.update.mockClear();
    cli.get.mockClear();
    cli.list.mockClear();
    cliModels = models ?? [{ id: 'model-a' }];
    summaries = [summary(over)];
    await service.open();
    await settle();
    const card = service.clis()[0];
    expect(card.state).toBe(state);
    expect(card.textKey).toBe(textKey);
    if (command) expect(card.command).toBe(command);
    if (state === 'renewal') expect(cli.update).not.toHaveBeenCalled();
    service.choose('claude');
    expect(service.choice()).not.toBe('claude');
    expect(service.cliModel()).toBe('');

    const listed = cli.list.mock.calls.length;
    summaries = [summary({ on: false })];
    cliModels = [{ id: 'model-a' }];
    await service.checkAgain();
    await settle();
    expect(cli.list.mock.calls.length).toBe(listed + 1);
    expect(service.choice()).toBe('claude');
    expect(service.cliModel()).toBe('model-a');
    expect(cli.update).toHaveBeenCalledWith('claude', { on: true });
  });

  it('C36 the test stores nothing', async () => {
    await service.open();
    await settle();
    await fillForm();
    api.models.mockResolvedValueOnce({ supported: true, models: [{ id: 'm1' }] });
    await service.test();
    expect(api.models).toHaveBeenCalledExactlyOnceWith({
      baseUrl: 'https://openrouter.ai/api/v1',
      protocol: 'openai-completions',
      apiKey: 'sk-secret',
    });
    expect(api.create).not.toHaveBeenCalled();
    expect(api.update).not.toHaveBeenCalled();
    expect(api.testModel).not.toHaveBeenCalled();
    expect(api.setDefault).not.toHaveBeenCalled();
    expect(service.testState()).toBe('ok');
    expect(service.model()).toBe('m1');

    service.closed();
    await service.open();
    await settle();
    await fillForm();
    api.models.mockResolvedValueOnce({ supported: true, models: [{ id: 'a' }, { id: 'b' }] });
    await service.test();
    expect(service.model()).toBe('');
    service.setModel('b');
    expect(service.model()).toBe('b');

    service.closed();
    await service.open();
    await settle();
    await fillForm();
    api.models.mockResolvedValueOnce({ supported: false, models: [] });
    await service.test();
    expect(service.testState()).toBe('ok');
    expect(service.modelListed()).toBe(false);
    expect(service.model()).toBe('');
  });

  it('C38 one text for each reason', async () => {
    const cases: Array<{
      result: ProviderModelsResult;
      text: string;
    }> = [
      {
        result: { supported: true, models: [], status: 401, reason: 'denied' },
        text: 'The provider refused the key. Check the key and the address, then test again.',
      },
      {
        result: { supported: true, models: [], status: 403, reason: 'denied' },
        text: 'The provider refused the key. Check the key and the address, then test again.',
      },
      {
        result: { supported: true, models: [], timedOut: true, reason: 'Connection test timed out' },
        text: 'The provider took too long. Check the address and your network, then test again.',
      },
      {
        result: { supported: true, models: [], reason: 'The provider could not be reached: fetch failed' },
        text: 'The address did not answer. Check it, then test again.',
      },
      {
        result: { supported: true, models: [], status: 500, reason: 'The provider responded with status 500' },
        text: 'The provider answered with status 500. Check the address and the API type.',
      },
      {
        result: { supported: true, models: [], status: 200, reason: 'The provider listed no models' },
        text: 'The provider gave no model. Check the address and the API type.',
      },
    ];
    const texts: string[] = [];
    for (const entry of cases) {
      service.closed();
      await service.open();
      await settle();
      await fillForm();
      api.models.mockResolvedValueOnce(entry.result);
      await service.test();
      expect(service.testState()).toBe('failed');
      const alert = service.alert();
      expect(alert).not.toBeNull();
      const text = translate.instant(alert!.key, alert!.params ?? {});
      expect(text).toBe(entry.text);
      texts.push(text);
    }
    expect(new Set(texts).size).toBe(5);
  });

  it('C41 a change drops the test', async () => {
    await service.open();
    await settle();
    await fillForm();
    api.models.mockResolvedValueOnce({ supported: true, models: [{ id: 'a' }, { id: 'b' }] });
    await service.test();
    expect(service.testState()).toBe('ok');
    expect(service.testModels().length).toBe(2);
    service.setModel('a');
    service.setAddress('https://other.test/v1');
    expect(service.testState()).toBe('idle');
    expect(service.testModels()).toEqual([]);
    expect(service.model()).toBe('');

    api.models.mockResolvedValueOnce({ supported: true, models: [{ id: 'a' }] });
    await service.test();
    expect(service.model()).toBe('a');
    service.setProtocol('anthropic-messages');
    expect(service.testState()).toBe('idle');
    expect(service.testModels()).toEqual([]);
    expect(service.model()).toBe('');

    api.models.mockResolvedValueOnce({ supported: true, models: [{ id: 'a' }] });
    await service.test();
    service.setKey('sk-other');
    expect(service.testState()).toBe('idle');
    expect(service.testModels()).toEqual([]);
    expect(service.model()).toBe('');

    let release!: (result: ProviderModelsResult) => void;
    api.models.mockImplementationOnce(() => new Promise<ProviderModelsResult>((resolve) => (release = resolve)));
    const pending = service.test();
    expect(service.testState()).toBe('testing');
    service.setAddress('https://third.test/v1');
    expect(service.testState()).toBe('idle');
    release({ supported: true, models: [{ id: 'late' }] });
    await pending;
    expect(service.testState()).toBe('idle');
    expect(service.testModels()).toEqual([]);
    expect(service.model()).toBe('');
  });

  it('C42 next asks for what is missing', async () => {
    await service.open();
    await settle();
    await fillForm();
    api.models.mockResolvedValueOnce({ supported: true, models: [{ id: 'only' }] });
    expect(await service.complete()).toBe(false);
    expect(api.models).toHaveBeenCalledTimes(1);
    expect(service.testState()).toBe('ok');
    expect(service.model()).toBe('only');
    expect(api.create).not.toHaveBeenCalled();

    service.setAddress('https://two.test/v1');
    api.models.mockResolvedValueOnce({ supported: true, models: [{ id: 'a' }, { id: 'b' }] });
    await service.test();
    expect(service.testState()).toBe('ok');
    expect(service.model()).toBe('');
    expect(await service.complete()).toBe(false);
    expect(service.errors().model).toBe('onboarding.provider.error.model');
    expect(service.focusRequest()?.target).toBe('model');
    expect(api.create).not.toHaveBeenCalled();
  });

  it('C43 stores, tests, turns on, sets the default', async () => {
    summaries = [summary({ on: false })];
    cliModels = [{ id: 'model-a' }];
    await service.open();
    await settle();
    expect(order).toContain('cli.on:true');
    order.length = 0;

    await fillForm();
    api.models.mockResolvedValueOnce({ supported: true, models: [{ id: 'm1' }, { id: 'm2' }, { id: 'm3' }] });
    await service.test();
    service.setModel('m2');
    expect(await service.complete()).toBe(true);
    expect(order).toEqual(['create', 'testModel', 'update', 'setDefault', 'cli.on:false']);
    expect(api.create).toHaveBeenCalledExactlyOnceWith({
      label: 'OpenRouter',
      protocol: 'openai-completions',
      baseUrl: 'https://openrouter.ai/api/v1',
      models: [
        { id: 'm2', enabled: true },
        { id: 'm1', enabled: false },
        { id: 'm3', enabled: false },
      ],
      enabled: false,
      apiKey: 'sk-secret',
      apiKeyOrigin: 'https://openrouter.ai/api/v1',
    });
    expect(api.testModel).toHaveBeenCalledExactlyOnceWith('created-id', 'm2');
    expect(api.update).toHaveBeenCalledExactlyOnceWith('created-id', { enabled: true });
    expect(api.setDefault).toHaveBeenCalledExactlyOnceWith('created-id', 'm2');
    expect(cli.update).toHaveBeenLastCalledWith('claude', { on: false });
  });

  it('C43 a refused model stops after the test and the next attempt is a PUT', async () => {
    await service.open();
    await settle();
    await fillForm();
    api.models.mockResolvedValueOnce({ supported: true, models: [{ id: 'm1' }] });
    await service.test();
    api.testModel.mockResolvedValueOnce({
      ok: false,
      providerId: 'created-id',
      model: 'm1',
      latencyMs: 1,
      status: 401,
      reason: 'denied',
    });
    expect(await service.complete()).toBe(false);
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(api.update).not.toHaveBeenCalled();
    expect(api.setDefault).not.toHaveBeenCalled();
    expect(service.alert()?.key).toBe('onboarding.provider.error.modelRefused');

    order.length = 0;
    expect(await service.complete()).toBe(true);
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(api.update).toHaveBeenNthCalledWith(1, 'created-id', {
      label: 'OpenRouter',
      protocol: 'openai-completions',
      baseUrl: 'https://openrouter.ai/api/v1',
      models: [{ id: 'm1', enabled: true }],
      apiKey: 'sk-secret',
      apiKeyOrigin: 'https://openrouter.ai/api/v1',
    });
    expect(api.update).toHaveBeenNthCalledWith(2, 'created-id', { enabled: true });
    expect(api.testModel).toHaveBeenLastCalledWith('created-id', 'm1');
    expect(api.setDefault).toHaveBeenCalledExactlyOnceWith('created-id', 'm1');
    expect(order).toEqual(['update', 'testModel', 'update', 'setDefault']);
  });

  it('C43 leaving without finishing turns Claude Code off and drops the key', async () => {
    summaries = [summary({ on: false })];
    await service.open();
    await settle();
    expect(order).toContain('cli.on:true');
    await fillForm();
    expect(service.currentKey).toBe('sk-secret');
    cli.update.mockClear();
    service.closed();
    await settle();
    expect(cli.update).toHaveBeenCalledExactlyOnceWith('claude', { on: false });
    expect(service.currentKey).toBe('');
  });

  it('C45 the key does not outlive the save', async () => {
    await service.open();
    await settle();
    await fillForm();
    expect(service.currentKey).toBe('sk-secret');
    api.models.mockResolvedValueOnce({ supported: true, models: [{ id: 'm1' }] });
    await service.test();
    expect(service.currentKey).toBe('sk-secret');
    const cleared = service.keyCleared();
    expect(await service.complete()).toBe(true);
    expect(service.currentKey).toBe('');
    expect(service.keyCleared()).toBeGreaterThan(cleared);
    const state = JSON.stringify([
      service.clis(),
      service.choice(),
      service.label(),
      service.protocol(),
      service.address(),
      service.model(),
      service.cliModel(),
      service.hasKey(),
      service.existingId(),
      service.testState(),
      service.testModels(),
      service.modelListed(),
      service.errors(),
      service.alert(),
      service.saving(),
      service.savingPhase(),
      service.focusRequest(),
      service.action(),
      service.status(),
    ]);
    expect(state).not.toContain('sk-secret');
    expect(api.create.mock.calls[0][0].apiKey).toBe('sk-secret');
  });

  it('C46 starts from the provider that exists', async () => {
    rows = [row({ id: 'openrouter', enabled: true, hasCredential: true })];
    present = { provider: 'openrouter', model: 'openai/gpt-5', updatedAt: 5 };
    summaries = [summary({ on: true })];
    cliModels = [{ id: 'model-a' }];
    await service.open();
    await settle();
    expect(service.choice()).toBe(KEY_CHOICE);
    expect(service.label()).toBe('OpenRouter');
    expect(service.address()).toBe('https://openrouter.ai/api/v1');
    expect(service.hasKey()).toBe(true);
    expect(service.currentKey).toBe('');
    expect(service.model()).toBe('openai/gpt-5');
    expect(cli.update).not.toHaveBeenCalled();

    api.models.mockResolvedValueOnce({
      supported: true,
      models: [{ id: 'openai/gpt-5' }, { id: 'other' }],
    });
    expect(await service.complete()).toBe(false);
    expect(api.models).toHaveBeenCalledExactlyOnceWith({
      baseUrl: 'https://openrouter.ai/api/v1',
      protocol: 'openai-completions',
      id: 'openrouter',
    });
    expect(api.create).not.toHaveBeenCalled();
    expect(await service.complete()).toBe(true);
    expect(api.create).not.toHaveBeenCalled();
    expect(api.update).toHaveBeenNthCalledWith(1, 'openrouter', {
      label: 'OpenRouter',
      protocol: 'openai-completions',
      baseUrl: 'https://openrouter.ai/api/v1',
      models: [
        { id: 'openai/gpt-5', enabled: true },
        { id: 'other', enabled: false },
      ],
    });
    expect(api.update).toHaveBeenNthCalledWith(2, 'openrouter', { enabled: true });
    expect(api.setDefault).toHaveBeenCalledExactlyOnceWith('openrouter', 'openai/gpt-5');
  });

  it('C46 a provider stored and off is picked up after a reload', async () => {
    rows = [row({ id: 'openrouter', enabled: false, hasCredential: true, defaultModel: 'm1', models: [{ id: 'm1' }] })];
    present = undefined;
    summaries = [summary({ on: false })];
    await service.open();
    await settle();
    expect(service.choice()).toBe(KEY_CHOICE);
    expect(service.existingId()).toBe('openrouter');
    expect(cli.update).not.toHaveBeenCalled();
    api.models.mockResolvedValueOnce({ supported: true, models: [{ id: 'm1' }] });
    expect(await service.complete()).toBe(false);
    expect(await service.complete()).toBe(true);
    expect(api.create).not.toHaveBeenCalled();
    expect(api.update).toHaveBeenNthCalledWith(1, 'openrouter', {
      label: 'OpenRouter',
      protocol: 'openai-completions',
      baseUrl: 'https://openrouter.ai/api/v1',
      models: [{ id: 'm1', enabled: true }],
    });
  });
});
