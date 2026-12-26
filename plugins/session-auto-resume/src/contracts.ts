/**
 * @module harness-session-auto-resume/contracts
 * @description Framework-free wire contract of the session auto-resume plugin
 * @summary Defines the startup policy vocabulary, the recovery view the browser
 * card renders, the user decision payload, the durable plugin identifiers, and
 * the controller/event descriptor a front-end contribution consumes. Nothing
 * here imports Nest or Angular, so the recovery card child can depend on these
 * types without pulling in the backend.
 * @category Plugins
 */

/**
 * @description Stable plugin id declared in `package.json#decaf.plugin`
 * @const SESSION_AUTO_RESUME_PLUGIN_ID
 * @type {string}
 * @category Plugins
 */
export const SESSION_AUTO_RESUME_PLUGIN_ID = "session-auto-resume";

/**
 * @description Decaf service key of {@link SessionAutoResumeService}
 * @const SESSION_AUTO_RESUME_SERVICE_KEY
 * @type {string}
 * @category Plugins
 */
export const SESSION_AUTO_RESUME_SERVICE_KEY =
  "harness-session-auto-resume";

/**
 * @description Decaf service key of the core turn-tracking hook
 * @const SESSION_AUTO_RESUME_TRACKING_KEY
 * @type {string}
 * @category Plugins
 */
export const SESSION_AUTO_RESUME_TRACKING_KEY = "harness-turn-tracking";

/**
 * @description Decaf service key of the harness event bus
 * @const SESSION_AUTO_RESUME_BUS_KEY
 * @type {string}
 * @category Plugins
 */
export const SESSION_AUTO_RESUME_BUS_KEY = "harness-event-bus";

/**
 * @description HTTP route prefix the controller mounts at
 * @const SESSION_AUTO_RESUME_ROUTE
 * @type {string}
 * @category Plugins
 */
export const SESSION_AUTO_RESUME_ROUTE = "session-auto-resume";

/**
 * @description Live event channel the service publishes recovery-view frames on
 * @summary The controller's SSE endpoint and any other live consumer observe
 * this channel. It is not a durable session event type; durable turn history is
 * the append-only session log.
 * @const SESSION_AUTO_RESUME_EVENT_CHANNEL
 * @type {string}
 * @category Plugins
 */
export const SESSION_AUTO_RESUME_EVENT_CHANNEL = "session/auto-resume";

/**
 * @description Name of the `Recovery` update item that tells a page the recovery view changed
 * @summary The item is `all`. The source subscribes to {@link SESSION_AUTO_RESUME_EVENT_CHANNEL}
 * and calls `changed()` alone at each event; the page reads the view again by its route.
 * @const RECOVERY_UPDATES
 * @type {string}
 * @category Plugins
 */
export const RECOVERY_UPDATES = "Recovery";

/**
 * @description Message logged as the user turn that continues a resumed session
 * @summary Exactly one such turn is appended per recovered session. It is a
 * normal durable `user/message` carrying `source.kind =
 * "session-auto-resume"`, so the model sees it in history and the transcript
 * records why the turn started.
 * @const SESSION_AUTO_RESUME_CONTINUATION_TEXT
 * @type {string}
 * @category Plugins
 */
export const SESSION_AUTO_RESUME_CONTINUATION_TEXT =
  "The harness was restarted while you were working in this session. The user wants you to continue the previous work. Review the conversation, check the outcome of any interrupted tool calls before repeating them, and continue from where you stopped. Subagents that were running were interrupted too and will not reply on their own; continue them or delegate again if you still need their results.";

/**
 * @description What startup does with an interrupted session
 * @summary `resume` continues it automatically, `ask` lists it for a user
 * decision, and `off` forgets it. The plugin defaults to `ask`: automatic model
 * invocation costs money, so it is opt-in.
 * @typedef {('resume'|'ask'|'off')} SessionAutoResumePolicy
 * @category Plugins
 */
export type SessionAutoResumePolicy = "resume" | "ask" | "off";

/**
 * @description How the previous harness process ended
 * @summary `settled` means it ran for `settleMs` after start and after its
 * latest restoration; `unsettled` means it stopped sooner, as a crash loop
 * does, so `unsettledPolicy` selects the startup action.
 * @typedef {('settled'|'unsettled')} SessionAutoResumePreviousRun
 * @category Plugins
 */
export type SessionAutoResumePreviousRun = "settled" | "unsettled";

/**
 * @description Progress of one recovery candidate
 * @summary `awaiting-decision` waits for a user, `queued` waits for a
 * concurrency slot, `resuming` is running the continuation turn, `resumed`
 * finished, and `failed` ended without a continuation.
 * @typedef {('awaiting-decision'|'queued'|'resuming'|'resumed'|'failed')} SessionAutoResumeStatus
 * @category Plugins
 */
export type SessionAutoResumeStatus =
  | "awaiting-decision"
  | "queued"
  | "resuming"
  | "resumed"
  | "failed";

/**
 * @description One startup recovery candidate of this run
 * @interface SessionAutoResumeItem
 * @category Plugins
 */
