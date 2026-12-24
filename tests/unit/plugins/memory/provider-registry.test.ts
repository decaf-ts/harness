import "reflect-metadata";
import {
  MemoryConflictError,
  MemoryValidationError,
} from "../../../../plugins/memory/src/errors";
import type { MemoryProviderField } from "../../../../plugins/memory/src/contracts";
import {
  bootMemoryUnit,
  createTestProvider,
  type MemoryUnit,
} from "./support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const SECRET_FIELD_KEY = "accessToken";
const SECRET_REFERENCE = "vault://memory/test#accessToken";
const SECRET_VALUE = "SECRET_VALUE_NEVER_PROJECTED_2053";

const SECRET_FIELDS: MemoryProviderField[] = [
  {
    key: "endpoint",
    label: "Endpoint",
    input: "url",
    required: true,
  },
  {
    key: SECRET_FIELD_KEY,
    label: "Access token",
    input: "secret",
    required: true,
    secret: true,
  },
];

describe("MemoryProviderRegistryService", () => {
  let unit: MemoryUnit;

  beforeEach(async () => {
    unit = await bootMemoryUnit("provider-registry");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("registers and disposes a provider reversibly", () => {
    const { definition } = createTestProvider({ id: "reversible" });

    const dispose = unit.providers.registerProvider(definition);
    const sources = unit.providers.listSources();
    expect(sources.map((source) => source.providerId)).toContain("reversible");
    expect(
      unit.providers.getSource("source:reversible:test-source")
    ).toBeDefined();
    expect(unit.providers.describe().map((entry) => entry.id)).toContain(
      "reversible"
    );

    dispose();
    expect(
      unit.providers.listSources().map((source) => source.providerId)
    ).not.toContain("reversible");
    expect(
      unit.providers.getSource("source:reversible:test-source")
    ).toBeUndefined();
    expect(unit.providers.describe().map((entry) => entry.id)).not.toContain(
      "reversible"
    );

    expect(() => dispose()).not.toThrow();
  });

  it("rejects a duplicate provider id instead of replacing the registration", () => {
    const first = createTestProvider({ id: "duplicate" });
    const second = createTestProvider({ id: "duplicate" });

    unit.providers.registerProvider(first.definition);
    expect(() =>
      unit.providers.registerProvider(second.definition)
    ).toThrow(MemoryConflictError);

    const described = unit.providers
      .describe()
      .filter((entry) => entry.id === "duplicate");
    expect(described).toHaveLength(1);
    expect(described[0].sourceInstanceKeys).toEqual([
      "source:duplicate:test-source",
    ]);
  });

  it("strips secret fields and never exposes a secret value or field key in describe()", async () => {
    const { definition } = createTestProvider({
      id: "secretive",
      fields: SECRET_FIELDS,
    });

    unit.providers.registerProvider(definition, {
      secretRefs: { [SECRET_FIELD_KEY]: SECRET_REFERENCE },
      resolveSecret: async () => SECRET_VALUE,
    });

    const described = unit.providers.describe().find(
      (entry) => entry.id === "secretive"
    );
    expect(described).toBeDefined();
    expect(described?.hasSecrets).toBe(true);
    expect(described?.fields.map((field) => field.key)).toEqual(["endpoint"]);

    const serialized = JSON.stringify(described);
    expect(serialized).not.toContain(SECRET_FIELD_KEY);
    expect(serialized).not.toContain(SECRET_VALUE);
    expect(serialized).not.toContain(SECRET_REFERENCE);
  });

  it("reports the source roles and capabilities declared by each provider", () => {
    const localSources = unit.providers
      .listSources()
      .filter((source) => source.providerId === "mnemon-native");
    expect(localSources.map((source) => source.manifest.role)).toEqual([
      "working-context",
      "narrative",
      "durable-evidence",
    ]);
    for (const source of localSources) {
      expect(source.manifest.capabilities).toEqual(
        expect.arrayContaining(["status", "project", "search", "write"])
      );
    }

    const { definition } = createTestProvider({
      id: "role-probe",
      role: "auxiliary-memory",
      capabilities: ["status", "search"],
    });
    unit.providers.registerProvider(definition);
    const probe = unit.providers
      .listSources()
      .find((source) => source.providerId === "role-probe");
    expect(probe?.manifest.role).toBe("auxiliary-memory");
    expect(probe?.manifest.capabilities).toEqual(["status", "search"]);
  });

  it("requires a secret reference for every declared secret field", () => {
    const { definition } = createTestProvider({
      id: "missing-secret-ref",
      fields: SECRET_FIELDS,
    });
    expect(() => unit.providers.registerProvider(definition)).toThrow(
      MemoryValidationError
    );

    const { definition: mismatched } = createTestProvider({
      id: "unknown-secret-ref",
      fields: SECRET_FIELDS,
    });
    expect(() =>
      unit.providers.registerProvider(mismatched, {
        secretRefs: { notAField: SECRET_REFERENCE },
      })
    ).toThrow(MemoryValidationError);
  });
});
