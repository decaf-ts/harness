import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import "../../core/ai/routing/LlmRoutingService";
import "../../core/cost/CostService";
import type { LlmRoutingService } from "../../core/ai/routing/LlmRoutingService";
import type { CostService } from "../../core/cost/CostService";
import type { LlmModelProviderDescriptor } from "../../core/ai/models";
import {
  BUILTIN_MODEL_PRICING,
  priceKey,
} from "../../core/ai/pricing";
import type { LlmSelector } from "../../core/llm/LlmSelector";
import { LLM_MODEL_CATALOG } from "../../../shared/llm/models";
import { HarnessError } from "../../../shared/errors";
import type { BundleContext, HarnessBundle } from "../types";

function costCollectionEnabled(): boolean {
  const raw = process.env.HARNESS__AI__COST;
  if (raw === undefined) return true;
  const normalized = raw.trim().toLowerCase();
  return !(
    normalized === "false" ||
    normalized === "0" ||
    normalized === "off" ||
    normalized === "disabled"
  );
}

function assertCatalogPricing(
  providers: LlmModelProviderDescriptor[]
): void {
  const deepseek = providers.find((provider) => provider.id === "deepseek");
  if (!deepseek) return;
  const catalogIds = new Set(LLM_MODEL_CATALOG.map((model) => model.id));
  const missing = deepseek.models
    .filter((entry) => catalogIds.has(entry.model) && !entry.pricing)
    .map((entry) => entry.model);
  if (missing.length > 0) {
    throw new HarnessError(
      `Built-in pricing is missing for DeepSeek catalog model(s): ${missing.join(", ")}`,
      "ConfigurationError",
      500
    );
  }
}

function providerDescriptors(ctx: BundleContext): LlmModelProviderDescriptor[] {
  const llm = ctx.llm as LlmSelector | undefined;
  if (!llm || typeof llm.providers !== "function") return [];
  const descriptors = llm.providers().map((provider) => ({
    id: provider.id,
    ...(provider.label ? { label: provider.label } : {}),
    ...(provider.defaultModel ? { defaultModel: provider.defaultModel } : {}),
    models: provider.models.map((model) => {
      const pricing = BUILTIN_MODEL_PRICING[priceKey(provider.id, model)];
      return {
        provider: provider.id,
        model,
        ...(pricing ? { pricing } : {}),
      };
    }),
  }));
  assertCatalogPricing(descriptors);
  return descriptors;
}

export const aiBundle: HarnessBundle = {
  name: "ai",
  register(ctx: BundleContext): void {
    const providers = providerDescriptors(ctx);
    const routing = Service.get<LlmRoutingService>("harness-ai-routing");
    ctx.effect(
      routing.initialize(
        { bus: ctx.bus, sessions: ctx.sessions, providers },
        {},
        ctx.context
      )
    );

    if (!costCollectionEnabled()) return;

    const cost = Service.get<CostService>("harness-cost");
    ctx.effect(
      cost.initialize(
        {
          bus: ctx.bus,
          sessions: ctx.sessions,
          providers,
          alias: ctx.sessions?.adapterAlias,
        },
        {},
        ctx.context
      )
    );
    // Models the providers no longer list keep their price, so older sessions
    // and workflows that name them still have a cost.
    for (const [key, price] of Object.entries(BUILTIN_MODEL_PRICING)) {
      const [provider, model] = key.split("::");
      // A typed or catalog price must not keep the built-in one out: clearing it falls back here.
      if (!cost.registeredPrice(provider, model)) {
        cost.registerPrice(provider, model, price);
      }
    }
  },
};
