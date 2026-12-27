import "reflect-metadata";
import { Body, Controller, Get, Headers, Put } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { ApprovalAccessHeaders } from "@decaf-ts/harness-plugin-sdk/shared";
import type { AgentsSettings } from "../shared/models/AgentsSettings.js";
import {
  AGENTS_SETTINGS_SERVICE_KEY,
  assertAgentsComputerOnly,
} from "./contracts.js";
import type { AgentsSettingsService } from "./settings.service.js";

/**
 * @description Routes of the agents plugin settings: `GET` and `PUT /agents/settings`
 * @summary Mounted before the agent controller, so `settings` is answered as itself and
 * never read as the id of an agent. A limited remote device is refused `403`.
 * @class AgentsSettingsController
 * @category Plugins
 */
@Controller("agents")
export class AgentsSettingsController {
  static readonly description =
    "Reads and saves the agents plugin settings at /agents/settings.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Read the settings, creating the row on the first read.
   * @param {ApprovalAccessHeaders} [headers] - the request headers.
   * @return {Promise<AgentsSettings>} the row.
   * @throws {InternalError} `403` for a limited remote device.
   * @method read
   */
  @Get("settings")
  read(
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<AgentsSettings> {
    assertAgentsComputerOnly(headers);
    return (
      Service.get<any>(AGENTS_SETTINGS_SERVICE_KEY) as AgentsSettingsService
    ).get(this.context);
  }

  /**
   * @description Save the given fields of the settings and hand them to the core.
   * @param {unknown} body - the fields to change.
   * @param {ApprovalAccessHeaders} [headers] - the request headers.
   * @return {Promise<AgentsSettings>} the row after the save.
   * @throws {BadRequestError} `400` naming a refused field.
   * @throws {InternalError} `403` for a limited remote device.
   * @method save
   */
  @Put("settings")
  save(
    @Body() body: unknown,
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<AgentsSettings> {
    assertAgentsComputerOnly(headers);
    return (
      Service.get<any>(AGENTS_SETTINGS_SERVICE_KEY) as AgentsSettingsService
    ).update(body, this.context);
  }
}
