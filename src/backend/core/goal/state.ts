import {
  sessionEventTypes,
  type SessionEvent,
  type SessionEventTypeRegistry,
} from "../../../shared/session/models";
import { GoalError } from "./errors";
import {
  GOAL_CHANGE_EVENT,
  GOAL_CHANGE_VERSION,
  type FoldedGoal,
  type GoalChange,
  type GoalMessageSource,
  type GoalOperation,
  type GoalPhase,
  type GoalProjection,
  type GoalRef,
  type GoalSnapshot,
  type GoalTurnAuthority,
} from "./types";

const SNAPSHOT_OPERATIONS: ReadonlySet<Exclude<GoalOperation, "clear">> =
  new Set(["create", "edit", "pause", "resume", "complete", "block"]);
const PHASES: ReadonlySet<GoalPhase> = new Set([
  "active",
  "paused",
  "blocked",
  "complete",
]);

interface GoalFoldState {
  goal: GoalSnapshot | undefined;
  roundsStarted: number;
  createdAt: number | undefined;
  updatedAt: number | undefined;
  lastRef: GoalRef | undefined;
  seenGoalIds: Set<GoalSnapshot["id"]>;
}

/**
 * Register the durable `goal/change` session event type.
 *
 * The event is log-only: it declares no message role, so `deriveMessages`
 * never replays it as a transcript message.
 */
export function registerGoalEventType(
  registry: SessionEventTypeRegistry = sessionEventTypes
): () => void {
  return registry.register({
    type: GOAL_CHANGE_EVENT,
    description:
      "Whole-value goal lifecycle mutation (snapshot) or clear tombstone",
  });
}

function fail(message: string): never {
  throw new GoalError(message, "GOAL_STATE_CORRUPT");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function positiveInteger(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) {
    fail(`goal change ${field} must be a positive safe integer`);
  }
  return value;
}

function nonNegativeInteger(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    fail(`goal change ${field} must be a non-negative safe integer`);
  }
  return value;
}

function exactlyKeys(
  record: Record<string, unknown>,
  keys: readonly string[],
  message: string
): void {
  const actual = Object.keys(record).sort().join(",");
  const expected = [...keys].sort().join(",");
  if (actual !== expected) {
    fail(`${message} must have exactly ${expected} fields`);
  }
}

function decodeBlockReason(value: unknown): GoalSnapshot["blockedReason"] {
  if (!isRecord(value)) fail("goal change goal.blockedReason must be a record");
  exactlyKeys(
    value,
    ["code", "message"],
    "goal change goal.blockedReason"
  );
  const code = value.code;
  const message = value.message;
  if (typeof code !== "string" || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(code)) {
    fail("goal change goal.blockedReason.code must be lower-kebab-case");
  }
  if (
    typeof message !== "string" ||
    message.trim().length === 0 ||
    message !== message.trim()
  ) {
    fail("goal change goal.blockedReason.message must be non-empty and normalized");
  }
  return { code, message };
}

function decodeSnapshot(value: unknown): GoalSnapshot {
  if (!isRecord(value)) fail("goal change goal must be a record");
  const phase = value.phase;
  if (typeof phase !== "string" || !PHASES.has(phase as GoalPhase)) {
    fail("goal change goal.phase is invalid");
  }
  const typedPhase = phase as GoalPhase;
  const expectedKeys =
    typedPhase === "blocked"
      ? "blockedReason,id,maxGoalRounds,objective,phase,revision"
      : "id,maxGoalRounds,objective,phase,revision";
  exactlyKeys(value, expectedKeys.split(","), "goal change goal");
  const id = value.id;
  const objective = value.objective;
  if (typeof id !== "string" || id.length === 0) {
    fail("goal change goal.id must be a non-empty string");
  }
  if (
    typeof objective !== "string" ||
    objective.trim().length === 0 ||
    objective !== objective.trim()
  ) {
    fail("goal change goal.objective must be non-empty and normalized");
  }
  return {
    id,
    revision: positiveInteger(value.revision, "goal.revision"),
    objective,
    phase: typedPhase,
    maxGoalRounds: positiveInteger(value.maxGoalRounds, "goal.maxGoalRounds"),
    ...(typedPhase === "blocked"
      ? { blockedReason: decodeBlockReason(value.blockedReason) }
      : {}),
  };
}

