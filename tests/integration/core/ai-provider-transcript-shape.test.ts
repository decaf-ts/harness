import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, Service } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  submitReport,
} from "../../unit/core/tools/support";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import type { LlmMessage } from "../../../src/shared/session/models";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { AgentLoopService } from "../../../src/backend/core/agent/AgentLoopService";
import { BaseLlmService } from "../../../src/backend/core/llm/LlmService";
import { MockLlmClient } from "../../../src/backend/core/llm/MockLlmClient";
import { resolveLlmConfig } from "../../../src/backend/core/llm/config";
import { type LlmClient, type LlmOfflineResponse, type LlmServiceConfig } from "../../../src/backend/core/llm/interfaces";
import type { LlmModelProviderDescriptor } from "../../../src/backend/core/ai/models";
import { LlmRoutingService } from "../../../src/backend/core/ai/routing/LlmRoutingService";
import { EchoTool } from "./fixtures/echo.tool";
import { afterEach, beforeEach, describe } from "vitest";

// Two offline providers that share the real BaseLlmService streaming pipeline
// (MockLlmClient -> OpenAI frame parser -> LlmResponse). They differ only in
// their provider/model identity and the scripted values, never in structure, so
// any transcript-shape divergence between them is the loop/session log branching
// on provider identity rather than the provider itself.
const PROVIDER_A = { provider: "alpha", model: "alpha-chat" } as const;
const PROVIDER_B = { provider: "beta", model: "beta-chat" } as const;

// Block/role vocabulary the same scenario must produce under every provider.
const EXPECTED_BLOCK_TYPES = [
  ["reasoning", "text", "tool-call"],
  ["text"],
];
const EXPECTED_ASSISTANT_KEYS = [
  ["content", "id", "reasoningContent", "role", "toolCalls"],
  ["content", "id", "role"],
];

class OfflineProvider extends BaseLlmService {
  protected readonly providerId = "offline";

  protected resolveConfig(explicit?: LlmServiceConfig): LlmServiceConfig {
    const provider = explicit?.provider ?? this.providerId;
    const resolved = resolveLlmConfig(provider, explicit);
    return {
      ...resolved,
      provider,
      baseUrl: resolved.baseUrl || `mock://${provider}`,
      model: resolved.model || `${provider}-chat`,
    };
  }

  protected createClient(config: LlmServiceConfig): LlmClient {
    return new MockLlmClient(config, config.responses ?? []);
  }
}

/**
 * The SAME turn scenario for every provider: a reasoning+text+tool-call step,
 * then a final text step. Only provider-specific values (text, reasoning, tool
 * call id, token counts) differ; the response structure is identical.
 */
function transcriptScenario(tag: string): LlmOfflineResponse[] {
  return [
    {
      reasoning: `${tag} reasoning`,
      text: `${tag} first response`,
      toolCalls: [
        {
          id: `${tag}-call-1`,
          name: "echo",
          arguments: JSON.stringify({ text: "hi" }),
        },
      ],
      finishReason: "tool-calls",
      usage: { inputTokens: 7, outputTokens: 3, totalTokens: 10 },
    },
    {
      text: `${tag} final answer`,
      finishReason: "stop",
      usage: { inputTokens: 4, outputTokens: 2, totalTokens: 6 },
    },
  ];
}

function blockTypes(message: LlmMessage): string[] {
  const content = message.content;
  if (typeof content === "string") return ["text"];
  return content.map((block) => String((block as Record<string, any>)?.type));
}

function assistantShape(events: Array<Record<string, any>>) {
  return events
    .filter((event) => event.type === "assistant/message")
    .map((event) => ({
      blockTypes: blockTypes(event.payload.message as LlmMessage),
      keys: Object.keys(event.payload.message as LlmMessage).sort(),
    }));
}

