import "reflect-metadata";
import {
  assertNoRawSecretValue,
  normalizeOrganizationId,
  normalizeScope,
  normalizeScopeType,
  optionalScopeText,
  scopeText,
  validateConfig,
  validateKey,
  validateProvider,
  validateSecretRef,
} from "../../../../src/backend/core/scoping/scope";
import { ScopeError } from "../../../../src/backend/core/scoping/errors";
import { DEFAULT_ORGANIZATION_ID } from "../../../../src/backend/core/scoping/models";
import { describe, it, expect } from "vitest";

function thrown(fn: () => unknown): ScopeError {
  try {
    fn();
  } catch (error: unknown) {
    if (error instanceof ScopeError) return error;
    throw error;
  }
  throw new Error("expected a ScopeError to be thrown");
}

describe("scoping scope validators", () => {
  it("normalizes an organization scope onto the organization id", () => {
    expect(normalizeScope("organization", undefined, undefined)).toEqual({
      scopeType: "organization",
      scopeId: DEFAULT_ORGANIZATION_ID,
      organizationId: DEFAULT_ORGANIZATION_ID,
    });
    expect(normalizeScope("organization", "acme", "acme")).toEqual({
      scopeType: "organization",
      scopeId: "acme",
      organizationId: "acme",
    });
  });

  it("requires an explicit scope id for project and workspace scopes", () => {
    expect(
      normalizeScope("project", " project-1 ", "acme")
    ).toEqual({
      scopeType: "project",
      scopeId: "project-1",
      organizationId: "acme",
    });
    const error = thrown(() => normalizeScope("workspace", "  ", "acme"));
    expect(error.scopeCode).toBe("SCOPE_INVALID");
    expect(error.code).toBe(400);
  });

  it("rejects unknown scope types", () => {
    const error = thrown(() => normalizeScopeType("tenant"));
    expect(error.scopeCode).toBe("SCOPE_INVALID");
    expect(error.code).toBe(400);
  });

  it("defaults the organization id and trims supplied values", () => {
    expect(normalizeOrganizationId(undefined)).toBe(DEFAULT_ORGANIZATION_ID);
    expect(normalizeOrganizationId("  acme  ")).toBe("acme");
    expect(optionalScopeText("   ", "value", 10)).toBeUndefined();
    expect(optionalScopeText(" acme ", "value", 10)).toBe("acme");
  });

  it("rejects empty or over-long required text", () => {
    expect(thrown(() => scopeText("", "field", 10)).scopeCode).toBe(
      "SCOPE_INVALID"
    );
    expect(thrown(() => scopeText("x".repeat(11), "field", 10)).scopeCode).toBe(
      "SCOPE_INVALID"
    );
  });

  it("accepts only reference forms for secretRef and rejects raw values", () => {
    expect(validateSecretRef("${credential:KEY}")).toBe("${credential:KEY}");
    expect(validateSecretRef("secretRef:KEY")).toBe("secretRef:KEY");
    const error = thrown(() => validateSecretRef("sk-raw-secret"));
    expect(error.scopeCode).toBe("BINDING_REFERENCE_INVALID");
    expect(error.code).toBe(400);
    expect(error.message).not.toContain("sk-raw-secret");
  });

  it("rejects empty and whitespace-only credential names in secretRef", () => {
    for (const value of [
      "${credential:}",
      "${credential:   }",
      "secretRef:",
      "secretRef:   ",
    ]) {
      const error = thrown(() => validateSecretRef(value));
      expect(error.scopeCode).toBe("BINDING_REFERENCE_INVALID");
      expect(error.code).toBe(400);
    }

    const blank = thrown(() => validateSecretRef("   "));
    expect(blank.scopeCode).toBe("SCOPE_INVALID");
    expect(blank.code).toBe(400);
  });

  it("canonicalizes accepted secretRef forms to one token shape", () => {
    expect(validateSecretRef("  ${credential:  OPENAI_API_KEY  }  ")).toBe(
      "${credential:OPENAI_API_KEY}"
    );
    expect(validateSecretRef("  secretRef:OPENAI_API_KEY  ")).toBe(
      "secretRef:OPENAI_API_KEY"
    );
  });

  it("rejects raw secret material inside a secretRef name without echoing it", () => {
    const rawSecretReferences = [
      {
        value: "secretRef:ghp_0123456789abcdefABCDEF0123456789ab",
        secret: "ghp_0123456789abcdefABCDEF0123456789ab",
      },
      {
        value: "${credential:ghp_0123456789abcdefABCDEF0123456789ab}",
        secret: "ghp_0123456789abcdefABCDEF0123456789ab",
      },
      {
        value: "${credential:AKIAIOSFODNN7EXAMPLE}",
        secret: "AKIAIOSFODNN7EXAMPLE",
      },
      {
        value: "secretRef:sk-live_0123456789abcdefABCDEF0123456789",
        secret: "sk-live_0123456789abcdefABCDEF0123456789",
      },
    ];

    for (const { value, secret } of rawSecretReferences) {
      const error = thrown(() => validateSecretRef(value));
      expect(error.scopeCode).toBe("BINDING_REFERENCE_INVALID");
      expect(error.code).toBe(400);
      expect(error.message).not.toContain(value);
      expect(error.message).not.toContain(secret);
      expect(error.message).not.toContain("ghp_");
      expect(error.message).not.toContain("sk-live");
      expect(error.message).not.toContain("AKIAIOSFODNN7EXAMPLE");
    }
  });

  it("rejects a 40+ char high-entropy mixed-case secretRef name", () => {
    const secret = "A1b2C3d4".repeat(5);
    expect(secret).toHaveLength(40);

    const error = thrown(() => validateSecretRef(`secretRef:${secret}`));
    expect(error.scopeCode).toBe("BINDING_REFERENCE_INVALID");
    expect(error.code).toBe(400);
    expect(error.message).not.toContain(secret);
  });

  it.fails(
    "KNOWN GAP: a space right after the secretRef: prefix canonicalizes instead of rejecting",
    () => {
      expect(validateSecretRef("secretRef: GITHUB_TOKEN ")).toBe(
        "secretRef:GITHUB_TOKEN"
      );
    }
  );

  it("still canonicalizes a secretRef name that only looks secret-shaped", () => {
    expect(validateSecretRef("  secretRef:GITHUB_TOKEN  ")).toBe(
      "secretRef:GITHUB_TOKEN"
    );
    expect(validateSecretRef("${credential: GH_TOKEN }")).toBe(
      "${credential:GH_TOKEN}"
    );
    expect(validateSecretRef("secretRef:GITHUB_TOKEN")).toBe(
      "secretRef:GITHUB_TOKEN"
    );
    expect(validateSecretRef("${credential: JIRA_TOKEN }")).toBe(
      "${credential:JIRA_TOKEN}"
    );
  });

  it("validates binding keys and lowercase providers", () => {
    expect(validateKey("  Team.API:KEY-1  ")).toBe("Team.API:KEY-1");
    expect(thrown(() => validateKey("bad key")).scopeCode).toBe(
      "BINDING_INVALID"
    );
    expect(validateProvider("  Jira  ")).toBe("jira");
    expect(thrown(() => validateProvider("Jira Cloud")).scopeCode).toBe(
      "BINDING_INVALID"
    );
  });

  it("normalizes config to a plain object and rejects arrays", () => {
    expect(validateConfig(undefined)).toEqual({});
    expect(validateConfig({ baseUrl: "https://example.test" })).toEqual({
      baseUrl: "https://example.test",
    });
    expect(thrown(() => validateConfig([])).scopeCode).toBe("BINDING_INVALID");
  });

  it("rejects secret-shaped config keys", () => {
    for (const key of [
      "apiKey",
      "api_key",
      "api-key",
      "token",
      "accessToken",
      "refresh_token",
      "secret",
      "clientSecret",
      "password",
      "privateKey",
      "authorization",
      "credential",
    ]) {
      const error = thrown(() => validateConfig({ [key]: "non-secret" }));
      expect(error.scopeCode).toBe("BINDING_REFERENCE_INVALID");
      expect(error.code).toBe(400);
    }
  });

  it("rejects raw-secret-looking config values", () => {
    for (const value of [
      "sk-live-value",
      "ghp_abcdef",
      "github_pat_abcdef",
      "xoxb-abcdef",
      "AKIAABCDEF",
      "-----BEGIN RSA PRIVATE KEY-----",
      "Bearer abcdef",
    ]) {
      const error = thrown(() => validateConfig({ note: value }));
      expect(error.scopeCode).toBe("BINDING_REFERENCE_INVALID");
      expect(error.code).toBe(400);
    }
  });

  it("rejects a raw-secret-looking description", () => {
    const error = thrown(() =>
      assertNoRawSecretValue("ghp_description-secret", "description")
    );
    expect(error.scopeCode).toBe("BINDING_REFERENCE_INVALID");
    expect(error.code).toBe(400);
  });
});
