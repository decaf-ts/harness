import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const EDITOR = join(ROOT, "plugins/core/src/ui/components/text-editor");
const CORE = join(ROOT, "plugins/core/package.json");

describe("the core text editor declares what it imports", () => {
  it("S7 lists every CodeMirror package in the core plugin peers, optional", () => {
    const manifest = JSON.parse(readFileSync(CORE, "utf8"));
    const packages = new Set<string>();
    for (const file of readdirSync(EDITOR).filter((name) => name.endsWith(".ts"))) {
      const source = readFileSync(join(EDITOR, file), "utf8");
      for (const match of source.matchAll(/(?:from\s+|import\()\s*"(@[^"/]+\/[^"/]+)(?:\/[^"]*)?"/g)) {
        packages.add(match[1]);
      }
    }
    expect([...packages].sort()).toEqual(expect.arrayContaining(["@codemirror/state", "@codemirror/view", "@codemirror/commands", "@codemirror/language", "@codemirror/search", "@codemirror/lang-javascript", "@codemirror/theme-one-dark"]));
    for (const name of packages) {
      expect(manifest.peerDependencies[name], name).toBeDefined();
      expect(manifest.peerDependenciesMeta[name], name).toEqual({ optional: true });
    }
  });
});
