/**
 * @module module:client/core/contributions
 * @description Barrel for the harness client contribution catalog.
 * @summary Re-exports the catalog, its contracts and theme-isolation helper.
 *
 * @link {@link ContributionCatalog}
 */

export type {
  ContributionAnchorSpec,
  ContributionElectContext,
  ContributionKind,
  ContributionNode,
  ContributionOptions,
  ContributionScope,
  ContributionSelector,
  ContributionSnapshot,
  ContributionSource,
} from "./contract";
export {
  CONTRIBUTION_ROOT,
  ContributionCatalog,
  contributionThemeAttributes,
} from "./catalog";
