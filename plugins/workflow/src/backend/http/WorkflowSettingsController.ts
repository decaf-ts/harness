import "reflect-metadata";
import { Body, Controller, Get, Put } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { WorkflowPotetoCheckpointService } from "../services/WorkflowPotetoCheckpointService";
import { WorkflowPotetoService } from "../services/WorkflowPotetoService";
import { WorkflowPreferencesService } from "../services/WorkflowPreferencesService";
import { WorkflowValidationError } from "../../shared/errors";

function preferencesService(): WorkflowPreferencesService {
  return Service.get<WorkflowPreferencesService>(
    "harness-workflow-preferences"
  );
}

function potetoService(): WorkflowPotetoService {
  return Service.get<WorkflowPotetoService>("harness-workflow-poteto");
}

function checkpointService(): WorkflowPotetoCheckpointService {
  return Service.get<WorkflowPotetoCheckpointService>(
    "harness-workflow-poteto-checkpoint"
  );
}

/**
 * @description Always-served settings REST surface for the workflow plugin
 * @summary Mounted at `/workflow/settings` by the loader's always registration,
 * so the settings screen can read and update the persisted preferences even
 * while the workflow plugin is disabled. The rest of the `/workflow` surface
 * stays in {@link WorkflowController} and is gated by the live plugin state.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class WorkflowSettingsController
 * @category Plugins
 * @memberOf module:harness-workflow
 */
@Controller("workflow")
export class WorkflowSettingsController {
  static readonly description =
    "Serves the always-available workflow plugin settings routes.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Read the workflow preferences
   * @returns {Promise<Object>} the persisted preferences and the poteto default.
   */
  @Get("settings")
  settings(): Promise<any> {
    return preferencesService().get(this.context);
  }

  /**
   * @description Merge workflow preferences
   * @summary Accepts any subset of `potetoDefault`, `budget`,
   * `restrictSubagentModels` and `checkpoint` (`contextPercent`, `triggerTurns`,
   * `repeatTurns`). The poteto default and checkpoint cadence are routed to
   * their owning services; `budget` and `restrictSubagentModels` go through the
   * preferences service. The merged preferences are returned.
   * @param {Object} body - the partial settings patch.
   * @returns {Promise<Object>} the updated preferences.
   * @throws {WorkflowValidationError} when a field has the wrong type.
   */
  @Put("settings")
  async updateSettings(
    @Body()
    body: {
      potetoDefault?: boolean;
      budget?: string | null;
      restrictSubagentModels?: boolean;
      checkpoint?: {
        contextPercent?: number;
        triggerTurns?: number;
        repeatTurns?: number;
      };
    }
  ): Promise<any> {
    if (!body || typeof body !== "object") {
      throw new WorkflowValidationError("A settings update requires a body");
    }
    if (
      body.potetoDefault !== undefined &&
      typeof body.potetoDefault !== "boolean"
    ) {
      throw new WorkflowValidationError("potetoDefault must be a boolean");
    }
    if (
      body.budget !== undefined &&
      body.budget !== null &&
      typeof body.budget !== "string"
    ) {
      throw new WorkflowValidationError("budget must be a string or null");
    }
    if (
      body.restrictSubagentModels !== undefined &&
      typeof body.restrictSubagentModels !== "boolean"
    ) {
      throw new WorkflowValidationError(
        "restrictSubagentModels must be a boolean"
      );
    }
    if (
      body.checkpoint !== undefined &&
      (typeof body.checkpoint !== "object" ||
        body.checkpoint === null ||
        Array.isArray(body.checkpoint))
    ) {
      throw new WorkflowValidationError("checkpoint must be an object");
    }
    if (body.potetoDefault !== undefined) {
      await potetoService().setDefault(body.potetoDefault, this.context);
    }
    if (body.checkpoint !== undefined) {
      await checkpointService().updateSettings(body.checkpoint, this.context);
    }
    if (
      body.budget !== undefined ||
      body.restrictSubagentModels !== undefined
    ) {
      await preferencesService().update(
        {
          ...(body.budget === undefined ? {} : { budget: body.budget }),
          ...(body.restrictSubagentModels === undefined
            ? {}
            : { restrictSubagentModels: body.restrictSubagentModels }),
        },
        this.context
      );
    }
    return preferencesService().get(this.context);
  }
}
