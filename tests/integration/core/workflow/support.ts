import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, Repository, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { Injectables } from "@decaf-ts/injectable-decorators";
import "../../../../src/backend/core/workflow/WorkflowService";
import "../../../../src/backend/core/studio/AgentProfileService";
import "../../../../src/backend/core/cost/CostService";
import type { WorkflowService } from "../../../../src/backend/core/workflow/WorkflowService";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import type { CostService } from "../../../../src/backend/core/cost/CostService";
import { vi } from "vitest";
import type { Mock } from "vitest";

const SERVICE_KEYS = [
  "harness-workflows",
  "harness-agent-profiles",
  "harness-cost",
];

const TABLE_PREFIXES = [
  "harness_workflows",
  "harness_workflow_versions",
  "harness_workflow_runs",
  "harness_workflow_run_events",
  "harness_agent_profiles",
  "harness_agent_profile_versions",
  "harness_cost_rows",
];

interface RegistryCache {
  cache: Record<symbol, { instance?: unknown }>;
}

function registryCache(): RegistryCache["cache"] {
  return (Injectables.getRegistry() as unknown as RegistryCache).cache;
}

export function resetStudioWorkflowSingletons(): void {
  const cache = registryCache();
  for (const key of SERVICE_KEYS) {
    const entry = cache[Symbol.for(key)];
    if (entry) entry.instance = undefined;
  }
  const repositories = (Repository as unknown as {
    _cache: Record<string, unknown>;
  })._cache;
  for (const key of Object.keys(repositories ?? {})) {
    if (TABLE_PREFIXES.some((prefix) => key.startsWith(prefix))) {
      delete repositories[key];
    }
  }
}

export interface StudioWorkflowUnit {
  alias: string;
  workflows: WorkflowService;
  agents: AgentProfileService;
  cost: CostService;
  dispose(): Promise<void>;
}

/**
 * Boots the real workflow, Studio agent, and cost services on a fresh RAM
 * adapter. No server bootstrap or network is involved; the services resolve
 * through the same decaf injectable registry the Nest module uses.
 */
export async function bootStudioWorkflowUnit(
  prefix: string
): Promise<StudioWorkflowUnit> {
  const alias = `${prefix}-${randomUUID()}`;
  const adapter = new RamAdapter({ user: "harness" }, alias);
  await adapter.initialize();
  Adapter.setCurrent(alias);
  resetStudioWorkflowSingletons();

  const workflows = Service.get<WorkflowService>("harness-workflows");
  const agents = Service.get<AgentProfileService>("harness-agent-profiles");
  const cost = Service.get<CostService>("harness-cost");

  return {
    alias,
    workflows,
    agents,
    cost,
    async dispose(): Promise<void> {
      Adapter.unregister(alias);
      resetStudioWorkflowSingletons();
    },
  };
}

export const NOW = 1700000000000;

export function mixedWorkflowDocument() {
  return {
    nodes: [
      { id: "trigger", kind: "trigger" as const, label: "Trigger" },
      {
        id: "llm",
        kind: "llm" as const,
        prompt: "Summarise {{input}}",
        provider: "deepseek",
        model: "deepseek-chat",
      },
      {
        id: "human",
        kind: "human" as const,
        options: ["approve", "reject"],
      },
      {
        id: "command",
        kind: "command" as const,
        command: "echo",
        message: "ran {{last}}",
      },
      {
        id: "notify",
        kind: "notify" as const,
        message: "done: {{last}}",
      },
    ],
    edges: [
      { from: "trigger", to: "llm" },
      { from: "llm", to: "human" },
      { from: "human", to: "command" },
      { from: "command", to: "notify" },
    ],
    entry: "trigger",
  };
}

export function cannedWorkflowDocument() {
  return {
    nodes: [
      { id: "trigger", kind: "trigger" as const },
      {
        id: "llm",
        kind: "llm" as const,
        response: "canned {{input}}",
        provider: "deepseek",
        model: "deepseek-chat",
      },
      { id: "human", kind: "human" as const, options: ["approve", "reject"] },
      { id: "notify", kind: "notify" as const, message: "{{last}}" },
    ],
    edges: [
      { from: "trigger", to: "llm" },
      { from: "llm", to: "human" },
      { from: "human", to: "notify" },
    ],
    entry: "trigger",
  };
}

export function stubLlm(text = "llm-output") {
  return {
    provider: "deepseek",
    modelName: "deepseek-chat",
    stream: vi.fn(async (_request: unknown, onChunk: any) => {
      onChunk({ type: "text-delta", text });
      return {
        message: { id: "m", role: "assistant", content: text },
        usage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 },
        finishReason: "stop",
        logprobs: [],
      };
    }),
  };
}

export function stubCost(): {
  record: Mock;
} {
  return {
    record: vi.fn((input: any) => ({
      totalCost: 0.25,
      inputCost: 0.1,
      outputCost: 0.15,
      currency: "USD",
      inputTokens: input.usage?.inputTokens ?? 0,
      outputTokens: input.usage?.outputTokens ?? 0,
      priceKnown: true,
    })),
  };
}
