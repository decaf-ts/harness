import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import {
  AgentLoopService,
  type LlmServiceLike,
} from "../../../../src/backend/core/agent/AgentLoopService";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { SubagentService } from "../../../../src/backend/core/subagent/SubagentService";
import type { LlmChunkHandler } from "../../../../src/backend/core/llm/types";
import type { LlmRequest, LlmResponse } from "../../../../src/backend/core/llm/interfaces";

/**
 * Booted subagent seam graph shared by the unit and restart integration suites.
 * Every field is the real service singletons the production bundle wires, so
 * the tests exercise the durable session log rather than a stubbed seam.
 */
export interface SubagentTestGraph {
  bus: EventBus;
  sessions: SessionLogService;
  prompts: SystemPromptService;
  tools: ToolRegistry;
  selector: LlmSelector;
  agents: AgentLoopService;
  subagents: SubagentService;
  llm: LlmServiceLike;
  alias: string;
  dispose: () => void;
}

export interface BootSubagentGraphOptions {
  llm: LlmServiceLike;
  adapter?: "ram" | "fs";
  root?: string;
  alias?: string;
  maxDepth?: number;
}

/**
 * Boots the session log, prompt, tool, agent-loop and subagent services in the
 * same order the built-in bundle does. The service decorators register the
 * singletons, so property injection resolves the same instances used here.
 */
export async function bootSubagentGraph(
  options: BootSubagentGraphOptions
): Promise<SubagentTestGraph> {
  const alias = options.alias ?? `harness-subagent-${randomUUID()}`;
  const bus = new EventBus();
  bus.clear();

  const sessions = new SessionLogService();
  if (options.adapter === "fs") {
    if (!options.root) {
      throw new Error("An fs subagent graph requires a root directory");
    }
    await sessions.initialize({ adapter: "fs", root: options.root, alias });
  } else {
    await sessions.initialize({ adapter: "ram", alias });
  }

  const prompts = new SystemPromptService();
  const tools = new ToolRegistry();
  tools.configure({
    guardMode: "auto",
    workspaceRoot: process.cwd(),
    maxConcurrent: 1,
  });
  const selector = new LlmSelector();
  const agents = new AgentLoopService();
  const subagents = new SubagentService();
  const dispose = subagents.initialize({
    sessions,
    agents,
    llm: options.llm,
    ...(options.maxDepth === undefined ? {} : { maxDepth: options.maxDepth }),
  });

  return {
    bus,
    sessions,
    prompts,
    tools,
    selector,
    agents,
    subagents,
    llm: options.llm,
    alias,
    dispose,
  };
}

/** Releases event registrations and the graph's adapter alias. */
export function teardownSubagentGraph(graph: SubagentTestGraph): void {
  graph.dispose();
  graph.bus.clear();
  Adapter.unregister(graph.alias);
}

/**
 * Minimal streaming LLM double: emits one text delta and a stop finish chunk,
 * then returns a well-formed assistant response. It records every request so a
 * test can inspect the transcript handed to the provider.
 */
export class FakeSubagentLlm implements LlmServiceLike {
  readonly modelName = "mock-model";
  readonly requests: LlmRequest[] = [];

  constructor(private readonly reply: string = "subagent reply") {}

  async stream(
    request: LlmRequest,
    onChunk: LlmChunkHandler
  ): Promise<LlmResponse> {
    this.requests.push(request);
    await onChunk({ type: "text-delta", text: this.reply });
    await onChunk({ type: "finish", reason: "stop" });
    return {
      message: {
        id: `assistant-${randomUUID()}`,
        role: "assistant",
        content: this.reply,
      },
      usage: { inputTokens: 4, outputTokens: 2, totalTokens: 6 },
      finishReason: "stop",
      logprobs: [],
    };
  }
}

/**
 * LLM double that only settles when the request signal aborts. It exposes a
 * `started` gate so a cancellation test can wait until the provider stream is
 * genuinely in flight before aborting it; the abort is surfaced as a rejection,
 * which the agent loop converts into a cancelled turn.
 */
export class AbortAwareLlm implements LlmServiceLike {
  readonly modelName = "mock-model";
  readonly started: Promise<void>;
  private resumeStarted!: () => void;

  constructor() {
    this.started = new Promise<void>((resolve) => {
      this.resumeStarted = resolve;
    });
  }

  stream(request: LlmRequest): Promise<LlmResponse> {
    this.resumeStarted();
    const signal = request.signal;
    if (!signal) {
      return Promise.reject(
        new Error("AbortAwareLlm requires the request signal")
      );
    }
    if (signal.aborted) {
      return Promise.reject(new Error("aborted"));
    }
    return new Promise<LlmResponse>((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("aborted")), {
        once: true,
      });
    });
  }
}

/** Awaits `predicate()` until it passes or the timeout elapses. */
export async function waitUntil(
  predicate: () => boolean,
  timeoutMs = 4000,
  intervalMs = 10
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) {
      throw new Error(`waitUntil timed out after ${timeoutMs}ms`);
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

/**
 * Awaits a promise expected to reject and returns the rejection value so a
 * caller can assert on its type and code.
 */
export async function captureRejection(
  promise: Promise<unknown>
): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error("Expected the promise to reject, but it resolved");
    },
    (error: unknown) => error
  );
}
