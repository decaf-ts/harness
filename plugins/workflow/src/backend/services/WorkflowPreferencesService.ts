import "reflect-metadata";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { WorkflowEnvironment } from "../../shared/config.js";
import { asWorkflowError } from "../../shared/errors.js";
import {
  WORKFLOW_PREFERENCES_ID,
  WorkflowPreferences,
} from "../../shared/models/workflow-preferences.model.js";

/**
 * @description Persisted workflow preferences snapshot
 * @interface WorkflowPreferencesSnapshot
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export interface WorkflowPreferencesSnapshot {
  potetoDefault: boolean;
  budget?: string;
  updatedAt: number;
}

/**
 * @description Owner of the singleton workflow preferences row
 * @summary Materializes the row from environment defaults on first read and
 * merges partial updates into it. The poteto service and the role service read
 * the same row, so the global poteto default and the optional budget target
 * stay consistent.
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
    return {
      potetoDefault: row.potetoDefault === true,
      ...(row.budget ? { budget: row.budget } : {}),
      updatedAt: row.updatedAt,
    };
  }

  /**
   * @description Merge a partial preference update into the stored row
   * @param {Object} patch - `potetoDefault` and/or `budget` values to merge.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<WorkflowPreferencesSnapshot>} the updated preferences.
   * @category Plugins
   */
  async update(
    patch: { potetoDefault?: boolean; budget?: string | null },
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowPreferencesSnapshot> {
    const { log, ctxArgs } = (await this.logCtx(args, "update", true)).for(
      this.update
    );
    const current = await this.ensure(...args);
    const clearing = patch.budget === null;
    const budget = clearing ? undefined : patch.budget ?? current.budget;
    const next = new WorkflowPreferences({
      id: current.id,
      potetoDefault:
        patch.potetoDefault === undefined
          ? current.potetoDefault
          : patch.potetoDefault === true,
      ...(budget ? { budget } : {}),
      updatedAt: Date.now(),
    });
    const updated = clearing
      ? await this.replace(next, ...ctxArgs)
      : await this.repo().update(next, ...ctxArgs);
    log.info("Updated workflow preferences", {
      keys: Object.keys(patch ?? {}),
    });
    return {
      potetoDefault: updated.potetoDefault === true,
      ...(updated.budget ? { budget: updated.budget } : {}),
      updatedAt: updated.updatedAt,
    };
  }

  private async replace(
    row: WorkflowPreferences,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowPreferences> {
    await this.repo().delete(row.id, ...args);
    return this.repo().create(row, ...args);
  }

  private repo(): ModelService<WorkflowPreferences> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<
        WorkflowPreferences,
        ModelService<WorkflowPreferences>
      >(WorkflowPreferences);
    }
    return this.persistence;
  }

  private async ensure(
    ...args: MaybeContextualArg<any>
  ): Promise<WorkflowPreferences> {
    try {
      return await this.repo().read(WORKFLOW_PREFERENCES_ID, ...args);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) {
        throw asWorkflowError(
          error,
          "Failed to read workflow preferences",
          "WorkflowPreferencesReadError"
        );
      }
      return this.repo().create(
        new WorkflowPreferences({
          id: WORKFLOW_PREFERENCES_ID,
          potetoDefault:
            WorkflowEnvironment.workflow.poteto.defaultEnabled === true,
          updatedAt: Date.now(),
        }),
        ...args
      );
    }
  }
}
