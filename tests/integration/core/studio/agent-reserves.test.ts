import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service, type MaybeContextualArg } from "@decaf-ts/core";
import { BaseLlmService } from "../../../../src/backend/core/llm/LlmService";
import { MockLlmClient } from "../../../../src/backend/core/llm/MockLlmClient";
import { resolveLlmConfig } from "../../../../src/backend/core/llm/config";
import { type LlmChunkHandler } from "../../../../src/backend/core/llm/types";
import { type LlmClient, type LlmClientStreamOptions, type LlmOfflineResponse, type LlmRequest, type LlmResponse, type LlmServiceConfig } from "../../../../src/backend/core/llm/interfaces";
import { LlmServiceError } from "../../../../src/shared/errors";
import type { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import type { AgentLoopService } from "../../../../src/backend/core/agent/AgentLoopService";
import type { EventBus } from "../../../../src/backend/core/events/EventBus";
import type { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { LLM_FALLBACK_EVENT_TYPE } from "../../../../src/backend/core/ai/routing/LlmRoutingService";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";
import { bootHarness, request, serverUrl } from "../../server/server-support";
import { removeDir, waitFor } from "../../../unit/core/tools/support";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-agent-reserves-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-agent-reserves-home-"));

for (const key of Object.keys(process.env)) {
  if (/^(HARNESS__LLM__|LLM__)|_API_KEY$/.test(key)) delete process.env[key];
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}
delete process.env.HARNESS__AUTH__TOKEN;
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

/**
 * One scripted answer of a fake provider. `fail` rejects the call; `delayMs`
 * delays it first; `noFallback` marks the failure as not to be tried again.
 */
interface Behavior extends LlmOfflineResponse {
  fail?: string;
  noFallback?: boolean;
}

interface RecordedCall {
  provider: string;
  model?: string;
  maxTokens?: number;
  effort?: string;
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

function fail(message: string, noFallback = false): Behavior {
  return { fail: message, ...(noFallback ? { noFallback: true } : {}) };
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

/** Client of a fake provider: plays the next scripted behavior for its id. */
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
    if (behavior.fail) {
      if (behavior.delayMs) await remaining(behavior.delayMs, options.signal);
      const error = new LlmServiceError(behavior.fail);
      if (behavior.noFallback) Object.assign(error, { noFallback: true });
      throw error;
    }
    const client = new MockLlmClient(this.config, [behavior]);
    yield* client.stream(body, options);
  }
}

/** A registered provider service built on the real BaseLlmService pipeline. */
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
      });
      return super.stream(req, onChunk, ...args);
    }
  };
}

const PROVIDER_IDS = ["alpha", "bravo", "charlie", "delta"] as const;

