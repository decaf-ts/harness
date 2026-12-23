import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import * as llm from "../../../src/backend/core/llm/public";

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
    expect(exports["./llm"].default).toBe("./lib/esm/backend/core/llm/public.js");
    expect(
      [join(ROOT, "src"), join(ROOT, "plugins/providers/src")]
        .flatMap(sources)
        .filter((path) => REMOVED.test(readFileSync(path, "utf8")))
    ).toEqual([]);
  });

  it("[C35] the settings layout is a model with two parts, and the plugin has no page of its own", () => {
    const ui = join(ROOT, "plugins/providers/src/ui");
    const app = join(ROOT, "src/frontend/src/app/pages/settings");
    const text = (path: string): string => readFileSync(path, "utf8");
    expect(text(join(ui, "components/list/list.component.ts"))).toContain(
      "class DcfHarnessProvidersListComponent"
    );
    expect(text(join(ui, "handlers/form.handler.ts"))).toContain(
      "class ProvidersFormHandler extends NgxEventHandler"
    );
    const layout = text(join(ui, "layout/ProvidersLayoutModel.ts"));
    expect(layout).toContain("class ProvidersLayoutModel extends HarnessLayoutModel");
    expect(layout.match(/@uislot\([^)]*\)/g)).toEqual([
      '@uislot(DcfHarnessProvidersPaneComponent, "main", { part: "header" })',
      '@uislot(DcfRendererComponent, "main", PROVIDER_FORM)',
      '@uislot(DcfHarnessProvidersPaneComponent, "main", { part: "key" })',
      '@uislot(DcfHarnessProvidersModelsComponent, "main")',
      '@uislot(DcfHarnessProvidersPaneComponent, "main", { part: "status" })',
      '@uislot(DcfHarnessProvidersListComponent, "main", undefined, { layout: 1 })',
    ]);
    const files = sources(ui).map((path) => path.slice(ui.length + 1));
    expect(files.filter((path) => /harness|(^|\/)page|\.page\.|form\.component/.test(path))).toEqual([]);
    for (const path of sources(ui)) {
      for (const [, name] of text(path).matchAll(/export class (\w+Component)\b/g)) {
        expect(name).toMatch(/^DcfHarnessProviders\w+Component$/);
      }
    }
    // The name below the folder only: a checkout may have the word in its own path.
    expect(sources(app).filter((path) => /provider/i.test(relative(app, path)))).toEqual([]);
  });
});
