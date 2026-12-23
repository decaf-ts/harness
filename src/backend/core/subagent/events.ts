import { sessionEventTypes } from "../../../shared/session/models";

export const SUBAGENT_CHILD_EVENT_TYPE = "subagent/child";
export const SUBAGENT_DESCRIPTOR_EVENT_TYPE = "subagent/descriptor";
export const SUBAGENT_END_EVENT_TYPE = "subagent/end";
export const SUBAGENT_CANCELLED_EVENT_TYPE = "subagent/cancelled";

export interface SubagentEventTypeRegistry {
  register(definition: { type: string; description?: string }): () => void;
}

export function registerSubagentEventTypes(
  registry: SubagentEventTypeRegistry = sessionEventTypes
): () => void {
  const disposers = [
    registry.register({
      type: SUBAGENT_CHILD_EVENT_TYPE,
      description:
        "A durable parent record naming one spawned or forked child session",
    }),
    registry.register({
      type: SUBAGENT_DESCRIPTOR_EVENT_TYPE,
      description:
        "The durable identity and delegation depth of a subagent child session",
    }),
    registry.register({
      type: SUBAGENT_END_EVENT_TYPE,
      description: "A subagent child turn settled",
    }),
    registry.register({
      type: SUBAGENT_CANCELLED_EVENT_TYPE,
      description: "A subagent child was cancelled through the control surface",
    }),
  ];
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    for (const dispose of disposers) dispose();
  };
}
