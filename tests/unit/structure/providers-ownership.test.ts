import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import * as llm from "../../../src/core/llm/public";

const ROOT = resolve(__dirname, "../../..");
const REMOVED =
  /DeepSeekLlmService|OpenAiCompatibleLlmService|OpenAiLlmService|DeepSeekHttpClient|DEFAULT_LLM_BASE_URLS|DEFAULT_LLM_MODELS|DEFAULT_LLM_API_KEY_ENV|DEFAULT_MODEL_FOR/;

/** Text files under a folder, installed and generated ones left out. */
function sources(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (["node_modules", ".angular", "dist"].includes(entry.name)) return [];
    if (entry.isDirectory()) return sources(path);
    return /\.(ts|md|html|json)$/.test(entry.name) ? [path] : [];
  });
}

describe("no vendor code is left", () => {
  it("[C12] src exports the adapter contract, and neither src nor the plugin has a vendor service or default", () => {
    expect(Object.keys(llm)).toEqual(
      expect.arrayContaining([
        "BaseLlmService",
        "ChatCompletionsClient",
        "resolveLlmConfig",
        "containsCredentialReference",
        "LlmServiceError",
      ])
    );
    const { exports } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    expect(exports["./llm"].default).toBe("./lib/esm/core/llm/public.js");
    expect(
      [join(ROOT, "src"), join(ROOT, "plugins/providers/src")]
        .flatMap(sources)
        .filter((path) => REMOVED.test(readFileSync(path, "utf8")))
    ).toEqual([]);
  });
});