function decodeRef(value: unknown): GoalRef {
  if (!isRecord(value)) fail("goal clear tombstone must be a record");
  exactlyKeys(value, ["id", "revision"], "goal clear tombstone");
  const id = value.id;
  if (typeof id !== "string" || id.length === 0) {
    fail("goal clear tombstone id must be a non-empty string");
  }
  return { id, revision: positiveInteger(value.revision, "cleared.revision") };
}

/**
 * Decode a value that declares itself as a goal change.
 *
 * Unrelated values return `undefined`; malformed goal changes fail replay
 * loudly with `GOAL_STATE_CORRUPT`.
 */
export function decodeGoalChange(value: unknown): GoalChange | undefined {
  if (!isRecord(value) || value.kind !== "goal/change") return undefined;
  if (value.version !== GOAL_CHANGE_VERSION) {
    fail(`unsupported goal change version ${String(value.version)}`);
  }
  if (value.operation === "clear") {
    exactlyKeys(
      value,
      ["cleared", "clearedAt", "kind", "operation", "version"],
      "goal clear change"
    );
    return {
      kind: "goal/change",
      version: GOAL_CHANGE_VERSION,
      operation: "clear",
      cleared: decodeRef(value.cleared),
      clearedAt: nonNegativeInteger(value.clearedAt, "clearedAt"),
    };
  }
  if (
    typeof value.operation !== "string" ||
    !SNAPSHOT_OPERATIONS.has(
      value.operation as Exclude<GoalOperation, "clear">
    )
  ) {
    fail("goal change operation is invalid");
  }
  exactlyKeys(
    value,
    [
      "createdAt",
      "goal",
      "kind",
      "operation",
      "roundsStarted",
      "updatedAt",
      "version",
    ],
    "goal snapshot change"
  );
  const createdAt = nonNegativeInteger(value.createdAt, "createdAt");
  const updatedAt = nonNegativeInteger(value.updatedAt, "updatedAt");
  if (updatedAt < createdAt) {
    fail("goal change updatedAt cannot precede createdAt");
  }
  return {
    kind: "goal/change",
    version: GOAL_CHANGE_VERSION,
    operation: value.operation as Exclude<GoalOperation, "clear">,
    goal: decodeSnapshot(value.goal),
    roundsStarted: nonNegativeInteger(value.roundsStarted, "roundsStarted"),
    createdAt,
    updatedAt,
  };
}

/** Return the revision identity carried by a snapshot or tombstone. */
export function goalChangeRef(change: GoalChange): GoalRef {
  return change.operation === "clear"
    ? { ...change.cleared }
    : { id: change.goal.id, revision: change.goal.revision };
}

/**
 * Narrow one `user/message` payload to a valid goal-round source.
 *
 * Unrelated sources return `undefined`; a malformed goal source fails replay.
 */
export function goalMessageSource(
  payload: Record<string, any> | undefined
): GoalMessageSource | undefined {
  const source = payload?.source;
  if (!isRecord(source) || source.kind !== "goal") return undefined;
  const goalId = source.goalId;
  const revision = source.revision;
  const round = source.round;
  if (
    typeof goalId !== "string" ||
    goalId.length === 0 ||
    !Number.isSafeInteger(revision) ||
    (revision as number) < 1 ||
    !Number.isSafeInteger(round) ||
    (round as number) < 1
  ) {
    fail("goal message source is invalid");
  }
  return {
    kind: "goal",
    goalId,
    revision: revision as number,
    round: round as number,
  };
}

function recoveryClearFor(
  state: GoalFoldState,
  event: Pick<SessionEvent, "type" | "payload">
): GoalChange | undefined {
  if (event.type !== GOAL_CHANGE_EVENT) return undefined;
  let change: GoalChange | undefined;
  try {
    change = decodeGoalChange(event.payload);
  } catch {
    return undefined;
  }
  const current = state.goal;
  if (
    change?.operation !== "clear" ||
    current === undefined ||
    state.updatedAt === undefined ||
    change.cleared.id !== current.id ||
    change.cleared.revision !== current.revision + 1 ||
    change.clearedAt < state.updatedAt
  ) {
    return undefined;
  }
  return change;
}

function applyRecoveryClear(state: GoalFoldState, change: GoalChange): void {
  if (change.operation !== "clear") return;
  state.goal = undefined;
  state.roundsStarted = 0;
  state.createdAt = undefined;
  state.updatedAt = undefined;
  state.lastRef = { ...change.cleared };
}

