import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { PromptStudioCompletion } from "@decaf-ts/harness-prompt-studio/shared";
import { afterAll, describe, expect, it, vi } from "vitest";
import { removeDir } from "../../../unit/core/tools/support";
import {
  allPluginDirs,
  resetHarnessProcessState,
  serverUrl,
} from "../../server/server-support";
import { bootHarnessFromLib, libService } from "../../server/terminal-server-support";
import {
  api,
  createPrompt,
  prepareEnv,
  PROMPT_STUDIO_PLUGIN,
} from "./prompt-studio-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const env = prepareEnv("harness-ps-restart-");
const ALIAS = "prompt-studio-restart";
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

function completionRow(
  projectId: string,
  promptId: string,
  status: string
): PromptStudioCompletion {
  const now = Date.now();
  return new PromptStudioCompletion({
    id: `completion-${status}-${randomUUID()}`,
    projectId,
    promptId,
    status,
    provider: "mock",
    model: "mock-model",
    ...(status === "running" ? { startedAt: now } : {}),
    ...(status === "done" ? { output: "kept output", answeredModel: "mock-model" } : {}),
    ...(status === "failed" ? { error: "kept error" } : {}),
    params: {},
    sent: [
      { role: "system", text: "" },
      { role: "user", text: "hello" },
    ],
    hash: "hash",
    fragments: [],
    variables: [],
    refs: "",
    priceKnown: false,
    evaluations: [],
    createdAt: now,
    updatedAt: now,
  });
}

async function seed(statuses: string[]): Promise<{
  projectId: string;
  promptId: string;
  ids: Record<string, string>;
}> {
  const first = await boot();
  try {
    const created = await api(
      first.baseUrl,
      "POST",
      "/projects",
      { name: "Restart", key: `PSRT${randomUUID().slice(0, 6).toUpperCase()}` }
    );
    expect(created.status, created.text).toBe(201);
    const projectId = created.body.id;
    const prompt = await createPrompt(first.baseUrl, projectId);
    const service = await libService<any>("harness-prompt-studio");
    const ids: Record<string, string> = {};
    for (const status of statuses) {
      const row = await service.createCompletion(
        completionRow(projectId, prompt.id, status)
      );
      ids[status] = row.id;
    }
    return { projectId, promptId: prompt.id, ids };
  } finally {
    await first.close();
    resetHarnessProcessState();
  }
}

async function rowsAfterRestart(
  projectId: string,
  promptId: string
): Promise<Record<string, any>> {
  const second = await boot();
  try {
    const response = await api(
      second.baseUrl,
      "GET",
      `/prompt-studio/prompts/${promptId}/completions?limit=100`
    );
    expect(response.status, response.text).toBe(200);
    expect(response.body.total).toBeGreaterThan(0);
    return Object.fromEntries(
      response.body.rows.map((row: any) => [row.id, row])
    );
  } finally {
    await second.close();
    resetHarnessProcessState();
  }
}

describe("Prompt Studio restart recovery", () => {
  afterAll(async () => {
    resetHarnessProcessState();
    await removeDir(env.root);
  });

  it("[C61] a server start sets every queued completion to interrupted", async () => {
    const { projectId, promptId, ids } = await seed(["queued", "done"]);
    const restarted = await rowsAfterRestart(projectId, promptId);
    expect(restarted[ids.queued].status).toBe("interrupted");
    expect(restarted[ids.done].status).toBe("done");
    expect(restarted[ids.done].output).toBe("kept output");
  });

  it("[C62] a server start sets every running completion to interrupted", async () => {
    const { projectId, promptId, ids } = await seed(["running", "failed", "cancelled"]);
    const restarted = await rowsAfterRestart(projectId, promptId);
    expect(restarted[ids.running].status).toBe("interrupted");
    expect(restarted[ids.failed].status).toBe("failed");
    expect(restarted[ids.failed].error).toBe("kept error");
    expect(restarted[ids.cancelled].status).toBe("cancelled");
  });
});
