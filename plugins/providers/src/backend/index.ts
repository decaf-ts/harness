/**
 * @module harness-providers/backend
 * @description Server side of the providers plugin.
 */
import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { expose } from "@decaf-ts/for-nest";
import type {
  HarnessBundleContext,
  ProvidersBundleContext,
} from "../shared/contracts";
import { CustomProvider } from "../shared/models/CustomProvider";
import { ProviderDefault } from "../shared/models/ProviderDefault";
import type { LlmCore } from "@decaf-ts/harness/llm";
import { createChatCompletionsAdapter } from "./adapters";
import { PriceCatalog, type CostPrices } from "./services/price-catalog";
import { ProvidersController } from "./http/ProvidersController";
import { ProvidersService } from "./services/ProvidersService";

export * from "../shared";
export * from "./adapters";
export * from "./services/connection-test";
export * from "./services/price-catalog";
export * from "./services/ProvidersService";
export * from "./http/ProvidersController";

// The service guards the address, the protocol and the credential of a row: no
// generated route may write around it. Applied here, as `shared/` cannot import for-nest.
expose("never")(CustomProvider);
expose("never")(ProviderDefault);

/**
 * @description Register the providers backend surfaces on a server context
 * @summary Registers the two persisted models and the `/providers` controller,
 * then the LLM adapter, which lists nothing, and binds the boot provider it now
 * serves. Last, it attaches the service, which registers the saved rows. Every
 * registration is undone in reverse order when the plugin is disabled.
 * @param {HarnessBundleContext} ctx - the bundle context.
 * @param {ProvidersBundleContext} backend - the server-enabled context.
 * @return {Promise<void>}
 * @function registerProvidersBackend
 * @category Providers
 */
export async function registerProvidersBackend(
  ctx: HarnessBundleContext,
  backend: ProvidersBundleContext
): Promise<void> {
  if (typeof backend.registerModel !== "function") return;
  ctx.effect(backend.registerModel(CustomProvider));
  ctx.effect(backend.registerModel(ProviderDefault));
  if (typeof backend.registerController === "function") {
    ctx.effect(backend.registerController(ProvidersController));
  }
  const { llm, llmCore } = backend;
  if (!llm) return;
  const args = backend.context ? [backend.context as never] : [];
  if (llmCore && llm.registerAdapter) {
    ctx.effect(
      llm.registerAdapter("*", createChatCompletionsAdapter(llmCore as LlmCore))
    );
    await llm.rebind?.(...args);
  }
  let cost: CostPrices | undefined;
  try {
    cost = Service.get<any>("harness-cost") as CostPrices;
  } catch {
    // a host with no cost tracking keeps no price
  }
  const service = Service.get<ProvidersService>("harness-providers");
  await service.attach(
    {
      pluginId: ctx.pluginId ?? "providers",
      context: backend.context,
      llm,
      ...(cost ? { cost, priceCatalog: new PriceCatalog() } : {}),
      ...(llmCore ? { llmCore: llmCore as LlmCore } : {}),
      ...(backend.bus ? { bus: backend.bus } : {}),
      ...(backend.sessions ? { sessions: backend.sessions } : {}),
      ...(backend.secrets ? { secrets: backend.secrets } : {}),
      ...(typeof backend.registerLlmProvider === "function"
        ? { registerLlmProvider: backend.registerLlmProvider.bind(backend) }
        : {}),
    },
    ...args
  );
  ctx.effect(() => service.dispose());
}
