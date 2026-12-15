import "reflect-metadata";
import { Body, Controller, Get, Param, Post, Put, Query } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { WorkflowCatalogueService } from "../services/WorkflowCatalogueService";
import { WorkflowPotetoCheckpointService } from "../services/WorkflowPotetoCheckpointService";
import { WorkflowPotetoService } from "../services/WorkflowPotetoService";
import { WorkflowPreferencesService } from "../services/WorkflowPreferencesService";
import { WorkflowRoleService } from "../services/WorkflowRoleService";
import { WorkflowSubagentService } from "../services/WorkflowSubagentService";
import { WorkflowValidationError } from "../../shared/errors";

function catalogueService(): WorkflowCatalogueService {
  return Service.get<WorkflowCatalogueService>("harness-workflow-catalogue");
}

function preferencesService(): WorkflowPreferencesService {
  return Service.get<WorkflowPreferencesService>(
    "harness-workflow-preferences"
  );
}

function roleService(): WorkflowRoleService {
  return Service.get<WorkflowRoleService>("harness-workflow-roles");
}

function potetoService(): WorkflowPotetoService {
  return Service.get<WorkflowPotetoService>("harness-workflow-poteto");
}

function subagentService(): WorkflowSubagentService {
  return Service.get<WorkflowSubagentService>("harness-workflow-subagents");
}

function checkpointService(): WorkflowPotetoCheckpointService {
  return Service.get<WorkflowPotetoCheckpointService>(
    "harness-workflow-poteto-checkpoint"
  );
}

/**
 * @description REST surface for workflow roles, routes, presets, and poteto settings
 * @summary Mounted at `/workflow` when the plugin's `surface.enabled` setting is
 * true. Every handler delegates to a workflow service with the request context.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class WorkflowController
 * @category Plugins
 * @memberOf module:harness-workflow
 */
@Controller("workflow")
export class WorkflowController {
  static readonly description =
    "Serves workflow model routes, roles, preferences, presets, and poteto checkpoint endpoints.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Read the live model route catalogue
   * @param {string} [provider] - optional provider filter.
   * @returns {Promise<Object>} the catalogue.
   */
  @Get("catalogue")
  catalogue(@Query("provider") provider?: string): Promise<any> {
    return catalogueService().catalogue(provider, this.context);
  }

  /**
   * @description Read the role configuration and live route annotations
   * @returns {Promise<Object>} the role catalogue.
   */
  @Get("roles")
  roles(): Promise<any> {
    return roleService().catalogue(this.context);
  }

  /**
   * @description Save one role's route list
   * @param {string} role - the role key.
   * @param {Object} body - `{ routes: [...] }`.
   * @returns {Promise<Object>} the refreshed role snapshot.
   */
  @Put("roles/:role")
  saveRole(
    @Param("role") role: string,
    @Body() body: { routes?: unknown }
  ): Promise<any> {
    if (!body || typeof body !== "object" || body.routes === undefined) {
      throw new WorkflowValidationError(
        "A role update requires a routes array"
      );
    }
    return roleService().save(
      role,
      body.routes,
      this.context
    );
  }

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

  /**
   * @description List the registered child presets
   * @returns {Array<Object>} the preset metadata.
   */
  @Get("presets")
  presets(): Array<Record<string, any>> {
    return subagentService().presets();
  }

  /**
   * @description Read the poteto state for one session
   * @param {string} sessionId - the durable session id.
   * @returns {Object} the session state.
   */
  @Get("sessions/:sessionId/poteto")
  potetoStatus(@Param("sessionId") sessionId: string): Record<string, any> {
    return potetoService().status(sessionId, this.context);
  }

  /**
   * @description Set the poteto state for one session
   * @param {string} sessionId - the durable session id.
   * @param {Object} body - `{ enabled: boolean }`.
   * @returns {Promise<Object>} the updated state.
   */
  @Post("sessions/:sessionId/poteto")
  setPoteto(
    @Param("sessionId") sessionId: string,
    @Body() body: { enabled?: boolean }
  ): Promise<any> {
    if (!body || typeof body.enabled !== "boolean") {
      throw new WorkflowValidationError(
        "A poteto update requires a boolean enabled flag"
      );
    }
    return potetoService().setEnabled(sessionId, body.enabled, this.context);
  }

  /**
   * @description Read the poteto checkpoint state for one session
   * @param {string} sessionId - the durable session id.
   * @returns {Object} the checkpoint status, or a null status when unobserved.
   */
  @Get("sessions/:sessionId/checkpoint")
  checkpointStatus(@Param("sessionId") sessionId: string): Record<string, any> {
    return {
      sessionId,
      status: checkpointService().status(sessionId, this.context) ?? null,
    };
  }

  /**
   * @description Advance the poteto checkpoint machine for one session turn
   * @param {string} sessionId - the durable session id.
   * @param {Object} body - `{ turn, pressureTokens?, contextWindow? }`.
   * @returns {Promise<Object>} the updated checkpoint status.
   */
  @Post("sessions/:sessionId/checkpoint/observe")
  observeCheckpoint(
    @Param("sessionId") sessionId: string,
    @Body()
    body: { turn?: number; pressureTokens?: number; contextWindow?: number }
  ): Promise<any> {
    if (!body || typeof body !== "object" || !Number.isInteger(body.turn)) {
      throw new WorkflowValidationError(
        "A checkpoint observation requires an integer turn"
      );
    }
    if (
      body.pressureTokens !== undefined &&
      typeof body.pressureTokens !== "number"
    ) {
      throw new WorkflowValidationError("pressureTokens must be a number");
    }
    if (
      body.contextWindow !== undefined &&
      typeof body.contextWindow !== "number"
    ) {
      throw new WorkflowValidationError("contextWindow must be a number");
    }
    return checkpointService().observeTurn(
      sessionId,
      {
        turn: body.turn as number,
        ...(body.pressureTokens === undefined
          ? {}
          : { pressureTokens: body.pressureTokens }),
        ...(body.contextWindow === undefined
          ? {}
          : { contextWindow: body.contextWindow }),
      },
      this.context
    );
  }

  /**
   * @description Reset the poteto checkpoint epoch after compaction
   * @param {string} sessionId - the durable session id.
   * @param {Object} body - `{ turn: number }`.
   * @returns {Promise<Object>} the reset checkpoint status.
   */
  @Post("sessions/:sessionId/checkpoint/reset")
  resetCheckpoint(
    @Param("sessionId") sessionId: string,
    @Body() body: { turn?: number }
  ): Promise<any> {
    if (!body || typeof body !== "object" || !Number.isInteger(body.turn)) {
      throw new WorkflowValidationError(
        "A checkpoint reset requires an integer turn"
      );
    }
    return checkpointService().reset(
      sessionId,
      body.turn as number,
      this.context
    );
  }
}
