import { randomHex } from "./random.js";
import {
  OPEN_SKY_LONG_PAUSE_MESSAGE,
  OPEN_SKY_MAX_ROUNDS,
  OPEN_SKY_MAX_STEPS,
  repeatSignature,
  repeats as planRepeats,
  upToNextLook,
  validateModelSteps,
  validateSteps,
  type OpenSkyStep,
} from "./actions.js";

/**
 * @description Maximum repetitions allowed for a repeated plan.
 * @constant
 * @type {number}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_MOST_REPEATS = 5;
/**
 * @description Maximum identical click or tab-move plans allowed in a row.
 * @constant
 * @type {number}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_MOST_IN_A_ROW = 12;

/**
 * @description Message shown when repeated plans stop the session loop.
 * @constant
 * @type {string}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_UNSURE_MESSAGE =
  "Opensky did the first part, but can’t tell if it’s finished. Check the screen, then ask for the next step.";

/**
 * @description Detects a `type` followed by a tab/down/right key press.
 * @summary Treats this two-step typing pattern as a move-on plan eligible for
 * the stricter in-a-row repeat limit.
 * @param {OpenSkyStep[]} steps - planned steps.
 * @returns {boolean} `true` for the type-then-key pattern.
 * @function movesOn
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function movesOn(steps: OpenSkyStep[]): boolean {
  const [step, key, ...more] = steps;
  return (
    step?.action === "type" &&
    key?.action === "press" &&
    /^(?:tab|down|right)$/.test(key.text ?? "") &&
    more.length === 0
  );
}

/**
 * @description Checks whether a step leaves observable traces.
 * @param {{action: string}} step - step to classify.
 * @returns {boolean} `true` for click actions and `type`.
 * @function leavesTraces
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function leavesTraces(step: { action: string }): boolean {
  return /click|^type$/.test(step.action);
}

/**
 * @description Detects a desktop tool call serialized as assistant text.
 * @summary Returns `true` when the trimmed content is a single-key JSON or
 * `<tool_call>` payload whose `steps` array validates.
 * @param {string} content - assistant text content.
 * @returns {boolean} `true` when the content is desktop call text.
 * @function desktopAsText
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function desktopAsText(content: string): boolean {
  const text = content.trim();
  if (!text.startsWith("{") && !text.startsWith("<tool_call>")) return false;
  try {
    const plan = JSON.parse(
      text
        .replace(/^<tool_call>/, "")
        .replace(/}}?\s*<\/tool_call>$/, "}")
    ) as { steps?: unknown };
    if (Object.keys(plan).length !== 1) return false;
    validateSteps(plan.steps);
    return true;
  } catch {
    return false;
  }
}

/**
 * @description Validated plan produced for a session round.
 * @interface OpenSkyRoundPlan
 * @property {number} round - current round number.
 * @property {OpenSkyStep[]} steps - validated steps up to the next look.
 * @property {boolean} truncated - true when steps after the next look were
 * withheld.
 * @property {string} [note] - note explaining truncation.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface OpenSkyRoundPlan {
  round: number;
  steps: OpenSkyStep[];
  truncated: boolean;
  note?: string;
}

/**
 * @description Decision returned by {@link OpenSkySessionLoop.recordPlan}.
 * @interface OpenSkyLoopDecision
 * @property {"run"|"correct"|"stop"} action - action to take for the plan.
 * @property {string} [reason] - reason when stopping.
 * @property {string} [correction] - corrective guidance when applicable.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface OpenSkyLoopDecision {
  action: "run" | "correct" | "stop";
  reason?: string;
  correction?: string;
}

/**
 * @description Per-session loop guard for desktop planning.
 * @summary Caps rounds at 20 by default, allows one corrective retry after an
 * unusable reply, detects repeatedly identical plans and stops when the screen
 * outcome cannot be confirmed.
 * @class OpenSkySessionLoop
 * @example
 * import { OpenSkySessionLoop } from "@decaf-ts/harness-opensky";
 *
 * const loop = new OpenSkySessionLoop();
 * loop.beginRequest();
 * loop.beginRound();
 * const decision = loop.recordPlan([]);
 * @category OpenSky
 */
export class OpenSkySessionLoop {
  readonly maxRounds: number;
  readonly maxSteps: number;
  rounds = 0;
  correctiveRound: number | undefined;
  private past: OpenSkyStep[][] = [];
  private active = false;
  stopped = false;

  constructor(options: { maxRounds?: number; maxSteps?: number } = {}) {
    this.maxRounds = options.maxRounds ?? OPEN_SKY_MAX_ROUNDS;
    this.maxSteps = options.maxSteps ?? OPEN_SKY_MAX_STEPS;
  }

  /**
   * @description Whether the loop has reached its round limit.
   * @returns {boolean} `true` when all rounds have been used.
   */
  get exhausted(): boolean {
    return this.rounds >= this.maxRounds;
  }

  /**
   * @description Resets all loop state for a new request.
   * @returns {void}
   */
  beginRequest(): void {
    this.rounds = 0;
    this.correctiveRound = undefined;
    this.past = [];
    this.stopped = false;
    this.active = false;
  }

