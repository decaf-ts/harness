import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(__dirname, "../../..");
const LLM_SERVICES = [
  "DeepSeekLlmService",
  "OpenAiCompatibleLlmService",
  "OpenAiLlmService",
  "MockLlmService",
];
const UI_AREAS = ["harness/", "gen-ui/", "slots/", "agent/", "files/", "terminal/"];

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
    expect(pluginDirs).toHaveLength(28);
    for (const name of pluginDirs) {
      expect(map).toMatch(new RegExp(`^\\s{2}${name}/\\s`, "m"));
    }
  });

  it("C8 provider docs agree on the four LLM service classes", () => {
    const agents = read("AGENTS.md");
    const readme = read("README.md");
    const env = read(".env.template");
    for (const doc of [agents, readme, env]) {
      for (const service of LLM_SERVICES) {
        expect(doc).toContain(service);
      }
      expect(doc).toContain("deepseek-flash");
      expect(doc).toContain("HARNESS__LLM__MODEL");
    }
    expect(env).toMatch(/custom.*no default model/is);
    expect(readme).toMatch(/custom.*no default model/is);
    expect(agents).toMatch(/custom.*no default model/is);
  });
});
