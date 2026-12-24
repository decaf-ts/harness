import "reflect-metadata";
import { ModelService } from "@decaf-ts/core";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { HarnessSecretStore } from "../../../../src/backend/core/credentials/secretStore";
import type { CredentialBindingService } from "../../../../src/backend/core/scoping/CredentialBindingService";
import { providerSecretName } from "../../../../src/backend/core/scoping/providerSecretNamespace";
import { ProvidersService } from "../../../../plugins/providers/src/backend/services/ProvidersService";
import { PROVIDER_TESTED_EVENT } from "../../../../plugins/providers/src/shared/contracts";
import { CustomProvider } from "../../../../plugins/providers/src/shared/models/CustomProvider";
import {
  FakeBus,
  resetProviderPersistenceCaches,
} from "../../../../plugins/providers/tests/unit/support";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";

let mockFetchImpl: Mock | undefined;
let mockCapturedEgressOptions: Record<string, any> | undefined;

vi.mock("@decaf-ts/integrations/web", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@decaf-ts/integrations/web")>();
  return {
    ...actual,
    egressFetch: (
      input: string,
      init: RequestInit = {},
      options: Record<string, any> = {}
    ) => {
      mockCapturedEgressOptions = options;
      return actual.egressFetch(input, init, {
        ...options,
        fetchImpl: mockFetchImpl,
      });
    },
  };
});

// Synthetic, non-secret canary only. This is not, and must never be, a real key.
const CANARY_API_KEY = "sk-test-pdm-connection-canary-0000";
const SECRET_NAME = providerSecretName("pdm.ai");
const CREDENTIAL_REF = `\${credential:${SECRET_NAME}}`;
// A non-loopback target that is only reachable because the operator allowlist
// explicitly permits it; the outbound fetch itself is mocked.
const TARGET_HOST = "10.20.30.40";
const BASE_URL = `https://${TARGET_HOST}/v1`;
const MODELS_URL = `${BASE_URL}/models`;

interface ProviderHarness {
  unit: ScopingUnit;
  credentials: CredentialBindingService;
  secrets: HarnessSecretStore;
  llm: LlmSelector;
  bus: FakeBus;
  service: ProvidersService;
}

async function bootProviders(): Promise<ProviderHarness> {
  const unit = await bootScopingUnit("harness-provider-connection-test");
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

describe("integration: pdm.ai connection test success with stored encrypted secret", () => {
  let harness: ProviderHarness;

  beforeEach(async () => {
    process.env.HARNESS__SECRETS__KEY_SECRET = "test-only-model-master-key";
    process.env.HARNESS__PROVIDERS__ALLOWED_HOSTS = TARGET_HOST;
    mockFetchImpl = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          object: "list",
          data: [{ id: "pdm-flash" }, { id: "pdm-pro" }],
        }),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        }
      );
    });
    mockCapturedEgressOptions = undefined;
    resetProviderPersistenceCaches();
    harness = await bootProviders();
  });

  afterEach(async () => {
    harness.service.dispose();
    await harness.unit.dispose();
    vi.restoreAllMocks();
    resetProviderPersistenceCaches();
    mockFetchImpl = undefined;
    mockCapturedEgressOptions = undefined;
    delete process.env.HARNESS__SECRETS__KEY_SECRET;
    delete process.env.HARNESS__PROVIDERS__ALLOWED_HOSTS;
  });

  it("onboards pdm.ai with a raw canary, tests through the allowlisted non-loopback target, resolves the bearer from the encrypted store, and never leaks the canary", async () => {
    const { service, secrets, credentials, bus } = harness;

    const created = await service.create({
      id: "pdm.ai",
      label: "pdm.ai",
      baseUrl: BASE_URL,
      models: ["pdm-flash", "pdm-pro"],
      defaultModel: "pdm-flash",
      apiKey: CANARY_API_KEY,
    });

    expect(created).toMatchObject({
      id: "pdm.ai",
      baseUrl: BASE_URL,
      models: [{ id: "pdm-flash" }, { id: "pdm-pro" }],
      defaultModel: "pdm-flash",
      credentialRef: CREDENTIAL_REF,
      hasCredential: true,
    });
    expect(JSON.stringify(created)).not.toContain(CANARY_API_KEY);

    // The raw key was provisioned into the encrypted store and bound to the
    // provider; only the reference is persisted on the row.
    await expect(secrets.exists(SECRET_NAME)).resolves.toBe(true);
    await expect(secrets.retrieve(SECRET_NAME)).resolves.toBe(CANARY_API_KEY);
    const row = await storedRow("pdm.ai");
    expect(row.credentialRef).toBe(CREDENTIAL_REF);
    expect(JSON.stringify(row)).not.toContain(CANARY_API_KEY);
    const bindings = await credentials.list("organization", undefined);
    expect(bindings).toHaveLength(1);
    expect(bindings[0]).toMatchObject({
      key: SECRET_NAME,
      secretRef: `secretRef:${SECRET_NAME}`,
      provider: "pdm.ai",
    });

    // Saving the provider lists its models once, to detect the fast-tier ones.
    expect(mockFetchImpl).toHaveBeenCalledTimes(1);
    mockFetchImpl!.mockClear();
    bus.reset();
    const existsSpy = vi.spyOn(secrets, "exists");
    const retrieveSpy = vi.spyOn(secrets, "retrieve");

    const result = await service.test("pdm.ai");

    expect(result).toMatchObject({
      ok: true,
      providerId: "pdm.ai",
      url: MODELS_URL,
      status: 200,
      models: 2,
    });
    expect(typeof result.latencyMs).toBe("number");
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);

    // The outbound request went to the derived /models endpoint with the
    // bearer resolved from the encrypted secret store.
    expect(mockFetchImpl).toHaveBeenCalledTimes(1);
    const [requestedUrl, requestInit] = mockFetchImpl!.mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(requestedUrl).toBe(MODELS_URL);
    expect(requestInit.method).toBe("GET");
    expect(requestInit.headers).toMatchObject({
      accept: "application/json",
      authorization: `Bearer ${CANARY_API_KEY}`,
    });
    expect(existsSpy).toHaveBeenCalledWith(SECRET_NAME);
    expect(retrieveSpy).toHaveBeenCalledWith(SECRET_NAME);

    // The operator allowlist was enforced and passed to the egress call.
    expect(mockCapturedEgressOptions?.allowlist).toEqual([TARGET_HOST]);

    // The tested event is secret-safe and reports the result metadata.
    const tested = bus.payloads(PROVIDER_TESTED_EVENT);
    expect(tested).toHaveLength(1);
    expect(tested[0]).toMatchObject({
      providerId: "pdm.ai",
      ok: true,
      status: 200,
      models: 2,
    });
    const exposed = JSON.stringify([
      result,
      await service.get("pdm.ai"),
      await service.list(),
      bus.events,
    ]);
    expect(exposed).not.toContain(CANARY_API_KEY);
    expect(exposed).toContain(CREDENTIAL_REF);
  });
});
