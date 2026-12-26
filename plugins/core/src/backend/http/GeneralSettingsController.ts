/**
 * @module harness-core/backend/http/GeneralSettingsController
 * @description Route of the general settings.
 */
import "reflect-metadata";
import { Body, Controller, Get, Headers, Put } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import {
  APPROVAL_ACCESS_SERVICE_KEY,
  remoteVisitorOf,
  type ApprovalAccessHeaders,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { InternalError } from "@decaf-ts/db-decorators";
import type { GeneralSettingsValues } from "../../shared/settings.js";
import { GeneralSettingsService } from "../services/GeneralSettingsService.js";

/**
 * @description REST controller of the general settings
 * @class GeneralSettingsController
 * @category Plugins
 */
@Controller("general-settings")
export class GeneralSettingsController {
  static readonly description = "Reads and saves the general and theme settings.";

  constructor(private readonly context: DecafRequestContext) {}

  private service(): GeneralSettingsService {
    return Service.get<GeneralSettingsService>("harness-general-settings");
  }

  /**
   * @description Read the settings
   * @return {Promise<GeneralSettingsValues>} every field.
   * @method get
   */
  @Get()
  get(): Promise<GeneralSettingsValues> {
    return this.service().get(this.context);
  }

  /**
   * @description Save the fields of the body; the others keep their value
   * @summary A device asking to store the mode `full` for new conversations
   * gets 403 and the stored value stays; `edits` and `auto` pass the approval
   * check first.
   * @param {unknown} body - the fields to change.
   * @param {ApprovalAccessHeaders} [headers] - request headers; identifies an admitted device.
   * @return {Promise<GeneralSettingsValues>} every field after the save.
   * @throws {InternalError} `ComputerOnlyError` (403) when a device asks for `full`.
   * @method save
   */
  @Put()
  async save(
    @Body() body: unknown,
    @Headers() headers: ApprovalAccessHeaders = {}
  ): Promise<GeneralSettingsValues> {
    const visitor = remoteVisitorOf({ headers: headers as Record<string | symbol, unknown> });
    const requested =
      body && typeof body === "object"
        ? (body as { sessionPermission?: unknown }).sessionPermission
        : undefined;
    if (visitor && requested === "full") {
      throw new InternalError(
        "A device may not store the full approval mode",
        "ComputerOnlyError",
        403
      );
    }
    if (visitor && (requested === "edits" || requested === "auto")) {
      const access = Service.get<any>(APPROVAL_ACCESS_SERVICE_KEY) as {
        verify(headers?: ApprovalAccessHeaders): Promise<unknown>;
      };
      await access.verify(headers);
    }
    return this.service().save(body, this.context);
  }
}
