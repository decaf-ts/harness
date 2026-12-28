/**
 * @module harness-providers/cli/backend
 * @description Server side of the CLIs installed on this computer.
 */
import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { expose } from "@decaf-ts/for-nest";
import type { LlmCore } from "@decaf-ts/harness/llm";
import type { HarnessBundleContext, ProvidersBundleContext } from "../../shared/contracts";
import { CliProfile } from "../shared/models/CliProfile";
import { CliProvider } from "../shared/models/CliProvider";
import { CliSession } from "../shared/models/CliSession";
import type { CliService } from "./CliService";
import { CliController } from "./http/CliController";
import { CliModelsController } from "./http/CliModelsController";
import { CliProfilesController } from "./http/CliProfilesController";

export * from "../shared";
export * from "./CliDriver";
export * from "./CliService";
export * from "./drivers";
export * from "./http/CliController";
export * from "./http/CliModelsController";
export * from "./http/CliProfilesController";
export * from "./processes";

// These rows say which program runs, with which login: no generated route may write around the
// service. Applied here, as `shared/` cannot import for-nest.
for (const row of [CliProvider, CliProfile, CliSession]) expose("never")(row);

/**
 * @description Register the CLIs on a server context
 * @summary The three models, the three controllers of `/cli` and the service, which offers the
 * models of the CLIs that are on. Turning the plugin off undoes it, and waits for the processes to end.
 * @param {HarnessBundleContext} ctx - the bundle context.
 * @param {ProvidersBundleContext} backend - the same context, with the server side.
 * @return {Promise<void>}
 * @function registerCliBackend
 * @category Providers
 */
export async function registerCliBackend(
  ctx: HarnessBundleContext,
  backend: ProvidersBundleContext
): Promise<void> {
  if (typeof backend.registerModel !== "function") return;
  for (const row of [CliProvider, CliProfile, CliSession]) ctx.effect(backend.registerModel(row));
  if (typeof backend.registerController === "function") {
    for (const controller of [CliController, CliModelsController, CliProfilesController]) {
      ctx.effect(backend.registerController(controller));
    }
  }
  const service = Service.get<CliService>("harness-cli");
  // Before `attach`, which may fail half way. The loader waits for the promise.
  ctx.effect(() => service.dispose());
  await service.attach(
    {
      pluginId: ctx.pluginId ?? "providers",
      ...(ctx.harnessHome ? { harnessHome: ctx.harnessHome } : {}),
      ...(backend.llm ? { llm: backend.llm } : {}),
      ...(backend.llmCore ? { llmCore: backend.llmCore as LlmCore } : {}),
      ...(backend.secrets ? { secrets: backend.secrets } : {}),
      ...(typeof backend.registerLlmProvider === "function"
        ? { registerLlmProvider: backend.registerLlmProvider.bind(backend) }
        : {}),
    },
    ...(backend.context ? [backend.context as never] : [])
  );
}
