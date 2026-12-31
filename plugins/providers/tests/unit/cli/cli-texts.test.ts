import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Record<string, string> {
  const flat: Record<string, string> = {};
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") flat[path] = value;
    else Object.assign(flat, flatten(value, path));
  }
  return flat;
}

function read(name: string): Record<string, string> {
  const file = join(__dirname, "../../../src/ui/i18n", name);
  return flatten(JSON.parse(readFileSync(file, "utf8")) as Tree);
}

describe("the texts of the providers plugin", () => {
  it("[C55] has the same texts", () => {
    const en = read("en.json");
    const pt = read("pt.json");
    expect(Object.keys(pt).sort()).toEqual(Object.keys(en).sort());
    expect(
      Object.entries(en)
        .filter(([, value]) => !value.trim())
        .map(([key]) => key)
    ).toEqual([]);
    expect(
      Object.entries(pt)
        .filter(([, value]) => !value.trim())
        .map(([key]) => key)
    ).toEqual([]);
  });
});
