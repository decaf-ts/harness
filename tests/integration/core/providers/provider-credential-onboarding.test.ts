import "reflect-metadata";
import { ModelService } from "@decaf-ts/core";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { HarnessSecretStore } from "../../../../src/backend/core/credentials/secretStore";
import type { CredentialBindingService } from "../../../../src/backend/core/scoping/CredentialBindingService";
import { providerSecretName } from "../../../../src/backend/core/scoping/providerSecretNamespace";
import { ProvidersService } from "../../../../plugins/providers/src/backend/services/ProvidersService";
import { CustomProvider } from "../../../../plugins/providers/src/shared/models/CustomProvider";
import {
  FakeBus,
  resetProviderPersistenceCaches,
} from "../../../../plugins/providers/tests/unit/support";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// A clearly synthetic value: this is not, and must never be, a real key.
const TEST_API_KEY = "sk-test-pdm-onboarding-0000";
const ROTATED_API_KEY = "sk-test-pdm-rotated-1111";
const SAVED_API_KEY = "sk-test-pdm-saved-2222";
const SECRET_NAME = providerSecretName("pdm.ai");
const CREDENTIAL_REF = `\${credential:${SECRET_NAME}}`;
const BASE_URL = "https://router.example.com/v1";

interface ProviderHarness {
  unit: ScopingUnit;
  credentials: CredentialBindingService;
  secrets: HarnessSecretStore;
  llm: LlmSelector;
  bus: FakeBus;
  service: ProvidersService;
}

function request(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "pdm.ai",
    label: "pdm.ai",
    baseUrl: BASE_URL,
    models: ["pdm-flash"],
    defaultModel: "pdm-flash",
    ...overrides,
  };
}

async function bootProviders(): Promise<ProviderHarness> {
  const unit = await bootScopingUnit("harness-provider-onboarding");
  const credentials = unit.credentials;
  const secrets = new HarnessSecretStore();
  const llm = new LlmSelector();
  const bus = new FakeBus();
  const service = new ProvidersService();
  await service.attach({ llm, bus, secrets });
  bus.reset();
  return { unit, credentials, secrets, llm, bus, service };
}

async function storedRow(id: string): Promise<CustomProvider> {
  return (await ModelService.forModel(CustomProvider).read(
    id
  )) as CustomProvider;
}

describe("integration: pdm.ai provider credential onboarding", () => {
  let harness: ProviderHarness;

  beforeEach(async () => {
    process.env.HARNESS__SECRETS__KEY_SECRET = "test-only-model-master-key";
    resetProviderPersistenceCaches();
    harness = await bootProviders();
  });

  afterEach(async () => {
    harness.service.dispose();
    await harness.unit.dispose();
    resetProviderPersistenceCaches();
    delete process.env.HARNESS__SECRETS__KEY_SECRET;
  });

  it("stores the raw apiKey encrypted, creates an organization binding, and never exposes the value", async () => {
    const { service, credentials, secrets, bus, llm } = harness;

    const created = await service.create(request({ apiKey: TEST_API_KEY }));

    expect(created).toMatchObject({
      id: "pdm.ai",
      baseUrl: BASE_URL,
      models: [{ id: "pdm-flash" }],
      defaultModel: "pdm-flash",
      credentialRef: CREDENTIAL_REF,
      hasCredential: true,
    });
    expect(llm.hasProvider("pdm.ai")).toBe(true);

    // The secret is encrypted at rest but the store round-trips it.
    await expect(secrets.exists(SECRET_NAME)).resolves.toBe(true);
    await expect(secrets.retrieve(SECRET_NAME)).resolves.toBe(TEST_API_KEY);

    const bindings = await credentials.list("organization", undefined);
    expect(bindings).toHaveLength(1);
    expect(bindings[0]).toMatchObject({
      scopeType: "organization",
      organizationId: "organization",
      key: SECRET_NAME,
      secretRef: `secretRef:${SECRET_NAME}`,
      provider: "pdm.ai",
    });

    const row = await storedRow("pdm.ai");
    expect(row.credentialRef).toBe(CREDENTIAL_REF);
    expect(row.credentialBindingId).toBe(bindings[0].id);

    // The raw value never reaches a view, a persisted row, or an event.
    const exposed = JSON.stringify([
      created,
      await service.get("pdm.ai"),
      await service.list(),
      row,
      await ModelService.forModel(CustomProvider).select().execute(),
      bus.events,
    ]);
    expect(exposed).not.toContain(TEST_API_KEY);
    expect(exposed).toContain(CREDENTIAL_REF);
  });

  it("rotates the stored secret on update without creating a second binding", async () => {
    const { service, credentials, secrets, bus } = harness;
    const created = await service.create(request({ apiKey: TEST_API_KEY }));
    const rowBefore = await storedRow("pdm.ai");
    bus.reset();

    const updated = await service.update("pdm.ai", { apiKey: ROTATED_API_KEY });

    expect(updated.credentialRef).toBe(CREDENTIAL_REF);
    await expect(secrets.retrieve(SECRET_NAME)).resolves.toBe(ROTATED_API_KEY);
    await expect(secrets.retrieve(SECRET_NAME)).resolves.not.toBe(TEST_API_KEY);

    const bindings = await credentials.list("organization", undefined);
    expect(bindings).toHaveLength(1);
    expect(bindings[0].id).toBe(rowBefore.credentialBindingId);
    const rowAfter = await storedRow("pdm.ai");
    expect(rowAfter.credentialBindingId).toBe(rowBefore.credentialBindingId);
    expect(rowAfter.id).toBe(created.id);

    const exposed = JSON.stringify([updated, rowAfter, bus.events]);
    expect(exposed).not.toContain(ROTATED_API_KEY);
    expect(exposed).not.toContain(TEST_API_KEY);
  });

  it("routes a raw saveSettings apiKey through the same encrypted path", async () => {
    const { service, credentials, secrets } = harness;
    const created = await service.create(request({ apiKey: TEST_API_KEY }));
    const bindingId = (await storedRow("pdm.ai")).credentialBindingId;

    const saved = await service.saveSettings({
      providerId: "pdm.ai",
      values: { apiKey: SAVED_API_KEY, model: "pdm-flash" },
    });

    expect(saved).toMatchObject({
      id: created.id,
      credentialRef: CREDENTIAL_REF,
      hasCredential: true,
    });
    await expect(secrets.retrieve(SECRET_NAME)).resolves.toBe(SAVED_API_KEY);

    const bindings = await credentials.list("organization", undefined);
    expect(bindings).toHaveLength(1);
    expect(bindings[0].id).toBe(bindingId);
    expect(JSON.stringify(saved)).not.toContain(SAVED_API_KEY);
  });

  it("persists the default provider and model and resolves it after a fresh attach", async () => {
    const { service } = harness;

    await service.create(request({ apiKey: TEST_API_KEY }));
    const set = await service.setDefault("pdm.ai", "pdm-flash");
    expect(set).toMatchObject({ provider: "pdm.ai", model: "pdm-flash" });

    service.dispose();

    const llm = new LlmSelector();
    const fresh = new ProvidersService();
    await fresh.attach({ llm, bus: new FakeBus(), secrets: harness.secrets });

    expect(llm.hasProvider("pdm.ai")).toBe(true);
    expect(await fresh.getDefault()).toMatchObject({
      provider: "pdm.ai",
      model: "pdm-flash",
    });
    expect(llm.resolveSelection()).toEqual({
      provider: "pdm.ai",
      model: "pdm-flash",
      source: "default",
    });

    fresh.dispose();
    harness.service = fresh;
  });
});
