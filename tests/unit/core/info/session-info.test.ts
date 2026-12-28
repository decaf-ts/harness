import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { Adapter, Context } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { JobRegistry, McpError } from "@decaf-ts/integrations";
import {
  connectorFailureMessage,
  loadPackagedMcpModule,
  registerMcpBundle,
  type McpConnectorFailure,
  type McpModuleLike,
  type McpModuleLoader,
  type McpServerConfigLike,
  type McpServerViewLike,
} from "../../../../src/backend/core/tools/McpToolBridge";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { SessionInfoService } from "../../../../src/backend/core/info/SessionInfoService";
import { SessionTaskSource } from "../../../../src/backend/core/info/SessionTaskSource";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../../src/backend/core/prompt/SystemPromptService";
import { registerContextLoaders } from "../../../../src/backend/core/context/wiring";
import { conversationInstructionLoader } from "../../../../src/backend/core/context/instructions";
import { realTarget } from "../../../../src/backend/core/tools/FileSystemService";
import type { LlmServiceLike } from "../../../../src/backend/core/agent/AgentLoopService";
import type {
  LlmRequest,
  LlmResponse,
} from "../../../../src/backend/core/llm/LlmService";
import {
  HarnessJobService,
  type JobModuleLoader,
  type JobOutcomeLike,
} from "../../../../src/backend/core/tools/builtin/job.service";
import {
  bootSubagentGraph,
  teardownSubagentGraph,
  waitUntil,
  type SubagentTestGraph,
} from "../subagent/support";
import { removeDir, sleep, tempDir } from "../tools/support";
import { afterEach, describe, expect, it, vi } from "vitest";

const FIXTURE = join(
  process.cwd(),
  "tests/integration/core/mcp/fixtures/mcp-server.cjs"
);

function registry(): ToolRegistry {
  const tools = new ToolRegistry();
  tools.configure({
    guardMode: "auto",
    workspaceRoot: process.cwd(),
    maxConcurrent: 1,
  });
  return tools;
}

function serverConfig(
  serverName: string,
  extra: Record<string, unknown> = {}
): McpServerConfigLike {
  return {
    transport: "stdio",
    serverName,
    command: process.execPath,
    args: [],
    startupTimeoutMs: 15_000,
    ...extra,
  };
}

/** A manager fake that records failed views the way the packaged manager does. */
function failingLoader(errors: Record<string, unknown>): McpModuleLoader {
  return async () => {
    const views = new Map<string, McpServerViewLike>();
    class FakeManager {
      async addServer(config: McpServerConfigLike): Promise<McpServerViewLike> {
        const error = errors[config.serverName];
        if (error !== undefined) {
          views.set(config.serverName, {
            name: config.serverName,
            transport: config.transport,
            enabled: true,
            status: {
              state: "failed",
              toolCount: 0,
              lastError: error instanceof Error ? error.message : String(error),
            },
          });
          throw error;
        }
        const view: McpServerViewLike = {
          name: config.serverName,
          transport: config.transport,
          enabled: true,
          status: { state: "connected", toolCount: 0 },
        };
        views.set(config.serverName, view);
        return view;
      }
      async removeServer(): Promise<void> {}
      async enableServer(): Promise<McpServerViewLike> {
        return {} as McpServerViewLike;
      }
      async disableServer(): Promise<McpServerViewLike> {
        return {} as McpServerViewLike;
      }
      async restartServer(): Promise<McpServerViewLike> {
        return {} as McpServerViewLike;
      }
      listServers(): McpServerViewLike[] {
        return [...views.values()];
      }
      getServer(name: string): McpServerViewLike | undefined {
        return views.get(name);
      }
      listTools(): [] {
        return [];
      }
      async callTool(): Promise<Record<string, never>> {
        return {};
      }
      async dispose(): Promise<void> {}
    }
    return {
      McpManager: FakeManager as unknown as McpModuleLike["McpManager"],
    };
  };
}

function captureLogs(): { lines: string[]; restore: () => void } {
  const lines: string[] = [];
  const spies = (["log", "info", "warn", "error", "debug"] as const).map(
    (method) =>
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        lines.push(args.map((value) => String(value)).join(" "));
      })
  );
  return {
    lines,
    restore: () => {
      for (const spy of spies) spy.mockRestore();
    },
  };
}


interface PendingTurn {
  readonly text: string;
  readonly resolve: (response: LlmResponse) => void;
  readonly reject: (error: unknown) => void;
}

/** LLM double whose requests stay pending until released or aborted. */
class ControlledLlm implements LlmServiceLike {
  readonly modelName = "mock-model";
  private readonly pending: PendingTurn[] = [];

  stream(request: LlmRequest): Promise<LlmResponse> {
    return new Promise<LlmResponse>((resolve, reject) => {
      const entry: PendingTurn = {
        text: JSON.stringify(request.messages ?? []),
        resolve,
        reject,
      };
      this.pending.push(entry);
      request.signal?.addEventListener(
        "abort",
        () => {
          const index = this.pending.indexOf(entry);
          if (index >= 0) this.pending.splice(index, 1);
          reject(new Error("aborted"));
        },
        { once: true }
      );
    });
  }

