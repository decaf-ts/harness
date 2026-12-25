/**
 * @module shared/notices
 * @description Short, data-free notices one browser tab receives over its single
 * notice stream.
 * @summary A notice names a change; it never carries the changed data. Whoever
 * receives a notice reads what it needs through the regular, access-checked
 * routes. The server maps its event channels onto this vocabulary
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
 * @description Notice that a session changed its title
 * @interface SessionTitleNotice
 * @category Notices
 */
export interface SessionTitleNotice extends SessionNoticeScope {
  readonly type: "session-title";
  readonly sessionId: string;
}

/**
 * @description Notice that a session started or ended a turn
 * @summary `failed` and `cancelled` are the two ways a turn ends without
 * finishing; the session list draws no mark of its own for `failed`.
 * @interface SessionTurnNotice
 * @category Notices
 */
export interface SessionTurnNotice {
  readonly type: "session-turn";
  readonly sessionId: string;
  readonly state: "running" | "ended" | "failed" | "cancelled";
}

/**
 * @description Notice that a session waits for the person, or stopped waiting
 * @interface SessionWaitingNotice
 * @category Notices
 */
export interface SessionWaitingNotice {
  readonly type: "session-waiting";
  readonly sessionId: string;
  readonly state: "waiting" | "resolved";
}

/**
 * @description One short notice of the application notice stream
 * @summary Discriminated by `type`; every variant carries no payload beyond
 * the ids and the state that name the change.
 * @typedef HarnessNotice
 * @category Notices
 */
export type HarnessNotice =
  | PluginsNotice
  | SessionCreatedNotice
  | SessionRemovedNotice
  | SessionTitleNotice
  | SessionTurnNotice
  | SessionWaitingNotice;
