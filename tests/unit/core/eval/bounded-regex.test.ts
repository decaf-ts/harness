import "reflect-metadata";
import {
  BoundedRegexExecutor,
  REGEX_TIMEOUT_MS,
} from "../../../../src/backend/core/eval/bounded-regex";
import { describe, it, expect, afterAll } from "vitest";

describe("BoundedRegexExecutor", () => {
  const executor = new BoundedRegexExecutor();

  afterAll(async () => {
    // Terminate the reusable worker so Vitest can exit cleanly even if the
    // executor is still holding one.
    await (executor as any).dropWorker((executor as any).worker);
  });

  it("exposes a positive default timeout budget", () => {
    expect(REGEX_TIMEOUT_MS).toBeGreaterThan(0);
  });

  it("reports a match for a pattern that matches the text", async () => {
    const result = await executor.test("^decaf-(\\d+)$", "decaf-895", 5000);
    expect(result).toMatchObject({ matched: true, timedOut: false });
    expect(result.error).toBeUndefined();
    expect(result.elapsedMs).toBeGreaterThanOrEqual(0);
  });

  it("reports no match for a pattern that does not match", async () => {
    const result = await executor.test("^abc$", "xyz", 5000);
    expect(result).toMatchObject({ matched: false, timedOut: false });
    expect(result.error).toBeUndefined();
  });

  it("reports an invalid pattern as an error instead of throwing", async () => {
    const result = await executor.test("(unclosed", "text", 5000);
    expect(result.matched).toBe(false);
    expect(result.timedOut).toBe(false);
    expect(typeof result.error).toBe("string");
    expect(result.error && result.error.length).toBeGreaterThan(0);
  });

  it("bounds a catastrophic pattern and stays usable afterwards", async () => {
    const result = await executor.test(
      "^a*a*a*a*$",
      "a".repeat(200) + "!",
      50
    );
    expect(result.matched).toBe(false);
    expect(result.timedOut).toBe(true);

    const recovered = await executor.test("^ok$", "ok", 5000);
    expect(recovered).toMatchObject({ matched: true, timedOut: false });
  });

  it("serializes concurrent tests without interleaving their results", async () => {
    const [match, miss] = await Promise.all([
      executor.test("^alpha$", "alpha", 5000),
      executor.test("^beta$", "gamma", 5000),
    ]);
    expect(match.matched).toBe(true);
    expect(miss.matched).toBe(false);
    expect(miss.error).toBeUndefined();
  });
});
