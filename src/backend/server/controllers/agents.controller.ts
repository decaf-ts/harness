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
  UseGuards,
} from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import {
  APPROVAL_ACCESS_SERVICE_KEY,
  remoteVisitorOf,
  type ApprovalAccessHeaders,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { HarnessError } from "../../../shared/errors";
import { AgentProfileService } from "../../core/studio/AgentProfileService";
import type {
  AgentTestBenchRequest,
  CreateAgentProfileRequest,
  UpdateAgentProfileRequest,
} from "../../core/studio/types";
import {
  DEVICE_MAX_RANK,
  type PermissionPresetService,
} from "../../core/interaction/PermissionPresetService";
import {
  PERMISSION_MODE_PRESETS,
  type PermissionMode,
} from "../../core/interaction/types";
import type { ApprovalAccessService } from "../auth/approval-access";
import { RemoteMethodGuard } from "../auth/remote-method.guard";

function agents(): AgentProfileService {
  return Service.get<AgentProfileService>("harness-agent-profiles");
}

/**
 * @description Width of one permission preset
 * @summary Mirrors the private rank order of `PermissionPresetService`: a higher
 * number allows more without asking.
 * @param {object} spec - the preset spec.
 * @return {number} the rank of the preset.
 * @function presetRank
 * @category Server
 */
function presetRank(spec: { sandbox?: string; allow?: string }): number {
  if (spec.sandbox === "read-only") return 0;
  if (spec.sandbox === "danger-full-access") return 4;
  return spec.allow === "all" ? 3 : spec.allow === "edits" ? 2 : 1;
}

/**
 * @description Check an approval mode about to be stored on an agent
 * @summary The one check used by create, edit and restore. A mode over the
 * ceiling of a remote device answers `403`; a mode wider than the default
 * preset of the server asks `ApprovalAccessService.verify` (401 without a
 * valid human credential or PIN). An unknown mode is left to the service
 * validation, which answers `400`.
 * @param {unknown} mode - the approval mode in the request or version.
 * @param {ApprovalAccessHeaders} [headers] - the request headers.
 * @return {Promise<void>}
 * @throws {HarnessError} `401` or `403` when the mode is refused.
 * @function assertAgentApprovalMode
 * @category Server
 */
async function assertAgentApprovalMode(
  mode: unknown,
  headers?: ApprovalAccessHeaders
): Promise<void> {
  if (mode === undefined || mode === null || mode === "") return;
  if (typeof mode !== "string") return;
  const key = mode.trim() as PermissionMode;
  if (!Object.prototype.hasOwnProperty.call(PERMISSION_MODE_PRESETS, key)) {
    return;
  }
  const presets = Service.get<PermissionPresetService>("harness-permissions");
  const requested = presets.resolve(PERMISSION_MODE_PRESETS[key]);
  const rank = presetRank(requested);
  const visitor = remoteVisitorOf({
    headers: (headers ?? {}) as Record<string | symbol, unknown>,
  });
  if (visitor && rank > DEVICE_MAX_RANK) {
    throw new HarnessError(
      `A device cannot store the "${key}" approval mode; the most a device may use is auto`,
      "ApprovalModeForbiddenError",
      403
    );
  }
  const defaultPreset = presets.defaultPreset;
  if (rank > presetRank(presets.resolve(defaultPreset))) {
    await Service.get<ApprovalAccessService>(APPROVAL_ACCESS_SERVICE_KEY).verify(
      headers ?? {}
    );
  }
}

/**
 * @description REST surface for the Agent Studio.
 * @summary Mounted at `/agents` behind {@link RemoteMethodGuard}. Exposes
 * agent-profile CRUD, versioning, publishing, restoring and the test bench,
 * delegating every operation to the {@link AgentProfileService}. Reads show the
 * provider and model pair as stored; create, edit and restore check an approval
 * mode wider than the default of the server.
 * @class AgentController
 * @category Server
 */
@Controller("agents")
@UseGuards(RemoteMethodGuard)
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
   * @param {ApprovalAccessHeaders} [headers] - human credential for a wide approval mode.
   * @return {Promise<AgentProfileView>} the created profile.
   * @throws {HarnessError} `401` without the human credential for a wide mode, `403` over a device ceiling.
   * @method
   * @memberOf AgentController
   */
  @Post()
  async create(
    @Body() body: CreateAgentProfileRequest,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    await assertAgentApprovalMode(body?.approvalMode, headers);
    return agents().create(body, this.context);
  }

  /**
   * @description Fetch an agent profile by id, with the model pair as stored.
   * @param {string} id - the agent profile id.
   * @return {Promise<AgentProfileView>} the profile.
   * @method
   * @memberOf AgentController
   */
  @Get(":id")
  get(@Param("id") id: string) {
    return agents().getStored(id, this.context);
  }

  /**
   * @description Patch an agent profile.
   * @param {string} id - the agent profile id.
   * @param {UpdateAgentProfileRequest} body - the fields to update.
   * @param {ApprovalAccessHeaders} [headers] - human credential for a wide approval mode.
   * @return {Promise<AgentProfileView>} the updated profile.
   * @throws {HarnessError} `401` without the human credential for a wide mode, `403` over a device ceiling.
   * @method
   * @memberOf AgentController
   */
  @Patch(":id")
  async update(
    @Param("id") id: string,
    @Body() body: UpdateAgentProfileRequest,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    await assertAgentApprovalMode(body?.approvalMode, headers);
    return agents().update(id, body ?? {}, this.context);
  }

  /**
   * @description Delete an agent profile and its versions.
   * @param {string} id - the agent profile id.
   * @return {Promise<{id: string, removed: boolean}>} the removal receipt.
   * @throws {AgentProfileConflictError} `409` when a team still uses the agent.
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
   * @description Restore a published version onto the draft.
   * @param {string} id - the agent profile id.
   * @param {string} revision - the revision number (parsed to a number).
   * @param {ApprovalAccessHeaders} [headers] - human credential when the version carries a wide mode.
   * @return {Promise<AgentProfileView>} the restored draft.
   * @throws {HarnessError} `401` without the human credential for a wide mode, `403` over a device ceiling.
   * @method
   * @memberOf AgentController
   */
  @Post(":id/versions/:revision/restore")
  async restore(
    @Param("id") id: string,
    @Param("revision") revision: string,
    @Headers() headers?: ApprovalAccessHeaders
  ) {
    const number = Number(revision);
    const version = await agents().getVersion(id, number, this.context);
    await assertAgentApprovalMode(version.snapshot.approvalMode, headers);
    return agents().restore(id, number, this.context);
  }

  /**
   * @description Run the test bench against an agent profile.
   * @param {string} id - the agent profile id.
   * @param {AgentTestBenchRequest} body - the prompt.
   * @return {Promise<AgentTestBenchResult>} the test-bench result.
   * @method
   * @memberOf AgentController
   */
  @Post(":id/test")
  test(@Param("id") id: string, @Body() body: AgentTestBenchRequest) {
    return agents().testBench(id, body, {}, this.context);
  }
}
