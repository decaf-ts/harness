/**
 * The settings parts of the core have their texts in the catalogue of the application. Read from the files the application loads: a
 * spec with no catalogue shows the key and passes.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const CORE = "plugins/core/src/ui";
const files = readdirSync(CORE, { recursive: true, encoding: "utf8" })
  .filter((file) => /\.(ts|html)$/.test(file) && !file.endsWith(".spec.ts"))
  .map((file) => readFileSync(join(CORE, file), "utf8"))
  .concat(readFileSync("src/frontend/src/app/components/main/main.component.html", "utf8"));
const keys = [...new Set(files.flatMap((code) => [...code.matchAll(/["']((?:settings|main)\.[a-zA-Z.]+[a-zA-Z])["']/g)].map(([, key]) => key)))].sort();

describe.each(["en", "pt"])("texts of the settings parts of the core: %s", (language) => {
  const catalogue = JSON.parse(readFileSync(`src/frontend/src/assets/i18n/${language}.json`, "utf8"));

  it("finds the keys, the ones of the row of the plugin and of a failure among them", () => {
    expect(keys).toEqual(expect.arrayContaining(["settings.active.label", "settings.active.off", "settings.active.on", "settings.failure.save", "settings.failure.offline", "settings.retry"]));
  });

  it.each(keys)("has %s", (key) => {
    const text = key.split(".").reduce((node, part) => node?.[part], catalogue);
    expect(text).toEqual(expect.any(String));
    expect(text.trim()).not.toBe("");
  });
});
