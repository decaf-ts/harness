/**
 * @module harness/tests/unit/structure/voice-plugin-structure.test
 * @summary The voice plugin: exactly one file reaches `@decaf-ts/for-os`, and the plugin is
 * not on by default — enabling it is the owner's word.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { DEFAULT_ENABLED_PLUGINS } from "../../../src/backend/core/config";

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
});
