import "reflect-metadata";
import { PluginLoadError } from "../../../src/shared/errors";
import {
  clonePluginConfig,
  mergePluginConfig,
  validatePluginConfig,
} from "../../../src/backend/plugins/config";
import { describe, it, expect } from "vitest";

const FORBIDDEN_KEYS = ["__proto__", "prototype", "constructor"] as const;

function parsedObject(key: string, value: unknown = { polluted: true }): Record<string, unknown> {
  return JSON.parse(`{"${key}":${JSON.stringify(value)}}`) as Record<string, unknown>;
}

describe("plugin config prototype-pollution guards (D9)", () => {
  it.each(FORBIDDEN_KEYS)(
    "clonePluginConfig rejects a top-level %s key from JSON-parsed input",
    (key) => {
      const input = parsedObject(key);
      expect(() => clonePluginConfig(input)).toThrow(PluginLoadError);
      expect(() => clonePluginConfig(input)).toThrow(/key ".*" is not allowed/);
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      expect(Object.prototype.hasOwnProperty.call(Object.prototype, "polluted")).toBe(false);
    }
  );

  it.each(FORBIDDEN_KEYS)(
    "clonePluginConfig rejects nested %s keys in objects and arrays",
    (key) => {
      const nestedObject = JSON.parse(
        `{"safe":{"${key}":{"polluted":true}}}`
      ) as Record<string, unknown>;
      const nestedArray = JSON.parse(
        `{"items":[{"${key}":{"polluted":true}}]}`
      ) as Record<string, unknown>;
      expect(() => clonePluginConfig(nestedObject)).toThrow(PluginLoadError);
      expect(() => clonePluginConfig(nestedArray)).toThrow(PluginLoadError);
    }
  );

  it("clonePluginConfig uses null-prototype objects and leaves safe values intact", () => {
    const cloned = clonePluginConfig({
      endpoint: "https://example.test",
      nested: { retries: 2 },
    });
    expect(Object.getPrototypeOf(cloned)).toBeNull();
    expect(Object.getPrototypeOf(cloned.nested)).toBeNull();
    expect(cloned.endpoint).toBe("https://example.test");
    expect(cloned.nested).toEqual({ retries: 2 });
  });

  it("cloning a JSON-parsed {\"__proto__\": {...}} throws without mutating the prototype", () => {
    const parsed = JSON.parse(
      '{"__proto__":{"polluted":true},"safe":"kept"}'
    ) as Record<string, unknown>;
    expect(Object.getPrototypeOf(parsed)).toBe(Object.prototype);
    expect(() => clonePluginConfig(parsed)).toThrow(PluginLoadError);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype).not.toHaveProperty("polluted");
  });

  it.each(FORBIDDEN_KEYS)(
    "mergePluginConfig rejects %s in the patch and in the base config",
    (key) => {
      const patch = parsedObject(key);
      expect(() => mergePluginConfig({ safe: true }, patch)).toThrow(PluginLoadError);
      expect(() => mergePluginConfig(patch, { safe: true })).toThrow(PluginLoadError);
      const nestedPatch = JSON.parse(
        `{"nested":{"${key}":{"polluted":true}}}`
      ) as Record<string, unknown>;
      expect(() => mergePluginConfig({}, nestedPatch)).toThrow(PluginLoadError);
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    }
  );

  it("mergePluginConfig returns a safe deep merge with null-prototype objects", () => {
    const merged = mergePluginConfig(
      { endpoint: "https://old.example.test", nested: { a: 1, b: 2 } },
      { nested: { b: 3 }, added: true }
    );
    expect(Object.getPrototypeOf(merged)).toBeNull();
    expect(Object.getPrototypeOf(merged.nested)).toBeNull();
    expect(merged).toEqual({
      endpoint: "https://old.example.test",
      nested: { a: 1, b: 3 },
      added: true,
    });
  });

  it.each(FORBIDDEN_KEYS)(
    "validatePluginConfig reports %s keys as disallowed issues instead of accepting them",
    (key) => {
      const token = JSON.stringify(key);
      const topLevel = JSON.parse(
        `{"${key}":{"polluted":true},"safe":"ok"}`
      ) as Record<string, unknown>;
      const nested = JSON.parse(
        `{"nested":{"${key}":{"polluted":true}}}`
      ) as Record<string, unknown>;
      const array = JSON.parse(
        `{"items":[{"${key}":{"polluted":true}}]}`
      ) as Record<string, unknown>;
      const topIssues = validatePluginConfig({ type: "object" }, topLevel);
      expect(topIssues.join("\n")).toContain(key);
      expect(topIssues.join("\n")).toMatch(/not allowed/);
      expect(validatePluginConfig({ type: "object" }, nested).join("\n")).toMatch(
        new RegExp(`${token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}.*not allowed`)
      );
      expect(validatePluginConfig({ type: "object" }, array).join("\n")).toMatch(
        /not allowed/
      );
    }
  );

  it("validatePluginConfig accepts ordinary configs without forbidden-key issues", () => {
    expect(
      validatePluginConfig(
        {
          type: "object",
          properties: {
            endpoint: { type: "string" },
            nested: {
              type: "object",
              properties: { retries: { type: "integer" } },
            },
          },
          additionalProperties: false,
        },
        { endpoint: "https://example.test", nested: { retries: 1 } }
      )
    ).toEqual([]);
  });
});
