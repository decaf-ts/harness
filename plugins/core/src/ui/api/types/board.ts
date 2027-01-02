import type { TaskStatus, TaskView } from "./tasks";

/**
 * @description One column of the harness board.
 * @summary Groups the tasks currently in its {@link TaskStatus} band under a
 * display title. `status` is the one status the column holds, `origin` says
 * who owns it (a base column, a plugin column or one of a person) and `total`
 * counts every card of the column, which may exceed the cards drawn.
 * @interface BoardColumnView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BoardColumnView {
  id: string;
  title: string;
  /** The one status the column holds. */
  status: TaskStatus;
  /** Statuses grouped by the column; kept for the boards that read it. */
  statuses: TaskStatus[];
  /** Who owns the column: the base, a plugin, or a person. */
  origin: 'core' | 'plugin' | 'person';
  /** Number of cards of the column, including the ones not drawn. */
  total: number;
  tasks: TaskView[];
  /** Revision of the scope row the column was read with; `0` when the scope has no row. */
  revision?: number;
}

/**
 * @description One column of a board as the columns route answers it, hidden ones too.
 * @summary Holds one status, carries the id of its scope row and whether it is forced visible because no other column holds its status.
 * @interface BoardColumn
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BoardColumn {
  /** Base column: the status id; plugin column: `<pluginId>:<id>`; person column: `own:<uuid>`. */
  id: string;
  title: string;
  /** The one status the column holds. */
  status: TaskStatus;
  order: number;
  /** Who owns the column: the base, a plugin, or a person. */
  origin: 'core' | 'plugin' | 'person';
  /** Source whose cards enter the column by themselves. */
  sourceId?: string;
  /** Plugin that contributed the column. */
  pluginId?: string;
  /** Project the column belongs to; absent means all projects. */
  projectId?: string;
  hidden?: boolean;
  /** Revision of the scope row; `0` when the scope has no row. */
  revision?: number;
  /** True when no other column holds its status and this base one answers visible. */
  forced?: boolean;
}

/**
 * @description Answer of the columns route of a scope.
 * @interface BoardColumnList
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BoardColumnList {
  columns: BoardColumn[];
}

/**
 * @description Request that creates a column of a person.
 * @interface CreateBoardColumnRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface CreateBoardColumnRequest {
  projectId?: string;
  title: string;
  status: TaskStatus;
  source?: string;
}

/**
 * @description Request that changes a column of a scope.
 * @summary The status is never changed here; `source: null` takes the source away and `expectedRevision` refuses a stale write with `409`.
 * @interface ChangeBoardColumnRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface ChangeBoardColumnRequest {
  projectId?: string;
  title?: string;
  hidden?: boolean;
  source?: string | null;
  expectedRevision?: number;
}

/**
 * @description Request that stores the order of the visible columns of a scope.
 * @interface OrderBoardColumnsRequest
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface OrderBoardColumnsRequest {
  projectId?: string;
  ids: string[];
}

/**
 * @description Outcome of removing or resetting a column in a scope.
 * @summary `reset` is true when a base or plugin column was given back as it was instead of a person column being deleted.
 * @interface BoardColumnRemoval
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BoardColumnRemoval {
  id: string;
  reset: boolean;
}

/**
 * @description An external source a board can pull tasks from.
 * @summary `provider` names the connector implementation and `pluginId` the
 * plugin that registered it.
 * @interface BoardSourceDescriptor
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BoardSourceDescriptor {
  id: string;
  title: string;
  provider: string;
  pluginId?: string;
}

/**
 * @description What a card does when the ticket of a source changes status.
 * @typedef {("none"|"run"|"stop"|"archive")} BoardSourceStatusAction
 * @category Harness UI
 */
export type BoardSourceStatusAction = "none" | "run" | "stop" | "archive";

/**
 * @description One mapped status of a source.
 * @interface BoardSourceStatusMapRow
 * @category Harness UI
 */
