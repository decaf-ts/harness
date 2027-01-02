import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service, type MaybeContextualArg } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { BaseLlmService } from "../../../src/backend/core/llm/LlmService";
import { MockLlmClient } from "../../../src/backend/core/llm/MockLlmClient";
import { resolveLlmConfig } from "../../../src/backend/core/llm/config";
import { type LlmChunkHandler } from "../../../src/backend/core/llm/types";
import { type LlmClient, type LlmClientStreamOptions, type LlmOfflineResponse, type LlmRequest, type LlmResponse, type LlmServiceConfig } from "../../../src/backend/core/llm/interfaces";
import type { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import type { AgentLoopService } from "../../../src/backend/core/agent/AgentLoopService";
import type { EventBus } from "../../../src/backend/core/events/EventBus";
import type { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import type { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import type { AgentProfileService } from "../../../src/backend/core/studio/AgentProfileService";
import type { AgentCallService } from "../../../src/backend/core/studio/AgentCallService";
import type { SubagentService } from "../../../src/backend/core/subagent/SubagentService";
import type { PermissionPresetService } from "../../../src/backend/core/interaction/PermissionPresetService";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import type { SessionEvent } from "../../../src/shared/session/models";
import { runWithDeviceOrigin } from "../../../src/backend/core/context/device-origin";
import { setRemoteAccessSetting } from "../../../src/backend/core/context/remote-access";
import {
  bootHarness,
  postJson,
  request,
  resetHarnessProcessState,
  serverUrl,
  sessionsApi,
} from "../server/server-support";
import {
  installReporter,
  newReport,
  removeDir,
  sleep,
  submitReport,
  waitFor,
} from "../../unit/core/tools/support";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect } from "vitest";

const root = mkdtempSync(join(tmpdir(), "harness-agent-call-"));
const workspaceRoot = join(root, "workspace-root");
const workspacesRoot = join(root, "workspaces");
const workspaceDir = join(workspacesRoot, "project");
const harnessHome = join(root, "home");
for (const dir of [workspaceRoot, workspacesRoot, workspaceDir, harnessHome]) {
  mkdirSync(dir, { recursive: true });
}

const APPROVAL_TOKEN = "agent-call-approval-token";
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
  "HARNESS__WORKSPACES__ROOTS",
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
process.env.HARNESS__WORKSPACES__ROOTS = workspacesRoot;
process.env.HARNESS__APPROVAL__TOKEN = APPROVAL_TOKEN;
delete process.env.HARNESS__AUTH__TOKEN;

type Behavior = LlmOfflineResponse;

interface RecordedCall {
  provider: string;
  model?: string;
  maxTokens?: number;
  effort?: string;
  tools: string[];
  system: string;
  agentInstructions?: string;
  projectInstructions?: boolean;
  messages: LlmRequest["messages"];
}

const scripts = new Map<string, Behavior[]>();
const calls: RecordedCall[] = [];

function script(provider: string, ...behaviors: Behavior[]): void {
  scripts.set(provider, [...behaviors]);
}

function takeBehavior(provider: string): Behavior {
  const queue = scripts.get(provider);
  const next = queue?.shift();
  return next ?? { text: `${provider}-default`, finishReason: "stop" };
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

function requestSystem(req: LlmRequest): string {
  const parts: string[] = [];
  if (typeof req.system === "string" && req.system.length > 0) {
    parts.push(req.system);
  }
  for (const message of req.messages ?? []) {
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
    const client = new MockLlmClient(this.config, [behavior]);
    yield* client.stream(body, options);
  }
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
        ...(req.agentInstructions !== undefined
          ? { agentInstructions: req.agentInstructions }
          : {}),
        ...(req.projectInstructions !== undefined
          ? { projectInstructions: req.projectInstructions }
          : {}),
        messages: [...(req.messages ?? [])],
      });
      return super.stream(req, onChunk, ...args);
    }
  };
}

const PROVIDER_IDS = ["palpha", "pbravo", "pcharlie"] as const;

interface HarnessContext {
  server: HarnessServer;
  baseUrl: string;
  selector: LlmSelector;
  loop: AgentLoopService;
  sessions: SessionLogService;
  tools: ToolRegistry;
  bus: EventBus;
  presets: PermissionPresetService;
  profiles: AgentProfileService;
  subagents: SubagentService;
  agentCalls: AgentCallService;
}

