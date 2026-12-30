import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { uiFolders } from "../../support/ui-folders";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");

describe("icons of the settings layouts", () => {
  it("names an icon of the library: no layout model draws an svg or points at the sprite", () => {
    const drawn = uiFolders()
      .map((folder) => join(folder, "layout"))
      .filter((folder) => existsSync(join(ROOT, folder)))
      .flatMap((folder) => readdirSync(join(ROOT, folder)).map((file) => join(folder, file)))
      .filter((path) => path.endsWith(".ts") && !path.endsWith(".spec.ts"))
      .filter((path) => /<svg|icons-sprites\.svg/.test(readFileSync(join(ROOT, path), "utf8")))
      .map((path) => path.slice(ROOT.length + 1));
    expect(drawn).toEqual([]);
  });
});
