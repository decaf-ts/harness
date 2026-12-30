import {
  ApiKeyFailureError,
  errorFromApiStatus,
  isApiKeyFailure,
  isQuotaFailureMessage,
  parseResetDuration,
  splitApiKeys,
} from "../../../../plugins/modlens/src/providers/api-keys";
import { ModlensProviderError } from "../../../../plugins/modlens/src/errors";
import { describe, it, expect } from "vitest";

describe("modlens api key splitting", () => {
  it("splits comma separated keys, trims them and drops empty entries", () => {
    expect(splitApiKeys(" key-a, key-b ,, key-c , ")).toEqual([
      "key-a",
      "key-b",
      "key-c",
    ]);
  });

  it("returns no keys for missing or non-string values", () => {
    expect(splitApiKeys(undefined)).toEqual([]);
    expect(splitApiKeys(null)).toEqual([]);
    expect(splitApiKeys("")).toEqual([]);
    expect(splitApiKeys("  ,  ")).toEqual([]);
    expect(splitApiKeys(42 as unknown as string)).toEqual([]);
  });
});

describe("modlens quota and reset parsing", () => {
  it("parses hour, minute and second reset durations", () => {
    expect(parseResetDuration("Resets in 2h3m4s")).toBe(
      (2 * 3600 + 3 * 60 + 4) * 1000
    );
    expect(parseResetDuration("Reset in 5m")).toBe(5 * 60 * 1000);
    expect(parseResetDuration("Resets in 30s")).toBe(30 * 1000);
    expect(parseResetDuration("Resets in 2h")).toBe(2 * 3600 * 1000);
  });

  it("returns null when no reset duration is present", () => {
    expect(parseResetDuration("quota exceeded")).toBeNull();
    expect(parseResetDuration("Resets in")).toBeNull();
    expect(parseResetDuration("")).toBeNull();
  });

  it("recognises quota failure wording", () => {
    for (const message of [
      "Quota exceeded for this project",
      "Payment Required",
      "insufficient credits",
      "out of credits",
      "your balance is exhausted",
      "credit limit reached",
      "usage cap exceeded",
    ]) {
      expect(isQuotaFailureMessage(message)).toBe(true);
    }
    expect(isQuotaFailureMessage("invalid request body")).toBe(false);
  });
});

describe("modlens api status classification", () => {
  it("classifies 5xx responses as provider errors, not key failures", () => {
    const error = errorFromApiStatus(503, "Gemini API error 503");
    expect(error).toBeInstanceOf(ModlensProviderError);
    expect(error).not.toBeInstanceOf(ApiKeyFailureError);
    expect(isApiKeyFailure(error)).toBe(false);
  });

  it("classifies 432/433 as monthly quota failures and keeps the reset", () => {
    for (const status of [432, 433]) {
      const error = errorFromApiStatus(
        status,
        "monthly cap reached",
        "Resets in 1h2m"
      );
      expect(isApiKeyFailure(error)).toBe(true);
      expect((error as ApiKeyFailureError).quotaCooldown).toBe("monthly");
      expect((error as ApiKeyFailureError).resetAfterMs).toBe(3720000);
    }
  });

  it("classifies auth and rate-limit statuses as key failures without a quota cooldown", () => {
    for (const status of [401, 403, 429]) {
      const error = errorFromApiStatus(status, "auth problem", "try later");
      expect(isApiKeyFailure(error)).toBe(true);
      expect((error as ApiKeyFailureError).quotaCooldown).toBe("none");
      expect((error as ApiKeyFailureError).resetAfterMs).toBeNull();
    }
  });

  it("escalates a quota or reset detail to the default cooldown", () => {
    const quota = errorFromApiStatus(
      429,
      "rate limited",
      "quota exceeded for this key"
    );
    expect(isApiKeyFailure(quota)).toBe(true);
    expect((quota as ApiKeyFailureError).quotaCooldown).toBe("default");

    const reset = errorFromApiStatus(
      429,
      "rate limited",
      "Resets in 10m"
    );
    expect((reset as ApiKeyFailureError).quotaCooldown).toBe("default");
    expect((reset as ApiKeyFailureError).resetAfterMs).toBe(600000);
  });

  it("classifies a quota detail even on an otherwise generic status", () => {
    const error = errorFromApiStatus(
      400,
      "bad request",
      "account credits exhausted"
    );
    expect(isApiKeyFailure(error)).toBe(true);
    expect((error as ApiKeyFailureError).quotaCooldown).toBe("default");
  });

  it("keeps other client errors as plain provider errors", () => {
    const error = errorFromApiStatus(400, "malformed request", "bad json");
    expect(error).toBeInstanceOf(ModlensProviderError);
    expect(isApiKeyFailure(error)).toBe(false);
  });
});
