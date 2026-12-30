import type { SessionEvent } from "../../../../shared/session/models";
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

/**
 * @description Inheritable slice of a parent session history
 * @summary Returns the events up to and including the last `turn/end`, dropping
 * non-inheritable event types so a forked subagent starts from a completed turn.
 * @param {SessionEvent[]} history - the parent session event history.
 * @return {SessionEvent[]} the inheritable completed-turn prefix, or `[]` when
 * no turn has ended.
 * @function completedTurnPrefix
 * @category Subagent
 */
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

/**
 * @description Subagent provider that forks the parent's completed-turn context
 * @summary Seeds the child with the parent's inheritable events up to the last
 * `turn/end`, so the child continues with full conversation context. Advertises
 * the fork capabilities and a continuable context.
 * @class ForkSubagentProvider
 * @category Subagent
 */
export class ForkSubagentProvider implements SubagentProvider {
  readonly name: string;
  readonly context = "fork" as const;
  readonly inheritsParentContext = true;
  readonly continuable = true;
  readonly capabilities = FORK_CAPABILITIES;

  constructor(name: string = FORK_PROVIDER_NAME) {
    this.name = name;
  }

  prepare(context: SubagentPrepareContext): SubagentPrepareResult {
    const seed = completedTurnPrefix(context.parentHistory).map(toSeedEvent);
    return { seed };
  }
}
