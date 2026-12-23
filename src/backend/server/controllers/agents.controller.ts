import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { AgentProfileService } from "../../core/studio/AgentProfileService";
import type {
  AgentTestBenchRequest,
  CreateAgentProfileRequest,
  UpdateAgentProfileRequest,
} from "../../core/studio/types";

function agents(): AgentProfileService {
  return Service.get<AgentProfileService>("harness-agent-profiles");
}

/**
 * @description REST surface for the Agent Studio.
 * @summary Mounted at `/agents`. Exposes agent-profile CRUD, versioning,
 * publishing, and the test bench, delegating every operation to the
 * {@link AgentProfileService}.
 * @class AgentController
 * @category Server
 */
@Controller("agents")
export class AgentController {
  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List every agent profile.
   * @return {Promise<AgentProfileView[]>} the agent profiles.
   * @method
   * @memberOf AgentController
   */
  @Get()
  list() {
    return agents().list(this.context);
  }

  /**
   * @description Create an agent profile.
   * @param {CreateAgentProfileRequest} body - the create payload.
   * @return {Promise<AgentProfileView>} the created profile.
   * @method
   * @memberOf AgentController
   */
  @Post()
  create(@Body() body: CreateAgentProfileRequest) {
    return agents().create(body, this.context);
  }

  /**
   * @description Fetch an agent profile by id.
   * @param {string} id - the agent profile id.
   * @return {Promise<AgentProfileView>} the profile.
   * @method
   * @memberOf AgentController
   */
  @Get(":id")
  get(@Param("id") id: string) {
    return agents().get(id, this.context);
  }

  /**
   * @description Patch an agent profile.
   * @param {string} id - the agent profile id.
   * @param {UpdateAgentProfileRequest} body - the fields to update.
   * @return {Promise<AgentProfileView>} the updated profile.
   * @method
   * @memberOf AgentController
   */
  @Patch(":id")
  update(@Param("id") id: string, @Body() body: UpdateAgentProfileRequest) {
    return agents().update(id, body ?? {}, this.context);
  }

  /**
   * @description Delete an agent profile.
   * @param {string} id - the agent profile id.
   * @return {Promise<{id: string, removed: boolean}>} the removal receipt.
   * @method
   * @memberOf AgentController
   */
  @Delete(":id")
  async remove(@Param("id") id: string) {
    await agents().remove(id, this.context);
    return { id, removed: true };
  }

  /**
   * @description Publish the current profile as a new version.
   * @param {string} id - the agent profile id.
   * @return {Promise<AgentProfileVersionView>} the published version.
   * @method
   * @memberOf AgentController
   */
  @Post(":id/publish")
  publish(@Param("id") id: string) {
    return agents().publish(id, this.context);
  }

  /**
   * @description List published versions of an agent profile.
   * @param {string} id - the agent profile id.
   * @return {Promise<AgentProfileVersionView[]>} the published versions.
   * @method
   * @memberOf AgentController
   */
  @Get(":id/versions")
  versions(@Param("id") id: string) {
    return agents().versionsOf(id, this.context);
  }

  /**
   * @description Fetch a specific published revision of an agent profile.
   * @param {string} id - the agent profile id.
   * @param {string} revision - the revision number (parsed to a number).
   * @return {Promise<AgentProfileVersionView>} the published version.
   * @method
   * @memberOf AgentController
   */
  @Get(":id/versions/:revision")
  version(@Param("id") id: string, @Param("revision") revision: string) {
    return agents().getVersion(id, Number(revision), this.context);
  }

  /**
   * @description Run the test bench against an agent profile.
   * @param {string} id - the agent profile id.
   * @param {AgentTestBenchRequest} body - the prompt and optional model
   * overrides.
   * @return {Promise<AgentTestBenchResult>} the test-bench result.
   * @method
   * @memberOf AgentController
   */
  @Post(":id/test")
  test(@Param("id") id: string, @Body() body: AgentTestBenchRequest) {
    return agents().testBench(id, body, {}, this.context);
  }
}