async function bootCalls(): Promise<HarnessContext> {
  const server = await bootHarness({
    persistence: { adapter: "ram", alias: `agent-call-${randomUUID()}` },
    port: 0,
    host: "127.0.0.1",
    profile: "web",
    patchPath: false,
    pluginRoots: [],
    enabledPlugins: [],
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
    subagents: Service.get<SubagentService>("harness-subagents"),
    agentCalls: Service.get<AgentCallService>("harness-agent-calls"),
  };
}

describe("agent calls in a conversation (real server)", () => {
  const reporter = installReporter("integration-agent-call");
  let ctx: HarnessContext;
  let base = "";
  let workspaceId = "";
  const createdAgents: string[] = [];

  const createAgent = async (
    body: Record<string, unknown>
  ): Promise<any> => {
    const agent = await ctx.profiles.create(body);
    createdAgents.push(agent.id);
    return agent;
  };

  const createSession = async (
    body: Record<string, unknown> = {}
  ): Promise<string> => {
    const res = await postJson<{ sessionId: string }>(`${base}/sessions`, {
      provider: "palpha",
      model: "palpha-model",
      ...body,
    });
    expect(res.status, res.text).toBe(201);
    return res.body.sessionId;
  };

  const historyOf = (sessionId: string): Promise<SessionEvent[]> =>
    ctx.sessions.history(sessionId);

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

  beforeAll(async () => {
    ctx = await bootCalls();
    base = ctx.baseUrl;
    for (const id of PROVIDER_IDS) {
      ctx.selector.registerProvider({
        kind: "llm-provider",
        id,
        label: id,
        models: [`${id}-model`, `${id}-other`],
        defaultModel: `${id}-model`,
        service: scriptedProvider(id),
      });
    }
    await ctx.selector.selectProvider("palpha", { model: "palpha-model" });
    const created = await postJson<{
      workspace?: { workspaceId: string };
      workspaceId?: string;
    }>(`${base}/workspaces`, {
      path: workspaceDir,
      title: "Agent call workspace",
    });
    expect(created.status, created.text).toBe(201);
    workspaceId =
      created.body.workspace?.workspaceId ?? created.body.workspaceId ?? "";
    expect(workspaceId.length).toBeGreaterThan(0);
  });

  afterAll(async () => {
    await ctx?.server.close();
    resetHarnessProcessState();
    await removeDir(root);
    for (const key of ENV_KEYS) {
      const value = previousEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  beforeEach(async () => {
    scripts.clear();
    calls.length = 0;
    if (ctx.selector.provider !== "palpha") {
      await ctx.selector.selectProvider("palpha", { model: "palpha-model" });
    }
  });

  afterEach(async () => {
    for (const id of createdAgents.splice(0)) {
      await ctx.profiles.remove(id).catch(() => undefined);
    }
  });

  void itReportsOnFailure(
    "an agent named in a message works and answers",
    async () => {
      const report = newReport();
      const agent = await createAgent({
        name: "Reviewer",
        description: "Reviews changes",
        persona: "REVIEWER_PERSONA",
        provider: "pbravo",
        model: "pbravo-model",
      });
      const parent = await createSession({ title: "c38 parent" });
      script(
        "palpha",
        {
          toolCalls: [
            {
              id: "call-spawn-c38",
              name: "subagent_spawn",
              arguments: JSON.stringify({
                agent: agent.callName,
                prompt: "check this",
              }),
            },
          ],
          finishReason: "tool-calls",
        },
        { text: "PARENT_FINAL_C38", finishReason: "stop" }
      );
      script("pbravo", { text: "AGENT_ANSWER_C38", finishReason: "stop" });

      const api = await sessionsApi(ctx.server);
      const text = `@agent:${agent.callName} check this`;
      const sent = await postJson(
        `${base}/sessions/${encodeURIComponent(parent)}/messages`,
        { content: text }
      );
      report.assertToBe(201, sent.status, "message accepted");
      await api.whenIdle(parent);
      report.assertToBe(undefined, api.failureOf(parent), "parent turn failure");
      const children = await ctx.subagents.childrenOf(parent);
      report.assertToBe(1, children.length, "one delegated conversation opened");
      await waitFor(
        async () => ctx.subagents.isActive(children[0].childSessionId),
        (active) => !active,
        10000,
        20
      );
      const parentEvents = await waitFor(
        async () => historyOf(parent),
        (events) =>
          events.some(
            (event) =>
              event.type === "user/message" &&
              (event.payload as Record<string, any>)?.source?.kind ===
                "consult"
          ),
        10000,
        20
      );
      const user = parentEvents.find((event) => event.type === "user/message");
      report.assertToBe(
        text,
        (user?.payload as Record<string, any>)?.content,
        "message stored as written"
      );
      const marks = parentEvents.filter(
        (event) => event.type === "developer/message"
      );
      report.assertToBe(1, marks.length, "one mark for the named agent");
      report.assertToBe(
        "agent",
        (marks[0]?.payload as Record<string, any>)?.source?.kind,
        "mark source kind"
      );
      report.assertToBe(
        agent.id,
        (marks[0]?.payload as Record<string, any>)?.source?.agentProfileId,
        "mark names the agent profile"
      );
      report.assertToContain(
        String((marks[0]?.payload as Record<string, any>)?.message?.content ?? ""),
        "subagent_spawn",
        "mark tells the model the tool of the call"
      );
      const toolResult = parentEvents.find(
        (event) =>
          event.type === "tool/result" &&
          (event.payload as Record<string, any>)?.call?.name ===
            "subagent_spawn"
      );
      const toolContent = String(
        (toolResult?.payload as Record<string, any>)?.result?.content ?? ""
      );
      report.assertToContain(
        toolContent,
        "asked",
        "the tool result says the agent was asked"
      );
      const asked = JSON.parse(toolContent) as Record<string, unknown>;
      report.assertToBe(
        "Reviewer",
        asked.asked,
        "the tool result names the agent asked"
      );
      const consultMessages = parentEvents.filter(
        (event) =>
          event.type === "user/message" &&
          (event.payload as Record<string, any>)?.source?.kind === "consult"
      );
      report.assertToBe(
        1,
        consultMessages.length,
        "one answer message wakes the caller"
      );
      report.assertToContain(
        JSON.stringify(consultMessages[0]?.payload ?? {}),
        "AGENT_ANSWER_C38",
        "the agent answer arrives as a later user message"
      );
      report.assertToBe(
        asked.taskId,
        (consultMessages[0]?.payload as Record<string, any>)?.source?.taskId,
        "the wake names the task of the consult"
      );
      const child = await ctx.sessions.getSession(children[0].childSessionId);
      report.assertToBe(parent, child.parentSessionId, "child parent is caller");
      report.assertToBe("Reviewer", child.title, "child title names the agent");
      const parentFinal = parentEvents.filter(
        (event) => event.type === "assistant/message"
      );
      report.assertToBe(
        true,
        parentFinal.some((event) =>
          JSON.stringify(event.payload).includes("PARENT_FINAL_C38")
        ),
        "the caller conversation goes on after the tool"
      );

      await submitReport(reporter, report, {
        data: {
          marks: marks.length,
          children: children.map((entry) => entry.childSessionId),
        },
      });
    }
  );

  void itReportsOnFailure(
    "who is told and who is not",
    async () => {
      const report = newReport();
      const accented = await createAgent({
        name: "Revisão Técnica",
        description: "Accents",
        persona: "accents",
        provider: "palpha",
        model: "palpha-model",
      });
      const older = await createAgent({
        name: "Equal Name",
        description: "Older equal",
        persona: "older",
        provider: "palpha",
        model: "palpha-model",
      });
      const newer = await createAgent({
        name: "Equal Name",
        description: "Newer equal",
        persona: "newer",
        provider: "palpha",
        model: "palpha-model",
      });
      const emptySlug = await createAgent({
        name: "!!!",
        description: "No letters",
        persona: "empty slug",
        provider: "palpha",
        model: "palpha-model",
      });
      report.assertToBe(
        "revisao-tecnica",
        accented.callName,
        "accents become the call name"
      );
      report.assertToBe(
        "agent",
        emptySlug.callName,
        "an empty slug becomes agent"
      );
      report.assertToBe(
        true,
        older.callName !== newer.callName,
        "two equal names get different call names"
      );
      report.assertToBe(
        true,
        [older.callName, newer.callName].some((name) =>
          name.startsWith("equal-name-")
        ),
        "one equal name carries a suffix"
      );

      const two = await createSession({ title: "who two" });
      await ctx.loop.runTurn(
        two,
        `@agent:${accented.callName} and @agent:${newer.callName} please`
      );
      const twoEvents = await historyOf(two);
      const twoMarks = twoEvents.filter(
        (event) => event.type === "developer/message"
      );
      report.assertToBe(2, twoMarks.length, "two names give two marks");
      report.assertToEqual(
        [accented.id, newer.id].sort(),
        twoMarks
          .map(
            (event) =>
              (event.payload as Record<string, any>)?.source?.agentProfileId
          )
          .sort(),
        "both named agents are marked"
      );

      const unknown = await createSession({ title: "who unknown" });
      await ctx.loop.runTurn(unknown, "@agent:not-a-known-agent hello");
      const unknownMarks = (await historyOf(unknown)).filter(
        (event) => event.type === "developer/message"
      );
      report.assertToBe(0, unknownMarks.length, "an unknown name gives no mark");

      const empty = await createSession({ title: "who empty" });
      await ctx.loop.runTurn(empty, "@agent:agent hello");
      const emptyMarks = (await historyOf(empty)).filter(
        (event) => event.type === "developer/message"
      );
      report.assertToBe(1, emptyMarks.length, "the empty slug call name works");

      const delegatedParent = await createSession({ title: "who delegated" });
      script("palpha", { text: "delegated reply", finishReason: "stop" });
      const delegated = await ctx.subagents.spawn({
        parentSessionId: delegatedParent,
        prompt: "plain delegated child",
      });
      const delegatedEventsBefore = await historyOf(delegated.childSessionId);
      await ctx.loop.runTurn(
        delegated.childSessionId,
        `@agent:${accented.callName} should not be marked`
      );
      const delegatedEventsAfter = await historyOf(delegated.childSessionId);
      const newMarks = delegatedEventsAfter
        .slice(delegatedEventsBefore.length)
        .filter((event) => event.type === "developer/message");
      report.assertToBe(
        0,
        newMarks.length,
        "a delegated conversation gives no mark"
      );

      const retried = await createSession({ title: "who retry" });
      const sameInput = {
        id: "retry-message-c39",
        content: `@agent:${accented.callName} again`,
      };
      await ctx.loop.runTurn(retried, sameInput);
      await ctx.loop.runTurn(retried, sameInput);
      const retryMarks = (await historyOf(retried)).filter(
        (event) =>
          event.type === "developer/message" &&
          (event.payload as Record<string, any>)?.source?.agentProfileId ===
            accented.id
      );
      report.assertToBe(
        1,
        retryMarks.length,
        "a repeated turn does not add a second mark"
      );

      await submitReport(reporter, report, {
        data: {
          twoMarks: twoMarks.length,
          delegatedMarks: newMarks.length,
          retryMarks: retryMarks.length,
        },
      });
    }
  );

  void itReportsOnFailure(
    "the agent called runs as registered",
    async () => {
      const report = newReport();
      const agent = await createAgent({
        name: "C40 Writer",
        description: "Writes a file",
        persona: "C40_PERSONA",
        provider: "pbravo",
        model: "pbravo-model",
        toolsMode: "only",
        tools: ["fs_write"],
        maxTokens: 777,
        reasoningEffort: "high",
        approvalMode: "full",
      });
      const parent = await createSession({
        title: "c40 parent",
        workspaceId,
      });
      const modeRes = await postJson(
        `${base}/sessions/${encodeURIComponent(parent)}/permission`,
        { mode: "edits" },
        APPROVAL_HEADERS
      );
      report.assertToBe(true, modeRes.status < 300, "parent mode edits");
      script(
        "palpha",
        {
          toolCalls: [
            {
              id: "call-spawn-c40",
              name: "subagent_spawn",
              arguments: JSON.stringify({
                agent: agent.callName,
                prompt: "write the file",
              }),
            },
          ],
          finishReason: "tool-calls",
        },
        { text: "C40_PARENT_DONE", finishReason: "stop" }
      );
      script(
        "pbravo",
        {
          toolCalls: [
            {
              id: "call-write-c40",
              name: "fs_write",
              arguments: JSON.stringify({
                path: "agent-call-c40.txt",
                content: "written by agent",
              }),
            },
          ],
          finishReason: "tool-calls",
        },
        { text: "C40_AGENT_DONE", finishReason: "stop" }
      );

      const api = await sessionsApi(ctx.server);
      const sent = await postJson(
        `${base}/sessions/${encodeURIComponent(parent)}/messages`,
        { content: `@agent:${agent.callName} write the file` }
      );
      expect(sent.status, sent.text).toBe(201);
      await api.whenIdle(parent);
      report.assertToBe(undefined, api.failureOf(parent), "parent turn failure");
      const children = await ctx.subagents.childrenOf(parent);
      report.assertToBe(1, children.length, "one child for C40");
      await waitFor(
        async () => ctx.subagents.isActive(children[0].childSessionId),
        (active) => !active,
        10000,
        20
      );

      const agentCalls = calls.filter((call) => call.provider === "pbravo");
      report.assertToBe(2, agentCalls.length, "agent provider flow calls");
      const first = agentCalls[0];
      report.assertToBe("pbravo", first.provider, "agent provider");
      report.assertToBe("pbravo-model", first.model, "agent model");
      report.assertToBe(777, first.maxTokens, "agent output limit");
      report.assertToBe("high", first.effort, "agent effort");
      report.assertToEqual(
        ["fs_write"],
        first.tools,
        "agent tool list"
      );
      report.assertToContain(
        first.system,
        "C40_PERSONA",
        "agent system text enters the call"
      );
      report.assertToBe(
        true,
        existsSync(join(workspaceDir, "agent-call-c40.txt")),
        "agent writes in the workspace of the caller"
      );
      const child = await ctx.sessions.getSession(children[0].childSessionId);
      report.assertToBe(
        workspaceId,
        child.workspaceId,
        "child inherits the caller workspace"
      );
      const childMode = await request<Record<string, any>>(
        `${base}/sessions/${encodeURIComponent(child.sessionId)}/permission`
      );
      report.assertToBe(
        "edits",
        childMode.body.mode,
        "agent full under caller edits stays edits"
      );

      // Caller full, agent agent: the child asks; the approval shows in the caller.
      calls.length = 0;
      scripts.clear();
      const asking = await createAgent({
        name: "C40 Asking",
        description: "Asks before writing",
        persona: "ASKING_PERSONA",
        provider: "pbravo",
        model: "pbravo-model",
        toolsMode: "only",
        tools: ["fs_write"],
        approvalMode: "agent",
      });
      const fullParent = await createSession({
        title: "c40 full parent",
        workspaceId,
      });
      const fullMode = await postJson(
        `${base}/sessions/${encodeURIComponent(fullParent)}/permission`,
        { mode: "full" },
        APPROVAL_HEADERS
      );
      report.assertToBe(true, fullMode.status < 300, "parent mode full");
      script(
        "palpha",
        {
          toolCalls: [
            {
              id: "call-spawn-c40-ask",
              name: "subagent_spawn",
              arguments: JSON.stringify({
                agent: asking.callName,
                prompt: "write with approval",
              }),
            },
          ],
          finishReason: "tool-calls",
        },
        { text: "C40_ASK_DONE", finishReason: "stop" }
      );
      script(
        "pbravo",
        {
          toolCalls: [
            {
              id: "call-write-c40-ask",
              name: "fs_write",
              arguments: JSON.stringify({
                path: "agent-call-c40-ask.txt",
                content: "approved write",
              }),
            },
          ],
          finishReason: "tool-calls",
        },
        { text: "C40_ASK_AGENT_DONE", finishReason: "stop" }
      );
      const askSent = await postJson(
        `${base}/sessions/${encodeURIComponent(fullParent)}/messages`,
        { content: `@agent:${asking.callName} write with approval` }
      );
      expect(askSent.status, askSent.text).toBe(201);
      const approval = await answerApproval(fullParent, true);
      report.assertToBe("fs_write", approval.tool, "approval shows in caller");
      await api.whenIdle(fullParent);
      report.assertToBe(
        undefined,
        api.failureOf(fullParent),
        "approval turn failure"
      );
      const askingChildren = await ctx.subagents.childrenOf(fullParent);
      report.assertToBe(1, askingChildren.length, "one asking child for C40");
      await waitFor(
        async () => ctx.subagents.isActive(askingChildren[0].childSessionId),
        (active) => !active,
        10000,
        20
      );
      report.assertToBe(
        true,
        existsSync(join(workspaceDir, "agent-call-c40-ask.txt")),
        "approved agent write lands in caller workspace"
      );

      await submitReport(reporter, report, {
        data: { agentCalls: agentCalls.length, approval: approval.tool },
      });
    }
  );

  void itReportsOnFailure(
    "the model sees who it may call",
    async () => {
      const report = newReport();
      const before = ctx.tools
        .list()
        .find((definition) => definition.name === "subagent_spawn");
      report.assertToBe(
        false,
        Object.prototype.hasOwnProperty.call(
          before?.parameters?.properties ?? {},
          "agent"
        ),
        "no agent argument before any agent exists"
      );
      report.assertToContain(
        String(before?.description ?? ""),
        "Delegate one task",
        "the old description before any agent exists"
      );

      const agents: any[] = [];
      for (let index = 1; index <= 51; index += 1) {
        const label = `Visible Agent ${String(index).padStart(2, "0")}`;
        agents.push(
          await createAgent({
            name: label,
            description: `Description ${String(index).padStart(2, "0")} {{ignored}}`,
            persona: "visible",
            provider: "palpha",
            model: "palpha-model",
          })
        );
      }
      const hidden = await createAgent({
        name: "No Description Agent",
        persona: "hidden",
        provider: "palpha",
        model: "palpha-model",
      });
      const definition = ctx.tools
        .list()
        .find((tool) => tool.name === "subagent_spawn");
      const properties = definition?.parameters?.properties ?? {};
      report.assertToBe(
        true,
        Object.prototype.hasOwnProperty.call(properties, "agent"),
        "agent argument appears with registered agents"
      );
      const description = String(definition?.description ?? "");
      const expected = [...agents]
        .sort((left, right) => left.callName.localeCompare(right.callName))
        .slice(0, 50)
        .map((agent) => agent.callName);
      const missingIfShown = [...agents]
        .sort((left, right) => left.callName.localeCompare(right.callName))
        .slice(50)
        .map((agent) => agent.callName);
      for (const callName of expected) {
        report.assertToContain(
          description,
          callName,
          `listed agent ${callName}`
        );
      }
      for (const callName of missingIfShown) {
        report.assertToBe(
          false,
          description.includes(`- ${callName}:`),
          `the fifty-first agent ${callName} is left out`
        );
      }
      report.assertToBe(
        false,
        description.includes(`- ${hidden.callName}:`),
        "an agent without description is not listed"
      );
      report.assertToBe(
        false,
        description.includes("{{"),
        "roster text has no template braces"
      );
      const listed = expected.filter((callName) =>
        description.includes(`- ${callName}:`)
      );
      report.assertToEqual(50, listed.length, "at most fifty agents listed");
      const positions = expected.map((callName) =>
        description.indexOf(`- ${callName}:`)
      );
      report.assertToBe(
        true,
        positions.every((position, index) => index === 0 || position > positions[index - 1]),
        "agents are listed in alphabetical order"
      );
      for (const entry of ctx.agentCalls.list()) {
        report.assertToBe(
          typeof entry.callName === "string" && entry.callName.length > 0,
          true,
          `call name for ${entry.name}`
        );
      }

      await submitReport(reporter, report, {
        data: { listed: listed.length, hidden: hidden.callName },
      });
    }
  );

  void itReportsOnFailure(
    "an unknown agent opens nothing",
    async () => {
      const report = newReport();
      const known = await createAgent({
        name: "C42 Known",
        description: "Known agent",
        persona: "known",
        provider: "palpha",
        model: "palpha-model",
      });
      const parent = await createSession({ title: "c42 parent" });
      const beforeChildren = await ctx.subagents.childrenOf(parent);
      const unknown = await ctx.tools.execute(parent, [
        {
          id: "call-unknown-c42",
          name: "subagent_spawn",
          args: { prompt: "nothing", agent: "no-such-agent" },
        },
      ]);
      report.assertToBe(true, unknown[0].isError, "unknown agent is refused");
      report.assertToContain(
        unknown[0].content,
        known.callName,
        "refusal names the agents that exist"
      );
      report.assertToEqual(
        beforeChildren.length,
        (await ctx.subagents.childrenOf(parent)).length,
        "unknown agent opens nothing"
      );

      const forbidden = await ctx.tools.execute(parent, [
        {
          id: "call-forbidden-c42",
          name: "subagent_spawn",
          args: {
            prompt: "nothing",
            agent: known.callName,
            model: "palpha-model",
          },
        },
      ]);
      report.assertToBe(true, forbidden[0].isError, "model with agent refused");
      report.assertToContain(
        forbidden[0].content,
        "model",
        "refusal names the argument"
      );
      report.assertToEqual(
        beforeChildren.length,
        (await ctx.subagents.childrenOf(parent)).length,
        "refused argument opens nothing"
      );

      script("palpha", { text: "child answer", finishReason: "stop" });
      const called = await ctx.subagents.spawn({
        parentSessionId: parent,
        prompt: "run once",
        agentProfileId: known.id,
      });
      script("palpha", { text: "nested attempt", finishReason: "stop" });
      const nested = await ctx.tools.execute(called.childSessionId, [
        {
          id: "call-nested-c42",
          name: "subagent_spawn",
          args: { prompt: "another", agent: known.callName },
        },
      ]);
      report.assertToBe(true, nested[0].isError, "called agent cannot call another");
      report.assertToContain(
        nested[0].content,
        "cannot call another agent",
        "refusal explains the agent chain"
      );
      report.assertToEqual(
        1,
        (await ctx.subagents.childrenOf(parent)).length,
        "nested call opens no second child"
      );
      report.assertToEqual(
        0,
        (await ctx.subagents.childrenOf(called.childSessionId)).length,
        "the called agent has no child"
      );

      await submitReport(reporter, report, {
        data: { unknown: unknown[0].content, nested: nested[0].content },
      });
    }
  );

  void itReportsOnFailure(
    "the agent ends and goes on with who called",
    async () => {
      const report = newReport();
      const agent = await createAgent({
        name: "C43 Reviewer",
        description: "Published reviewer",
        persona: "C43_PUBLISHED_PERSONA",
        provider: "pbravo",
        model: "pbravo-model",
      });
      await ctx.profiles.publish(agent.id);
      await ctx.profiles.update(agent.id, { persona: "C43_DRAFT_PERSONA" });

      // Stop of the caller ends the running agent.
      const stopParent = await createSession({ title: "c43 stop parent" });
      script(
        "palpha",
        {
          toolCalls: [
            {
              id: "call-spawn-c43-stop",
              name: "subagent_spawn",
              arguments: JSON.stringify({
                agent: agent.callName,
                prompt: "slow work",
              }),
            },
          ],
          finishReason: "tool-calls",
        },
        { text: "stop parent done", delayMs: 30000, finishReason: "stop" }
      );
      script("pbravo", {
        text: "slow answer",
        delayMs: 30000,
        finishReason: "stop",
      });
      const api = await sessionsApi(ctx.server);
      const stopSent = await postJson(
        `${base}/sessions/${encodeURIComponent(stopParent)}/messages`,
        { content: `@agent:${agent.callName} slow work` }
      );
      expect(stopSent.status, stopSent.text).toBe(201);
      const stopChild = await waitFor(
        async () => ctx.subagents.activeDescendants(stopParent),
        (list) => list.length > 0,
        10000,
        20
      );
      const stopCancel = await postJson(
        `${base}/sessions/${encodeURIComponent(stopParent)}/turns/current/cancel`,
        {}
      );
      report.assertToBe(true, stopCancel.status < 300, "stop caller accepted");
      await waitFor(
        async () => ctx.subagents.isActive(stopChild[0].id),
        (active) => !active,
        10000,
        20
      );
      report.assertToBe(
        false,
        ctx.subagents.isActive(stopChild[0].id),
        "stopping the caller ends the agent"
      );
      report.assertToBe(
        true,
        (await historyOf(stopChild[0].id)).some(
          (event) =>
            event.type === "subagent/end" &&
            (event.payload as Record<string, any>)?.cancelled === true
        ),
        "stopped agent ends as cancelled"
      );
      await api.whenIdle(stopParent);

      // Archive of the caller ends the running agent.
      calls.length = 0;
      scripts.clear();
      const archiveParent = await createSession({
        title: "c43 archive parent",
        workspaceId,
      });
      script(
        "palpha",
        {
          toolCalls: [
            {
              id: "call-spawn-c43-archive",
              name: "subagent_spawn",
              arguments: JSON.stringify({
                agent: agent.callName,
                prompt: "slow archived work",
              }),
            },
          ],
          finishReason: "tool-calls",
        },
        { text: "archive parent done", finishReason: "stop" }
      );
      script("pbravo", {
        text: "slow archive answer",
        delayMs: 30000,
        finishReason: "stop",
      });
      const archiveSent = await postJson(
        `${base}/sessions/${encodeURIComponent(archiveParent)}/messages`,
        { content: `@agent:${agent.callName} slow archived work` }
      );
      expect(archiveSent.status, archiveSent.text).toBe(201);
      const archiveChild = await waitFor(
        async () => ctx.subagents.activeDescendants(archiveParent),
        (list) => list.length > 0,
        10000,
        20
      );
      const archived = await postJson(
        `${base}/workspaces/sessions/${encodeURIComponent(archiveParent)}/archive`,
        { stopActivity: true }
      );
      report.assertToBe(true, archived.status < 300, "archive caller accepted");
      await waitFor(
        async () => ctx.subagents.isActive(archiveChild[0].id),
        (active) => !active,
        10000,
        20
      );
      report.assertToBe(
        false,
        ctx.subagents.isActive(archiveChild[0].id),
        "archiving the caller ends the agent"
      );
      await api.whenIdle(archiveParent);

      // subagent_message continues the same agent and frozen version.
      calls.length = 0;
      scripts.clear();
      const parent = await createSession({ title: "c43 follow parent" });
      script(
        "palpha",
        {
          toolCalls: [
            {
              id: "call-spawn-c43-follow",
              name: "subagent_spawn",
              arguments: JSON.stringify({
                agent: agent.callName,
                prompt: "first task",
              }),
            },
          ],
          finishReason: "tool-calls",
        },
        { text: "follow parent done", finishReason: "stop" }
      );
      script("pbravo", { text: "FIRST_AGENT_REPLY", finishReason: "stop" });
      const firstSent = await postJson(
        `${base}/sessions/${encodeURIComponent(parent)}/messages`,
        { content: `@agent:${agent.callName} first task` }
      );
      expect(firstSent.status, firstSent.text).toBe(201);
      await api.whenIdle(parent);
      const children = await ctx.subagents.childrenOf(parent);
      report.assertToBe(1, children.length, "one child before continuation");
      const childId = children[0].childSessionId;
      await waitFor(
        async () => ctx.subagents.isActive(childId),
        (active) => !active,
        10000,
        20
      );
      const childRow = await ctx.sessions.getSession(childId);
      report.assertToBe(agent.id, childRow.agentProfileId, "child marked with agent");
      report.assertToBe(1, childRow.agentRevision, "child keeps published revision");
      const sessionsBefore = (await ctx.sessions.listSessions()).length;
      calls.length = 0;
      script("pbravo", { text: "SECOND_AGENT_REPLY", finishReason: "stop" });
      const continued = await ctx.tools.execute(parent, [
        {
          id: "call-message-c43",
          name: "subagent_message",
          args: { sessionId: childId, message: "follow up" },
        },
      ]);
      report.assertToBe(false, continued[0].isError, "subagent_message accepted");
      report.assertToContain(
        continued[0].content,
        "SECOND_AGENT_REPLY",
        "continued agent answer returns"
      );
      report.assertToEqual(
        sessionsBefore,
        (await ctx.sessions.listSessions()).length,
        "continuation opens no new conversation"
      );
      const after = await ctx.sessions.getSession(childId);
      report.assertToBe(1, after.agentRevision, "continued child keeps revision");
      const followCall = calls.filter((call) => call.provider === "pbravo").at(-1);
      report.assertToContain(
        String(followCall?.system ?? ""),
        "C43_PUBLISHED_PERSONA",
        "continuation keeps the published version"
      );
      report.assertToBe(
        false,
        String(followCall?.system ?? "").includes("C43_DRAFT_PERSONA"),
        "continuation does not take the changed draft"
      );

      await submitReport(reporter, report, {
        data: {
          stopChild: stopChild[0].id,
          archiveChild: archiveChild[0].id,
          followChild: childId,
        },
      });
    }
  );

  void itReportsOnFailure(
    "a called agent has no step cap of its own",
    async () => {
      const report = newReport();
      const agent = await createAgent({
        name: "C44 Stepper",
        persona: "C44_PERSONA",
        provider: "pbravo",
        model: "pbravo-model",
      });
      const parent = await createSession({ title: "c44 parent" });
      script("pbravo", { text: "C44_ANSWER", finishReason: "stop" });
      const result = await ctx.subagents.spawn({
        parentSessionId: parent,
        prompt: "work",
        agentProfileId: agent.id,
        maxSteps: 8,
      });
      report.assertToBe("stop", result.finishReason, "turn finished");
      report.assertToContain("C44_ANSWER", result.content, "agent answered");
      report.assertToEqual(
        1,
        result.steps,
        "one step of the normal conversation limit is allowed"
      );
      await submitReport(reporter, report, {
        data: { steps: result.steps, finishReason: result.finishReason },
      });
    }
  );

  void itReportsOnFailure(
    "a called agent runs past eight steps to its thirteenth step",
    async () => {
      const report = newReport();
      const agent = await createAgent({
        name: "C48 Looper",
        persona: "C48_PERSONA",
        provider: "pbravo",
        model: "pbravo-model",
        toolsMode: "only",
        tools: ["fs_list"],
      });
      const parent = await createSession({ title: "c48 parent", workspaceId });
      script(
        "palpha",
        {
          toolCalls: [
            {
              id: "call-spawn-c48",
              name: "subagent_spawn",
              arguments: JSON.stringify({
                agent: agent.callName,
                prompt: "keep going",
              }),
            },
          ],
          finishReason: "tool-calls",
        },
        { text: "C48_DONE", finishReason: "stop" }
      );
      script(
        "pbravo",
        ...Array.from({ length: 12 }, (_, index) => ({
          text: `partial ${index}`,
          toolCalls: [
            { id: `step-${index}`, name: "fs_list", arguments: "{}" },
          ],
          finishReason: "tool-calls" as const,
        })),
        { text: "C48_FINAL", finishReason: "stop" }
      );
      await ctx.loop.runTurn(parent, `@agent:${agent.callName} go`);
      const children = await ctx.subagents.childrenOf(parent);
      report.assertToBe(1, children.length, "one child opened");
      const childId = children[0].childSessionId;
      await waitFor(
        async () => ctx.subagents.isActive(childId),
        (active) => !active,
        10000,
        20
      );
      const childEvents = await historyOf(childId);
      const ended = childEvents.find((event) => event.type === "subagent/end");
      report.assertToBe(
        "stop",
        (ended?.payload as Record<string, any>)?.finishReason,
        "the agent finished by itself"
      );
      report.assertToBe(
        13,
        (ended?.payload as Record<string, any>)?.steps,
        "the agent used thirteen steps"
      );
      const callsToAgent = calls.filter((call) => call.provider === "pbravo");
      report.assertToBe(13, callsToAgent.length, "thirteen model calls");
      report.assertToContain(
        callsToAgent.at(-1)?.messages?.map((message) => JSON.stringify(message)).join(" ") ?? "",
        "partial 11",
        "the agent carried its earlier steps"
      );
      await submitReport(reporter, report, {
        data: {
          finishReason: (ended?.payload as Record<string, any>)?.finishReason,
          steps: (ended?.payload as Record<string, any>)?.steps,
        },
      });
    }
  );

  void itReportsOnFailure(
    "a called agent is narrowed to what its caller may use",
    async () => {
      const report = newReport();
      setRemoteAccessSetting("limited");
      const agent = await createAgent({
        name: "C45 Wide",
        persona: "C45_PERSONA",
        provider: "pbravo",
        model: "pbravo-model",
        approvalMode: "full",
      });
      const parent = await runWithDeviceOrigin(true, () =>
        ctx.sessions.createSession({ title: "c45 device parent", workspaceId })
      );
      await ctx.presets.select(parent.sessionId, "auto");
      script("pbravo", { text: "C45_ANSWER", finishReason: "stop" });
      const result = await ctx.subagents.spawn({
        parentSessionId: parent.sessionId,
        prompt: "work",
        agentProfileId: agent.id,
      });
      report.assertToBe("stop", result.finishReason, "agent turn finished");
      report.assertToContain("C45_ANSWER", result.content, "agent answered");
      const effective = await ctx.presets.effective(result.childSessionId);
      report.assertToBe("auto", effective.preset, "child narrowed to caller mode");
      await submitReport(reporter, report, {
        data: { finishReason: result.finishReason, mode: effective.preset },
      });
    }
  );

  void itReportsOnFailure(
    "the agent text and the instruction switch travel with the request",
    async () => {
      const report = newReport();
      const agent = await createAgent({
        name: "C46 Plain",
        persona: "C46_PERSONA",
        provider: "pbravo",
        model: "pbravo-model",
        projectInstructions: false,
      });
      const parent = await createSession({ title: "c46 parent" });
      script("pbravo", { text: "C46_ANSWER", finishReason: "stop" });
      await ctx.subagents.spawn({
        parentSessionId: parent,
        prompt: "work",
        agentProfileId: agent.id,
      });
      const call = calls.filter((entry) => entry.provider === "pbravo").at(-1);
      report.assertToContain(
        String(call?.agentInstructions ?? ""),
        "C46_PERSONA",
        "agent text travels apart from the harness prompt"
      );
      report.assertToBe(
        false,
        call?.projectInstructions,
        "project instruction switch travels with the request"
      );
      await submitReport(reporter, report, {
        data: {
          agentInstructions: call?.agentInstructions,
          projectInstructions: call?.projectInstructions,
        },
      });
    }
  );

  void itReportsOnFailure(
    "two agents asked together run at the same time",
    async () => {
      const report = newReport();
      const settings = ctx.tools.settings();
      report.assertToBe(
        1,
        settings.maxConcurrent,
        "the default tool pipeline runs one call at a time"
      );
      const one = await createAgent({
        name: "C47 One",
        persona: "one",
        provider: "pbravo",
        model: "pbravo-model",
      });
      const two = await createAgent({
        name: "C47 Two",
        persona: "two",
        provider: "pbravo",
        model: "pbravo-model",
      });
      const parent = await createSession({ title: "c47 parent" });
      script(
        "palpha",
        {
          toolCalls: [
            {
              id: "call-spawn-c47-one",
              name: "subagent_spawn",
              arguments: JSON.stringify({ agent: one.callName, prompt: "one" }),
            },
            {
              id: "call-spawn-c47-two",
              name: "subagent_spawn",
              arguments: JSON.stringify({ agent: two.callName, prompt: "two" }),
            },
          ],
          finishReason: "tool-calls",
        },
        { text: "C47_DONE", finishReason: "stop" }
      );
      script(
        "pbravo",
        { text: "C47_ONE", delayMs: 600, finishReason: "stop" },
        { text: "C47_TWO", delayMs: 600, finishReason: "stop" }
      );
      const started = Date.now();
      await ctx.loop.runTurn(parent, "call both");
      const children = await ctx.subagents.childrenOf(parent);
      report.assertToBe(2, children.length, "two children opened");
      await waitFor(
        async () =>
          children.filter((child) =>
            ctx.subagents.isActive(child.childSessionId)
          ).length,
        (active) => active === 0,
        10000,
        20
      );
      const elapsed = Date.now() - started;
      const replies = calls.filter((call) => call.provider === "pbravo");
      report.assertToBe(2, replies.length, "two agent calls ran");
      report.assertToBe(
        true,
        elapsed < 1000,
        `the two calls shared the time (${elapsed} ms)`
      );
      await submitReport(reporter, report, {
        data: { elapsed, agents: replies.length },
      });
    }
  );

  void itReportsOnFailure(
    "an ordinary subagent still answers in the same turn",
    async () => {
      const report = newReport();
      const parent = await createSession({ title: "plain spawn parent" });
      script(
        "palpha",
        {
          toolCalls: [
            {
              id: "call-plain-spawn",
              name: "subagent_spawn",
              arguments: JSON.stringify({ prompt: "answer plainly" }),
            },
          ],
          finishReason: "tool-calls",
        },
        { text: "PLAIN_CHILD_ANSWER", finishReason: "stop" },
        { text: "PLAIN_PARENT_FINAL", finishReason: "stop" }
      );
      await ctx.loop.runTurn(parent, "call a plain subagent");
      const events = await historyOf(parent);
      const toolResult = events.find(
        (event) =>
          event.type === "tool/result" &&
          (event.payload as Record<string, any>)?.call?.name ===
            "subagent_spawn"
      );
      const content = String(
        (toolResult?.payload as Record<string, any>)?.result?.content ?? ""
      );
      report.assertToContain(
        content,
        "PLAIN_CHILD_ANSWER",
        "the plain subagent answer returns in the tool result"
      );
      report.assertToBe(
        false,
        content.includes('"asked"'),
        "a plain subagent is not left to answer later"
      );
      report.assertToBe(
        true,
        events.some(
          (event) =>
            event.type === "assistant/message" &&
            JSON.stringify(event.payload).includes("PLAIN_PARENT_FINAL")
        ),
        "the parent turn goes on after the plain subagent"
      );
      const wakes = events.filter(
        (event) =>
          event.type === "user/message" &&
          (event.payload as Record<string, any>)?.source?.kind === "consult"
      );
      report.assertToBe(0, wakes.length, "no later answer wakes the caller");
      await submitReport(reporter, report, {
        data: { content: content.slice(0, 120) },
      });
    }
  );

  void itReportsOnFailure(
    "the stop of the conversation stops its agents and nothing starts again",
    async () => {
      const report = newReport();
      const agent = await createAgent({
        name: "C49 Stopper",
        description: "Slow agent",
        persona: "C49_PERSONA",
        provider: "pbravo",
        model: "pbravo-model",
      });
      const parent = await createSession({ title: "c49 stop parent" });
      script(
        "palpha",
        {
          toolCalls: [
            {
              id: "call-spawn-c49",
              name: "subagent_spawn",
              arguments: JSON.stringify({
                agent: agent.callName,
                prompt: "slow work",
              }),
            },
          ],
          finishReason: "tool-calls",
        },
        { text: "c49 parent done", delayMs: 30000, finishReason: "stop" }
      );
      script("pbravo", {
        text: "c49 slow answer",
        delayMs: 30000,
        finishReason: "stop",
      });
      const api = await sessionsApi(ctx.server);
      const sent = await postJson(
        `${base}/sessions/${encodeURIComponent(parent)}/messages`,
        { content: `@agent:${agent.callName} slow work` }
      );
      report.assertToBe(201, sent.status, "message accepted");
      const children = await waitFor(
        async () => ctx.subagents.activeDescendants(parent),
        (list) => list.length > 0,
        10000,
        20
      );
      const childId = children[0].id;
      const cancel = await postJson(
        `${base}/sessions/${encodeURIComponent(parent)}/turns/current/cancel`,
        {}
      );
      report.assertToBe(true, cancel.status < 300, "stop accepted");
      await waitFor(
        async () => ctx.subagents.isActive(childId),
        (active) => !active,
        10000,
        20
      );
      report.assertToBe(
        false,
        ctx.subagents.isActive(childId),
        "the stop of the conversation stops its agent"
      );
      report.assertToBe(
        true,
        (await historyOf(childId)).some(
          (event) =>
            event.type === "subagent/end" &&
            (event.payload as Record<string, any>)?.cancelled === true
        ),
        "the agent ends as cancelled"
      );
      await api.whenIdle(parent);
      await sleep(150);
      const events = await historyOf(parent);
      const wakes = events.filter(
        (event) =>
          event.type === "user/message" &&
          (event.payload as Record<string, any>)?.source?.kind === "consult"
      );
      report.assertToBe(0, wakes.length, "the stopped conversation is not woken");
      report.assertToBe(
        false,
        ctx.sessions.isTurnRunning(parent),
        "nothing starts again in the stopped conversation"
      );
      await submitReport(reporter, report, { data: { childId } });
    }
  );
});
