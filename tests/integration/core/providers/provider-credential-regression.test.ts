import "reflect-metadata";
import { ModelService } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { HarnessSecretStore } from "../../../../src/backend/core/credentials/secretStore";
import type { CredentialBindingService } from "../../../../src/backend/core/scoping/CredentialBindingService";
import { ScopeError } from "../../../../src/backend/core/scoping/errors";
import { CredentialBinding } from "../../../../src/backend/core/scoping/models";
import { providerSecretName } from "../../../../src/backend/core/scoping/providerSecretNamespace";
import { ScopedCredentialResolver } from "../../../../src/backend/core/scoping/ScopedCredentialResolver";
import { ProvidersService } from "../../../../plugins/providers/src/backend/services/ProvidersService";
import { testProviderConnection } from "../../../../plugins/providers/src/backend/services/connection-test";
import { CustomProvider } from "../../../../plugins/providers/src/shared/models/CustomProvider";
import { CustomProviderModel } from "../../../../plugins/providers/src/shared/models/CustomProviderModel";
import {
  ProviderValidationError,
  ProvidersError,
} from "../../../../plugins/providers/src/shared/errors";
import {
  FakeBus,
  resetProviderPersistenceCaches,
} from "../../../../plugins/providers/tests/unit/support";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";

// Saving a provider lists its models through the egress policy. Answer that request here, so the
// suite never leaves the machine; a test that passes its own `fetchImpl` keeps it.
vi.mock("@decaf-ts/integrations/web", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@decaf-ts/integrations/web")>();
  return {
    ...actual,
    egressFetch: (
      input: string,
      init: RequestInit = {},
      options: Record<string, any> = {}
    ) =>
      actual.egressFetch(input, init, {
        fetchImpl: async () =>
          new Response(JSON.stringify({ data: [] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        ...options,
      }),
  };
});

// Synthetic, non-secret canaries only. These values must never be real keys.
const SECRET_A = "sk-test-provider-a-0000";
const SECRET_B = "sk-test-provider-b-1111";
const SECRET_C = "sk-test-provider-c-2222";
const SECRET_OTHER_ORG = "sk-test-other-tenant-3333";
const SECRET_ENV = "sk-test-allowlisted-env-4444";
const ENV_NAME = "UPDATE_ALLOWLISTED_ENV_KEY";
const BASE_URL = "https://93.184.216.34/v1";
const OTHER_ORGANIZATION = "other-tenant";
const PREDICTABLE_A_NAME = providerSecretName("provider-a");

interface RegressionHarness {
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

function secretNameFromRef(reference: string | undefined): string {
  const match = /^\$\{credential:([^}]*)\}$/.exec(reference ?? "");
  if (!match) throw new Error(`not a credential reference: ${reference}`);
  return match[1];
}

interface ProviderRequestLike {
  id: string;
  label?: string;
  baseUrl?: string;
  models?: string[];
  defaultModel?: string;
  credentialRef?: string;
  apiKey?: string;
  credentialName?: string;
  enabled?: boolean;
  [key: string]: unknown;
}

function request(overrides: ProviderRequestLike): ProviderRequestLike {
  return {
    label: overrides.id,
    baseUrl: BASE_URL,
    models: ["model-a"],
    defaultModel: "model-a",
    ...overrides,
  };
}

function oldRow(id: string, credentialRef: string): CustomProvider {
  const now = Date.now();
  return new CustomProvider({
    id,
    label: id,
    baseUrl: BASE_URL,
    protocol: "openai-completions",
    models: [new CustomProviderModel({ id: "model-a" })],
    defaultModel: "model-a",
    enabled: true,
    credentialRef,
    createdAt: now,
    updatedAt: now,
  });
}

async function createLegacyBinding(row: {
  id: string;
  key: string;
  secretRef: string;
  provider?: string;
}): Promise<CredentialBinding> {
  const now = Date.now();
  return (await ModelService.forModel(CredentialBinding).create(
    new CredentialBinding({
      id: row.id,
      scopeType: "organization",
      scopeId: "organization",
      organizationId: "organization",
      key: row.key,
      secretRef: row.secretRef,
      ...(row.provider ? { provider: row.provider } : {}),
      createdAt: now,
      updatedAt: now,
    })
  )) as CredentialBinding;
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

function okFetch(): Mock {
  return vi.fn(
    async () =>
      new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
  );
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

async function bootProviders(): Promise<RegressionHarness> {
  const unit = await bootScopingUnit("harness-provider-regression");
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

describe("integration: provider credential security regressions (SAA-4577)", () => {
  let harness: RegressionHarness;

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
    delete process.env.PAPERCLIP_API_KEY;
    delete process.env[ENV_NAME];
  });

  describe("F1 - a stored secret name is not authority to read it", () => {
    it("does not let provider B resolve provider A's secret by its predictable name", async () => {
      const { service, credentials, secrets } = harness;

      // Provider B persists a reference to A's future, predictable secret name
      // before A ever onboards. The name alone must never authorize a read.
      await ModelService.forModel(CustomProvider).create(
        oldRow("provider-b", token(PREDICTABLE_A_NAME))
      );

      // A onboards afterwards, storing the secret and its provider binding.
      await service.create(request({ id: "provider-a", apiKey: SECRET_A }));
      await expect(secrets.retrieve(PREDICTABLE_A_NAME)).resolves.toBe(
        SECRET_A
      );
      const bindings = await credentials.list("organization", undefined);
      expect(
        bindings.find((binding) => binding.key === PREDICTABLE_A_NAME)?.provider
      ).toBe("provider-a");

      const resolve = resolveFor(service);
      await expect(resolve(token(PREDICTABLE_A_NAME), "provider-b")).rejects.toBeInstanceOf(
        ProviderValidationError
      );

      const fetchImpl = okFetch();
      await expect(
        testProviderConnection({
          providerId: "provider-b",
          baseUrl: BASE_URL,
          credentialRef: token(PREDICTABLE_A_NAME),
          resolveCredential: (reference) =>
            resolve(reference, "provider-b"),
          fetchImpl: fetchImpl as unknown as typeof fetch,
        })
      ).rejects.toBeInstanceOf(ProviderValidationError);
      expect(fetchImpl).not.toHaveBeenCalled();
    });

    it("does not resolve a secret bound in another organization", async () => {
      const { service, credentials, secrets } = harness;
      const name = "FOREIGN_TENANT_PROVIDER_SECRET";

      await secrets.store(name, SECRET_OTHER_ORG);
      const foreign = await credentials.create("organization", undefined, {
        key: name,
        secretRef: `secretRef:${name}`,
        provider: "provider-x",
        organizationId: OTHER_ORGANIZATION,
      });
      expect(foreign.organizationId).toBe(OTHER_ORGANIZATION);
      await ModelService.forModel(CustomProvider).create(
        oldRow("provider-b", token(name))
      );

      await expect(
        resolveFor(service)(token(name), "provider-b")
      ).rejects.toBeInstanceOf(ProviderValidationError);
      await expect(
        credentials.list("organization", undefined)
      ).resolves.toEqual([]);
    });

    it("fails closed when a provider is created with an unbound reference", async () => {
      const { service } = harness;
      const unbound = providerSecretName("unbound-regression");

      await expect(
        service.create(request({ id: "provider-d", credentialRef: token(unbound) }))
      ).rejects.toBeInstanceOf(ProviderValidationError);

      const rows = await ModelService.forModel(
        CustomProvider
      ).select().execute();
      expect(rows.find((row) => row.id === "provider-d")).toBeUndefined();
    });
  });

  describe("R1 - reserved provider secret namespace ownership", () => {
    it("rejects alias binding create and update toward another provider's reserved secret", async () => {
      const { credentials, secrets } = harness;
      const reservedName = providerSecretName("pdm.ai");
      await secrets.store(reservedName, "sk-test-pdm-ai-alias-target");

      // POST /credentials equivalent: an attacker binds another provider's
      // reserved secret name to a non-owning provider, including suffix
      // collision aliases (pdm-ai / pdm_ai) and case variants.
      for (const provider of ["attacker", "pdm-ai", "pdm_ai", "PDM.AI"]) {
        await expect(
          credentials.create("organization", undefined, {
            key: `x-${provider}`,
            secretRef: `secretRef:${reservedName}`,
            provider,
          })
        ).rejects.toMatchObject({
          scopeCode: "BINDING_REFERENCE_INVALID",
          code: 400,
        });
      }
      await expect(
        credentials.list("organization", undefined)
      ).resolves.toEqual([]);

      // PATCH /credentials/:id equivalent: an existing non-reserved binding
      // cannot be repointed at the reserved secret, even when the patch also
      // sets a colliding provider id.
      const existing = await credentials.create("organization", undefined, {
        key: "legacy",
        secretRef: "secretRef:LEGACY_SECRET",
        provider: "attacker",
      });
      for (const provider of [undefined, "pdm-ai", "pdm_ai", "PDM.AI"]) {
        await expect(
          credentials.update(existing.id, {
            secretRef: `secretRef:${reservedName}`,
            ...(provider ? { provider } : {}),
          })
        ).rejects.toMatchObject({
          scopeCode: "BINDING_REFERENCE_INVALID",
          code: 400,
        });
      }
      await expect(credentials.get(existing.id)).resolves.toMatchObject({
        key: "legacy",
        secretRef: "secretRef:LEGACY_SECRET",
        provider: "attacker",
      });

      // The owning provider can still bind the reserved name.
      await expect(
        credentials.create("organization", undefined, {
          key: "legitimate-pdm-ai",
          secretRef: `secretRef:${reservedName}`,
          provider: "pdm.ai",
        })
      ).resolves.toMatchObject({
        key: "legitimate-pdm-ai",
        secretRef: `secretRef:${reservedName}`,
        provider: "pdm.ai",
      });
    });

    it("fails a legacy alias binding before any secret read or fetch through ProvidersService", async () => {
      const { service, secrets } = harness;
      const reservedName = providerSecretName("pdm.ai");
      await secrets.store(reservedName, "sk-test-pdm-ai-alias-target");
      const existsSpy = vi.spyOn(secrets, "exists");
      const retrieveSpy = vi.spyOn(secrets, "retrieve");

      await createLegacyBinding({
        id: "legacy-alias",
        key: "LEGACY_ALIAS_KEY",
        secretRef: `secretRef:${reservedName}`,
        provider: "attacker",
      });

      const resolve = resolveFor(service);
      await expect(
        resolve(token("LEGACY_ALIAS_KEY"), "attacker")
      ).rejects.toBeInstanceOf(ProviderValidationError);
      expect(existsSpy).not.toHaveBeenCalled();
      expect(retrieveSpy).not.toHaveBeenCalled();

      const fetchImpl = okFetch();
      await expect(
        testProviderConnection({
          providerId: "attacker",
          baseUrl: BASE_URL,
          credentialRef: token("LEGACY_ALIAS_KEY"),
          resolveCredential: (reference) => resolve(reference, "attacker"),
          fetchImpl: fetchImpl as unknown as typeof fetch,
        })
      ).rejects.toBeInstanceOf(ProviderValidationError);
      expect(fetchImpl).not.toHaveBeenCalled();

      await expect(
        resolve(token(reservedName), "attacker")
      ).rejects.toBeInstanceOf(ProviderValidationError);
      expect(existsSpy).not.toHaveBeenCalled();
      expect(retrieveSpy).not.toHaveBeenCalled();
    });

    it("fails legacy empty-provider reserved bindings before secret access, create, or fetch", async () => {
      const { service, secrets } = harness;
      const ownerName = providerSecretName("pdm.ai");
      const collisionName = providerSecretName("pdm-ai");
      await secrets.store(ownerName, "sk-test-pdm-owner-empty-5555");
      await secrets.store(collisionName, "sk-test-pdm-collision-empty-5555");
      await createLegacyBinding({
        id: "legacy-empty-owner",
        key: ownerName,
        secretRef: `secretRef:${ownerName}`,
      });
      await createLegacyBinding({
        id: "legacy-empty-alias",
        key: "LEGACY_EMPTY_ALIAS",
        secretRef: `secretRef:${ownerName}`,
      });
      await createLegacyBinding({
        id: "legacy-empty-collision",
        key: collisionName,
        secretRef: `secretRef:${collisionName}`,
      });
      const existsSpy = vi.spyOn(secrets, "exists");
      const retrieveSpy = vi.spyOn(secrets, "retrieve");
      const fetchSpy = vi.spyOn(globalThis, "fetch");

      const resolve = resolveFor(service);
      await expect(
        resolve(token(ownerName), "pdm.ai")
      ).rejects.toBeInstanceOf(ProviderValidationError);
      await expect(
        resolve(token("LEGACY_EMPTY_ALIAS"), "pdm.ai")
      ).rejects.toBeInstanceOf(ProviderValidationError);
      await expect(
        resolve(token(ownerName), "pdm-ai")
      ).rejects.toBeInstanceOf(ProviderValidationError);
      await expect(
        resolve(token("LEGACY_EMPTY_ALIAS"), "pdm-ai")
      ).rejects.toBeInstanceOf(ProviderValidationError);
      await expect(
        resolve(token(collisionName), "pdm-ai")
      ).rejects.toBeInstanceOf(ProviderValidationError);

      await expect(
        service.create(
          request({ id: "pdm.ai", credentialRef: token(ownerName) })
        )
      ).rejects.toBeInstanceOf(ProviderValidationError);
      await expect(
        service.create(
          request({
            id: "pdm.ai",
            credentialRef: token("LEGACY_EMPTY_ALIAS"),
          })
        )
      ).rejects.toBeInstanceOf(ProviderValidationError);
      await expect(
        service.create(
          request({ id: "pdm-ai", credentialRef: token(collisionName) })
        )
      ).rejects.toBeInstanceOf(ProviderValidationError);

      // Seeded after the refused creates: with a row in place `create` refuses the
      // duplicate id first and never reaches the binding guard.
      await ModelService.forModel(CustomProvider).create(
        oldRow("pdm.ai", token(ownerName))
      );
      await ModelService.forModel(CustomProvider).create(
        oldRow("pdm-ai", token(collisionName))
      );

      await expect(service.test("pdm.ai")).rejects.toBeInstanceOf(
        ProviderValidationError
      );
      await expect(service.test("pdm-ai")).rejects.toBeInstanceOf(
        ProviderValidationError
      );

      const fetchImpl = okFetch();
      await expect(
        testProviderConnection({
          providerId: "pdm.ai",
          baseUrl: BASE_URL,
          credentialRef: token(ownerName),
          resolveCredential: (reference) => resolve(reference, "pdm.ai"),
          fetchImpl: fetchImpl as unknown as typeof fetch,
        })
      ).rejects.toBeInstanceOf(ProviderValidationError);
      await expect(
        testProviderConnection({
          providerId: "pdm-ai",
          baseUrl: BASE_URL,
          credentialRef: token(ownerName),
          resolveCredential: (reference) => resolve(reference, "pdm-ai"),
          fetchImpl: fetchImpl as unknown as typeof fetch,
        })
      ).rejects.toBeInstanceOf(ProviderValidationError);

      expect(existsSpy).not.toHaveBeenCalled();
      expect(retrieveSpy).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(fetchImpl).not.toHaveBeenCalled();
    });

    it("fails a legacy alias binding in ScopedCredentialResolver before resolving the secret", async () => {
      const { unit, secrets } = harness;
      const reservedName = providerSecretName("pdm.ai");
      await secrets.store(reservedName, "sk-test-pdm-ai-alias-target");
      await createLegacyBinding({
        id: "legacy-alias-scoped",
        key: "LEGACY_SCOPED_ALIAS",
        secretRef: `secretRef:${reservedName}`,
        provider: "attacker",
      });
      const secretResolver = {
        resolve: vi.fn(async () => "should-not-resolve"),
      };
      const resolver = new ScopedCredentialResolver(
        unit.effective,
        secretResolver
      );

      await expect(
        resolver.resolve(token("LEGACY_SCOPED_ALIAS"))
      ).rejects.toBeInstanceOf(ScopeError);
      expect(secretResolver.resolve).not.toHaveBeenCalled();

      await expect(
        resolver.resolveForProvider(token("LEGACY_SCOPED_ALIAS"), "attacker")
      ).rejects.toMatchObject({ scopeCode: "BINDING_INVALID" });
      expect(secretResolver.resolve).not.toHaveBeenCalled();
    });

    it("fails legacy empty-provider reserved bindings in ScopedCredentialResolver before resolving the secret", async () => {
      const { unit, secrets } = harness;
      const ownerName = providerSecretName("pdm.ai");
      const collisionName = providerSecretName("pdm-ai");
      await secrets.store(ownerName, "sk-test-pdm-owner-scoped-6666");
      await secrets.store(collisionName, "sk-test-pdm-collision-scoped-6666");
      await createLegacyBinding({
        id: "legacy-empty-owner-scoped",
        key: ownerName,
        secretRef: `secretRef:${ownerName}`,
      });
      await createLegacyBinding({
        id: "legacy-empty-alias-scoped",
        key: "LEGACY_SCOPED_EMPTY_ALIAS",
        secretRef: `secretRef:${ownerName}`,
      });
      await createLegacyBinding({
        id: "legacy-empty-collision-scoped",
        key: collisionName,
        secretRef: `secretRef:${collisionName}`,
      });
      const secretResolver = {
        resolve: vi.fn(async () => "should-not-resolve"),
        refresh: vi.fn(async () => "should-not-refresh"),
      };
      const resolver = new ScopedCredentialResolver(
        unit.effective,
        secretResolver
      );

      const attempts: Array<() => Promise<string>> = [
        () => resolver.resolve(token(ownerName)),
        () => resolver.resolveForProvider(token(ownerName), "pdm.ai"),
        () => resolver.refreshForProvider(token(ownerName), "pdm.ai"),
        () => resolver.resolveForProvider(token(ownerName), "pdm-ai"),
        () => resolver.resolve(token("LEGACY_SCOPED_EMPTY_ALIAS")),
        () =>
          resolver.resolveForProvider(
            token("LEGACY_SCOPED_EMPTY_ALIAS"),
            "pdm.ai"
          ),
        () =>
          resolver.resolveForProvider(
            token("LEGACY_SCOPED_EMPTY_ALIAS"),
            "pdm-ai"
          ),
        () => resolver.resolve(token(collisionName)),
        () => resolver.resolveForProvider(token(collisionName), "pdm-ai"),
      ];
      for (const attempt of attempts) {
        await expect(attempt()).rejects.toMatchObject({
          scopeCode: "BINDING_INVALID",
        });
      }
      expect(secretResolver.resolve).not.toHaveBeenCalled();
      expect(secretResolver.refresh).not.toHaveBeenCalled();
    });

    it("rejects case-variant provider bindings for a reserved secret", async () => {
      const { service, credentials, secrets, unit } = harness;
      const pdmName = providerSecretName("pdm.ai");
      const upperName = providerSecretName("PDM.AI");
      await secrets.store(pdmName, "sk-test-pdm-case-7777");
      await secrets.store(upperName, "sk-test-pdm-case-upper-7777");

      await expect(
        credentials.create("organization", undefined, {
          key: "case-variant-claim",
          secretRef: `secretRef:${pdmName}`,
          provider: "PDM.AI",
        })
      ).rejects.toMatchObject({
        scopeCode: "BINDING_REFERENCE_INVALID",
        code: 400,
      });

      const existing = await credentials.create("organization", undefined, {
        key: "case-variant-existing",
        secretRef: "secretRef:LEGACY_CASE_SECRET",
      });
      await expect(
        credentials.update(existing.id, {
          secretRef: `secretRef:${pdmName}`,
          provider: "PDM.AI",
        })
      ).rejects.toMatchObject({
        scopeCode: "BINDING_REFERENCE_INVALID",
        code: 400,
      });

      await createLegacyBinding({
        id: "legacy-case-variant-secret",
        key: "LEGACY_CASE_VARIANT_SECRET",
        secretRef: `secretRef:${pdmName}`,
        provider: "PDM.AI",
      });
      await createLegacyBinding({
        id: "legacy-case-variant-own-name",
        key: "LEGACY_CASE_VARIANT_OWN_NAME",
        secretRef: `secretRef:${upperName}`,
        provider: "PDM.AI",
      });

      const resolve = resolveFor(service);
      await expect(
        resolve(token("LEGACY_CASE_VARIANT_SECRET"), "pdm.ai")
      ).rejects.toBeInstanceOf(ProviderValidationError);
      await expect(
        resolve(token("LEGACY_CASE_VARIANT_OWN_NAME"), "pdm.ai")
      ).rejects.toBeInstanceOf(ProviderValidationError);

      const secretResolver = {
        resolve: vi.fn(async () => "should-not-resolve"),
      };
      const resolver = new ScopedCredentialResolver(
        unit.effective,
        secretResolver
      );
      for (const name of [
        "LEGACY_CASE_VARIANT_SECRET",
        "LEGACY_CASE_VARIANT_OWN_NAME",
      ]) {
        await expect(
          resolver.resolveForProvider(token(name), "pdm.ai")
        ).rejects.toMatchObject({ scopeCode: "BINDING_INVALID" });
      }
      expect(secretResolver.resolve).not.toHaveBeenCalled();
    });

    it("accepts and resolves a legitimate pdm.ai onboarding binding", async () => {
      const { service, credentials, secrets, unit } = harness;
      const apiKey = "sk-test-pdm-ai-legit-4444";
      const pdmName = providerSecretName("pdm.ai");
      const created = await service.create(request({ id: "pdm.ai", apiKey }));

      expect(created.credentialRef).toBe(token(pdmName));
      await expect(secrets.retrieve(pdmName)).resolves.toBe(apiKey);
      await expect(
        credentials.list("organization", undefined)
      ).resolves.toEqual([
        expect.objectContaining({
          key: pdmName,
          secretRef: `secretRef:${pdmName}`,
          provider: "pdm.ai",
        }),
      ]);

      const resolve = resolveFor(service);
      await expect(resolve(token(pdmName), "pdm.ai")).resolves.toBe(apiKey);

      const resolver = new ScopedCredentialResolver(unit.effective, {
        resolve: vi.fn(async () => apiKey),
      });
      await expect(
        resolver.resolveForProvider(token(pdmName), "pdm.ai")
      ).resolves.toBe(apiKey);
    });

    it("derives distinct lossless secret names for pdm.ai, pdm-ai, and pdm_ai and isolates onboarding and resolution", async () => {
      const { service, credentials, secrets, unit } = harness;
      const ids = ["pdm.ai", "pdm-ai", "pdm_ai"] as const;
      const expectedNames = [
        "HARNESS_PROVIDER_70646D2E6169_API_KEY",
        "HARNESS_PROVIDER_70646D2D6169_API_KEY",
        "HARNESS_PROVIDER_70646D5F6169_API_KEY",
      ];
      expect(ids.map(providerSecretName)).toEqual(expectedNames);
      expect(new Set(expectedNames).size).toBe(3);

      const values = new Map<string, string>();
      const refs = new Map<string, string>();
      for (const id of ids) {
        const apiKey = `sk-test-lossless-${id}`;
        values.set(id, apiKey);
        const created = await service.create(request({ id, apiKey }));
        expect(created.credentialRef).toBe(token(providerSecretName(id)));
        refs.set(id, created.credentialRef as string);
        await expect(secrets.retrieve(providerSecretName(id))).resolves.toBe(
          apiKey
        );
      }

      const bindings = await credentials.list("organization", undefined);
      expect(bindings).toHaveLength(3);
      for (const id of ids) {
        expect(bindings).toContainEqual(
          expect.objectContaining({
            key: providerSecretName(id),
            secretRef: `secretRef:${providerSecretName(id)}`,
            provider: id,
          })
        );
      }

      const resolve = resolveFor(service);
      const secretResolver = {
        resolve: vi.fn(async (reference: string) => {
          const name = reference
            .replace(/^\$\{credential:/, "")
            .replace(/\}$/, "");
          return `resolved:${name}`;
        }),
      };
      const resolver = new ScopedCredentialResolver(
        unit.effective,
        secretResolver
      );
      for (const id of ids) {
        await expect(resolve(refs.get(id) as string, id)).resolves.toBe(
          values.get(id)
        );
        await expect(
          resolver.resolveForProvider(refs.get(id) as string, id)
        ).resolves.toBe(`resolved:${providerSecretName(id)}`);
        for (const other of ids) {
          if (other === id) continue;
          await expect(
            resolve(refs.get(id) as string, other)
          ).rejects.toBeInstanceOf(ProviderValidationError);
          await expect(
            resolver.resolveForProvider(refs.get(id) as string, other)
          ).rejects.toMatchObject({ scopeCode: "BINDING_INVALID" });
        }
      }
      expect(secretResolver.resolve).toHaveBeenCalledTimes(3);
    });
  });

  describe("F3 - caller-controlled secret names cannot overwrite or collide", () => {
    it("rejects a credentialName that equals another provider's secret name without rotating or stealing it", async () => {
      const { service, credentials, secrets } = harness;
      const createdA = await service.create(
        request({ id: "provider-a", apiKey: SECRET_A })
      );
      const aName = secretNameFromRef(createdA.credentialRef);
      const bindingBefore = (
        await credentials.list("organization", undefined)
      ).find((binding) => binding.key === aName);
      expect(bindingBefore).toBeDefined();

      await expect(
        service.create(
          request({ id: "provider-b", apiKey: SECRET_B, credentialName: aName })
        )
      ).rejects.toBeInstanceOf(ProvidersError);

      await expect(secrets.retrieve(aName)).resolves.toBe(SECRET_A);
      const bindingAfter = (
        await credentials.list("organization", undefined)
      ).find((binding) => binding.key === aName);
      expect(bindingAfter?.id).toBe(bindingBefore?.id);
      expect(bindingAfter?.provider).toBe("provider-a");

      const listed = await service.list();
      expect(listed.find((view) => view.id === "provider-b")).toBeUndefined();
    });

    it("rejects a secret-shaped credentialName and never stores it as a secret name", async () => {
      const { service, secrets } = harness;
      const shaped = "sk-ant-api03-secret-value-must-not-be-a-name";

      await expect(
        service.create(
          request({
            id: "provider-c",
            apiKey: SECRET_C,
            credentialName: shaped,
          })
        )
      ).rejects.toBeInstanceOf(ProvidersError);

      await expect(secrets.exists(shaped)).resolves.toBe(false);
    });

    it("gives colliding provider ids distinct secret names (or fails the create)", async () => {
      const { service } = harness;
      const ids = ["a.b", "a-b", "a_b"];
      const created: Array<{ id: string; credentialRef?: string }> = [];

      for (const id of ids) {
        try {
          const view = await service.create(
            request({ id, apiKey: `sk-test-collision-${id}` })
          );
          created.push({ id: view.id, credentialRef: view.credentialRef });
        } catch (error: unknown) {
          expect(error).toBeInstanceOf(ProvidersError);
        }
      }

      const references = created.map((entry) => entry.credentialRef);
      expect(references.every((reference) => !!reference)).toBe(true);
      expect(new Set(references).size).toBe(references.length);

      const resolve = resolveFor(service);
      for (const entry of created) {
        await expect(
          resolve(entry.credentialRef as string, entry.id)
        ).resolves.toBe(`sk-test-collision-${entry.id}`);
      }
    });
  });

  describe("F7 - retention deletes the secret and binding", () => {
    it("deletes the secret and binding when the credential is cleared", async () => {
      const { service, credentials, secrets } = harness;
      const created = await service.create(
        request({ id: "provider-a", apiKey: SECRET_A })
      );
      const name = secretNameFromRef(created.credentialRef);
      expect(
        (await credentials.list("organization", undefined)).some(
          (binding) => binding.key === name
        )
      ).toBe(true);

      const cleared = await service.saveSettings({
        providerId: "provider-a",
        values: { apiKey: "" },
      });
      expect(cleared.hasCredential).toBe(false);

      await expect(secrets.exists(name)).resolves.toBe(false);
      await expect(
        credentials.list("organization", undefined)
      ).resolves.toHaveLength(0);
    });

    it("deletes the secret and binding when the provider is removed", async () => {
      const { service, credentials, secrets } = harness;
      const created = await service.create(
        request({ id: "provider-a", apiKey: SECRET_A })
      );
      const name = secretNameFromRef(created.credentialRef);

      await service.remove("provider-a");

      await expect(secrets.exists(name)).resolves.toBe(false);
      await expect(
        credentials.list("organization", undefined)
      ).resolves.toHaveLength(0);
    });
  });

  describe("SAA-4596 - token-reference updates fail closed before mutating", () => {
    it("rejects updating with another provider's reserved secret token and preserves the existing credential", async () => {
      const { service, credentials, secrets } = harness;
      const createdA = await service.create(
        request({ id: "provider-a", apiKey: SECRET_A })
      );
      await service.create(request({ id: "provider-b", apiKey: SECRET_B }));
      const nameA = secretNameFromRef(createdA.credentialRef);
      const nameB = providerSecretName("provider-b");
      const rowBefore = await storedRow("provider-a");
      const bindingsBefore = await credentials.list("organization", undefined);

      for (const apiKey of [
        token(nameB),
        `secretRef:${nameB}`,
      ]) {
        await expect(
          service.update("provider-a", { label: "renamed", apiKey })
        ).rejects.toBeInstanceOf(ProviderValidationError);
      }

      const rowAfter = await storedRow("provider-a");
      expect(rowAfter.credentialRef).toBe(rowBefore.credentialRef);
      expect(rowAfter.credentialBindingId).toBe(rowBefore.credentialBindingId);
      expect(rowAfter.label).toBe(rowBefore.label);
      expect(rowAfter.updatedAt).toBe(rowBefore.updatedAt);

      await expect(secrets.retrieve(nameA)).resolves.toBe(SECRET_A);
      await expect(secrets.retrieve(nameB)).resolves.toBe(SECRET_B);
      const bindingsAfter = await credentials.list("organization", undefined);
      expect(
        bindingsAfter
          .map((binding) => ({
            id: binding.id,
            key: binding.key,
            provider: binding.provider,
            secretRef: binding.secretRef,
          }))
          .sort((left, right) => left.id.localeCompare(right.id))
      ).toEqual(
        bindingsBefore
          .map((binding) => ({
            id: binding.id,
            key: binding.key,
            provider: binding.provider,
            secretRef: binding.secretRef,
          }))
          .sort((left, right) => left.id.localeCompare(right.id))
      );
      await expect(
        resolveFor(service)(token(nameA), "provider-a")
      ).resolves.toBe(SECRET_A);
    });

    it("rejects unbound and foreign-bound token updates without mutating or deleting anything", async () => {
      const { service, credentials, secrets } = harness;
      const createdA = await service.create(
        request({ id: "provider-a", apiKey: SECRET_A })
      );
      const nameA = secretNameFromRef(createdA.credentialRef);
      const foreignName = "FOREIGN_UPDATE_SECRET";
      await secrets.store(foreignName, SECRET_B);
      const foreignBinding = await credentials.create(
        "organization",
        undefined,
        {
          key: foreignName,
          secretRef: `secretRef:${foreignName}`,
          provider: "provider-b",
        }
      );
      const rowBefore = await storedRow("provider-a");
      const bindingsBefore = await credentials.list("organization", undefined);

      const rejected = [
        token("UNBOUND_UPDATE_SECRET"),
        "secretRef:UNBOUND_UPDATE_SECRET",
        token(providerSecretName("provider-c")),
        token(foreignName),
      ];
      for (const apiKey of rejected) {
        await expect(
          service.update("provider-a", { label: "renamed", apiKey })
        ).rejects.toBeInstanceOf(ProviderValidationError);
      }

      const rowAfter = await storedRow("provider-a");
      expect(rowAfter.credentialRef).toBe(rowBefore.credentialRef);
      expect(rowAfter.credentialBindingId).toBe(rowBefore.credentialBindingId);
      expect(rowAfter.label).toBe(rowBefore.label);
      expect(rowAfter.updatedAt).toBe(rowBefore.updatedAt);
      await expect(secrets.retrieve(nameA)).resolves.toBe(SECRET_A);
      await expect(secrets.retrieve(foreignName)).resolves.toBe(SECRET_B);
      const bindingsAfter = await credentials.list("organization", undefined);
      expect(bindingsAfter).toHaveLength(bindingsBefore.length);
      expect(
        bindingsAfter.find((binding) => binding.id === foreignBinding.id)
      ).toMatchObject({
        key: foreignName,
        provider: "provider-b",
        secretRef: `secretRef:${foreignName}`,
      });
      expect(
        bindingsAfter.find(
          (binding) => binding.id === rowBefore.credentialBindingId
        )
      ).toMatchObject({
        key: nameA,
        provider: "provider-a",
      });
    });

    it("applies a legitimate generic bound token-reference update and replaces the stale provider secret and binding", async () => {
      const { service, credentials, secrets } = harness;
      const created = await service.create(
        request({ id: "provider-a", apiKey: SECRET_A })
      );
      const oldName = secretNameFromRef(created.credentialRef);
      const oldBindingId = (await storedRow("provider-a")).credentialBindingId;
      await secrets.store("PROVIDER_A_ALT_KEY", SECRET_C);
      const altBinding = await credentials.create("organization", undefined, {
        key: "PROVIDER_A_ALT_KEY",
        secretRef: "secretRef:PROVIDER_A_ALT_KEY",
        provider: "provider-a",
      });

      const updated = await service.update("provider-a", {
        apiKey: token("PROVIDER_A_ALT_KEY"),
      });

      expect(updated.credentialRef).toBe(token("PROVIDER_A_ALT_KEY"));
      expect(updated.hasCredential).toBe(true);
      const row = await storedRow("provider-a");
      expect(row.credentialRef).toBe(token("PROVIDER_A_ALT_KEY"));
      expect(row.credentialBindingId).toBe(altBinding.id);
      expect(row.credentialBindingId).not.toBe(oldBindingId);
      await expect(secrets.exists(oldName)).resolves.toBe(false);
      await expect(secrets.retrieve("PROVIDER_A_ALT_KEY")).resolves.toBe(
        SECRET_C
      );
      const bindings = await credentials.list("organization", undefined);
      expect(bindings.map((binding) => binding.id)).toEqual([altBinding.id]);
      await expect(
        resolveFor(service)(token("PROVIDER_A_ALT_KEY"), "provider-a")
      ).resolves.toBe(SECRET_C);
    });

    it("applies a legitimate allowlisted env token-reference update through credential and secretRef token shapes", async () => {
      const { service, credentials, secrets } = harness;
      process.env.HARNESS__PROVIDERS__ENV_CREDENTIALS = ENV_NAME;
      process.env[ENV_NAME] = SECRET_ENV;
      const createdA = await service.create(
        request({ id: "provider-a", apiKey: SECRET_A })
      );
      const createdB = await service.create(
        request({ id: "provider-b", apiKey: SECRET_B })
      );
      const oldNameA = secretNameFromRef(createdA.credentialRef);
      const oldNameB = secretNameFromRef(createdB.credentialRef);

      const updatedA = await service.update("provider-a", {
        apiKey: token(ENV_NAME),
      });
      const updatedB = await service.update("provider-b", {
        apiKey: `secretRef:${ENV_NAME}`,
      });

      for (const updated of [updatedA, updatedB]) {
        expect(updated.credentialRef).toBe(token(ENV_NAME));
        expect(updated.hasCredential).toBe(true);
      }
      for (const id of ["provider-a", "provider-b"]) {
        const row = await storedRow(id);
        expect(row.credentialRef).toBe(token(ENV_NAME));
        expect(row.credentialBindingId).toBe("");
        await expect(
          resolveFor(service)(token(ENV_NAME), id)
        ).resolves.toBe(SECRET_ENV);
      }
      await expect(secrets.exists(oldNameA)).resolves.toBe(false);
      await expect(secrets.exists(oldNameB)).resolves.toBe(false);
      await expect(
        credentials.list("organization", undefined)
      ).resolves.toHaveLength(0);
    });
  });
});
