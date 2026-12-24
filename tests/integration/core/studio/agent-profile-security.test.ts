import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { ModelService } from "@decaf-ts/core";
import { StudioError } from "../../../../src/backend/core/studio/errors";
import { AgentProfile } from "../../../../src/backend/core/studio/models";
import {
  bootStudioWorkflowUnit,
  stubCost,
  stubLlm,
  type StudioWorkflowUnit,
} from "../workflow/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

function createRequest(overrides: Record<string, any> = {}) {
  return {
    name: "Reviewer",
    description: "Reviews changes",
    persona: "You are a careful reviewer.",
    provider: "deepseek",
    model: "deepseek-chat",
    tools: ["read"],
    settings: { temperature: 0.2 },
    ...overrides,
  };
}

function rawProfileService(): ModelService<AgentProfile> {
  return ModelService.forModel<AgentProfile, ModelService<AgentProfile>>(
    AgentProfile
  );
}

describe("AgentProfileService settings secret redaction (M-4)", () => {
  let unit: StudioWorkflowUnit;

  beforeEach(async () => {
    unit = await bootStudioWorkflowUnit("agent-profile-secrets");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("redacts secret-like settings on create, get, list, and update", async () => {
    const created = await unit.agents.create(
      createRequest({
        settings: {
          apiKey: "sk-secret",
          temperature: 0.2,
          nested: { accessToken: "tok-abc", level: 3 },
        },
      })
    );

    expect(created.settings).toEqual({
      apiKey: "[redacted]",
      temperature: 0.2,
      nested: { accessToken: "[redacted]", level: 3 },
    });
    expect(JSON.stringify(created)).not.toContain("sk-secret");
    expect(JSON.stringify(created)).not.toContain("tok-abc");

    const fetched = await unit.agents.get(created.id);
    expect(fetched.settings).toEqual(created.settings);
    expect(JSON.stringify(fetched)).not.toContain("sk-secret");

    const listed = (await unit.agents.list()).find(
      (entry) => entry.id === created.id
    );
    expect(listed?.settings).toEqual(created.settings);
    expect(JSON.stringify(listed)).not.toContain("sk-secret");

    const updated = await unit.agents.update(created.id, {
      settings: { apiKey: "sk-new", temperature: 0.5 },
    });
    expect(updated.settings).toEqual({
      apiKey: "[redacted]",
      temperature: 0.5,
    });
    expect(JSON.stringify(updated)).not.toContain("sk-new");

    const reread = await unit.agents.get(created.id);
    expect(reread.settings).toEqual({
      apiKey: "[redacted]",
      temperature: 0.5,
    });
    expect(JSON.stringify(reread)).not.toContain("sk-new");
  });

  it("redacts the published version snapshot while preserving non-secret settings", async () => {
    const created = await unit.agents.create(
      createRequest({ settings: { apiKey: "sk-secret", temperature: 0.2 } })
    );

    const version = await unit.agents.publish(created.id);
    const snapshotSettings = (version.snapshot as Record<string, any>).settings;
    expect(snapshotSettings).toEqual({
      apiKey: "[redacted]",
      temperature: 0.2,
    });
    expect(JSON.stringify(version)).not.toContain("sk-secret");

    const stored = await unit.agents.getVersion(created.id, 1);
    expect((stored.snapshot as Record<string, any>).settings).toEqual({
      apiKey: "[redacted]",
      temperature: 0.2,
    });
    expect(JSON.stringify(stored)).not.toContain("sk-secret");
  });

  it("redacts a pre-existing row with secret-like keys on read and publish", async () => {
    const now = Date.now();
    const legacy = new AgentProfile({
      id: randomUUID(),
      name: "Legacy reviewer",
      persona: "Legacy persona",
      provider: "deepseek",
      model: "deepseek-chat",
      cheapModel: "deepseek-chat",
      fallbackModel: "deepseek-chat",
      tools: [],
      settings: { openaiApiKey: "sk-legacy-secret", temperature: 0.3 },
      revision: 0,
      createdAt: now,
      updatedAt: now,
    });
    await rawProfileService().create(legacy);

    const fetched = await unit.agents.get(legacy.id);
    expect(fetched.settings).toEqual({
      openaiApiKey: "[redacted]",
      temperature: 0.3,
    });
    expect(JSON.stringify(fetched)).not.toContain("sk-legacy-secret");

    const version = await unit.agents.publish(legacy.id);
    expect((version.snapshot as Record<string, any>).settings).toEqual({
      openaiApiKey: "[redacted]",
      temperature: 0.3,
    });
    expect(JSON.stringify(version)).not.toContain("sk-legacy-secret");

    const stored = await unit.agents.getVersion(legacy.id, 1);
    expect((stored.snapshot as Record<string, any>).settings).toEqual({
      openaiApiKey: "[redacted]",
      temperature: 0.3,
    });
    expect(JSON.stringify(stored)).not.toContain("sk-legacy-secret");
  });
});

describe("AgentProfileService test-bench hardening (L-2)", () => {
  let unit: StudioWorkflowUnit;

  beforeEach(async () => {
    unit = await bootStudioWorkflowUnit("agent-profile-bench-limits");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  async function benchAgent() {
    const created = await unit.agents.create(createRequest());
    return created.id;
  }

  it("rejects an overlong provider or model with a 400 StudioError", async () => {
    const id = await benchAgent();
    const llm = stubLlm("bench reply");

    const providerError = await unit.agents
      .testBench(
        id,
        { input: "hello", provider: "p".repeat(130) },
        { llm: llm as any }
      )
      .catch((error) => error);
    expect(providerError).toBeInstanceOf(StudioError);
    expect((providerError as StudioError).code).toBe(400);

    const modelError = await unit.agents
      .testBench(
        id,
        { input: "hello", model: "m".repeat(220) },
        { llm: llm as any }
      )
      .catch((error) => error);
    expect(modelError).toBeInstanceOf(StudioError);
    expect((modelError as StudioError).code).toBe(400);

    expect(llm.stream).not.toHaveBeenCalled();
  });

  it("enforces a maxCalls ceiling with a 429 on the next call", async () => {
    const id = await benchAgent();
    const llm = stubLlm("bench reply");
    const cost = stubCost();
    unit.agents.configureTestBenchLimits({ maxCalls: 1 });

    const first = await unit.agents.testBench(
      id,
      { input: "hello" },
      { llm: llm as any, cost: cost as any }
    );
    expect(first.output).toBe("bench reply");

    const secondError = await unit.agents
      .testBench(id, { input: "again" }, { llm: llm as any, cost: cost as any })
      .catch((error) => error);
    expect(secondError).toBeInstanceOf(StudioError);
    expect((secondError as StudioError).code).toBe(429);
    expect(llm.stream).toHaveBeenCalledTimes(1);
  });

  it("enforces a maxSpend ceiling with a 429 on the next call", async () => {
    const id = await benchAgent();
    const llm = stubLlm("bench reply");
    const cost = stubCost();
    unit.agents.configureTestBenchLimits({ maxSpend: 0.1 });

    const first = await unit.agents.testBench(
      id,
      { input: "hello" },
      { llm: llm as any, cost: cost as any }
    );
    expect(first.totalCost).toBeCloseTo(0.25);

    const secondError = await unit.agents
      .testBench(id, { input: "again" }, { llm: llm as any, cost: cost as any })
      .catch((error) => error);
    expect(secondError).toBeInstanceOf(StudioError);
    expect((secondError as StudioError).code).toBe(429);
    expect(llm.stream).toHaveBeenCalledTimes(1);
  });
});

// F-2 (SAA-3329): the secret-key match was broadened (any *Key suffix,
// signing/encryption/master/client/app key, passphrase, bearer, jwt, dsn,
// connectionString, cookie, auth variants) and the whole subtree is redacted
// past the maximum depth with cycle detection, so no cleartext is persisted or
// returned from any read surface.
describe("AgentProfileService broadened settings redaction (F-2)", () => {
  let unit: StudioWorkflowUnit;

  beforeEach(async () => {
    unit = await bootStudioWorkflowUnit("agent-profile-redaction-breadth");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  const SECRET_KEYS = {
    signingKey: "sig-secret-value",
    encryptionKey: "enc-secret-value",
    masterKey: "master-secret-value",
    clientKey: "client-secret-value",
    appKey: "app-secret-value",
    passphrase: "passphrase-secret-value",
    bearer: "bearer-secret-value",
    jwt: "jwt-secret-value",
    connectionString: "connection-secret-value",
    dsn: "dsn-secret-value",
    cookie: "cookie-secret-value",
  } as const;

  const SECRET_VALUES = Object.values(SECRET_KEYS);

  function expectAllSecretKeysRedacted(settings: Record<string, any> | undefined) {
    expect(settings).toBeDefined();
    for (const key of Object.keys(SECRET_KEYS)) {
      expect(settings?.[key]).toBe("[redacted]");
    }
    for (const value of SECRET_VALUES) {
      expect(JSON.stringify(settings)).not.toContain(value);
    }
  }

  it("redacts the broadened secret keys on create, get, list, update, publish, and version read", async () => {
    const created = await unit.agents.create(
      createRequest({
        settings: {
          ...SECRET_KEYS,
          temperature: 0.2,
          nested: { level: 3, label: "keep-me" },
        },
      })
    );
    expectAllSecretKeysRedacted(created.settings);
    expect(created.settings.temperature).toBe(0.2);
    expect(created.settings.nested).toEqual({ level: 3, label: "keep-me" });
    for (const value of SECRET_VALUES) {
      expect(JSON.stringify(created)).not.toContain(value);
    }

    // Nothing secret may be stored in cleartext either; read the raw row.
    const raw = await rawProfileService().read(created.id);
    expectAllSecretKeysRedacted(raw.settings);
    for (const value of SECRET_VALUES) {
      expect(JSON.stringify(raw)).not.toContain(value);
    }

    const fetched = await unit.agents.get(created.id);
    expectAllSecretKeysRedacted(fetched.settings);

    const listed = (await unit.agents.list()).find(
      (entry) => entry.id === created.id
    );
    expect(listed).toBeDefined();
    expectAllSecretKeysRedacted(listed?.settings);

    const updated = await unit.agents.update(created.id, {
      settings: { ...SECRET_KEYS, temperature: 0.7 },
    });
    expectAllSecretKeysRedacted(updated.settings);
    expect(updated.settings.temperature).toBe(0.7);

    const reread = await unit.agents.get(created.id);
    expectAllSecretKeysRedacted(reread.settings);
    expect(reread.settings.temperature).toBe(0.7);

    const version = await unit.agents.publish(created.id);
    expectAllSecretKeysRedacted(
      (version.snapshot as Record<string, any>).settings
    );
    for (const value of SECRET_VALUES) {
      expect(JSON.stringify(version)).not.toContain(value);
    }

    const stored = await unit.agents.getVersion(created.id, 1);
    expectAllSecretKeysRedacted(
      (stored.snapshot as Record<string, any>).settings
    );
    for (const value of SECRET_VALUES) {
      expect(JSON.stringify(stored)).not.toContain(value);
    }
  });

  function nestedApiKey(depth: number, leafValue: string): Record<string, any> {
    let node: any = { apiKey: leafValue };
    for (let index = 0; index < depth; index += 1) {
      node = { child: node };
    }
    return { root: node };
  }

  function deepestNode(settings: Record<string, any>): Record<string, any> {
    let node: any = settings.root;
    let guard = 0;
    while (
      node &&
      typeof node === "object" &&
      !Object.prototype.hasOwnProperty.call(node, "apiKey") &&
      guard < 100
    ) {
      node = node.child;
      guard += 1;
    }
    return node;
  }

  it("redacts an apiKey nested more than ten objects deep on write and read", async () => {
    const created = await unit.agents.create(
      createRequest({ settings: nestedApiKey(12, "sk-deep-secret") })
    );
    expect(deepestNode(created.settings as Record<string, any>).apiKey).toBe(
      "[redacted]"
    );
    expect(JSON.stringify(created)).not.toContain("sk-deep-secret");

    const fetched = await unit.agents.get(created.id);
    expect(deepestNode(fetched.settings as Record<string, any>).apiKey).toBe(
      "[redacted]"
    );
    expect(JSON.stringify(fetched)).not.toContain("sk-deep-secret");
  });

  it("redacts the whole subtree past the maximum depth instead of returning raw nodes", async () => {
    const created = await unit.agents.create(
      createRequest({ settings: nestedApiKey(25, "sk-beyond-depth") })
    );
    expect(JSON.stringify(created.settings)).toContain("[redacted]");
    expect(JSON.stringify(created)).not.toContain("sk-beyond-depth");

    const fetched = await unit.agents.get(created.id);
    expect(JSON.stringify(fetched)).not.toContain("sk-beyond-depth");
  });

  it("round-trips non-secret keys and ordinary nested objects unchanged", async () => {
    const settings = {
      temperature: 0.5,
      topP: 0.9,
      nested: { strategy: "balanced", retries: 2, flags: { cache: true } },
      labels: ["a", "b"],
    };

    const created = await unit.agents.create(createRequest({ settings }));
    expect(created.settings).toEqual(settings);

    const fetched = await unit.agents.get(created.id);
    expect(fetched.settings).toEqual(settings);
  });

  it("does not throw on and does not leak a cyclic settings object", async () => {
    const settings: Record<string, any> = {
      temperature: 0.3,
      apiKey: "sk-cyclic-secret",
      nested: { label: "keep" },
    };
    settings.self = settings;
    settings.nested.parent = settings;

    const created = await unit.agents.create(createRequest({ settings }));
    expect(created.settings.temperature).toBe(0.3);
    expect(created.settings.apiKey).toBe("[redacted]");
    expect(created.settings.self).toBe("[redacted]");
    expect(JSON.stringify(created)).not.toContain("sk-cyclic-secret");

    const fetched = await unit.agents.get(created.id);
    expect(() => JSON.stringify(fetched)).not.toThrow();
    expect(JSON.stringify(fetched)).not.toContain("sk-cyclic-secret");
  });
});
