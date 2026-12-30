/**
 * @module harness-workspaces/backend/contracts
 * @description Structural contracts of the harness bundle context.
 */

/**
 * @description Structural contribution envelope the loader accepts.
 * @interface PluginContributionLike
 */
export interface PluginContributionLike {
  kind: string;
  id: string;
  [key: string]: unknown;
}

/**
 * @description Structural view of the harness contribution registry.
 * @interface ContributionRegistryLike
 */
export interface ContributionRegistryLike {
  register(
    contribution: PluginContributionLike,
    options?: { pluginId?: string }
  ): () => void;
}

/**
 * @description Structural subset of the harness bundle context.
 * @summary Declared locally so the plugin package does not depend on the
 * harness package; the loader supplies the real context at activation.
 * @interface HarnessBundleContext
 */
export interface HarnessBundleContext {
  readonly pluginId?: string;
  readonly contributions?: ContributionRegistryLike;
  registerContribution?(contribution: PluginContributionLike): () => void;
  registerPage?(contribution: PluginContributionLike): () => void;
  registerModel(model: unknown): () => void;
  registerController(controller: unknown): () => void;
  effect(disposer: () => void): void;
}

/**
 * @description Structural harness bundle contract.
 * @interface HarnessBundle
 */
export interface HarnessBundle {
  readonly name: string;
  register(ctx: HarnessBundleContext): void | Promise<void>;
}
