/**
 * @description Minimal durable-event shape used to derive session involvement
 * @summary Structural subset of `HarnessSessionEvent` so the projection stays
 * importable from a unit test without the Angular REST client.
 * @interface InvolvementEvent
 * @category Client
 */
export interface InvolvementEvent {
  /** Durable event type (for example `tool/call` or `workflow/started`). */
  readonly type: string;
  /** Event payload; read structurally for tool names and involvement flags. */
  readonly payload?: Record<string, any>;
}

/**
 * @description Extra signals that can mark a session as graph-involved
 * @summary `graphInvolved` is the forward-compatible backend signal owned by
 * the BE-domain child; when it is present it wins. `rootTaskId` marks a session
 * opened in the context of a specific task subtree.
 * @interface SessionInvolvementSignals
 * @category Client
 */
export interface SessionInvolvementSignals {
  /** Explicit backend involvement override; `null` or `undefined` defers to the log. */
  readonly graphInvolved?: boolean | null;
  /** Task-subtree root the session was opened under, when any. */
  readonly rootTaskId?: string | null;
}

/**
 * @description Derived graph/workflow involvement for a chat session
 * @summary `involved` is the single gate the shell and inspector use to decide
 * whether to render the graph/workflow surfaces. A normal conversation that
 * only used ordinary tools stays uninvolved and shows none of them.
 * @interface SessionInvolvement
 * @category Client
 */
export interface SessionInvolvement {
  /** Whether any graph, workflow, or team surface should be shown. */
  readonly involved: boolean;
  /** Whether workflow lifecycle events or tools were detected. */
  readonly workflows: boolean;
  /** Whether agent-team lifecycle events or tools were detected. */
  readonly teams: boolean;
  /** Sorted reason codes explaining why the session is involved. */
  readonly reasons: ReadonlyArray<string>;
}

const WORKFLOW_TOOL_PATTERN = /^(?:workflow|pstack|run_workflow)/i;
const TEAM_TOOL_PATTERN = /^(?:team|subagent)/i;
const WORKFLOW_EVENT_PATTERN = /^workflow\//;
const TEAM_EVENT_PATTERN = /^team\//;

function asRecord(value: unknown): Record<string, any> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, any>)
    : undefined;
}

function toolNameOf(payload: Record<string, any> | undefined): string | undefined {
  const call = asRecord(payload?.["call"]);
  if (call && typeof call["name"] === "string" && call["name"].length > 0) {
    return call["name"];
  }
  const result = asRecord(payload?.["result"]);
  if (result && typeof result["name"] === "string" && result["name"].length > 0) {
    return result["name"];
  }
  return undefined;
}

function explicitSignalOf(
  event: InvolvementEvent,
  payload: Record<string, any> | undefined,
): boolean | undefined {
  if (event.type === "session/involvement" || event.type === "session/context") {
    const value =
      payload?.["involved"] ??
      payload?.["graphInvolved"] ??
      payload?.["involvesWorkflows"];
    if (typeof value === "boolean") return value;
  }
  return undefined;
}

/**
 * @description Derive whether a session involves workflows or agent teams
 * @summary Scans the durable session log for workflow/team lifecycle events,
 * workflow/team tool calls, and any explicit backend involvement flag, then
 * folds in the optional `rootTaskId` context. Pure and side-effect free so the
 * client can gate the graph/inspector/workflow surfaces from the same data the
 * transcript renders.
 * @param {InvolvementEvent[]} events - durable session events.
 * @param {SessionInvolvementSignals} [signals] - extra context signals.
 * @return {SessionInvolvement} the involvement decision and its reasons.
 * @function projectSessionInvolvement
 * @category Client
 */
export function projectSessionInvolvement(
  events: readonly InvolvementEvent[],
  signals: SessionInvolvementSignals = {},
): SessionInvolvement {
  let workflows = false;
  let teams = false;
  let explicit: boolean | undefined;
  const reasons = new Set<string>();

  for (const event of events) {
    const payload = asRecord(event.payload) ?? {};
    const signal = explicitSignalOf(event, payload);
    if (signal !== undefined) explicit = signal;

    if (WORKFLOW_EVENT_PATTERN.test(event.type)) {
      workflows = true;
      reasons.add(event.type);
    }
    if (TEAM_EVENT_PATTERN.test(event.type)) {
      teams = true;
      reasons.add(event.type);
    }

    if (event.type === "tool/call" || event.type === "tool/result") {
      const name = toolNameOf(payload);
      if (!name) continue;
      if (WORKFLOW_TOOL_PATTERN.test(name)) {
        workflows = true;
        reasons.add(`tool:${name}`);
      } else if (TEAM_TOOL_PATTERN.test(name)) {
        teams = true;
        reasons.add(`tool:${name}`);
      }
    }
  }

  if (signals.rootTaskId) {
    reasons.add("rootTaskId");
  }

  const involved =
    explicit === true ||
    workflows ||
    teams ||
    (explicit === undefined && Boolean(signals.rootTaskId));

  return {
    involved,
    workflows,
    teams,
    reasons: [...reasons].sort(),
  };
}
