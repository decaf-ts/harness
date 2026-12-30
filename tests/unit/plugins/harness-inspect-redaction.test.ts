import "reflect-metadata";
import { redactHarnessConfig } from "../../../src/backend/plugins/tools/harness-inspect.tool";
import { describe, it, expect } from "vitest";

const REDACTED = "***redacted***";

function redact(value: unknown): unknown {
  return redactHarnessConfig(value);
}

describe("redactHarnessConfig: embedded secret values", () => {
  it("redacts credentials embedded in a URL", () => {
    const output = redact("https://user:pass@example.test");
    expect(output).toBe(`https://${REDACTED}@example.test`);
    expect(output).not.toContain("pass");
  });

  it("redacts a token query parameter while preserving benign parameters", () => {
    const output = redact("https://example.test/path?token=abc123&x=1") as string;
    expect(output).toContain(`token=${REDACTED}`);
    expect(output).toContain("x=1");
    expect(output).not.toContain("abc123");
  });

  it("redacts a Bearer token", () => {
    const output = redact("Bearer abc.def") as string;
    expect(output).toBe(`Bearer ${REDACTED}`);
    expect(output).not.toContain("abc.def");
  });

  it("redacts an sk- style token", () => {
    const output = redact("key=sk-abcdefghijklmnop1234") as string;
    expect(output).toContain(REDACTED);
    expect(output).not.toContain("abcdefghijklmnop1234");
  });

  it("redacts an AWS access key id", () => {
    const output = redact("AKIAABCDEFGHIJKLMNOP") as string;
    expect(output).toContain(REDACTED);
    expect(output).not.toContain("AKIAABCDEFGHIJKLMNOP");
  });

  it("redacts a JWT", () => {
    const jwt =
      "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJsZWFkeSJ9.c2lnbmF0dXJlLXZhbHVl";
    const output = redact(`session ${jwt}`) as string;
    expect(output).toContain(REDACTED);
    expect(output).not.toContain(jwt);
  });

  it("leaves benign loopback URLs and plain words unchanged", () => {
    expect(redact("http://127.0.0.1:3080")).toBe("http://127.0.0.1:3080");
    expect(redact("plain words without secrets")).toBe(
      "plain words without secrets"
    );
  });

  it("still redacts by sensitive key name regardless of the value", () => {
    expect(redact({ password: "http://127.0.0.1:3080" })).toEqual({
      password: REDACTED,
    });
    expect(redact({ nested: { apiKey: "benign-looking" } })).toEqual({
      nested: { apiKey: REDACTED },
    });
  });

  it("redacts embedded secrets inside nested configuration values", () => {
    const output = redact({
      database: {
        dsn: "postgres://admin:supersecret@db.example.test/app",
      },
      headers: ["Authorization: Bearer abc.def"],
    }) as Record<string, any>;
    expect(output.database.dsn).toBe(
      `postgres://${REDACTED}@db.example.test/app`
    );
    expect(output.headers[0]).toBe(`Authorization: Bearer ${REDACTED}`);
  });
});
