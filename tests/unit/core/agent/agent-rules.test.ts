import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { AgentLoopService, type LlmServiceLike } from "../../../../src/backend/core/agent/AgentLoopService";
import { AgentRulesService } from "../../../../src/backend/core/agent/AgentRulesService";

void AgentRulesService;
import {
  AGENT_RULES_SECTION_NAME,
  AGENT_RULES_SECTION_ORDER,
  agentRulesSectionText,
} from "../../../../src/backend/core/agent/agentRulesSection";
import { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import type { LlmRequest } from "../../../../src/backend/core/llm/LlmService";
import { Tool, type ToolOutput } from "../../../../src/backend/core/tools/Tool";
import {
  AGENT_ASK_USER_RULE_ID,
  AGENT_ASK_USER_RULE_TEXT,
  resolveAgentRules,
  type AgentRuleChoice,
  type AgentRuleSnapshot,
} from "../../../../src/shared/agents";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

class PingTool extends Tool {
  override readonly name = "ping";
  override readonly description = "Returns pong";
  override readonly parameters = { type: "object", properties: {}, additionalProperties: false };
  override async execute(): Promise<ToolOutput> {
    return { content: "pong" };
  }
}

const RULES: AgentRuleSnapshot[] = [
  { id: AGENT_ASK_USER_RULE_ID, name: "Ask", text: AGENT_ASK_USER_RULE_TEXT, on: true, global: true, builtin: true },
  { id: "g1", name: "Global one", text: "Global rule one.", on: true, global: true },
  { id: "n1", name: "Named one", text: "Named rule one.", on: true, global: false },
  { id: "off", name: "Off", text: "Off rule.", on: false, global: true },
  { id: "g2", name: "Global two", text: "Global rule two.", on: true, global: true },
];

describe("resolveAgentRules", () => {
  it("gives every on Global rule to a conversation with no agent, built-in first", () => {
    expect(resolveAgentRules(RULES)).toEqual([
      AGENT_ASK_USER_RULE_TEXT,
      "Global rule one.",
      "Global rule two.",
    ]);
  });

  it("leaves out the built-in rule while the question tool is not offered", () => {
    const texts = resolveAgentRules(RULES, undefined, { askUserOffered: false });
    expect(texts).toEqual(["Global rule one.", "Global rule two."]);
    expect(texts.join("\n")).not.toContain(AGENT_ASK_USER_RULE_TEXT);
  });

  it("lets an agent refuse a Global rule and take a rule that is not Global", () => {
    const choice: AgentRuleChoice = { declined: [AGENT_ASK_USER_RULE_ID, "g2"], selected: ["n1"] };
    expect(resolveAgentRules(RULES, choice)).toEqual(["Global rule one.", "Named rule one."]);
  });

  it("never includes an off rule, also when an agent selected it, and ignores an id of a deleted rule", () => {
    const choice: AgentRuleChoice = { declined: [], selected: ["off", "deleted-id"] };
    expect(resolveAgentRules(RULES, choice)).toEqual([
      AGENT_ASK_USER_RULE_TEXT,
      "Global rule one.",
      "Global rule two.",
    ]);
  });

  it("never repeats the same text in one prompt", () => {
    const rules: AgentRuleSnapshot[] = [
      { id: "a", text: "Same text.", on: true, global: true },
      { id: "b", text: "Same text.", on: true, global: true },
    ];
    expect(resolveAgentRules(rules)).toEqual(["Same text."]);
  });
});

describe("agent rules prompt section", () => {
  let bus: EventBus;
  let sessions: SessionLogService;
  let prompts: SystemPromptService;
  let tools: ToolRegistry;
  let loop: AgentLoopService;
  let rules: AgentRulesService;
  let alias: string;
  let sessionId: string;
  let seen: LlmRequest[];
  const cleanups: Array<() => void> = [];

  const bootMock = async (responses: Array<Record<string, any>>): Promise<MockLlmService> => {
    const mock = new MockLlmService();
    await mock.boot({ provider: "mock", baseUrl: "mock://llm", model: "mock-model", responses: responses as any });
    return mock;
  };

  const recorder = (client: LlmServiceLike): LlmServiceLike => ({
    stream: (request, onChunk, ...args) => {
      seen.push(request);
      return client.stream(request, onChunk, ...args);
    },
  });

  const run = (mock: LlmServiceLike, extra: Record<string, any> = {}) =>
    loop.runTurn(sessionId, "hello", { llm: mock, model: "mock-model", wrapClient: recorder, ...extra });

  const systemOf = (request: LlmRequest): string =>
    request.messages
      .filter((message) => message.role === "system")
      .map((message) => (typeof message.content === "string" ? message.content : ""))
      .at(-1) ?? "";

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    alias = `agent-rules-${randomUUID()}`;
    const adapter = new RamAdapter({ user: "harness" }, alias);
    await adapter.initialize();
    Adapter.setCurrent(alias);
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
    prompts = new SystemPromptService();
    tools = new ToolRegistry();
    tools.configure({ guardMode: "auto", workspaceRoot: process.cwd(), approvalHandler: undefined, maxConcurrent: 1 });
    cleanups.push(tools.register(new PingTool()));
    cleanups.push(prompts.tools(() => ({ schemas: tools.list() })));
    rules = Service.get<AgentRulesService>("harness-agent-rules");
    rules.configure(RULES);
    cleanups.push(
      prompts.section({ name: AGENT_RULES_SECTION_NAME, order: AGENT_RULES_SECTION_ORDER, text: agentRulesSectionText })
    );
    loop = new AgentLoopService();
    const session = await sessions.createSession({ title: "rules", model: "mock-model" });
    sessionId = session.sessionId;
    seen = [];
  });

  afterEach(async () => {
    while (cleanups.length) cleanups.pop()?.();
    bus.clear();
    Adapter.unregister(alias);
  });

  it("puts the on Global rules, built-in included, in the prompt of an ordinary conversation", async () => {
    // A turn with no tool filter: the question tool is offered, as today.
    const mock = await bootMock([{ text: "Ok.", finishReason: "stop", usage: { inputTokens: 1, outputTokens: 1 } }]);
    await run(mock);
    const system = systemOf(seen[0]);
    expect(system).toContain(AGENT_ASK_USER_RULE_TEXT);
    expect(system).toContain("Global rule one.");
    expect(system).toContain("Global rule two.");
    expect(system).not.toContain("Named rule one.");
    expect(system).not.toContain("Off rule.");
  });

  it("leaves the built-in rule out when the question tool is not offered", async () => {
    const mock = await bootMock([{ text: "Ok.", finishReason: "stop", usage: { inputTokens: 1, outputTokens: 1 } }]);
    await run(mock, { toolNames: ["ping"] });
    const system = systemOf(seen[0]);
    expect(system).not.toContain(AGENT_ASK_USER_RULE_TEXT);
    expect(system).toContain("Global rule one.");
  });

  it("holds a change of the rules from the next message of an open conversation", async () => {
    const mock = await bootMock([
      { text: "First.", finishReason: "stop", usage: { inputTokens: 1, outputTokens: 1 } },
      { text: "Second.", finishReason: "stop", usage: { inputTokens: 1, outputTokens: 1 } },
    ]);
    await run(mock, { toolNames: ["ping"] });
    expect(systemOf(seen[0])).toContain("Global rule one.");
    rules.configure(RULES.map((rule) => (rule.id === "g1" ? { ...rule, text: "Global rule one, changed." } : rule)));
    await run(mock, { toolNames: ["ping"] });
    expect(systemOf(seen[1])).toContain("Global rule one, changed.");
  });
});

