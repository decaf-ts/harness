/**
 * @module tests/unit/plugins/open-in-app/locales.test
 * @description Open-in-app locale catalogue proofs (C16).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test, expect } from "vitest";

function readJson(path: string): Record<string, any> {
  return JSON.parse(readFileSync(join(process.cwd(), path), "utf8")) as Record<string, any>;
}

function readPluginLocale(locale: "en" | "pt"): Record<string, any> {
  return readJson(`plugins/open-in-app/src/ui/i18n/${locale}.json`);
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
  "harness.openInApp.open",
  "harness.openInApp.main.aria",
  "harness.openInApp.menu.aria",
  "harness.openInApp.menu.copyPath",
  "harness.openInApp.copied",
  "harness.openInApp.copyFailed",
  "harness.openInApp.launchFailed",
  "settings.workspace.defaultEditor.label",
  "settings.workspace.defaultEditor.description",
];

describe("open-in-app locale catalogues", () => {
  test("C16 every new open-in-app key exists in both locales", () => {
    const en = readPluginLocale("en");
    const pt = readPluginLocale("pt");
    const appEn = readAppLocale("en");
    const appPt = readAppLocale("pt");
    for (const key of KEYS) {
      const english = key.startsWith("harness.openInApp.") ? valueAt(en, key) : valueAt(appEn, key);
      const portuguese = key.startsWith("harness.openInApp.") ? valueAt(pt, key) : valueAt(appPt, key);
      expect(typeof english).toBe("string");
      expect(String(english).trim().length).toBeGreaterThan(0);
      expect(typeof portuguese).toBe("string");
      expect(String(portuguese).trim().length).toBeGreaterThan(0);
    }
    expect(leafKeys(en, "harness.openInApp")).toEqual(leafKeys(pt, "harness.openInApp"));
    expect(leafKeys(appEn, "settings.workspace.defaultEditor")).toEqual(
      leafKeys(appPt, "settings.workspace.defaultEditor")
    );
  });
});