function requireNextRevision(
  current: GoalSnapshot,
  next: GoalRef,
  operation: GoalOperation
): void {
  if (next.id !== current.id || next.revision !== current.revision + 1) {
    fail(`goal ${operation} must advance the current goal by one revision`);
  }
}

function requireSameDefinition(
  current: GoalSnapshot,
  next: GoalSnapshot,
  operation: GoalOperation
): void {
  if (
    next.objective !== current.objective ||
    next.maxGoalRounds !== current.maxGoalRounds
  ) {
    fail(`goal ${operation} cannot change objective or maxGoalRounds`);
  }
}

function validateSnapshotTransition(
  state: GoalFoldState,
  change: Extract<GoalChange, { operation: Exclude<GoalOperation, "clear"> }>,
  current: GoalSnapshot
): void {
  const next = change.goal;
  requireNextRevision(current, next, change.operation);
  if (state.updatedAt === undefined) {
    fail("current goal fold lacks updatedAt");
  }
  if (
    change.createdAt !== state.createdAt ||
    change.updatedAt < state.updatedAt ||
    change.roundsStarted !== state.roundsStarted
  ) {
    fail(
      `goal ${change.operation} does not preserve the current counters and timestamps`
    );
  }
  switch (change.operation) {
    case "edit":
      if (
        next.phase !== current.phase ||
        JSON.stringify(next.blockedReason) !==
          JSON.stringify(current.blockedReason)
      ) {
        fail("goal edit cannot change phase or blocked reason");
      }
      break;
    case "pause":
      requireSameDefinition(current, next, change.operation);
      if (current.phase !== "active" || next.phase !== "paused") {
        fail("goal pause has an invalid phase transition");
      }
      break;
    case "resume": {
      requireSameDefinition(current, next, change.operation);
      const resumable: ReadonlySet<GoalPhase> = new Set([
        "active",
        "paused",
        "blocked",
      ]);
      if (
        !resumable.has(current.phase) ||
        next.phase !== "active" ||
        state.roundsStarted >= next.maxGoalRounds
      ) {
        fail(
          "goal resume has an invalid phase transition or exhausted round budget"
        );
      }
      break;
    }
    case "complete":
      requireSameDefinition(current, next, change.operation);
      if (current.phase === "complete" || next.phase !== "complete") {
        fail("goal complete has an invalid phase transition");
      }
      break;
    case "block":
      requireSameDefinition(current, next, change.operation);
      if (current.phase !== "active" || next.phase !== "blocked") {
        fail("goal block has an invalid phase transition");
      }
      break;
    case "create":
      fail("goal create cannot be validated as a current-goal transition");
  }
}

function applyGoalChange(state: GoalFoldState, change: GoalChange): void {
  const ref = goalChangeRef(change);
  if (change.operation === "clear") {
    const current = state.goal;
    if (current === undefined) fail("goal clear requires a current goal");
    requireNextRevision(current, change.cleared, change.operation);
    if (state.updatedAt === undefined) {
      fail("current goal fold lacks updatedAt");
    }
    if (change.clearedAt < state.updatedAt) {
      fail("goal clear timestamp cannot precede the current goal update");
    }
    state.goal = undefined;
    state.roundsStarted = 0;
    state.createdAt = undefined;
    state.updatedAt = undefined;
    state.lastRef = ref;
    return;
  }
  if (change.operation === "create") {
    if (
      change.goal.revision !== 1 ||
      change.goal.phase !== "active" ||
      change.roundsStarted !== 0 ||
      (state.goal !== undefined && state.goal.phase !== "complete") ||
      state.seenGoalIds.has(change.goal.id)
    ) {
      fail("goal create requires a fresh active revision-one goal with zero rounds");
    }
    state.seenGoalIds.add(change.goal.id);
  } else {
    const current = state.goal;
    if (current === undefined) {
      fail(`goal ${change.operation} requires a current goal`);
    }
    validateSnapshotTransition(state, change, current);
  }
  state.goal = change.goal;
  state.roundsStarted = change.roundsStarted;
  state.createdAt = change.createdAt;
  state.updatedAt = change.updatedAt;
  state.lastRef = ref;
}

