import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { PromptStudioCompletion } from "@decaf-ts/harness-prompt-studio/shared";
import { afterAll, describe, expect, it, vi } from "vitest";
import { removeDir } from "../../../unit/core/tools/support";
import { allPluginDirs, resetHarnessProcessState, serverUrl } from "../../server/server-support";
import { bootHarnessFromLib, libService } from "../../server/terminal-server-support";
import {
  api,
  createPrompt,
  prepareEnv,
  PROMPT_STUDIO_PLUGIN,
} from "./prompt-studio-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const env = prepareEnv("harness-ps-evaluator-restart-");
const ALIAS = "prompt-studio-evaluator-restart";
const DATA_ROOT = `${env.root}/data`;

async function boot(): Promise<{ baseUrl: string; close(): Promise<void> }> {
  const server = await bootHarnessFromLib({
    persistence: { adapter: "fs", alias: ALIAS, root: DATA_ROOT } as any,
    port: 0,
    host: "127.0.0.1",
    patchPath: false,
    pluginRoots: [],
    pluginDirs: allPluginDirs(),
    enabledPlugins: [PROMPT_STUDIO_PLUGIN],
  });
  return {
    baseUrl: serverUrl(server),
    close: () => server.close(),
  };
}

describe("Prompt Studio evaluator restart recovery", () => {
  afterAll(async () => {
    resetHarnessProcessState();
    await removeDir(env.root);
  });

  it("[C21] a server start sets every evaluation result left running to error with reason interrupted", async () => {
    const first = await boot();
    let completionId!: string;
    let promptId!: string;
    try {
      const created = await api(first.baseUrl, "POST", "/projects", {
        name: "Evaluator restart",
        key: `PSER${randomUUID().slice(0, 6).toUpperCase()}`,
      });
      expect(created.status, created.text).toBe(201);
      const projectId = created.body.id;
      const prompt = await createPrompt(first.baseUrl, projectId);
      promptId = prompt.id;
      const service = await libService<any>("harness-prompt-studio");
      const now = Date.now();
      const row = await service.createCompletion(
        new PromptStudioCompletion({
          id: `completion-${randomUUID()}`,
          projectId,
          promptId,
          status: "done",
          provider: "mock",
          model: "mock-model",
          output: "finished answer",
          answeredModel: "mock-model",
          params: {},
          sent: [{ role: "user", text: "hello" }],
          hash: "hash",
          fragments: [],
          variables: [],
          refs: "",
          priceKnown: false,
          evaluations: [
            {
              evaluatorId: "evaluator-1",
              versionId: "version-1",
              evaluatorName: "Still running",
              kind: "external",
              configVersion: 1,
              config: { url: "https://example.com/check", timeoutSeconds: 10 },
              rule: "POST to https://example.com/check",
              status: "running",
            },
            {
              evaluatorId: "evaluator-2",
              versionId: "version-2",
              evaluatorName: "Finished",
              kind: "text",
              configVersion: 1,
              config: {
                negate: false,
                mode: "contains",
                caseSensitive: true,
                text: "finished",
              },
              rule: 'contains "finished"',
              status: "passed",
              reason: "kept",
            },
          ],
          createdAt: now,
          updatedAt: now,
        })
      );
      completionId = row.id;
    } finally {
      await first.close();
      resetHarnessProcessState();
    }

    const second = await boot();
    try {
      const response = await api(
        second.baseUrl,
        "GET",
        `/prompt-studio/completions/${completionId}`
      );
      expect(response.status, response.text).toBe(200);
      const evaluations = response.body.evaluations;
      expect(evaluations).toHaveLength(2);
      expect(evaluations[0]).toMatchObject({
        evaluatorId: "evaluator-1",
        evaluatorName: "Still running",
        status: "error",
        reason: "interrupted",
      });
      expect(evaluations[1]).toMatchObject({
        evaluatorId: "evaluator-2",
        status: "passed",
        reason: "kept",
      });
      expect(response.body.status).toBe("done");
      expect(promptId).toBeTruthy();
    } finally {
      await second.close();
      resetHarnessProcessState();
    }
  });
});
