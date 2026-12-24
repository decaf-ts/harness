import "reflect-metadata";
import { ModelService } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { HarnessSecretStore } from "../../../../src/backend/core/credentials/secretStore";
import type { CredentialBindingService } from "../../../../src/backend/core/scoping/CredentialBindingService";
import { providerSecretName } from "../../../../src/backend/core/scoping/providerSecretNamespace";
import { ProvidersService } from "../../../../plugins/providers/src/backend/services/ProvidersService";
import { CustomProvider } from "../../../../plugins/providers/src/shared/models/CustomProvider";
import type {
  ProviderUpdateRequest,
  ProviderWriteRequest,
} from "../../../../plugins/providers/src/shared/contracts";
import { ProviderValidationError } from "../../../../plugins/providers/src/shared/errors";
import {
  FakeBus,
  resetProviderPersistenceCaches,
} from "../../../../plugins/providers/tests/unit/support";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SECRET_INITIAL = "sk-test-validation-ordering-initial-0000";
const SECRET_ROTATION = "sk-test-validation-ordering-rotation-1111";
const BASE_URL = "https://93.184.216.34/v1";

interface ValidationHarness {
  unit: ScopingUnit;
  credentials: CredentialBindingService;
  secrets: HarnessSecretStore;
  llm: LlmSelector;
  bus: FakeBus;
  service: ProvidersService;
}

function request(
  overrides: Partial<ProviderWriteRequest> & Record<string, unknown> = {}
): ProviderWriteRequest {
  return {
    id: "provider-a",
    label: "Provider A",
    baseUrl: BASE_URL,
    models: ["model-a"],
    defaultModel: "model-a",
    ...overrides,
  } as ProviderWriteRequest;
}

function resetServiceSingleton(key: string): void {
  const cache = (
    Injectables.getRegistry() as unknown as {
      cache: Record<symbol, { instance?: unknown }>;
    }
  ).cache;
  const entry = cache[Symbol.for(key)];
  if (entry) entry.instance = undefined;
}

