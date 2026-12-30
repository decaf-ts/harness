/**
 * @module harness/tests/unit/structure/voice-plugin-structure.test
 * @summary The voice plugin: exactly one file reaches `@decaf-ts/for-os`, and the plugin is
 * not on by default — enabling it is the owner's word.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { DEFAULT_ENABLED_PLUGINS } from "../../../src/backend/core/config";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const PLUGIN_SRC = join(ROOT, "plugins/voice/src");

describe("voice plugin structure", () => {
  it("one file of the plugin imports for-os, and it is not enabled by default", () => {
    const files = readdirSync(PLUGIN_SRC, { recursive: true, encoding: "utf8" })
      .map((file) => join(PLUGIN_SRC, file))
      .filter((file) => file.endsWith(".ts") && !file.endsWith(".d.ts"));
    expect(files.length).toBeGreaterThan(5);
    const importing = files.filter((file) =>
      // Import statements only: a mention in a documentation comment is not a dependency.
      /from ["']@decaf-ts\/for-os|import\(["']@decaf-ts\/for-os/.test(readFileSync(file, "utf8"))
    );
    expect(importing.map((file) => relative(PLUGIN_SRC, file))).toEqual([
      "backend/engines/for-os.ts",
    ]);
    expect(DEFAULT_ENABLED_PLUGINS.map((name) => name.replace(/^@decaf-ts\/harness-/, ""))).not.toContain(
      "voice"
    );
  });

  it("C27 the voice section is a layout", () => {
    const read = (file: string): string => readFileSync(join(PLUGIN_SRC, file), "utf8");
    const plugin = read("ui/plugin.ts");
    expect(plugin).toContain("override readonly layout =");
    expect(plugin).toContain('slot: "sidebar.settings"');
    expect(plugin).not.toMatch(/override readonly settings\s*[=:]/);
    const manifest = JSON.parse(readFileSync(join(PLUGIN_SRC, "../package.json"), "utf8"));
    expect(manifest.decaf.plugin.settings).toBeUndefined();
    const layout = read("ui/layout/VoiceLayoutModel.ts");
    const positions = [...layout.matchAll(/@ui(?:slot|element)\([^\n]*\n\s*(?:override )?(\w+)!/g)].map((match) => match[1]);
    expect(positions.length).toBeGreaterThan(2);
    for (const position of positions) expect(["top", "left", "main", "right", "bottom", "footer"]).toContain(position);
    const ui = readdirSync(join(PLUGIN_SRC, "ui"), { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".ts"));
    expect(ui.filter((file) => /from ["'][^"']*backend/.test(read(join("ui", file))))).toEqual([]);
  });

  it("C19 the server opens no microphone", () => {
    const files = readdirSync(PLUGIN_SRC, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".ts"));
    const source = (file: string): string => readFileSync(join(PLUGIN_SRC, file), "utf8");
    // A capture is a for-os recording started, or an FFmpeg run on an input device.
    const capturing = files.filter(
      (file) => !file.startsWith("ui") && /\.start\(\s*(?:\w+\.)?context\b|["']-f["'],\s*["'](?:pulse|alsa|avfoundation|dshow)/.test(source(file))
    );
    expect(capturing).toEqual([]);
    expect(source("backend/engines/for-os.ts")).not.toMatch(/\.start\(/);
    expect(files.filter((file) => /from ["']@decaf-ts\/for-os|import\(["']@decaf-ts\/for-os/.test(source(file)))).toEqual([
      "backend/engines/for-os.ts",
    ]);
  });

  it("C20 the guides have the new limits", () => {
    for (const guide of ["plugins/voice/README.md", "README.md", "workdocs/5-HowToUse.md", "PARITY.md"]) {
      const text = readFileSync(join(ROOT, guide), "utf8");
      expect([guide, /29 ?s(econds?)?\b|2\.\.29|voice\/(start|stop|cancel)/.test(text)]).toEqual([guide, false]);
      expect([guide, text.includes("externals/models")]).toEqual([guide, true]);
    }
  });
});