  /**
   * @description Marks the start of a desktop call if no call is active.
   * @returns {boolean} `true` when entered, `false` when a call is already
   * active.
   */
  enterCall(): boolean {
    if (this.active) return false;
    this.active = true;
    return true;
  }

  /**
   * @description Marks the active desktop call as finished.
   * @returns {void}
   */
  leaveCall(): void {
    this.active = false;
  }

  /**
   * @description Starts a new planning round.
   * @returns {number} the new round number.
   * @throws {Error} with the long-pause message when the loop is exhausted.
   */
  beginRound(): number {
    if (this.exhausted) {
      this.stopped = true;
      throw new Error(OPEN_SKY_LONG_PAUSE_MESSAGE);
    }
    this.rounds += 1;
    return this.rounds;
  }

  /**
   * @description Whether the current round is the allowed corrective round.
   * @returns {boolean} `true` on the corrective round.
   */
  get isCorrectionRound(): boolean {
    return this.correctiveRound !== undefined && this.rounds === this.correctiveRound;
  }

  // One correction for each reply that can't be used, never two in a row.
  /**
   * @description Allows one corrective retry after an unusable reply.
   * @param {object} error - validation error.
   * @param {string} error.message - error message.
   * @param {string} [error.hint] - optional guidance hint.
   * @returns {string|null} correction message, or `null` when this is already
   * the corrective round.
   */
  allowCorrection(error: { message: string; hint?: string }): string | null {
    if (this.isCorrectionRound) return null;
    this.correctiveRound = this.rounds + 1;
    const size = `1 to ${this.maxSteps} steps`;
    const reason = error.hint
      ? ` ${error.message.replace(/\.$/, "")}. ${error.hint}`
      : "";
    return (
      `Nothing ran in your last call.${reason} Do not repeat earlier actions. ` +
      `Send a steps array with ${size} in the next desktop call, or answer in text if no action is needed.`
    );
  }

  /**
   * @description Validates a raw plan and truncates at the next look.
   * @param {unknown} raw - raw steps payload.
   * @returns {object} validated round plan with a `run` decision.
   * @throws {Error} when the steps are invalid.
   */
  validatePlan(raw: unknown): OpenSkyRoundPlan & { decision: OpenSkyLoopDecision } {
    const steps = validateModelSteps(raw);
    const limited = upToNextLook(steps);
    return {
      round: this.rounds,
      steps: limited.steps,
      truncated: limited.steps.length !== steps.length,
      ...(limited.note ? { note: limited.note } : {}),
      decision: { action: "run" },
    };
  }

  // Records a plan and refuses loops that keep repeating the same input.
  /**
   * @description Records a plan and detects repeated loops.
   * @summary Stops when the same plan repeats beyond the general or in-a-row
   * limits; otherwise remembers plans that leave traces.
   * @param {OpenSkyStep[]} steps - validated steps.
   * @returns {OpenSkyLoopDecision} `run` or `stop` with reason.
   */
  recordPlan(steps: OpenSkyStep[]): OpenSkyLoopDecision {
    const known = this.past.filter((before) => planRepeats(before, steps)).length;
    const inARow =
      (movesOn(steps) ||
        (steps.length === 1 && steps[0].action.includes("click"))) &&
      this.past.slice(-known).every((before) => planRepeats(before, steps));
    if (known >= (inARow ? OPEN_SKY_MOST_IN_A_ROW : OPEN_SKY_MOST_REPEATS)) {
      this.stopped = true;
      return { action: "stop", reason: OPEN_SKY_UNSURE_MESSAGE };
    }
    if (steps.some(leavesTraces)) this.past.push(steps);
    return { action: "run" };
  }

  /**
   * @description Clears the recorded plan history.
   * @returns {void}
   */
  resetHistory(): void {
    this.past = [];
  }
}

/**
 * @description Binding fields attached to a stored screen observation.
 * @interface ObservationBinding
 * @property {string} [target] - target identifier.
 * @property {number} [rev] - target revision.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface ObservationBinding {
  target?: string;
  rev?: number;
  [key: string]: unknown;
}

/**
 * @description Stored observation with its one-use token.
 * @template T The observation payload type.
 * @interface ObservationRecord
 * @property {string} token - one-use token string.
 * @property {T} payload - stored observation payload.
 * @property {ObservationBinding} binding - bound target and revision.
 * @property {number} createdAt - creation timestamp.
 * @property {boolean} consumed - true once consumed.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface ObservationRecord<T = unknown> {
  token: string;
  payload: T;
  binding: ObservationBinding;
  createdAt: number;
  consumed: boolean;
}

/**
 * @description Injectable options for {@link OpenSkyObservationStore}.
 * @interface ObservationStoreOptions
 * @property {number} [ttlMs=120000] - record lifetime in milliseconds.
 * @property {function(): number} [now] - clock function.
 * @property {function(): string} [tokenFactory] - token generator.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface ObservationStoreOptions {
  ttlMs?: number;
  now?: () => number;
  tokenFactory?: () => string;
}

/**
 * @description One-use screen observation token store.
 * @summary Registers observations with target/revision bindings, expires them
 * after a TTL (two minutes by default), and enforces single-use tokens with
 * binding checks in {@link consume}.
 * @template T The observation payload type.
 * @class OpenSkyObservationStore
 * @example
 * import { OpenSkyObservationStore } from "@decaf-ts/harness-opensky";
 *
 * const store = new OpenSkyObservationStore<string>();
 * const token = store.register("screen", { target: "window-1", rev: 1 });
 * const record = store.consume(token, { target: "window-1", rev: 1 });
 * @category OpenSky
 */
