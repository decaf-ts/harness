import type {
  SubagentCapabilities,
  SubagentPrepareResult,
  SubagentProvider,
} from "../types";
import { SPAWN_PROVIDER_NAME } from "../types";

const SPAWN_CAPABILITIES: SubagentCapabilities = {
  depthLimit: true,
  agentOptions: true,
  agentPreset: false,
  outputSchema: false,
};

/**
 * @description Subagent provider that starts a child with a fresh context
 * @summary Seeds nothing from the parent; the child runs as an independent
 * agent that can still be continued. Advertises the spawn capabilities.
 * @class SpawnSubagentProvider
 * @category Subagent
 */
export class SpawnSubagentProvider implements SubagentProvider {
  readonly name: string;
  readonly context = "spawn" as const;
  readonly inheritsParentContext = false;
  readonly continuable = true;
  readonly capabilities = SPAWN_CAPABILITIES;

  constructor(name: string = SPAWN_PROVIDER_NAME) {
    this.name = name;
  }

  prepare(): SubagentPrepareResult {
    return { seed: [] };
  }
}
