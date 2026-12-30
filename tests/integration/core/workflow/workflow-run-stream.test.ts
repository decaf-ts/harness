import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  bootHarnessFromLib,
  libMockLlm,
} from "../../server/workflow-server-support";
import {
  openSseStream,
  postJson,
  request,
  serverUrl,
  waitForSseFrame,
  type SseFrame,
} from "../../server/server-support";
import {
  installReporter,
  newReport,
  submitReport,
  waitFor,
} from "../../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, vi } from "vitest";

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

interface RunEventFrame {
  runId: string;
  workflowId: string;
  seq: number;
  type: string;
  blockId?: string;
  status?: string;
  payload: Record<string, any>;
  ts: number;
}

interface RunView {
  id: string;
  status: string;
  error?: string;
  results: Array<{ nodeId: string; status: string }>;
}

interface CancelResult {
  runId: string;
  cancelled: boolean;
  status: string;
}

const SMOKE_DOCUMENT = {
  nodes: [
    { id: "trigger", kind: "trigger", label: "Start" },
    {
      id: "llm",
      kind: "llm",
      label: "Draft",
      prompt: "Summarise {{input}}",
      provider: "mock",
      model: "mock-model",
    },
    { id: "notify", kind: "notify", label: "Notify", message: "{{last}}" },
  ],
  edges: [
    { from: "trigger", to: "llm" },
    { from: "llm", to: "notify" },
  ],
  entry: "trigger",
};

function eventsFromFrames(frames: SseFrame[]): RunEventFrame[] {
  return frames
    .map((frame) => frame.data as RunEventFrame | undefined)
    .filter(
      (event): event is RunEventFrame =>
        Boolean(event) &&
        typeof event!.seq === "number" &&
        typeof event!.type === "string" &&
        typeof event!.runId === "string"
    );
}

function blockIds(events: RunEventFrame[], type: string): string[] {
  return events
    .filter((event) => event.type === type)
    .map((event) => event.blockId ?? "")
    .filter((blockId) => blockId.length > 0);
}

