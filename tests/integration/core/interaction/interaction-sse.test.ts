import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { InteractionService } from "../../../../src/backend/core/interaction/InteractionService";
import { sleep, waitFor } from "../../../unit/core/tools/support";
import {
  bootHarness,
  openSseStream,
  postJson,
  serverUrl,
  waitForSseFrame,
} from "../../server/server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-interaction-sse-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 45000, hookTimeout: 45000 });

describe("harness server integration: ask-user round-trip over /sse/interactions/stream", () => {
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";
  let interactions: InteractionService;

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "saa-2543-interaction-sse" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
    interactions = Service.get<InteractionService>("harness-interactions");
    await interactions.initialize({
      adapter: "ram",
      alias: `saa-2543-interactions-${randomUUID()}`,
    });
  });

  afterAll(async () => {
    await interactions?.dispose();
    await server?.close();
    await rm(workspaceRoot, { recursive: true, force: true });
  });

  it("streams the pending question, resolves the ask, and streams the answer", async () => {
    const created = await postJson<Record<string, any>>(
      `${baseUrl}/sessions`,
      { title: "interaction sse round-trip" }
    );
    expect(created.status).toBe(201);
    const sessionId = created.body.sessionId as string;
    expect(typeof sessionId).toBe("string");

    const stream = await openSseStream(
      `${baseUrl}/sse/interactions/stream?sessionId=${sessionId}`
    );
    try {
      expect(stream.response.status).toBe(200);
      await sleep(75);

      const asking = interactions.askQuestions(
        sessionId,
        [
          {
            id: "q1",
            question: "Proceed?",
            options: [{ label: "yes" }, { label: "no" }],
          },
        ],
        { timeoutMs: 20000 }
      );
      void asking.catch(() => undefined);

      const questionFrame = await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "interaction/question" &&
          frame.data?.sessionId === sessionId &&
          frame.data?.interaction?.payload?.questions?.[0]?.id === "q1"
      );
      const pending = questionFrame.data.interaction;
      expect(pending.kind).toBe("question");
      expect(pending.status).toBe("pending");
      expect(pending.payload.questions[0].question).toBe("Proceed?");
      expect(pending.payload.questions[0].options).toEqual([
        { label: "yes" },
        { label: "no" },
      ]);

      const [listed] = await waitFor(
        () => interactions.listPending(sessionId),
        (rows) => Array.isArray(rows) && rows.length === 1
      );
      expect(listed.id).toBe(pending.id);

      const answers = [{ id: "q1", selected: ["yes"] }];
      const submitted = await interactions.submit(listed.id, {
        answer: { answers },
      });
      expect(submitted.status).toBe("answered");

      const result = await asking;
      expect(result).toEqual({ answers });

      const answerFrame = await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "interaction/answer" &&
          frame.data?.sessionId === sessionId &&
          frame.data?.interaction?.id === pending.id
      );
      expect(answerFrame.data.interaction.status).toBe("answered");
      expect(answerFrame.data.interaction.answer).toEqual({ answers });
    } finally {
      await stream.close();
    }
  });
});
