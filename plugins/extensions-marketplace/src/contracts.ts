/**
 * @description Category a marketplace entry belongs to
 * @summary Coarse grouping the client uses to section the marketplace. Values
 * are open strings so a future catalog can add a category without a contract
 * change.
 * @typedef {string} MarketplaceCategory
 * @category Plugins
 * @memberOf module:harness-extensions-marketplace
 */
export type MarketplaceCategory =
  | "workspace"
  | "work"
  | "automation"
  | "integrations"
  | "ai"
  | "studio"
  | "experience"
  | "context"
  | "authoring"
  | "attention"
  | "extensions";

/**
 * @description One curated, installable first-party plugin
 * @summary Static catalog metadata. `packageName` is the npm package the
 * harness loader keys on (and the `:id` used by `GET /plugins/:id/detail` and
 * the enable/disable routes). `npm`/`source` are what the approval-gated
 * `harness_plugins` install action consumes.
 * @interface MarketplaceCatalogEntry
 * @property {string[]} [tags] - optional discovery tags.
 * @category Plugins
 * @memberOf module:harness-extensions-marketplace
 */
export interface MarketplaceCatalogEntry {
  /** Stable plugin id from the package manifest (`decaf.plugin.id`). */
  readonly id: string;
  /** npm package name the loader tracks and the detail route resolves. */
  readonly packageName: string;
  /** Human-readable display name. */
  readonly name: string;
  /** Short description shown on the marketplace card. */
  readonly description: string;
  /** Marketplace section the entry belongs to. */
  readonly category: MarketplaceCategory;
  /** npm spec / source passed to the `harness_plugins` install action. */
  readonly npm: string;
  /** Repository or homepage source for the package. */
  readonly source: string;
  /** Optional documentation homepage. */
  readonly homepage?: string;
  /** Whether the package ships in the harness repo as first-party. */
  readonly bundled: boolean;
  readonly tags?: readonly string[];
}

/**
 * @description Live state merged onto a catalog entry by the controller
 * @summary Adds installed/enabled flags from the live plugin loader and the
 * approval-gated install descriptor plus the reuse path to the core detail
 * route. A curated entry that is not installed still round-trips cleanly: it
 * reports `installed: false` and an `install` descriptor.
 * @interface MarketplaceEntryView
 * @extends MarketplaceCatalogEntry
 * @category Plugins
 * @memberOf module:harness-extensions-marketplace
 */
export interface MarketplaceEntryView extends MarketplaceCatalogEntry {
  /** Whether the package is currently discovered/installed. */
  readonly installed: boolean;
  /** Whether the installed plugin's bundles are currently active. */
  readonly enabled: boolean;
  /** Encoded path to the core `GET /plugins/:id/detail` route. */
  readonly detailPath: string;
  /** Approval-gated install descriptor (no raw REST install route). */
  readonly install: {
    /** Always `true`; install must go through an approval. */
    readonly approvalGated: true;
    /** Tool that performs the install. */
    readonly tool: "harness_plugins";
    /** Tool action that performs the install. */
    readonly action: "install";
    /** npm spec the install action receives. */
    readonly npm: string;
  };
}

/**
 * @description Marketplace catalog response
 * @interface MarketplaceCatalogView
 * @category Plugins
 * @memberOf module:harness-extensions-marketplace
 */
export interface MarketplaceCatalogView {
  /** Static revision of the curated catalog (bumped when the list changes). */
  readonly catalogRevision: number;
  /** Curated entries merged with live installed/enabled state. */
  readonly entries: MarketplaceEntryView[];
}

/**
 * @description Minimal shape of a plugin contribution this bundle registers
 * @interface PluginContributionLike
 * @category Plugins
 * @memberOf module:harness-extensions-marketplace
 */
export interface PluginContributionLike {
  /** Contribution kind, for example `page` or `statusItem`. */
  kind: string;
  /** Stable contribution id. */
  id: string;
  /** Additional contribution-specific fields. */
  [key: string]: unknown;
}

/**
 * @description Registry that accepts plugin contributions
 * @interface ContributionRegistryLike
 * @category Plugins
 * @memberOf module:harness-extensions-marketplace
 */
export interface ContributionRegistryLike {
  /**
   * @param {PluginContributionLike} contribution - the contribution to register.
   * @param {object} [options] - registration options.
   * @param {string} [options.pluginId] - owning plugin id.
   * @returns {function(): void} a disposer that unwinds the contribution.
   */
  register(
    contribution: PluginContributionLike,
    options?: { pluginId?: string }
  ): () => void;
}

/**
 * @description Bundle context handed to a plugin's `register` hook
 * @summary Mirrors the harness bundle surface the marketplace uses; the real
 * context is larger. Every registration is pushed through `effect` so disabling
 * the plugin unwinds it.
 * @interface HarnessBundleContext
 * @category Plugins
 * @memberOf module:harness-extensions-marketplace
 */
export interface HarnessBundleContext {
  /** Id of the plugin that owns the context. */
  readonly pluginId?: string;
  /** Shared contribution registry, when the host exposes one. */
  readonly contributions?: ContributionRegistryLike;
  /**
   * @param {PluginContributionLike} contribution - a page contribution.
   * @returns {function(): void} a disposer that unwinds the registration.
   */
  registerPage?(contribution: PluginContributionLike): () => void;
  /**
   * @param {PluginContributionLike} contribution - a generic contribution.
   * @returns {function(): void} a disposer that unwinds the registration.
   */
  registerContribution?(contribution: PluginContributionLike): () => void;
  /**
   * @param {unknown} controller - the controller class to mount.
   * @returns {function(): void} a disposer that unmounts the controller.
   */
  registerController?(controller: unknown): () => void;
  /**
   * @param {function(): void} disposer - cleanup to run when the plugin unloads.
   * @returns {void}
   */
  effect(disposer: () => void): void;
}

/**
 * @description A named plugin bundle with a registration hook
 * @interface HarnessBundle
 * @category Plugins
 * @memberOf module:harness-extensions-marketplace
 */
export interface HarnessBundle {
  /** Bundle name, matching the plugin id. */
  readonly name: string;
  /**
   * @param {HarnessBundleContext} ctx - the host bundle context.
   * @returns {void | Promise<void>} a promise when registration is async.
   */
  register(ctx: HarnessBundleContext): void | Promise<void>;
}
