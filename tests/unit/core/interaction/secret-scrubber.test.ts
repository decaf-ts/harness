import { SecretScrubber, scrubberFor } from "../../../../src/backend/core/interaction/secretScrubber";
import { describe, expect, it } from "vitest";

const VALUE = `fake "pass" $1 it's/ok+ value`;

/** The output of a scrubber fed one character at a time. */
function drip(secrets: string[], text: string): string {
  const scrubber = new SecretScrubber(secrets);
  return [...text].map((char) => scrubber.push(char)).join("") + scrubber.flush();
}

function whole(secrets: string[], text: string): string {
  const scrubber = new SecretScrubber(secrets);
  return scrubber.push(text) + scrubber.flush();
}

describe("SecretScrubber", () => {
  const base64 = (text: string) => Buffer.from(text).toString("base64");
  const long = "fake-long-secret-".repeat(8);

  it.each([
    ["the value", [VALUE], `a ${VALUE} b`, "a *** b"],
    ["JSON", [VALUE], JSON.stringify({ a: VALUE }), '{"a":"***"}'],
    ["URL", [VALUE], `?q=${encodeURIComponent(VALUE)}&z`, "?q=***&z"],
    ["export -p", [VALUE], `X="fake \\"pass\\" \\$1 it's/ok+ value"`, 'X="***"'],
    ["set -x", [VALUE], `echo 'fake "pass" $1 it'\\''s/ok+ value'`, "echo '***'"],
    ["a terminal line end", ["one\ntwo"], "one\r\ntwo!", "***!"],
    ["trimmed", ["fake-one\n"], "[fake-one]", "[***]"],
    ["two in a row", ["abab"], "ababababx", "******x"],
    ["one inside another", ["abcd", "abcdef"], "abcdef abcd abcde", "*** *** ***e"],
    ["nothing", ["abcd"], "abc abx\nab", "abc abx\nab"],
  ])("hides %s, whole and cut at every character", (_name, secrets, text, expected) => {
    expect(whole(secrets, text)).toBe(expected);
    expect(drip(secrets, text)).toBe(expected);
  });

  it.each(["fake-1", "fake-12", "fake-123", long])("hides the base64 of %s", (secret) => {
    for (const text of [secret, `${secret}\n`]) {
      const encoded = base64(text);
      expect(drip([secret], `<${encoded}>`)).toMatch(/^<\*\*\*=*>$/);
      expect(drip([secret], `<${encoded.replace(/.{76}(?=.)/g, "$&\n")}>`)).toMatch(/^<\*\*\*=*>$/);
    }
  });

  it("reads only the session secrets of an environment", () => {
    expect(scrubberFor({ PATH: "/bin", HARNESS_SECRET_X: "value" })).toBeUndefined();
    expect(scrubberFor({ HARNESS_SECRET_12: "value" })?.push("a value")).toBe("a ***");
  });
});