describe("agent rules in a conversation with an agent", () => {
  it("uses the choice of the agent, ignores a deleted id and keeps the question rule only while ask_user is offered", async () => {
    const { bootStudioWorkflowUnit } = await import("../../../integration/core/workflow/support");
    const unit = await bootStudioWorkflowUnit("agent-rules-loop");
    const bus = new EventBus();
    bus.clear();
    const alias = unit.alias;
    const sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
    const prompts = new SystemPromptService();
    const tools = new ToolRegistry();
    tools.configure({ approvalMode: undefined, approvalHandler: undefined, guardMode: "auto", workspaceRoot: process.cwd(), maxConcurrent: 1 } as never);
    tools.register(new PingTool());
    tools.register(new (class AskStub extends Tool {
      override readonly name = "ask_user";
      override readonly description = "ask";
      override readonly parameters = { type: "object", properties: {}, additionalProperties: false };
      override async execute(): Promise<ToolOutput> {
        return { content: "ok" };
      }
    })());
    prompts.tools(() => ({ schemas: tools.list() }));
    const rules = Service.get<AgentRulesService>("harness-agent-rules");
    rules.configure(RULES);
    prompts.section({ name: AGENT_RULES_SECTION_NAME, order: AGENT_RULES_SECTION_ORDER, text: agentRulesSectionText });
    const profile = await unit.agents.create({
      name: "Named",
      persona: "You review.",
      toolsMode: "all",
      tools: [],
      rules: { declined: ["g1"], selected: ["n1", "deleted"] },
    });
    const session = await sessions.createSession({ title: "agent", model: "mock-model", agentProfileId: profile.id });
    const loop = new AgentLoopService();
    const seen: LlmRequest[] = [];
    const mock = new MockLlmService();
    await mock.boot({
      provider: "mock",
      baseUrl: "mock://llm",
      model: "mock-model",
      responses: [{ text: "Done.", finishReason: "stop", usage: { inputTokens: 1, outputTokens: 1 } }] as never,
    });
    const recorder = (client: LlmServiceLike): LlmServiceLike => ({
      stream: (request, onChunk, ...args) => {
        seen.push(request);
        return client.stream(request, onChunk, ...args);
      },
    });
    await loop.runTurn(session.sessionId, "hello", { llm: mock, model: "mock-model", wrapClient: recorder });
    const system =
      seen[0].messages
        .filter((message) => message.role === "system")
        .map((message) => (typeof message.content === "string" ? message.content : ""))
        .at(-1) ?? "";
    expect(system).toContain("You review.");
    expect(system).toContain("Named rule one.");
    expect(system).not.toContain("Global rule one.");
    expect(system).not.toContain("Off rule.");
    expect(system).toContain(AGENT_ASK_USER_RULE_TEXT);
    await unit.dispose();
  });
});
