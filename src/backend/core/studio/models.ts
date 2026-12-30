import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import type { AgentProfileSnapshot } from "../../../shared/agents";
export { AgentProfile } from "../../../shared/agents";

/**
 * @description Immutable published snapshot of an agent profile.
 * @summary Created by {@link AgentProfileService.publish}; `id` is
 * `${agentProfileId}:v${revision}` and `snapshot` is the frozen profile.
 * @class AgentProfileVersion
 * @extends Model
 * @category Studio
 * @memberOf module:harness/core/studio
 */
@table("harness_agent_profile_versions")
@model()
export class AgentProfileVersion extends Model {
  constructor(data?: ModelArg<AgentProfileVersion>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column("agent_profile_id")
  agentProfileId!: string;

  @required()
  @column("revision")
  revision!: number;

  @required()
  @column("content_hash")
  contentHash!: string;

  @required()
  @column("snapshot")
  snapshot!: AgentProfileSnapshot;

  @column("created_at")
  createdAt!: number;
}
