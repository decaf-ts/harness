import "reflect-metadata";
import {
  DEFAULT_ORGANIZATION_ID,
  SECRET_REF_PREFIX,
  isSecretReference,
  secretReferenceValue,
} from "../../../../src/backend/core/scoping/models";
import { describe, it, expect } from "vitest";

describe("scoping models: secret references", () => {
  it("accepts a full ${credential:...} token as a secret reference", () => {
    expect(isSecretReference("${credential:DEEPSEEK_KEY}")).toBe(true);
    expect(isSecretReference("  ${credential:nested:name}  ")).toBe(true);
  });

  it("accepts a secretRef:name reference and rejects a raw secret value", () => {
    expect(isSecretReference(`${SECRET_REF_PREFIX}DEEPSEEK_KEY`)).toBe(true);
    expect(isSecretReference("secretRef:key with space")).toBe(false);
    expect(isSecretReference("sk-live-raw-secret-value")).toBe(false);
  });

  it("rejects empty, whitespace-only, and non-string values", () => {
    expect(isSecretReference("")).toBe(false);
    expect(isSecretReference("   ")).toBe(false);
    expect(isSecretReference("secretRef:")).toBe(false);
    expect(isSecretReference(undefined)).toBe(false);
    expect(isSecretReference(null)).toBe(false);
    expect(isSecretReference(42)).toBe(false);
    expect(isSecretReference({ secretRef: "secretRef:KEY" })).toBe(false);
  });

  it("passes a credential token through secretReferenceValue unchanged", () => {
    expect(secretReferenceValue("${credential:DEEPSEEK_KEY}")).toBe(
      "${credential:DEEPSEEK_KEY}"
    );
  });

  it("normalizes a secretRef:name reference into a credential token", () => {
    expect(secretReferenceValue("secretRef:DEEPSEEK_KEY")).toBe(
      "${credential:DEEPSEEK_KEY}"
    );
    expect(secretReferenceValue("  secretRef: NAMED_SECRET  ")).toBe(
      "${credential:NAMED_SECRET}"
    );
  });

  it("leaves a value that is neither form untouched after trimming", () => {
    expect(secretReferenceValue("  raw-value  ")).toBe("raw-value");
  });

  it("uses a stable single-organization default", () => {
    expect(DEFAULT_ORGANIZATION_ID).toBe("organization");
  });
});
