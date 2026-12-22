/**
 * @module harness-workspaces/backend/http/WorkspaceSettingsController
 * @description Route of the workspace settings.
 */
import "reflect-metadata";
import { Body, Controller, Get, Put } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { WorkspaceSettingsValues } from "../../shared/settings";
import { WorkspaceSettingsService } from "../services/WorkspaceSettingsService";

/**
 * @description REST controller of the workspace settings
 * @class WorkspaceSettingsController
 * @category Plugins
 */
@Controller("workspace-settings")
export class WorkspaceSettingsController {
  static readonly description = "Reads and saves the workspace settings.";

  constructor(private readonly context: DecafRequestContext) {}

  private service(): WorkspaceSettingsService {
    return Service.get<WorkspaceSettingsService>("harness-workspace-settings");
  }

  /**
   * @description Read the settings
   * @return {Promise<WorkspaceSettingsValues>} every field.
   * @method get
   */
  @Get()
  get(): Promise<WorkspaceSettingsValues> {
    return this.service().get(this.context);
  }

  /**
   * @description Save the fields of the body; the others keep their value
   * @param {unknown} body - the fields to change.
   * @return {Promise<WorkspaceSettingsValues>} every field after the save.
   * @method save
   */
  @Put()
  save(@Body() body: unknown): Promise<WorkspaceSettingsValues> {
    return this.service().save(body, this.context);
  }
}
