/**
 * @module harness/shared/session/info
 * @description What the session info routes answer
 * @summary The answers are plain data shared by the server and the screens: the connectors of the
 * configuration, the background tasks a conversation runs, the instruction files that entered its
 * prompt and the item name of the updates entry that says a task changed.
 */

/**
 * @description The state of one configured connector
 * @summary `connected` means it started; the manager does not tell of one that dies later.
 * `off` is a server of the setting with `enabled: false`.
 * @typedef SessionConnectorState
 * @category Shared
 */
export type SessionConnectorState = "connecting" | "connected" | "failed" | "off";

/**
 * @description Why a connector failed to start, from a closed list
 * @summary A failure never carries the message, address, command or environment of the connector.
 * @typedef SessionConnectorReason
 * @category Shared
 */
export type SessionConnectorReason =
  | "timeout"
  | "connection"
  | "protocol"
  | "refused"
  | "unavailable"
  | "unknown";

/**
 * @description One connector of the setting and its state
 * @interface SessionConnectorInfo
 * @category Shared
 */
export interface SessionConnectorInfo {
  /** The server name of the setting. */
  name: string;
  /** The current state. */
  state: SessionConnectorState;
  /** Why it failed; only when `state` is `failed`. */
  reason?: SessionConnectorReason;
  /** HTTP number when the server answered one; only when `state` is `failed`. */
  status?: number;
}

/**
 * @description Answer of `GET /sessions/:id/connectors`
 * @interface SessionConnectorsAnswer
 * @category Shared
 */
export interface SessionConnectorsAnswer {
  /** The servers of the setting, in its order. */
  connectors: SessionConnectorInfo[];
  /** `configuration` when the setting cannot be read; no connector is listed then. */
  failed?: "configuration";
}

/**
 * @description What runs in the background for a conversation
 * @typedef SessionTaskKind
 * @category Shared
 */
export type SessionTaskKind = "command" | "subagent";

/**
 * @description One running background task of a conversation
 * @interface SessionTaskInfo
 * @category Shared
 */
export interface SessionTaskInfo {
  /** Job id for a command, child session id for an agent. */
  id: string;
  /** Whether it is a command or a subagent. */
  kind: SessionTaskKind;
  /** Label the task was started with. */
  label: string;
  /** When the task (or its continuation) started, in milliseconds. */
  startedAt: number;
  /** Whether it is being stopped. */
  stopping: boolean;
}

/**
 * @description Answer of `GET /sessions/:id/tasks`
 * @interface SessionTasksAnswer
 * @category Shared
 */
export interface SessionTasksAnswer {
  /** Running commands owned by the conversation, then running agents below it. */
  running: SessionTaskInfo[];
  /** How many commands and agents of the conversation ended. */
  ended: number;
}

/**
 * @description Answer of `POST /sessions/:id/tasks/:taskId/stop`
 * @interface SessionTaskStopAnswer
 * @category Shared
 */
export interface SessionTaskStopAnswer {
  /** `false` when the task had already ended. */
  stopped: boolean;
}

/**
 * @description One instruction file that entered the prompt
 * @interface SessionInstructionFile
 * @category Shared
 */
export interface SessionInstructionFile {
  /** File name inside the conversation folder, or where it is (home as `~`) outside it. */
  name: string;
  /** Path relative to the conversation folder; only for a file inside it. */
  path?: string;
}

/**
 * @description Answer of `GET /sessions/:id/instructions`
 * @interface SessionInstructionsAnswer
 * @category Shared
 */
export interface SessionInstructionsAnswer {
  /** Files whose text entered the prompt, in the loader's order. */
  files: SessionInstructionFile[];
}

/**
 * @description Item name of the updates entry for the tasks of a conversation
 * @summary The item id is the conversation id.
 * @const SESSION_TASKS_UPDATES
 * @category Shared
 */
export const SESSION_TASKS_UPDATES = "SessionTasks";

/**
 * @description Item name of the updates entry for one conversation
 * @summary The item id is the conversation id. A piece is `{ channel, data }`: the durable
 * `session/event` carrying its event, or the `llm/stream` text piece carrying its payload with
 * `piece`, numbered from 1 in each step.
 * @const SESSION_UPDATES
 * @category Shared
 */
export const SESSION_UPDATES = "Session";

/**
 * @description One block of the text a running step wrote so far
 * @summary Text and reasoning deltas are joined into runs of the same kind.
 * @interface SessionPartialBlock
 * @category Shared
 */
export interface SessionPartialBlock {
  readonly type: "text" | "reasoning";
  readonly text: string;
}

/**
 * @description The text written so far by the running step of a conversation
 * @summary `startSeq` is the sequence of the step's `step/start` event; `pieces` counts the
 * `llm/stream` pieces sent in the step, from 1; `blocks` joins the deltas received so far.
 * @interface SessionPartialText
 * @category Shared
 */
export interface SessionPartialText {
  readonly stepId: string;
  readonly startSeq: number;
  readonly pieces: number;
  readonly blocks: readonly SessionPartialBlock[];
}
