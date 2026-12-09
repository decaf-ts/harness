/**
 * @description Minimal shape of a plugin contribution consumed by a bundle
 * @summary A contribution carries its `kind` (for example `page`) and a unique
 * `id`, plus any kind-specific fields the contribution registry understands.
 * @interface PluginContributionLike
 * @category Providers
 */
export interface PluginContributionLike {
  kind: string;
  id: string;
  [key: string]: unknown;
}

/**
 * @description Registry that accepts plugin contributions
 * @summary Exposes `register`, which adds a contribution (optionally attributed
 * to a `pluginId`) and returns a disposer that unregisters it.
 * @interface ContributionRegistryLike
 * @category Providers
 */
export interface ContributionRegistryLike {
  register(
    contribution: PluginContributionLike,
    options?: { pluginId?: string }
  ): () => void;
}

/**
 * @description Bundle context passed to a plugin's `register` hook
 * @summary Provides the owning `pluginId`, contribution registration (either a
 * direct `registerContribution` or a shared `contributions` registry), and
 * `effect`, which records a disposer to run when the bundle is unwound.
 * @interface HarnessBundleContext
 * @category Providers
 */
export interface HarnessBundleContext {
  readonly pluginId?: string;
  readonly contributions?: ContributionRegistryLike;
  registerContribution?(contribution: PluginContributionLike): () => void;
  registerPage?(contribution: PluginContributionLike): () => void;
  effect(disposer: () => void): void;
}

/**
 * @description A named plugin bundle with a registration hook
 * @summary `register` performs the bundle's contributions and side effects
 * against the supplied context; `name` identifies the bundle in loader output.
 * @interface HarnessBundle
 * @category Providers
 */
export interface HarnessBundle {
  readonly name: string;
  register(ctx: HarnessBundleContext): void | Promise<void>;
}
