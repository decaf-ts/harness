/**
 * @module harness-providers/ui/services/onboarding.service.spec
 * @summary The rules of the default provider step without a screen: the CLI states, the test of the
 * key provider, the order of Next, a refused model and the key that does not outlive the save.
 */
import { TestBed } from '@angular/core/testing';
import { EnvironmentInjector, createEnvironmentInjector, signal } from '@angular/core';
import { DcfHarnessOnboardingService, OnboardingStepScope } from '@decaf-ts/harness-core/ui/shell';
import { TranslateParser, TranslateService, provideTranslateService } from '@ngx-translate/core';
import { I18nParser } from '@decaf-ts/for-angular';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CliSummary, CliView } from '../../cli/shared/contracts';
import { CLI_TRANSPORT } from '../../cli/ui/transport/cli.transport';
import { CLIS } from '../../shared/clis';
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
  testModelInForm: MockFn;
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
      testModelInForm: vi.fn(async (body: { model: string; id?: string }) => {
        order.push('testModelInForm');
        return { ok: true, providerId: body.id ?? 'created-id', model: body.model, latencyMs: 1 };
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

  it('[C53] finishes with Codex', async () => {
    summaries = [
      summary({ id: 'claude', label: 'Claude Code', installed: true, signedIn: true, on: false }),
      summary({ id: 'codex', label: 'Codex', installed: true, signedIn: true, on: false }),
    ];
    cliModels = [{ id: 'gpt-6' }, { id: 'gpt-6-mini' }];
    await service.open();
    await settle();
    expect(service.clis().map(({ id, label }) => ({ id, label }))).toEqual([
      { id: 'claude', label: 'Claude Code' },
      { id: 'codex', label: 'Codex' },
    ]);
    // Both ready and nothing chosen: Claude Code is picked, as today.
    expect(service.choice()).toBe('claude');
    service.choose('codex');
    await settle();
    expect(service.choice()).toBe('codex');
    expect(cli.update).toHaveBeenCalledWith('codex', { on: true });
    expect(service.cliModel()).toBe('gpt-6');
    expect(await service.complete()).toBe(true);
    expect(api.setDefault).toHaveBeenCalledWith('codex-cli', 'gpt-6');
  });

  it('[C7] offers the programs of the shared list', async () => {
    cli.list.mockImplementationOnce(() => Promise.reject(new Error('no answer')));
    await service.open();
    await settle();
    expect(service.clis().map(({ id, label }) => ({ id, label }))).toEqual(
      CLIS.map(({ id, label }) => ({ id, label }))
    );
    expect(service.clis().map(({ state }) => state)).toEqual(CLIS.map(() => 'unanswered'));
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
    expect(order).toEqual(['testModelInForm', 'create', 'update', 'setDefault', 'cli.on:false']);
    expect(api.testModelInForm).toHaveBeenCalledExactlyOnceWith({
      model: 'm2',
      baseUrl: 'https://openrouter.ai/api/v1',
      protocol: 'openai-completions',
      apiKey: 'sk-secret',
      apiKeyOrigin: 'https://openrouter.ai/api/v1',
    });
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
    api.testModelInForm.mockResolvedValueOnce({
      ok: false,
      providerId: '',
      model: 'm1',
      latencyMs: 1,
      status: 401,
      reason: 'denied',
    });
    expect(await service.complete()).toBe(false);
    // The model answers before anything is stored: a refused model stores nothing.
    expect(api.create).not.toHaveBeenCalled();
    expect(api.update).not.toHaveBeenCalled();
    expect(api.setDefault).not.toHaveBeenCalled();
    expect(service.alert()?.key).toBe('onboarding.provider.error.modelRefused');

    order.length = 0;
    expect(await service.complete()).toBe(true);
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(api.create).toHaveBeenCalledExactlyOnceWith({
      label: 'OpenRouter',
      protocol: 'openai-completions',
      baseUrl: 'https://openrouter.ai/api/v1',
      models: [{ id: 'm1', enabled: true }],
      enabled: false,
      apiKey: 'sk-secret',
      apiKeyOrigin: 'https://openrouter.ai/api/v1',
    });
    expect(api.update).toHaveBeenCalledExactlyOnceWith('created-id', { enabled: true });
    expect(api.testModelInForm).toHaveBeenCalledTimes(2);
    expect(api.setDefault).toHaveBeenCalledExactlyOnceWith('created-id', 'm1');
    expect(order).toEqual(['testModelInForm', 'create', 'update', 'setDefault']);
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
    rows = [
      row({
        id: 'openrouter',
        enabled: true,
        hasCredential: true,
        models: [
          { id: 'openai/gpt-5', contextWindow: 200000, enabled: true },
          { id: 'kept', name: 'Kept model', enabled: false },
        ],
      }),
    ];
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
    // The stored records keep their names, limits and switches; only the chosen one turns on and
    // the newly listed model is added off.
    expect(api.update).toHaveBeenNthCalledWith(1, 'openrouter', {
      label: 'OpenRouter',
      protocol: 'openai-completions',
      baseUrl: 'https://openrouter.ai/api/v1',
      models: [
        { id: 'openai/gpt-5', contextWindow: 200000, enabled: true },
        { id: 'kept', name: 'Kept model', enabled: false },
        { id: 'other', enabled: false },
      ],
    });
    expect(api.testModelInForm).toHaveBeenCalledWith({
      model: 'openai/gpt-5',
      baseUrl: 'https://openrouter.ai/api/v1',
      protocol: 'openai-completions',
      id: 'openrouter',
    });
    expect(api.update).toHaveBeenNthCalledWith(2, 'openrouter', { enabled: true });
    expect(api.setDefault).toHaveBeenCalledExactlyOnceWith('openrouter', 'openai/gpt-5');
  });

  it('C46 a provider that exists turns on the chosen stored model and keeps the other switches', async () => {
    rows = [
      row({
        id: 'openrouter',
        enabled: true,
        hasCredential: true,
        models: [
          { id: 'a', contextWindow: 128000, enabled: true },
          { id: 'b', name: 'Named b', maxTokens: 4096, enabled: false },
          { id: 'typed', enabled: true },
        ],
      }),
    ];
    present = { provider: 'openrouter', model: 'a', updatedAt: 5 };
    await service.open();
    await settle();
    api.models.mockResolvedValueOnce({ supported: true, models: [{ id: 'a' }, { id: 'b' }, { id: 'new' }] });
    expect(await service.complete()).toBe(false);
    service.setModel('b');
    expect(await service.complete()).toBe(true);
    expect(api.create).not.toHaveBeenCalled();
    expect(api.update).toHaveBeenNthCalledWith(1, 'openrouter', {
      label: 'OpenRouter',
      protocol: 'openai-completions',
      baseUrl: 'https://openrouter.ai/api/v1',
      models: [
        { id: 'a', contextWindow: 128000, enabled: true },
        { id: 'b', name: 'Named b', maxTokens: 4096, enabled: true },
        { id: 'typed', enabled: true },
        { id: 'new', enabled: false },
      ],
    });
    expect(api.setDefault).toHaveBeenCalledExactlyOnceWith('openrouter', 'b');
  });

  it('C43 leaving while Claude Code is being turned on turns it off when the answer arrives', async () => {
    summaries = [summary({ on: false })];
    let release!: (view: CliView) => void;
    cli.update.mockImplementationOnce(
      () =>
        new Promise<CliView>((resolve) => {
          release = resolve;
        })
    );
    const opening = service.open();
    await settle();
    service.closed();
    release(cliView({ id: 'claude', on: true, models: [{ id: 'model-a' }] }));
    await opening;
    await settle();
    expect(cli.update).toHaveBeenLastCalledWith('claude', { on: false });
    expect(cli.update.mock.calls.filter(([, body]) => body?.on === false)).toHaveLength(1);
    expect(service.choice()).toBe('');
  });

  it('N1 the step service is created and disposed with the plugin injector', async () => {
    const opening = signal(1);
    const childApi = { ...api, list: vi.fn(async () => []), getDefault: vi.fn(async () => undefined) };
    const childCli = {
      list: vi.fn(async () => summaries.map((entry) => ({ ...entry }))),
      get: vi.fn(async (id: string) => cliView({ id, on: true, models: cliModels })),
      update: vi.fn(async (id: string, body: { on?: boolean }) => cliView({ id, on: body.on ?? false, models: cliModels })),
    };
    const scopedChild = createEnvironmentInjector(
      [
        OnboardingStepScope,
        { provide: DcfHarnessOnboardingService, useValue: { opening, requestFocus: vi.fn() } },
        { provide: PROVIDERS_TRANSPORT, useValue: childApi },
        { provide: CLI_TRANSPORT, useValue: childCli },
      ],
      TestBed.inject(EnvironmentInjector)
    );
    const scoped = scopedChild.get(OnboardingStepScope).get(DcfHarnessProvidersOnboardingService);
    await scoped.open(opening());
    await settle();
    expect(childApi.list).toHaveBeenCalledTimes(1);
    scoped.setKey('sk-secret');
    expect(scoped.currentKey).toBe('sk-secret');
    scopedChild.destroy();
    expect(scoped.currentKey).toBe('');
    expect(scoped.choice()).toBe('');
    expect(scoped.clis()).toEqual([]);
    childApi.list.mockClear();
    childCli.list.mockClear();
    opening.set(2);
    TestBed.tick();
    await settle();
    expect(childApi.list).not.toHaveBeenCalled();
    expect(childCli.list).not.toHaveBeenCalled();
  });

  it('C43 leaving while Claude Code is asked turns nothing on when the answer arrives', async () => {
    let release!: (value: CliSummary[]) => void;
    cli.list.mockImplementationOnce(() => new Promise<CliSummary[]>((resolve) => (release = resolve)));
    const opening = service.open();
    await settle();
    service.closed();
    release([summary({ on: false })]);
    await opening;
    await settle();
    expect(cli.update).not.toHaveBeenCalled();
    expect(service.clis()).toEqual([]);
  });

  it('C43 the window that turned Claude Code on keeps it after Next with it and turns it off when a key is chosen', async () => {
    summaries = [summary({ on: false })];
    await service.open();
    await settle();
    expect(cli.update).toHaveBeenCalledWith('claude', { on: true });
    expect(await service.complete()).toBe(true);
    expect(service.choice()).toBe('claude');
    // Back to the step and a key chosen instead: the CLI turned on here is turned off.
    await fillForm();
    api.models.mockResolvedValueOnce({ supported: true, models: [{ id: 'm1' }] });
    await service.test();
    cli.update.mockClear();
    expect(await service.complete()).toBe(true);
    expect(cli.update).toHaveBeenCalledWith('claude', { on: false });
  });

  it('C46 a slow list of providers does not overwrite what the person typed', async () => {
    let release!: (value: ProviderSettingsView[]) => void;
    api.list.mockImplementationOnce(() => new Promise<ProviderSettingsView[]>((resolve) => (release = resolve)));
    rows = [row({ id: 'openrouter', enabled: false, hasCredential: true, label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1' })];
    const opening = service.open();
    await settle();
    service.choose(KEY_CHOICE);
    service.setLabel('Mine');
    service.setAddress('https://mine.test/v1');
    release(rows.map((entry) => ({ ...entry })));
    await opening;
    await settle();
    expect(service.choice()).toBe(KEY_CHOICE);
    expect(service.label()).toBe('Mine');
    expect(service.address()).toBe('https://mine.test/v1');
    expect(service.existingId()).toBe('openrouter');
  });

  it('C46 a failed list is told and never creates a second provider', async () => {
    rows = [row({ id: 'openrouter', enabled: false, hasCredential: true })];
    api.list.mockRejectedValueOnce(new Error('offline'));
    await service.open();
    await settle();
    expect(service.alert()?.key).toBe('onboarding.provider.error.list');
    await fillForm();
    api.models.mockResolvedValueOnce({ supported: true, models: [{ id: 'm1' }] });
    await service.test();
    // The list answers now: the existing provider is changed, never a second one.
    expect(await service.complete()).toBe(true);
    expect(api.create).not.toHaveBeenCalled();
    expect(api.update).toHaveBeenNthCalledWith(
      1,
      'openrouter',
      expect.objectContaining({ label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1' })
    );

    TestBed.resetTestingModule();
    order.length = 0;
    summaries = [summary({ installed: false, signedIn: false })];
    rows = [];
    cli = {
      list: vi.fn(async () => summaries.map((entry) => ({ ...entry }))),
      get: vi.fn(async (id: string) => cliView({ id, on: true, models: cliModels })),
      update: vi.fn(async (id: string, body: { on?: boolean }) => cliView({ id, on: body.on ?? false, models: cliModels })),
    };
    const base = api.create.getMockImplementation();
    api = {
      ...api,
      list: vi.fn(async () => {
        throw new Error('still offline');
      }),
      create: vi.fn(base as never),
      update: vi.fn(async () => row({ id: 'created-id' })),
      testModelInForm: vi.fn(async (body: { model: string }) => ({ ok: true, providerId: '', model: body.model, latencyMs: 1 })),
      setDefault: vi.fn(async (provider: string, model?: string) => ({ provider, model: model ?? '', updatedAt: 1 })),
    } as unknown as ApiMock;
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
    await service.open();
    await settle();
    await fillForm();
    api.models.mockResolvedValueOnce({ supported: true, models: [{ id: 'm1' }] });
    await service.test();
    expect(await service.complete()).toBe(false);
    expect(api.create).not.toHaveBeenCalled();
    expect(service.alert()?.key).toBe('onboarding.provider.error.list');
  });

  it('C44 Next while Claude Code reads its models waits for the list instead of saying choose', async () => {
    summaries = [summary({ on: false })];
    let release!: (view: CliView) => void;
    cli.update.mockImplementationOnce(
      () =>
        new Promise<CliView>((resolve) => {
          release = resolve;
        })
    );
    const opening = service.open();
    await settle();
    expect(service.clis()[0].state).toBe('reading');
    const next = service.complete();
    await settle();
    expect(service.alert()).toBeNull();
    release(cliView({ id: 'claude', on: true, models: [{ id: 'model-a' }] }));
    await opening;
    await expect(next).resolves.toBe(true);
    expect(api.setDefault).toHaveBeenCalledExactlyOnceWith('claude-cli', 'model-a');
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
