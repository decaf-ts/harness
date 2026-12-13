import "reflect-metadata";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { WorkflowEnvironment } from "../../shared/config";
import { asWorkflowError } from "../../shared/errors";
import {
  normalizePotetoCheckpointSettings,
  parsePotetoCheckpointSettings,
  type PotetoCheckpointSettings,
} from "../../shared/poteto-checkpoint";
import {
  WORKFLOW_PREFERENCES_ID,
  WorkflowPreferences,
} from "../../shared/models/workflow-preferences.model";
import { withWorkflowConfigLock } from "./WorkflowConfigLock";

/**
 * @description Persisted workflow preferences snapshot
 * @summary The normalized view of the singleton preferences row: the poteto
 * default, the subagent model restriction, the checkpoint cadence, the optional
 * budget target and the last update timestamp.
 * @interface WorkflowPreferencesSnapshot
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowPreferencesSnapshot {
  potetoDefault: boolean;
  restrictSubagentModels: boolean;
  checkpoint: PotetoCheckpointSettings;
  budget?: string;
  updatedAt: number;
}

/**
 * @description Partial update accepted by {@link WorkflowPreferencesService.update}
 * @summary A `budget: null` clears the stored budget; omitted fields keep their
 * current value. `checkpoint` is merged over the current cadence and validated.
 * @interface WorkflowPreferencesPatch
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowPreferencesPatch {
  potetoDefault?: boolean;
  restrictSubagentModels?: boolean;
  checkpoint?: Partial<PotetoCheckpointSettings>;
  budget?: string | null;
}

/**
 * @description Owner of the singleton workflow preferences row
 * @summary Materializes the row from environment defaults on first read and
 * merges partial updates into it. Writes run under {@link withWorkflowConfigLock}
 * so concurrent read-modify-write cycles — in this process or another — cannot
 * interleave. The poteto, checkpoint, and subagent services read the same row, so
 * the global poteto default, the checkpoint cadence, the subagent model
 * restriction and the optional budget target stay consistent.
 * @class WorkflowPreferencesService
 * @extends Service
 * @category Plugins
 * @memberOf module:harness-workflow
 * @example
 * ```typescript
 * const prefs = await preferences.get();
 * await preferences.update({ potetoDefault: true });
 * ```
 */
@service("harness-workflow-preferences")
export class WorkflowPreferencesService extends Service {
  private persistence?: ModelService<WorkflowPreferences>;

  constructor() {
    super();
  }

