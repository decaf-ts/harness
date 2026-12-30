import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
} from "@nestjs/common";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import type { ApprovalAccessHeaders } from "@decaf-ts/harness-plugin-sdk/shared";
import type {
  AgentRuleView,
  CreateAgentRuleRequest,
  UpdateAgentRuleRequest,
} from "../shared/contracts.js";
import { assertAgentsComputerOnly, AGENTS_RULES_SERVICE_KEY } from "./contracts.js";
import type { AgentsRulesService } from "./rules.service.js";

function rules(): AgentsRulesService {
  return Service.get<any>(AGENTS_RULES_SERVICE_KEY) as AgentsRulesService;
}

/**
 * @description Routes of the agent rules: `/agents/rules`
 * @summary `rules` is a literal segment, so the gateway answers it as itself before
 * `GET /agents/:id` whatever the mount order; the bundle also mounts this controller before
 * the agent controller. A limited remote device is refused `403`, as on the settings routes.
 * @class AgentsRulesController
 * @category Plugins
 */
@Controller("agents")
export class AgentsRulesController {
  static readonly description =
    "Rules of the agents at /agents/rules.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List the rules, the built-in one first.
   * @param {ApprovalAccessHeaders} [headers] - the request headers.
   * @return {Promise<AgentRuleView[]>} the rules.
   * @throws {InternalError} `403` for a limited remote device.
   * @method list
   */
  @Get("rules")
  list(@Headers() headers?: ApprovalAccessHeaders): Promise<AgentRuleView[]> {
    assertAgentsComputerOnly(headers);
    return rules().list(this.context);
  }

  /**
   * @description Create a rule; it comes on and not Global.
   * @param {CreateAgentRuleRequest} body - name and text.
   * @param {ApprovalAccessHeaders} [headers] - the request headers.
   * @return {Promise<AgentRuleView>} the stored rule.
   * @throws {BadRequestError} `400` naming a refused field.
   * @throws {InternalError} `403` for a limited remote device.
   * @method create
   */
  @Post("rules")
  create(
    @Body() body: CreateAgentRuleRequest,
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<AgentRuleView> {
    assertAgentsComputerOnly(headers);
    return rules().create(body, this.context);
  }

  /**
   * @description Change one rule.
   * @param {string} id - the rule id.
   * @param {UpdateAgentRuleRequest} body - the fields to change.
   * @param {ApprovalAccessHeaders} [headers] - the request headers.
   * @return {Promise<AgentRuleView>} the rule after the change.
   * @throws {BadRequestError} `400` naming a refused field.
   * @throws {NotFoundError} `404` when no rule has that id.
   * @throws {InternalError} `403` for a limited remote device.
   * @method update
   */
  @Patch("rules/:id")
  update(
    @Param("id") id: string,
    @Body() body: UpdateAgentRuleRequest,
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<AgentRuleView> {
    assertAgentsComputerOnly(headers);
    return rules().update(id, body, this.context);
  }

  /**
   * @description Restore the default text of the built-in rule.
   * @param {string} id - the rule id.
   * @param {ApprovalAccessHeaders} [headers] - the request headers.
   * @return {Promise<AgentRuleView>} the rule after the restore.
   * @throws {BadRequestError} `400` for any other rule.
   * @throws {InternalError} `403` for a limited remote device.
   * @method restore
   */
  @Post("rules/:id/restore")
  restore(
    @Param("id") id: string,
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<AgentRuleView> {
    assertAgentsComputerOnly(headers);
    return rules().restore(id, this.context);
  }

  /**
   * @description Delete a rule; the built-in rule cannot be deleted.
   * @param {string} id - the rule id.
   * @param {ApprovalAccessHeaders} [headers] - the request headers.
   * @return {Promise<{id: string, removed: boolean}>} the removal receipt.
   * @throws {BadRequestError} `400` for the built-in rule.
   * @throws {NotFoundError} `404` when no rule has that id.
   * @throws {InternalError} `403` for a limited remote device.
   * @method remove
   */
  @Delete("rules/:id")
  async remove(
    @Param("id") id: string,
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<{ id: string; removed: boolean }> {
    assertAgentsComputerOnly(headers);
    await rules().remove(id, this.context);
    return { id, removed: true };
  }
}
