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
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import {
  APPROVAL_ACCESS_SERVICE_KEY,
  remoteVisitorOf,
  type ApprovalAccessHeaders,
} from "@decaf-ts/harness-plugin-sdk/shared";
import type {
  AgentProfileVersionView,
  AgentProfileView,
  AgentTestBenchRequest,
  AgentTestBenchResult,
  CreateAgentProfileRequest,
  UpdateAgentProfileRequest,
} from "@decaf-ts/harness/shared";
import {
  AGENT_APPROVAL_MODE_PRESETS,
  isAgentDelegationToolName,
} from "../shared/index.js";
import {
  AGENT_PROFILE_SERVICE_KEY,
  PERMISSION_PRESET_SERVICE_KEY,
  TOOL_REGISTRY_SERVICE_KEY,
  assertAgentsComputerOnly,
  type AgentProfileServiceLike,
  type ApprovalAccessServiceLike,
  type PermissionPresetServiceLike,
  type ToolRegistryLike,
} from "./contracts.js";

function coreService<T>(key: string): T {
  return Service.get<any>(key) as T;
}

function agents(): AgentProfileServiceLike {
  return coreService<AgentProfileServiceLike>(AGENT_PROFILE_SERVICE_KEY);
}

/**
 * @description Whether an agent request sends the instructions folder or its file
 * @summary Either key, also with `null`, makes the route read files of this
 * computer, so a limited remote device is refused.
 * @param {unknown} body - the request body.
 * @return {boolean} true when either field is present.
 * @function sendsInstructionsFolder
 * @category Plugins
 */
function sendsInstructionsFolder(body: unknown): boolean {
  if (!body || typeof body !== "object" || Array.isArray(body)) return false;
  return (
    Object.prototype.hasOwnProperty.call(body, "instructionsFolder") ||
    Object.prototype.hasOwnProperty.call(body, "instructionsFile")
  );
}

/**
 * @description Check an approval mode about to be stored on an agent
 * @summary The one check used by create, edit and restore. A mode over the ceiling of a
 * remote device answers `403` (decided by the permission presets service); a mode wider
 * than the default preset of the server asks the human approval access service (401
 * without a valid credential or PIN). An unknown mode is left to the service validation,
 * which answers `400`.
 * @param {unknown} mode - the approval mode in the request or version.
 * @param {ApprovalAccessHeaders} [headers] - the request headers.
 * @return {Promise<void>}
 * @throws {HarnessError} `401` or `403` when the mode is refused.
 * @function assertAgentApprovalMode
 * @category Plugins
 */
async function assertAgentApprovalMode(
  mode: unknown,
  headers?: ApprovalAccessHeaders
): Promise<void> {
  if (mode === undefined || mode === null || mode === "") return;
  if (typeof mode !== "string") return;
  const key = mode.trim() as keyof typeof AGENT_APPROVAL_MODE_PRESETS;
  if (!Object.prototype.hasOwnProperty.call(AGENT_APPROVAL_MODE_PRESETS, key)) {
    return;
  }
  const presets = coreService<PermissionPresetServiceLike>(
    PERMISSION_PRESET_SERVICE_KEY
  );
  const preset = AGENT_APPROVAL_MODE_PRESETS[key];
  const visitor = remoteVisitorOf({
    headers: (headers ?? {}) as Record<string | symbol, unknown>,
  });
  presets.assertPresetAllowedForDevice(preset, visitor !== undefined);
  if (presets.widerThanDefault(preset)) {
    await coreService<ApprovalAccessServiceLike>(
      APPROVAL_ACCESS_SERVICE_KEY
    ).verify(headers ?? {});
  }
}

