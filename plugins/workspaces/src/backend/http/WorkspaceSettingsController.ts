/**
 * @module harness-workspaces/backend/http/WorkspaceSettingsController
 * @description Route of the workspace settings.
 */
import "reflect-metadata";
import { Body, Controller, Get, Headers, Post, Put } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import {
  APPROVAL_ACCESS_SERVICE_KEY,
  APPROVAL_PIN_HEADER,
  type ApprovalAccessHeaders,
} from "@decaf-ts/harness-plugin-sdk/shared";
import type { WorkspaceSettingsValues } from "../../shared/settings";
import { WorkspaceSettingsService, type ApprovalPinState } from "../services/WorkspaceSettingsService";
import { ComputerOnly } from "@decaf-ts/harness-plugin-sdk/shared";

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
   * @description What the screen shows about the PIN; never its hash
   * @return {Promise<ApprovalPinState>} on, saved and the length of the saved PIN.
   * @method pin
   */
  @Get("pin")
  pin(): Promise<ApprovalPinState> {
    return this.service().pinState(this.context);
  }

  /**
   * @description Say whether a PIN is the saved one
   * @summary Passes the approval check with that PIN, like the save.
   * @param {unknown} body - `{ currentPin }`.
   * @param {ApprovalAccessHeaders} [headers] - request headers.
   * @return {Promise<{ valid: true }>} when it matches.
   * @method check
   */
  @Post("pin/check")
  async check(
    @Body() body: { currentPin?: unknown },
    @Headers() headers: ApprovalAccessHeaders = {}
  ): Promise<{ valid: true }> {
    await this.approve(body, headers);
    await this.service().verifyPin(body?.currentPin, this.context);
    return { valid: true };
  }

  /**
   * @description Turn the PIN on or off, create or change it
   * @summary Passes the approval check with the current PIN, so a PIN that is on and the rule for other
   * computers both hold.
   * @param {unknown} body - `{ enabled, pin, currentPin }`.
   * @param {ApprovalAccessHeaders} [headers] - request headers.
   * @return {Promise<ApprovalPinState>} the state after the change.
   * @method setPin
   */
  @ComputerOnly()
  @Put("pin")
  async setPin(
    @Body() body: { enabled?: unknown; pin?: unknown; currentPin?: unknown },
    @Headers() headers: ApprovalAccessHeaders = {}
  ): Promise<ApprovalPinState> {
    await this.approve(body, headers);
    return this.service().setPin(body, this.context);
  }

  /** The approval check of a person, with the typed PIN as the one it asks. */
  private async approve(body: { currentPin?: unknown }, headers: ApprovalAccessHeaders): Promise<void> {
    const current = typeof body?.currentPin === "string" ? body.currentPin : "";
    await Service.get<Service & { verify(headers: ApprovalAccessHeaders): Promise<unknown> }>(
      APPROVAL_ACCESS_SERVICE_KEY
    ).verify({ ...headers, [APPROVAL_PIN_HEADER]: current });
  }
}
