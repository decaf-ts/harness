import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withWorkflowContext } from "../../shared/context";
import { WorkflowValidationError } from "../../shared/errors";
import {
  advanceCheckpoint,
  DEFAULT_POTETO_CHECKPOINT_SETTINGS,
  initialCheckpointState,
  parsePotetoCheckpointSettings,
  resetCheckpointAfterCompaction,
  type PotetoCheckpointObservation,
  type PotetoCheckpointSettings,
  type PotetoCheckpointState,
} from "../../shared/poteto-checkpoint";
import { WorkflowPreferencesService } from "./WorkflowPreferencesService";

/**
 * @description Checkpoint status for one session
 * @summary Pairs the session id and active cadence with the current state and
 * whether a reminder is due on the current turn.
 * @interface WorkflowPotetoCheckpointStatus
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowPotetoCheckpointStatus {
  /** Durable session id. */
  sessionId: string;
  /** Cadence settings in force. */
  settings: PotetoCheckpointSettings;
  /** Current checkpoint state. */
  state: PotetoCheckpointState;
  /** Whether a reminder is due on the current turn. */
  remind: boolean;
}

/**
 * @description One turn observation accepted by the checkpoint service
 * @interface WorkflowPotetoCheckpointObservationInput
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowPotetoCheckpointObservationInput {
  /** Observed user turn; a non-negative integer. */
  turn: number;
  /** Tokens currently in context, when known. */
  pressureTokens?: number;
  /** Total context window in tokens, when known. */
  contextWindow?: number;
}

/**
 * @description Per-session poteto checkpoint state machine
 * @summary Keeps checkpoint state in memory per session and persists the cadence
 * in {@link WorkflowPreferencesService}. Each turn is fed through
 * {@link advanceCheckpoint}; a compaction calls {@link reset} to start a fresh
 * epoch. State is process-local, so a restart re-seeds sessions from their first
 * observed turn.
 * @class WorkflowPotetoCheckpointService
 * @extends Service
 * @example
 * ```typescript
 * const checkpoints = Service.get<WorkflowPotetoCheckpointService>(
 *   "harness-workflow-poteto-checkpoint"
 * );
 * const status = await checkpoints.observeTurn("session-1", { turn: 10 });
 * if (status.remind) {
 *   // surface the checkpoint reminder
 * }
 * ```
 */
@service("harness-workflow-poteto-checkpoint")
export class WorkflowPotetoCheckpointService extends Service {
  @service("harness-workflow-preferences")
  protected preferences!: WorkflowPreferencesService;

  private readonly states = new Map<string, PotetoCheckpointState>();
  private cachedSettings?: PotetoCheckpointSettings;

  constructor() {
    super();
  }

  /**
   * @description Read the current checkpoint cadence
   * @summary Caches the value after the first read; {@link updateSettings}
   * refreshes the cache.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @returns {Promise<PotetoCheckpointSettings>} a copy of the active cadence.
   */
  async settings(
    ...args: MaybeContextualArg<any>
  ): Promise<PotetoCheckpointSettings> {
    if (this.cachedSettings) return { ...this.cachedSettings };
    const preferences = await this.preferences.get(...args);
    this.cachedSettings = preferences.checkpoint;
    return { ...this.cachedSettings };
  }

  /**
   * @description Validate and persist a cadence patch
   * @summary Merges the patch over the current cadence, validates the result
   * with {@link parsePotetoCheckpointSettings} and writes it through the
   * preferences service, then refreshes the cache.
   * @param {Partial<PotetoCheckpointSettings>} patch - fields to change.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @returns {Promise<PotetoCheckpointSettings>} the updated cadence.
   * @throws {WorkflowValidationError} when a patched field is out of range.
   */
  async updateSettings(
    patch: Partial<PotetoCheckpointSettings>,
    ...args: MaybeContextualArg<any>
  ): Promise<PotetoCheckpointSettings> {
    const { log } = (await this.logCtx(args, "updateSettings", true)).for(
      this.updateSettings
    );
    const current = await this.settings(...args);
    const next = parsePotetoCheckpointSettings({ ...current, ...patch });
    const preferences = await this.preferences.update(
      { checkpoint: next },
      ...args
    );
    this.cachedSettings = preferences.checkpoint;
    log.info("Updated the poteto checkpoint cadence", next);
    return { ...this.cachedSettings };
  }

