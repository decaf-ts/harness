import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  list,
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";

/**
 * @description Immutable snapshot of a publishable agent profile.
 * @summary Captured on publish and stored on an {@link AgentProfileVersion};
 * it records the runtime-relevant fields without the row's bookkeeping columns.
 * @interface AgentProfileSnapshot
 * @category Studio
 * @memberOf module:harness/core/studio
 */
export interface AgentProfileSnapshot {
  name: string;
  description?: string;
  persona: string;
  provider?: string;
  model: string;
  cheapModel?: string;
  fallbackModel?: string;
  tools: string[];
  memory?: string;
  handoff?: string;
  settings?: Record<string, any>;
}

/**
 * @description Persisted, editable agent profile.
 * @summary Holds the persona, the primary/cheap/fallback model selection, the
 * enabled tools, and optional memory/handoff prompts. Publishing validates the
 * profile, snapshots it into an {@link AgentProfileVersion}, and records
 * `publishedRevision`/`contentHash`.
 * @class AgentProfile
 * @extends Model
 * @category Studio
 * @memberOf module:harness/core/studio
 */
@table("harness_agent_profiles")
@model()
export class AgentProfile extends Model {
  constructor(data?: ModelArg<AgentProfile>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  name!: string;

  @column()
  description?: string;

  @column()
  persona!: string;

  @column()
  provider?: string;

  @column()
  model!: string;

  @column("cheap_model")
  cheapModel?: string;

  @column("fallback_model")
  fallbackModel?: string;

  @list(() => String)
  @column("tools")
  tools!: string[];

  @column("memory")
  memory?: string;

  @column("handoff")
  handoff?: string;

  @column("settings")
  settings?: Record<string, any>;

  @required()
  @column("revision")
  revision!: number;

  @column("published_revision")
  publishedRevision?: number;

  @column("content_hash")
  contentHash?: string;

  @column("created_at")
  createdAt!: number;

  @column("updated_at")
  updatedAt!: number;

  @column("published_at")
  publishedAt?: number;
}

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