export class OpenSkyObservationStore<T = unknown> {
  private readonly records = new Map<string, ObservationRecord<T>>();
  private readonly ttlMs: number;
  private readonly now: () => number;
  private readonly tokenFactory: () => string;

  constructor(options: ObservationStoreOptions = {}) {
    this.ttlMs = options.ttlMs ?? 120000;
    this.now = options.now ?? (() => Date.now());
    this.tokenFactory =
      options.tokenFactory ?? (() => `o_${randomHex(12)}`);
  }

  /**
   * @description Registers a new observation and returns its one-use token.
   * @summary Invalidates previous records before storing the new one.
   * @param {T} payload - observation payload.
   * @param {ObservationBinding} [binding={}] - target/revision binding.
   * @returns {string} one-use token.
   */
  register(payload: T, binding: ObservationBinding = {}): string {
    this.invalidate();
    const token = this.tokenFactory();
    this.records.set(token, {
      token,
      payload,
      binding: { ...binding },
      createdAt: this.now(),
      consumed: false,
    });
    return token;
  }

  /**
   * @description Reads an observation without consuming it.
   * @param {string} token - observation token.
   * @returns {ObservationRecord|undefined} live record, or `undefined` when
   * missing or expired.
   */
  peek(token: string): ObservationRecord<T> | undefined {
    const record = this.records.get(token);
    if (!record) return undefined;
    if (this.now() - record.createdAt > this.ttlMs) {
      this.records.delete(token);
      return undefined;
    }
    return record;
  }

  /**
   * @description Consumes an observation token once with binding checks.
   * @param {string} token - observation token.
   * @param {ObservationBinding} [binding={}] - expected target/revision.
   * @returns {ObservationRecord} consumed record.
   * @throws {Error} when the token is missing/used, expired, or its target or
   * revision changed.
   */
  consume(token: string, binding: ObservationBinding = {}): ObservationRecord<T> {
    const record = this.peek(token);
    if (!record || record.consumed) {
      throw new Error("Observation token is missing, expired or already used.");
    }
    if (
      binding.target !== undefined &&
      record.binding.target !== binding.target
    ) {
      throw new Error("Observation target changed.");
    }
    if (binding.rev !== undefined && record.binding.rev !== binding.rev) {
      throw new Error("Observation revision changed.");
    }
    record.consumed = true;
    this.records.delete(token);
    return record;
  }

  /**
   * @description Checks whether a token is still usable for a binding.
   * @param {string} token - observation token.
   * @param {ObservationBinding} [binding={}] - expected target/revision.
   * @returns {boolean} `true` when the token is live, unconsumed and matching.
   */
  recheck(token: string, binding: ObservationBinding = {}): boolean {
    const record = this.peek(token);
    if (!record || record.consumed) return false;
    if (
      binding.target !== undefined &&
      record.binding.target !== binding.target
    ) {
      return false;
    }
    if (binding.rev !== undefined && record.binding.rev !== binding.rev) {
      return false;
    }
    return true;
  }

  /**
   * @description Clears all stored observations.
   * @returns {void}
   */
  invalidate(): void {
    this.records.clear();
  }

  /**
   * @description Number of currently stored observation records.
   * @returns {number} record count.
   */
  get size(): number {
    return this.records.size;
  }
}

/**
 * @description Summarizes steps as short human-readable lines.
 * @summary Describes action, grid coordinates as percentages, scroll amount
 * and quoted text for relevant actions.
 * @param {OpenSkyStep[]} steps - steps to summarize.
 * @returns {string[]} one summary line per step.
 * @function planSummary
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function planSummary(steps: OpenSkyStep[]): string[] {
  return steps.map((step) => {
    const parts: string[] = [step.action.replaceAll("_", " ")];
    if (
      ["move", "click", "double_click", "right_click", "scroll"].includes(
        step.action
      ) &&
      step.x != null &&
      step.y != null
    ) {
      parts.push(`at ${step.x / 10}% across, ${step.y / 10}% down`);
    }
    if (step.action === "scroll" && step.dy != null) {
      parts.push(`by ${step.dy}`);
    }
    if (
      ["type", "press", "open", "label"].includes(step.action) &&
      typeof step.text === "string"
    ) {
      parts.push(JSON.stringify(step.text));
    }
    return parts.join(" ");
  });
}

export { repeatSignature };