describe("SAA-3643 integration: workflow live run streaming, cancel, failure, and replay", () => {
  const reporter = installReporter("integration-core-workflow-run-stream");
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: {
        adapter: "ram",
        alias: `saa-3643-workflow-stream-${randomUUID()}`,
      },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
  });

  async function createWorkflow(name: string): Promise<string> {
    const created = await postJson<{ id: string }>(`${baseUrl}/workflows`, {
      name,
      document: SMOKE_DOCUMENT,
    });
    expect(created.status).toBe(201);
    return created.body.id;
  }

  async function enqueuePair(response: Record<string, any>): Promise<number> {
    const provider = await libMockLlm();
    // Consume any sentinel left by an earlier test so this run replays the
    // response scripted for it rather than a stale queue entry.
    const streaming = provider as unknown as {
      stream: (
        request: Record<string, any>,
        onChunk: (chunk: unknown) => void
      ) => Promise<unknown>;
    };
    while (provider.pendingResponses > 0) {
      try {
        await streaming.stream(
          {
            model: "mock-model",
            messages: [{ role: "user", content: "drain" }],
          },
          () => undefined
        );
      } catch {
        void 0;
      }
    }
    // Two scripted responses: the run must consume exactly the first, leaving
    // the sentinel so the consumed-call delta is measurable without a mock.
    provider.enqueue(response);
    provider.enqueue({ text: "unused sentinel response" });
    return provider.pendingResponses;
  }

  async function startBackgroundRun(workflowId: string): Promise<string> {
    const run = await postJson<RunView>(
      `${baseUrl}/workflows/${workflowId}/run`,
      { input: "hello from SAA-3643", wait: false }
    );
    expect(run.status).toBe(201);
    expect(run.body.status).toBe("running");
    return run.body.id;
  }

  async function readPersistedRun(runId: string): Promise<RunView> {
    const response = await request<RunView>(
      `${baseUrl}/workflows/runs/${encodeURIComponent(runId)}`
    );
    expect(response.status).toBe(200);
    return response.body;
  }

  async function readPersistedEvents(
    runId: string,
    after?: number
  ): Promise<RunEventFrame[]> {
    const suffix = typeof after === "number" ? `?after=${after}` : "";
    const response = await request<RunEventFrame[]>(
      `${baseUrl}/workflows/runs/${encodeURIComponent(runId)}/events${suffix}`
    );
    expect(response.status).toBe(200);
    return response.body;
  }

  async function waitForTerminalRun(runId: string): Promise<RunView> {
    return waitFor(
      async () => readPersistedRun(runId),
      (view) =>
        view.status === "succeeded" ||
        view.status === "failed" ||
        view.status === "cancelled",
      20000,
      50
    );
  }

  void itReportsOnFailure(
    "STEP-1 - a background mock-LLM run streams ordered lifecycle, chunk, and terminal events that match the persisted log",
    async () => {
      const report = newReport();
      const before = await enqueuePair({
        text: "streamed mock output",
        finishReason: "stop",
        usage: { inputTokens: 11, outputTokens: 7, totalTokens: 18 },
      });
      const workflowId = await createWorkflow("SAA-3643 streamed run");
      const runId = await startBackgroundRun(workflowId);

      const stream = await openSseStream(
        `${baseUrl}/workflows/runs/${encodeURIComponent(runId)}/stream`
      );
      try {
        report.assertToBe(200, stream.response.status, "stream status");
        const end = await waitForSseFrame(
          stream.frames,
          (frame) =>
            frame.event === "workflow/run-end" &&
            frame.data?.status === "succeeded",
          30000
        );
        report.assertToBe("succeeded", end.data.status, "terminal status");

        const streamed = eventsFromFrames(stream.frames);
        const seqs = streamed.map((event) => event.seq);
        report.assertToBe("workflow/run-start", streamed[0]?.type, "first event");
        report.assertToBe(
          "workflow/run-end",
          streamed[streamed.length - 1]?.type,
          "last event"
        );
        report.assertToEqual(
          [...seqs].sort((left, right) => left - right),
          seqs,
          "streamed sequences ascending"
        );
        report.assertToBe(
          new Set(seqs).size,
          seqs.length,
          "no duplicate streamed events"
        );

        const starts = blockIds(streamed, "workflow/block-start");
        const ended = blockIds(streamed, "workflow/block-end");
        report.assertToEqual(
          ["llm", "notify", "trigger"],
          [...new Set([...starts, ...ended])].sort(),
          "every executed block has start and end events"
        );

        const chunks = streamed.filter(
          (event) =>
            event.type === "workflow/chunk" &&
            event.blockId === "llm" &&
            typeof event.payload?.text === "string" &&
            event.payload.text.length > 0
        );
        report.assertToBeGreaterThanOrEqual(
          1,
          chunks.length,
          "at least one llm chunk"
        );

        const persisted = await readPersistedEvents(runId);
        report.assertToEqual(
          seqs,
          persisted.map((event) => event.seq),
          "events endpoint sequence equals streamed sequence"
        );
        report.assertToEqual(
          streamed.map((event) => event.type),
          persisted.map((event) => event.type),
          "events endpoint types equal streamed types"
        );

        const provider = await libMockLlm();
        report.assertToBe(
          1,
          before - provider.pendingResponses,
          "exactly one llm call for one llm block"
        );
      } finally {
        await stream.close();
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { runId, workflowId },
      });
    }
  );

  void itReportsOnFailure(
    "STEP-2 - cancelling a live delayed LLM run aborts it once, streams cancel plus terminal, and is idempotent",
    async () => {
      const report = newReport();
      const before = await enqueuePair({
        text: "this text must never be delivered",
        delayMs: 2500,
      });
      const workflowId = await createWorkflow("SAA-3643 cancel run");
      const runId = await startBackgroundRun(workflowId);

      const stream = await openSseStream(
        `${baseUrl}/workflows/runs/${encodeURIComponent(runId)}/stream`
      );
      try {
        await waitForSseFrame(
          stream.frames,
          (frame) =>
            frame.event === "workflow/block-start" &&
            frame.data?.blockId === "llm",
          20000
        );

        const cancelled = await postJson<CancelResult>(
          `${baseUrl}/workflows/runs/${encodeURIComponent(runId)}/cancel`,
          {}
        );
        report.assertToBe(201, cancelled.status, "cancel status");
        report.assertToBe(true, cancelled.body.cancelled, "cancelled flag");
        report.assertToBe("cancelled", cancelled.body.status, "cancel status value");

        const end = await waitForSseFrame(
          stream.frames,
          (frame) => frame.event === "workflow/run-end",
          20000
        );
        report.assertToBe("cancelled", end.data.status, "streamed terminal status");

        const streamed = eventsFromFrames(stream.frames);
        report.assertToBe(
          1,
          streamed.filter((event) => event.type === "workflow/cancel").length,
          "one cancel event streamed"
        );
        report.assertToEqual(
          ["llm", "trigger"],
          [...new Set(blockIds(streamed, "workflow/block-start"))].sort(),
          "no block starts after cancellation"
        );

        const persistedRun = await readPersistedRun(runId);
        report.assertToBe("cancelled", persistedRun.status, "persisted terminal status");

        const persisted = await readPersistedEvents(runId);
        report.assertToBe(
          1,
          persisted.filter((event) => event.type === "workflow/run-end").length,
          "one persisted run-end"
        );
        report.assertToBe(
          1,
          persisted.filter((event) => event.type === "workflow/cancel").length,
          "one persisted cancel"
        );

        const second = await postJson<CancelResult>(
          `${baseUrl}/workflows/runs/${encodeURIComponent(runId)}/cancel`,
          {}
        );
        report.assertToBe(true, second.body.cancelled, "second cancel flag");
        report.assertToBe("cancelled", second.body.status, "second cancel status");
        report.assertToBe(
          "cancelled",
          (await readPersistedRun(runId)).status,
          "second cancel leaves terminal state unchanged"
        );
        const afterSecond = await readPersistedEvents(runId);
        report.assertToBe(
          persisted.length,
          afterSecond.length,
          "second cancel appends no events"
        );

        const provider = await libMockLlm();
        report.assertToBe(
          1,
          before - provider.pendingResponses,
          "exactly one llm call across cancellation"
        );
      } finally {
        await stream.close();
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { runId, workflowId },
      });
    }
  );

  void itReportsOnFailure(
    "STEP-3 - a scripted LLM failure drives the run to a streamed and persisted failed terminal",
    async () => {
      const report = newReport();
      const before = await enqueuePair({ error: "scripted downstream failure" });
      const workflowId = await createWorkflow("SAA-3643 failure run");
      const runId = await startBackgroundRun(workflowId);

      const stream = await openSseStream(
        `${baseUrl}/workflows/runs/${encodeURIComponent(runId)}/stream`
      );
      try {
        const end = await waitForSseFrame(
          stream.frames,
          (frame) => frame.event === "workflow/run-end",
          20000
        );
        report.assertToBe("failed", end.data.status, "streamed terminal status");

        const streamed = eventsFromFrames(stream.frames);
        const failedBlock = streamed.find(
          (event) =>
            event.type === "workflow/block-end" &&
            event.blockId === "llm" &&
            event.status === "failed"
        );
        report.assertToBeDefined(failedBlock, "llm block failed");

        const persistedRun = await readPersistedRun(runId);
        report.assertToBe("failed", persistedRun.status, "persisted terminal status");
        report.assertToBeTruthy(
          (persistedRun.error ?? "").includes("scripted downstream failure"),
          "persisted error carries the failure"
        );

        const persisted = await readPersistedEvents(runId);
        const persistedEnd = persisted.find(
          (event) => event.type === "workflow/run-end"
        );
        report.assertToBe("failed", persistedEnd?.status, "persisted run-end failed");

        const provider = await libMockLlm();
        report.assertToBe(
          1,
          before - provider.pendingResponses,
          "exactly one llm call on the failure path"
        );
      } finally {
        await stream.close();
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { runId, workflowId },
      });
    }
  );

  void itReportsOnFailure(
    "STEP-4 - a reconnect replays only events after an exclusive cursor with no duplicates or gaps",
    async () => {
      const report = newReport();
      await enqueuePair({ text: "reconnect output", delayMs: 700 });
      const workflowId = await createWorkflow("SAA-3643 reconnect run");
      const runId = await startBackgroundRun(workflowId);

      const first = await openSseStream(
        `${baseUrl}/workflows/runs/${encodeURIComponent(runId)}/stream`
      );
      let cursor = -1;
      try {
        const blockStart = await waitForSseFrame(
          first.frames,
          (frame) =>
            frame.event === "workflow/block-start" &&
            frame.data?.blockId === "llm",
          20000
        );
        cursor = blockStart.data.seq as number;
        report.assertToBeGreaterThanOrEqual(0, cursor, "observed cursor");
      } finally {
        await first.close();
      }

      const terminal = await waitForTerminalRun(runId);
      report.assertToBe("succeeded", terminal.status, "run completes after disconnect");

      const full = await readPersistedEvents(runId);
      const expected = full.filter((event) => event.seq > cursor);

      const second = await openSseStream(
        `${baseUrl}/workflows/runs/${encodeURIComponent(runId)}/stream?after=${cursor}`
      );
      try {
        await waitForSseFrame(
          second.frames,
          (frame) => frame.event === "workflow/run-end",
          20000
        );
        const replayed = eventsFromFrames(second.frames);
        const replayedSeqs = replayed.map((event) => event.seq);
        report.assertToEqual(
          expected.map((event) => event.seq),
          replayedSeqs,
          "reconnect replays exactly the events after the exclusive cursor"
        );
        report.assertToBe(
          new Set(replayedSeqs).size,
          replayedSeqs.length,
          "reconnect has no duplicate events"
        );
        report.assertToBe(
          false,
          replayedSeqs.some((seq) => seq <= cursor),
          "reconnect never replays at or below the cursor"
        );
      } finally {
        await second.close();
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { runId, workflowId, cursor },
      });
    }
  );
});
