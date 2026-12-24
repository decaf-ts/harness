/**
 * @module tests/unit/plugins/open-with/locales.test
 * @description Open-with locale catalogue proofs (C16).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test, expect } from "vitest";

function readLocale(locale: "en" | "pt"): Record<string, any> {
  return JSON.parse(
    readFileSync(
      join(
        process.cwd(),
        "src/frontend/src/assets/i18n",
        `${locale}.json`
      ),
      "utf8"
    )
  ) as Record<string, any>;
}

function valueAt(catalog: Record<string, any>, dotted: string): unknown {
  return dotted.split(".").reduce<unknown>((current, segment) => {
    if (!current || typeof current !== "object") return undefined;
    return (current as Record<string, unknown>)[segment];
  }, catalog);
}

function leafKeys(catalog: Record<string, any>, prefix: string): string[] {
  const root = valueAt(catalog, prefix);
  const keys: string[] = [];
  const walk = (node: unknown, path: string): void => {
    if (node && typeof node === "object") {
      for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
        walk(value, `${path}.${key}`);
      }
      return;
    }
    keys.push(path);
  };
  walk(root, prefix);
  return keys.sort();
}

const KEYS = [
  "harness.openWith.open",
  "harness.openWith.main.aria",
  "harness.openWith.menu.aria",
  "harness.openWith.menu.copyPath",
  "harness.openWith.copied",
  "harness.openWith.copyFailed",
  "harness.openWith.launchFailed",
  "settings.workspace.defaultEditor.label",
  "settings.workspace.defaultEditor.description",
];

describe("open-with locale catalogues", () => {
  test("C16 every new open-with key exists in both locales", () => {
    const en = readLocale("en");
    const pt = readLocale("pt");
    for (const key of KEYS) {
      const english = valueAt(en, key);
      const portuguese = valueAt(pt, key);
      expect(typeof english).toBe("string");
      expect(String(english).trim().length).toBeGreaterThan(0);
      expect(typeof portuguese).toBe("string");
      expect(String(portuguese).trim().length).toBeGreaterThan(0);
    }
    expect(leafKeys(en, "harness.openWith")).toEqual(leafKeys(pt, "harness.openWith"));
    expect(leafKeys(en, "settings.workspace.defaultEditor")).toEqual(
      leafKeys(pt, "settings.workspace.defaultEditor")
    );
  });
});
