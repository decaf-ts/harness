import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = join(__dirname, "../../../..");
const UI = join(ROOT, "plugins/browser/src/ui");

/** Every text of a catalog by its dotted key. */
function catalog(language: string): Map<string, string> {
  const texts = new Map<string, string>();
  const visit = (node: unknown, path: string): void => {
    if (typeof node === "string") texts.set(path, node);
    else for (const [key, child] of Object.entries(node as object)) visit(child, path === "" ? key : `${path}.${key}`);
  };
  visit(JSON.parse(readFileSync(join(ROOT, `plugins/browser/src/ui/i18n/${language}.json`), "utf8")), "");
  return texts;
}

describe("browser texts", () => {
  const en = catalog("en");
  const pt = catalog("pt");

  it("[C62] has every text of the install screen in English and Portuguese, with the same values", () => {
    const used = new Set<string>();
    for (const file of readdirSync(UI, { recursive: true }) as string[]) {
      if (!/(?<!\.spec)\.(ts|html)$/.test(file)) continue;
      for (const [key] of readFileSync(join(UI, file), "utf8").matchAll(/\bbrowser\.install\.[\w.]+\w/g)) used.add(key);
    }
    expect(used.size).toBeGreaterThan(20);
    const shipped = [...en.keys()].filter((key) => key.startsWith("browser.install."));
    expect(shipped.sort()).toEqual([...used].sort());
    expect([...pt.keys()].filter((key) => key.startsWith("browser.install.")).sort()).toEqual(shipped);
    const values = (text: string): string[] => [...text.matchAll(/\{\w+\}/g)].map(([value]) => value).sort();
    for (const key of shipped) expect([key, values(pt.get(key)!)]).toEqual([key, values(en.get(key)!)]);
  });
});
