/**
 * Phase 3.9 (DG-09) delegation and integrations parity scenario.
 *
 * One deterministic, scriptable run that exercises, through one booted
 * {@link ToolRegistry} + session and one in-memory credential store, the five
 * Phase 3 capabilities the gate names:
 *
 * 1. delegation — `subagent_spawn` and `subagent_fork` run through the real
 *    agent loop (fresh child vs. forked child), each returning the child reply;
 * 2. an MCP tool — a real stdio MCP fixture registered through
 *    {@link McpToolBridge} and called across the registry guard pipeline;
 * 3. LSP navigation — a real stdio LSP fixture queried through the harness
 *    `lsp` tool (`goToDefinition` + `hover`);
 * 4. web search — the real integrations `WebService` seam driving the harness
 *    `web_search` tool with a deterministic search provider; and
 * 5. a secret reference — `${credential:...}` resolved by the integrations
 *    credential resolver and used to authenticate a real DeepSeek provider
 *    request without ever appearing in the transcript.
 *
 * The returned {@link DelegationParityTranscript} contains only values that are
 * stable across runs (booleans, fixed strings, counts, hashes) — never absolute
 * temp paths, timestamps, random session ids, or the raw secret — so two runs
 * in separate processes can be compared byte-for-byte.
 *
 * The scenario wires the working-tree integrations source through the same
 * lazy seams the prerequisite implementations document (mirroring the per-phase
 * integration tests), because the installed `@decaf-ts/integrations` copy may
 * predate one of these capabilities.
 */
import "reflect-metadata";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { AgentLoopService } from "../../../src/backend/core/agent/AgentLoopService";
import { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import { ChatCompletionsLlmService } from "../../support/llm-adapters";
import { SubagentService } from "../../../src/backend/core/subagent/SubagentService";
import {
  registerSubagentTools,
  SUBAGENT_FORK_TOOL_NAME,
  SUBAGENT_SPAWN_TOOL_NAME,
} from "../../../src/backend/core/tools/builtin/subagent.tools";
import {
  McpToolBridge,
  type McpModuleLike,
} from "../../../src/backend/core/tools/McpToolBridge";
import {
  registerLspBundle,
  type LspModuleLike,
  type LspServerConfigLike,
} from "../../../src/backend/core/tools/builtin/lsp.tool";
import { WebSearchTool } from "../../../src/backend/core/tools/builtin/web-search.tool";
import type { WebServiceLike } from "../../../src/backend/core/tools/builtin/web-fetch.tool";
import { McpManager } from "@decaf-ts/integrations";
import {
  LspService,
  LspStdioProvider,
} from "@decaf-ts/integrations";
import {
  WebService,
  type WebSearchProvider,
} from "@decaf-ts/integrations";
import { CredentialResolver } from "@decaf-ts/integrations";

/** Stable id for the scripted scenario; recorded in every transcript. */
export const DELEGATION_PARITY_SCENARIO = "delegation-integrations-parity-v1";

/** Fixture scripts (local copies so the gate owns its own infrastructure). */
const MCP_FIXTURE = join(__dirname, "fixtures", "mcp-server.cjs");
const LSP_FIXTURE = join(__dirname, "fixtures", "lsp-server.cjs");

/** Deterministic MCP server identity echoed by the echo tool. */
const MCP_SERVER_NAME = "echo";
const MCP_TOOL_NAME = "mcp__echo__echo";

/** Secret-reference constants. The plaintext never enters the transcript. */
const SECRET_REFERENCE = "${credential:PARITY_LLM_KEY}";
const SECRET_VALUE = "sk-parity-secret-value";
const SECRET_SHA256 = createHash("sha256").update(SECRET_VALUE).digest("hex");

export interface SubagentTranscript {
  toolName: string;
  finishReason: string;
  steps: number;
  provider: string;
  depth: number;
  label: string;
  cancelled: boolean;
  childLinked: boolean;
  childReplyPresent: boolean;
  childSessionIdScoped: boolean;
}

export interface McpTranscript {
  publicNames: string[];
  serverState: string;
  toolCount: number;
  isError: boolean;
  content: string;
}

export interface LspTranscript {
  definition: {
    isError: boolean;
    content: string;
    operation: unknown;
    count: unknown;
  };
  hover: {
    isError: boolean;
    content: string;
    operation: unknown;
    found: unknown;
  };
}

export interface WebSearchTranscript {
  isError: boolean;
  queries: unknown;
  sourceCount: number;
  truncated: unknown;
  contentHasAnswer: boolean;
  contentHasFirstSource: boolean;
  sourceUrls: string[];
}

export interface SecretReferenceTranscript {
  reference: string;
  resolved: boolean;
  source: string;
  usedAsBearer: boolean;
  requestCount: number;
  resolvedSecretSha256: string;
  leaked: boolean;
}

export interface DelegationParityTranscript {
  scenario: string;
  steps: {
    subagents: {
      spawn: SubagentTranscript;
      fork: SubagentTranscript;
    };
    mcp: McpTranscript;
    lsp: LspTranscript;
    webSearch: WebSearchTranscript;
    secretReference: SecretReferenceTranscript;
  };
}

type SessionEvent = Awaited<ReturnType<SessionLogService["history"]>>[number];

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function lastToolResultMeta(
  history: readonly SessionEvent[]
): Record<string, any> | undefined {
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const event = history[index];
    if (event.type !== "tool/result") continue;
    const payload = event.payload as Record<string, any>;
    const result = payload?.result as Record<string, any> | undefined;
    return {
      ...(result?.meta ?? {}),
      isError: result?.isError === true,
      content: typeof result?.content === "string" ? result.content : "",
    };
  }
  return undefined;
}

