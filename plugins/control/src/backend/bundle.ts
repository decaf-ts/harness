/**
 * @description Plugin bundle that wires the control service, providers, HTTP controller, tools and commands.
 */
import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { defineBundle } from "@decaf-ts/integrations/plugins/sdk";
import { ControlService } from "./services/ControlService.js";
import { ControlAuditService } from "./services/ControlAuditService.js";
import { ControlController } from "./http/ControlController.js";
import { ControlSubscriptionSource } from "./updates/ControlSubscriptionSource.js";
import { registerBuiltinProviders } from "./providers/index.js";
import { registerControlCommands } from "./commands/index.js";
import { createControlTools } from "./tools/control.tools.js";

void ControlAuditService;

function resolveControllerRouteService(context: any): any {
  const attempts = [
    () =>
      typeof context?.resolve === "function"
        ? context.resolve("harness-controller-routes")
        : undefined,
    () =>
      typeof context?.services?.resolve === "function"
        ? context.services.resolve("harness-controller-routes")
        : undefined,
  ];
  for (const attempt of attempts) {
    try {
      const resolved = attempt();
      if (resolved && typeof resolved.list === "function") return resolved;
    } catch {
      // try the next resolver
    }
  }
  return undefined;
}

/**
 * @description Server side of the control plugin
 * @summary Configures the registered `harness-control` service with the bundle's
 * host context, registers every built-in surface provider, exposes the
 * `/control/v1` Nest controller, registers the control meta-tools, and registers
 * policy-filtered commands. Every registration returns a disposer that is
 * collected through `context.effect`, so disabling the plugin unwinds the whole
 * control surface cleanly.
 * @const controlBundle
 * @category Control
 */
export const controlBundle = defineBundle({
  name: "control",
  register(context: any): void {
    const control = Service.get<ControlService>("harness-control");
    let hostBus: any;
    try {
      hostBus = Service.get<any>("harness-event-bus") ?? context.bus;
    } catch {
      hostBus = context.bus;
    }
    control.configure({
      context: context.context,
      bus: hostBus,
      harnessHome: context.harnessHome,
      config: context.config,
      environment: process.env,
    });
    context.effect(() => control.deactivate());

    const disposeProviders = registerBuiltinProviders(control, {
      context,
      bus: context.bus,
      controllerRoutes: resolveControllerRouteService(context),
    });
    context.effect(disposeProviders);

    if (typeof context.registerController === "function") {
      context.effect(context.registerController(ControlController));
    }

    try {
      const updates = Service.get<
        Service & { register(source: ControlSubscriptionSource): () => void }
      >("harness-update-sources");
      context.effect(
        updates.register(new ControlSubscriptionSource(control))
      );
    } catch {
      // No updates entry in this host.
    }

    if (context.tools && typeof context.tools.register === "function") {
      for (const tool of createControlTools()) {
        context.effect(context.tools.register(tool));
      }
    }

    if (context.contributions || context.commands) {
      context.effect(registerControlCommands(context, control));
    }
  },
});

/**
 * @description Bundle list exported for plugin discovery
 * @const bundles
 * @category Control
 */
export const bundles = [controlBundle];
export default controlBundle;
