import "reflect-metadata";
import {
  ScopedCredentialResolver,
  type EffectiveCredentialSource,
  type SecretReferenceSource,
} from "../../../../src/backend/core/scoping/ScopedCredentialResolver";
import { ScopeError } from "../../../../src/backend/core/scoping/errors";
import type {
  BindingScope,
  EffectiveCredentialBinding,
} from "../../../../src/backend/core/scoping/models";
import { describe, it, expect } from "vitest";

const SECRET = "sk-resolved-live-secret";

interface SourceCall {
  scope: BindingScope;
  key: string;
}

function binding(
  key: string,
  secretRef: string
): EffectiveCredentialBinding {
  return {
    binding: {
      id: `binding-${key}`,
      scopeType: "organization",
      scopeId: "organization",
      organizationId: "organization",
      key,
      secretRef,
      createdAt: 1,
      updatedAt: 1,
    },
    effectiveScope: "organization",
    sourceId: "organization",
  };
}

function sourceFor(
  bindings: Record<string, EffectiveCredentialBinding>,
  calls: SourceCall[]
): EffectiveCredentialSource {
  return {
    async resolveCredential(scope, key) {
      calls.push({ scope, key });
      const found = bindings[key];
      if (!found) throw new Error(`missing binding ${key}`);
      return found;
    },
  };
}

function secretStore(
  calls: Array<{ method: "resolve" | "refresh"; value: string }>,
  value = SECRET
): SecretReferenceSource {
  return {
    async resolve(reference: string) {
      calls.push({ method: "resolve", value: reference });
      return value;
    },
    async refresh(reference: string) {
      calls.push({ method: "refresh", value: reference });
      return value;
    },
  };
}

