/**
 * @module harness-workspaces/backend/http/WorkspaceSettingsController
 * @description Route of the workspace settings.
 */
import "reflect-metadata";
import { Body, Controller, Get, Headers, Put } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import {
  APPROVAL_ACCESS_SERVICE_KEY,
  APPROVAL_PIN_HEADER,
  type ApprovalAccessHeaders,
} from "@decaf-ts/harness-plugin-sdk/shared";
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

  /**
   * @description Whether approving asks for a PIN
   * @return {Promise<{ enabled: boolean }>} `enabled` while a PIN is set.
   * @method pin
   */
  @Get("pin")
  async pin(): Promise<{ enabled: boolean }> {
    return { enabled: await this.service().pinEnabled(this.context) };
  }

  /**
   * @description Create, change or remove the PIN
   * @summary Passes the approval check with the current PIN, so a set PIN and the rule for other
   * computers both hold.
   * @param {unknown} body - `{ pin, currentPin }`; an empty `pin` removes it.
   * @param {ApprovalAccessHeaders} [headers] - request headers.
   * @return {Promise<{ enabled: boolean }>} whether a PIN is set now.
   * @method setPin
   */
  @Put("pin")
  async setPin(
    @Body() body: { pin?: unknown; currentPin?: unknown },
    @Headers() headers: ApprovalAccessHeaders = {}
  ): Promise<{ enabled: boolean }> {
    const current = typeof body?.currentPin === "string" ? body.currentPin : "";
    await Service.get<Service & { verify(headers: ApprovalAccessHeaders): Promise<unknown> }>(
      APPROVAL_ACCESS_SERVICE_KEY
    ).verify({ ...headers, [APPROVAL_PIN_HEADER]: current });
    return this.service().setPin(body, this.context);
  }
}
