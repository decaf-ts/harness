import { SecretNeedles, SecretScrubber } from "../../../../src/backend/core/interaction/secretScrubber";
import { describe, expect, it } from "vitest";

const VALUE = `fake "pass" $1 it's/ok+ value`;

function scrubberOf(secrets: string[]): SecretScrubber {
  const needles = new SecretNeedles();
  for (const secret of secrets) needles.add(secret);
  return new SecretScrubber(needles);
}

/** The output of a scrubber fed one character at a time. */
function drip(secrets: string[], text: string): string {
  const scrubber = scrubberOf(secrets);
  return [...text].map((char) => scrubber.push(char)).join("") + scrubber.flush();
}

function whole(secrets: string[], text: string): string {
  const scrubber = scrubberOf(secrets);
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

  it.each(["", "a", "ab", "root:", "x-user:"])("hides the base64 of a value that comes after %j", (before) => {
    // Bytes that give + and / too.
    const secret = "fake>>>???value";
    for (const encoding of ["base64", "base64url"] as const) {
      const shown = drip([secret], Buffer.from(`${before}${secret};tail`).toString(encoding));
      const parts = shown.split("***");
      expect(parts).toHaveLength(2);
      // At most the characters that share bits with what is around the value.
      expect(parts[0].length).toBeLessThanOrEqual(Math.ceil((before.length * 4) / 3) + 1);
      expect(parts[1].length).toBeLessThanOrEqual(Math.ceil((5 * 4) / 3) + 3);
    }
  });

  it("hides each line of a secret of several lines, but not the short ones nor the PEM marks", () => {
    const pem = "-----BEGIN PRIVATE KEY-----\nZmFrZS1saW5lLW9uZQ\n  ZmFrZS1saW5lLXR3bw\nZmE=\n-----END PRIVATE KEY-----\n";
    const numbered = pem.split("\n").map((line, index) => `${index + 1}: ${line}`).join("\n");
    expect(drip([pem], numbered)).toBe(
      "1: -----BEGIN PRIVATE KEY-----\n2: ***\n3:   ***\n4: ZmE=\n5: -----END PRIVATE KEY-----\n6: "
    );
    expect(drip([pem], `<${pem}>`)).toBe("<***>");
  });

  it("hides what is added after it started, within a bound", () => {
    const needles = new SecretNeedles();
    const scrubber = new SecretScrubber(needles);
    expect(scrubber.push("fake-0001 ")).toBe("fake-0001 ");
    for (let index = 1; index <= 101; index += 1) needles.add(`fake-${String(index).padStart(4, "0")}`);
    expect(scrubber.push("fake-0001 fake-0002 fake-0101.")).toBe("fake-0001 *** ***.");
  });
});