describe("ScopedCredentialResolver", () => {
  it("resolves a token through the effective binding and the secret store", async () => {
    const sourceCalls: SourceCall[] = [];
    const secretCalls: Array<{
      method: "resolve" | "refresh";
      value: string;
    }> = [];
    const scope = { organizationId: "acme", projectId: "project-1" };
    const resolver = new ScopedCredentialResolver(
      sourceFor(
        { DEEPSEEK: binding("DEEPSEEK", "${credential:ENV_DEEPSEEK}") },
        sourceCalls
      ),
      secretStore(secretCalls),
      scope
    );

    const resolved = await resolver.resolve("Bearer ${credential:DEEPSEEK}");

    expect(resolved).toBe(`Bearer ${SECRET}`);
    expect(sourceCalls).toEqual([{ scope, key: "DEEPSEEK" }]);
    expect(secretCalls).toEqual([
      { method: "resolve", value: "${credential:ENV_DEEPSEEK}" },
    ]);
  });

  it("normalizes a secretRef:name binding before handing it to the secret store", async () => {
    const secretCalls: Array<{
      method: "resolve" | "refresh";
      value: string;
    }> = [];
    const resolver = new ScopedCredentialResolver(
      sourceFor(
        { DEEPSEEK: binding("DEEPSEEK", "secretRef:ENV_DEEPSEEK") },
        []
      ),
      secretStore(secretCalls)
    );

    await resolver.resolve("${credential:DEEPSEEK}");

    expect(secretCalls).toEqual([
      { method: "resolve", value: "${credential:ENV_DEEPSEEK}" },
    ]);
  });

  it("refresh delegates to the secret store refresh path", async () => {
    const secretCalls: Array<{
      method: "resolve" | "refresh";
      value: string;
    }> = [];
    const resolver = new ScopedCredentialResolver(
      sourceFor(
        { DEEPSEEK: binding("DEEPSEEK", "${credential:ENV_DEEPSEEK}") },
        []
      ),
      secretStore(secretCalls)
    );

    const resolved = await resolver.refresh("${credential:DEEPSEEK}");

    expect(resolved).toBe(SECRET);
    expect(secretCalls).toEqual([
      { method: "refresh", value: "${credential:ENV_DEEPSEEK}" },
    ]);
  });

  it("returns a value without references unchanged and performs no lookup", async () => {
    const sourceCalls: SourceCall[] = [];
    const secretCalls: Array<{
      method: "resolve" | "refresh";
      value: string;
    }> = [];
    const resolver = new ScopedCredentialResolver(
      sourceFor({}, sourceCalls),
      secretStore(secretCalls)
    );

    await expect(resolver.resolve("plain-value")).resolves.toBe("plain-value");
    expect(sourceCalls).toEqual([]);
    expect(secretCalls).toEqual([]);
  });

  it("resolves every distinct token in one value", async () => {
    const secretCalls: Array<{
      method: "resolve" | "refresh";
      value: string;
    }> = [];
    const resolver = new ScopedCredentialResolver(
      sourceFor(
        {
          FIRST: binding("FIRST", "${credential:ENV_FIRST}"),
          SECOND: binding("SECOND", "${credential:ENV_SECOND}"),
        },
        []
      ),
      secretStore(secretCalls, SECRET)
    );

    const resolved = await resolver.resolve(
      "${credential:FIRST}:${credential:SECOND}:${credential:FIRST}"
    );

    expect(resolved).toBe(`${SECRET}:${SECRET}:${SECRET}`);
    expect(secretCalls.map((call) => call.value)).toEqual([
      "${credential:ENV_FIRST}",
      "${credential:ENV_SECOND}",
    ]);
  });

  it("never exposes the secret value to the effective-binding source", async () => {
    const sourceCalls: SourceCall[] = [];
    const resolver = new ScopedCredentialResolver(
      sourceFor(
        { DEEPSEEK: binding("DEEPSEEK", "${credential:ENV_DEEPSEEK}") },
        sourceCalls
      ),
      secretStore([], SECRET)
    );

    const resolved = await resolver.resolve("${credential:DEEPSEEK}");

    expect(resolved).toBe(SECRET);
    expect(JSON.stringify(sourceCalls)).not.toContain(SECRET);
    expect(JSON.stringify(sourceCalls)).toContain(DEEPSEEK_PLACEHOLDER);
  });

  it("propagates a missing-binding failure without inventing a value", async () => {
    const resolver = new ScopedCredentialResolver(
      sourceFor({}, []),
      secretStore([])
    );

    await expect(resolver.resolve("${credential:MISSING}")).rejects.toThrow(
      "missing binding MISSING"
    );
  });

  it("throws BINDING_REFERENCE_UNRESOLVED when a token remains after substitution", async () => {
    const resolver = new ScopedCredentialResolver(
      sourceFor(
        { DEEPSEEK: binding("DEEPSEEK", "${credential:ENV_DEEPSEEK}") },
        []
      ),
      secretStore([], "${credential:LEFTOVER}")
    );

    const error = await resolver
      .resolve("Bearer ${credential:DEEPSEEK}")
      .then(() => {
        throw new Error("expected the resolver to reject, but it resolved");
      })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ScopeError);
    expect((error as ScopeError).scopeCode).toBe(
      "BINDING_REFERENCE_UNRESOLVED"
    );
    expect((error as ScopeError).code).toBe(500);
  });

  it("rejects a binding that is scoped to a different provider", async () => {
    const scoped = binding("PROVIDER_KEY", "${credential:ENV_KEY}");
    scoped.binding.provider = "provider-a";
    const resolver = new ScopedCredentialResolver(
      sourceFor({ PROVIDER_KEY: scoped }, []),
      secretStore([])
    );

    const error = await resolver
      .resolveForProvider("${credential:PROVIDER_KEY}", "provider-b")
      .then(() => {
        throw new Error("expected the resolver to reject, but it resolved");
      })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ScopeError);
    expect((error as ScopeError).scopeCode).toBe("BINDING_INVALID");
    await expect(
      resolver.resolveForProvider("${credential:PROVIDER_KEY}", "provider-a")
    ).resolves.toBe(SECRET);
  });
});

const DEEPSEEK_PLACEHOLDER = "DEEPSEEK";