export interface BoardSourceStatusMapRow {
  /** Name of the status in the source. */
  from: string;
  /** Column of the board it maps to. */
  columnId: string;
  /** What the server does when the status changes to this one. */
  action: BoardSourceStatusAction;
}

/**
 * @description Paths of the ticket fields a source reads.
 * @interface BoardSourceFieldMap
 * @category Harness UI
 */
export interface BoardSourceFieldMap {
  title?: string;
  description?: string;
  priority?: string;
  labels?: string;
  sprint?: string;
}

/**
 * @description Mapping of a board column back to a status of the ticket.
 * @interface BoardSourceStatusBack
 * @category Harness UI
 */
export interface BoardSourceStatusBack {
  /** Column of the board. */
  columnId: string;
  /** Status written to the ticket. */
  to: string;
}

/**
 * @description Settings of one board source, held in its integration binding.
 * @interface BoardSourceConfig
 * @category Harness UI
 */
export interface BoardSourceConfig {
  /** Base address of the Jira site, of a GitHub or GitLab server of your own, or of the Zendesk site. */
  baseUrl?: string;
  /** Account of the Jira site or e-mail of the Zendesk account. */
  username?: string;
  /** Project keys read by the source. */
  projectKeys?: string[];
  /** Explicit JQL query. */
  jql?: string;
  /** Repository owner. */
  owner?: string;
  /** Repository name. */
  repo?: string;
  /** Project path of the GitLab source (`group/sub/name`). */
  projectPath?: string;
  /** Labels an issue must carry; at most 10. Default `[]`. */
  labels?: string[];
  /** The person said the server is inside their own network. Default false. */
  network: boolean;
  /** Team keys read by the Linear source (1 to 20 keys). */
  teamKeys?: string[];
  /** Words of the Zendesk search; empty is every ticket. */
  query?: string;
  /** Issue states read; defaults to `"all"`. */
  state?: "open" | "all";
  /** 0 reads only by hand; else 1 to 1440. */
  everyMinutes: number;
  /** Default "pull". "push" reads nothing. */
  direction: "pull" | "both" | "push";
  /** Default true. */
  createTasks: boolean;
  /** At most 40 rows, `from` once. */
  statusMap: BoardSourceStatusMapRow[];
  /** Names of the fields of the ticket. */
  fieldMap: BoardSourceFieldMap;
  writeStatus: boolean;
  statusBack: BoardSourceStatusBack[];
  writeEvidence: boolean;
  /** Whether the result comment carries the change and the last lines of the checks; only read with `writeEvidence`. */
  writeChange: boolean;
}

/**
 * @description One source with its binding, as the settings routes answer it.
 * @summary Never carries the key: `keySaved` says whether the vault holds one.
 * @interface BoardSourceSettingsView
 * @category Harness UI
 */
export interface BoardSourceSettingsView {
  sourceId: string;
  title: string;
  /** Group of the list of integrations the source is shown under. */
  group: "tickets" | "code" | "other";
  /** Package of the plugin of the source, so the page can turn it on. */
  plugin?: string;
  /** The plugin of the source is on. */
  on: boolean;
  binding?: {
    id: string;
    projectId?: string;
    enabled: boolean;
    config: BoardSourceConfig;
    keySaved: boolean;
  };
  last?: { at: number; ok: boolean; why?: string };
  /** Names of the statuses seen in the tickets of this source. */
  statuses: string[];
}

/**
 * @description Input of one source settings save.
 * @interface BoardSourceSaveRequest
 * @category Harness UI
 */
export interface BoardSourceSaveRequest {
  projectId?: string;
  enabled: boolean;
  config: BoardSourceConfig;
  key?: string;
}

/**
 * @description Answer of the connection test of one source.
 * @interface BoardSourceTestResult
 * @category Harness UI
 */
export interface BoardSourceTestResult {
  ok: boolean;
  why?: string;
}

/**
 * @description One row of the log of a source.
 * @interface BoardSourceLogRow
 * @category Harness UI
 */