describe("agents plugin slice 1b: reserves and limits of a turn", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let selector: LlmSelector;
  let sessions: SessionLogService;
  let loop: AgentLoopService;
  let bus: EventBus;

  const selection = (provider: string, model?: string) => ({
    provider,
    model: model ?? `${provider}-model`,
  });

  const newSession = async (model: string): Promise<string> => {
    const session = await sessions.createSession({ title: model, model });
    return session.sessionId;
  };

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: `agent-reserves-${randomUUID()}` },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
    selector = Service.get<LlmSelector>("harness-llm");
    sessions = Service.get<SessionLogService>("harness-sessions");
    loop = Service.get<AgentLoopService>("harness-agents");
    bus = Service.get<EventBus>("harness-event-bus");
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
    await selector.selectProvider("alpha", { model: "alpha-model" });
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  beforeEach(async () => {
    scripts.clear();
    calls.length = 0;
    if (selector.provider !== "alpha") {
      await selector.selectProvider("alpha", { model: "alpha-model" });
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("C14 the reserves are tried in order", async () => {
    script(
      "charlie",
      fail("charlie unavailable"),
      { text: "should not reach delta" }
    );
    script("bravo", fail("bravo unavailable"));
    script("delta", { text: "answer from delta" });
    const sessionId = await newSession("charlie-model");

    const result = await loop.runTurn(sessionId, "hello", {
      model: selection("charlie"),
      reserves: [
        selection("charlie"),
        selection("bravo"),
        selection("bravo"),
        selection("delta"),
      ],
    });

    expect(result.cancelled).toBe(false);
    expect(result.response?.message.content).toBe("answer from delta");
    expect(calls.map((call) => `${call.provider}/${call.model}`)).toEqual([
      "charlie/charlie-model",
      "bravo/bravo-model",
      "delta/delta-model",
    ]);

    const fallbacks = (await sessions.history(sessionId))
      .filter((event) => event.type === LLM_FALLBACK_EVENT_TYPE)
      .map((event) => ({
        from: `${event.payload.from.provider}/${event.payload.from.model}`,
        to: `${event.payload.to.provider}/${event.payload.to.model}`,
      }));
    expect(fallbacks).toEqual([
      { from: "charlie/charlie-model", to: "bravo/bravo-model" },
      { from: "bravo/bravo-model", to: "delta/delta-model" },
    ]);

    const assistant = result.events.find(
      (event) => event.type === "assistant/message"
    );
    expect(assistant?.payload).toMatchObject({
      provider: "delta",
      model: "delta-model",
    });
  });

  it("C15 a stop tries no reserve", async () => {
    script("charlie", { text: "slow answer", delayMs: 5000 });
    script("bravo", { text: "reserve answer" });
    const sessionId = await newSession("charlie-model");
    const controller = new AbortController();
    const pending = loop.runTurn(sessionId, "hello", {
      model: selection("charlie"),
      reserves: [selection("bravo")],
      signal: controller.signal,
    });
    await waitFor(
      async () => calls.length,
      (count) => count > 0,
      10000
    );
    controller.abort();
    const stopped = await pending;
    expect(stopped.cancelled).toBe(true);
    expect(calls.map((call) => call.provider)).toEqual(["charlie"]);
    expect(
      (await sessions.history(sessionId)).filter(
        (event) => event.type === LLM_FALLBACK_EVENT_TYPE
      )
    ).toHaveLength(0);

    calls.length = 0;
    scripts.clear();
    script("charlie", fail("stopped after output", true));
    script("bravo", { text: "reserve answer" });
    const markedSession = await newSession("charlie-model");
    await expect(
      loop.runTurn(markedSession, "hello", {
        model: selection("charlie"),
        reserves: [selection("bravo")],
      })
    ).rejects.toMatchObject({ noFallback: true });
    expect(calls.map((call) => call.provider)).toEqual(["charlie"]);
    expect(
      (await sessions.history(markedSession)).filter(
        (event) => event.type === LLM_FALLBACK_EVENT_TYPE
      )
    ).toHaveLength(0);
  });

  it("C16 a reserve leaves the others alone", async () => {
    const selected = vi.spyOn(selector, "selectProvider");
    const shutdown = vi.spyOn(selector, "shutdown");
    const activeBefore = selector.provider;

    script("alpha", { text: "alpha answer", delayMs: 400 });
    const othersSession = await newSession("alpha-model");
    const othersTurn = loop.runTurn(othersSession, "hello on alpha", {
      model: selection("alpha"),
    });
    await waitFor(
      async () => calls.filter((call) => call.provider === "alpha").length,
      (count) => count > 0,
      10000
    );

    script("charlie", fail("charlie unavailable"));
    script("bravo", { text: "answer from bravo" });
    const agentSession = await newSession("charlie-model");
    const agentTurn = await loop.runTurn(agentSession, "hello on agent", {
      model: selection("charlie"),
      reserves: [selection("bravo")],
    });
    expect(agentTurn.response?.message.content).toBe("answer from bravo");

    const finished = await othersTurn;
    expect(finished.cancelled).toBe(false);
    expect(finished.response?.message.content).toBe("alpha answer");
    const alphaCall = calls.find((call) => call.provider === "alpha");
    expect(alphaCall?.model).toBe("alpha-model");

    expect(selected).not.toHaveBeenCalled();
    expect(shutdown).not.toHaveBeenCalled();
    expect(selector.provider).toBe(activeBefore);
    expect(selector.provider).toBe("alpha");
    const listed = await request<Array<{ id: string; active?: boolean }>>(
      `${baseUrl}/ai/providers`
    );
    expect(listed.status).toBe(200);
    expect(listed.body.find((entry) => entry.id === "alpha")?.active).toBe(
      true
    );
    expect(listed.body.find((entry) => entry.id === "bravo")?.active).toBe(
      undefined
    );
  });

  it("C17 effort and output limit reach each request", async () => {
    script("charlie", fail("charlie unavailable"));
    script("bravo", { text: "answer from bravo" });
    const effortSession = await newSession("charlie-model");
    await loop.runTurn(effortSession, "hello with effort", {
      model: selection("charlie"),
      reserves: [selection("bravo")],
      reasoningEffort: "high",
    });
    expect(calls.map((call) => `${call.provider}:${call.effort}`)).toEqual([
      "charlie:high",
      "bravo:high",
    ]);

    calls.length = 0;
    scripts.clear();
    script("charlie", { text: "plain answer" });
    const plainSession = await newSession("charlie-model");
    await loop.runTurn(plainSession, "hello without effort", {
      model: selection("charlie"),
    });
    expect(calls[0].effort).toBeUndefined();

    let callerLimit: number | undefined;
    const dispose = bus.register("agent/request", "waterfall", (req: LlmRequest) =>
      callerLimit === undefined ? undefined : { ...req, maxTokens: callerLimit }
    );
    const limits = async (
      agentLimit: number | undefined,
      serverLimit: number | undefined
    ): Promise<number | undefined> => {
      calls.length = 0;
      scripts.clear();
      script("charlie", { text: "limited" });
      callerLimit = serverLimit;
      const sessionId = await newSession("charlie-model");
      await loop.runTurn(sessionId, "hello with a limit", {
        model: selection("charlie"),
        ...(agentLimit !== undefined ? { maxTokens: agentLimit } : {}),
      });
      return calls.at(-1)?.maxTokens;
    };
    try {
      expect(await limits(3000, 4096)).toBe(3000);
      expect(await limits(9000, 4096)).toBe(4096);
      expect(await limits(500, 1024)).toBe(500);
      expect(await limits(undefined, 1024)).toBe(1024);
      expect(await limits(3000, undefined)).toBe(3000);
    } finally {
      dispose();
    }
  });
});
