/**
 * @description Minimal shape of a plugin contribution accepted by the host.
 * @summary `kind` selects the contribution type (for example `page` or
 * `inspectorTab`) and `id` is its stable identity; extra fields are
 * contribution-specific and passed through to the host.
 * @interface PluginContributionLike
 * @category Plugins
 * @memberOf module:harness/plugins/studio-workflows
 */
export interface PluginContributionLike {
  kind: string;
  id: string;
  [key: string]: unknown;
}

/**
 * @description Registry a bundle can register contributions with.
 * @interface ContributionRegistryLike
 * @category Plugins
 * @memberOf module:harness/plugins/studio-workflows
 */
export interface ContributionRegistryLike {
  register(
    contribution: PluginContributionLike,
    options?: { pluginId?: string }
  ): () => void;
}

/**
 * @description Context handed to a bundle when it registers.
 * @summary Provides the optional host registry helpers and an `effect`
 * disposer collector so registrations are cleaned up on unload.
 * @interface HarnessBundleContext
 * @category Plugins
 * @memberOf module:harness/plugins/studio-workflows
 */
export interface HarnessBundleContext {
  readonly pluginId?: string;
  readonly contributions?: ContributionRegistryLike;
  registerContribution?(contribution: PluginContributionLike): () => void;
  registerPage?(contribution: PluginContributionLike): () => void;
  effect(disposer: () => void): void;
}

/**
 * @description A named bundle of plugin contributions.
 * @interface HarnessBundle
 * @category Plugins
 * @memberOf module:harness/plugins/studio-workflows
 */
export interface HarnessBundle {
  readonly name: string;
  register(ctx: HarnessBundleContext): void | Promise<void>;
}