describe("Provider switch keeps transcript shape (integration)", () => {
  const reporter = installReporter("integration-ai-provider-transcript-shape");
  const workspaceRoot = process.cwd();
  const cleanups: Array<() => void> = [];

  let bus: EventBus;
  let sessions: SessionLogService;
  let tools: ToolRegistry;
  let loop: AgentLoopService;
  let adapterAlias: string;

  const track = <T extends () => void>(dispose: T): T => {
    cleanups.push(dispose);
    return dispose;
  };

  const bootProvider = async (
    identity: { provider: string; model: string },
    tag: string
  ): Promise<OfflineProvider> => {
    const provider = new OfflineProvider();
    await provider.boot({
      provider: identity.provider,
      baseUrl: `mock://${identity.provider}`,
      model: identity.model,
      responses: transcriptScenario(tag),
    });
    return provider;
  };

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    adapterAlias = `harness-ai-transcript-shape-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    track(tools.register(new EchoTool()));
    loop = new AgentLoopService();
  });

  afterEach(() => {
    Service.get<LlmRoutingService>("harness-ai-routing").setGlobalPolicy({});
    while (cleanups.length) {
      const dispose = cleanups.pop();
      if (dispose) dispose();
    }
    bus.clear();
    Adapter.unregister(adapterAlias);
  });

  void itReportsOnFailure(
    "same turn under two providers yields the same transcript shape",
    async () => {
      const alpha = await bootProvider(PROVIDER_A, "alpha");
      const beta = await bootProvider(PROVIDER_B, "beta");

      const sessionA = await sessions.createSession({
        title: "provider-alpha",
        model: PROVIDER_A.model,
      });
      const sessionB = await sessions.createSession({
        title: "provider-beta",
        model: PROVIDER_B.model,
      });

      const resultA = await loop.runTurn(sessionA.sessionId, "same prompt", {
        llm: alpha,
        model: { ...PROVIDER_A },
      });
      const resultB = await loop.runTurn(sessionB.sessionId, "same prompt", {
        llm: beta,
        model: { ...PROVIDER_B },
      });

      const report = newReport();

      // 1. Both turns really ran the same multi-step (tool-call) scenario.
      report.assertToBe(2, resultA.steps, "alpha turn executed two steps");
      report.assertToBe(2, resultB.steps, "beta turn executed two steps");

      // 2. Derived transcript role sequence is identical across providers.
      const rolesA = (await sessions.deriveMessages(sessionA.sessionId)).map(
        (message) => message.role
      );
      const rolesB = (await sessions.deriveMessages(sessionB.sessionId)).map(
        (message) => message.role
      );
      report.assertToEqual(
        rolesA,
        rolesB,
        "derived message role sequence matches across providers"
      );
      report.assertToContain(rolesA, "tool", "tool-result role is in the transcript");
      report.assertToContain(
        rolesA,
        "assistant",
        "assistant role is in the transcript"
      );

      // 3. assistant/message durable payload message content block type
      //    sequence matches, and covers the tool-call block shape.
      const shapeA = assistantShape(resultA.events as Array<Record<string, any>>);
      const shapeB = assistantShape(resultB.events as Array<Record<string, any>>);
      report.assertToEqual(
        shapeA,
        shapeB,
        "assistant block-type + key-set shape matches across providers"
      );
      report.assertToEqual(
        EXPECTED_BLOCK_TYPES,
        shapeA.map((shape) => shape.blockTypes),
        "alpha assistant block types cover reasoning/text/tool-call"
      );
      report.assertToEqual(
        EXPECTED_BLOCK_TYPES,
        shapeB.map((shape) => shape.blockTypes),
        "beta assistant block types cover reasoning/text/tool-call"
      );

      // 4. Assistant message key sets match (values may differ).
      report.assertToEqual(
        EXPECTED_ASSISTANT_KEYS,
        shapeA.map((shape) => shape.keys),
        "alpha assistant message key sets are stable"
      );
      report.assertToEqual(
        EXPECTED_ASSISTANT_KEYS,
        shapeB.map((shape) => shape.keys),
        "beta assistant message key sets are stable"
      );

      // 5. The two turns really used different providers/models, and the
      //    provider-specific values differ while the shape does not.
      const assistantA = resultA.events.filter(
        (event) => event.type === "assistant/message"
      );
      const assistantB = resultB.events.filter(
        (event) => event.type === "assistant/message"
      );
      report.assertToEqual(
        [PROVIDER_A.provider, PROVIDER_A.provider],
        assistantA.map((event) => event.payload.provider),
        "alpha assistant messages attributed to the alpha provider"
      );
      report.assertToEqual(
        [PROVIDER_B.provider, PROVIDER_B.provider],
        assistantB.map((event) => event.payload.provider),
        "beta assistant messages attributed to the beta provider"
      );
      report.assertToEqual(
        [PROVIDER_A.model, PROVIDER_A.model],
        assistantA.map((event) => event.payload.model),
        "alpha assistant messages attributed to the alpha model"
      );
      report.assertToEqual(
        [PROVIDER_B.model, PROVIDER_B.model],
        assistantB.map((event) => event.payload.model),
        "beta assistant messages attributed to the beta model"
      );
      report.assertToBe(
        false,
        assistantA[0]?.payload.message?.reasoningContent ===
          assistantB[0]?.payload.message?.reasoningContent,
        "provider-specific values differ (reasoning text)"
      );
      report.assertToBe(
        false,
        assistantA[0]?.payload.message?.toolCalls?.[0]?.id ===
          assistantB[0]?.payload.message?.toolCalls?.[0]?.id,
        "provider-specific values differ (tool call id)"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          roles: rolesA,
          alphaShape: shapeA,
          betaShape: shapeB,
        },
      });
    }
  );

  void itReportsOnFailure(
    "a configured fallback candidate keeps its model on its own provider",
    async () => {
      const routing = Service.get<LlmRoutingService>("harness-ai-routing");
      const catalog: LlmModelProviderDescriptor[] = [
        {
          id: PROVIDER_A.provider,
          models: [
            { provider: PROVIDER_A.provider, model: PROVIDER_A.model },
          ],
        },
        {
          id: PROVIDER_B.provider,
          models: [
            { provider: PROVIDER_B.provider, model: PROVIDER_B.model },
          ],
        },
      ];
      track(routing.initialize({ bus, sessions, providers: catalog }));
      routing.setGlobalPolicy({
        primary: { ...PROVIDER_A },
        fallback: { ...PROVIDER_B },
      });

      const chain = routing.chain("primary", {});
      const modelsByProvider = new Map(
        catalog.map((provider) => [
          provider.id,
          provider.models.map((entry) => entry.model),
        ])
      );

      const report = newReport();
      report.assertToEqual(
        [
          { provider: PROVIDER_A.provider, model: PROVIDER_A.model },
          { provider: PROVIDER_B.provider, model: PROVIDER_B.model },
        ],
        chain.map((selection) => ({
          provider: selection.provider,
          model: selection.model,
        })),
        "fallback chain lists the primary then the fallback candidate"
      );
      for (const selection of chain) {
        report.assertToContain(
          modelsByProvider.get(selection.provider) ?? [],
          selection.model,
          `${selection.provider} owns model ${selection.model}`
        );
      }

      await submitReport(reporter, report, {
        status: 200,
        data: {
          chain: chain.map((selection) => ({
            provider: selection.provider,
            model: selection.model,
          })),
        },
      });
    }
  );
});
