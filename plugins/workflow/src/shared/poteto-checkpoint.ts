import { WorkflowValidationError } from "./errors";

/**
 * @description Cadence settings for the poteto checkpoint state machine
 * @interface PotetoCheckpointSettings
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface PotetoCheckpointSettings {
  /** Context-window occupancy percentage that starts a checkpoint cycle. */
  contextPercent: number;
  /** User turns after which the first checkpoint fires without pressure. */
  triggerTurns: number;
  /** User turns between reminders after the first checkpoint. */
  repeatTurns: number;
}

/**
 * @description Default checkpoint cadence used when no settings are stored
 * @const DEFAULT_POTETO_CHECKPOINT_SETTINGS
 * @type {PotetoCheckpointSettings}
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export const DEFAULT_POTETO_CHECKPOINT_SETTINGS: PotetoCheckpointSettings =
  Object.freeze({
    contextPercent: 50,
    triggerTurns: 10,
    repeatTurns: 10,
  });

/**
 * @description Smallest accepted value for any checkpoint setting
 * @const POTETO_CHECKPOINT_MINIMUM
 * @type {number}
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export const POTETO_CHECKPOINT_MINIMUM = 1;

/**
 * @description Largest accepted value for each checkpoint setting
 * @const POTETO_CHECKPOINT_MAXIMUM
 * @type {Object}
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export const POTETO_CHECKPOINT_MAXIMUM = Object.freeze({
  contextPercent: 100,
  triggerTurns: 1000,
  repeatTurns: 1000,
}) satisfies Record<keyof PotetoCheckpointSettings, number>;

/**
 * @description In-memory checkpoint state for one session
 * @summary Tracks the current turn, the turn the current epoch started, the last
 * reminder turn, whether a checkpoint has fired, the turn a reminder is due and
 * whether context-usage data is still awaited after compaction.
 * @interface PotetoCheckpointState
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface PotetoCheckpointState {
  /** Last observed user turn. */
  turn: number;
  /** Turn the current checkpoint epoch started from. */
  epochStartTurn: number;
  /** Turn the last reminder fired on. */
  lastReminderTurn: number;
  /** Whether a checkpoint has fired in the current epoch. */
  triggered: boolean;
  /** Turn a reminder is due on, or `null` when none is due. */
  remindTurn: number | null;
  /** Whether context-usage data is awaited after a compaction reset. */
  awaitingContextUsage: boolean;
}

/**
 * @description One turn observation fed to the checkpoint state machine
 * @interface PotetoCheckpointObservation
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface PotetoCheckpointObservation {
  /** Observed user turn. */
  turn: number;
  /** Tokens currently in context, when known. */
  pressureTokens?: number;
  /** Total context window in tokens, when known. */
  contextWindow?: number;
  /** Cadence settings to evaluate against. */
  settings?: PotetoCheckpointSettings;
}

const SETTING_KEYS: ReadonlyArray<keyof PotetoCheckpointSettings> = [
  "contextPercent",
  "triggerTurns",
  "repeatTurns",
];

function readSetting(
  key: keyof PotetoCheckpointSettings,
  value: unknown
): number | undefined {
  const maximum = POTETO_CHECKPOINT_MAXIMUM[key];
  if (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= POTETO_CHECKPOINT_MINIMUM &&
    value <= maximum
  ) {
    return value;
  }
  return undefined;
}

