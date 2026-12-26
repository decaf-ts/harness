/**
 * @module shared/notices
 * @description Short notices one browser tab receives over its single notice
 * stream.
 * @summary A notice names a change; it never carries the content of a session.
 * Whoever receives a notice reads what it needs through the regular,
 * access-checked routes. The server maps its event channels onto this vocabulary
 * (`src/backend/server/events/notices.ts`) and the client service of the core
 * plugin consumes it.
 */

/**
 * @description SSE event name of one notice frame
 * @const NOTICE_SSE_EVENT
 * @category Notices
 */
export const NOTICE_SSE_EVENT = "notice";

/**
 * @description Path of the notice stream, without the `/sse` prefix
 * @const NOTICE_STREAM_PATH
 * @category Notices
 */
export const NOTICE_STREAM_PATH = "/notices/stream";

/**
 * @description Notice that the plugin catalogue changed
 * @interface PluginsNotice
 * @category Notices
 */
export interface PluginsNotice {
  readonly type: "plugins";
}

/**
 * @description Optional row scope carried by a session notice
 * @summary Lets a notice reader tell that the named session belongs to another workspace or is a
 * child session, so it does not read a row the list does not show. Absent when the producer cannot
 * tell.
 * @interface SessionNoticeScope
 * @category Notices
 */
export interface SessionNoticeScope {
  /** Workspace the session row belongs to, when known. */
  readonly workspaceId?: string;
  /** Source session when the row is a fork, rewind or child session. */
  readonly parentSessionId?: string;
  /** Creation origin of the row, for example `fork`, `rewind` or `subagent`. */
  readonly origin?: string;
}

/**
 * @description Notice that a session was created (or restored from the archive)
 * @interface SessionCreatedNotice
 * @category Notices
 */
export interface SessionCreatedNotice extends SessionNoticeScope {
  readonly type: "session-created";
  readonly sessionId: string;
}

/**
 * @description Notice that a session left the list (archived or removed)
 * @interface SessionRemovedNotice
 * @category Notices
 */
export interface SessionRemovedNotice {
  readonly type: "session-removed";
  readonly sessionId: string;
}

/**
 * @description Notice that a workspace registration was deleted
 * @interface WorkspaceRemovedNotice
 * @category Notices
 */
export interface WorkspaceRemovedNotice {
  readonly type: "workspace-removed";
  readonly workspaceId: string;
}

/**
 * @description Notice that a session changed its title
 * @interface SessionTitleNotice
 * @category Notices
 */
export interface SessionTitleNotice extends SessionNoticeScope {
  readonly type: "session-title";
  readonly sessionId: string;
}

/**
 * @description Notice that the goal of a conversation changed
 * @summary Carries only the session id; the tab showing it reads the goal through the regular
 * route. Sent for a durable `goal/change` and for a change of activation (arm or disarm).
 * @interface SessionGoalNotice
 * @category Notices
 */
export interface SessionGoalNotice {
  readonly type: "session-goal";
  readonly sessionId: string;
}

/**
 * @description Notice that a session started or stopped running or waiting for the person
 * @summary Carries the whole state the server read, not what changed, so joining, losing the order
 * of or repeating these notices does no harm: of two readings the one with the higher `rev` is
 * right. `rev` has the same order as the one of the workspace activity (`GET /workspaces`).
 * @interface SessionLiveNotice
 * @category Notices
 */
export interface SessionLiveNotice {
  readonly type: "session-live";
  readonly sessionId: string;
  /** A turn runs. */
  readonly running: boolean;
  /** A question or an approval waits for the person. */
  readonly waiting: boolean;
  /** Order of the reading; it also grows over a restart of the server. */
  readonly rev: number;
}

/**
 * @description One short notice of the application notice stream
 * @summary Discriminated by `type`; every variant carries no payload beyond
 * the ids and the marks that name the change.
 * @typedef HarnessNotice
 * @category Notices
 */
export type HarnessNotice =
  | PluginsNotice
  | SessionCreatedNotice
  | SessionRemovedNotice
  | SessionTitleNotice
  | SessionGoalNotice
  | SessionLiveNotice
  | WorkspaceRemovedNotice;
