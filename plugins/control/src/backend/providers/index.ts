/**
 * @description Registers the built-in control surface providers (system, usage, inbox, sessions, workspaces, settings, storyboard, workflows, creator, controller-route and contribution surfaces).
 * @summary Composes the fixed domain providers with the generic
 * controller-route provider for harness core domains and the contribution
 * provider for plugin catalogue surfaces, unwinding all of them in reverse
 * order through one idempotent disposer.
 */
import { controlError } from "@decaf-ts/integrations/control";
import type { ControlService } from "../services/ControlService.js";
import { registerCreatorProvider } from "./creator.js";
import { registerInboxProvider } from "./inbox.js";
import { registerSessionProvider } from "./session.js";
import { registerSettingsProvider } from "./settings.js";
import { registerStoryboardProvider } from "./storyboard.js";
import { registerSystemProvider } from "./system.js";
import { registerUsageProvider } from "./usage.js";
import { registerWorkflowProvider } from "./workflow.js";
import { registerWorkspaceProvider } from "./workspace.js";
import {
  registerContributionProvider,
  type ContributionProviderOptions,
} from "./contributions/index.js";
import { registerControllerRouteProvider } from "./controllers/index.js";

/**
 * @description Registers every built-in control surface provider
 * @summary Registers the system, usage, inbox, session, workspace, settings,
 * storyboard, workflow and creator surfaces plus the generic controller-route
 * provider and the contribution provider on the control service. A provider
 * registration failure is wrapped as an `INTERNAL` control error. Returns one
 * idempotent disposer that unwinds all provider registrations in reverse order,
 * ignoring individual disposal failures so the rest still unwind.
 * @param {ControlService} control - the control service receiving the surfaces.
 * @param {ContributionProviderOptions} [contributionOptions={}] - host overrides passed to the contribution and controller-route providers.
 * @return {function(): void} an idempotent disposer that unregisters every provider.
 * @function registerBuiltinProviders
 * @category Control
 * @memberOf module:harness-control
 */
export function registerBuiltinProviders(
  control: ControlService,
  contributionOptions: ContributionProviderOptions = {}
): () => void {
  const disposers: Array<() => void> = [];
  const register = (fn: (control: ControlService) => () => void): void => {
    try {
      disposers.push(fn(control));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw controlError(
        "INTERNAL",
        `control provider registration failed: ${message}`
      );
    }
  };
  register(registerSystemProvider);
  register(registerUsageProvider);
  register(registerInboxProvider);
  register(registerSessionProvider);
  register(registerWorkspaceProvider);
  register(registerSettingsProvider);
  register(registerStoryboardProvider);
  register(registerWorkflowProvider);
  register(registerCreatorProvider);
  register((service) =>
    registerControllerRouteProvider(service, contributionOptions.controllerRoutes)
  );
  register((service) => registerContributionProvider(service, contributionOptions));
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    for (const dispose of disposers.splice(0).reverse()) {
      try {
        dispose();
      } catch {
        // keep unwinding
      }
    }
  };
}

/**
 * @description Re-exported contribution provider options and provider registration functions
 * @typedef {function} registerContributionProvider
 * @category Control
 * @memberOf module:harness-control
 */
export type { ContributionProviderOptions };
export {
  registerContributionProvider,
  registerUsageProvider,
  registerInboxProvider,
  registerSessionProvider,
  registerWorkspaceProvider,
  registerSettingsProvider,
  registerStoryboardProvider,
  registerWorkflowProvider,
  registerCreatorProvider,
  registerSystemProvider,
  registerControllerRouteProvider,
};
