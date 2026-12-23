import "reflect-metadata";
import { Controller, Get, HttpCode, Param, Post, Query } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { CliUsage, CliView } from "../../shared/contracts";
import type { CliService } from "../CliService";

function cli(): CliService {
  return Service.get<CliService>("harness-cli");
}

/**
 * @description REST surface of the models and the quota of a CLI
 * @class CliModelsController
 * @category Providers
 */
@Controller("cli")
export class CliModelsController {
  static readonly description = "Serves the models and the quota of the CLIs of this computer.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Ask a CLI for its models
   * @param {string} id - id of the CLI.
   * @return {Promise<CliView>} the CLI with the models after it.
   */
  @Post(":id/models")
  @HttpCode(200)
  models(@Param("id") id: string): Promise<CliView> {
    return cli().models.fetch(id, this.context);
  }

  /**
   * @description Read the quota of a login
   * @param {string} id - id of the CLI.
   * @param {string} [profile] - id of the profile, the default one when absent.
   * @param {string} [refresh] - `1` asks the CLI again.
   * @return {Promise<CliUsage>} the quota.
   */
  @Get(":id/usage")
  usage(
    @Param("id") id: string,
    @Query("profile") profile?: string,
    @Query("refresh") refresh?: string
  ): Promise<CliUsage> {
    return cli().quota.read(
      id,
      { ...(profile ? { profile } : {}), refresh: refresh === "1" },
      this.context
    );
  }
}
