import "reflect-metadata";
import { Body, Controller, Get, Put } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { LlmSelector } from "../../core/llm/LlmSelector";
import type { LlmRoutingService } from "../../core/ai/routing/LlmRoutingService";
import type { LlmRoutingPolicy } from "../../core/ai/models";
import { HarnessError } from "../../../shared/errors";

function llm(): LlmSelector {
  return Service.get<LlmSelector>("harness-llm");
}

function routing(): LlmRoutingService {
  return Service.get<LlmRoutingService>("harness-ai-routing");
}

/**
 * @description REST surface for AI providers and model routing.
 * @summary Mounted at `/ai`. `GET /ai/providers` lists the registered model
 * providers and their models; `GET /ai/routing` returns the resolved role plan;
 * `PUT /ai/routing` replaces the global routing policy layer. The cost ledger
 * lives on the same `/ai` prefix in {@link CostController}. Every handler passes
 * the decaf request context.
 * @class AiController
 * @category AI
 */
@Controller("ai")
export class AiController {
  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List the configured model providers (a key or an address) and their models.
   */
  @Get("providers")
  providers() {
    return llm().configuredProviders();
  }

  /**
   * @description Resolve the current routing plan for every role.
   */
  @Get("routing")
  routingPlan() {
    return this.plan();
  }

  /**
   * @description Replace the global routing policy layer and return the plan.
   */
  @Put("routing")
  setRouting(@Body() body: { policy?: LlmRoutingPolicy } | LlmRoutingPolicy) {
    if (!body || typeof body !== "object") {
      throw new HarnessError(
        "A routing policy object is required",
        "ValidationError",
        400
      );
    }
    const policy =
      (body as { policy?: LlmRoutingPolicy }).policy ?? (body as LlmRoutingPolicy);
    routing().setGlobalPolicy(policy);
    return this.plan();
  }

  private plan() {
    try {
      return { configured: true, plan: routing().plan() };
    } catch (error: unknown) {
      return {
        configured: false,
        plan: {},
        reason: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