function subagentTranscript(
  toolName: string,
  finishReason: string,
  steps: number,
  result: Record<string, any>,
  childExists: boolean
): SubagentTranscript {
  const childSessionId = result.childSessionId;
  return {
    toolName,
    finishReason,
    steps,
    provider: String(result.provider),
    depth: Number(result.depth),
    label: String(result.label),
    cancelled: result.cancelled === true,
    childLinked: childExists,
    childReplyPresent:
      /child reply/.test(String(result.content)) ||
      /fork reply/.test(String(result.content)),
    childSessionIdScoped:
      typeof childSessionId === "string" &&
      childSessionId.startsWith(`subagent-${String(result.provider)}-`) &&
      UUID_RE.test(
        childSessionId.slice(`subagent-${String(result.provider)}-`.length)
      ),
  };
}

/** Deterministic SSE response body for the credential-authenticated request. */
function sseDoneResponse(): Response {
  return new Response("data: [DONE]\n\n", {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

interface RecordedFetch {
  count: number;
  usedBearer: boolean;
}

function recordingFetch(record: RecordedFetch): typeof fetch {
  return (async (_url: string | URL | Request, init: RequestInit = {}) => {
    record.count += 1;
    const headers = (init.headers ?? {}) as Record<string, string>;
    record.usedBearer = headers.authorization === `Bearer ${SECRET_VALUE}`;
    return sseDoneResponse();
  }) as typeof fetch;
}

/**
 * Run the full delegation/integrations scenario once and return its normalized
 * transcript. Every resource is created inside the call and torn down before it
 * resolves, so the function can run repeatedly in one process.
 */
export async function runDelegationParityScenario(): Promise<DelegationParityTranscript> {
  const workspaceRoot = await mkdtemp(
    join(tmpdir(), "harness-delegation-parity-")
  );
  await writeFile(
    join(workspaceRoot, "subject.ts"),
    "export const subject = 42;\nexport function use() {\n  return subject;\n}\n",
    "utf8"
  );

  const adapterAlias = `harness-delegation-parity-${randomUUID()}`;
  const bus = new EventBus();
  bus.clear();
  const sessions = new SessionLogService();
  await sessions.initialize({ adapter: "ram", alias: adapterAlias });

  new SystemPromptService();
  new LlmSelector();
  const registry = new ToolRegistry();
  registry.configure({
    guardMode: "auto",
    workspaceRoot,
    approvalHandler: undefined,
    maxConcurrent: 1,
  });
  const loop = new AgentLoopService();

  const mock = new MockLlmService();
  await mock.boot({
    provider: "mock",
    baseUrl: "mock://llm",
    model: "mock-model",
    responses: [
      {
        toolCalls: [
          {
            id: "call-spawn-1",
            name: SUBAGENT_SPAWN_TOOL_NAME,
            arguments: JSON.stringify({ prompt: "child task", label: "kid" }),
          },
        ],
        finishReason: "tool-calls",
        usage: { inputTokens: 3, outputTokens: 1 },
      },
      {
        text: "child reply",
        finishReason: "stop",
        usage: { inputTokens: 2, outputTokens: 2 },
      },
      {
        text: "parent final answer",
        finishReason: "stop",
        usage: { inputTokens: 4, outputTokens: 2 },
      },
      {
        toolCalls: [
          {
            id: "call-fork-1",
            name: SUBAGENT_FORK_TOOL_NAME,
            arguments: JSON.stringify({ prompt: "fork task", label: "forky" }),
          },
        ],
        finishReason: "tool-calls",
        usage: { inputTokens: 3, outputTokens: 1 },
      },
      {
        text: "fork reply",
        finishReason: "stop",
        usage: { inputTokens: 2, outputTokens: 2 },
      },
      {
        text: "parent fork final answer",
        finishReason: "stop",
        usage: { inputTokens: 4, outputTokens: 2 },
      },
    ],
  });

  const subagents = new SubagentService();
  const disposers: Array<() => void | Promise<void>> = [];
  disposers.push(subagents.initialize({ sessions, agents: loop, llm: mock }));
  disposers.push(
    registerSubagentTools(registry, { subagents, agents: loop, llm: mock })
  );

  let mcpBridge: McpToolBridge | undefined;
  let lspBundle: ReturnType<typeof registerLspBundle> | undefined;
  let webService: WebService | undefined;
  let deepseek: InstanceType<typeof ChatCompletionsLlmService> | undefined;

  try {
    const parent = await sessions.createSession({
      title: "delegation-parity-parent",
      model: "mock-model",
    });
    const parentSessionId = parent.sessionId;

    // ---- Step 1: subagent spawn + fork ----------------------------------
    const spawnTurn = await loop.runTurn(
      parentSessionId,
      "delegate to a fresh child",
      { llm: mock, model: "mock-model" }
    );
    const spawnHistory = await sessions.history(parentSessionId);
    const spawnResult = lastToolResultMeta(spawnHistory);
    if (!spawnResult) throw new Error("spawn tool result was not recorded");
    const spawnChildId = String(spawnResult.childSessionId ?? "");
    const spawnChild = await sessions.getSession(spawnChildId);

    const forkTurn = await loop.runTurn(
      parentSessionId,
      "delegate to a forked child",
      { llm: mock, model: "mock-model" }
    );
    const forkHistory = await sessions.history(parentSessionId);
    const forkResult = lastToolResultMeta(forkHistory);
    if (!forkResult) throw new Error("fork tool result was not recorded");
    const forkChildId = String(forkResult.childSessionId ?? "");
    const forkChild = await sessions.getSession(forkChildId);

    const subagentStep = {
      spawn: subagentTranscript(
        SUBAGENT_SPAWN_TOOL_NAME,
        spawnTurn.finishReason,
        spawnTurn.steps,
        spawnResult,
        spawnChild?.sessionId === spawnChildId
      ),
      fork: subagentTranscript(
        SUBAGENT_FORK_TOOL_NAME,
        forkTurn.finishReason,
        forkTurn.steps,
        forkResult,
        forkChild?.sessionId === forkChildId
      ),
    };

    // ---- Step 2: MCP tool through the guard pipeline --------------------
    // The manager is constructed from the working-tree integrations source so
    // the gate exercises the phase-3.5 implementation directly.
    const manager = new McpManager() as unknown as McpModuleLike["McpManager"];
    mcpBridge = new McpToolBridge(registry, manager as any);
    await mcpBridge.addServer({
      transport: "stdio",
      serverName: MCP_SERVER_NAME,
      command: process.execPath,
      args: [MCP_FIXTURE],
      env: { MCP_FIXTURE_ID: MCP_SERVER_NAME },
      startupTimeoutMs: 15_000,
      toolCallTimeoutMs: 15_000,
    });
    const mcpNames = mcpBridge
      .listRegistered()
      .map((tool) => tool.publicName)
      .sort();
    const mcpServerView = manager.listServers()[0];
    const [mcpCall] = await registry.execute(parentSessionId, [
      {
        id: "mcp-echo-1",
        name: MCP_TOOL_NAME,
        args: { text: "parity-hello" },
      },
    ]);
    const mcpStep: McpTranscript = {
      publicNames: mcpNames,
      serverState: String(mcpServerView?.status?.state ?? "unknown"),
      toolCount: Number(mcpServerView?.status?.toolCount ?? 0),
      isError: mcpCall.isError === true,
      content: String(mcpCall.content),
    };

    // ---- Step 3: LSP navigation -----------------------------------------
    const lspConfig: LspServerConfigLike = {
      transport: "stdio",
      serverName: "parity-fixture",
      command: process.execPath,
      args: [LSP_FIXTURE],
      extensionToLanguage: { ".ts": "typescript" },
      requestTimeoutMs: 5_000,
      startupTimeoutMs: 5_000,
      shutdownTimeoutMs: 2_000,
      killGraceMs: 500,
    };
    lspBundle = registerLspBundle(registry, {
      configs: [lspConfig],
      loader: async (): Promise<LspModuleLike> => ({
        LspService,
        LspStdioProvider,
      }),
    });
    await lspBundle.ready;
    if (lspBundle.lastError() !== undefined) {
      throw lspBundle.lastError();
    }
    const [definitionCall] = await registry.execute(parentSessionId, [
      {
        id: "lsp-definition-1",
        name: "lsp",
        args: {
          operation: "goToDefinition",
          file_path: "subject.ts",
          line: 1,
          character: 1,
        },
      },
    ]);
    const [hoverCall] = await registry.execute(parentSessionId, [
      {
        id: "lsp-hover-1",
        name: "lsp",
        args: {
          operation: "hover",
          file_path: "subject.ts",
          line: 1,
          character: 1,
        },
      },
    ]);
    const lspStep: LspTranscript = {
      definition: {
        isError: definitionCall.isError === true,
        content: String(definitionCall.content),
        operation: definitionCall.meta?.operation,
        count: definitionCall.meta?.count,
      },
      hover: {
        isError: hoverCall.isError === true,
        content: String(hoverCall.content),
        operation: hoverCall.meta?.operation,
        found: hoverCall.meta?.found,
      },
    };

    // ---- Step 4: web search through the real WebService seam ------------
    const searchProvider: WebSearchProvider = {
      id: "parity-search",
      available: () => true,
      async search(request) {
        return {
          content: `Deterministic summary for ${request.query}.`,
          sources: [
            {
              url: `https://parity.example/${encodeURIComponent(
                request.query
              )}/a`,
              title: "Parity A",
              snippet: "first snippet",
            },
            {
              url: `https://parity.example/${encodeURIComponent(
                request.query
              )}/b`,
              title: "Parity B",
              snippet: "second snippet",
            },
          ],
          truncated: false,
        };
      },
    };
    webService = new WebService();
    webService.registerSearchProvider(searchProvider);
    disposers.push(
      registry.register(
        new WebSearchTool({ service: webService as unknown as WebServiceLike })
      )
    );
    const [searchCall] = await registry.execute(parentSessionId, [
      {
        id: "web-search-1",
        name: "web_search",
        args: { query: "delegation parity" },
      },
    ]);
    const sources = Array.isArray(searchCall.meta?.sources)
      ? (searchCall.meta?.sources as Array<Record<string, any>>)
      : [];
    const searchContent = String(searchCall.content);
    const webSearchStep: WebSearchTranscript = {
      isError: searchCall.isError === true,
      queries: searchCall.meta?.queries,
      sourceCount: sources.length,
      truncated: searchCall.meta?.truncated,
      contentHasAnswer: searchContent.includes(
        "Deterministic summary for delegation parity."
      ),
      contentHasFirstSource: searchContent.includes(
        "https://parity.example/delegation%20parity/a"
      ),
      sourceUrls: sources.map((source) => String(source.url)),
    };

    // ---- Step 5: secret reference end-to-end ---------------------------
    const secretStore = {
      async retrieve(): Promise<string> {
        return SECRET_VALUE;
      },
    };
    const resolver = new CredentialResolver(secretStore);
    const resolved = await resolver.resolveReference("PARITY_LLM_KEY");
    const fetchRecord: RecordedFetch = { count: 0, usedBearer: false };
    deepseek = new ChatCompletionsLlmService();
    await deepseek.boot({
      provider: "deepseek",
      baseUrl: "https://api.deepseek.invalid",
      apiKey: SECRET_REFERENCE,
      model: "deepseek-chat",
      credentialResolver: resolver,
      fetch: recordingFetch(fetchRecord),
    });
    await deepseek.stream(
      {
        messages: [{ id: "user-1", role: "user", content: "hello" }],
      },
      () => undefined
    );

    const secretStepCore = {
      reference: SECRET_REFERENCE,
      resolved: resolved.value === SECRET_VALUE,
      source: resolved.source,
      usedAsBearer: fetchRecord.usedBearer,
      requestCount: fetchRecord.count,
      resolvedSecretSha256: SECRET_SHA256,
    };
    const secretLeaked = JSON.stringify({
      subagents: subagentStep,
      mcp: mcpStep,
      lsp: lspStep,
      webSearch: webSearchStep,
      secretReference: secretStepCore,
    }).includes(SECRET_VALUE);
    const secretStep: SecretReferenceTranscript = {
      ...secretStepCore,
      leaked: secretLeaked,
    };

    return {
      scenario: DELEGATION_PARITY_SCENARIO,
      steps: {
        subagents: subagentStep,
        mcp: mcpStep,
        lsp: lspStep,
        webSearch: webSearchStep,
        secretReference: secretStep,
      },
    };
  } finally {
    try {
      await lspBundle?.dispose();
    } catch {
      // best-effort teardown
    }
    try {
      await mcpBridge?.dispose();
    } catch {
      // best-effort teardown
    }
    try {
      webService?.dispose();
    } catch {
      // best-effort teardown
    }
    try {
      await (deepseek as unknown as { shutdown?: () => Promise<void> })
        ?.shutdown?.();
    } catch {
      // best-effort teardown
    }
    while (disposers.length > 0) {
      const dispose = disposers.pop();
      try {
        await dispose?.();
      } catch {
        // best-effort teardown
      }
    }
    try {
      await (mock as unknown as { shutdown?: () => Promise<void> })
        ?.shutdown?.();
    } catch {
      // best-effort teardown
    }
    bus.clear();
    try {
      Adapter.unregister(adapterAlias);
    } catch {
      // best-effort teardown
    }
    await rm(workspaceRoot, { recursive: true, force: true }).catch(
      () => undefined
    );
  }
}
