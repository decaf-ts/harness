import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  BaseLlmService,
  MockLlmClient,
  resolveLlmConfig,
  type LlmChunkHandler,
  type LlmClient,
  type LlmClientStreamOptions,
  type LlmOfflineResponse,
  type LlmRequest,
  type LlmResponse,
  type LlmServiceConfig,
} from "../../../../src/backend/core/llm/LlmService";
import { LlmServiceError } from "../../../../src/shared/errors";
import type { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import type { AgentLoopService } from "../../../../src/backend/core/agent/AgentLoopService";
import type { EventBus } from "../../../../src/backend/core/events/EventBus";
import type { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import type { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import type { AgenticRunService } from "../../../../src/backend/core/agentic/AgenticRunService";
import type { WorkflowService } from "../../../../src/backend/core/workflow/WorkflowService";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import type { PermissionPresetService } from "../../../../src/backend/core/interaction/PermissionPresetService";
import type { SkillRegistryService, SkillProvider } from "../../../../src/backend/core/skills/SkillRegistryService";
import {
  Tool,
  type ToolExecutionContext,
  type ToolOutput,
} from "../../../../src/backend/core/tools/Tool";
import type { LlmMessage, SessionEvent } from "../../../../src/shared/session/models";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";
import {
  bootHarness,
  postJson,
  request,
  resetHarnessProcessState,
  serverUrl,
} from "../../server/server-support";
import { removeDir, waitFor } from "../../../unit/core/tools/support";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-agent-callers-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-agent-callers-home-"));
const APPROVAL_TOKEN = "callers-approval-token";
const APPROVAL_HEADERS = { "x-harness-approval-token": APPROVAL_TOKEN };
const ENV_KEYS = [
  "HARNESS__HOME",
  "HARNESS__LLM__PROVIDER",
  "HARNESS__LLM__BASE_URL",
  "HARNESS__LLM__API_KEY",
  "HARNESS__LLM__MODEL",
  "HARNESS__GUARD",
  "HARNESS__SANDBOX__MODE",
  "HARNESS__TOOLS__WORKSPACE_ROOT",
  "HARNESS__APPROVAL__TOKEN",
  "HARNESS__AUTH__TOKEN",
];
const previousEnv = new Map<string, string | undefined>();
for (const key of ENV_KEYS) previousEnv.set(key, process.env[key]);
for (const key of Object.keys(process.env)) {
  if (/^(HARNESS__LLM__|LLM__)|_API_KEY$/.test(key)) delete process.env[key];
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__GUARD = "ask";
process.env.HARNESS__SANDBOX__MODE = "workspace-write";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__APPROVAL__TOKEN = APPROVAL_TOKEN;
delete process.env.HARNESS__AUTH__TOKEN;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

interface Behavior extends LlmOfflineResponse {
  fail?: string;
  /** Streams the text, then fails with this message. */
  failAfter?: string;
  delayMs?: number;
  before?: () => void | Promise<void>;
}

interface RecordedCall {
  provider: string;
  model?: string;
  maxTokens?: number;
  effort?: string;
  tools: string[];
  system: string;
  messages: LlmMessage[];
}

const scripts = new Map<string, Behavior[]>();
const calls: RecordedCall[] = [];

function script(provider: string, ...behaviors: Behavior[]): void {
  scripts.set(provider, [...behaviors]);
}

function takeBehavior(provider: string): Behavior {
  const queue = scripts.get(provider);
  const next = queue?.shift();
  return next ?? { text: `${provider}-default` };
}

function fail(message: string): Behavior {
  return { fail: message };
}

function textContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (block): block is { text?: string } =>
        Boolean(block) && typeof block === "object"
    )
    .map((block) => block.text ?? "")
    .join("");
}

function requestSystem(request: LlmRequest): string {
  const parts: string[] = [];
  if (typeof request.system === "string" && request.system.length > 0) {
    parts.push(request.system);
  }
  for (const message of request.messages ?? []) {
    if (message.role === "system") parts.push(textContent(message.content));
  }
  return parts.join("\n\n");
}

class ScriptedClient implements LlmClient {
  constructor(
    private readonly id: string,
    private readonly config: LlmServiceConfig
  ) {}

  get provider(): string {
    return this.id;
  }

  async *stream(
    body: Record<string, unknown>,
    options: LlmClientStreamOptions = {}
  ): AsyncIterable<string> {
    const behavior = takeBehavior(this.id);
    if (behavior.before) await behavior.before();
    if (behavior.fail) {
      if (behavior.delayMs) await remaining(behavior.delayMs, options.signal);
      throw new LlmServiceError(behavior.fail);
    }
    const client = new MockLlmClient(this.config, [behavior]);
    if (behavior.failAfter) {
      for await (const piece of client.stream(body, options)) {
        if (piece.includes("finish_reason")) break;
        yield piece;
      }
      throw new LlmServiceError(behavior.failAfter);
    }
    yield* client.stream(body, options);
  }
}

function remaining(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new LlmServiceError("LLM request was aborted"));
      },
      { once: true }
    );
  });
}

function scriptedProvider(id: string) {
  return class extends BaseLlmService {
    protected readonly providerId = id;

    protected resolveConfig(explicit?: LlmServiceConfig): LlmServiceConfig {
      const resolved = resolveLlmConfig(id, explicit);
      return {
        ...resolved,
        provider: id,
        baseUrl: resolved.baseUrl || `mock://${id}`,
        model: resolved.model || `${id}-model`,
      };
    }

    protected createClient(config: LlmServiceConfig): LlmClient {
      return new ScriptedClient(id, config);
    }

    async stream(
      req: LlmRequest,
      onChunk: LlmChunkHandler,
      ...args: MaybeContextualArg<any>[]
    ): Promise<LlmResponse> {
      calls.push({
        provider: id,
        model: req.model,
        maxTokens: req.maxTokens,
        effort: req.reasoning?.effort,
        tools: (req.tools ?? []).map((tool) => tool.name),
        system: requestSystem(req),
        messages: [...(req.messages ?? [])],
      });
      return super.stream(req, onChunk, ...args);
    }
  };
}

const PROVIDER_IDS = ["palpha", "pbravo", "pcharlie", "pcli"] as const;

class NamedTool extends Tool {
  readonly description = "A test tool";
  readonly parameters = { type: "object", properties: {} };
  override aliases: readonly string[] = [];

  constructor(
    readonly name: string,
    private readonly aliasesList: string[] = [],
    readonly requiresApproval = false
  ) {
    super();
    if (aliasesList.length) this.aliases = aliasesList;
  }

  calls = 0;

  async execute(
    _args: Record<string, any>,
    _context: ToolExecutionContext
  ): Promise<ToolOutput> {
    this.calls += 1;
    return { content: `${this.name} ran` };
  }
}

const DELEGATION_PREFIXES = [
  "subagent_",
  "pstack_",
  "team_",
  "agent_delegate_",
];

function isDelegation(name: string): boolean {
  return DELEGATION_PREFIXES.some((prefix) => name.startsWith(prefix));
}

function sortedNames(names: readonly string[]): string[] {
  return [...names].sort();
}

async function bootSource(
  options: {
    profile?: string;
    persistence?: { adapter: "ram" | "fs"; alias: string; root?: string };
    pluginRoots?: string[];
    enabledPlugins?: string[];
  } = {}
): Promise<{
  server: HarnessServer;
  baseUrl: string;
  selector: LlmSelector;
  loop: AgentLoopService;
  sessions: SessionLogService;
  tools: ToolRegistry;
  bus: EventBus;
  presets: PermissionPresetService;
  profiles: AgentProfileService;
  agentic: AgenticRunService;
  workflows: WorkflowService;
  skills: SkillRegistryService;
}> {
  const server = await bootHarness({
    persistence:
      options.persistence ?? {
        adapter: "ram",
        alias: `agent-callers-${randomUUID()}`,
      },
    port: 0,
    host: "127.0.0.1",
    profile: options.profile ?? "base",
    patchPath: false,
    pluginRoots: options.pluginRoots ?? [],
    enabledPlugins: options.enabledPlugins ?? [],
  });
  return {
    server,
    baseUrl: serverUrl(server),
    selector: Service.get<LlmSelector>("harness-llm"),
    loop: Service.get<AgentLoopService>("harness-agents"),
    sessions: Service.get<SessionLogService>("harness-sessions"),
    tools: Service.get<ToolRegistry>("harness-tools"),
    bus: Service.get<EventBus>("harness-event-bus"),
    presets: Service.get<PermissionPresetService>("harness-permissions"),
    profiles: Service.get<AgentProfileService>("harness-agent-profiles"),
    agentic: Service.get<AgenticRunService>("harness-agentic-runs"),
    workflows: Service.get<WorkflowService>("harness-workflows"),
    skills: Service.get<SkillRegistryService>("harness-skills"),
  };
}

function registerProviders(selector: LlmSelector): void {
  for (const id of PROVIDER_IDS) {
    selector.registerProvider({
      kind: "llm-provider",
      id,
      label: id,
      models: [`${id}-model`, `${id}-other`],
      defaultModel: `${id}-model`,
      service: scriptedProvider(id),
    });
  }
  selector.registerProvider({
    kind: "llm-provider",
    id: "pcli",
    label: "pcli",
    models: ["pcli-model", "pcli-other"],
    defaultModel: "pcli-model",
    ownTools: true,
    service: scriptedProvider("pcli"),
  });
}

