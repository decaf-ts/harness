import type { SessionEvent } from "../../session/models";
import type {
  SubagentCapabilities,
  SubagentPrepareContext,
  SubagentPrepareResult,
  SubagentProvider,
  SubagentSeedEvent,
} from "../types";
import { FORK_PROVIDER_NAME } from "../types";

const FORK_CAPABILITIES: SubagentCapabilities = {
  depthLimit: true,
  agentOptions: true,
  agentPreset: false,
  outputSchema: false,
};

const NON_INHERITABLE_PREFIXES = ["subagent/", "session/"];

function isInheritable(event: SessionEvent): boolean {
  if (typeof event.type !== "string" || event.type.length === 0) return false;
  return !NON_INHERITABLE_PREFIXES.some((prefix) =>
    event.type.startsWith(prefix)
  );
}

export function completedTurnPrefix(
  history: readonly SessionEvent[]
): SessionEvent[] {
  let lastEnd = -1;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    if (history[index].type === "turn/end") {
      lastEnd = index;
      break;
    }
  }
  if (lastEnd < 0) return [];
  return history.slice(0, lastEnd + 1).filter(isInheritable);
}

function toSeedEvent(event: SessionEvent): SubagentSeedEvent {
  const payload =
    event.payload && typeof event.payload === "object" && !Array.isArray(event.payload)
      ? (event.payload as Record<string, any>)
      : {};
  return { type: event.type, payload: { ...payload } };
}

export class ForkSubagentProvider implements SubagentProvider {
  readonly name: string;
  readonly context = "fork" as const;
  readonly inheritsParentContext = true;
  readonly capabilities = FORK_CAPABILITIES;

  constructor(name: string = FORK_PROVIDER_NAME) {
    this.name = name;
  }

  prepare(context: SubagentPrepareContext): SubagentPrepareResult {
    const seed = completedTurnPrefix(context.parentHistory).map(toSeedEvent);
    return { seed };
  }
}
