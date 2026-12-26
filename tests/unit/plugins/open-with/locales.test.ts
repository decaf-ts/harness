/**
 * @module tests/unit/plugins/open-with/locales.test
 * @description Open-with locale catalogue proofs (C16).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test, expect } from "vitest";

function readJson(path: string): Record<string, any> {
  return JSON.parse(readFileSync(join(process.cwd(), path), "utf8")) as Record<string, any>;
}

function readPluginLocale(locale: "en" | "pt"): Record<string, any> {
  return readJson(`plugins/open-with/src/ui/i18n/${locale}.json`);
}

function readAppLocale(locale: "en" | "pt"): Record<string, any> {
  return readJson(`src/frontend/src/assets/i18n/${locale}.json`);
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
    const en = readPluginLocale("en");
    const pt = readPluginLocale("pt");
    const appEn = readAppLocale("en");
    const appPt = readAppLocale("pt");
    for (const key of KEYS) {
      const english = key.startsWith("harness.openWith.") ? valueAt(en, key) : valueAt(appEn, key);
      const portuguese = key.startsWith("harness.openWith.") ? valueAt(pt, key) : valueAt(appPt, key);
      expect(typeof english).toBe("string");
      expect(String(english).trim().length).toBeGreaterThan(0);
      expect(typeof portuguese).toBe("string");
      expect(String(portuguese).trim().length).toBeGreaterThan(0);
    }
    expect(leafKeys(en, "harness.openWith")).toEqual(leafKeys(pt, "harness.openWith"));
    expect(leafKeys(appEn, "settings.workspace.defaultEditor")).toEqual(
      leafKeys(appPt, "settings.workspace.defaultEditor")
    );
  });
});
