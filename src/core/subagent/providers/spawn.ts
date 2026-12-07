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

export class SpawnSubagentProvider implements SubagentProvider {
  readonly name: string;
  readonly context = "spawn" as const;
  readonly inheritsParentContext = false;
  readonly capabilities = SPAWN_CAPABILITIES;

  constructor(name: string = SPAWN_PROVIDER_NAME) {
    this.name = name;
  }

  prepare(): SubagentPrepareResult {
    return { seed: [] };
  }
}