/** Apply one durable session event to the strict goal fold. */
export function applyGoalEvent(
  state: GoalFoldState,
  event: Pick<SessionEvent, "type" | "payload">
): void {
  if (event.type === GOAL_CHANGE_EVENT) {
    const change = decodeGoalChange(event.payload);
    if (change === undefined) {
      fail(`goal change has an invalid kind`);
    }
    applyGoalChange(state, change);
    return;
  }
  if (event.type === "user/message") {
    const source = goalMessageSource(event.payload);
    if (source === undefined) return;
    const current = state.goal;
    // A round message written after its goal was cleared is not a goal: the
    // transcript keeps it, and replay stays at the cleared (no-goal) state.
    if (current === undefined) return;
    if (
      current.phase !== "active" ||
      source.goalId !== current.id ||
      source.revision !== current.revision ||
      source.round !== state.roundsStarted + 1 ||
      source.round > current.maxGoalRounds
    ) {
      fail(
        `goal round is not the next admitted round of the active goal`
      );
    }
    state.roundsStarted = source.round;
  }
}

function emptyGoalFoldState(): GoalFoldState {
  return {
    goal: undefined,
    roundsStarted: 0,
    createdAt: undefined,
    updatedAt: undefined,
    lastRef: undefined,
    seenGoalIds: new Set(),
  };
}

/**
 * Fold a session log into the durable goal state.
 *
 * Positive rounds advance only on admitted goal-sourced `user/message` events.
 *
 * @param {Object[]} events - durable events in order.
 * @return {Object} the folded goal state.
 */
export function foldGoal(
  events: readonly Pick<SessionEvent, "type" | "payload">[]
): FoldedGoal {
  const state = emptyGoalFoldState();
  let corruption: unknown;
  for (const event of events) {
    if (corruption !== undefined) {
      const change = recoveryClearFor(state, event);
      if (change !== undefined) {
        applyRecoveryClear(state, change);
        corruption = undefined;
      }
      continue;
    }
    try {
      applyGoalEvent(state, event);
    } catch (error: unknown) {
      corruption = error;
    }
  }
  if (corruption !== undefined) throw corruption;
  return {
    ...(state.goal === undefined ? {} : { goal: { ...state.goal } }),
    roundsStarted: state.roundsStarted,
    ...(state.createdAt === undefined ? {} : { createdAt: state.createdAt }),
    ...(state.updatedAt === undefined ? {} : { updatedAt: state.updatedAt }),
    ...(state.lastRef === undefined ? {} : { lastRef: { ...state.lastRef } }),
  };
}

/**
 * Return the last valid goal projection before the first corrupt event.
 *
 * A clear tombstone matching this state is the recovery marker `/goal clear`
 * appends to make a corrupt log usable again without deleting any event.
 *
 * @param {Object[]} events - durable events in order.
 * @return {Object|undefined} the last valid projection, or undefined when no goal was current.
 */
export function lastValidGoalState(
  events: readonly Pick<SessionEvent, "type" | "payload">[]
): GoalProjection | undefined {
  const state = emptyGoalFoldState();
  let last: GoalProjection | undefined;
  for (const event of events) {
    try {
      applyGoalEvent(state, event);
    } catch {
      break;
    }
    if (state.goal && state.createdAt !== undefined && state.updatedAt !== undefined) {
      last = {
        goal: { ...state.goal },
        roundsStarted: state.roundsStarted,
        createdAt: state.createdAt,
        updatedAt: state.updatedAt,
      };
    } else {
      last = undefined;
    }
  }
  return last;
}

/**
 * Resolve the authority proven by the open turn that invoked a goal tool.
 *
 * The latest `turn/start` bounds the current turn. Its first `user/message`
 * decides authority: a goal-round source grants continuation authority, while
 * any other source (or none) is a direct human turn.
 *
 * @param {Object[]} events - durable events in order.
 * @return {Object|undefined} the turn authority, or undefined when no turn is open.
 */
export function resolveTurnAuthority(
  events: readonly Pick<SessionEvent, "type" | "payload">[]
): GoalTurnAuthority | undefined {
  let start = -1;
  for (let index = 0; index < events.length; index += 1) {
    if (events[index].type === "turn/start") start = index;
  }
  if (start < 0) return undefined;
  for (let index = start + 1; index < events.length; index += 1) {
    const event = events[index];
    if (event.type !== "user/message") continue;
    const source = goalMessageSource(event.payload);
    return source === undefined
      ? { kind: "direct-human" }
      : { kind: "goal-round", source };
  }
  return undefined;
}
