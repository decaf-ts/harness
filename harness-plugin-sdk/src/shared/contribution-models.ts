import type {
  FlowStepContribution,
  LocaleNamespaceContribution,
  PageContribution,
  PanelContribution,
  PluginContribution,
  PluginContributionKind,
  PluginContributionOfKind,
  ThemeContribution,
} from "@decaf-ts/ui-decorators/plugin";
import type {
  FlowOptions,
  LocaleOptions,
  PageOptions,
  PanelOptions,
  ThemeOptions,
} from "@decaf-ts/ui-decorators/plugin";

/**
 * @description Shared model for a panel contribution.
 * @summary Typed alias of the standalone plugin API `PanelContribution`, kept
 * under a plugin-authoring name so the SDK can expose contribution models from
 * one import.
 * @typedef {Object} PanelModel
 * @memberOf module:harness-plugin-sdk.shared
 */
export type PanelModel = PanelContribution;

/**
 * @description Shared model for a page contribution.
 * @typedef {Object} PageModel
 * @memberOf module:harness-plugin-sdk.shared
 */
export type PageModel = PageContribution;

/**
 * @description Shared model for a flow-step contribution.
 * @typedef {Object} FlowModel
 * @memberOf module:harness-plugin-sdk.shared
 */
export type FlowModel = FlowStepContribution;

/**
 * @description Shared model for a theme contribution.
 * @typedef {Object} ThemeModel
 * @memberOf module:harness-plugin-sdk.shared
 */
export type ThemeModel = ThemeContribution;

/**
 * @description Shared model for a locale namespace contribution.
 * @typedef {Object} LocaleModel
 * @memberOf module:harness-plugin-sdk.shared
 */
export type LocaleModel = LocaleNamespaceContribution;

/**
 * @description Shared model for any contribution kind.
 * @typedef {Object} ContributionModel
 * @memberOf module:harness-plugin-sdk.shared
 */
export type ContributionModel = PluginContribution;

/**
 * @description Union of every contribution model, narrowed by `kind`.
 * @typedef {Object} ContributionModelOfKind
 * @memberOf module:harness-plugin-sdk.shared
 */
export type ContributionModelOfKind<K extends PluginContributionKind> =
  PluginContributionOfKind<K>;

/**
 * @description Builds a panel contribution model.
 * @summary Convenience factory for code that constructs contributions
 * imperatively; decorator-authored panels use `@panel` instead.
 * @param {PanelOptions} options Panel fields.
 * @returns {PanelContribution} A panel contribution.
 * @function createPanelModel
 * @memberOf module:harness-plugin-sdk.shared
 */
export function createPanelModel(options: PanelOptions): PanelContribution {
  return { ...options, kind: "panel" };
}

/**
 * @description Builds a page contribution model.
 * @param {PageOptions} options Page fields.
 * @returns {PageContribution} A page contribution.
 * @function createPageModel
 * @memberOf module:harness-plugin-sdk.shared
 */
export function createPageModel(options: PageOptions): PageContribution {
  return { ...options, kind: "page", id: options.id ?? options.path };
}

/**
 * @description Builds a flow-step contribution model.
 * @param {FlowOptions} options Flow fields.
 * @returns {FlowStepContribution} A flow contribution.
 * @function createFlowModel
 * @memberOf module:harness-plugin-sdk.shared
 */
export function createFlowModel(options: FlowOptions): FlowStepContribution {
  return {
    ...options,
    kind: "flow",
    id: options.id ?? `${options.phase}:${options.component ?? "step"}`,
  };
}

/**
 * @description Builds a theme contribution model.
 * @param {ThemeOptions} options Theme fields.
 * @returns {ThemeContribution} A theme contribution.
 * @function createThemeModel
 * @memberOf module:harness-plugin-sdk.shared
 */
export function createThemeModel(options: ThemeOptions): ThemeContribution {
  return { ...options, kind: "theme", id: options.id ?? options.name };
}

/**
 * @description Builds a locale namespace contribution model.
 * @param {LocaleOptions} options Locale fields.
 * @returns {LocaleNamespaceContribution} A locale contribution.
 * @function createLocaleModel
 * @memberOf module:harness-plugin-sdk.shared
 */
export function createLocaleModel(
  options: LocaleOptions
): LocaleNamespaceContribution {
  return { ...options, kind: "locale", id: options.id ?? options.namespace };
}
