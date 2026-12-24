import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const PLUGINS = resolve(__dirname, "../../../plugins");

describe("icons of the settings layouts", () => {
  it("names an icon of the library: no layout model draws an svg or points at the sprite", () => {
    const drawn = readdirSync(PLUGINS)
      .map((id) => join(PLUGINS, id, "src/ui/layout"))
      .filter((folder) => existsSync(folder))
      .flatMap((folder) => readdirSync(folder).map((file) => join(folder, file)))
      .filter((path) => path.endsWith(".ts") && !path.endsWith(".spec.ts"))
      .filter((path) => /<svg|icons-sprites\.svg/.test(readFileSync(path, "utf8")))
      .map((path) => path.slice(PLUGINS.length + 1));
    expect(drawn).toEqual([]);
  });
});
