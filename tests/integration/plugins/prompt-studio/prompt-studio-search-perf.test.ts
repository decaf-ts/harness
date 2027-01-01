import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { PromptStudioCompletion } from "@decaf-ts/harness-prompt-studio/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  allPluginDirs,
  serverUrl,
} from "../../server/server-support";
import { bootHarnessFromLib, libService } from "../../server/terminal-server-support";
import { removeDir } from "../../../unit/core/tools/support";
import {
  api,
  createPrompt,
  newProject,
  prepareEnv,
  PROMPT_STUDIO_PLUGIN,
  type TestServer,
} from "./prompt-studio-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const env = prepareEnv("harness-ps-search-perf-");
const ALIAS = `prompt-studio-search-perf-${randomUUID()}`;
const DATA_ROOT = `${env.root}/data`;
const TOTAL = 5000;
const REF = "var-perf-ref";
const MATCHING = TOTAL / 10;

function completionRow(
  projectId: string,
  promptId: string,
  index: number
): PromptStudioCompletion {
  const createdAt = 1_700_000_000_000 + index;
  const output = index % 10 === 0 ? `answer needle number ${index}` : `answer number ${index}`;
  return new PromptStudioCompletion({
    id: `completion-perf-${index}`,
    projectId,
    promptId,
    status: "done",
    provider: "mock",
    model: "mock-model",
    params: {},
    sent: [
      { role: "system", text: "" },
      { role: "user", text: `question ${index}` },
    ],
    hash: `hash-${index}`,
    fragments: [
      {
        role: "user",
        blockId: "block-1",
        blockName: "Question",
        refId: REF,
        refName: "Main",
        versionId: "version-1",
        versionNumber: 1,
        text: `question ${index}`,
      },
    ],
    variables: [],
    refs: `${REF}|version-1`,
    output,
    priceKnown: false,
    evaluations: [],
    createdAt,
    updatedAt: createdAt,
  });
}

describe("Prompt Studio completion search on the fs adapter", () => {
  let server: TestServer;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "fs", alias: ALIAS, root: DATA_ROOT } as any,
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
      pluginDirs: allPluginDirs(),
      enabledPlugins: [PROMPT_STUDIO_PLUGIN],
    });
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(env.root);
  });

  it("[C49] searches 5000 stored completions on the fs adapter within 2000 ms", async () => {
    const baseUrl = serverUrl(server);
    const projectId = await newProject(
      baseUrl,
      "Search perf",
      `PSPERF${randomUUID().slice(0, 6).toUpperCase()}`
    );
    const fixture = await createPrompt(baseUrl, projectId, "Perf");
    const service = await libService<any>("harness-prompt-studio");
    for (let index = 0; index < TOTAL; index += 1) {
      await service.createCompletion(completionRow(projectId, fixture.id, index));
    }
    const started = performance.now();
    const response = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/completions?search=needle&ref=${REF}&page=1&limit=20`
    );
    const elapsed = performance.now() - started;
    expect(response.status, response.text).toBe(200);
    expect(response.body.rows).toHaveLength(20);
    expect(response.body.total).toBe(MATCHING);
    expect(response.body.allTotal).toBe(TOTAL);
    for (const row of response.body.rows) {
      expect(row.output.toLowerCase()).toContain("needle");
      expect(row.refs.split("|")).toContain(REF);
    }
    expect(elapsed).toBeLessThan(2000);
  });
});