  has(marker: string): boolean {
    return this.pending.some((entry) => entry.text.includes(marker));
  }

  get waiting(): number {
    return this.pending.length;
  }

  private respond(entry: PendingTurn): void {
    entry.resolve({
      message: {
        id: `assistant-${randomUUID()}`,
        role: "assistant",
        content: "done",
      },
      usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
      finishReason: "stop",
      logprobs: [],
    });
  }

  release(marker: string): void {
    const index = this.pending.findIndex((entry) => entry.text.includes(marker));
    if (index < 0) throw new Error(`No pending turn for ${marker}`);
    const [entry] = this.pending.splice(index, 1);
    this.respond(entry);
  }

  releaseAll(): void {
    for (const entry of [...this.pending]) {
      const index = this.pending.indexOf(entry);
      if (index >= 0) this.pending.splice(index, 1);
      this.respond(entry);
    }
  }
}

interface ControlledJob {
  append(text: string): void;
  updateProgress(line: string): void;
  settle(status?: JobOutcomeLike["status"]): void;
}

/** Real job registry over a spec whose process is driven by the test. */
function controlledJobLoader(): {
  loader: JobModuleLoader;
  controls: Map<string, ControlledJob>;
} {
  const controls = new Map<string, ControlledJob>();
  const loader: JobModuleLoader = async () => ({
    JobRegistry,
    createCommandSpec: (input) => ({
      kind: input.kind ?? "command",
      label: input.label ?? input.argv.join(" "),
      owner: input.owner,
      run: (job) => {
        let settle!: (outcome: JobOutcomeLike) => void;
        const done = new Promise<JobOutcomeLike>((resolve) => {
          settle = resolve;
        });
        controls.set(job.id, {
          append: (text) => job.append(text),
          updateProgress: (line) => job.updateProgress(line),
          settle: (status = "completed") => settle({ status }),
        });
        return { cancel: () => undefined, done };
      },
    }),
  });
  return { loader, controls };
}

interface TasksFixture {
  llm: ControlledLlm;
  graph: SubagentTestGraph;
  jobs: HarnessJobService;
  controls: Map<string, ControlledJob>;
  info: SessionInfoService;
  runs: Array<Promise<unknown>>;
  cleanup: () => Promise<void>;
}

async function setupTasks(options: { maxDepth?: number } = {}): Promise<TasksFixture> {
  const llm = new ControlledLlm();
  const graph = await bootSubagentGraph({
    llm,
    maxDepth: options.maxDepth ?? 1,
  });
  const { loader, controls } = controlledJobLoader();
  const jobs = new HarnessJobService();
  const seam = jobs as unknown as { loader: JobModuleLoader; modulePromise: unknown };
  seam.loader = loader;
  seam.modulePromise = undefined;
  const info = new SessionInfoService();
  const detach = info.initialize({
    sessions: graph.sessions,
    subagents: graph.subagents,
    jobs,
  });
  const runs: Array<Promise<unknown>> = [];
  const cleanup = async () => {
    for (const run of runs) run.catch(() => undefined);
    llm.releaseAll();
    await Promise.allSettled(runs);
    for (const control of controls.values()) control.settle("killed");
    await jobs.dispose();
    detach();
    teardownSubagentGraph(graph);
  };
  return { llm, graph, jobs, controls, info, runs, cleanup };
}

function jobError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === 404
  );
}


function posix(path: string): string {
  return path.split(sep).join("/");
}

async function loadIncludedInstructions(options: {
  workspaceRoot: string;
  homeDir: string;
  cwd?: string;
  maxBytes?: number;
  includeUserGlobal?: boolean;
}): Promise<{
  load: Awaited<ReturnType<typeof registerContextLoaders>>["instructions"];
  sessions: SessionLogService;
  cleanup: () => void;
}> {
  const alias = `harness-info-instructions-${randomUUID()}`;
  const bus = new EventBus();
  bus.clear();
  const sessions = new SessionLogService();
  await sessions.initialize({ adapter: "ram", alias });
  const prompts = new SystemPromptService();
  const disposers: Array<() => void> = [];
  const registered = await registerContextLoaders(
    {
      context: new Context(),
      bus,
      sessions,
      prompts,
      effect: (dispose: () => void) => {
        disposers.push(dispose);
      },
    },
    {
      workspaceRoot: options.workspaceRoot,
      cwd: options.cwd,
      timeZone: "UTC",
      enableTimeContext: false,
      enableFileReferenceContext: false,
      enableLatestReminder: false,
      instruction: {
        includeUserGlobal: options.includeUserGlobal ?? false,
        homeDir: options.homeDir,
        ...(options.maxBytes === undefined
          ? {}
          : { maxBytes: options.maxBytes }),
      },
    }
  );
  return {
    load: registered.instructions,
    sessions,
    cleanup: () => {
      while (disposers.length) disposers.pop()!();
      bus.clear();
      Adapter.unregister(alias);
    },
  };
}