  /**
   * @description Read the current checkpoint status without advancing it
   * @param {string} sessionId - durable session id.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @returns {WorkflowPotetoCheckpointStatus | undefined} the status, or `undefined` when the session was never observed.
   */
  status(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): WorkflowPotetoCheckpointStatus | undefined {
    const state = this.states.get(sessionId);
    if (!state) return undefined;
    const { log } = this.logCtx(withWorkflowContext(args), this.status);
    log.debug(`Read the poteto checkpoint state for "${sessionId}"`);
    return {
      sessionId,
      settings: { ...(this.cachedSettings ?? DEFAULT_POTETO_CHECKPOINT_SETTINGS) },
      state,
      remind: state.remindTurn === state.turn,
    };
  }

  /**
   * @description Advance the checkpoint machine by one turn observation
   * @summary Seeds state from {@link initialCheckpointState} on first contact,
   * then applies {@link advanceCheckpoint}. Returns the resulting status and
   * whether a reminder is due on this turn.
   * @param {string} sessionId - durable session id.
   * @param {WorkflowPotetoCheckpointObservationInput} input - the turn and optional pressure data.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @returns {Promise<WorkflowPotetoCheckpointStatus>} the updated status.
   * @throws {WorkflowValidationError} when the session id is blank or the turn is not a non-negative integer.
   */
  async observeTurn(
    sessionId: string,
    input: WorkflowPotetoCheckpointObservationInput,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowPotetoCheckpointStatus> {
    const { log } = (await this.logCtx(args, "observeTurn", true)).for(
      this.observeTurn
    );
    this.assertSession(sessionId);
    this.assertTurn(input.turn);
    await this.assertDeviceMayWrite(sessionId);
    const settings = await this.settings(...args);
    const observation: PotetoCheckpointObservation = {
      turn: input.turn,
      settings,
      ...(typeof input.pressureTokens === "number"
        ? { pressureTokens: input.pressureTokens }
        : {}),
      ...(typeof input.contextWindow === "number"
        ? { contextWindow: input.contextWindow }
        : {}),
    };
    const current =
      this.states.get(sessionId) ?? initialCheckpointState(input.turn, settings);
    const next = advanceCheckpoint(current, observation);
    this.states.set(sessionId, next);
    const remind = next.remindTurn === next.turn;
    log.debug(`Observed the poteto checkpoint turn for "${sessionId}"`, {
      turn: next.turn,
      remind,
    });
    return { sessionId, settings, state: next, remind };
  }

  /**
   * @description Reset a session's checkpoint epoch after compaction
   * @param {string} sessionId - durable session id.
   * @param {number} turn - the compaction turn.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @returns {Promise<WorkflowPotetoCheckpointStatus>} the reset status with `remind` false.
   * @throws {WorkflowValidationError} when the session id is blank or the turn is not a non-negative integer.
   */
  async reset(
    sessionId: string,
    turn: number,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowPotetoCheckpointStatus> {
    const { log } = (await this.logCtx(args, "reset", true)).for(this.reset);
    this.assertSession(sessionId);
    this.assertTurn(turn);
    await this.assertDeviceMayWrite(sessionId);
    const settings = await this.settings(...args);
    const state = resetCheckpointAfterCompaction(turn);
    this.states.set(sessionId, state);
    log.info(`Reset the poteto checkpoint after compaction for "${sessionId}"`);
    return { sessionId, settings, state, remind: false };
  }

  /**
   * @description Drop any in-memory state for a session
   * @param {string} sessionId - durable session id; a blank value is ignored.
   * @returns {void}
   */
  clear(sessionId: string): void {
    if (sessionId) this.states.delete(sessionId);
  }

  private async assertDeviceMayWrite(sessionId: string): Promise<void> {
    let sessions: any;
    try {
      sessions = Service.get("harness-sessions");
    } catch {
      return;
    }
    if (typeof sessions?.assertDeviceMayWrite === "function") {
      await sessions.assertDeviceMayWrite(sessionId);
    }
  }

  private assertSession(sessionId: string): void {
    if (typeof sessionId !== "string" || sessionId.trim() === "") {
      throw new WorkflowValidationError(
        "A poteto checkpoint requires a session id"
      );
    }
  }

  private assertTurn(turn: number): void {
    if (!Number.isInteger(turn) || turn < 0) {
      throw new WorkflowValidationError(
        "A poteto checkpoint turn must be a non-negative integer"
      );
    }
  }
}