async function bootProviders(): Promise<ValidationHarness> {
  const unit = await bootScopingUnit("harness-provider-validation-ordering");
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

async function storedRow(id: string): Promise<CustomProvider> {
  return (await ModelService.forModel(CustomProvider).read(
    id
  )) as CustomProvider;
}

function spyCredentialWrites(harness: ValidationHarness) {
  return {
    storeSecret: vi.spyOn(harness.secrets, "store"),
    deleteSecret: vi.spyOn(harness.secrets, "delete"),
    listBindings: vi.spyOn(harness.credentials, "list"),
    createBinding: vi.spyOn(harness.credentials, "create"),
    updateBinding: vi.spyOn(harness.credentials, "update"),
    deleteBinding: vi.spyOn(harness.credentials, "delete"),
  };
}

function expectNoCredentialWrites(
  spies: ReturnType<typeof spyCredentialWrites>
): void {
  expect(spies.storeSecret).not.toHaveBeenCalled();
  expect(spies.deleteSecret).not.toHaveBeenCalled();
  expect(spies.listBindings).not.toHaveBeenCalled();
  expect(spies.createBinding).not.toHaveBeenCalled();
  expect(spies.updateBinding).not.toHaveBeenCalled();
  expect(spies.deleteBinding).not.toHaveBeenCalled();
}

describe("integration: provider validation happens before credential provisioning (SAA-4567 A1)", () => {
  let harness: ValidationHarness;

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
  });

  const INVALID_CREATE_CASES: Array<
    [string, Partial<ProviderWriteRequest> & Record<string, unknown>]
  > = [
    ["an invalid provider id", { id: "Bad ID" }],
    ["a base URL of another scheme", { baseUrl: "ftp://insecure.example.com/v1" }],
    ["a malformed base URL", { baseUrl: "not a url" }],
    ["a default model not in the model list", { defaultModel: "missing-model" }],
    ["an invalid enabled flag", { enabled: "yes" }],
    ["a negative order", { order: -1 }],
    ["a model list that is not a list", { models: 5 as unknown as string[] }],
  ];

  it.each(INVALID_CREATE_CASES)(
    "rejects create with %s as ProviderValidationError without writing a secret or binding",
    async (_label, overrides) => {
      const spies = spyCredentialWrites(harness);

      await expect(
        harness.service.create(request({ ...overrides, apiKey: SECRET_INITIAL }))
      ).rejects.toBeInstanceOf(ProviderValidationError);

      expectNoCredentialWrites(spies);
      await expect(
        ModelService.forModel(CustomProvider).select().execute()
      ).resolves.toEqual([]);
      expect(harness.bus.events).toEqual([]);
    },
  );

  it("rejects create supplying both apiKey and credentialRef before provisioning", async () => {
    const spies = spyCredentialWrites(harness);

    await expect(
      harness.service.create(
        request({
          apiKey: SECRET_INITIAL,
          credentialRef: "${credential:SOME_OTHER_REFERENCE}",
        })
      )
    ).rejects.toBeInstanceOf(ProviderValidationError);

    expectNoCredentialWrites(spies);
    await expect(
      ModelService.forModel(CustomProvider).select().execute()
    ).resolves.toEqual([]);
  });

  const INVALID_UPDATE_CASES: Array<[string, ProviderUpdateRequest]> = [
    [
      "a base URL of another scheme",
      { baseUrl: "ftp://insecure.example.com/v1", apiKey: SECRET_ROTATION },
    ],
    [
      "a malformed base URL",
      { baseUrl: "not a url", apiKey: SECRET_ROTATION },
    ],
    [
      "a default model not in the model list",
      { defaultModel: "missing-model", apiKey: SECRET_ROTATION },
    ],
    [
      "an invalid enabled flag",
      {
        enabled: "yes" as unknown as boolean,
        apiKey: SECRET_ROTATION,
      },
    ],
    [
      "a negative order",
      { order: -1, apiKey: SECRET_ROTATION },
    ],
    [
      "a model list that is not a list",
      { models: 5 as unknown as string[], apiKey: SECRET_ROTATION },
    ],
    [
      "both apiKey and credentialRef",
      {
        apiKey: SECRET_ROTATION,
        credentialRef: "${credential:SOME_OTHER_REFERENCE}",
      },
    ],
  ];

  it.each(INVALID_UPDATE_CASES)(
    "rejects update with %s as ProviderValidationError without provisioning or mutating credentials",
    async (_label, patch) => {
      const created = await harness.service.create(
        request({ apiKey: SECRET_INITIAL })
      );
      expect(created.hasCredential).toBe(true);
      const rowBefore = await storedRow("provider-a");
      const bindingsBefore = await harness.credentials.list(
        "organization",
        undefined
      );
      const secretName = providerSecretName("provider-a");
      const secretBefore = await harness.secrets.retrieve(secretName);
      expect(secretBefore).toBe(SECRET_INITIAL);
      harness.bus.reset();

      const spies = spyCredentialWrites(harness);

      await expect(
        harness.service.update("provider-a", patch)
      ).rejects.toBeInstanceOf(ProviderValidationError);

      expectNoCredentialWrites(spies);

      const rowAfter = await storedRow("provider-a");
      expect(rowAfter).toMatchObject({
        id: "provider-a",
        label: rowBefore.label,
        baseUrl: rowBefore.baseUrl,
        models: rowBefore.models,
        defaultModel: rowBefore.defaultModel,
        enabled: rowBefore.enabled,
        credentialRef: rowBefore.credentialRef,
        credentialBindingId: rowBefore.credentialBindingId,
        updatedAt: rowBefore.updatedAt,
      });
      await expect(harness.secrets.retrieve(secretName)).resolves.toBe(
        SECRET_INITIAL
      );
      await expect(
        harness.credentials.list("organization", undefined)
      ).resolves.toEqual(bindingsBefore);
      expect(harness.bus.events).toEqual([]);
    },
  );
});
