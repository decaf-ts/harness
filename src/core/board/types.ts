/**
 * @module harness/core/board
 * @description Board-source registry and aggregation for the M2 board.
 * @summary Board sources are contributed by plugins (`board.jira`,
 * `board.github`) and register an intake provider through
 * {@link BoardSourceRegistry}. Disabling a board-source plugin disposes its
 * provider, so only that intake disappears while local tasks and every other
 * source keep working.
 */
import type {
  BoardSourceDescriptor,
  ExternalTaskInput,
  TaskSource,
} from "../task/types";

/**
 * @description Server-side intake provider contributed by a board-source plugin.
 * @summary The provider is registered with {@link BoardSourceRegistry}; its
 * `provider` value is also the public contribution provider id used by the UI
 * catalog.
 * @interface BoardSourceProvider
 * @memberOf module:harness/core/board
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
   * @returns {Promise<ExternalTaskInput[]>} normalized external tasks.
   */
  intake(): Promise<ExternalTaskInput[]>;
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
