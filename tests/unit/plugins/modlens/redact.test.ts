import {
  maskUrlCredentials,
  redactSecrets,
} from "../../../../plugins/modlens/src/redact";
import { describe, it, expect } from "vitest";

describe("modlens redaction", () => {
  it("removes exact known secrets before shape matching", () => {
    const secret = "plain-known-secret-value";
    const out = redactSecrets(`request failed for ${secret} twice`, [secret]);

    expect(out).toBe("request failed for [redacted] twice");
    expect(out).not.toContain(secret);
  });

  it("ignores known secrets shorter than the usable length and empty values", () => {
    const text = "short abc and undefined undefined";
    expect(redactSecrets(text, ["abc", undefined, null, ""])).toBe(text);
  });

  it("redacts common API token shapes", () => {
    const shapes = [
      "sk-abcdefghijklmnop",
      "AIzaSyabcdefghijklmnopqrstuv",
      "ghp_abcdefghijklmnopqrstuvwxyz",
      "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJl",
      "Authorization: Bearer abcdefghijklmnop",
      "api_key=abcdefghijklmnop",
    ];

    for (const shape of shapes) {
      const out = redactSecrets(`leak ${shape} end`);
      expect(out).toContain("[redacted]");
      expect(out).not.toContain(shape);
    }
  });

  it("masks URL userinfo through the WHATWG parser", () => {
    expect(
      maskUrlCredentials("https://user:pass@example.com/path?q=1#frag")
    ).toBe("https://***@example.com/path?q=1#frag");
    expect(maskUrlCredentials("https://example.com/path?q=1")).toBe(
      "https://example.com/path?q=1"
    );

    const out = redactSecrets(
      "fetch https://user:pass@example.com/secret.png failed"
    );
    expect(out).toContain("https://[redacted]@example.com/secret.png");
    expect(out).not.toContain("user:pass");
  });

  it("masks credentials embedded in prose URLs without tearing the URL apart", () => {
    const out = redactSecrets(
      "see https://alice:token@example.com/a/b and https://bob@example.org/c"
    );

    expect(out).toContain("https://[redacted]@example.com/a/b");
    expect(out).toContain("https://[redacted]@example.org/c");
    expect(out).not.toContain("alice:token");
    expect(out).not.toContain("bob@");
  });

  it("leaves ordinary prose URLs untouched", () => {
    const text =
      "Docs live at https://example.com/guide/v2?page=3 and http://example.org/a#top.";
    expect(redactSecrets(text)).toBe(text);
    expect(maskUrlCredentials("http://example.org/a#top")).toBe(
      "http://example.org/a#top"
    );
  });

  it("keeps host and port while dropping credentials", () => {
    expect(maskUrlCredentials("http://user:pass@127.0.0.1:8080/image.png")).toBe(
      "http://***@127.0.0.1:8080/image.png"
    );
  });
});
