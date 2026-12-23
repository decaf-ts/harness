/**
 * @description Board-source registry and aggregation vocabulary.
 * @summary Board sources are contributed by plugins (`board.jira`,
 * `board.github`) and register an intake provider through
 * {@link BoardSourceRegistry}. Disabling a board-source plugin disposes its
 * provider, so only that intake disappears while local tasks and every other
 * source keep working.
 */
import type { EffectiveCredentialBinding, EffectiveIntegrationBinding } from "../scoping/models";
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
  intake(scope?: BoardIntakeScope): Promise<ExternalTaskInput[]>;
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