export interface SessionAutoResumeItem {
  /** The interrupted durable session. */
  readonly sessionId: string;
  /** Session title when the marker recorded one. */
  readonly title?: string;
  /** Progress of the candidate. */
  readonly status: SessionAutoResumeStatus;
  /** English diagnostic when `status` is `failed`. */
  readonly error?: string;
  /** Machine-readable failure code, when one exists. */
  readonly errorCode?: string;
}

/**
 * @description One settled item kept in a run report
 * @interface SessionAutoResumeReportItem
 * @category Plugins
 */
export interface SessionAutoResumeReportItem {
  /** The restored durable session. */
  readonly sessionId: string;
  /** Session title when known. */
  readonly title?: string;
  /** How restoration ended. */
  readonly status: "resumed" | "failed";
  /** English diagnostic for a failure. */
  readonly error?: string;
  /** Machine-readable failure code, when one exists. */
  readonly errorCode?: string;
}

/**
 * @description Report of an earlier run the user has not closed
 * @interface SessionAutoResumeEarlierRun
 * @category Plugins
 */
export interface SessionAutoResumeEarlierRun {
  /** Report identity passed to {@link SessionAutoResumeDecision.acknowledge}. */
  readonly runId: string;
  /** Epoch milliseconds when that run started. */
  readonly startedAt: number;
  /** The run's resumed and failed sessions. */
  readonly items: ReadonlyArray<SessionAutoResumeReportItem>;
}

/**
 * @description Whole recovery view the card renders
 * @interface SessionAutoResumeView
 * @category Plugins
 */
export interface SessionAutoResumeView {
  /** How the previous process ended, which selected the startup policy. */
  readonly previousRun: SessionAutoResumePreviousRun;
  /** Policy applied after a settled process. */
  readonly policy: SessionAutoResumePolicy;
  /** Policy applied after an unsettled process. */
  readonly unsettledPolicy: SessionAutoResumePolicy;
  /** Most undecided sessions the card lists one by one. */
  readonly selectionLimit: number;
  /** This run's candidates in discovery order. */
  readonly items: ReadonlyArray<SessionAutoResumeItem>;
  /** Unclosed reports of earlier runs, oldest first. */
  readonly earlierRuns: ReadonlyArray<SessionAutoResumeEarlierRun>;
}

/**
 * @description One user decision
 * @summary `resume` and `dismiss` name undecided sessions; `dismiss` also
 * removes settled items from this run's report; `acknowledge` deletes earlier
 * run reports. Ids in any other state are ignored.
 * @interface SessionAutoResumeDecision
 * @category Plugins
 */
export interface SessionAutoResumeDecision {
  /** Undecided sessions to restore. */
  readonly resume?: ReadonlyArray<string>;
  /** Undecided sessions to forget, and settled items to clear. */
  readonly dismiss?: ReadonlyArray<string>;
  /** Earlier runs whose reports to delete. */
  readonly acknowledge?: ReadonlyArray<string>;
}

/**
 * @description The controller/event surface a front-end contribution binds to
 * @summary Exported so the recovery-card child never hard-codes paths or
 * channel names and can verify the plugin is enabled by the presence of the
 * plugin descriptor rather than a placeholder.
 * @interface SessionAutoResumeDescriptor
 * @category Plugins
 */
export interface SessionAutoResumeDescriptor {
  /** Plugin package name. */
  readonly packageName: string;
  /** Manifest plugin id. */
  readonly pluginId: string;
  /** HTTP route prefix. */
  readonly route: string;
  /** Current-view route, relative to {@link route}. */
  readonly viewPath: string;
  /** Decision route, relative to {@link route}. */
  readonly decidePath: string;
  /** SSE stream route, relative to {@link route}. */
  readonly streamPath: string;
  /** Live event channel. */
  readonly eventChannel: string;
  /** Default startup policies. */
  readonly defaults: {
    readonly policy: SessionAutoResumePolicy;
    readonly unsettledPolicy: SessionAutoResumePolicy;
    readonly settleMs: number;
    readonly concurrency: number;
    readonly selectionLimit: number;
  };
}

/**
 * @description Descriptor of the recovered-turn backend surface
 * @const SESSION_AUTO_RESUME_DESCRIPTOR
 * @type {SessionAutoResumeDescriptor}
 * @category Plugins
 */
export const SESSION_AUTO_RESUME_DESCRIPTOR: SessionAutoResumeDescriptor = {
  packageName: "@decaf-ts/harness-session-auto-resume",
  pluginId: SESSION_AUTO_RESUME_PLUGIN_ID,
  route: SESSION_AUTO_RESUME_ROUTE,
  viewPath: "",
  decidePath: "decide",
  streamPath: "stream",
  eventChannel: SESSION_AUTO_RESUME_EVENT_CHANNEL,
  defaults: {
    policy: "ask",
    unsettledPolicy: "ask",
    settleMs: 60_000,
    concurrency: 2,
    selectionLimit: 10,
  },
};
