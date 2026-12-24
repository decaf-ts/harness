import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const I18N_DIR = path.join(__dirname, "..", "..", "..", "src", "frontend", "src", "assets", "i18n");

type Dict = Record<string, unknown>;

function load(language: "en" | "pt"): Dict {
  return JSON.parse(readFileSync(path.join(I18N_DIR, `${language}.json`), "utf8")) as Dict;
}

function flatten(node: unknown, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  if (!node || typeof node !== "object" || Array.isArray(node)) {
    if (typeof node === "string") out[prefix] = node;
    return out;
  }
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    Object.assign(out, flatten(value, prefix ? `${prefix}.${key}` : key));
  }
  return out;
}

const PLUGIN_DIR = path.join(__dirname, "..", "..", "..", "plugins", "files", "src", "ui", "i18n");

/** The texts of the application and those of the files plugin. */
const texts = (language: "en" | "pt"): Record<string, string> => ({
  ...flatten(JSON.parse(readFileSync(path.join(PLUGIN_DIR, `${language}.json`), "utf8"))),
  ...flatten(load(language)),
});

const en = texts("en");
const pt = texts("pt");

// Portuguese strings that are legitimately identical to English: a proper noun
// ("Global") and a technical term ("Regex").
const IDENTICAL_BY_DESIGN = new Set<string>([
  "at.file.settings.global",
  "at.file.settings.kind.regex",
]);

function keysWithPrefix(flat: Record<string, string>, prefix: string): string[] {
  return Object.keys(flat)
    .filter((key) => key.startsWith(prefix))
    .sort();
}

describe("files plugin i18n dictionaries", () => {
  const atFileKeys = keysWithPrefix(en, "at.file.");

  it("ships a non-trivial at.file dictionary in English", () => {
    expect(atFileKeys.length).toBeGreaterThanOrEqual(30);
  });

  it("has every English at.file key in Portuguese, and no extra Portuguese-only keys", () => {
    expect(keysWithPrefix(pt, "at.file.")).toEqual(atFileKeys);
  });

  it("translates every at.file string into Portuguese instead of leaking English", () => {
    const leaked = atFileKeys.filter(
      (key) => !IDENTICAL_BY_DESIGN.has(key) && pt[key] === en[key],
    );
    expect(leaked).toEqual([]);
  });

  it("keeps no empty or placeholder-less values", () => {
    const empty = atFileKeys.filter(
      (key) => !pt[key] || !pt[key].trim() || !en[key] || !en[key].trim(),
    );
    expect(empty).toEqual([]);
  });

  it("preserves the {name} interpolation token in both locales", () => {
    for (const key of ["at.file.dock.remove", "at.file.settings.remove"]) {
      expect(en[key]).toContain("{name}");
      expect(pt[key]).toContain("{name}");
    }
  });
});

describe("plugin configuration copy", () => {
  const configKeys = keysWithPrefix(en, "harness.plugins.config.");

  it("ships the plugin configuration section copy in both locales", () => {
    expect(configKeys.length).toBeGreaterThanOrEqual(5);
    expect(keysWithPrefix(pt, "harness.plugins.config.")).toEqual(configKeys);
    for (const key of configKeys) {
      expect(pt[key].trim()).not.toBe("");
      expect(pt[key]).not.toBe(en[key]);
    }
  });

  it("keeps the decorated plugin model labels translatable in both locales", () => {
    const labelKeys = [
      ...keysWithPrefix(en, "harness.files.settings."),
      ...keysWithPrefix(en, "harness.workflow.preferences."),
    ].filter((key) => key.endsWith(".label"));

    expect(labelKeys.length).toBeGreaterThanOrEqual(11);
    for (const key of labelKeys) {
      expect(pt[key]).toBeTruthy();
      expect(pt[key]).not.toBe(en[key]);
    }
  });
});
