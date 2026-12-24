import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const UI_AREAS = ["harness/", "gen-ui/", "slots/", "agent/", "files/"];

/**
 * Read a repository-relative file as UTF-8.
 *
 * @param {string} rel - repository-relative path.
 * @returns {string} the file contents.
 */
function read(rel: string): string {
  return readFileSync(join(ROOT, rel), "utf8");
}

/**
 * Extract the fenced module map block from AGENTS.md.
 *
 * @param {string} agents - AGENTS.md contents.
 * @returns {string} the module map code block.
 */
function moduleMap(agents: string): string {
  const start = agents.indexOf("## Module map");
  expect(start).toBeGreaterThanOrEqual(0);
  const blockStart = agents.indexOf("```", start);
  const blockEnd = agents.indexOf("```", blockStart + 3);
  expect(blockStart).toBeGreaterThanOrEqual(0);
  expect(blockEnd).toBeGreaterThan(blockStart);
  return agents.slice(blockStart, blockEnd);
}

describe("AGENTS module map and provider docs", () => {
  it("C7 AGENTS module map lists src/ui and every plugins directory", () => {
    const map = moduleMap(read("AGENTS.md"));
    expect(map).toMatch(/^src\/ui\/\s/m);
    for (const area of UI_AREAS) {
      expect(map).toMatch(new RegExp(`^\\s{2}${area}\\s`, "m"));
    }
    const pluginDirs = readdirSync(join(ROOT, "plugins"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    expect(pluginDirs).toHaveLength(36);
    for (const name of pluginDirs) {
      expect(map).toMatch(new RegExp(`^\\s{2}${name}/\\s`, "m"));
    }
  });

  it("[C24] the records name the providers plugin as the owner of the one adapter", () => {
    const vendor = /DeepSeekLlmService|OpenAiCompatibleLlmService|OpenAiLlmService/;
    const docs = ["AGENTS.md", "src/backend/core/AGENTS.md", "PARITY.md", "README.md"];
    for (const path of docs) {
      const doc = read(path);
      expect(doc).toContain("ChatCompletionsLlmService");
      expect(doc).toContain("@decaf-ts/harness-providers");
      expect(doc).not.toMatch(vendor);
    }
    expect(read("README.md")).toMatch(/custom.*no default model/is);
  });
});
