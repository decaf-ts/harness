import "reflect-metadata";
import { Body, Controller, Get, Param, Put } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { CliSummary, CliUpdateRequest, CliView } from "../../shared/contracts";
import type { CliService } from "../CliService";

function cli(): CliService {
  return Service.get<CliService>("harness-cli");
}

/**
 * @description REST surface of the CLIs installed on this computer
 * @summary Mounted at `/cli` while the providers plugin is on. The models and the quota, and the
 * profiles, have controllers of their own on the same path. No answer has the value of a secret.
 * @class CliController
 * @category Providers
 */
@Controller("cli")
export class CliController {
  static readonly description = "Serves the CLIs installed on this computer and their settings.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List the CLIs the harness knows
   * @return {Promise<CliSummary[]>} each one, with its program and its login.
   */
  @Get()
  list(): Promise<CliSummary[]> {
    return cli().list(this.context);
  }

  /**
   * @description Read one CLI
   * @param {string} id - id of the CLI.
   * @return {Promise<CliView>} its configuration, state and models.
   */
  @Get(":id")
  get(@Param("id") id: string): Promise<CliView> {
    return cli().get(id, this.context);
  }

  /**
   * @description Change the settings of a CLI
   * @param {string} id - id of the CLI.
   * @param {CliUpdateRequest} body - the fields to change.
   * @return {Promise<CliView>} the CLI after it.
   */
  @Put(":id")
  update(@Param("id") id: string, @Body() body: CliUpdateRequest): Promise<CliView> {
    return cli().update(id, body, this.context);
  }
}
