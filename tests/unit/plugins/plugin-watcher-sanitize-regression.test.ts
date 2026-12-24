import "reflect-metadata";
import { PluginWatcherService } from "../../../src/backend/plugins/PluginWatcherService";
import { resetWatcher } from "./wp43-support";
import { describe, it, expect } from "vitest";

const REDACTED = "[REDACTED]";

function hasControlCharacters(value: string): boolean {
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) return true;
  }
  return false;
}

function obfuscatedSecret(
  secret: string,
  markers: readonly string[]
): string {
  const chunks = [
    secret.slice(0, 6),
    secret.slice(6, 14),
    secret.slice(14, 24),
    secret.slice(24),
  ].filter(Boolean);
  let output = chunks[0];
  for (let index = 1; index < chunks.length; index += 1) {
    output += markers[(index - 1) % markers.length] ?? "";
    output += chunks[index];
  }
  return output;
}

describe("PluginWatcherService sanitizer (D5)", () => {
  const secret = "sk-d5watcher-0123456789abcdefghij";
  const obfuscated = obfuscatedSecret(secret, ["\u001b[31m", "\u0007"]);

  it("strips ANSI/control bytes before redacting a split secret", () => {
    const watcher = new PluginWatcherService();
    resetWatcher(watcher);
    const internal = watcher as unknown as {
      recordError(input: { message: string; plugin?: string; root?: string; path?: string }): void;
    };
    internal.recordError({
      plugin: "d5-watcher-plugin",
      message: `watcher reload failed\nfor Authorization: ${obfuscated}\tretry`,
    });
    const errors = watcher.status().errors;
    expect(errors).toHaveLength(1);
    const message = errors[0].message;
    expect(message).toContain(REDACTED);
    expect(message).not.toContain(secret);
    expect(message).not.toContain("d5watcher");
    expect(message).not.toContain("\u001b");
    expect(hasControlCharacters(message)).toBe(false);
  });

  it("truncates oversized sanitized messages to the bounded watcher limit", () => {
    const watcher = new PluginWatcherService();
    resetWatcher(watcher);
    const internal = watcher as unknown as {
      recordError(input: { message: string }): void;
    };
    internal.recordError({
      message: `oversized failure ${obfuscated} ${"w".repeat(900)}`,
    });
    const message = watcher.status().errors[0].message;
    expect(message.length).toBeLessThanOrEqual(500);
    expect(message.endsWith("\u2026")).toBe(true);
    expect(message).toContain(REDACTED);
    expect(message).not.toContain(secret);
    expect(message).not.toContain("d5watcher");
    expect(message).not.toContain("\u001b");
    expect(hasControlCharacters(message)).toBe(false);
  });
});
