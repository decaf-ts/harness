/**
 * @module module:client/core/contributions/catalog
 * @description Harness client contribution catalog.
 * @summary Owns the declaration and contribution ledgers for named UI anchors.
 * The catalog implements ordered registration, priority shadowing (dedupe),
 * nested anchor declarations and theme isolation. It is framework-neutral: the
 * Angular outlet from `@decaf-ts/for-angular` renders the resolved payloads.
 *
 * @link {@link ContributionCatalog}
 */

import { HarnessError } from "../../../../core/errors";
import type { ObservableSnapshot } from "../store";
import type {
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

interface StoredContribution extends ContributionSnapshot {
  readonly sequence: number;
}

interface AnchorRecord {
  spec: ContributionAnchorSpec | undefined;
  declaredBy: string | undefined;
  parent: string | undefined;
  declarationEpoch: number;
  contributions: StoredContribution[];
  version: number;
  listeners: Set<() => void>;
  declarationListeners: Set<() => void>;
}

/**
 * @description Reserved root anchor key.
 * @type {string}
 */
export const CONTRIBUTION_ROOT = "root";

const NO_CONTRIBUTIONS: readonly StoredContribution[] = [];
const NO_ACTIVE: readonly ContributionSnapshot[] = [];

function cellOf(kind: ContributionKind, entry: ContributionSnapshot): string {
  switch (kind) {
    case "keyed":
      return `key\u0000${entry.key ?? ""}`;
    case "list":
      return `id\u0000${entry.id ?? ""}`;
    case "hoc":
      return `hoc\u0000${entry.key ?? "*"}\u0000${entry.id ?? ""}`;
    default:
      return "single";
  }
}

function compare(
  kind: ContributionKind,
  left: StoredContribution,
  right: StoredContribution
): number {
  const byPriority = left.priority - right.priority;
  if (byPriority !== 0) return byPriority;
  if (kind === "list" || kind === "hoc") {
    const byOrder = (left.order ?? 0) - (right.order ?? 0);
    if (byOrder !== 0) return byOrder;
  }
  return left.sequence - right.sequence;
}

/**
 * @description Mutable catalog of harness UI contributions.
 * @summary One table is authoritative: a declaration authorizes contributions
 * and carries the runtime spec; the contribution ledger keeps render order.
 * @class ContributionCatalog
 */
export class ContributionCatalog {
  private readonly records = new Map<string, AnchorRecord>();
  private readonly mutateListeners = new Set<(anchor: string) => void>();
  private sequence = 0;

  constructor(rootSpec: ContributionAnchorSpec = { kind: "single", scope: "root" }) {
    const root = this.emptyRecord();
    root.spec = rootSpec;
    this.records.set(CONTRIBUTION_ROOT, root);
  }

  /**
   * @description Declare a host-owned anchor.
   * @param {string} anchor - anchor key.
   * @param {ContributionAnchorSpec} spec - runtime spec.
   * @param {string} [declaredBy] - diagnostic origin.
   * @return {function} disposal that collapses the anchor and its children.
   */
  declare(
    anchor: string,
    spec: ContributionAnchorSpec,
    declaredBy?: string
  ): () => void {
    if (anchor.length === 0) {
      throw new HarnessError(
        "contributions: an anchor requires a non-empty key",
        "ContributionDeclareError",
        400
      );
    }
    const existing = this.records.get(anchor);
    if (existing?.spec !== undefined) {
      throw new HarnessError(
        `contributions: anchor "${anchor}" is already declared${
          existing.declaredBy ? ` by ${existing.declaredBy}` : ""
        }`,
        "ContributionAnchorConflictError",
        409
      );
    }
    const record = existing ?? this.emptyRecord();
    record.spec = spec;
    record.declaredBy = declaredBy;
    record.parent = undefined;
    record.declarationEpoch += 1;
    this.records.set(anchor, record);
    this.markDirty(anchor, record);
    this.notifyDeclaration(record);
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      this.collapse(anchor, record);
    };
  }

  /**
   * @description Contribute a payload into a declared anchor.
   * @summary Validates the kind shape, rejects exact-priority collisions in a
   * dedupe cell, registers child anchors, then inserts in render order.
   * @param {ContributionOptions} options - contribution options.
   * @return {function} idempotent disposal that cascades child anchors.
   */
  contribute(options: ContributionOptions): () => void {
    const record = this.records.get(options.anchor);
    if (record?.spec === undefined) {
      throw new HarnessError(
        `contributions: anchor "${options.anchor}" is not declared`,
        "ContributionAnchorNotFoundError",
        404
      );
    }
    const { spec } = record;
    const priority = options.priority ?? 0;
    const scope = options.scope ?? spec.scope ?? "root";
    this.validateShape(spec.kind, options, priority, record);
    this.validateChildren(options);

    const entry: StoredContribution = {
      anchor: options.anchor,
      payload: options.payload,
      priority,
      scope,
      sequence: this.sequence++,
      ...(options.id !== undefined ? { id: options.id } : {}),
      ...(options.key !== undefined ? { key: options.key } : {}),
      ...(options.order !== undefined ? { order: options.order } : {}),
      ...(options.label !== undefined ? { label: options.label } : {}),
      ...(options.theme !== undefined ? { theme: options.theme } : {}),
      ...(options.registrant !== undefined
        ? { registrant: options.registrant }
        : {}),
      ...(options.children !== undefined
        ? { children: options.children }
        : {}),
      ...(options.select !== undefined ? { select: options.select } : {}),
      ...(options.data !== undefined ? { data: options.data } : {}),
    };

    record.contributions = [...record.contributions, entry].sort(
      (left, right) => compare(spec.kind, left, right)
    );
    this.markDirty(options.anchor, record);

    if (options.children) {
      for (const childKey of Object.keys(options.children)) {
        const child = this.records.get(childKey) ?? this.emptyRecord();
        child.spec = options.children[childKey];
        child.declaredBy = `an entry in "${options.anchor}"${
          options.registrant ? ` (${options.registrant})` : ""
        }`;
        child.parent = options.anchor;
        child.declarationEpoch += 1;
        this.records.set(childKey, child);
      }
      for (const childKey of Object.keys(options.children)) {
        const child = this.records.get(childKey)!;
        this.markDirty(childKey, child);
        this.notifyDeclaration(child);
      }
    }

    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (!record.contributions.includes(entry)) return;
      record.contributions = record.contributions.filter(
        (candidate) => candidate !== entry
      );
      this.markDirty(options.anchor, record);
      this.collapseChildren(entry.children);
    };
  }

  /**
   * @description Raw contribution ledger for an anchor, in render order.
   * @param {string} anchor - anchor key.
   * @return {ContributionSnapshot[]} contributions.
   */
  contributions(anchor: string): readonly ContributionSnapshot[] {
    return this.records.get(anchor)?.contributions ?? NO_CONTRIBUTIONS;
  }

  /**
   * @description Deduped winners for an anchor.
   * @param {string} anchor - anchor key.
   * @return {ContributionSnapshot[]} active contributions.
   */
  resolve(anchor: string): readonly ContributionSnapshot[] {
    const record = this.records.get(anchor);
    if (record?.spec === undefined) return NO_ACTIVE;
    if (record.spec.kind === "chain") return record.contributions;
    const winners: ContributionSnapshot[] = [];
    const seen = new Set<string>();
    for (const entry of record.contributions) {
      const cell = cellOf(record.spec.kind, entry);
      if (seen.has(cell)) continue;
      seen.add(cell);
      winners.push(entry);
    }
    return winners;
  }

  /**
   * @description Observable source of an anchor's active contributions.
   * @param {string} anchor - anchor key.
   * @return {ContributionSource} snapshot source.
   */
  source(anchor: string): ContributionSource {
    return {
      getSnapshot: () => this.resolve(anchor),
      subscribe: (listener) => this.subscribe(anchor, listener),
    };
  }

  /**
   * @description Elect the winning entry for a chain anchor.
   * @param {string} anchor - chain anchor key.
   * @param {ContributionScope} [scope] - scope handed to selectors.
   * @return {Object} election result.
   */
  electChain(
    anchor: string,
    scope?: ContributionScope
  ): { contribution: ContributionSnapshot; matched: unknown } | undefined {
    const record = this.records.get(anchor);
    if (record?.spec === undefined || record.spec.kind !== "chain") {
      return undefined;
    }
    for (const entry of record.contributions) {
      if (!entry.select) continue;
      const context: ContributionElectContext = {
        anchor,
        contribution: entry,
        scope: scope ?? entry.scope,
      };
      const matched = entry.select(context);
      if (matched !== null && matched !== undefined) {
        return { contribution: entry, matched };
      }
    }
    return undefined;
  }

  /**
   * @description Declared spec for an anchor.
   * @param {string} anchor - anchor key.
   * @return {ContributionAnchorSpec | undefined} the spec while declared.
   */
  spec(anchor: string): ContributionAnchorSpec | undefined {
    return this.records.get(anchor)?.spec;
  }

  /**
   * @description Whether a retained contribution is still registered.
   * @param {ContributionSnapshot} contribution - prior snapshot.
   * @return {boolean} live state.
   */
  isLive(contribution: ContributionSnapshot): boolean {
    return (
      this.records
        .get(contribution.anchor)
        ?.contributions.includes(contribution as StoredContribution) ?? false
    );
  }

  /**
   * @description Nest the live anchor topology.
   * @param {string} [anchor] - exact anchor to select; omitted returns roots.
   * @return {ContributionNode[]} nested, cycle-safe snapshots.
   */
  tree(anchor?: string): readonly ContributionNode[] {
    const build = (
      key: string,
      seen: Set<string>
    ): ContributionNode | undefined => {
      const record = this.records.get(key);
      if (record?.spec === undefined || seen.has(key)) return undefined;
      const branch = new Set(seen);
      branch.add(key);
      const children: ContributionNode[] = [];
      for (const [candidateKey, candidate] of this.records) {
        if (candidate.spec === undefined || candidate.parent !== key) continue;
        const node = build(candidateKey, branch);
        if (node) children.push(node);
      }
      return {
        anchor: key,
        kind: record.spec.kind,
        scope: record.spec.scope ?? "root",
        ...(record.declaredBy !== undefined
          ? { declaredBy: record.declaredBy }
          : {}),
        contributions: [...record.contributions],
        active: [...this.resolve(key)],
        children,
      };
    };
    if (anchor !== undefined) {
      const node = build(anchor, new Set());
      return node ? [node] : [];
    }
    const nodes: ContributionNode[] = [];
    for (const [key, record] of this.records) {
      if (record.spec === undefined || record.parent !== undefined) continue;
      const node = build(key, new Set());
      if (node) nodes.push(node);
    }
    return nodes;
  }

  /**
   * @description Monotonic version for an anchor.
   * @param {string} anchor - anchor key.
   * @return {number} current version.
   */
  getVersion(anchor: string): number {
    return this.records.get(anchor)?.version ?? 0;
  }

  /**
   * @description Declaration lifetime epoch for an anchor.
   * @param {string} anchor - anchor key.
   * @return {number} epoch.
   */
  declarationEpoch(anchor: string): number {
    return this.records.get(anchor)?.declarationEpoch ?? 0;
  }

  /**
   * @description Subscribe to contribution changes for an anchor.
   * @param {string} anchor - anchor key.
   * @param {function} listener - change callback.
   * @return {function} unsubscribe.
   */
  subscribe(anchor: string, listener: () => void): () => void {
    const record = this.records.get(anchor) ?? this.emptyRecord();
    this.records.set(anchor, record);
    record.listeners.add(listener);
    return () => {
      record.listeners.delete(listener);
    };
  }

  /**
   * @description Subscribe to declaration boundaries for an anchor.
   * @param {string} anchor - anchor key.
   * @param {function} listener - declaration/collapse callback.
   * @return {function} unsubscribe.
   */
  subscribeDeclaration(anchor: string, listener: () => void): () => void {
    const record = this.records.get(anchor) ?? this.emptyRecord();
    this.records.set(anchor, record);
    record.declarationListeners.add(listener);
    return () => {
      record.declarationListeners.delete(listener);
    };
  }

  /**
   * @description Observe every mutation.
   * @param {function} listener - mutation callback.
   * @return {function} unsubscribe.
   */
  onMutate(listener: (anchor: string) => void): () => void {
    this.mutateListeners.add(listener);
    return () => {
      this.mutateListeners.delete(listener);
    };
  }

  private validateShape(
    kind: ContributionKind,
    options: ContributionOptions,
    priority: number,
    record: AnchorRecord
  ): void {
    const collision = (predicate: (entry: StoredContribution) => boolean) =>
      record.contributions.find(
        (entry) => entry.priority === priority && predicate(entry)
      );
    switch (kind) {
      case "single":
        if (
          collision(() => true)
        ) {
          throw new HarnessError(
            `contributions: single anchor "${options.anchor}" already has a registration at priority ${priority}`,
            "ContributionConflictError",
            409
          );
        }
        break;
      case "keyed":
        if (options.key === undefined) {
          throw new HarnessError(
            `contributions: keyed anchor "${options.anchor}" requires options.key`,
            "ContributionShapeError",
            400
          );
        }
        if (collision((entry) => entry.key === options.key)) {
          throw new HarnessError(
            `contributions: keyed anchor "${options.anchor}" already has key "${options.key}" at priority ${priority}`,
            "ContributionConflictError",
            409
          );
        }
        break;
      case "list":
        if (options.id === undefined) {
          throw new HarnessError(
            `contributions: list anchor "${options.anchor}" requires options.id`,
            "ContributionShapeError",
            400
          );
        }
        if (collision((entry) => entry.id === options.id)) {
          throw new HarnessError(
            `contributions: list anchor "${options.anchor}" already has id "${options.id}" at priority ${priority}`,
            "ContributionConflictError",
            409
          );
        }
        break;
      case "hoc":
        if (options.id === undefined) {
          throw new HarnessError(
            `contributions: hoc anchor "${options.anchor}" requires options.id`,
            "ContributionShapeError",
            400
          );
        }
        if (
          collision(
            (entry) =>
              entry.id === options.id && entry.key === options.key
          )
        ) {
          throw new HarnessError(
            `contributions: hoc anchor "${options.anchor}" already has id "${options.id}" at priority ${priority}`,
            "ContributionConflictError",
            409
          );
        }
        break;
      case "chain":
        if (options.select === undefined) {
          throw new HarnessError(
            `contributions: chain anchor "${options.anchor}" requires options.select`,
            "ContributionShapeError",
            400
          );
        }
        break;
    }
  }

  private validateChildren(options: ContributionOptions): void {
    if (!options.children) return;
    for (const childKey of Object.keys(options.children)) {
      if (childKey === options.anchor || childKey === CONTRIBUTION_ROOT) {
        throw new HarnessError(
          `contributions: "${options.anchor}" cannot declare reserved or self child "${childKey}"`,
          "ContributionShapeError",
          400
        );
      }
      const existing = this.records.get(childKey);
      if (existing?.spec !== undefined) {
        throw new HarnessError(
          `contributions: child anchor "${childKey}" is already declared${
            existing.declaredBy ? ` by ${existing.declaredBy}` : ""
          }`,
          "ContributionAnchorConflictError",
          409
        );
      }
    }
  }

  private collapse(anchor: string, record: AnchorRecord): void {
    const doomed = record.contributions;
    record.spec = undefined;
    record.declaredBy = undefined;
    record.parent = undefined;
    record.contributions = [];
    record.declarationEpoch += 1;
    this.markDirty(anchor, record);
    this.notifyDeclaration(record);
    for (const entry of doomed) this.collapseChildren(entry.children);
  }

  private collapseChildren(
    children: Readonly<Record<string, ContributionAnchorSpec>> | undefined
  ): void {
    if (!children) return;
    for (const childKey of Object.keys(children)) {
      const child = this.records.get(childKey);
      if (child?.spec === undefined) continue;
      this.collapse(childKey, child);
    }
  }

  private markDirty(anchor: string, record: AnchorRecord): void {
    record.version += 1;
    for (const listener of [...this.mutateListeners]) listener(anchor);
    for (const listener of [...record.listeners]) listener();
  }

  private notifyDeclaration(record: AnchorRecord): void {
    for (const listener of [...record.declarationListeners]) listener();
  }

  private emptyRecord(): AnchorRecord {
    return {
      spec: undefined,
      declaredBy: undefined,
      parent: undefined,
      declarationEpoch: 0,
      contributions: [],
      version: 0,
      listeners: new Set<() => void>(),
      declarationListeners: new Set<() => void>(),
    };
  }
}

/**
 * @description Theme-isolation attributes for one contribution.
 * @param {ContributionSnapshot} contribution - contribution snapshot.
 * @return {Record<string, string>} `data-*` attribute map.
 * @function contributionThemeAttributes
 */
export function contributionThemeAttributes(
  contribution: ContributionSnapshot
): Record<string, string> {
  return {
    "data-decaf-slot-scope": contribution.scope,
    "data-decaf-slot-theme":
      contribution.theme && contribution.theme.length > 0
        ? contribution.theme
        : "default",
  };
}

export type {
  ContributionSelector,
  ContributionSource,
  ObservableSnapshot,
};
