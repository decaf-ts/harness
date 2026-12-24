import "reflect-metadata";
import { ModelService } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { HarnessSecretStore } from "../../../../src/backend/core/credentials/secretStore";
import type { CredentialBindingService } from "../../../../src/backend/core/scoping/CredentialBindingService";
import { ScopeError } from "../../../../src/backend/core/scoping/errors";
import { providerSecretName } from "../../../../src/backend/core/scoping/providerSecretNamespace";
import { ProvidersService } from "../../../../plugins/providers/src/backend/services/ProvidersService";
import { CustomProvider } from "../../../../plugins/providers/src/shared/models/CustomProvider";
import {
  FakeBus,
  resetProviderPersistenceCaches,
} from "../../../../plugins/providers/tests/unit/support";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Synthetic, non-secret canaries only. These values must never be real keys.
const INITIAL_SECRET = "sk-test-b1-alias-initial-0000";
const CANARY = "sk-test-b1-canary-1111";
const ALIAS_KEY = "GENERIC_PDM_ALIAS";
const PDM_NAME = "HARNESS_PROVIDER_70646D2E6169_API_KEY";
const BASE_URL = "https://93.184.216.34/v1";

interface AliasRegressionHarness {
  unit: ScopingUnit;
  credentials: CredentialBindingService;
  secrets: HarnessSecretStore;
  llm: LlmSelector;
  bus: FakeBus;
  service: ProvidersService;
}

function token(name: string): string {
  return `\${credential:${name}}`;
}

function request(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "pdm.ai",
    label: "pdm.ai",
    baseUrl: BASE_URL,
    models: ["model-a"],
    defaultModel: "model-a",
    ...overrides,
  };
}

function resolveFor(service: ProvidersService) {
  return (
    reference: string,
    providerId: string,
    expectedBindingId?: string
  ): Promise<string> =>
    (
      service as unknown as {
        resolveCredential(
          reference: string,
          providerId: string,
          expectedBindingId?: string
        ): Promise<string>;
      }
    ).resolveCredential(reference, providerId, expectedBindingId);
}

function resetServiceSingleton(key: string): void {
  const cache = (
    Injectables.getRegistry() as unknown as {
      cache: Record<symbol, { instance?: unknown }>;
    }
  ).cache;
  for (const symbol of [Symbol.for(key)]) {
    const entry = cache[symbol];
    if (entry) entry.instance = undefined;
  }
}

async function storedRow(id: string): Promise<CustomProvider> {
  return (await ModelService.forModel(CustomProvider).read(
    id
  )) as CustomProvider;
}

async function bootProviders(): Promise<AliasRegressionHarness> {
  const unit = await bootScopingUnit("harness-provider-alias-binding-update");
  resetServiceSingleton("harness-secret-store");
  resetServiceSingleton("harness-providers");
  const credentials = unit.credentials;
  const secrets = new HarnessSecretStore();
  const llm = new LlmSelector();
  const bus = new FakeBus();
  const service = new ProvidersService();
  await service.attach({ llm, bus, secrets });
  bus.reset();
  return { unit, credentials, secrets, llm, bus, service };
}

describe("integration: SAA-4605 B1 alias-binding -> raw apiKey provider update regression", () => {
  let harness: AliasRegressionHarness;

  beforeEach(async () => {
    process.env.HARNESS__SECRETS__KEY_SECRET = "test-only-model-master-key";
    resetProviderPersistenceCaches();
    harness = await bootProviders();
  });

  afterEach(async () => {
    harness.service.dispose();
    await harness.unit.dispose();
    vi.restoreAllMocks();
    resetProviderPersistenceCaches();
    delete process.env.HARNESS__SECRETS__KEY_SECRET;
    delete process.env.HARNESS__PROVIDERS__ENV_CREDENTIALS;
  });

  it("preserves the newly stored reserved secret and active binding when updating from an alias binding", async () => {
    const { service, credentials, secrets, bus } = harness;

    expect(providerSecretName("pdm.ai")).toBe(PDM_NAME);

    await secrets.store(PDM_NAME, INITIAL_SECRET);
    const aliasBinding = await credentials.create("organization", undefined, {
      key: ALIAS_KEY,
      secretRef: `secretRef:${PDM_NAME}`,
      provider: "pdm.ai",
    });

    const created = await service.create(
      request({ credentialRef: token(ALIAS_KEY) })
    );
    expect(created.credentialRef).toBe(token(ALIAS_KEY));

    const before = await storedRow("pdm.ai");
    expect(before.credentialRef).toBe(token(ALIAS_KEY));
    expect(before.credentialBindingId).toBe(aliasBinding.id);
    await expect(
      resolveFor(service)(token(ALIAS_KEY), "pdm.ai", aliasBinding.id)
    ).resolves.toBe(INITIAL_SECRET);

    bus.reset();
    const updated = await service.update("pdm.ai", { apiKey: CANARY });

    expect(updated.credentialRef).toBe(token(PDM_NAME));
    expect(updated.credentialRef).toMatch(/^\$\{credential:[^}]+\}$/);
    expect(updated.hasCredential).toBe(true);

    const row = await storedRow("pdm.ai");
    expect(row.credentialRef).toBe(token(PDM_NAME));
    expect(row.credentialBindingId).toBeTruthy();
    expect(row.credentialBindingId).not.toBe(aliasBinding.id);

    const exposed = JSON.stringify([
      created,
      updated,
      await service.get("pdm.ai"),
      await service.list(),
      row,
      await awaitsRows(),
      bus.events,
    ]);
    expect(exposed).not.toContain(CANARY);
    expect(exposed).not.toContain(INITIAL_SECRET);
    expect(JSON.stringify(updated)).toContain(`\${credential:${PDM_NAME}}`);

    await expect(secrets.exists(PDM_NAME)).resolves.toBe(true);
    await expect(secrets.retrieve(PDM_NAME)).resolves.toBe(CANARY);
    await expect(
      resolveFor(service)(
        token(PDM_NAME),
        "pdm.ai",
        row.credentialBindingId
      )
    ).resolves.toBe(CANARY);

    const active = await credentials.get(row.credentialBindingId);
    expect(active).toMatchObject({
      id: row.credentialBindingId,
      key: PDM_NAME,
      secretRef: `secretRef:${PDM_NAME}`,
      provider: "pdm.ai",
    });
    const activeBindings = await credentials.list("organization", undefined);
    expect(activeBindings).toHaveLength(1);
    expect(activeBindings[0].id).toBe(row.credentialBindingId);
    expect(
      activeBindings.find((binding) => binding.id === aliasBinding.id)
    ).toBeUndefined();
    await expect(credentials.get(aliasBinding.id)).rejects.toBeInstanceOf(
      ScopeError
    );

    await service.remove("pdm.ai");
    await expect(secrets.exists(PDM_NAME)).resolves.toBe(false);
    await expect(
      credentials.list("organization", undefined)
    ).resolves.toHaveLength(0);
  });

  function awaitsRows(): Promise<unknown> {
    return ModelService.forModel(CustomProvider)
      .select()
      .execute() as Promise<unknown>;
  }
});
