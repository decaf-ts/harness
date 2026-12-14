import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import type {
  HarnessBundleContext,
  ProvidersBundleContext,
} from "./contracts";
import { ProvidersController } from "./http/ProvidersController";
import { HarnessProviderSettings } from "./models/provider.model";
import { HarnessProviderDefault } from "./models/provider-default.model";
import { ProvidersService } from "./services/ProvidersService";

export * from "./contracts";
export * from "./errors";
export * from "./events";
export * from "./models/provider.model";
export * from "./models/provider-default.model";
export * from "./services/connection-test";
export * from "./services/ProvidersService";
export * from "./http/ProvidersController";

/**
 * @description Register the providers backend surfaces on a server context
 * @summary Registers the two persisted models, mounts the `/providers`
 * controller, and attaches the service so persisted custom providers are
 * replayed into the selector and catalog. Callers reach this through the
 * bundle's dynamic import after the page contribution is registered.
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
  ctx.effect(backend.registerModel(HarnessProviderSettings));
  ctx.effect(backend.registerModel(HarnessProviderDefault));
  if (typeof backend.registerController === "function") {
    ctx.effect(backend.registerController(ProvidersController));
  }
  if (!backend.llm) return;
  const service = Service.get<ProvidersService>("harness-providers");
  await service.attach(
    {
      pluginId: ctx.pluginId ?? "providers",
      context: backend.context,
      llm: backend.llm,
      ...(backend.bus ? { bus: backend.bus } : {}),
      ...(backend.sessions ? { sessions: backend.sessions } : {}),
      ...(backend.secrets ? { secrets: backend.secrets } : {}),
      ...(typeof backend.registerLlmProvider === "function"
        ? { registerLlmProvider: backend.registerLlmProvider.bind(backend) }
        : {}),
    },
    ...(backend.context ? [backend.context as never] : [])
  );
  ctx.effect(() => service.dispose());
}
