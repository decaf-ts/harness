/**
 * @description Board-source registry and aggregation vocabulary.
 * @summary Board sources are contributed by plugins (`board.jira`,
 * `board.github`) and register an intake provider through
 * {@link BoardSourceRegistry}. Disabling a board-source plugin disposes its
 * provider, so only that intake disappears while local tasks and every other
 * source keep working.
 */
import type { EffectiveCredentialBinding, EffectiveIntegrationBinding } from "../scoping/models";
import type { BoardSourceConfig } from "./sources";
import type {
  BoardSourceDescriptor,
  ExternalTaskInput,
  TaskSource,
} from "../task/types";

/**
 * @description Scope selector and resolved bindings handed to an intake
 * provider. Present only when the caller scopes an intake to a project or
 * workspace; an unscoped intake passes `undefined` so the provider can fall
 * back to its global environment settings. A scoped call always carries the
 * effective integration binding, resolved most-specific-first; bindings with
 * `enabled: false` are skipped and a scope with no enabled binding fails with
 * `BINDING_NOT_FOUND` instead of falling back to global settings. When the
 * winning integration references a credential, `credential` carries its
 * binding metadata only — providers resolve `credential.binding.secretRef`
 * internally and never log or return the resolved secret value.
 * @interface BoardIntakeScope
 * @memberOf module:harness
 */
export interface BoardIntakeScope {
  /** Tenant the intake runs against. */
  organizationId?: string;
  /** Project whose scope was selected, when the intake is scoped. */
  projectId?: string;
  /** Workspace whose scope was selected, when the intake is scoped. */
  workspaceId?: string;
  /**
   * Effective enabled integration binding for a scoped intake. Disabled
   * bindings are skipped during resolution, so this is the binding whose
   * `binding.config` builds the provider client.
   */
  integration?: EffectiveIntegrationBinding;
  /**
   * Effective credential binding referenced by the integration, if any. Holds
   * `binding.secretRef` (a reference token such as `secretRef:NAME` or
   * `${credential:NAME}`), never a resolved secret value.
   */
  credential?: EffectiveCredentialBinding;
  /** Validated settings of the source binding, when one is bound. */
  config?: BoardSourceConfig;
}

/**
 * @description Server-side intake provider contributed by a board-source plugin.
 * @summary The provider is registered with {@link BoardSourceRegistry}; its
 * `provider` value is also the public contribution provider id used by the UI
 * catalog.
 * @interface BoardSourceProvider
 * @memberOf module:harness
 */
export interface BoardSourceProvider {
  /** Stable source id, unique across plugins. */
  readonly id: string;
  /** Human-readable title. */
  readonly title: string;
  /** Provider identifier (`jira`, `github`, ...). */
  readonly provider: string;
  /** Task source stamped on imported rows. */
  readonly source: TaskSource;
  /** Owning plugin id, when registered by a plugin bundle. */
  readonly pluginId?: string;
  /**
   * @description Pull external items for import.
   * @summary A scoped provider builds its client from the effective
   * integration config in `scope` and resolves the referenced credential
   * secret internally; an unscoped provider uses its global environment
   * settings.
   * @param {BoardIntakeScope} [scope] - resolved project/workspace bindings,
   * when scoped; `undefined` for a global, unscoped pull.
   * @returns {Promise<ExternalTaskInput[]>} normalized external tasks.
   */
  intake(
    scope?: BoardIntakeScope,
    options?: { since?: number }
  ): Promise<ExternalTaskInput[]>;
  /**
   * @description Test the connection of the source without creating anything.
   * @param {BoardIntakeScope} [scope] - resolved bindings of the scope tested.
   * @returns {Promise<void>} resolves when the source answers.
   */
  check?(scope?: BoardIntakeScope): Promise<void>;
  /**
   * @description Bring tickets named by addresses.
   * @param {readonly string[]} links - addresses of tickets.
   * @param {BoardIntakeScope} [scope] - resolved bindings of the scope.
   * @returns {Promise<Array<{ link: string; item?: ExternalTaskInput; why?: string }>>} one answer per address.
   */
  pick?(
    links: readonly string[],
    scope?: BoardIntakeScope
  ): Promise<{ link: string; item?: ExternalTaskInput; why?: string }[]>;
  /**
   * @description Whether an address is a ticket of this source.
   * @param {string} link - address of the ticket.
   * @param {BoardIntakeScope} [scope] - resolved bindings, when known.
   * @returns {boolean} `true` when the source knows the address.
   */
  knows?(link: string, scope?: BoardIntakeScope): boolean;
  /**
   * @description Write a status to a ticket of the source
   * @summary Answers `done: false` with the reason when the ticket cannot
   * reach that status through a step of its workflow; the reading is safe to
   * repeat.
   * @param {string} externalId - id of the ticket in the source.
   * @param {string} to - name of the status in the source.
   * @param {BoardIntakeScope} [scope] - resolved bindings of the scope.
   * @returns {Promise<{ done: boolean; why?: string; externalStatus?: string }>} whether the ticket holds the status, and the name the card stores as `externalStatus` afterwards (the given `to` when absent).
   */
  writeStatus?(
    externalId: string,
    to: string,
    scope?: BoardIntakeScope
  ): Promise<{ done: boolean; why?: string; externalStatus?: string }>;
  /**
   * @description Add a comment to a ticket of the source
   * @param {string} externalId - id of the ticket in the source.
   * @param {string} text - comment text, in English and already masked.
   * @param {BoardIntakeScope} [scope] - resolved bindings of the scope.
   * @returns {Promise<void>} resolves when the source stored the comment.
   */
  comment?(
    externalId: string,
    text: string,
    scope?: BoardIntakeScope
  ): Promise<void>;
}

/**
 * @description Identifies the local in-repo board source.
 * @const LOCAL_BOARD_SOURCE
 */
export const LOCAL_BOARD_SOURCE: BoardSourceDescriptor = {
  id: "local",
  title: "Harness board",
  provider: "local",
};