  /**
   * @description Read the current workflow preferences
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<WorkflowPreferencesSnapshot>} the persisted preferences.
   * @category Plugins
   */
  async get(
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowPreferencesSnapshot> {
    const { log } = (await this.logCtx(args, "get", true)).for(this.get);
    const row = await this.ensure(...args);
    log.debug("Read workflow preferences", { id: row.id });
    return this.toSnapshot(row);
  }

  /**
   * @description Merge a partial preference update into the stored row
   * @summary Runs under the config lock, re-reads the row, validates the
   * checkpoint patch, and writes the merged row. A `budget: null` clears the
   * budget by replacing the row rather than updating it.
   * @param {WorkflowPreferencesPatch} patch - fields to merge.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<WorkflowPreferencesSnapshot>} the updated preferences.
   * @throws {WorkflowValidationError} when the checkpoint patch is invalid.
   * @throws {WorkflowError} when the config lock cannot be acquired.
   * @category Plugins
   */
  async update(
    patch: WorkflowPreferencesPatch,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowPreferencesSnapshot> {
    return withWorkflowConfigLock(async () => {
      const { log, ctxArgs } = (await this.logCtx(args, "update", true)).for(
        this.update
      );
      const current = await this.ensureUnlocked(...args);
      const clearing = patch.budget === null;
      const budget = clearing ? undefined : patch.budget ?? current.budget;
      const checkpoint = this.mergeCheckpoint(current, patch.checkpoint);
      const next = new WorkflowPreferences({
        id: current.id,
        potetoDefault:
          patch.potetoDefault === undefined
            ? current.potetoDefault
            : patch.potetoDefault === true,
        restrictSubagentModels:
          patch.restrictSubagentModels === undefined
            ? current.restrictSubagentModels === true
            : patch.restrictSubagentModels === true,
        checkpointContextPercent: checkpoint.contextPercent,
        checkpointTriggerTurns: checkpoint.triggerTurns,
        checkpointRepeatTurns: checkpoint.repeatTurns,
        ...(budget ? { budget } : {}),
        updatedAt: Date.now(),
      });
      const updated = clearing
        ? await this.replace(next, ...ctxArgs)
        : await this.repo().update(next, ...ctxArgs);
      log.info("Updated workflow preferences", {
        keys: Object.keys(patch ?? {}),
      });
      return this.toSnapshot(updated);
    });
  }

  /**
   * @description Merge a checkpoint patch over the stored cadence
   * @param {WorkflowPreferences} current - the stored row.
   * @param {Partial<PotetoCheckpointSettings>} [patch] - fields to override.
   * @returns {PotetoCheckpointSettings} the validated cadence.
   * @throws {WorkflowValidationError} when a patched field is out of range.
   */
  private mergeCheckpoint(
    current: WorkflowPreferences,
    patch?: Partial<PotetoCheckpointSettings>
  ): PotetoCheckpointSettings {
    const base = normalizePotetoCheckpointSettings({
      contextPercent: current.checkpointContextPercent,
      triggerTurns: current.checkpointTriggerTurns,
      repeatTurns: current.checkpointRepeatTurns,
    });
    if (patch === undefined) return base;
    return parsePotetoCheckpointSettings({ ...base, ...patch });
  }

  /**
   * @description Project a stored row into the normalized snapshot
   * @param {WorkflowPreferences} row - the stored row.
   * @returns {WorkflowPreferencesSnapshot} the snapshot.
   */
  private toSnapshot(row: WorkflowPreferences): WorkflowPreferencesSnapshot {
    return {
      potetoDefault: row.potetoDefault === true,
      restrictSubagentModels: row.restrictSubagentModels === true,
      checkpoint: normalizePotetoCheckpointSettings({
        contextPercent: row.checkpointContextPercent,
        triggerTurns: row.checkpointTriggerTurns,
        repeatTurns: row.checkpointRepeatTurns,
      }),
      ...(row.budget ? { budget: row.budget } : {}),
      updatedAt: row.updatedAt,
    };
  }

  /**
   * @description Replace a row after deleting it (used to clear the budget)
   * @param {WorkflowPreferences} row - the replacement row.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<WorkflowPreferences>} the recreated row.
   */
  private async replace(
    row: WorkflowPreferences,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowPreferences> {
    await this.repo().delete(row.id, ...args);
    return this.repo().create(row, ...args);
  }

  /**
   * @description Lazily resolve the persistence service for {@link WorkflowPreferences}
   * @returns {ModelService<WorkflowPreferences>} the persistence service.
   */
  private repo(): ModelService<WorkflowPreferences> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<
        WorkflowPreferences,
        ModelService<WorkflowPreferences>
      >(WorkflowPreferences);
    }
    return this.persistence;
  }

  /**
   * @description Read the row, creating defaults under the config lock if absent
   * @summary The first read is lock-free; creation re-checks inside the lock so a
   * concurrent creator wins only once.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<WorkflowPreferences>} the existing or newly created row.
   */
  private async ensure(
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowPreferences> {
    const existing = await this.tryRead(...args);
    if (existing) return existing;
    return withWorkflowConfigLock(async () => {
      const recheck = await this.tryRead(...args);
      if (recheck) return recheck;
      return this.createDefaults(...args);
    });
  }

  /**
   * @description Read the row or create defaults while already holding the lock
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<WorkflowPreferences>} the existing or newly created row.
   */
  private async ensureUnlocked(
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowPreferences> {
    const existing = await this.tryRead(...args);
    if (existing) return existing;
    return this.createDefaults(...args);
  }

  /**
   * @description Read the row, returning `undefined` when it does not exist
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<WorkflowPreferences | undefined>} the row, or `undefined` when absent.
   * @throws {WorkflowError} when the read fails for any reason other than not-found.
   */
  private async tryRead(
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowPreferences | undefined> {
    try {
      return await this.repo().read(WORKFLOW_PREFERENCES_ID, ...args);
    } catch (error: unknown) {
      if (error instanceof NotFoundError) return undefined;
      throw asWorkflowError(
        error,
        "Failed to read workflow preferences",
        "WorkflowPreferencesReadError"
      );
    }
  }

  /**
   * @description Seed the singleton row from the environment defaults
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<WorkflowPreferences>} the created row.
   */
  private createDefaults(
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowPreferences> {
    const defaults = WorkflowEnvironment.workflow;
    return this.repo().create(
      new WorkflowPreferences({
        id: WORKFLOW_PREFERENCES_ID,
        potetoDefault: defaults.poteto.defaultEnabled === true,
        restrictSubagentModels: defaults.subagent.restrictModels === true,
        checkpointContextPercent: defaults.poteto.checkpoint.contextPercent,
        checkpointTriggerTurns: defaults.poteto.checkpoint.triggerTurns,
        checkpointRepeatTurns: defaults.poteto.checkpoint.repeatTurns,
        updatedAt: Date.now(),
      }),
      ...args
    );
  }
}
