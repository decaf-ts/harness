import "reflect-metadata";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { buildOpenAiRequestBody } from "../../../../src/backend/core/llm/messages";
import { type LlmRequest, type LlmServiceConfig } from "../../../../src/backend/core/llm/interfaces";
import {
  WORKFLOW_REASONING_EFFORT_EVENT,
  WorkflowReasoningService,
} from "../../../../plugins/workflow/src/backend/services/WorkflowReasoningService";
import * as subagentModule from "../../../../plugins/workflow/src/backend/services/WorkflowSubagentService";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const deepseekConfig: LlmServiceConfig = {
  provider: "deepseek",
  baseUrl: "https://api.deepseek.invalid",
  model: "deepseek-chat",
};

const payloadFor = (sessionId: string, request: LlmRequest) => ({
  sessionId,
  request,
});

describe("WorkflowReasoningService per-turn reasoning effort", () => {
  let bus: EventBus;
  let reasoning: WorkflowReasoningService;
  let dispose: (() => void) | undefined;

  beforeEach(() => {
    bus = new EventBus();
    bus.clear();
    reasoning = new WorkflowReasoningService();
    (reasoning as unknown as { bus: EventBus }).bus = bus;
    // The service is a decaf singleton; clear the cached install disposer so a
    // fresh EventBus gets a real waterfall registration in every test.
    (reasoning as unknown as { disposer?: () => void }).disposer = undefined;
    (reasoning as unknown as { efforts: Map<string, string> }).efforts.clear();
    dispose = reasoning.install();
  });

  afterEach(() => {
    dispose?.();
    dispose = undefined;
    bus.clear();
  });

  it("rewrites the pre-step request and the DeepSeek body carries reasoning_effort", async () => {
    reasoning.set("child-high", "high");

    const original: LlmRequest = {
      model: "deepseek-chat",
      messages: [],
      reasoning: { enabled: true },
    };
    const payload = payloadFor("child-high", original);
    const effective = (await bus.dispatch(
      WORKFLOW_REASONING_EFFORT_EVENT,
      payload
    )) as { request: LlmRequest };

    expect(effective.request.reasoning).toEqual({
      enabled: true,
      effort: "high",
    });
    expect(original.reasoning).toEqual({ enabled: true });

    const body = buildOpenAiRequestBody(deepseekConfig, effective.request);
    expect(body.reasoning_effort).toBe("high");
  });

  it("keeps efforts isolated per session, clears a finished session and never leaks", async () => {
    reasoning.set("session-a", "high");
    reasoning.set("session-b", "low");

    const a = (await bus.dispatch(
      WORKFLOW_REASONING_EFFORT_EVENT,
      payloadFor("session-a", { messages: [] })
    )) as { request: LlmRequest };
    const b = (await bus.dispatch(
      WORKFLOW_REASONING_EFFORT_EVENT,
      payloadFor("session-b", { messages: [] })
    )) as { request: LlmRequest };
    expect(a.request.reasoning?.effort).toBe("high");
    expect(b.request.reasoning?.effort).toBe("low");
    expect(buildOpenAiRequestBody(deepseekConfig, a.request).reasoning_effort).toBe(
      "high"
    );
    expect(buildOpenAiRequestBody(deepseekConfig, b.request).reasoning_effort).toBe(
      "low"
    );

    reasoning.clear("session-a");
    const cleared = (await bus.dispatch(
      WORKFLOW_REASONING_EFFORT_EVENT,
      payloadFor("session-a", { messages: [] })
    )) as { request: LlmRequest };
    expect(cleared.request.reasoning).toBeUndefined();
    expect(reasoning.reasoningFor("session-a")).toBeUndefined();
    expect(reasoning.reasoningFor("session-b")).toBe("low");
  });

  it("normalizes blank efforts away and ignores requests without a payload", async () => {
    reasoning.set("blank", "   ");
    expect(reasoning.reasoningFor("blank")).toBeUndefined();

    reasoning.set("unknown", "max");
    const noRequest = (await bus.dispatch(
      WORKFLOW_REASONING_EFFORT_EVENT,
      { sessionId: "unknown" }
    )) as { sessionId: string; request?: LlmRequest };
    expect(noRequest.request).toBeUndefined();

    const noSession = await bus.dispatch(WORKFLOW_REASONING_EFFORT_EVENT, {
      request: { messages: [] },
    });
    expect(noSession).toEqual({ request: { messages: [] } });
  });

  it("omits reasoning_effort for providers that do not support it and for off", async () => {
    const request: LlmRequest = { messages: [], reasoning: { effort: "high" } };
    expect(
      buildOpenAiRequestBody(
        { ...deepseekConfig, provider: "mock" },
        request
      ).reasoning_effort
    ).toBeUndefined();
    expect(
      buildOpenAiRequestBody(deepseekConfig, {
        messages: [],
        reasoning: { effort: "off" },
      }).reasoning_effort
    ).toBeUndefined();
  });
});

