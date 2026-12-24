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
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import {
  AgentLoopService,
  type LlmServiceLike,
} from "../../../src/backend/core/agent/AgentLoopService";
import type {
  LlmRequest,
  LlmResponse,
} from "../../../src/backend/core/llm/LlmService";
import {
  LLM_FALLBACK_CHANNEL,
  LLM_FALLBACK_EVENT_TYPE,
  LlmRoutingService,
} from "../../../src/backend/core/ai/routing/LlmRoutingService";
import { afterEach, beforeEach, describe } from "vitest";

const PRIMARY_MODEL = "primary-model";
const CHEAP = { provider: "cheap-provider", model: "cheap-model" };
const FALLBACK = { provider: "fallback-provider", model: "fallback-model" };

// A realistic provider rate-limit error carrying every secret shape the
// redactor must scrub: a bearer token, an sk- key, URL userinfo, a query
// string, and a fragment.
const RAW_ERROR =
  "429 rate limit exceeded for Bearer sk-live-secret at https://user:pass@api.example.com/v1?api_key=topsecret#frag";

const FORBIDDEN = [
  "sk-live-secret",
  "user:pass",
  "api_key=topsecret",
  "topsecret",
  "#frag",
];

function expectRedacted(detail: string | undefined): boolean {
  if (typeof detail !== "string" || detail.length === 0) return false;
  if (!detail.includes("api.example.com")) return false;
  return FORBIDDEN.every((token) => !detail.includes(token));
}

/**
 * A fake `LlmServiceLike` that rejects the primary model with a 429 and serves
 * the fallback candidate. It keys off `request.model` (the loop rewrites the
 * request model for each routing candidate), so no live provider is involved.
 */
function rateLimitedLlm(attempts: string[]): LlmServiceLike {
  return {
    modelName: PRIMARY_MODEL,
    async stream(request: LlmRequest): Promise<LlmResponse> {
      attempts.push(request.model);
      if (request.model === PRIMARY_MODEL) {
        throw new Error(RAW_ERROR);
      }
      return {
        message: {
          id: `msg-${attempts.length}`,
          role: "assistant",
          content: "served-by-fallback",
        },
        usage: { inputTokens: 5, outputTokens: 2, totalTokens: 7 },
        finishReason: "stop",
        logprobs: [],
      };
    },
  };
}

describe("Forced 429 -> real-turn routing fallback (integration)", () => {
  const reporter = installReporter("integration-ai-fallback-429");
  const workspaceRoot = process.cwd();
  const cleanups: Array<() => void> = [];

  let bus: EventBus;
  let sessions: SessionLogService;
  let tools: ToolRegistry;
  let loop: AgentLoopService;
  let routing: LlmRoutingService;
  let sessionId: string;
  let adapterAlias: string;

  const track = <T extends () => void>(dispose: T): T => {
    cleanups.push(dispose);
    return dispose;
  };

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    adapterAlias = `harness-ai-fallback-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    loop = new AgentLoopService();
    routing = Service.get<LlmRoutingService>("harness-ai-routing");
    track(routing.initialize({ bus, sessions }));
    routing.setGlobalPolicy({ cheap: { ...CHEAP }, fallback: { ...FALLBACK } });
    const session = await sessions.createSession({
      title: "forced-429",
      model: PRIMARY_MODEL,
    });
    sessionId = session.sessionId;
  });

  afterEach(() => {
    routing.setGlobalPolicy({});
    while (cleanups.length) {
      const dispose = cleanups.pop();
      if (dispose) dispose();
    }
    bus.clear();
    Adapter.unregister(adapterAlias);
  });

  void itReportsOnFailure(
    "falls back from a forced 429 and records a redacted fallback event + bus frame",
    async () => {
      const attempts: string[] = [];
      const frames: Array<Record<string, any>> = [];
      track(
        bus.register(LLM_FALLBACK_CHANNEL, "emit", (payload: any) => {
          frames.push(payload);
        })
      );

      const result = await loop.runTurn(sessionId, "hello", {
        llm: rateLimitedLlm(attempts),
        model: PRIMARY_MODEL,
      });

      const report = newReport();

      // The fallback candidate really executed: primary was attempted first,
      // then the cheap model served the turn to completion.
      report.assertToEqual(
        [PRIMARY_MODEL, CHEAP.model],
        attempts,
        "primary attempted then cheap fallback executed"
      );
      report.assertToBe(true, result.steps >= 1, "turn executed at least one step");
      report.assertToBe(false, result.cancelled, "turn completed, not cancelled");
      report.assertToBe("stop", result.finishReason, "turn finish reason");
      report.assertToBe(
        "served-by-fallback",
        result.response?.message.content,
        "fallback candidate produced the response"
      );

      const types = result.events.map((event) => event.type);
      report.assertToBe(true, types.includes("turn/end"), "durable turn/end present");
      report.assertToBe(
        true,
        types.includes("assistant/message"),
        "durable assistant/message present"
      );
      const assistant = result.events.find(
        (event) => event.type === "assistant/message"
      );
      report.assertToBe(
        CHEAP.provider,
        assistant?.payload.provider,
        "served assistant message is attributed to the fallback provider"
      );
      report.assertToBe(
        CHEAP.model,
        assistant?.payload.model,
        "served assistant message is attributed to the fallback model"
      );

      // Durable session event.
      const history = await sessions.history(sessionId);
      const fallbackEvents = history.filter(
        (event) => event.type === LLM_FALLBACK_EVENT_TYPE
      );
      report.assertToBe(
        1,
        fallbackEvents.length,
        "one durable ai/routing-fallback event"
      );
      const durable = fallbackEvents[0]?.payload ?? {};
      report.assertToBe("rate-limit", durable.reason, "durable fallback reason");
      report.assertToEqual(
        { provider: "custom", model: PRIMARY_MODEL },
        { provider: durable.from?.provider, model: durable.from?.model },
        "durable fallback from selection"
      );
      report.assertToEqual(
        { provider: CHEAP.provider, model: CHEAP.model },
        { provider: durable.to?.provider, model: durable.to?.model },
        "durable fallback to selection"
      );
      report.assertToBe(
        true,
        expectRedacted(durable.detail),
        "durable fallback detail is redacted"
      );

      // Live event-bus frame.
      report.assertToBe(1, frames.length, "one ai/fallback bus frame published");
      const frame = frames[0] ?? {};
      report.assertToBe("rate-limit", frame.reason, "bus frame reason");
      report.assertToEqual(
        { provider: CHEAP.provider, model: CHEAP.model },
        { provider: frame.to?.provider, model: frame.to?.model },
        "bus frame to selection"
      );
      report.assertToBe(
        true,
        expectRedacted(frame.detail),
        "bus frame detail is redacted"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          attempts,
          fallback: {
            reason: durable.reason,
            from: durable.from,
            to: durable.to,
          },
        },
      });
    }
  );
});