describe("session info service (unit)", () => {
  const cleanups: Array<() => Promise<void> | void> = [];

  afterEach(async () => {
    while (cleanups.length) {
      await cleanups.pop()!();
    }
  });

  it("C1 a connector that fails does not stop the next", async () => {
    const tools = registry();
    const bundle = registerMcpBundle(tools, {
      configs: [
        serverConfig("dead", {
          args: ["-e", "process.exit(1)"],
          startupTimeoutMs: 10_000,
        }),
        serverConfig("echo", {
          args: [FIXTURE],
          env: { MCP_FIXTURE_ID: "echo" },
          toolCallTimeoutMs: 15_000,
        }),
      ],
      loader: loadPackagedMcpModule,
    });
    cleanups.push(() => bundle.dispose());

    const starting = bundle.connectors();
    expect(starting.connectors.map((connector) => connector.state)).toEqual([
      "connecting",
      "connecting",
    ]);

    await bundle.ready;
    const answer = bundle.connectors();
    expect(
      answer.connectors.map((connector) => [connector.name, connector.state])
    ).toEqual([
      ["dead", "failed"],
      ["echo", "connected"],
    ]);
    expect(answer.connectors[0].reason).toBe("connection");
    expect(tools.has("mcp__echo__echo")).toBe(true);
    expect(bundle.lastError()).toBeDefined();
  });

  it("C2 every failure has a reason of the list", async () => {
    const tools = registry();
    const errors: Record<string, unknown> = {
      timeout: new McpError("MCP_TIMEOUT", "request timed out"),
      connection: new McpError("MCP_CONNECTION_ERROR", "server exited"),
      protocol: new McpError("MCP_PROTOCOL_ERROR", "invalid initialize result"),
      refused: new McpError(
        "MCP_CONNECTION_ERROR",
        "MCP HTTP server responded 401: bad token"
      ),
      forbidden: new McpError(
        "MCP_CONNECTION_ERROR",
        "MCP HTTP server responded 403: forbidden"
      ),
      odd: new McpError("MCP_CANCELLED", "cancelled"),
      other: new Error("something else"),
    };
    const names = Object.keys(errors);
    const bundle = registerMcpBundle(tools, {
      configs: names.map((name) => serverConfig(name)),
      loader: failingLoader(errors),
    });
    cleanups.push(() => bundle.dispose());
    await bundle.ready;
    const byName = new Map(
      bundle.connectors().connectors.map((connector) => [connector.name, connector])
    );
    expect(byName.get("timeout")).toEqual({
      name: "timeout",
      state: "failed",
      reason: "timeout",
    });
    expect(byName.get("connection")?.reason).toBe("connection");
    expect(byName.get("protocol")?.reason).toBe("protocol");
    expect(byName.get("refused")).toEqual({
      name: "refused",
      state: "failed",
      reason: "refused",
      status: 401,
    });
    expect(byName.get("forbidden")).toEqual({
      name: "forbidden",
      state: "failed",
      reason: "refused",
      status: 403,
    });
    expect(byName.get("odd")?.reason).toBe("unknown");
    expect(byName.get("other")?.reason).toBe("unknown");
    for (const connector of byName.values()) {
      expect([
        "timeout",
        "connection",
        "protocol",
        "refused",
        "unavailable",
        "unknown",
      ]).toContain(connector.reason);
    }

    const unavailableTools = registry();
    const unavailable = registerMcpBundle(unavailableTools, {
      configs: [serverConfig("missing")],
      loader: async () => {
        throw new Error("package unavailable");
      },
    });
    cleanups.push(() => unavailable.dispose());
    await unavailable.ready.catch(() => undefined);
    expect(unavailable.connectors()).toEqual({
      connectors: [{ name: "missing", state: "failed", reason: "unavailable" }],
    });
  });

  it("C2b answers a refused name as failed and joins a padded name by its trimmed name", async () => {
    const tools = registry();
    const bundle = registerMcpBundle(tools, {
      configs: [
        serverConfig("my server", {
          args: [FIXTURE],
          env: { MCP_FIXTURE_ID: "bad" },
          toolCallTimeoutMs: 15_000,
        }),
        serverConfig(" padded ", {
          args: [FIXTURE],
          env: { MCP_FIXTURE_ID: "padded" },
          toolCallTimeoutMs: 15_000,
        }),
        serverConfig("ok", {
          args: [FIXTURE],
          env: { MCP_FIXTURE_ID: "ok" },
          toolCallTimeoutMs: 15_000,
        }),
      ],
      loader: loadPackagedMcpModule,
    });
    cleanups.push(() => bundle.dispose());
    await bundle.ready;
    expect(bundle.connectors().connectors).toEqual([
      { name: "my server", state: "failed", reason: "unknown" },
      { name: " padded ", state: "connected" },
      { name: "ok", state: "connected" },
    ]);
    expect(tools.has("mcp__padded__echo")).toBe(true);
    expect(tools.has("mcp__ok__echo")).toBe(true);
  });

  it("N4 tells apart two connectors with the same name", async () => {
    const tools = registry();
    const duplicate = {
      args: [FIXTURE],
      env: { MCP_FIXTURE_ID: "dup" },
      toolCallTimeoutMs: 15_000,
    };
    const bundle = registerMcpBundle(tools, {
      configs: [serverConfig("dup", duplicate), serverConfig("dup", duplicate)],
      loader: loadPackagedMcpModule,
    });
    cleanups.push(() => bundle.dispose());
    await bundle.ready;
    expect(bundle.connectors().connectors).toEqual([
      { name: "dup", state: "connected" },
      { name: "dup", state: "failed", reason: "unknown" },
    ]);
    expect(tools.has("mcp__dup__echo")).toBe(true);
  });

  it("C3 neither the answer nor the log holds a secret", async () => {
    const token = `secret-token-${randomUUID()}`;
    const address = `https://mcp.example.invalid/${token}`;
    const command = `/opt/mcp/${token}/server`;
    const config = serverConfig("leaky", {
      transport: "streamable-http",
      url: address,
      headers: { authorization: `Bearer ${token}` },
      env: { MCP_TOKEN: token },
      args: ["--token", token],
      command,
    });
    const error = new McpError(
      "MCP_CONNECTION_ERROR",
      `request to ${address} failed for ${token} (${command})`
    );
    const tools = registry();
    const capture = captureLogs();
    const bundle = registerMcpBundle(tools, {
      configs: [config],
      loader: failingLoader({ leaky: error }),
      onFailure: (failure: McpConnectorFailure) => {
        Logging.for("HarnessBaseBundle").error(connectorFailureMessage(failure));
      },
    });
    cleanups.push(() => bundle.dispose());
    try {
      await bundle.ready;
      const answer = JSON.stringify(bundle.connectors());
      const logged = capture.lines.join("\n");
      for (const secret of [token, address, command]) {
        expect(answer).not.toContain(secret);
        expect(logged).not.toContain(secret);
      }
      expect(capture.lines).toHaveLength(1);
      expect(capture.lines[0]).toContain("leaky");
      expect(capture.lines[0]).toContain("connection");
    } finally {
      capture.restore();
    }
  });

  it("C4 a connector that is off never starts", async () => {
    const dir = await tempDir("harness-mcp-off-");
    cleanups.push(() => removeDir(dir));
    const marker = join(dir, "started");
    const tools = registry();
    const script = `require("node:fs").writeFileSync(${JSON.stringify(marker)}, "x")`;
    const bundle = registerMcpBundle(tools, {
      configs: [
        serverConfig("off", {
          args: ["-e", script],
          enabled: false,
        }),
      ],
      loader: loadPackagedMcpModule,
    });
    cleanups.push(() => bundle.dispose());
    await bundle.ready;
    expect(bundle.connectors()).toEqual({
      connectors: [{ name: "off", state: "off" }],
    });
    await sleep(150);
    expect(await readFile(marker, "utf8").catch(() => undefined)).toBeUndefined();
  });

  it("C5 a setting that is not valid is said", async () => {
    const tools = registry();
    const capture = captureLogs();
    const bundle = registerMcpBundle(tools, {
      env: { HARNESS__MCP__SERVERS: "{" },
      loader: loadPackagedMcpModule,
      onFailure: (failure) => {
        Logging.for("HarnessBaseBundle").error(connectorFailureMessage(failure));
      },
    });
    cleanups.push(() => bundle.dispose());
    try {
      await bundle.ready.catch(() => undefined);
      expect(bundle.connectors()).toEqual({
        connectors: [],
        failed: "configuration",
      });
      expect(capture.lines).toHaveLength(1);
      expect(capture.lines[0]).not.toContain("{");
    } finally {
      capture.restore();
    }
  });
  it("C6 lists what the conversation owns", async () => {
    const fixture = await setupTasks({ maxDepth: 2 });
    try {
      const { graph, jobs, controls, info, llm, runs } = fixture;
      const parent = await graph.sessions.createSession({
        title: "tasks parent",
        model: "mock-model",
      });
      const other = await graph.sessions.createSession({
        title: "tasks other",
        model: "mock-model",
      });

      const endedAgentId = `subagent-ended-${randomUUID()}`;
      const endedAgent = graph.subagents.start({
        parentSessionId: parent.sessionId,
        prompt: "ENDED_AGENT",
        label: "ended agent",
        childSessionId: endedAgentId,
      });
      runs.push(endedAgent);
      await waitUntil(() => graph.subagents.isActive(endedAgentId));
      await waitUntil(() => llm.has("ENDED_AGENT"));
      llm.release("ENDED_AGENT");
      await endedAgent;
      await waitUntil(() => !graph.subagents.isActive(endedAgentId));

      const command = await jobs.createCommandJob({
        argv: ["fake"],
        label: "build",
        owner: parent.sessionId,
      });
      await jobs.createCommandJob(
        { argv: ["fake"], label: "other command", owner: other.sessionId },
        other.sessionId
      );
      await jobs.createCommandJob({ argv: ["fake"], label: "no owner" });
      const endedCommand = await jobs.createCommandJob({
        argv: ["fake"],
        label: "finished command",
        owner: parent.sessionId,
      });
      controls.get(endedCommand.id)!.settle("completed");
      await sleep(20);

      const agentOneId = `subagent-one-${randomUUID()}`;
      const agentTwoId = `subagent-two-${randomUUID()}`;
      const agentOne = graph.subagents.start({
        parentSessionId: parent.sessionId,
        prompt: "RUN_ONE",
        label: "agent one",
        childSessionId: agentOneId,
      });
      runs.push(agentOne);
      await waitUntil(() => graph.subagents.isActive(agentOneId));
      const agentTwo = graph.subagents.start({
        parentSessionId: agentOneId,
        prompt: "RUN_TWO",
        label: "agent two",
        childSessionId: agentTwoId,
      });
      runs.push(agentTwo);
      await waitUntil(() => graph.subagents.isActive(agentTwoId));
      await waitUntil(() => llm.has("RUN_ONE") && llm.has("RUN_TWO"));

      const answer = await info.tasks(parent.sessionId);
      expect(
        answer.running.map(({ id, kind, label }) => ({ id, kind, label }))
      ).toEqual([
        { id: command.id, kind: "command", label: "build" },
        { id: agentOneId, kind: "subagent", label: "agent one" },
        { id: agentTwoId, kind: "subagent", label: "agent two" },
      ]);
      for (const task of answer.running) {
        expect(typeof task.startedAt).toBe("number");
        expect(task.startedAt).toBeGreaterThan(0);
        expect(task.stopping).toBe(false);
      }
      expect(answer.ended).toBe(2);
    } finally {
      await fixture.cleanup();
    }
  });

  it("C7 a continued agent counts from the continuation", async () => {
    const fixture = await setupTasks();
    try {
      const { graph, info, llm, runs } = fixture;
      const parent = await graph.sessions.createSession({
        title: "continue parent",
        model: "mock-model",
      });
      const childSessionId = `subagent-continued-${randomUUID()}`;
      const first = graph.subagents.start({
        parentSessionId: parent.sessionId,
        prompt: "FIRST_TURN",
        label: "continued agent",
        childSessionId,
      });
      runs.push(first);
      await waitUntil(() => graph.subagents.isActive(childSessionId));
      await waitUntil(() => llm.has("FIRST_TURN"));
      const firstStartedAt = graph.subagents
        .activeDescendantTasks(parent.sessionId)
        .find((task) => task.id === childSessionId)!.startedAt;
      llm.release("FIRST_TURN");
      await first;
      await waitUntil(() => !graph.subagents.isActive(childSessionId));
      await sleep(20);

      const beforeContinuation = Date.now();
      const continuation = graph.subagents.continue({
        childSessionId,
        prompt: "SECOND_TURN",
      });
      runs.push(continuation);
      await waitUntil(() => graph.subagents.isActive(childSessionId));
      await waitUntil(() => llm.has("SECOND_TURN"));
      const answer = await info.tasks(parent.sessionId);
      const task = answer.running.find((entry) => entry.id === childSessionId);
      expect(task).toBeDefined();
      expect(task!.startedAt).toBeGreaterThanOrEqual(beforeContinuation);
      expect(task!.startedAt).toBeGreaterThan(firstStartedAt);
    } finally {
      await fixture.cleanup();
    }
  });

  it("C8 stops only a task of the conversation", async () => {
    const fixture = await setupTasks();
    try {
      const { graph, jobs, controls, info, llm, runs } = fixture;
      const parentA = await graph.sessions.createSession({
        title: "stop A",
        model: "mock-model",
      });
      const parentB = await graph.sessions.createSession({
        title: "stop B",
        model: "mock-model",
      });
      const commandA = await jobs.createCommandJob({
        argv: ["fake"],
        label: "command A",
        owner: parentA.sessionId,
      });
      const commandEnded = await jobs.createCommandJob({
        argv: ["fake"],
        label: "ended command",
        owner: parentA.sessionId,
      });
      controls.get(commandEnded.id)!.settle("completed");
      await sleep(20);
      const commandB = await jobs.createCommandJob({
        argv: ["fake"],
        label: "command B",
        owner: parentB.sessionId,
      });
      const commandNone = await jobs.createCommandJob({
        argv: ["fake"],
        label: "command of none",
      });

      const agentId = `subagent-stop-${randomUUID()}`;
      const agentRun = graph.subagents.start({
        parentSessionId: parentA.sessionId,
        prompt: "AGENT_RUN",
        label: "agent A",
        childSessionId: agentId,
      });
      runs.push(agentRun);
      await waitUntil(() => graph.subagents.isActive(agentId));
      await waitUntil(() => llm.has("AGENT_RUN"));
      const otherAgentId = `subagent-other-${randomUUID()}`;
      const otherAgentRun = graph.subagents.start({
        parentSessionId: parentB.sessionId,
        prompt: "OTHER_RUN",
        label: "agent B",
        childSessionId: otherAgentId,
      });
      runs.push(otherAgentRun);
      await waitUntil(() => graph.subagents.isActive(otherAgentId));
      await waitUntil(() => llm.has("OTHER_RUN"));

      expect(await info.stopTask(parentA.sessionId, commandA.id)).toEqual({
        stopped: true,
      });
      const stopping = await info.tasks(parentA.sessionId);
      expect(
        stopping.running.find((task) => task.id === commandA.id)?.stopping
      ).toBe(true);
      controls.get(commandA.id)!.settle("killed");
      await sleep(20);

      expect(await info.stopTask(parentA.sessionId, agentId)).toEqual({
        stopped: true,
      });
      const agentResult = await agentRun;
      expect((agentResult as { cancelled: boolean }).cancelled).toBe(true);
      await waitUntil(() => !graph.subagents.isActive(agentId));

      expect(await info.stopTask(parentA.sessionId, commandEnded.id)).toEqual({
        stopped: false,
      });

      for (const taskId of [commandB.id, commandNone.id, otherAgentId, `unknown-${randomUUID()}`]) {
        const error = await info
          .stopTask(parentA.sessionId, taskId)
          .catch((reason: unknown) => reason);
        expect(jobError(error)).toBe(true);
      }
      expect((await jobs.get(commandB.id, parentB.sessionId)).status).toBe(
        "running"
      );
      expect((await jobs.get(commandNone.id)).status).toBe("running");
      expect(graph.subagents.isActive(otherAgentId)).toBe(true);
    } finally {
      await fixture.cleanup();
    }
  });

  it("C9 tells what changes the list and not the output", async () => {
    const fixture = await setupTasks();
    try {
      const { graph, jobs, controls, info, llm, runs } = fixture;
      const session = await graph.sessions.createSession({
        title: "task updates",
        model: "mock-model",
      });
      const source = new SessionTaskSource({
        sessions: graph.sessions,
        jobs,
        subagents: graph.subagents,
      });
      let changes = 0;
      const close = await source.open(session.sessionId, () => {
        changes += 1;
      });

      let before = changes;
      const command = await jobs.createCommandJob({
        argv: ["fake"],
        label: "streaming command",
        owner: session.sessionId,
      });
      expect(changes).toBeGreaterThan(before);

      before = changes;
      for (let index = 0; index < 100; index += 1) {
        controls.get(command.id)!.append(`line ${index}\n`);
        controls.get(command.id)!.updateProgress(`progress ${index}`);
      }
      expect(changes).toBe(before);

      before = changes;
      await info.stopTask(session.sessionId, command.id);
      expect(changes).toBeGreaterThan(before);

      before = changes;
      controls.get(command.id)!.settle("killed");
      await waitUntil(() => changes > before);

      const agentId = `subagent-update-${randomUUID()}`;
      before = changes;
      const agentRun = graph.subagents.start({
        parentSessionId: session.sessionId,
        prompt: "UPDATE_AGENT",
        label: "update agent",
        childSessionId: agentId,
      });
      runs.push(agentRun);
      await waitUntil(() => graph.subagents.isActive(agentId));
      await waitUntil(() => changes > before);

      before = changes;
      await graph.subagents.cancel(agentId);
      expect(changes).toBeGreaterThan(before);
      await agentRun.catch(() => undefined);
      await waitUntil(() => !graph.subagents.isActive(agentId));

      const endAgentId = `subagent-end-${randomUUID()}`;
      const endRun = graph.subagents.start({
        parentSessionId: session.sessionId,
        prompt: "END_AGENT",
        label: "end agent",
        childSessionId: endAgentId,
      });
      runs.push(endRun);
      await waitUntil(() => graph.subagents.isActive(endAgentId));
      await waitUntil(() => llm.has("END_AGENT"));
      before = changes;
      llm.release("END_AGENT");
      await endRun;
      await waitUntil(() => !graph.subagents.isActive(endAgentId));
      expect(changes).toBeGreaterThan(before);

      close();
      const subagentsState = graph.subagents as unknown as {
        changeListeners: Set<unknown>;
      };
      expect(subagentsState.changeListeners.size).toBe(0);
      const jobsState = jobs as unknown as {
        resolved(): Promise<{
          registry: { hub: { subscriptions: Set<unknown> } };
        }>;
      };
      expect((await jobsState.resolved()).registry.hub.subscriptions.size).toBe(0);

      before = changes;
      await jobs.createCommandJob({
        argv: ["fake"],
        label: "after close",
        owner: session.sessionId,
      });
      expect(changes).toBe(before);
    } finally {
      await fixture.cleanup();
    }
  });

  it("C10 refuses an unknown conversation", async () => {
    const fixture = await setupTasks();
    try {
      const source = new SessionTaskSource({
        sessions: fixture.graph.sessions,
        jobs: fixture.jobs,
        subagents: fixture.graph.subagents,
      });
      const error = await source
        .check(`missing-${randomUUID()}`)
        .catch((reason: unknown) => reason);
      expect(jobError(error)).toBe(true);
      const session = await fixture.graph.sessions.createSession({
        title: "known",
        model: "mock-model",
      });
      await expect(source.check(session.sessionId)).resolves.toBeUndefined();
    } finally {
      await fixture.cleanup();
    }
  });
  it("C11 lists what entered the prompt and nothing else", async () => {
    const root = await tempDir("harness-info-instr-");
    cleanups.push(() => removeDir(root));
    const home = join(root, "home");
    await mkdir(home, { recursive: true });

    const answerFor = async (
      workspaceRoot: string,
      maxBytes?: number
    ): Promise<Array<{ name: string; path?: string }>> => {
      const loaded = await loadIncludedInstructions({
        workspaceRoot,
        homeDir: home,
        maxBytes,
      });
      const info = new SessionInfoService();
      const detach = info.initialize({
        sessions: loaded.sessions,
        instructions: {
          load: loaded.load,
          homeDir: home,
        },
      });
      try {
        const session = await loaded.sessions.createSession({
          title: "instructions",
          model: "mock-model",
        });
        return (await info.instructions(session.sessionId)).files;
      } finally {
        detach();
        loaded.cleanup();
      }
    };

    const sameWs = join(root, "same");
    await mkdir(sameWs, { recursive: true });
    await writeFile(join(sameWs, "AGENTS.md"), "same text\n");
    await writeFile(join(sameWs, "CLAUDE.md"), "same text\n");
    expect(await answerFor(sameWs)).toEqual([
      { name: "AGENTS.md", path: "AGENTS.md" },
    ]);

    const limitWs = join(root, "limit");
    await mkdir(limitWs, { recursive: true });
    await writeFile(join(limitWs, "AGENTS.md"), "a".repeat(100));
    await writeFile(join(limitWs, "CLAUDE.md"), "b".repeat(100));
    expect(await answerFor(limitWs, 150)).toEqual([
      { name: "CLAUDE.md", path: "CLAUDE.md" },
    ]);

    const cutWs = join(root, "cut");
    await mkdir(cutWs, { recursive: true });
    await writeFile(join(cutWs, "AGENTS.md"), "a".repeat(200));
    await writeFile(join(cutWs, "CLAUDE.md"), "b".repeat(200));
    expect(await answerFor(cutWs, 350)).toEqual([
      { name: "AGENTS.md", path: "AGENTS.md" },
      { name: "CLAUDE.md", path: "CLAUDE.md" },
    ]);

    const noneWs = join(root, "none");
    await mkdir(noneWs, { recursive: true });
    expect(await answerFor(noneWs)).toEqual([]);
  });

  it("N3 tells only the conversation of the agent and its ancestors", async () => {
    const fixture = await setupTasks({ maxDepth: 2 });
    const closes: Array<() => void> = [];
    try {
      const { graph, jobs, llm, runs } = fixture;
      const parentP = await graph.sessions.createSession({
        title: "notify P",
        model: "mock-model",
      });
      const parentQ = await graph.sessions.createSession({
        title: "notify Q",
        model: "mock-model",
      });
      const source = new SessionTaskSource({
        sessions: graph.sessions,
        jobs,
        subagents: graph.subagents,
      });
      let pChanges = 0;
      let qChanges = 0;
      closes.push(
        await source.open(parentP.sessionId, () => {
          pChanges += 1;
        })
      );
      closes.push(
        await source.open(parentQ.sessionId, () => {
          qChanges += 1;
        })
      );

      const qAgentId = `subagent-q-${randomUUID()}`;
      const qRun = graph.subagents.start({
        parentSessionId: parentQ.sessionId,
        prompt: "Q_AGENT",
        label: "q agent",
        childSessionId: qAgentId,
      });
      runs.push(qRun);
      await waitUntil(() => graph.subagents.isActive(qAgentId));
      await waitUntil(() => llm.has("Q_AGENT"));
      expect(pChanges).toBe(0);
      expect(qChanges).toBeGreaterThan(0);
      const qOwn = qChanges;

      const pAgentId = `subagent-p-${randomUUID()}`;
      const pRun = graph.subagents.start({
        parentSessionId: parentP.sessionId,
        prompt: "P_AGENT",
        label: "p agent",
        childSessionId: pAgentId,
      });
      runs.push(pRun);
      await waitUntil(() => graph.subagents.isActive(pAgentId));
      await waitUntil(() => llm.has("P_AGENT"));
      expect(pChanges).toBeGreaterThan(0);
      expect(qChanges).toBe(qOwn);

      const pBeforeNested = pChanges;
      const nestedId = `subagent-nested-${randomUUID()}`;
      const nestedRun = graph.subagents.start({
        parentSessionId: pAgentId,
        prompt: "NESTED_AGENT",
        label: "nested agent",
        childSessionId: nestedId,
      });
      runs.push(nestedRun);
      await waitUntil(() => graph.subagents.isActive(nestedId));
      await waitUntil(() => llm.has("NESTED_AGENT"));
      expect(pChanges).toBeGreaterThan(pBeforeNested);
      expect(qChanges).toBe(qOwn);

      const pBeforeCancel = pChanges;
      await graph.subagents.cancel(qAgentId);
      expect(qChanges).toBeGreaterThan(qOwn);
      expect(pChanges).toBe(pBeforeCancel);
      await qRun.catch(() => undefined);
    } finally {
      while (closes.length) closes.pop()!();
      await fixture.cleanup();
    }
  });

  it("C12 gives a path only inside the folder", async () => {
    const root = await tempDir("harness-info-paths-");
    cleanups.push(() => removeDir(root));
    const home = join(root, "home");
    const ws = join(root, "ws");
    const sub = join(ws, "sub");
    const outside = join(root, "outside");
    // The default harness folder under this fake home, as when no folder was chosen.
    const previousHarnessHome = process.env.HARNESS__HOME;
    process.env.HARNESS__HOME = join(home, ".decaf-harness");
    cleanups.push(() => {
      if (previousHarnessHome === undefined) delete process.env.HARNESS__HOME;
      else process.env.HARNESS__HOME = previousHarnessHome;
    });
    await mkdir(join(home, ".decaf-harness"), { recursive: true });
    await mkdir(sub, { recursive: true });
    await mkdir(outside, { recursive: true });
    await writeFile(join(home, ".decaf-harness", "AGENTS.md"), "home agents\n");
    await writeFile(join(ws, "AGENTS.md"), "workspace agents\n");
    await writeFile(join(sub, "AGENTS.md"), "conversation agents\n");
    const outsideFile = join(outside, "AGENTS.md");
    await writeFile(outsideFile, "outside agents\n");
    await symlink(outsideFile, join(sub, "CLAUDE.local.md"));

    const loaded = await loadIncludedInstructions({
      workspaceRoot: ws,
      cwd: sub,
      homeDir: home,
      includeUserGlobal: true,
    });
    cleanups.push(loaded.cleanup);
    const info = new SessionInfoService();
    const detach = info.initialize({
      sessions: loaded.sessions,
      instructions: {
        load: loaded.load,
        homeDir: home,
      },
    });
    cleanups.push(detach);
    const session = await loaded.sessions.createSession({
      title: "instruction paths",
      model: "mock-model",
    });
    const files = (await info.instructions(session.sessionId)).files;

    const inFolder = files.filter((file) => file.path !== undefined);
    expect(inFolder).toEqual([{ name: "AGENTS.md", path: "AGENTS.md" }]);
    expect(files).toHaveLength(4);

    const homeFile = files.find((file) => file.name.startsWith("~/"));
    expect(homeFile).toEqual({ name: "~/.decaf-harness/AGENTS.md" });
    expect(homeFile && "path" in homeFile).toBe(false);

    const realWorkspaceFile = posix(await realTarget(join(ws, "AGENTS.md")));
    const workspaceFile = files.find(
      (file) => file.name === realWorkspaceFile
    );
    expect(workspaceFile).toBeDefined();
    expect(workspaceFile && "path" in workspaceFile).toBe(false);

    const realOutsideFile = posix(await realTarget(outsideFile));
    const linkedFile = files.find((file) => file.name === realOutsideFile);
    expect(linkedFile).toBeDefined();
    expect(linkedFile && "path" in linkedFile).toBe(false);

    const failingLoad = conversationInstructionLoader({
      workspaceRoot: ws,
      cwd: sub,
      instruction: { includeUserGlobal: true, homeDir: home },
      folderOf: async () => {
        throw new Error("conversation folder is gone");
      },
    });
    const failingInfo = new SessionInfoService();
    const failingDetach = failingInfo.initialize({
      sessions: loaded.sessions,
      instructions: {
        load: failingLoad,
        homeDir: home,
      },
    });
    try {
      const failingSession = await loaded.sessions.createSession({
        title: "instruction paths failing folder",
        model: "mock-model",
      });
      const unresolved = (await failingInfo.instructions(failingSession.sessionId))
        .files;
      expect(unresolved).toEqual([]);
    } finally {
      failingDetach();
    }
  });
});
