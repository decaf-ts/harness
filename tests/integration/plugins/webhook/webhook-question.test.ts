/**
 * @module harness/tests/integration/plugins/webhook/webhook-question.test
 * @summary A session the webhook started asks the user: neither turning the plugin off nor closing the server waits
 * for the answer. Needs the built `lib/esm` and plugin packages.
 */
import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { libService } from "../../server/terminal-server-support";
import { postJson, request } from "../../server/server-support";
import {
  WEBHOOK_PLUGIN,
  WEBHOOK_SECRET,
  WEBHOOK_SECRET_ENV,
  bootWebhookServer,
  configureWebhook,
  mockLlm,
  postWebhook,
  stopTurn,
  waitUntil,
  webhookRuntime,
} from "./webhook-support";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

/** Far under the 30 s after which a disposer that hangs is given up. */
const QUICK_MS = 10_000;

const home = mkdtempSync(join(tmpdir(), "harness-webhook-question-"));
const workspace = mkdtempSync(join(tmpdir(), "harness-webhook-question-ws-"));
const variables: Record<string, string> = {
  HARNESS__HOME: home,
  HOME: home,
  HARNESS__LLM__PROVIDER: "mock",
  HARNESS__GUARD: "auto",
  [WEBHOOK_SECRET_ENV]: WEBHOOK_SECRET,
};
const previous = Object.keys(variables).map((name) => [name, process.env[name]] as const);
Object.assign(process.env, variables);

describe("a question of a webhook session", () => {
  let harness: Awaited<ReturnType<typeof bootWebhookServer>>;
  let closed = false;

  beforeAll(async () => {
    harness = await bootWebhookServer();
    await configureWebhook(harness.server);
  });

  afterAll(async () => {
    if (!closed) await harness?.close();
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    for (const path of [home, workspace]) rmSync(path, { recursive: true, force: true });
  });

  /** Sends a delivery whose session asks one question; resolves once the question is listed. */
  async function ask(question: string): Promise<{ id: string; sessionId: string }> {
    const llm = await mockLlm();
    llm.enqueue({
      toolCalls: [{ id: question, name: "ask_user", arguments: JSON.stringify({ questions: [{ question }] }) }],
      finishReason: "tool-calls",
    });
    llm.enqueue(stopTurn("went on"));
    (await webhookRuntime()).register({
      id: question,
      kind: "github",
      run: () => ({
        workspacePath: workspace,
        title: question,
        prompt: "Ask",
        agentPreset: "standard",
        permissionPreset: "danger-full-access",
      }),
    });
    expect((await postWebhook(harness.baseUrl, { body: "{}" })).status).toBe(202);
    return waitUntil(
      async () =>
        (await request<any[]>(`${harness.baseUrl}/interactions`)).body.find(
          (row) => row.payload.questions?.[0].question === question
        ),
      20000,
      question
    );
  }

  it("stays open and answerable after the plugin was turned off, which does not wait for it", async () => {
    const { id, sessionId } = await ask("Off?");
    const started = Date.now();
    await harness.server.loader.disable(WEBHOOK_PLUGIN);
    expect(Date.now() - started).toBeLessThan(QUICK_MS);

    const answered = await postJson(`${harness.baseUrl}/interactions/${id}/answer`, {
      answer: { answers: [{ selected: [], custom: "yes" }] },
    });
    expect(answered.status).toBe(201);
    const sessions = await libService<any>("harness-sessions");
    await waitUntil(
      async () => (await sessions.history(sessionId)).some((event: any) => event.type === "turn/end"),
      10000,
      "turn end"
    );
    await harness.server.loader.enable(WEBHOOK_PLUGIN);
  });

  it("does not hold the close of the server, and ends as stopped", async () => {
    const { id } = await ask("Close?");
    const interactions = await libService<any>("harness-interactions");
    const ended = vi.spyOn(interactions, "cancelRow");
    const started = Date.now();
    await harness.close();
    closed = true;
    expect(Date.now() - started).toBeLessThan(QUICK_MS);
    expect(ended.mock.calls.map(([row, , end]: any[]) => [row.id, end])).toEqual([[id, "stopped"]]);
  });
});