class RecordingSessions {
  readonly createCalls: Array<Record<string, any>> = [];
  readonly appendCalls: Array<Record<string, any>> = [];

  async createSession(input: Record<string, any>): Promise<Record<string, any>> {
    this.createCalls.push(input);
    return { ...input };
  }

  async append(
    sessionId: string,
    type: string,
    payload: Record<string, any>
  ): Promise<Record<string, any>> {
    this.appendCalls.push({ sessionId, type, payload });
    return { sessionId, type, payload };
  }
}

describe("WorkflowSubagentService reasoning-effort lifecycle", () => {
  let bus: EventBus;
  let reasoning: WorkflowReasoningService;
  let sessions: RecordingSessions;
  let subagents: subagentModule.WorkflowSubagentService;
  let dispose: (() => void) | undefined;
  let observedEffort: string | undefined;
  let observedBodyEffort: unknown;

  beforeEach(() => {
    bus = new EventBus();
    bus.clear();
    reasoning = new WorkflowReasoningService();
    (reasoning as unknown as { bus: EventBus }).bus = bus;
    // The service is a decaf singleton; clear the cached install disposer so a
    // fresh EventBus gets a real waterfall registration in every test.
    (reasoning as unknown as { disposer?: () => void }).disposer = undefined;
    (reasoning as unknown as { efforts: Map<string, string> }).efforts.clear();
    dispose = reasoning.install();
    sessions = new RecordingSessions();

    const { WorkflowSubagentService } = subagentModule;

    const llm = {
      provider: "deepseek",
      modelName: "deepseek-chat",
      async ensureReady(): Promise<void> {
        return undefined;
      },
    };
    const readonly = {
      isReadonly: () => false,
      markReadonly: () => undefined,
      restrictedToolNames: () => [] as string[],
    };
    const agents = {
      runTurn: async (
        childSessionId: string,
        _prompt: string,
        options: { model: { provider: string; model: string } }
      ) => {
        observedEffort = reasoning.reasoningFor(childSessionId);
        const effective = (await bus.dispatch(
          WORKFLOW_REASONING_EFFORT_EVENT,
          {
            sessionId: childSessionId,
            request: {
              model: options.model.model,
              messages: [],
            },
          }
        )) as { request: LlmRequest };
        observedBodyEffort = buildOpenAiRequestBody(
          deepseekConfig,
          effective.request
        ).reasoning_effort;
        return {
          response: { message: { role: "assistant", content: "child done" } },
          finishReason: "stop",
          steps: 1,
          cancelled: false,
        };
      },
    };

    subagents = new WorkflowSubagentService();
    const injected = subagents as unknown as Record<string, unknown>;
    injected.sessions = sessions;
    injected.agents = agents;
    injected.llm = llm;
    injected.readonly = readonly;
    injected.reasoning = reasoning;
  });

  afterEach(() => {
    dispose?.();
    dispose = undefined;
    bus.clear();
  });

  it("records the effort before runTurn, emits it on the provider body, and clears it after", async () => {
    const result = await subagents.delegate("parent-session", {
      description: "reasoned child",
      prompt: "do the reasoned work",
      provider: "deepseek",
      model: "deepseek-chat",
      reasoningEffort: "high",
    });

    expect(result.reasoningEffort).toBe("high");
    expect(observedEffort).toBe("high");
    expect(observedBodyEffort).toBe("high");
    expect(sessions.createCalls).toHaveLength(1);
    expect(reasoning.reasoningFor(result.childSessionId)).toBeUndefined();

    const start = sessions.appendCalls.find(
      (call) => call.type === "workflow/subagent/start"
    );
    expect(start?.payload.reasoningEffort).toBe("high");
  });

  it("clears the effort when the child turn fails", async () => {
    const agents = (subagents as unknown as { agents: { runTurn: unknown } })
      .agents;
    agents.runTurn = async () => {
      throw new Error("child exploded");
    };

    await expect(
      subagents.delegate("parent-session", {
        description: "failing child",
        prompt: "fail",
        provider: "deepseek",
        model: "deepseek-chat",
        reasoningEffort: "low",
      })
    ).rejects.toThrow(/child exploded/);

    const childId = sessions.createCalls[0].sessionId as string;
    expect(reasoning.reasoningFor(childId)).toBeUndefined();
  });
});
