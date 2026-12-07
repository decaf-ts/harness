/**
 * @module module:client/core/contributions/contract
 * @description Contracts for the harness client contribution catalog.
 * @summary The catalog is the harness-specific overlay on the generic
 * `@decaf-ts/for-angular` slot registry. It models named UI anchors, ordered
 * payload contributions, dedupe, nested anchors and theme isolation before any
 * Angular renderer mounts. Keeping the contracts framework-neutral lets the
 * harness validate composition during boot and in Node-based tests.
 *
 * @link {@link ContributionCatalog}
 */

import type { ObservableSnapshot } from "../store";

/**
 * @description Composition shape of an anchor.
 * @summary Mirrors the generic slot kinds: one occupant, keyed dispatch,
 * ordered list, election chain and nested layers.
 * @typedef {('single'|'keyed'|'list'|'chain'|'hoc')} ContributionKind
 */
export type ContributionKind = "single" | "keyed" | "list" | "chain" | "hoc";

/*
 * Theme/identity scope of an anchor or contribution. The public typedef is
 * declared in the module block above using better-docs-compatible syntax.
 */
export type ContributionScope = "root" | "session" | (string & {});

/**
 * @description Context handed to a chain `select` predicate.
 * @interface ContributionElectContext
 */
export interface ContributionElectContext {
  readonly anchor: string;
  readonly contribution: ContributionSnapshot;
  readonly scope: ContributionScope;
}

/**
 * @description Election predicate for chain anchors.
 * @typedef {Function} ContributionSelector
 */
export type ContributionSelector<T = unknown> = (
  context: ContributionElectContext
) => T | null | undefined;

/**
 * @description Runtime declaration of a UI anchor.
 * @interface ContributionAnchorSpec
 */
export interface ContributionAnchorSpec {
  readonly kind: ContributionKind;
  readonly scope?: ContributionScope;
  readonly description?: string;
}

/**
 * @description Registration options for one contribution.
 * @interface ContributionOptions
 */
export interface ContributionOptions {
  readonly anchor: string;
  readonly payload: unknown;
  readonly id?: string;
  readonly key?: string;
  readonly order?: number;
  readonly priority?: number;
  readonly label?: string;
  readonly scope?: ContributionScope;
  readonly theme?: string;
  readonly registrant?: string;
  readonly children?: Readonly<Record<string, ContributionAnchorSpec>>;
  readonly select?: ContributionSelector;
  readonly data?: Readonly<Record<string, unknown>>;
}

/**
 * @description Immutable contribution snapshot.
 * @interface ContributionSnapshot
 */
export interface ContributionSnapshot {
  readonly anchor: string;
  readonly payload: unknown;
  readonly id?: string;
  readonly key?: string;
  readonly order?: number;
  readonly priority: number;
  readonly label?: string;
  readonly scope: ContributionScope;
  readonly theme?: string;
  readonly registrant?: string;
  readonly children?: Readonly<Record<string, ContributionAnchorSpec>>;
  readonly select?: ContributionSelector;
  readonly data?: Readonly<Record<string, unknown>>;
}

/**
 * @description Nested inspection snapshot for an anchor tree.
 * @interface ContributionNode
 */
export interface ContributionNode {
  readonly anchor: string;
  readonly kind: ContributionKind;
  readonly scope: ContributionScope;
  readonly declaredBy?: string;
  readonly contributions: readonly ContributionSnapshot[];
  readonly active: readonly ContributionSnapshot[];
  readonly children: readonly ContributionNode[];
}

/**
 * @description Observable view of one anchor's active contributions.
 * @interface ContributionSource
 */
export type ContributionSource = ObservableSnapshot<
  readonly ContributionSnapshot[]
>;
