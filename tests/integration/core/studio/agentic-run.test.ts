import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import type { EventBus } from "../../../../src/backend/core/events/EventBus";
import type { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import { MockLlmClient } from "../../../../src/backend/core/llm/MockLlmClient";
import { type LlmClientStreamOptions, type LlmOfflineResponse, type LlmRequest } from "../../../../src/backend/core/llm/interfaces";
import type { AgenticRunEventFrame, AgenticRunView } from "../../../../src/backend/core/agentic/types";
import type { AgenticRunService } from "../../../../src/backend/core/agentic/AgenticRunService";
import type { AgentProfileView } from "../../../../src/backend/core/studio/types";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";
import {
  assistantText,
  bootHarness,
  openSseStream,
  postJson,
  request,
  serverUrl,
  waitForSseFrame,
} from "../../server/server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-agentic-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-agentic-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

type SessionEventLike = {
  type: string;
  payload: Record<string, any>;
};

function createProfileBody(
  name: string,
  persona: string,
  settings: Record<string, any> = {}
): Record<string, any> {
  return {
    name,
    persona,
    provider: "mock",
    model: "mock-model",
    tools: [],
    settings,
  };
}

describe("agentic Studio runs over the real harness (mock LLM, RAM persistence)", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let bus: EventBus;
  let mock: MockLlmService;
  let root: AgentProfileView;
  let alpha: AgentProfileView;
  let beta: AgentProfileView;

  async function createProfile(
    body: Record<string, any>
  ): Promise<AgentProfileView> {
    const response = await postJson<AgentProfileView>(
      `${baseUrl}/agents`,
      body
    );
    expect(response.status).toBe(201);
    return response.body;
  }

  async function readEvents(sessionId: string): Promise<SessionEventLike[]> {
    const response = await request<SessionEventLike[]>(
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/events`
    );
    expect(response.status).toBe(200);
    return response.body;
  }

  function requestPersona(request: LlmRequest): string {
    const rendered = [
      typeof request.system === "string" ? request.system : "",
      (request as { agentInstructions?: string }).agentInstructions ?? "",
      ...(request.messages ?? []).map((message) =>
        typeof message.content === "string"
          ? message.content
          : JSON.stringify(message.content)
      ),
    ].join("\n");
    if (rendered.includes("ALPHA_PERSONA")) return "alpha";
    if (rendered.includes("BETA_PERSONA")) return "beta";
    return "root";
  }

  function responsePersona(response: LlmOfflineResponse): string {
    if (response.toolCalls?.length) return "root";
    const text = String(response.text ?? "").toLowerCase();
    if (text.includes("root")) return "root";
    if (text.includes("beta")) return "beta";
    if (text.includes("alpha")) return "alpha";
    return "root";
  }

  /**
   * Runs one agentic run while scripting the booted mock provider. The
   * delegate tool name is generated per run, so the first `agent/request`
   * dispatch learns it from the offered tool schemas and then splits the script
   * by the persona of each answer. The mock answers by the persona of the
   * request, so children that run at the same time never take each other's
   * answer.
   */
  async function runScripted(
    script: (delegateToolName: string) => LlmOfflineResponse[],
    runRequest: Record<string, any>
  ): Promise<{ view: AgenticRunView; enqueued: boolean }> {
    expect(mock.pendingResponses).toBe(0);
    let enqueued = false;
    const queues = new Map<string, LlmOfflineResponse[]>();
    const client = mock.mockClient as unknown as {
      stream(
        body: Record<string, unknown>,
        options?: LlmClientStreamOptions
      ): AsyncIterable<string>;
    };
    const original = client.stream;
    client.stream = async function* (body, options = {}) {
      const serialized = JSON.stringify(body.messages ?? []);
      const persona = serialized.includes("ALPHA_PERSONA")
        ? "alpha"
        : serialized.includes("BETA_PERSONA")
          ? "beta"
          : "root";
      const answer = queues.get(persona)?.shift() ?? {
        text: `${persona}-default`,
        finishReason: "stop",
      };
      const single = new MockLlmClient(
        { provider: "mock", baseUrl: "", model: "mock-model" },
        [answer]
      );
      yield* single.stream(body, options);
    };
    const dispose = bus.register(
      "agent/request",
      "waterfall",
      (llmRequest: LlmRequest) => {
        if (enqueued) return undefined;
        const tool = (llmRequest?.tools ?? []).find(
          (entry: any) =>
            typeof entry?.name === "string" &&
            entry.name.startsWith("agent_delegate_")
        );
        if (!tool) return undefined;
        enqueued = true;
        for (const response of script(tool.name)) {
          const persona = responsePersona(response);
          const queue = queues.get(persona) ?? [];
          queue.push(response);
          queues.set(persona, queue);
        }
        return undefined;
      }
    );
    try {
      const response = await postJson<AgenticRunView>(
        `${baseUrl}/agents/runs`,
        runRequest
      );
      expect(response.status).toBe(201);
      return { view: response.body, enqueued };
    } finally {
      dispose();
      client.stream = original;
    }
  }

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: `agentic-run-${randomUUID()}` },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);

    bus = Service.get<EventBus>("harness-event-bus");
    const selector = Service.get<LlmSelector>("harness-llm");
    await selector.ensureReady();
    mock = selector.providerService as unknown as MockLlmService;

    beta = await createProfile(
      createProfileBody(
        "Beta writer",
        "BETA_PERSONA: you are the beta writer. Reply with beta prose."
      )
    );
    // Alpha is configured to delegate to beta as well; the depth budget must
    // still stop recursion at depth 1 during a run.
    alpha = await createProfile(
      createProfileBody(
        "Alpha analyst",
        "ALPHA_PERSONA: you are the alpha analyst. Reply with alpha findings.",
        { delegates: [beta.id] }
      )
    );
    root = await createProfile(
      createProfileBody(
        "Root orchestrator",
        "ROOT_PERSONA: you orchestrate alpha and beta.",
        { delegates: [alpha.id, beta.id] }
      )
    );
  });

  afterAll(async () => {
    await server?.close();
  });

  it("persists the root plus two child sessions with their own personas and replies", async () => {
    const { view, enqueued } = await runScripted(
      (delegateTool) => [
        {
          toolCalls: [
            {
              id: "call-alpha",
              name: delegateTool,
              arguments: JSON.stringify({
                agent: alpha.id,
                prompt: "Produce the alpha findings.",
                label: "alpha-work",
              }),
            },
            {
              id: "call-beta",
              name: delegateTool,
              arguments: JSON.stringify({
                agent: beta.id,
                prompt: "Produce the beta prose.",
                label: "beta-work",
              }),
            },
          ],
          finishReason: "tool-calls",
          usage: { inputTokens: 20, outputTokens: 10 },
        },
        {
          text: "ALPHA_REPLY: alpha findings delivered.",
          finishReason: "stop",
          usage: { inputTokens: 12, outputTokens: 8 },
        },
        {
          text: "BETA_REPLY: beta prose delivered.",
          finishReason: "stop",
          usage: { inputTokens: 12, outputTokens: 8 },
        },
        {
          text: "ROOT_FINAL: combined alpha and beta.",
          finishReason: "stop",
          usage: { inputTokens: 18, outputTokens: 9 },
        },
      ],
      {
        rootAgentId: root.id,
        prompt: "Delegate to alpha and beta, then summarize their work.",
        label: "two-child-run",
        wait: true,
        budget: {
          maxDepth: 1,
          maxChildren: 4,
          maxSteps: 4,
          maxTokens: 24000,
          maxOutputTokensPerCall: 512,
        },
      }
    );

    expect(enqueued).toBe(true);
    expect(mock.pendingResponses).toBe(0);
    expect(view.status).toBe("done");
    expect(view.error).toBeUndefined();
    expect(view.sessions.length).toBeGreaterThanOrEqual(3);

    const rootSession = view.sessions.find(
      (session) => session.sessionId === view.rootSessionId
    );
    expect(rootSession?.parentSessionId).toBeNull();
    expect(rootSession?.depth).toBe(0);
    expect(rootSession?.agentId).toBe(root.id);

    const childSessions = view.sessions.filter((session) => session.depth === 1);
    expect(childSessions.map((session) => session.agentId).sort()).toEqual(
      [alpha.id, beta.id].sort()
    );
    for (const child of childSessions) {
      expect(child.parentSessionId).toBe(view.rootSessionId);
    }

    // GET /agents/runs/:runId returns the same persisted hierarchy.
    const fetched = await request<AgenticRunView>(
      `${baseUrl}/agents/runs/${encodeURIComponent(view.runId)}`
    );
    expect(fetched.status).toBe(200);
    expect(fetched.body.status).toBe("done");
    expect(fetched.body.sessions.length).toBe(view.sessions.length);

    // Each child has its own system message with its distinct persona and its
    // own assistant reply.
    const alphaSession = childSessions.find(
      (session) => session.agentId === alpha.id
    )!;
    const betaSession = childSessions.find(
      (session) => session.agentId === beta.id
    )!;
    const alphaEvents = await readEvents(alphaSession.sessionId);
    const betaEvents = await readEvents(betaSession.sessionId);

    const alphaSystem = alphaEvents
      .filter((event) => event.type === "system/message")
      .map((event) => String(event.payload?.message?.content ?? ""))
      .join("\n");
    expect(alphaSystem).toContain("ALPHA_PERSONA");

    const betaSystem = betaEvents
      .filter((event) => event.type === "system/message")
      .map((event) => String(event.payload?.message?.content ?? ""))
      .join("\n");
    expect(betaSystem).toContain("BETA_PERSONA");

    const alphaReplies = alphaEvents
      .filter((event) => event.type === "assistant/message")
      .map((event) => assistantText(event.payload));
    expect(alphaReplies.join("\n")).toContain("ALPHA_REPLY");

    const betaReplies = betaEvents
      .filter((event) => event.type === "assistant/message")
      .map((event) => assistantText(event.payload));
    expect(betaReplies.join("\n")).toContain("BETA_REPLY");

    // The root transcript records both delegations and the final summary.
    const rootEvents = await readEvents(view.rootSessionId);
    expect(rootEvents.some((event) => event.type === "agentic/run-start")).toBe(
      true
    );
    const delegations = rootEvents.filter(
      (event) => event.type === "agentic/delegate"
    );
    expect(delegations.map((event) => event.payload?.agentId).sort()).toEqual(
      [alpha.id, beta.id].sort()
    );
    const rootAssistant = rootEvents
      .filter((event) => event.type === "assistant/message")
      .map((event) => assistantText(event.payload))
      .join("\n");
    expect(rootAssistant).toContain("ROOT_FINAL");
  });

  it("streams SSE frames with run metadata and terminates on agentic/run-end", async () => {
    const { view } = await runScripted(
      (delegateTool) => [
        {
          toolCalls: [
            {
              id: "call-alpha",
              name: delegateTool,
              arguments: JSON.stringify({
                agent: alpha.id,
                prompt: "Stream me alpha findings.",
              }),
            },
          ],
          finishReason: "tool-calls",
          usage: { inputTokens: 10, outputTokens: 5 },
        },
        {
          text: "ALPHA_STREAM_REPLY",
          finishReason: "stop",
          usage: { inputTokens: 8, outputTokens: 4 },
        },
        {
          text: "ROOT_STREAM_FINAL",
          finishReason: "stop",
          usage: { inputTokens: 9, outputTokens: 4 },
        },
      ],
      {
        rootAgentId: root.id,
        prompt: "Delegate to alpha then summarize.",
        wait: true,
        budget: {
          maxDepth: 1,
          maxChildren: 2,
          maxSteps: 3,
          maxTokens: 24000,
          maxOutputTokensPerCall: 512,
        },
      }
    );
    expect(view.status).toBe("done");

    const stream = await openSseStream(
      `${baseUrl}/agents/runs/${encodeURIComponent(view.runId)}/stream`
    );
    try {
      const terminal = await waitForSseFrame(
        stream.frames,
        (frame) => frame.data?.type === "agentic/run-end",
        15000
      );
      expect(terminal.data?.payload?.status).toBe("done");

      // The delegate event is appended to the parent (root) session, so its
      // frame carries the root agent plus the delegated child in the payload.
      const delegateFrame = stream.frames.find(
        (frame) =>
          frame.data?.type === "agentic/delegate" &&
          frame.data?.payload?.agentId === alpha.id
      );
      expect(delegateFrame).toBeDefined();
      expect(delegateFrame!.data.sessionId).toBe(view.rootSessionId);
      expect(delegateFrame!.data.agentId).toBe(root.id);
      expect(delegateFrame!.data.parentSessionId).toBeNull();
      expect(typeof delegateFrame!.data.label).toBe("string");
      expect(delegateFrame!.data.label.length).toBeGreaterThan(0);
      expect(typeof delegateFrame!.data.payload.childSessionId).toBe("string");

      const childFrames = stream.frames.filter(
        (frame) => frame.data?.sessionId === delegateFrame!.data.payload.childSessionId
      );
      expect(childFrames.length).toBeGreaterThan(0);
      for (const frame of childFrames) {
        expect(frame.data.parentSessionId).toBe(view.rootSessionId);
        expect(frame.data.agentId).toBe(alpha.id);
        expect(frame.data.depth).toBe(1);
        expect(typeof frame.data.type).toBe("string");
        expect(frame.data.payload).toBeTruthy();
      }

      const runEndFrames = stream.frames.filter(
        (frame) => frame.data?.type === "agentic/run-end"
      );
      expect(runEndFrames).toHaveLength(1);
      expect(stream.frames[stream.frames.length - 1].data.type).toBe(
        "agentic/run-end"
      );

      for (const frame of stream.frames) {
        expect(frame.data).toBeTruthy();
        expect(typeof frame.data.sessionId).toBe("string");
        expect(typeof frame.data.agentId).toBe("string");
        expect(typeof frame.data.label).toBe("string");
        expect(typeof frame.data.depth).toBe("number");
        expect(typeof frame.data.type).toBe("string");
        expect(frame.data.payload).toBeTruthy();
        expect(frame.data.runId).toBe(view.runId);
      }
    } finally {
      await stream.close();
    }
  });

  it("streamFrom starts with agentic/state, replays only after the cursor, ends on agentic/run-end and completes", async () => {
    const { view } = await runScripted(
      (delegateTool) => [
        {
          toolCalls: [
            {
              id: "call-alpha-replay",
              name: delegateTool,
              arguments: JSON.stringify({
                agent: alpha.id,
                prompt: "Replay me alpha findings.",
              }),
            },
          ],
          finishReason: "tool-calls",
          usage: { inputTokens: 10, outputTokens: 5 },
        },
        {
          text: "ALPHA_REPLAY_REPLY",
          finishReason: "stop",
          usage: { inputTokens: 8, outputTokens: 4 },
        },
        {
          text: "ROOT_REPLAY_FINAL",
          finishReason: "stop",
          usage: { inputTokens: 9, outputTokens: 4 },
        },
      ],
      {
        rootAgentId: root.id,
        prompt: "Delegate to alpha then summarize for replay.",
        wait: true,
        budget: {
          maxDepth: 1,
          maxChildren: 2,
          maxSteps: 3,
          maxTokens: 24000,
          maxOutputTokensPerCall: 512,
        },
      }
    );
    expect(view.status).toBe("done");

    const service = Service.get<AgenticRunService>("harness-agentic-runs");
    const frames: AgenticRunEventFrame[] = [];
    const cursor = 1;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("streamFrom did not complete")),
        5_000
      );
      service.streamFrom(view.runId, cursor).subscribe({
        next: (frame) => frames.push(frame),
        error: (error) => {
          clearTimeout(timer);
          reject(error);
        },
        complete: () => {
          clearTimeout(timer);
          resolve();
        },
      });
    });

    expect(frames[0]).toMatchObject({
      runId: view.runId,
      sessionId: view.rootSessionId,
      type: "agentic/state",
    });
    expect(frames[0]?.seq).toBeUndefined();
    const events = frames.filter((frame) => typeof frame.seq === "number");
    expect(events.length).toBeGreaterThan(0);
    const seqs = events.map((frame) => frame.seq as number);
    expect(seqs.every((seq) => seq > cursor)).toBe(true);
    expect(new Set(events.map((frame) => `${frame.sessionId}:${frame.seq}`)).size).toBe(
      events.length
    );
    expect(frames.some((frame) => frame.type === "agentic/run-end")).toBe(true);
    expect(frames[frames.length - 1]?.type).toBe("agentic/run-end");
  });

  it("bounds recursion by maxDepth even when a child also has delegates", async () => {
    const { view } = await runScripted(
      (delegateTool) => [
        {
          toolCalls: [
            {
              id: "call-alpha",
              name: delegateTool,
              arguments: JSON.stringify({
                agent: alpha.id,
                prompt: "Try to recurse into beta.",
              }),
            },
          ],
          finishReason: "tool-calls",
          usage: { inputTokens: 10, outputTokens: 5 },
        },
        {
          text: "ALPHA_DEPTH_REPLY",
          finishReason: "stop",
          usage: { inputTokens: 8, outputTokens: 4 },
        },
      ],
      {
        rootAgentId: root.id,
        prompt: "Delegate to alpha.",
        wait: true,
        budget: {
          maxDepth: 1,
          maxChildren: 4,
          maxSteps: 3,
          maxTokens: 24000,
          maxOutputTokensPerCall: 512,
        },
      }
    );

    expect(view.status).toBe("done");
    expect(view.budget.maxDepth).toBe(1);
    expect(view.sessions).toHaveLength(2);
    expect(
      view.sessions.some((session) => session.agentId === beta.id)
    ).toBe(false);
    expect(
      view.sessions.some((session) => session.agentId === alpha.id && session.depth === 1)
    ).toBe(true);
  });

  it("bounds fan-out by maxChildren", async () => {
    const { view } = await runScripted(
      (delegateTool) => [
        {
          toolCalls: [
            {
              id: "call-alpha-1",
              name: delegateTool,
              arguments: JSON.stringify({
                agent: alpha.id,
                prompt: "First delegation.",
              }),
            },
          ],
          finishReason: "tool-calls",
          usage: { inputTokens: 10, outputTokens: 5 },
        },
        {
          text: "ALPHA_CHILD_CAP_REPLY",
          finishReason: "stop",
          usage: { inputTokens: 8, outputTokens: 4 },
        },
        {
          toolCalls: [
            {
              id: "call-alpha-2",
              name: delegateTool,
              arguments: JSON.stringify({
                agent: alpha.id,
                prompt: "Second delegation exceeds the child cap.",
              }),
            },
          ],
          finishReason: "tool-calls",
          usage: { inputTokens: 10, outputTokens: 5 },
        },
        {
          text: "ROOT_CHILD_CAP_FINAL",
          finishReason: "stop",
          usage: { inputTokens: 9, outputTokens: 4 },
        },
      ],
      {
        rootAgentId: root.id,
        prompt: "Delegate to alpha twice.",
        wait: true,
        budget: {
          maxDepth: 1,
          maxChildren: 1,
          maxSteps: 4,
          maxTokens: 24000,
          maxOutputTokensPerCall: 512,
        },
      }
    );

    expect(view.status).toBe("done");
    expect(view.budgetExceeded).toBe(true);
    expect(view.sessions).toHaveLength(2);

    const rootEvents = await readEvents(view.rootSessionId);
    const failedResults = rootEvents.filter(
      (event) =>
        event.type === "tool/result" &&
        (event.payload?.result?.isError === true ||
          event.payload?.isError === true)
    );
    expect(failedResults.length).toBeGreaterThanOrEqual(1);
    const failureText = JSON.stringify(failedResults.map((event) => event.payload));
    expect(failureText.toLowerCase()).toContain("child limit");
  });

  it("two children work at the same time", async () => {
    const seen: string[] = [];
    let release!: () => void;
    const together = new Promise<void>((resolve) => {
      release = resolve;
    });
    let waiting = 0;
    const dispose = bus.register(
      "agent/request",
      "waterfall",
      async (
        llmRequest: LlmRequest,
        next: (value?: LlmRequest) => Promise<LlmRequest>
      ) => {
        const persona = requestPersona(llmRequest);
        if (persona === "alpha" || persona === "beta") {
          seen.push(persona);
          waiting += 1;
          if (waiting === 2) release();
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(
              () =>
                reject(
                  new Error(
                    "the second child did not start while the first waited"
                  )
                ),
              3000
            );
            void together.then(() => {
              clearTimeout(timer);
              resolve();
            });
          });
        }
        return next();
      }
    );
    try {
      const { view } = await runScripted(
        (delegateTool) => [
          {
            toolCalls: [
              {
                id: "call-alpha-together",
                name: delegateTool,
                arguments: JSON.stringify({
                  agent: alpha.id,
                  prompt: "alpha work",
                }),
              },
              {
                id: "call-beta-together",
                name: delegateTool,
                arguments: JSON.stringify({
                  agent: beta.id,
                  prompt: "beta work",
                }),
              },
            ],
            finishReason: "tool-calls",
          },
          { text: "ALPHA_TOGETHER_REPLY", finishReason: "stop" },
          { text: "BETA_TOGETHER_REPLY", finishReason: "stop" },
          { text: "ROOT_TOGETHER_FINAL", finishReason: "stop" },
        ],
        {
          rootAgentId: root.id,
          prompt: "Delegate to both children at once.",
          wait: true,
          budget: {
            maxDepth: 1,
            maxChildren: 4,
            maxSteps: 4,
            maxTokens: 24000,
            maxOutputTokensPerCall: 512,
          },
        }
      );
      expect(view.status).toBe("done");
      expect(seen.sort()).toEqual(["alpha", "beta"]);
      expect(view.sessions).toHaveLength(3);
    } finally {
      dispose();
    }
  });

  it("the parent makes one model call after both ended", async () => {
    const rootRequests: LlmRequest[] = [];
    const dispose = bus.register(
      "agent/request",
      "waterfall",
      (
        llmRequest: LlmRequest,
        next: (value?: LlmRequest) => Promise<LlmRequest>
      ) => {
        if (requestPersona(llmRequest) === "root") rootRequests.push(llmRequest);
        return next();
      }
    );
    try {
      const { view } = await runScripted(
        (delegateTool) => [
          {
            toolCalls: [
              {
                id: "call-alpha-after",
                name: delegateTool,
                arguments: JSON.stringify({
                  agent: alpha.id,
                  prompt: "alpha work",
                }),
              },
              {
                id: "call-beta-after",
                name: delegateTool,
                arguments: JSON.stringify({
                  agent: beta.id,
                  prompt: "beta work",
                }),
              },
            ],
            finishReason: "tool-calls",
          },
          { text: "ALPHA_AFTER_REPLY", finishReason: "stop" },
          { text: "BETA_AFTER_REPLY", finishReason: "stop" },
          { text: "ROOT_AFTER_FINAL", finishReason: "stop" },
        ],
        {
          rootAgentId: root.id,
          prompt: "Delegate to both, then answer once.",
          wait: true,
          budget: {
            maxDepth: 1,
            maxChildren: 4,
            maxSteps: 4,
            maxTokens: 24000,
            maxOutputTokensPerCall: 512,
          },
        }
      );
      expect(view.status).toBe("done");
      expect(rootRequests).toHaveLength(2);
      const second = JSON.stringify(rootRequests[1].messages ?? []);
      expect(second).toContain("ALPHA_AFTER_REPLY");
      expect(second).toContain("BETA_AFTER_REPLY");
    } finally {
      dispose();
    }
  });

  it("the last place is given to one of two calls at once", async () => {
    const { view } = await runScripted(
      (delegateTool) => [
        {
          toolCalls: [
            {
              id: "call-alpha-slot-one",
              name: delegateTool,
              arguments: JSON.stringify({
                agent: alpha.id,
                prompt: "alpha slot one",
              }),
            },
            {
              id: "call-alpha-slot-two",
              name: delegateTool,
              arguments: JSON.stringify({
                agent: alpha.id,
                prompt: "alpha slot two",
              }),
            },
          ],
          finishReason: "tool-calls",
        },
        { text: "ALPHA_SLOT_REPLY", finishReason: "stop" },
        { text: "ROOT_SLOT_FINAL", finishReason: "stop" },
      ],
      {
        rootAgentId: root.id,
        prompt: "One child slot only.",
        wait: true,
        budget: {
          maxDepth: 1,
          maxChildren: 1,
          maxSteps: 4,
          maxTokens: 24000,
          maxOutputTokensPerCall: 512,
        },
      }
    );
    expect(view.status).toBe("done");
    expect(view.budgetExceeded).toBe(true);
    expect(view.sessions.filter((session) => session.depth === 1)).toHaveLength(1);
    const rootEvents = await readEvents(view.rootSessionId);
    const failures = rootEvents.filter(
      (event) =>
        event.type === "tool/result" &&
        (event.payload?.result?.isError === true ||
          event.payload?.isError === true)
    );
    expect(failures.length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(failures.map((event) => event.payload)).toLowerCase()).toContain(
      "child limit"
    );
  });

  it("respects maxSteps and does not run an extra LLM step", async () => {
    const { view } = await runScripted(
      (delegateTool) => [
        {
          toolCalls: [
            {
              id: "call-alpha-maxsteps",
              name: delegateTool,
              arguments: JSON.stringify({
                agent: alpha.id,
                prompt: "Single step delegation.",
              }),
            },
          ],
          finishReason: "tool-calls",
          usage: { inputTokens: 10, outputTokens: 5 },
        },
        {
          text: "ALPHA_MAXSTEPS_REPLY",
          finishReason: "stop",
          usage: { inputTokens: 8, outputTokens: 4 },
        },
      ],
      {
        rootAgentId: root.id,
        prompt: "Delegate to alpha with a single step.",
        wait: true,
        budget: {
          maxDepth: 1,
          maxChildren: 2,
          maxSteps: 1,
          maxTokens: 24000,
          maxOutputTokensPerCall: 512,
        },
      }
    );

    expect(view.status).toBe("done");
    expect(view.budget.maxSteps).toBe(1);
    expect(view.sessions).toHaveLength(2);

    const rootEvents = await readEvents(view.rootSessionId);
    expect(
      rootEvents.filter((event) => event.type === "step/start").length
    ).toBe(1);
    const turnEnds = rootEvents.filter((event) => event.type === "turn/end");
    expect(turnEnds).toHaveLength(1);
    expect(turnEnds[0].payload?.steps).toBe(1);
    // The only root step is the tool-call step; the queued "final" reply is
    // never requested because maxSteps is 1.
    const rootAssistant = rootEvents
      .filter((event) => event.type === "assistant/message")
      .map((event) => assistantText(event.payload))
      .join("\n")
      .trim();
    expect(rootAssistant.length).toBe(0);
  });
});