export interface BoardSourceLogRow {
  id: string;
  sourceId: string;
  bindingId?: string;
  direction: "pull" | "push";
  outcome: "created" | "updated" | "skipped" | "failed" | "pending" | "written";
  externalId?: string;
  taskId?: string;
  text: string;
  createdAt: number;
}

/**
 * @description One page of the log of a source, newest first.
 * @interface BoardSourceLogPage
 * @category Harness UI
 */
export interface BoardSourceLogPage {
  rows: BoardSourceLogRow[];
  total: number;
}

/**
 * @description Addresses to bring as cards, and the scope they enter.
 * @interface BoardLinksRequest
 * @category Harness UI
 */
export interface BoardLinksRequest {
  links: string[];
  workspaceId?: string;
  projectId?: string;
}

/**
 * @description Cards brought by address and each address refused with its reason.
 * @interface BoardLinksResult
 * @category Harness UI
 */
export interface BoardLinksResult {
  imported: TaskView[];
  refused: { link: string; why: string }[];
}

/**
 * @description The full board state: columns plus their configured sources.
 * @summary Rendered as the kanban shell of the harness board page.
 * @interface BoardView
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BoardView {
  columns: BoardColumnView[];
  sources: BoardSourceDescriptor[];
  /** Labels of the cards of the scope, before the filters, in alphabetical order, at most 100. */
  labels?: string[];
  /** Spend of today of the cards of the scope, one amount for each currency. */
  costToday?: BoardCostToday;
  /** Model that really runs in the lead conversation, only when the board reads one. */
  lead?: {
    model?: { provider: string; model: string };
    agentModel?: { provider: string; model: string };
  };
}

/**
 * @description Spend of today on the cards of one board scope, one amount for each currency.
 * @interface BoardCostToday
 * @category Harness UI
 */
export interface BoardCostToday {
  amounts: { amount: number; currency: string }[];
  priceKnown: boolean;
}

/**
 * @description Scope and filters of a board read.
 * @interface BoardQuery
 * @category Harness UI
 */
export interface BoardQuery {
  projectId?: string | null;
  workspaceId?: string | null;
  sessionId?: string | null;
  /** Agent profile id; `none` is the cards with no agent. */
  agentId?: string | null;
  source?: string | null;
  label?: string | null;
  /** Text in the title, the description or the external id. */
  text?: string | null;
  /** Ask the cards put away instead of the ones on the board. */
  archived?: boolean | null;
  /** Cards of each column drawn, 1 to 200, 50 when absent. */
  limit?: number | null;
}

/**
 * @description Scope, filters and page of the cards of one column.
 * @interface BoardColumnTasksQuery
 * @category Harness UI
 */
export interface BoardColumnTasksQuery extends BoardQuery {
  /** Page from 1; 1 when absent. */
  page?: number | null;
}

/**
 * @description One page of the cards of a column and the total before the cut.
 * @interface BoardColumnTasks
 * @category Harness UI
 */
export interface BoardColumnTasks {
  tasks: TaskView[];
  total: number;
}

/**
 * @description Request that puts finished cards away, or brings them back.
 * @interface BoardArchiveRequest
 * @category Harness UI
 */
export interface BoardArchiveRequest {
  archived: boolean;
  taskIds?: string[];
  columnId?: string;
  projectId?: string | null;
  workspaceId?: string | null;
  sessionId?: string | null;
}

/**
 * @description How many cards were put away or brought back.
 * @interface BoardArchiveResult
 * @category Harness UI
 */
export interface BoardArchiveResult {
  count: number;
}

/**
 * @description Outcome of pulling tasks from one board source.
 * @summary `imported` lists the accepted {@link TaskView} records and
 * `skipped` counts the ones the source returned but the board rejected
 * (duplicates, closed items).
 * @interface BoardIntakeResult
 * @category Harness UI
 * @memberOf module:harness-core/ui/api
 */
export interface BoardIntakeResult {
  sourceId: string;
  imported: TaskView[];
  skipped: number;
  /** Reason of each ticket left out, by its external id when it had one. */
  refused?: { externalId?: string; why: string }[];
}