/**
 * @description REST surface of the agent roster, contributed by the agents plugin
 * @summary Mounted at `/agents` by the plugin route registry, which authenticates a
 * configured bearer token and holds a remote device to the one route list. Exposes agent
 * profile CRUD, versioning, publishing, restoring, the test bench and the roster of tools;
 * `GET /agents/settings` and `PUT /agents/settings` are answered by
 * {@link AgentsSettingsController}, registered first, and `/agents/runs*` stays with the
 * core `AgenticRunController`. Every operation delegates to the agent profile service.
 * @class AgentsController
 * @category Plugins
 */
@Controller("agents")
export class AgentsController {
  static readonly description =
    "Agent profiles, versions, publishing, the test bench and the tool roster at /agents.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List every agent profile.
   * @return {Promise<AgentProfileView[]>} the agent profiles.
   * @method list
   */
  @Get()
  list(): Promise<AgentProfileView[]> {
    return agents().list(this.context);
  }

  /**
   * @description Create an agent profile.
   * @param {CreateAgentProfileRequest} body - the create payload.
   * @param {ApprovalAccessHeaders} [headers] - human credential for a wide approval mode.
   * @return {Promise<AgentProfileView>} the created profile.
   * @throws {HarnessError} `401` without the human credential for a wide mode, `403` over a device ceiling, `403` for a limited device sending the instructions folder.
   * @method create
   */
  @Post()
  async create(
    @Body() body: CreateAgentProfileRequest,
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<AgentProfileView> {
    if (sendsInstructionsFolder(body)) assertAgentsComputerOnly(headers);
    await assertAgentApprovalMode(body?.approvalMode, headers);
    return agents().create(body, this.context);
  }

  /**
   * @description List the tools an agent may be given, without the ones of delegation
   * @summary `tools` is a literal segment, so the gateway answers it as itself before
   * `GET /agents/:id` (it is also declared before `:id`). A limited remote device is refused
   * `403`.
   * @param {ApprovalAccessHeaders} [headers] - the request headers.
   * @return {Array<{name: string, description: string}>} the registered tools.
   * @throws {InternalError} `403` for a limited remote device.
   * @method tools
   */
  @Get("tools")
  tools(
    @Headers() headers?: ApprovalAccessHeaders
  ): Array<{ name: string; description: string }> {
    assertAgentsComputerOnly(headers);
    return coreService<ToolRegistryLike>(TOOL_REGISTRY_SERVICE_KEY)
      .list(this.context)
      .filter((tool) => !isAgentDelegationToolName(tool.name))
      .map((tool) => ({ name: tool.name, description: tool.description }));
  }

  /**
   * @description Fetch an agent profile by id, with the model pair as stored.
   * @param {string} id - the agent profile id.
   * @return {Promise<AgentProfileView>} the profile.
   * @method get
   */
  @Get(":id")
  get(@Param("id") id: string): Promise<AgentProfileView> {
    return agents().getStored(id, this.context);
  }

  /**
   * @description Patch an agent profile.
   * @param {string} id - the agent profile id.
   * @param {UpdateAgentProfileRequest} body - the fields to update.
   * @param {ApprovalAccessHeaders} [headers] - human credential for a wide approval mode.
   * @return {Promise<AgentProfileView>} the updated profile.
   * @throws {HarnessError} `401` without the human credential for a wide mode, `403` over a device ceiling, `403` for a limited device sending the instructions folder.
   * @method update
   */
  @Patch(":id")
  async update(
    @Param("id") id: string,
    @Body() body: UpdateAgentProfileRequest,
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<AgentProfileView> {
    if (sendsInstructionsFolder(body)) assertAgentsComputerOnly(headers);
    await assertAgentApprovalMode(body?.approvalMode, headers);
    return agents().update(id, body ?? {}, this.context);
  }

  /**
   * @description Delete an agent profile and its versions.
   * @param {string} id - the agent profile id.
   * @return {Promise<{id: string, removed: boolean}>} the removal receipt.
   * @throws {AgentProfileConflictError} `409` when a team still uses the agent.
   * @method remove
   */
  @Delete(":id")
  async remove(
    @Param("id") id: string
  ): Promise<{ id: string; removed: boolean }> {
    await agents().remove(id, this.context);
    return { id, removed: true };
  }

  /**
   * @description Publish the current profile as a new version.
   * @param {string} id - the agent profile id.
   * @return {Promise<AgentProfileVersionView>} the published version.
   * @method publish
   */
  @Post(":id/publish")
  publish(@Param("id") id: string): Promise<AgentProfileVersionView> {
    return agents().publish(id, this.context);
  }

  /**
   * @description List published versions of an agent profile.
   * @param {string} id - the agent profile id.
   * @return {Promise<AgentProfileVersionView[]>} the published versions.
   * @method versions
   */
  @Get(":id/versions")
  versions(@Param("id") id: string): Promise<AgentProfileVersionView[]> {
    return agents().versionsOf(id, this.context);
  }

  /**
   * @description Fetch a specific published revision of an agent profile.
   * @param {string} id - the agent profile id.
   * @param {string} revision - the revision number (parsed to a number).
   * @return {Promise<AgentProfileVersionView>} the published version.
   * @method version
   */
  @Get(":id/versions/:revision")
  version(
    @Param("id") id: string,
    @Param("revision") revision: string
  ): Promise<AgentProfileVersionView> {
    return agents().getVersion(id, Number(revision), this.context);
  }

  /**
   * @description Restore a published version onto the draft.
   * @param {string} id - the agent profile id.
   * @param {string} revision - the revision number (parsed to a number).
   * @param {ApprovalAccessHeaders} [headers] - human credential when the version carries a wide mode.
   * @return {Promise<AgentProfileView>} the restored draft.
   * @throws {HarnessError} `401` without the human credential for a wide mode, `403` over a device ceiling.
   * @method restore
   */
  @Post(":id/versions/:revision/restore")
  async restore(
    @Param("id") id: string,
    @Param("revision") revision: string,
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<AgentProfileView> {
    const number = Number(revision);
    const version = await agents().getVersion(id, number, this.context);
    await assertAgentApprovalMode(version.snapshot.approvalMode, headers);
    return agents().restore(id, number, this.context);
  }

  /**
   * @description Pause an agent, with a reason or none
   * @param {string} id - the agent profile id.
   * @param {{ reason?: string }} [body] - why the person pauses it; may be empty.
   * @param {ApprovalAccessHeaders} [headers] - the request headers; a limited device is refused.
   * @return {Promise<AgentProfileView>} the paused profile.
   * @throws {HarnessError} `400` for a wrong reason, `403` for a limited device, `404` for an unknown agent.
   * @method pause
   */
  @Post(":id/pause")
  pause(
    @Param("id") id: string,
    @Body() body?: { reason?: string },
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<AgentProfileView> {
    assertAgentsComputerOnly(headers);
    return agents().pause(id, body?.reason, this.context);
  }

  /**
   * @description Resume a paused agent
   * @param {string} id - the agent profile id.
   * @param {ApprovalAccessHeaders} [headers] - the request headers; a limited device is refused.
   * @return {Promise<AgentProfileView>} the profile.
   * @throws {HarnessError} `403` for a limited device, `404` for an unknown agent.
   * @method resume
   */
  @Post(":id/resume")
  resume(
    @Param("id") id: string,
    @Headers() headers?: ApprovalAccessHeaders
  ): Promise<AgentProfileView> {
    assertAgentsComputerOnly(headers);
    return agents().resume(id, this.context);
  }

  /**
   * @description Run the test bench against an agent profile.
   * @param {string} id - the agent profile id.
   * @param {AgentTestBenchRequest} body - the prompt.
   * @return {Promise<AgentTestBenchResult>} the test-bench result.
   * @method test
   */
  @Post(":id/test")
  test(
    @Param("id") id: string,
    @Body() body: AgentTestBenchRequest
  ): Promise<AgentTestBenchResult> {
    return agents().testBench(id, body, {}, this.context);
  }
}