/**
 * @description Coerce unknown settings into a valid cadence
 * @summary Invalid or missing fields fall back to
 * {@link DEFAULT_POTETO_CHECKPOINT_SETTINGS}; never throws. Use it on persisted
 * rows that may predate a field.
 * @param {unknown} value - candidate settings.
 * @returns {PotetoCheckpointSettings} the normalized settings.
 * @function normalizePotetoCheckpointSettings
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export function normalizePotetoCheckpointSettings(
  value: unknown
): PotetoCheckpointSettings {
  const settings: PotetoCheckpointSettings = {
    ...DEFAULT_POTETO_CHECKPOINT_SETTINGS,
  };
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return settings;
  }
  const record = value as Record<string, unknown>;
  for (const key of SETTING_KEYS) {
    const field = readSetting(key, record[key]);
    if (field !== undefined) settings[key] = field;
  }
  return settings;
}

/**
 * @description Validate a settings patch and fail on any invalid field
 * @summary Unlike {@link normalizePotetoCheckpointSettings}, a missing or
 * out-of-range field raises {@link WorkflowValidationError} instead of falling
 * back, so a user-facing settings write cannot silently drop input.
 * @param {unknown} value - candidate settings object.
 * @returns {PotetoCheckpointSettings} the validated settings.
 * @throws {WorkflowValidationError} when the value is not an object or a field is not an integer in range.
 * @function parsePotetoCheckpointSettings
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export function parsePotetoCheckpointSettings(
  value: unknown
): PotetoCheckpointSettings {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new WorkflowValidationError(
      "checkpoint settings must be an object"
    );
  }
  const record = value as Record<string, unknown>;
  const settings: PotetoCheckpointSettings = {
    ...DEFAULT_POTETO_CHECKPOINT_SETTINGS,
  };
  for (const key of SETTING_KEYS) {
    const field = readSetting(key, record[key]);
    if (field === undefined) {
      throw new WorkflowValidationError(
        `${key} must be an integer from ${POTETO_CHECKPOINT_MINIMUM} to ${POTETO_CHECKPOINT_MAXIMUM[key]}`
      );
    }
    settings[key] = field;
  }
  return settings;
}

/**
 * @description Create the initial checkpoint state for a session
 * @summary Windows the epoch backwards by `triggerTurns` so a session that joins
 * mid-conversation still reaches its first checkpoint on schedule; reminder and
 * pressure flags start clear.
 * @param {number} turn - the current user turn.
 * @param {PotetoCheckpointSettings} [settings=DEFAULT_POTETO_CHECKPOINT_SETTINGS] - cadence used to seed the epoch.
 * @returns {PotetoCheckpointState} the initial state.
 * @function initialCheckpointState
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export function initialCheckpointState(
  turn: number,
  settings: PotetoCheckpointSettings = DEFAULT_POTETO_CHECKPOINT_SETTINGS
): PotetoCheckpointState {
  const start = Math.max(0, turn);
  return {
    turn: start,
    epochStartTurn: Math.max(0, start - settings.triggerTurns),
    lastReminderTurn: 0,
    triggered: false,
    remindTurn: null,
    awaitingContextUsage: false,
  };
}

/**
 * @description Re-seed the checkpoint state after a compaction
 * @summary Starts a fresh epoch at the compaction turn, clears the triggered
 * flag, and marks context usage as awaited so the first post-compaction turn
 * does not immediately re-arm on stale pressure.
 * @param {number} turn - the compaction turn.
 * @returns {PotetoCheckpointState} the reset state.
 * @function resetCheckpointAfterCompaction
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export function resetCheckpointAfterCompaction(
  turn: number
): PotetoCheckpointState {
  const start = Math.max(0, turn);
  return {
    turn: start,
    epochStartTurn: start,
    lastReminderTurn: start,
    triggered: false,
    remindTurn: null,
    awaitingContextUsage: true,
  };
}

/**
 * @description Advance the checkpoint state machine by one turn observation
 * @summary Returns the same state when the turn did not advance. A checkpoint is
 * due on the first fire when context pressure crosses `contextPercent` or
 * `triggerTurns` elapsed since the epoch start; afterwards it repeats every
 * `repeatTurns`. The returned `remindTurn` marks whether a reminder is due now.
 * @param {PotetoCheckpointState} state - current state.
 * @param {PotetoCheckpointObservation} input - the turn, pressure data and settings.
 * @returns {PotetoCheckpointState} the next state.
 * @function advanceCheckpoint
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export function advanceCheckpoint(
  state: PotetoCheckpointState,
  input: PotetoCheckpointObservation
): PotetoCheckpointState {
  if (state.turn === input.turn) return state;
  const settings = input.settings ?? DEFAULT_POTETO_CHECKPOINT_SETTINGS;
  const hasFreshSample =
    input.pressureTokens !== undefined &&
    input.contextWindow !== undefined &&
    input.contextWindow > 0;
  const contextHigh =
    !state.awaitingContextUsage &&
    hasFreshSample &&
    input.pressureTokens! / input.contextWindow! >=
      settings.contextPercent / 100;
  const due = state.triggered
    ? input.turn - state.lastReminderTurn >= settings.repeatTurns
    : contextHigh || input.turn - state.epochStartTurn >= settings.triggerTurns;
  return {
    ...state,
    turn: input.turn,
    remindTurn: due ? input.turn : null,
    triggered: due || state.triggered,
    lastReminderTurn: due ? input.turn : state.lastReminderTurn,
    awaitingContextUsage: hasFreshSample
      ? false
      : state.awaitingContextUsage,
  };
}
