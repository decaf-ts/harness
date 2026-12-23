import "reflect-metadata";
import { Body, Controller, Delete, Get, Param, Post, Put } from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { CliProfileUpdateRequest, CliProfileView } from "../../shared/contracts";
import type { CliService } from "../CliService";

function cli(): CliService {
  return Service.get<CliService>("harness-cli");
}

/**
 * @description REST surface of the profiles of a CLI
 * @class CliProfilesController
 * @category Providers
 */
@Controller("cli")
export class CliProfilesController {
  static readonly description = "Serves the logins of the CLIs of this computer.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List the profiles of a CLI
   * @param {string} id - id of the CLI.
   * @return {Promise<CliProfileView[]>} the profiles.
   */
  @Get(":id/profiles")
  list(@Param("id") id: string): Promise<CliProfileView[]> {
    return cli().profiles.list(id, this.context);
  }

  /**
   * @description Create a profile
   * @param {string} id - id of the CLI.
   * @param {Object} body - its `name`.
   * @return {Promise<CliProfileView>} the profile, with the command that signs in.
   */
  @Post(":id/profiles")
  create(@Param("id") id: string, @Body() body: { name?: string }): Promise<CliProfileView> {
    return cli().profiles.create(id, body?.name ?? "", this.context);
  }

  /**
   * @description Change a profile
   * @param {string} id - id of the CLI.
   * @param {string} profile - id of the profile.
   * @param {CliProfileUpdateRequest} body - the fields to change.
   * @return {Promise<CliProfileView>} the profile after it.
   */
  @Put(":id/profiles/:profile")
  update(
    @Param("id") id: string,
    @Param("profile") profile: string,
    @Body() body: CliProfileUpdateRequest
  ): Promise<CliProfileView> {
    return cli().profiles.update(id, profile, body, this.context);
  }

  /**
   * @description Remove a profile
   * @param {string} id - id of the CLI.
   * @param {string} profile - id of the profile.
   * @return {Promise<Object>} an empty object.
   */
  @Delete(":id/profiles/:profile")
  async remove(
    @Param("id") id: string,
    @Param("profile") profile: string
  ): Promise<Record<string, never>> {
    await cli().profiles.remove(id, profile, this.context);
    return {};
  }
}