describe("agents plugin slice 1c: the callers", () => {
  let ctx: Awaited<ReturnType<typeof bootSource>>;
  let base = "";
  const disposers: Array<() => void> = [];

  beforeAll(async () => {
    ctx = await bootSource({ profile: "web" });
    base = ctx.baseUrl;
    registerProviders(ctx.selector);
    await ctx.selector.selectProvider("palpha", { model: "palpha-model" });
  });

  afterAll(async () => {
    for (const dispose of disposers.splice(0)) dispose();
    await ctx?.server.close();
    resetHarnessProcessState();
  });

  beforeEach(async () => {
    scripts.clear();
    calls.length = 0;
    if (ctx.selector.provider !== "palpha") {
      await ctx.selector.selectProvider("palpha", { model: "palpha-model" });
    }
  });

  afterEach(() => {
    for (const dispose of disposers.splice(0)) dispose();
  });

  const createAgent = async (
    body: Record<string, unknown>,
    headers: Record<string, string> = {}
  ): Promise<any> => {
    const res = await postJson<any>(`${base}/agents`, body, headers);
    expect(res.status, res.text).toBe(201);
    return res.body;
  };

  const agentSession = async (
    agentId: string,
    extra: Record<string, unknown> = {}
  ): Promise<string> => {
    const session = await ctx.sessions.createSession({
      title: "agent session",
      agentProfileId: agentId,
      provider: "palpha",
      model: "palpha-model",
      ...extra,
    });
    return session.sessionId;
  };

  const answerApproval = async (
    sessionId: string,
    approved: boolean
  ): Promise<Record<string, any>> => {
    const pending = await waitFor(
      async () => {
        const res = await request<Array<Record<string, any>>>(
          `${base}/sessions/${encodeURIComponent(sessionId)}/approvals`
        );
        return res.body;
      },
      (list) => list.length > 0,
      10000,
      20
    );
    const first = pending[0];
    const res = await postJson(
      `${base}/approvals/${encodeURIComponent(String(first.id))}`,
      { approved },
      APPROVAL_HEADERS
    );
    expect(res.status, res.text).toBeLessThan(400);
    return first;
  };

  const historyOf = (sessionId: string): Promise<SessionEvent[]> =>
    ctx.sessions.history(sessionId);

  it("each caller goes to the provider of the agent", async () => {
    // Team: application on palpha, root on palpha, child on pbravo.
    const child = await createAgent({
      name: "C23 Child",
      description: "The child worker",
      persona: "CHILD_PERSONA",
      replyStyle: "conversational",
      memory: "CHILD_NOTES",
      handoff: "CHILD_HANDOFF",
      provider: "pbravo",
      model: "pbravo-model",
    });
    const root = await createAgent({
      name: "C23 Root",
      description: "The root orchestrator",
      persona: "ROOT_PERSONA",
      provider: "palpha",
      model: "palpha-model",
      settings: { delegates: [child.id] },
    });
    let enqueued = false;
    disposers.push(
      ctx.bus.register("agent/request", "waterfall", (llmRequest: LlmRequest) => {
        if (enqueued) return undefined;
        const delegate = (llmRequest.tools ?? []).find(
          (tool: any) =>
            typeof tool?.name === "string" &&
            tool.name.startsWith("agent_delegate_")
        );
        if (!delegate) return undefined;
        enqueued = true;
        script(
          "palpha",
          {
            toolCalls: [
              {
                id: "call-child",
                name: (delegate as any).name,
                arguments: JSON.stringify({
                  agent: child.id,
                  prompt: "Do the child work",
                  label: "child-work",
                }),
              },
            ],
            finishReason: "tool-calls",
          },
          { text: "ROOT_FINAL", finishReason: "stop" }
        );
        script("pbravo", { text: "CHILD_REPLY", finishReason: "stop" });
        return undefined;
      })
    );
    const run = await ctx.agentic.start({
      rootAgentId: root.id,
      prompt: "Delegate the work",
      wait: true,
    });
    expect(run.status).toBe("done");
    expect(enqueued).toBe(true);
    const byProvider = (provider: string) =>
      calls.filter((call) => call.provider === provider);
    expect(byProvider("palpha")).toHaveLength(2);
    expect(byProvider("pbravo")).toHaveLength(1);
    expect(byProvider("palpha").every((call) => call.model === "palpha-model")).toBe(
      true
    );
    expect(byProvider("pbravo")[0]).toMatchObject({
      model: "pbravo-model",
    });
    expect(byProvider("palpha")[0].system).toContain("ROOT_PERSONA");
    expect(byProvider("pbravo")[0].system).toContain("CHILD_PERSONA");

    const rows = await waitFor(
      () => ctx.bus ? Service.get<any>("harness-cost").rows() : [],
      (list: any[]) =>
        list.some((row) => row.agentId === root.id) &&
        list.some((row) => row.agentId === child.id),
      5000,
      20
    );
    expect(
      rows.find((row: any) => row.agentId === root.id && row.sessionId === run.rootSessionId)
    ).toMatchObject({ provider: "palpha", model: "palpha-model" });
    const childSessionId = run.sessions.find(
      (session) => session.agentId === child.id
    )?.sessionId;
    expect(childSessionId).toBeTruthy();
    expect(
      rows.find(
        (row: any) => row.agentId === child.id && row.sessionId === childSessionId
      )
    ).toMatchObject({ provider: "pbravo", model: "pbravo-model" });

    // Workflow block on pbravo, whole system text, cost under pbravo.
    calls.length = 0;
    const workflow = await ctx.workflows.create({
      name: "C23 workflow",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "agent", kind: "agent", agentId: child.id, prompt: "Work" },
          { id: "notify", kind: "notify", message: "{{last}}" },
        ],
        edges: [
          { from: "trigger", to: "agent" },
          { from: "agent", to: "notify" },
        ],
        entry: "trigger",
      },
    });
    script("pbravo", { text: "WORKFLOW_FROM_B", finishReason: "stop" });
    const ran = await ctx.workflows.run(workflow.id, { input: "go" });
    expect(ran.status, JSON.stringify(ran)).toBe("succeeded");
    expect(ran.output).toBe("WORKFLOW_FROM_B");
    expect(calls.map((call) => `${call.provider}/${call.model}`)).toEqual([
      "pbravo/pbravo-model",
    ]);
    const runtime = await ctx.profiles.runtimeOf(child.id);
    expect(calls[0].system).toBe(runtime.systemPrompt);
    expect(calls[0].system).toContain("CHILD_PERSONA");
    expect(calls[0].system).toContain("CHILD_HANDOFF");
    const workflowRow = Service.get<any>("harness-cost")
      .rows()
      .find((row: any) => row.blockId === "agent");
    expect(workflowRow).toMatchObject({
      provider: "pbravo",
      model: "pbravo-model",
      agentId: child.id,
    });
  });

  it("a run keeps its version", async () => {
    const publishMidRun = async (agentId: string, persona: string) => {
      const edited = await request(`${base}/agents/${agentId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ persona }),
      });
      expect(edited.status, edited.text).toBe(200);
      const published = await request(`${base}/agents/${agentId}/publish`, {
        method: "POST",
      });
      expect(published.status, published.text).toBe(201);
    };

    // Team run.
    const team = await createAgent({
      name: "C24 Team",
      persona: "TEAM_V1",
      provider: "palpha",
      model: "palpha-model",
    });
    await request(`${base}/agents/${team.id}/publish`, { method: "POST" });
    await request(`${base}/agents/${team.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ persona: "TEAM_V2" }),
    });
    script("palpha", {
      text: "team first",
      finishReason: "stop",
      before: () => publishMidRun(team.id, "TEAM_V2"),
    });
    const teamRun = await ctx.agentic.start({
      rootAgentId: team.id,
      prompt: "run",
      wait: true,
    });
    expect(teamRun.status).toBe("done");
    const teamSystem = calls[0].system;
    expect(teamSystem).toContain("TEAM_V1");
    expect(teamSystem).not.toContain("TEAM_V2");

    calls.length = 0;
    script("palpha", { text: "team second", finishReason: "stop" });
    await ctx.agentic.start({ rootAgentId: team.id, prompt: "run again", wait: true });
    expect(calls[0].system).toContain("TEAM_V2");

    // Workflow run.
    const agent = await createAgent({
      name: "C24 Workflow",
      persona: "WORKFLOW_V1",
      provider: "pcharlie",
      model: "pcharlie-model",
    });
    await request(`${base}/agents/${agent.id}/publish`, { method: "POST" });
    await request(`${base}/agents/${agent.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ persona: "WORKFLOW_V2" }),
    });
    const workflow = await ctx.workflows.create({
      name: "C24 workflow",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "agent", kind: "agent", agentId: agent.id, prompt: "Work" },
          { id: "notify", kind: "notify", message: "{{last}}" },
        ],
        edges: [
          { from: "trigger", to: "agent" },
          { from: "agent", to: "notify" },
        ],
        entry: "trigger",
      },
    });
    calls.length = 0;
    script("pcharlie", {
      text: "workflow first",
      finishReason: "stop",
      before: () => publishMidRun(agent.id, "WORKFLOW_V2"),
    });
    const firstWorkflow = await ctx.workflows.run(workflow.id, { input: "one" });
    expect(firstWorkflow.status).toBe("succeeded");
    expect(calls[0].system).toContain("WORKFLOW_V1");
    expect(calls[0].system).not.toContain("WORKFLOW_V2");
    calls.length = 0;
    script("pcharlie", { text: "workflow second", finishReason: "stop" });
    const secondWorkflow = await ctx.workflows.run(workflow.id, { input: "two" });
    expect(secondWorkflow.status).toBe("succeeded");
    expect(calls[0].system).toContain("WORKFLOW_V2");

    // Task run.
    const taskAgent = await createAgent({
      name: "C24 Task",
      persona: "TASK_V1",
      provider: "pbravo",
      model: "pbravo-model",
    });
    await request(`${base}/agents/${taskAgent.id}/publish`, { method: "POST" });
    await request(`${base}/agents/${taskAgent.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ persona: "TASK_V2" }),
    });
    const createTask = async (title: string) => {
      const res = await postJson<any>(`${base}/tasks`, { title });
      expect(res.status, res.text).toBe(201);
      return res.body;
    };
    const firstTask = await createTask("C24 task one");
    calls.length = 0;
    script("pbravo", {
      text: "task first",
      finishReason: "stop",
      before: () => publishMidRun(taskAgent.id, "TASK_V2"),
    });
    const routed = await postJson<any>(
      `${base}/tasks/${firstTask.id}/route`,
      { target: "agent", agentProfileId: taskAgent.id, wait: true }
    );
    expect(routed.status, routed.text).toBe(201);
    expect(calls[0].system).toContain("TASK_V1");
    expect(calls[0].system).not.toContain("TASK_V2");
    const secondTask = await createTask("C24 task two");
    calls.length = 0;
    script("pbravo", { text: "task second", finishReason: "stop" });
    const routedAgain = await postJson<any>(
      `${base}/tasks/${secondTask.id}/route`,
      { target: "agent", agentProfileId: taskAgent.id, wait: true }
    );
    expect(routedAgain.status, routedAgain.text).toBe(201);
    expect(calls[0].system).toContain("TASK_V2");
  });

  it("three ways to choose the tools", async () => {
    const delegate = new NamedTool("agent_delegate_c25_1");
    const otherDelegate = new NamedTool("agent_delegate_c25_other");
    const alpha = new NamedTool("alpha_tool");
    const beta = new NamedTool("beta_tool");
    for (const tool of [delegate, otherDelegate, alpha, beta]) {
      disposers.push(ctx.tools.register(tool));
    }
    const allRegistered = ctx.tools.list().map((tool) => tool.name);
    const offeredFor = async (body: Record<string, unknown>): Promise<string[]> => {
      const agent = await createAgent({
        name: `C25 ${String(body.toolsMode)}`,
        persona: "tools persona",
        provider: "palpha",
        model: "palpha-model",
        ...body,
      });
      const sessionId = await agentSession(agent.id);
      calls.length = 0;
      script("palpha", { text: "ok", finishReason: "stop" });
      await ctx.loop.runTurn(sessionId, "hello", {
        toolNames: [delegate.name],
      });
      expect(calls).toHaveLength(1);
      return calls[0].tools;
    };

    const all = await offeredFor({ toolsMode: "all", tools: [] });
    expect(all).toContain("alpha_tool");
    expect(all).toContain("beta_tool");
    expect(all).toContain("agent_delegate_c25_1");
    expect(all).toContain("skill");
    expect(all).not.toContain("agent_delegate_c25_other");
    expect(all.filter(isDelegation)).toEqual(["agent_delegate_c25_1"]);
    expect(sortedNames(all)).toEqual(
      sortedNames(
        allRegistered.filter(
          (name) =>
            !isDelegation(name) || name === "agent_delegate_c25_1"
        )
      )
    );

    const except = await offeredFor({
      toolsMode: "except",
      tools: ["alpha_tool"],
    });
    expect(except).not.toContain("alpha_tool");
    expect(except).toContain("beta_tool");
    expect(except).toContain("fs_read");
    expect(except).toContain("agent_delegate_c25_1");
    expect(except).not.toContain("agent_delegate_c25_other");
    expect(except.filter(isDelegation)).toEqual(["agent_delegate_c25_1"]);

    const only = await offeredFor({
      toolsMode: "only",
      tools: ["alpha_tool"],
    });
    expect(sortedNames(only)).toEqual(
      sortedNames(["alpha_tool", "agent_delegate_c25_1"])
    );
  });

  it("a tool that was not offered is refused", async () => {
    const secret = new NamedTool("secret_tool", ["alias_secret"], true);
    disposers.push(ctx.tools.register(secret));
    const agent = await createAgent({
      name: "C26 Agent",
      persona: "only reads",
      provider: "palpha",
      model: "palpha-model",
      toolsMode: "only",
      tools: ["fs_read"],
    });
    const sessionId = await agentSession(agent.id);
    script(
      "palpha",
      {
        toolCalls: [
          { id: "call-name", name: "secret_tool", arguments: "{}" },
          { id: "call-alias", name: "alias_secret", arguments: "{}" },
        ],
        finishReason: "tool-calls",
      },
      { text: "done", finishReason: "stop" }
    );
    await ctx.loop.runTurn(sessionId, "call it");
    expect(secret.calls).toBe(0);
    const results = (await historyOf(sessionId)).filter(
      (event) => event.type === "tool/result"
    );
    expect(results).toHaveLength(2);
    for (const event of results) {
      const result = event.payload.result;
      expect(result.isError).toBe(true);
      expect(String(result.content)).toMatch(/not offered/i);
      expect((result.name ?? result.callId) || result.name).toBe("secret_tool");
    }
    const approvals = await request<Array<Record<string, any>>>(
      `${base}/sessions/${encodeURIComponent(sessionId)}/approvals`
    );
    expect(approvals.body).toEqual([]);

    // An ordinary conversation, with no list, runs the same tool.
    const ordinary = await ctx.sessions.createSession({
      title: "ordinary",
      provider: "palpha",
      model: "palpha-model",
    });
    script(
      "palpha",
      {
        toolCalls: [{ id: "call-ordinary", name: "secret_tool", arguments: "{}" }],
        finishReason: "tool-calls",
      },
      { text: "ordinary done", finishReason: "stop" }
    );
    const turn = ctx.loop.runTurn(ordinary.sessionId, "run it");
    await answerApproval(ordinary.sessionId, true);
    await turn;
    expect(secret.calls).toBe(1);
    const ordinaryResults = (await historyOf(ordinary.sessionId)).filter(
      (event) => event.type === "tool/result"
    );
    expect(ordinaryResults[0].payload.result.isError).toBe(false);
  });

  it("only the chosen skills", async () => {
    const provider: SkillProvider = {
      name: "callers-skills",
      discover: async () => ({
        skills: [
          {
            name: "skill-keep",
            description: "Kept skill",
            source: "custom",
            invocation: { modelInvocable: true, userInvocable: true },
          },
          {
            name: "skill-other",
            description: "Other skill",
            source: "custom",
            invocation: { modelInvocable: true, userInvocable: true },
          },
        ],
        complete: true,
      }),
      load: async (name: string) =>
        name === "skill-keep" || name === "skill-other"
          ? {
              name,
              description: `${name} description`,
              source: "custom",
              invocation: { modelInvocable: true, userInvocable: true },
              content: `${name} body`,
            }
          : undefined,
    };
    disposers.push(ctx.skills.registerProvider(provider));
    const agent = await createAgent({
      name: "C27 chosen",
      persona: "skills persona",
      provider: "palpha",
      model: "palpha-model",
      toolsMode: "only",
      tools: ["fs_read"],
      skills: ["skill-keep", "skill-gone"],
    });
    const sessionId = await agentSession(agent.id);
    script("palpha", { text: "skills done", finishReason: "stop" });
    await ctx.loop.runTurn(sessionId, "use skills");
    expect(calls[0].tools).toContain("skill");
    expect(calls[0].tools).toContain("fs_read");
    expect(calls[0].tools).not.toContain("fs_write");
    const catalogEvents = (await historyOf(sessionId)).filter(
      (event) => event.type === "skills/catalog-update"
    );
    const lastCatalog = catalogEvents.at(-1)?.payload.catalog ?? [];
    expect(lastCatalog.map((entry: any) => entry.name)).toEqual(["skill-keep"]);

    const skillTool = ctx.tools.get("skill") as {
      execute(args: Record<string, any>, context: ToolExecutionContext): Promise<ToolOutput>;
    };
    const toolContext: ToolExecutionContext = {
      sessionId,
      workspaceRoot,
      workingDirectory: workspaceRoot,
    };
    const listed = await skillTool.execute({}, toolContext);
    expect(listed.content).toContain("skill-keep");
    expect(listed.content).not.toContain("skill-other");
    const loaded = await skillTool.execute({ name: "skill-keep" }, toolContext);
    expect(loaded.content).toContain("skill-keep body");
    await expect(
      skillTool.execute({ name: "skill-other" }, toolContext)
    ).rejects.toMatchObject({ code: 403 });

    // None chosen: every skill in the catalogue.
    const open = await createAgent({
      name: "C27 all",
      persona: "all skills",
      provider: "palpha",
      model: "palpha-model",
    });
    const openSession = await agentSession(open.id);
    script("palpha", { text: "all done", finishReason: "stop" });
    await ctx.loop.runTurn(openSession, "list skills");
    const openCatalog =
      (await historyOf(openSession))
        .filter((event) => event.type === "skills/catalog-update")
        .at(-1)?.payload.catalog.map((entry: any) => entry.name) ?? [];
    expect(openCatalog).toContain("skill-keep");
    expect(openCatalog).toContain("skill-other");
  });

  it("the mode never widens", async () => {
    // Orchestrator edits, child full: the child works as edits.
    const parent = await postJson<{ sessionId: string }>(`${base}/sessions`, {
      title: "parent edits",
    });
    expect(parent.status).toBe(201);
    const parentEdits = await postJson<any>(
      `${base}/sessions/${parent.body.sessionId}/permission`,
      { mode: "edits" },
      APPROVAL_HEADERS
    );
    expect(parentEdits.status, parentEdits.text).toBeLessThan(300);
    const childFullAgent = await createAgent(
      {
        name: "C28 child full",
        persona: "child full",
        provider: "palpha",
        model: "palpha-model",
        approvalMode: "full",
      },
      APPROVAL_HEADERS
    );
    const childFull = await ctx.sessions.createSession({
      title: "child full",
      parentSessionId: parent.body.sessionId,
      origin: "subagent",
      agentProfileId: childFullAgent.id,
      provider: "palpha",
      model: "palpha-model",
    });
    script(
      "palpha",
      {
        toolCalls: [
          {
            id: "call-write-child",
            name: "fs_write",
            arguments: JSON.stringify({ path: "child-write.txt", content: "ok" }),
          },
        ],
        finishReason: "tool-calls",
      },
      { text: "written", finishReason: "stop" }
    );
    const firstTurn = await ctx.loop.runTurn(childFull.sessionId, "write it");
    expect(firstTurn.cancelled).toBe(false);
    expect(existsSync(join(workspaceRoot, "child-write.txt"))).toBe(true);
    expect((await ctx.presets.effective(childFull.sessionId)).preset).toBe(
      "workspace-write"
    );
    const childMode = await request<Record<string, any>>(
      `${base}/sessions/${encodeURIComponent(childFull.sessionId)}/permission`
    );
    expect(childMode.body.mode).toBe("edits");

    // Orchestrator full, child agent: the write waits for an approval.
    const parentFullSession = await postJson<{ sessionId: string }>(
      `${base}/sessions`,
      { title: "parent full" }
    );
    await ctx.presets.select(parentFullSession.body.sessionId, "danger-full-access");
    const childAgentMode = await createAgent({
      name: "C28 child agent",
      persona: "child agent",
      provider: "palpha",
      model: "palpha-model",
      approvalMode: "agent",
    });
    const childAsk = await ctx.sessions.createSession({
      title: "child ask",
      parentSessionId: parentFullSession.body.sessionId,
      origin: "subagent",
      agentProfileId: childAgentMode.id,
      provider: "palpha",
      model: "palpha-model",
    });
    script(
      "palpha",
      {
        toolCalls: [
          {
            id: "call-write-ask",
            name: "fs_write",
            arguments: JSON.stringify({ path: "ask-write.txt", content: "no" }),
          },
        ],
        finishReason: "tool-calls",
      },
      { text: "after approval", finishReason: "stop" }
    );
    const turn = ctx.loop.runTurn(childAsk.sessionId, "write it");
    const asked = await answerApproval(childAsk.sessionId, false);
    expect(asked.tool).toBe("fs_write");
    await turn;
    expect(existsSync(join(workspaceRoot, "ask-write.txt"))).toBe(false);
    expect((await ctx.presets.effective(childAsk.sessionId)).preset).toBe("ask");
    const mode = await request<Record<string, any>>(
      `${base}/sessions/${encodeURIComponent(childAsk.sessionId)}/permission`
    );
    expect(mode.body.mode).toBe("agent");
  });

  it("a program with its own tools is not given a narrowed agent", async () => {
    const narrowed = await createAgent({
      name: "C31 narrowed",
      persona: "narrowed",
      provider: "pcli",
      model: "pcli-model",
      toolsMode: "only",
      tools: ["fs_read"],
    });
    const narrowedSession = await agentSession(narrowed.id, {
      provider: "pcli",
      model: "pcli-model",
    });
    await expect(
      ctx.loop.runTurn(narrowedSession, "hello")
    ).rejects.toThrow(/own tools/i);
    expect(calls).toHaveLength(0);

    const chosenSkills = await createAgent({
      name: "C31 skills",
      persona: "skills",
      provider: "pcli",
      model: "pcli-model",
      skills: ["skill-keep"],
    });
    const skillsSession = await agentSession(chosenSkills.id, {
      provider: "pcli",
      model: "pcli-model",
    });
    await expect(
      ctx.loop.runTurn(skillsSession, "hello")
    ).rejects.toThrow(/own tools/i);
    expect(calls).toHaveLength(0);

    // As a reserve: skipped, logged, and the next reserve answers.
    const withReserve = await createAgent({
      name: "C31 reserve",
      persona: "reserve",
      provider: "palpha",
      model: "palpha-model",
      cheapProvider: "pcli",
      cheapModel: "pcli-model",
      fallbackProvider: "pbravo",
      fallbackModel: "pbravo-model",
      toolsMode: "only",
      tools: ["fs_read"],
    });
    const reserveSession = await agentSession(withReserve.id);
    script("palpha", fail("primary unavailable"));
    script("pbravo", { text: "fallback answered", finishReason: "stop" });
    const result = await ctx.loop.runTurn(reserveSession, "hello");
    expect(result.cancelled).toBe(false);
    expect(result.response?.message.content).toBe("fallback answered");
    expect(calls.map((call) => call.provider)).toEqual(["palpha", "pbravo"]);
    const fallbackEvents = (await historyOf(reserveSession)).filter(
      (event) => event.type === "ai/routing-fallback"
    );
    expect(
      fallbackEvents.some((event) =>
        /own tools/i.test(String(event.payload?.detail ?? ""))
      )
    ).toBe(true);

    // Every tool and every skill: it runs.
    calls.length = 0;
    const open = await createAgent({
      name: "C31 open",
      persona: "open",
      provider: "pcli",
      model: "pcli-model",
    });
    const openSession = await agentSession(open.id, {
      provider: "pcli",
      model: "pcli-model",
    });
    script("pcli", { text: "cli answered", finishReason: "stop" });
    const openResult = await ctx.loop.runTurn(openSession, "hello");
    expect(openResult.response?.message.content).toBe("cli answered");
    expect(calls).toHaveLength(1);
  });

  it("the test and the workflow take the reserves in order", async () => {
    const agent = await createAgent({
      name: "C23 reserves",
      persona: "reserves persona",
      provider: "palpha",
      model: "palpha-model",
      cheapProvider: "pbravo",
      cheapModel: "pbravo-model",
      fallbackProvider: "pcharlie",
      fallbackModel: "pcharlie-model",
    });
    script("palpha", fail("primary unavailable"));
    script("pbravo", { text: "bench from bravo", finishReason: "stop" });
    const tested = await postJson<any>(`${base}/agents/${agent.id}/test`, {
      input: "hello bench",
    });
    expect(tested.status, tested.text).toBe(201);
    expect(tested.body).toMatchObject({
      provider: "pbravo",
      model: "pbravo-model",
      output: "bench from bravo",
    });
    expect(calls.map((call) => call.provider)).toEqual(["palpha", "pbravo"]);
    const benchRow = Service.get<any>("harness-cost")
      .rows()
      .find((row: any) => row.blockId === `test-bench:${agent.id}`);
    expect(benchRow).toMatchObject({
      provider: "pbravo",
      model: "pbravo-model",
      agentId: agent.id,
    });

    calls.length = 0;
    script("palpha", fail("primary unavailable"));
    script("pbravo", { text: "workflow from bravo", finishReason: "stop" });
    const workflow = await ctx.workflows.create({
      name: "C23 reserves workflow",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "agent", kind: "agent", agentId: agent.id, prompt: "Work" },
          { id: "notify", kind: "notify", message: "{{last}}" },
        ],
        edges: [
          { from: "trigger", to: "agent" },
          { from: "agent", to: "notify" },
        ],
        entry: "trigger",
      },
    });
    const ran = await ctx.workflows.run(workflow.id, { input: "go" });
    expect(ran.status, JSON.stringify(ran)).toBe("succeeded");
    expect(ran.output).toBe("workflow from bravo");
    expect(calls.map((call) => call.provider)).toEqual(["palpha", "pbravo"]);
    const workflowRow = Service.get<any>("harness-cost")
      .rows()
      .find(
        (row: any) => row.blockId === "agent" && row.agentId === agent.id
      );
    expect(workflowRow).toMatchObject({
      provider: "pbravo",
      model: "pbravo-model",
      agentId: agent.id,
    });
  });

  it("a fork and a rewind start in the mode of their source", async () => {
    const wide = await createAgent(
      {
        name: "C28 source",
        persona: "source",
        provider: "palpha",
        model: "palpha-model",
        approvalMode: "full",
      },
      APPROVAL_HEADERS
    );
    const modeOf = async (sessionId: string): Promise<string> =>
      (await ctx.presets.effective(sessionId)).preset;
    const say = async (sessionId: string, text: string): Promise<void> => {
      script("palpha", { text: `reply to ${text}`, finishReason: "stop" });
      await ctx.loop.runTurn(sessionId, text);
    };

    // A delegated conversation held at "ask" by the one that called it.
    const caller = await ctx.sessions.createSession({ title: "caller" });
    await ctx.presets.select(caller.sessionId, "ask");
    const held = await agentSession(wide.id, {
      parentSessionId: caller.sessionId,
      origin: "subagent",
    });
    await say(held, "one");
    expect(await modeOf(held)).toBe("ask");
    const forked = await postJson<{ sessionId: string }>(
      `${base}/sessions/${encodeURIComponent(held)}/fork`,
      {}
    );
    expect(forked.status, forked.text).toBe(200);
    script(
      "palpha",
      {
        toolCalls: [
          {
            id: "call-write-fork",
            name: "fs_write",
            arguments: JSON.stringify({ path: "fork-write.txt", content: "no" }),
          },
        ],
        finishReason: "tool-calls",
      },
      { text: "not written", finishReason: "stop" }
    );
    const turn = ctx.loop.runTurn(forked.body.sessionId, "write it");
    turn.catch(() => undefined);
    const asked = await answerApproval(forked.body.sessionId, false);
    expect(asked.tool).toBe("fs_write");
    await turn;
    expect(existsSync(join(workspaceRoot, "fork-write.txt"))).toBe(false);
    expect(await modeOf(forked.body.sessionId)).toBe("ask");

    // A conversation the person narrowed, then took back.
    const narrowed = await agentSession(wide.id);
    await say(narrowed, "one");
    expect(await modeOf(narrowed)).toBe("danger-full-access");
    await ctx.presets.select(narrowed, "ask");
    await say(narrowed, "two");
    const retracted = (await historyOf(narrowed))
      .filter((event) => event.type === "user/message")
      .at(-1)?.payload?.["id"];
    const rewound = await ctx.sessions.forkBeforeMessage({
      sourceSessionId: narrowed,
      retractedUserMessageId: String(retracted),
    });
    await say(rewound.childSessionId, "again");
    expect(await modeOf(rewound.childSessionId)).toBe("ask");

    // The source was widened by a person: its fork starts there too.
    const careful = await createAgent({
      name: "C28 careful",
      persona: "careful",
      provider: "palpha",
      model: "palpha-model",
      approvalMode: "agent",
    });
    const widened = await agentSession(careful.id);
    await say(widened, "one");
    expect(await modeOf(widened)).toBe("ask");
    await ctx.presets.select(widened, "auto");
    const copy = await postJson<{ sessionId: string }>(
      `${base}/sessions/${encodeURIComponent(widened)}/fork`,
      {}
    );
    await say(copy.body.sessionId, "again");
    expect(await modeOf(copy.body.sessionId)).toBe("auto");

    // The mode is of the conversation at its birth, not of a later edit.
    const plain = await createAgent({
      name: "C28 plain",
      persona: "plain",
      provider: "palpha",
      model: "palpha-model",
    });
    const older = await agentSession(plain.id);
    await say(older, "one");
    const before = await modeOf(older);
    const edited = await request(`${base}/agents/${plain.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json", ...APPROVAL_HEADERS },
      body: JSON.stringify({ approvalMode: "full" }),
    });
    expect(edited.status, edited.text).toBe(200);
    await say(older, "two");
    expect(await modeOf(older)).toBe(before);
  });

  it("the public route opens an ordinary conversation", async () => {
    const agent = await createAgent(
      {
        name: "C28 route",
        persona: "route",
        provider: "palpha",
        model: "palpha-model",
        approvalMode: "full",
      },
      APPROVAL_HEADERS
    );
    for (const body of [
      { agentProfileId: agent.id },
      { agentProfileId: agent.id, agentRevision: 1 },
      { agentRevision: 1 },
    ]) {
      const refused = await postJson<any>(`${base}/sessions`, body);
      expect(refused.status, refused.text).toBe(400);
    }

    // Who the parent is, and how a conversation was born, is written by the server.
    const wide = await ctx.sessions.createSession({ title: "wide" });
    await ctx.presets.select(wide.sessionId, "danger-full-access");
    const opened = await postJson<any>(`${base}/sessions`, {
      title: "ordinary",
      parentSessionId: wide.sessionId,
      origin: "subagent",
      inheritedEventCount: 3,
    });
    expect(opened.status, opened.text).toBe(201);
    expect(opened.body.title).toBe("ordinary");
    const stored = await ctx.sessions.getSession(opened.body.sessionId);
    expect(stored.parentSessionId).toBeFalsy();
    expect(stored.origin).toBeFalsy();
    expect(stored.inheritedEventCount).toBeFalsy();
    expect((await ctx.presets.effective(stored.sessionId)).preset).toBe(
      "workspace-write"
    );
  });

  it("a conversation with a model and no provider keeps its provider", async () => {
    const child = await ctx.sessions.createSession({
      title: "model only",
      model: "pbravo-other",
    });
    script("pbravo", { text: "first", finishReason: "stop" });
    await ctx.loop.runTurn(child.sessionId, "one", {
      model: { provider: "pbravo", model: "pbravo-other" },
    });
    script("pbravo", { text: "second", finishReason: "stop" });
    await ctx.loop.runTurn(child.sessionId, "two");
    expect(calls.map((call) => `${call.provider}/${call.model}`)).toEqual([
      "pbravo/pbravo-other",
      "pbravo/pbravo-other",
    ]);
  });

  it("a caller that names only a model keeps the pair of the agent", async () => {
    const agent = await createAgent({
      name: "C23 pair",
      persona: "pair",
      provider: "pbravo",
      model: "pbravo-model",
    });
    const sessionId = await agentSession(agent.id);
    await ctx.loop.runTurn(sessionId, "one", { model: "palpha-other" });
    await ctx.loop.runTurn(sessionId, "two", {
      model: { provider: "pcharlie", model: "pcharlie-other" },
    });
    expect(calls.map((call) => `${call.provider}/${call.model}`)).toEqual([
      "pbravo/pbravo-model",
      "pcharlie/pcharlie-other",
    ]);
  });

  const editAgent = async (
    agentId: string,
    patch: Record<string, unknown>,
    publish: boolean
  ): Promise<void> => {
    const edited = await request(`${base}/agents/${agentId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
    expect(edited.status, edited.text).toBe(200);
    if (!publish) return;
    const published = await request(`${base}/agents/${agentId}/publish`, {
      method: "POST",
    });
    expect(published.status, published.text).toBe(201);
  };

  it.each([
    ["edited and published", true],
    ["edited", false],
  ])("a team run keeps an unpublished agent that is %s", async (_name, publish) => {
    const child = await createAgent({
      name: "C24 child",
      description: "worker",
      persona: "CHILD_V1",
      provider: "pbravo",
      model: "pbravo-model",
      toolsMode: "only",
      tools: ["fs_read"],
    });
    const root = await createAgent({
      name: "C24 root",
      persona: "ROOT_V1",
      provider: "palpha",
      model: "palpha-model",
      settings: { delegates: [child.id] },
    });
    let enqueued = false;
    disposers.push(
      ctx.bus.register("agent/request", "waterfall", (llmRequest: LlmRequest) => {
        const delegate = (llmRequest.tools ?? []).find((tool: any) =>
          String(tool?.name).startsWith("agent_delegate_")
        ) as { name: string } | undefined;
        if (enqueued || !delegate) return undefined;
        enqueued = true;
        script(
          "palpha",
          {
            before: () =>
              editAgent(
                child.id,
                {
                  persona: "CHILD_V2",
                  provider: "pcharlie",
                  model: "pcharlie-model",
                  tools: ["fs_read", "fs_write"],
                },
                publish
              ),
            toolCalls: [
              {
                id: "call-child-v1",
                name: delegate.name,
                arguments: JSON.stringify({ agent: child.id, prompt: "work" }),
              },
            ],
            finishReason: "tool-calls",
          },
          { text: "ROOT_FINAL", finishReason: "stop" }
        );
        return undefined;
      })
    );
    const run = await ctx.agentic.start({
      rootAgentId: root.id,
      prompt: "delegate",
      wait: true,
    });
    expect(run.status).toBe("done");
    const childSessionId = run.sessions.find(
      (session) => session.agentId === child.id
    )!.sessionId;
    // A later turn of the same conversation, whoever starts it, is the same agent.
    await ctx.loop.runTurn(childSessionId, "go on");
    const childCalls = calls.filter((call) => call.system.includes("CHILD_V"));
    expect(childCalls).toHaveLength(2);
    for (const call of childCalls) {
      expect(call.system).toContain("CHILD_V1");
      expect(call.provider).toBe("pbravo");
      expect(call.tools).toContain("fs_read");
      expect(call.tools).not.toContain("fs_write");
    }

    // What a run kept is not a version a person sees, reads or restores.
    const versions = await request<any[]>(`${base}/agents/${child.id}/versions`);
    expect(versions.body.map((version) => version.revision)).toEqual(
      publish ? [1] : []
    );
    const kept = (await ctx.sessions.getSession(childSessionId)).agentRevision!;
    await expect(ctx.profiles.getVersion(child.id, kept)).rejects.toMatchObject({
      code: 404,
    });
    await expect(ctx.profiles.restore(child.id, kept)).rejects.toMatchObject({
      code: 404,
    });

    // The next run has the agent as it is now.
    calls.length = 0;
    enqueued = true;
    script("pcharlie", { text: "now", finishReason: "stop" });
    await ctx.agentic.start({ rootAgentId: child.id, prompt: "again", wait: true });
    expect(calls[0].system).toContain("CHILD_V2");
  });

  it.each([
    ["published", true],
    ["not published", false],
  ])("a workflow that waits keeps an agent that is %s", async (_name, published) => {
    const agent = await createAgent({
      name: "C24 paused",
      persona: "WF_V1",
    });
    if (published) {
      await request(`${base}/agents/${agent.id}/publish`, { method: "POST" });
    }
    const workflow = await ctx.workflows.create({
      name: "C24 paused workflow",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "first", kind: "agent", agentId: agent.id, prompt: "Work" },
          { id: "gate", kind: "human", options: ["approve", "reject"] },
          { id: "second", kind: "agent", agentId: agent.id, prompt: "Work" },
          { id: "notify", kind: "notify", message: "{{last}}" },
        ],
        edges: [
          { from: "trigger", to: "first" },
          { from: "first", to: "gate" },
          { from: "gate", to: "second" },
          { from: "second", to: "notify" },
        ],
        entry: "trigger",
      },
    });
    const paused = await ctx.workflows.run(workflow.id, { input: "go" });
    expect(paused.status).toBe("awaiting_human");
    await editAgent(agent.id, { persona: "WF_V2" }, true);
    await ctx.selector.selectProvider("pbravo", { model: "pbravo-model" });
    const resumed = await ctx.workflows.resume(paused.id, {
      decision: "approve",
    });
    expect(resumed.status, JSON.stringify(resumed)).toBe("succeeded");
    expect(calls).toHaveLength(2);
    for (const call of calls) {
      expect(call.system).toContain("WF_V1");
      expect(call.provider).toBe("palpha");
    }
  });

  it("a workflow whose agent is gone says so and does not start", async () => {
    const agent = await createAgent({ name: "C24 gone", persona: "gone" });
    const workflow = await ctx.workflows.create({
      name: "C24 gone workflow",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "agent", kind: "agent", agentId: agent.id, prompt: "Work" },
          { id: "notify", kind: "notify", message: "{{last}}" },
        ],
        edges: [
          { from: "trigger", to: "agent" },
          { from: "agent", to: "notify" },
        ],
        entry: "trigger",
      },
    });
    await ctx.profiles.remove(agent.id);
    await expect(
      ctx.workflows.run(workflow.id, { input: "go" })
    ).rejects.toThrow(agent.id);
    expect(calls).toHaveLength(0);
  });

  it("a conversation of the draft stays with the draft", async () => {
    const agent = await createAgent({ name: "C24 draft", persona: "DRAFT_V1" });
    const sessionId = await agentSession(agent.id);
    await ctx.loop.runTurn(sessionId, "one");
    await request(`${base}/agents/${agent.id}/publish`, { method: "POST" });
    await editAgent(agent.id, { persona: "DRAFT_V2" }, false);
    await ctx.loop.runTurn(sessionId, "two");
    expect(calls[0].system).toContain("DRAFT_V1");
    expect(calls[1].system).toContain("DRAFT_V2");
  });

  it("a skill named at the start of a message is loaded only when the agent has it", async () => {
    const names = ["skill-keep", "skill-other"];
    const invocation = { modelInvocable: true, userInvocable: true };
    disposers.push(
      ctx.skills.registerProvider({
        name: "callers-invoked-skills",
        discover: async () => ({
          skills: names.map((name) => ({
            name,
            description: name,
            source: "custom",
            invocation,
          })),
          complete: true,
        }),
        load: async (name: string) =>
          names.includes(name)
            ? {
                name,
                description: name,
                source: "custom",
                invocation,
                content: `BODY ${name}`,
              }
            : undefined,
      } as SkillProvider)
    );
    const agent = await createAgent({
      name: "C27 invoked",
      persona: "invoked",
      skills: ["skill-keep"],
    });
    const bodies = async (sessionId: string): Promise<string[]> => {
      await ctx.loop.runTurn(sessionId, "/skill-other do it");
      await ctx.loop.runTurn(sessionId, "/skill-keep do it");
      return (await historyOf(sessionId))
        .filter((event) => event.payload?.["source"]?.kind === "skill")
        .map((event) => event.payload["source"].name);
    };
    const sessionId = await agentSession(agent.id);
    expect(await bodies(sessionId)).toEqual(["skill-keep"]);
    expect(
      calls.some((call) => JSON.stringify(call.messages).includes("BODY skill-other"))
    ).toBe(false);
    const ordinary = await ctx.sessions.createSession({
      title: "no agent",
      provider: "palpha",
      model: "palpha-model",
    });
    expect(await bodies(ordinary.sessionId)).toEqual(["skill-other", "skill-keep"]);

    // An agent that cannot be read offers and loads nothing.
    await ctx.profiles.remove(agent.id);
    await expect(
      ctx.tools.get("skill")!.execute(
        { name: "skill-keep" },
        { sessionId, workspaceRoot, workingDirectory: workspaceRoot }
      )
    ).rejects.toMatchObject({ code: 403 });
    const listed = await ctx.tools
      .get("skill")!
      .execute({}, { sessionId, workspaceRoot, workingDirectory: workspaceRoot });
    expect((listed as { content: string }).content).not.toContain("skill-");
  });

  it("the text of a failed model is not kept beside the answer of its reserve", async () => {
    const agent = await createAgent({
      name: "C23 partial",
      persona: "partial",
      provider: "palpha",
      model: "palpha-model",
      cheapProvider: "pbravo",
      cheapModel: "pbravo-model",
    });
    const partial: Behavior = { text: "PARTIAL-A", failAfter: "cut" };
    script("palpha", partial);
    script("pbravo", { text: "ANSWER-B", finishReason: "stop" });
    const sessionId = await agentSession(agent.id);
    const result = await ctx.loop.runTurn(sessionId, "hello");
    expect(result.response?.message.content).toBe("ANSWER-B");
    expect(JSON.stringify(await historyOf(sessionId))).not.toContain("PARTIAL-A");

    script("palpha", partial);
    script("pbravo", { text: "ANSWER-B", finishReason: "stop" });
    const workflow = await ctx.workflows.create({
      name: "C23 partial workflow",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger" },
          { id: "agent", kind: "agent", agentId: agent.id, prompt: "Work" },
          { id: "notify", kind: "notify", message: "{{last}}" },
        ],
        edges: [
          { from: "trigger", to: "agent" },
          { from: "agent", to: "notify" },
        ],
        entry: "trigger",
      },
    });
    const ran = await ctx.workflows.run(workflow.id, { input: "go" });
    expect(ran.output).toBe("ANSWER-B");
    let shown = "";
    for (const event of await ctx.workflows.listRunEvents(ran.id)) {
      if (event.type !== "workflow/chunk") continue;
      if (event.payload["restart"] === true) shown = "";
      shown += event.payload["text"] ?? "";
    }
    expect(shown).toBe("ANSWER-B");
  });

  it("a person starts a wide agent with the check of a widening", async () => {
    const make = (name: string, approvalMode: string): Promise<any> =>
      createAgent(
        {
          name,
          persona: name,
          provider: "palpha",
          model: "palpha-model",
          approvalMode,
        },
        APPROVAL_HEADERS
      );
    const wide = await make("C28 wide start", "full");
    const usual = await make("C28 usual start", "edits");
    const workflowOf = (agentId: string) =>
      ctx.workflows.create({
        name: `C28 start ${agentId}`,
        document: {
          nodes: [
            { id: "trigger", kind: "trigger" },
            { id: "agent", kind: "agent", agentId, prompt: "Work" },
            { id: "notify", kind: "notify", message: "{{last}}" },
          ],
          edges: [
            { from: "trigger", to: "agent" },
            { from: "agent", to: "notify" },
          ],
          entry: "trigger",
        },
      });
    const task = await postJson<any>(`${base}/tasks`, { title: "C28 task" });
    const wideFlow = await workflowOf(wide.id);
    const usualFlow = await workflowOf(usual.id);
    const starts = (
      agentId: string,
      workflowId: string
    ): Array<[string, object]> => [
      [
        "/agents/runs",
        { rootAgentId: agentId, prompt: "go", wait: true, approve: true },
      ],
      [`/workflows/${workflowId}/run`, { input: "go" }],
      [
        `/tasks/${task.body.id}/route`,
        {
          target: "agent",
          agentProfileId: agentId,
          wait: true,
          force: true,
          approve: true,
        },
      ],
      [
        `/tasks/${task.body.id}/route`,
        { target: "workflow", workflowId, wait: true, force: true },
      ],
    ];
    const sessionsBefore = (await ctx.sessions.listSessions()).length;
    for (const [path, body] of starts(wide.id, wideFlow.id)) {
      const refused = await postJson<any>(`${base}${path}`, body);
      expect(refused.status, `${path} ${refused.text}`).toBe(401);
    }
    expect(calls).toHaveLength(0);
    expect((await ctx.sessions.listSessions()).length).toBe(sessionsBefore);
    expect(await ctx.workflows.listRuns(wideFlow.id)).toHaveLength(0);
    for (const [path, body] of starts(wide.id, wideFlow.id)) {
      const started = await postJson<any>(
        `${base}${path}`,
        body,
        APPROVAL_HEADERS
      );
      expect(started.status, `${path} ${started.text}`).toBe(201);
    }
    for (const [path, body] of starts(usual.id, usualFlow.id)) {
      const started = await postJson<any>(`${base}${path}`, body);
      expect(started.status, `${path} ${started.text}`).toBe(201);
    }

    // What the server starts by itself asks nobody.
    const inside = await ctx.agentic.start({
      rootAgentId: wide.id,
      prompt: "go",
      wait: true,
    });
    expect((await ctx.presets.effective(inside.rootSessionId)).preset).toBe(
      "danger-full-access"
    );

    delete process.env.HARNESS__APPROVAL__TOKEN;
    try {
      // With no credential nothing changes.
      const [path, body] = starts(wide.id, wideFlow.id)[0];
      const free = await postJson<any>(`${base}${path}`, body);
      expect(free.status, free.text).toBe(201);
      // The PIN alone counts as one.
      const pin = vi
        .spyOn(
          Service.get<any>("harness-workspace-settings") as any,
          "pinEnabled"
        )
        .mockResolvedValue(true);
      const asked = await postJson<any>(`${base}${path}`, body);
      pin.mockRestore();
      expect(asked.status, asked.text).toBe(401);
    } finally {
      process.env.HARNESS__APPROVAL__TOKEN = APPROVAL_TOKEN;
    }
  });

  it("a team run follows its own tree", async () => {
    const root = await createAgent({
      name: "Team root",
      persona: "ROOT_PERSONA_TEAM",
      provider: "palpha",
      model: "palpha-model",
    });
    const alpha = await createAgent({
      name: "Team alpha",
      persona: "ALPHA_PERSONA_TEAM",
      provider: "pbravo",
      model: "pbravo-model",
    });
    const beta = await createAgent({
      name: "Team beta",
      persona: "BETA_PERSONA_TEAM",
      provider: "pcharlie",
      model: "pcharlie-model",
    });
    const worker = await createAgent({
      name: "Team worker",
      persona: "WORKER_PERSONA_TEAM",
      provider: "pbravo",
      model: "pbravo-other",
    });
    const teamOne = await postJson<any>(`${base}/hierarchies`, {
      name: "Team One",
      rootAgentId: root.id,
      maxDepth: 2,
      nodes: [
        { agentProfileId: alpha.id, parentAgentProfileId: root.id, instructions: "TEAM1_ALPHA_INSTRUCTIONS" },
        { agentProfileId: worker.id, parentAgentProfileId: alpha.id, instructions: "TEAM1_WORKER_INSTRUCTIONS" },
        { agentProfileId: beta.id, parentAgentProfileId: root.id, instructions: "TEAM1_BETA_INSTRUCTIONS" },
      ],
    });
    expect(teamOne.status, teamOne.text).toBe(201);
    const teamTwo = await postJson<any>(`${base}/hierarchies`, {
      name: "Team Two",
      rootAgentId: beta.id,
      maxDepth: 2,
      nodes: [
        { agentProfileId: worker.id, parentAgentProfileId: beta.id, instructions: "TEAM2_WORKER_INSTRUCTIONS" },
      ],
    });
    expect(teamTwo.status, teamTwo.text).toBe(201);

    const requests: LlmRequest[] = [];
    let rootQueued = false;
    let alphaQueued = false;
    let betaQueued = false;
    disposers.push(
      ctx.bus.register("agent/request", "waterfall", (llmRequest: LlmRequest) => {
        requests.push(llmRequest);
        const delegate = (llmRequest.tools ?? []).find(
          (tool: any) => typeof tool?.name === "string" && tool.name.startsWith("agent_delegate_")
        ) as { name: string } | undefined;
        if (llmRequest.model === "palpha-model" && !rootQueued && delegate) {
          rootQueued = true;
          script(
            "palpha",
            {
              toolCalls: [
                {
                  id: "call-alpha",
                  name: delegate.name,
                  arguments: JSON.stringify({ agent: alpha.id, prompt: "Do A", label: "A" }),
                },
                {
                  id: "call-beta",
                  name: delegate.name,
                  arguments: JSON.stringify({ agent: beta.id, prompt: "Do B", label: "B" }),
                },
              ],
              finishReason: "tool-calls",
            },
            { text: "ROOT_FINAL_TEAM", finishReason: "stop" }
          );
        } else if (llmRequest.model === "pbravo-model" && !alphaQueued && delegate) {
          alphaQueued = true;
          script(
            "pbravo",
            {
              toolCalls: [
                {
                  id: "call-worker",
                  name: delegate.name,
                  arguments: JSON.stringify({ agent: worker.id, prompt: "Do the work", label: "work" }),
                },
              ],
              finishReason: "tool-calls",
            },
            { text: "WORKER_FINAL_TEAM", finishReason: "stop" },
            { text: "ALPHA_FINAL_TEAM", finishReason: "stop" }
          );
        } else if (llmRequest.model === "pcharlie-model" && !betaQueued) {
          betaQueued = true;
          script("pcharlie", { text: "BETA_FINAL_TEAM", finishReason: "stop" });
        }
        return undefined;
      })
    );

    const run = await ctx.agentic.start({
      rootAgentId: root.id,
      hierarchyId: teamOne.body.id,
      prompt: "Run team one",
      wait: true,
      budget: { maxDepth: 3, maxChildren: 4, maxSteps: 8, maxTokens: 24000, maxOutputTokensPerCall: 512 },
    });
    expect(run.status).toBe("done");
    expect(run.hierarchyId).toBe(teamOne.body.id);
    expect(run.hierarchyName).toBe("Team One");
    expect(run.budget.maxDepth).toBe(2);
    expect(rootQueued && alphaQueued && betaQueued).toBe(true);
    expect(calls.filter((call) => call.provider === "pcharlie")).toHaveLength(1);

    const delegations = (request: LlmRequest | undefined) =>
      (request?.tools ?? []) as Array<{ name: string; description?: string }>;
    const rootRequest = requests.find((request) => request.model === "palpha-model" && delegations(request).some((tool) => tool.name.startsWith("agent_delegate_")));
    const rootTool = delegations(rootRequest).find((tool) => tool.name.startsWith("agent_delegate_"))!;
    expect(rootTool.description).toContain(alpha.id);
    expect(rootTool.description).toContain(beta.id);
    expect(rootTool.description).not.toContain(worker.id);

    const alphaRequest = requests.find((request) => request.model === "pbravo-model");
    const alphaTool = delegations(alphaRequest).find((tool) => tool.name.startsWith("agent_delegate_"))!;
    expect(alphaTool.description).toContain(worker.id);
    expect(requestSystem(alphaRequest!)).toContain("TEAM1_ALPHA_INSTRUCTIONS");

    const workerRequest = requests.find((request) => request.model === "pbravo-other");
    expect(requestSystem(workerRequest!)).toContain("TEAM1_WORKER_INSTRUCTIONS");
    expect(requestSystem(workerRequest!)).not.toContain("TEAM2_WORKER_INSTRUCTIONS");

    // B is under the root in team one, with no children: team two's B -> worker is not offered.
    const betaRequest = requests.find((request) => request.model === "pcharlie-model");
    expect(requestSystem(betaRequest!)).toContain("TEAM1_BETA_INSTRUCTIONS");
    expect(delegations(betaRequest).filter((tool) => tool.name.startsWith("agent_delegate_"))).toEqual([]);
  });

  it("the newest team is used and named", async () => {
    const root = await createAgent({
      name: "Newest root",
      persona: "NEWEST_PERSONA",
      provider: "palpha",
      model: "palpha-model",
    });
    const oldTeam = await postJson<any>(`${base}/hierarchies`, {
      name: "Old team",
      rootAgentId: root.id,
    });
    expect(oldTeam.status, oldTeam.text).toBe(201);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const newTeam = await postJson<any>(`${base}/hierarchies`, {
      name: "New team",
      rootAgentId: root.id,
    });
    expect(newTeam.status, newTeam.text).toBe(201);

    script("palpha", { text: "NEWEST_FINAL", finishReason: "stop" });
    const run = await ctx.agentic.start({
      rootAgentId: root.id,
      prompt: "Run the newest team",
      wait: true,
    });
    expect(run.status).toBe("done");
    expect(run.hierarchyId).toBe(newTeam.body.id);
    expect(run.hierarchyName).toBe("New team");

    const events = await ctx.sessions.history(run.rootSessionId);
    const start = events.find((event) => event.type === "agentic/run-start");
    expect(start?.payload?.hierarchyId).toBe(newTeam.body.id);
    expect(start?.payload?.hierarchyName).toBe("New team");
    const fetched = await request<any>(`${base}/agents/runs/${encodeURIComponent(run.runId)}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.hierarchyId).toBe(newTeam.body.id);
    expect(fetched.body.hierarchyName).toBe("New team");
  });
});

describe("agents plugin slice 1c: the agent of a conversation", () => {
  it("every later turn keeps the agent", async () => {
    const dataRoot = mkdtempSync(join(tmpdir(), "harness-agent-callers-data-"));
    const fsAlias = `agent-callers-restart-${randomUUID()}`;
    const autoResumePlugin = "@decaf-ts/harness-session-auto-resume";
    const extraEnv = [
      "SESSION_AUTO_RESUME__POLICY",
      "SESSION_AUTO_RESUME__UNSETTLED_POLICY",
      "SESSION_AUTO_RESUME__SETTLE_MS",
    ];
    const saved = new Map(
      extraEnv.map((key) => [key, process.env[key]] as const)
    );
    process.env.SESSION_AUTO_RESUME__POLICY = "ask";
    process.env.SESSION_AUTO_RESUME__UNSETTLED_POLICY = "ask";
    process.env.SESSION_AUTO_RESUME__SETTLE_MS = "10";
    let booted = await bootSource({
      profile: "web",
      persistence: {
        adapter: "fs",
        root: dataRoot,
        alias: fsAlias,
      },
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [autoResumePlugin],
    });
    try {
      registerProviders(booted.selector);
      await booted.selector.selectProvider("palpha", { model: "palpha-model" });
      calls.length = 0;
      const agent = await booted.profiles.create({
        name: "C30 Agent",
        persona: "reads only",
        provider: "palpha",
        model: "palpha-model",
        toolsMode: "only",
        tools: ["fs_read"],
      });
      const session = await booted.sessions.createSession({
        title: "C30",
        agentProfileId: agent.id,
        provider: "palpha",
        model: "palpha-model",
      });
      const sessionId = session.sessionId;
      writeFileSync(join(workspaceRoot, "allowed.txt"), "allowed-content");
      const assistantCount = async (): Promise<number> =>
        (await booted.sessions.history(sessionId)).filter(
          (event) => event.type === "assistant/message"
        ).length;
      const offered = (index: number): string[] =>
        sortedNames(calls[index]?.tools ?? []);

      // Message.
      script(
        "palpha",
        {
          toolCalls: [
            {
              id: "call-c30-read",
              name: "fs_read",
              arguments: JSON.stringify({ path: "allowed.txt" }),
            },
          ],
          finishReason: "tool-calls",
        },
        { text: "message reply", finishReason: "stop" }
      );
      const sent = await postJson<any>(
        `${booted.baseUrl}/sessions/${encodeURIComponent(sessionId)}/messages`,
        { content: "read the file" }
      );
      expect(sent.status, sent.text).toBeLessThan(300);
      await waitFor(
        async () =>
          (await booted.sessions.history(sessionId)).filter(
            (event) => event.type === "tool/result"
          ).length,
        (count) => count >= 1,
        30000,
        20
      );
      await waitFor(assistantCount, (count) => count >= 2, 30000, 20);
      expect(offered(0)).toEqual(["fs_read"]);
      const readResult = (await booted.sessions.history(sessionId)).find(
        (event) => event.type === "tool/result"
      );
      expect(readResult?.payload?.result?.isError).toBe(false);
      expect(String(readResult?.payload?.result?.content ?? "")).toContain(
        "allowed-content"
      );

      // Goal, with one round so the goal stops by itself.
      const beforeGoal = await assistantCount();
      calls.length = 0;
      script("palpha", { text: "goal reply", finishReason: "stop" });
      const goals = Service.get<any>("harness-goals");
      await goals.create(sessionId, {
        objective: "C30 goal",
        maxGoalRounds: 1,
      });
      await waitFor(assistantCount, (count) => count > beforeGoal, 30000, 20);
      expect(offered(0)).toEqual(["fs_read"]);

      // Schedule.
      const beforeSchedule = await assistantCount();
      calls.length = 0;
      script("palpha", { text: "schedule reply", finishReason: "stop" });
      const scheduled = await (
        booted.tools.get("schedule_create") as {
          execute(
            args: Record<string, any>,
            context: Record<string, any>
          ): Promise<ToolOutput>;
        }
      ).execute(
        {
          title: "C30 schedule",
          prompt: "answer the schedule",
          timing: { kind: "at", at: Date.now() + 150 },
        },
        { sessionId }
      );
      expect(scheduled.isError).not.toBe(true);
      await waitFor(
        assistantCount,
        (count) => count > beforeSchedule,
        45000,
        50
      );
      expect(offered(0)).toEqual(["fs_read"]);

      // Restart: leave an open turn with the auto-resume plugin attached.
      await waitFor(
        async () => {
          const events = await booted.sessions.history(sessionId);
          const lastAssistant = events.findLastIndex(
            (event) => event.type === "assistant/message"
          );
          return events
            .slice(lastAssistant + 1)
            .some((event) => event.type === "turn/end");
        },
        Boolean,
        30000,
        50
      );
      const beforeRestart = await assistantCount();
      await booted.sessions.append(sessionId, "turn/start", {
        turnId: "c30-crashed",
        sessionId,
        model: "palpha-model",
      });
      await booted.sessions.append(sessionId, "user/message", {
        id: "c30-crashed-user",
        role: "user",
        content: "continue after restart",
      });
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await booted.server.close();
      resetHarnessProcessState();

      booted = await bootSource({
        profile: "web",
        persistence: {
          adapter: "fs",
          root: dataRoot,
          alias: fsAlias,
        },
        pluginRoots: [join(process.cwd(), "node_modules")],
        enabledPlugins: [autoResumePlugin],
      });
      registerProviders(booted.selector);
      await booted.selector.selectProvider("palpha", { model: "palpha-model" });
      await waitFor(
        async () => {
          const res = await request<Record<string, any>>(
            `${booted.baseUrl}/session-auto-resume`
          );
          return res.body?.items ?? [];
        },
        (items: any[]) =>
          items.some(
            (item) =>
              item.sessionId === sessionId &&
              item.status === "awaiting-decision"
          ),
        30000,
        50
      );
      calls.length = 0;
      script("palpha", { text: "restart reply", finishReason: "stop" });
      const decided = await postJson<Record<string, any>>(
        `${booted.baseUrl}/session-auto-resume/decide`,
        { resume: [sessionId] }
      );
      expect(decided.status, decided.text).toBe(201);
      await waitFor(
        async () => {
          const res = await booted.sessions.history(sessionId);
          return res.filter((event) => event.type === "assistant/message")
            .length;
        },
        (count) => count > beforeRestart,
        45000,
        50
      );
      expect(offered(0)).toEqual(["fs_read"]);

      // After the agent is deleted, the turn is refused with its reason.
      await booted.profiles.remove(agent.id);
      const callsBefore = calls.length;
      await expect(
        booted.loop.runTurn(sessionId, "after delete")
      ).rejects.toThrow(/agent|not found/i);
      expect(calls.length).toBe(callsBefore);
    } finally {
      await booted?.server.close().catch(() => undefined);
      resetHarnessProcessState();
      await removeDir(dataRoot);
      for (const [key, value] of saved) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});

describe("agents plugin slice 1c: a run and a restart", () => {
  it("the agents of a run are the same after a restart", async () => {
    const root = mkdtempSync(join(tmpdir(), "harness-agent-callers-run-"));
    const persistence = {
      adapter: "fs" as const,
      root,
      alias: `agent-callers-run-${randomUUID()}`,
    };
    let booted = await bootSource({ persistence });
    try {
      registerProviders(booted.selector);
      await booted.selector.selectProvider("palpha", { model: "palpha-model" });
      scripts.clear();
      const agent = await booted.profiles.create({
        name: "C24 restart",
        persona: "RESTART_V1",
      });
      const run = await booted.agentic.start({
        rootAgentId: agent.id,
        prompt: "go",
        wait: true,
      });
      expect(run.status).toBe("done");
      const workflow = await booted.workflows.create({
        name: "C24 restart workflow",
        document: {
          nodes: [
            { id: "trigger", kind: "trigger" },
            { id: "first", kind: "agent", agentId: agent.id, prompt: "Work" },
            { id: "gate", kind: "human", options: ["approve", "reject"] },
            { id: "second", kind: "agent", agentId: agent.id, prompt: "Work" },
            { id: "notify", kind: "notify", message: "{{last}}" },
          ],
          edges: [
            { from: "trigger", to: "first" },
            { from: "first", to: "gate" },
            { from: "gate", to: "second" },
            { from: "second", to: "notify" },
          ],
          entry: "trigger",
        },
      });
      const paused = await booted.workflows.run(workflow.id, { input: "go" });
      expect(paused.status).toBe("awaiting_human");
      await booted.profiles.update(agent.id, {
        persona: "RESTART_V2",
        toolsMode: "only",
        tools: ["fs_read"],
      });
      await booted.profiles.publish(agent.id);
      await booted.server.close();
      resetHarnessProcessState();

      booted = await bootSource({ persistence });
      registerProviders(booted.selector);
      await booted.selector.selectProvider("pbravo", { model: "pbravo-model" });
      calls.length = 0;
      const resumed = await booted.workflows.resume(paused.id, {
        decision: "approve",
      });
      expect(resumed.status, JSON.stringify(resumed)).toBe("succeeded");
      expect(calls).toHaveLength(1);
      expect(calls[0].system).toContain("RESTART_V1");
      expect(calls[0].provider).toBe("palpha");

      calls.length = 0;
      await booted.loop.runTurn(run.rootSessionId, "go on");
      expect(calls[0].system).toContain("RESTART_V1");
      expect(calls[0].tools).toContain("fs_write");

      // A run that ended keeps no copy of its agents.
      const rows = (await (
        booted.workflows as unknown as {
          runs(): { read(id: string): Promise<{ agents?: unknown }> };
        }
      )
        .runs()
        .read(paused.id)) as { agents?: unknown };
      expect(rows.agents ?? undefined).toBeUndefined();
    } finally {
      await booted.server.close().catch(() => undefined);
      resetHarnessProcessState();
      await removeDir(root);
    }
  });
});

describe("agents plugin slice 1c: memory of an agent", () => {
  it("no memory for who asked for none", async () => {
    const memoryPlugin = "@decaf-ts/harness-memory";
    const booted = await bootSource({
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [memoryPlugin],
    });
    try {
      registerProviders(booted.selector);
      await booted.selector.selectProvider("palpha", { model: "palpha-model" });
      const off = await booted.profiles.create({
        name: "C29 off",
        persona: "memory off persona",
        provider: "palpha",
        model: "palpha-model",
        useMemory: false,
      });
      const on = await booted.profiles.create({
        name: "C29 on",
        persona: "memory on persona",
        provider: "palpha",
        model: "palpha-model",
      });
      const turnFor = async (agentId: string) => {
        const session = await booted.sessions.createSession({
          title: `C29 ${agentId}`,
          agentProfileId: agentId,
          provider: "palpha",
          model: "palpha-model",
        });
        calls.length = 0;
        script("palpha", { text: "memory turn", finishReason: "stop" });
        await booted.loop.runTurn(session.sessionId, "hello");
        expect(calls).toHaveLength(1);
        return calls[0];
      };
      const offCall = await turnFor(off.id);
      const onCall = await turnFor(on.id);

      expect(offCall.tools).not.toContain("mnemon_view_route");
      expect(offCall.tools).not.toContain("mnemon_view_action");
      expect(offCall.system).not.toContain("Mnemon memory snapshots");
      expect(offCall.system).not.toContain("mnemon_view_route");
      expect(offCall.system).not.toContain("[MNEMON VIEW");

      expect(onCall.tools).toContain("mnemon_view_route");
      expect(onCall.tools).toContain("mnemon_view_action");
      expect(onCall.system).toContain("Mnemon memory snapshots");
      expect(onCall.system).toContain("[MNEMON VIEW");
    } finally {
      await booted?.server.close().catch(() => undefined);
      resetHarnessProcessState();
    }
  });
});

afterAll(async () => {
  await removeDir(workspaceRoot);
  await removeDir(harnessHome);
  for (const key of ENV_KEYS) {
    const value = previousEnv.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});
