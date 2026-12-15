import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import {
  Model,
  type ModelArg,
  list,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import type { SessionAutoResumeReportItem } from "../contracts";

/**
 * @description Fixed primary key of the auto-resume state singleton
 * @const SESSION_AUTO_RESUME_STATE_ID
 * @type {string}
 * @category Plugins
 */
export const SESSION_AUTO_RESUME_STATE_ID = "global";

/**
 * @description Durable process-settle state for crash-loop protection
 * @summary One singleton row. `settled` is false from startup and from every
 * restoration start until `settleMs` passes; a process that dies while it is
 * false makes the next start select `unsettledPolicy`, which is how a crash
 * loop stops auto-resuming. `startedAt` records the last startup so an operator
 * can correlate a crash loop.
 * @param {ModelArg<AutoResumeState>} [data] - optional initial property bag.
 * @class AutoResumeState
 * @extends Model
 * @category Plugins
 * @example
 * ```typescript
 * import { AutoResumeState, SESSION_AUTO_RESUME_STATE_ID } from "@decaf-ts/harness-session-auto-resume";
 *
 * const state = new AutoResumeState({
 *   id: SESSION_AUTO_RESUME_STATE_ID,
 *   settled: false,
 *   startedAt: Date.now(),
 *   updatedAt: Date.now(),
 * });
 * ```
 */
@table("harness_session_auto_resume_state")
@model()
export class AutoResumeState extends Model {
  static readonly description =
    "Durable process-settle state used for auto-resume crash-loop protection.";

  constructor(data?: ModelArg<AutoResumeState>) {
    super(data);
  }

  /** Fixed singleton id; always {@link SESSION_AUTO_RESUME_STATE_ID}. */
  @pk()
  id!: string;

  /** False while the process has not settled after start or a restoration. */
  @required()
  @column()
  settled!: boolean;

  /** Epoch milliseconds of the last startup this row recorded. */
  @prop()
  startedAt!: number;

  /** Epoch milliseconds of the last write. */
  @prop()
  updatedAt!: number;
}

/**
 * @description Durable marker of a session whose latest turn is in progress
 * @summary Written when a `turn/start` is observed and deleted when the turn
 * ends or is explicitly interrupted. A marker that outlives its turn is the
 * candidate list a restart scans; the session log's unsealed tail decides
 * whether the session actually needs recovery.
 * @param {ModelArg<AutoResumeMarker>} [data] - optional initial property bag.
 * @class AutoResumeMarker
 * @extends Model
 * @category Plugins
 * @example
 * ```typescript
 * import { AutoResumeMarker } from "@decaf-ts/harness-session-auto-resume";
 *
 * const marker = new AutoResumeMarker({
 *   sessionId: "session-1",
 *   awaitingDecision: false,
 *   updatedAt: Date.now(),
 * });
 * ```
 */
@table("harness_session_auto_resume_markers")
@model()
export class AutoResumeMarker extends Model {
  static readonly description =
    "Durable marker of a session whose latest turn was in progress at shutdown.";

  constructor(data?: ModelArg<AutoResumeMarker>) {
    super(data);
  }

  /** Durable session id. */
  @pk()
  sessionId!: string;

  /** Session title when the marker recorded one. */
  @prop()
  title?: string;

  /** True while an `ask` session waits across restarts for a user decision. */
  @prop()
  awaitingDecision!: boolean;

  /** Epoch milliseconds of the last write. */
  @prop()
  updatedAt!: number;
}

/**
 * @description Durable per-run report of resumed and failed sessions
 * @summary Kept until the user acknowledges the run, so a page reload or a
 * later restart still shows what the previous run recovered.
 * @param {ModelArg<AutoResumeRun>} [data] - optional initial property bag.
 * @class AutoResumeRun
 * @extends Model
 * @category Plugins
 * @example
 * ```typescript
 * import { AutoResumeRun } from "@decaf-ts/harness-session-auto-resume";
 *
 * const run = new AutoResumeRun({
 *   runId: "run-1",
 *   startedAt: Date.now(),
 *   items: [],
 * });
 * ```
 */
@table("harness_session_auto_resume_runs")
@model()
export class AutoResumeRun extends Model {
  static readonly description =
    "Durable per-run report of resumed and failed sessions.";

  constructor(data?: ModelArg<AutoResumeRun>) {
    super(data);
  }

  /** Run identity. */
  @pk()
  runId!: string;

  /** Epoch milliseconds when the run started. */
  @prop()
  startedAt!: number;

  /** The run's resumed and failed sessions. */
  @list([Object])
  items!: SessionAutoResumeReportItem[];
}
