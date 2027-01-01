import {
  appName,
  desktopAppNames,
  isAllowedApp,
} from "./allowlists.js";

/**
 * @description Supported OpenSky desktop action grammar.
 * @summary The 14 actions accepted in a plan step, ported from OpenSky.
 * @constant
 * @type {readonly string[]}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_ACTIONS = [
  "open",
  "move",
  "click",
  "double_click",
  "right_click",
  "scroll",
  "press",
  "type",
  "label",
  "box",
  "line",
  "copy_region",
  "record",
  "wait",
] as const;

/**
 * @description Union of the accepted action names.
 * @typedef {"open"|"move"|"click"|"double_click"|"right_click"|"scroll"|"press"|"type"|"label"|"box"|"line"|"copy_region"|"record"|"wait"} OpenSkyAction
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export type OpenSkyAction = (typeof OPEN_SKY_ACTIONS)[number];

/**
 * @description Declared side-effect kinds a step can have.
 * @constant
 * @type {readonly string[]}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_DECLARED_EFFECTS = [
  "pay",
  "delete",
  "run",
  "send",
  "move",
  "agree",
] as const;

/**
 * @description Every valid step effect, including `none`.
 * @constant
 * @type {readonly string[]}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_EFFECTS = ["none", ...OPEN_SKY_DECLARED_EFFECTS] as const;

/**
 * @description Union of the valid step effect values.
 * @typedef {"none"|"pay"|"delete"|"run"|"send"|"move"|"agree"} OpenSkyEffect
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export type OpenSkyEffect = (typeof OPEN_SKY_EFFECTS)[number];

/**
 * @description Maximum steps in a single plan.
 * @constant
 * @type {number}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_MAX_STEPS = 8;
/**
 * @description Maximum planning rounds per request.
 * @constant
 * @type {number}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_MAX_ROUNDS = 20;
/**
 * @description Maximum text length for text-bearing actions.
 * @constant
 * @type {number}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_MAX_TEXT = 5000;
/**
 * @description Maximum absolute scroll amount.
 * @constant
 * @type {number}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_MAX_SCROLL = 3000;
/**
 * @description Maximum control name length.
 * @constant
 * @type {number}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_MAX_CONTROL_NAME = 96;
/**
 * @description Minimum coordinate on the 0–1000 grid.
 * @constant
 * @type {number}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_GRID_MIN = 0;
/**
 * @description Maximum coordinate on the 0–1000 grid.
 * @constant
 * @type {number}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_GRID_MAX = 1000;

/**
 * @description Message shown when a desktop call arrives while one is active.
 * @constant
 * @type {string}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_ONE_AT_A_TIME_MESSAGE =
  "Not sent. Send one call at a time and inspect the new screen before the next one.";

/**
 * @description Message shown when the session loop pauses after many rounds.
 * @constant
 * @type {string}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_LONG_PAUSE_MESSAGE =
  "Paused · This is taking a while. Check the screen, then carry on if it’s going well.";

/**
 * @description Guidance hint for unsupported or unlisted `open` requests.
 * @constant
 * @type {string}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_OPEN_HINT =
  "Use open only for listed app and folder names. It cannot search. For an unlisted app, use a clearly identified icon on the current screen or explain the limitation. Never substitute a different app. For a website, open browser, press primary+l, type its address and press enter.";

/**
 * @description Guidance hint for `press` shortcut syntax.
 * @constant
 * @type {string}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_SHORTCUT_HINT =
  "Use press for one key or chord such as down, enter, primary+l or primary+c. Modifiers (primary for Cmd or Ctrl, ctrl, alt, shift, meta) cannot be pressed alone.";

/**
 * @description One validated OpenSky desktop plan step.
 * @summary Coordinates use the 0–1000 grid; `effect` declares side effects;
 * `text` carries text or key chords; additional fields are passed through.
 * @interface OpenSkyStep
 * @property {OpenSkyAction} action - action to perform.
 * @property {OpenSkyEffect} [effect] - declared side effect.
 * @property {number} [x] - grid x coordinate (0–1000).
 * @property {number} [y] - grid y coordinate (0–1000).
 * @property {number} [w] - grid width (0–1000).
 * @property {number} [h] - grid height (0–1000).
 * @property {string} [text] - text, app/folder name or key chord.
 * @property {number} [dy] - scroll delta (−3000–3000).
 * @property {number} [seconds] - recording duration (1–15).
 * @property {string} [ref] - control reference token.
 * @property {boolean} [treatingAsControl] - true when a label is treated as a control.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface OpenSkyStep {
  action: OpenSkyAction;
  effect?: OpenSkyEffect;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  text?: string;
  dy?: number;
  seconds?: number;
  ref?: string;
  treatingAsControl?: boolean;
  [key: string]: unknown;
}

/**
 * @description Base error for rejected OpenSky plans.
 * @summary Carries an optional corrective hint explaining how to fix the plan.
 * @class OpenSkyPlanError
 * @extends Error
 * @example
 * import { OpenSkyPlanError } from "@decaf-ts/harness-opensky";
 *
 * const error = new OpenSkyPlanError("Invalid plan", "Send a corrected plan.");
 * console.log(error.hint); // "Send a corrected plan."
 * @category OpenSky
 */
export class OpenSkyPlanError extends Error {
  readonly hint?: string;
  constructor(message: string, hint?: string) {
    super(message);
    this.name = new.target.name;
    this.hint = hint;
  }
}

/**
 * @description Base class for invalid plan errors.
 * @class InvalidPlan
 * @extends OpenSkyPlanError
 * @category OpenSky
 */
export class InvalidPlan extends OpenSkyPlanError {}
/**
 * @description Error for invalid grid positions or regions.
 * @summary Supplies a hint describing the 0–1000 grid and copy-region rules.
 * @class InvalidPosition
 * @extends InvalidPlan
 * @category OpenSky
 */
export class InvalidPosition extends InvalidPlan {
  constructor(message: string) {
    super(
      message,
      "Give x and y from 0 to 1000 on the latest image. For copy_region give x, y, w and h of the requested image. To copy text, use the app's Copy command. If the target is unclear, ask the user."
    );
  }
}
/**
 * @description Error for plans with an invalid step count.
 * @class InvalidStepCount
 * @extends InvalidPlan
 * @category OpenSky
 */
export class InvalidStepCount extends InvalidPlan {}
/**
 * @description Error for steps with a missing or invalid effect.
 * @class InvalidEffect
 * @extends InvalidPlan
 * @category OpenSky
 */
export class InvalidEffect extends InvalidPlan {
  constructor(message: string) {
    super(
      message,
      "Give every step an effect from the list, also a label or a box. Use none if it causes nothing."
    );
  }
}
/**
 * @description Error for unsupported apps, shortcuts or actions.
 * @class UnsupportedCommand
 * @extends InvalidPlan
 * @category OpenSky
 */
export class UnsupportedCommand extends InvalidPlan {}
/**
 * @description Error for an invalid close-up region.
 * @class InvalidCloseup
 * @extends InvalidPlan
 * @category OpenSky
 */
export class InvalidCloseup extends InvalidPlan {
  constructor(hint?: string) {
    super("Invalid region", hint);
  }
}

/**
 * @description Builds the corrective reply for a rejected plan.
 * @summary Combines the error message, optional hint and guidance not to
 * repeat earlier actions into one instruction sentence.
 * @param {{message: string, hint?: string}} error - rejection error.
 * @returns {string} corrective message for the model.
 * @function planAgain
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function planAgain(error: { message: string; hint?: string }): string {
  return [
    `Nothing ran. ${error.message.replace(/\.$/, "")}.`,
    error.hint,
    "Do not repeat earlier actions. Send a corrected plan in a new desktop call, or answer if no action is needed.",
  ]
    .filter(Boolean)
    .join(" ");
}

const CHORD_PATTERN =
  "(?:(?:primary|ctrl|alt|shift|meta)\\s*\\+\\s*){0,4}(?:[a-z0-9,./=[\\]-]|space|enter|tab|escape|backspace|delete|home|end|left|right|up|down|pageup|pagedown)";

const CHORD_ONLY = new RegExp(`^${CHORD_PATTERN}$`, "i");

const ALIAS_KEYS: Readonly<Record<string, string>> = {
  control: "ctrl",
  ctl: "ctrl",
  cmd: "primary",
  command: "primary",
  win: "meta",
  windows: "meta",
  super: "meta",
  os: "meta",
  gui: "meta",
  option: "alt",
  opt: "alt",
  return: "enter",
  cr: "enter",
  esc: "escape",
  del: "delete",
  bs: "backspace",
  spacebar: "space",
  "space bar": "space",
  arrowup: "up",
  arrow_up: "up",
  "arrow up": "up",
  arrowdown: "down",
  arrow_down: "down",
  "arrow down": "down",
  arrowleft: "left",
  arrow_left: "left",
  "arrow left": "left",
  arrowright: "right",
  arrow_right: "right",
  "arrow right": "right",
  pgup: "pageup",
  page_up: "pageup",
  "page up": "pageup",
  prior: "pageup",
  pgdn: "pagedown",
  page_down: "pagedown",
  "page down": "pagedown",
  next: "pagedown",
  equal: "=",
  equals: "=",
  minus: "-",
  dash: "-",
  hyphen: "-",
  comma: ",",
  period: ".",
  dot: ".",
  slash: "/",
  forwardslash: "/",
  bracketleft: "[",
  leftbracket: "[",
  bracketright: "]",
  rightbracket: "]",
};

/**
 * @description Normalizes a key chord using standard modifier and key aliases.
 * @summary Lowercases, collapses whitespace around `+` and resolves aliases
 * such as `cmd`→`primary`, `option`→`alt` and `return`→`enter`.
 * @param {string} value - raw shortcut text.
 * @returns {string} normalized chord.
 * @function normalizeShortcut
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function normalizeShortcut(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s*\+\s*/g, "+")
    .split("+")
    .map((part) =>
      Object.prototype.hasOwnProperty.call(ALIAS_KEYS, part)
        ? ALIAS_KEYS[part]
        : part
    )
    .join("+");
}

/**
 * @description Validates a normalized key chord.
 * @summary Accepts up to four modifiers plus a supported key; modifier-only
 * chords are rejected.
 * @param {string} chord - normalized shortcut text.
 * @returns {boolean} `true` when the chord matches the allowed pattern.
 * @function isValidShortcut
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function isValidShortcut(chord: string): boolean {
  return CHORD_ONLY.test(chord);
}

/**
 * @description Type guard for supported action names.
 * @param {unknown} value - candidate action.
 * @returns {boolean} `true` when `value` is an `OpenSkyAction`.
 * @function isOpenSkyAction
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function isOpenSkyAction(value: unknown): value is OpenSkyAction {
  return (
    typeof value === "string" &&
    (OPEN_SKY_ACTIONS as readonly string[]).includes(value)
  );
}

/**
 * @description Type guard for valid effect values.
 * @param {unknown} value - candidate effect.
 * @returns {boolean} `true` when `value` is an `OpenSkyEffect`.
 * @function isOpenSkyEffect
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function isOpenSkyEffect(value: unknown): value is OpenSkyEffect {
  return (
    typeof value === "string" &&
    (OPEN_SKY_EFFECTS as readonly string[]).includes(value)
  );
}

function usesReferenceStep(step: unknown): boolean {
  return (
    typeof step === "object" &&
    step !== null &&
    ("action" in step && (step as { action?: unknown }).action === "click_control"
      ? true
      : Object.prototype.hasOwnProperty.call(step, "ref"))
  );
}

/**
 * @description Detects whether a step or payload uses a control reference.
 * @summary True for `click_control` actions or any step carrying a `ref` key.
 * @param {unknown} step - candidate step.
 * @returns {boolean} `true` when the payload references a control.
 * @function usesReference
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function usesReference(step: unknown): boolean {
  return usesReferenceStep(step);
}

/**
 * @description Checks whether a client supports control references.
 * @summary Requires `controlRefs: true` plus `observe` and `bind` functions.
 * @param {unknown} client - candidate client.
 * @returns {boolean} `true` when the client supports reference binding.
 * @function supportsReferences
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function supportsReferences(client: unknown): boolean {
  const candidate = client as
    | { controlRefs?: unknown; observe?: unknown; bind?: unknown }
    | undefined;
  return (
    candidate?.controlRefs === true &&
    typeof candidate.observe === "function" &&
    typeof candidate.bind === "function"
  );
}

/**
 * @description Single reference-based click step.
 * @interface OpenSkyReferenceStep
 * @property {"click_control"} action - reference click action.
 * @property {string} ref - bound control reference token.
 * @property {OpenSkyEffect} effect - declared effect.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface OpenSkyReferenceStep {
  action: "click_control";
  ref: string;
  effect: OpenSkyEffect;
}

/**
 * @description Extracts a validated reference click step from a payload.
 * @summary Returns `null` when no reference is used, validates the single-step
 * `click_control` shape and token format, and throws for unsupported shapes.
 * @param {unknown} steps - candidate steps payload.
 * @returns {OpenSkyReferenceStep|null} validated reference step, or `null`.
 * @throws {Error} with `Unsupported action` for invalid reference payloads.
 * @function referenceStep
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function referenceStep(steps: unknown): OpenSkyReferenceStep | null {
  if (usesReference(steps)) throw new Error("Unsupported action");
  if (!Array.isArray(steps) || !steps.some(usesReference)) return null;
  const [step] = steps as Array<Record<string, unknown> | undefined>;
  if (
    steps.length !== 1 ||
    !step ||
    step.action !== "click_control" ||
    typeof step.ref !== "string" ||
    !/^c[0-9a-f]{12}-[1-9][0-9]?$/.test(step.ref) ||
    !isOpenSkyEffect(step.effect) ||
    Object.keys(step).some((key) => !["action", "ref", "effect"].includes(key))
  ) {
    throw new Error("Unsupported action");
  }
  return step as unknown as OpenSkyReferenceStep;
}

function isFiniteGrid(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= OPEN_SKY_GRID_MIN &&
    value <= OPEN_SKY_GRID_MAX
  );
}

/**
 * @description Validates and normalizes a plan steps array.
 * @summary Enforces 1–8 steps, the action grammar, text/scroll/record bounds,
 * the 0–1000 grid and region rules, allowlisted apps and normalized shortcuts.
 * Mutates `press.key` into `text` and normalizes opened app names.
 * @param {unknown} input - candidate steps array.
 * @param {{platform?: string}} [options={}] - platform override for app and
 * shortcut checks.
 * @returns {OpenSkyStep[]} validated steps.
 * @throws {OpenSkyPlanError} subclass describing the first validation failure.
 * @function validateSteps
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function validateSteps(
  input: unknown,
  options: { platform?: string } = {}
): OpenSkyStep[] {
  const platform = options.platform ?? process.platform;
  if (!Array.isArray(input) || !input.length || input.length > OPEN_SKY_MAX_STEPS) {
    throw new InvalidStepCount(
      `Expected 1–${OPEN_SKY_MAX_STEPS} actions`,
      typeof input === "string"
        ? "Give steps as a JSON array of objects, not as text. Give every step an effect from the list, also a label or a box. Use none if it causes nothing."
        : undefined
    );
  }
  const steps = input as Array<Record<string, unknown>>;
  for (const raw of steps) {
    if (usesReference(raw)) throw new Error("Unsupported action");
    if (!raw || !isOpenSkyAction(raw.action)) {
      throw new InvalidPlan(
        "Unsupported action",
        "Use only the actions that the tool lists."
      );
    }
    const step = raw as OpenSkyStep;
    if (step.action === "press" && step.text == null && typeof step.key === "string") {
      step.text = step.key;
      delete step.key;
    }
    if (
      ["open", "type", "press", "label"].includes(step.action) &&
      (typeof step.text !== "string" ||
        !step.text ||
        step.text.length > OPEN_SKY_MAX_TEXT)
    ) {
      throw new InvalidPlan(
        "Invalid text",
        "open, type, press and label need text, up to 5000 characters."
      );
    }
    if (step.action === "open") {
      const name = appName(step.text as string);
      if (!desktopAppNames(platform).includes(name) && !isAllowedApp(name, platform)) {
        throw new UnsupportedCommand("Unsupported app", OPEN_SKY_OPEN_HINT);
      }
      step.text = name;
    }
    if (step.action === "press") {
      step.text = normalizeShortcut(step.text as string);
      if (!isValidShortcut(step.text)) {
        throw new UnsupportedCommand("Unsupported shortcut", OPEN_SKY_SHORTCUT_HINT);
      }
    }
    if (
      step.action === "scroll" &&
      (typeof step.dy !== "number" ||
        !Number.isInteger(step.dy) ||
        Math.abs(step.dy) > OPEN_SKY_MAX_SCROLL)
    ) {
      throw new InvalidPlan(
        "Invalid scroll amount",
        "Give dy as a whole number from -3000 to 3000."
      );
    }
    if (
      step.action === "record" &&
      (typeof step.seconds !== "number" ||
        !Number.isInteger(step.seconds) ||
        step.seconds < 1 ||
        step.seconds > 15)
    ) {
      throw new InvalidPlan(
        "Record 1–15 seconds",
        "Give seconds as a whole number."
      );
    }
    const needsPosition =
      ["move", "label", "line", "box", "copy_region"].includes(step.action) ||
      step.x != null ||
      step.y != null;
    if (needsPosition) {
      if (!isFiniteGrid(step.x) || !isFiniteGrid(step.y)) {
        throw new InvalidPosition("Invalid position");
      }
    }
    if (
      ["box", "line", "copy_region"].includes(step.action) &&
      (![step.w, step.h].every(
        (n) =>
          typeof n === "number" &&
          Number.isFinite(n) &&
          n > 0 &&
          n <= OPEN_SKY_GRID_MAX
      ) ||
        (step.x as number) + (step.w as number) > OPEN_SKY_GRID_MAX ||
        (step.y as number) + (step.h as number) > OPEN_SKY_GRID_MAX)
    ) {
      if (
        step.action === "copy_region" &&
        (step.w == null || step.h == null)
      ) {
        throw new InvalidPosition("Invalid region");
      }
      throw new InvalidPlan(
        "Invalid region",
        "Give x, y, w and h from 0 to 1000, with w and h above 0 and the whole region inside the image."
      );
    }
  }
  return steps as unknown as OpenSkyStep[];
}

/**
 * @description Alias of {@link validateSteps} for plan configuration validation.
 * @param {unknown} config - candidate steps array.
 * @param {{platform?: string}} [options={}] - platform override.
 * @returns {OpenSkyStep[]} validated steps.
 * @throws {OpenSkyPlanError} when validation fails.
 * @function validate
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function validate(config: unknown, options: { platform?: string } = {}): OpenSkyStep[] {
  return validateSteps(config, options);
}

/**
 * @description Checks whether a step changes screen state.
 * @summary True for any click action and for type, press, scroll and open.
 * @param {{action: string}} step - step to classify.
 * @returns {boolean} `true` when the step mutates state.
 * @function mutates
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function mutates(step: { action: string }): boolean {
  return (
    step.action.includes("click") ||
    ["type", "press", "scroll", "open"].includes(step.action)
  );
}

/**
 * @description Finds the index where the next screen observation is required.
 * @summary Returns the index of the first click after any prior mutation, or
 * the steps length when no further look is needed.
 * @param {Array<{action: string}>} steps - planned steps.
 * @returns {number} index of the truncation point.
 * @function nextLook
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function nextLook(steps: Array<{ action: string }>): number {
  let changes = false;
  const end = steps.findIndex((step) => {
    if (changes && step.action.includes("click")) return true;
    changes ||= mutates(step);
    return false;
  });
  return end < 0 ? steps.length : end;
}

/**
 * @description Truncates steps at the next-look boundary.
 * @summary Returns only steps up to {@link nextLook} and a note explaining
 * that later steps were withheld.
 * @template T The step type.
 * @param {T[]} steps - planned steps.
 * @returns {{steps: T[], note?: string}} truncated steps and optional note.
 * @function upToNextLook
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function upToNextLook<T extends { action: string }>(
  steps: T[]
): { steps: T[]; note?: string } {
  const end = nextLook(steps);
  if (end === steps.length) return { steps };
  return {
    steps: steps.slice(0, end),
    note: `Step ${end + 1} and later were not sent. A click needs a picture from after the last change. Inspect the new image and decide about the rest again.`,
  };
}

/**
 * @description Validates model-produced steps with effect and coordinate checks.
 * @summary Applies {@link validateSteps}, requires a valid effect on every
 * step and rejects clicks before the next look that lack coordinates unless a
 * preceding move positioned the pointer.
 * @param {unknown} input - candidate steps.
 * @param {{platform?: string}} [options={}] - platform override.
 * @returns {OpenSkyStep[]} validated model steps.
 * @throws {OpenSkyPlanError} subclass when validation fails.
 * @function validateModelSteps
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function validateModelSteps(
  input: unknown,
  options: { platform?: string } = {}
): OpenSkyStep[] {
  const steps = validateSteps(input, options);
  if (steps.some((step) => !isOpenSkyEffect(step.effect))) {
    throw new InvalidEffect("The model sent an invalid response.");
  }
  let moved = false;
  for (const step of steps.slice(0, nextLook(steps))) {
    const named = typeof step.text === "string" && step.text.trim();
    if (step.action.includes("click") && step.x == null && named && !moved) {
      throw new InvalidPosition("Invalid position");
    }
    moved ||= step.action === "move";
  }
  return steps;
}

/**
 * @description Validates model steps or a reference step for a client.
 * @summary Returns validated model steps for coordinate plans, or the original
 * reference payload when the client supports references and a binding function
 * is provided.
 * @param {unknown} steps - candidate steps payload.
 * @param {unknown} client - client capability object.
 * @param {unknown} binding - binding function required for references.
 * @param {{platform?: string}} [options={}] - platform override.
 * @returns {OpenSkyStep[]|unknown} validated steps or reference payload.
 * @throws {Error} when references are unsupported or validation fails.
 * @function modelSteps
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function modelSteps(
  steps: unknown,
  client: unknown,
  binding: unknown,
  options: { platform?: string } = {}
): OpenSkyStep[] | unknown {
  if (!referenceStep(steps)) return validateModelSteps(steps, options);
  if (!supportsReferences(client) || typeof binding !== "function") {
    throw new Error("Unsupported action");
  }
  return steps;
}

interface RepeatComparable {
  action: string;
  ref?: unknown;
  text?: unknown;
  dy?: unknown;
  x?: number;
  y?: number;
}

/**
 * @description Detects whether two plans are effectively identical.
 * @summary Compares action, ref, text, dy and coordinates within a 25-unit
 * grid tolerance for each step.
 * @param {RepeatComparable[]} before - earlier plan.
 * @param {RepeatComparable[]} now - candidate plan.
 * @returns {boolean} `true` when the plans match.
 * @function repeats
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function repeats(before: RepeatComparable[], now: RepeatComparable[]): boolean {
  return (
    before.length === now.length &&
    now.every((step, index) => {
      const old = before[index];
      return (
        step.action === old.action &&
        step.ref === old.ref &&
        step.text === old.text &&
        step.dy === old.dy &&
        Math.abs((step.x ?? 0) - (old.x ?? 0)) <= 25 &&
        Math.abs((step.y ?? 0) - (old.y ?? 0)) <= 25
      );
    })
  );
}

/**
 * @description Builds a stable signature for a step's repeat detection.
 * @param {RepeatComparable} step - step to sign.
 * @returns {string} JSON signature using action plus coordinates, dy or text.
 * @function repeatSignature
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function repeatSignature(step: RepeatComparable): string {
  if (step.action.includes("click")) {
    return Number.isFinite(step.x) && Number.isFinite(step.y)
      ? JSON.stringify([step.action, step.x, step.y])
      : JSON.stringify([step.action]);
  }
  if (step.action === "scroll") return JSON.stringify([step.action, step.dy]);
  return JSON.stringify([step.action, step.text]);
}

/**
 * @description Desktop bounds used to map grid coordinates to pixels.
 * @interface DesktopGridBounds
 * @property {number} x - left edge in pixels.
 * @property {number} y - top edge in pixels.
 * @property {number} width - width in pixels.
 * @property {number} height - height in pixels.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopGridBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * @description Maps a 0–1000 grid point to absolute pixel coordinates.
 * @param {DesktopGridBounds} bounds - desktop bounds in pixels.
 * @param {{x: number, y: number}} point - grid point.
 * @returns {{x: number, y: number}} pixel coordinates clamped to the bounds.
 * @function gridPoint
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function gridPoint(
  bounds: DesktopGridBounds,
  point: { x: number; y: number }
): { x: number; y: number } {
  const offset = (value: number, extent: number): number =>
    Math.min(extent - 1, Math.floor((value * extent) / 1000 + 1e-6));
  return {
    x: bounds.x + offset(point.x, bounds.width),
    y: bounds.y + offset(point.y, bounds.height),
  };
}

const SAFE_KEY =
  /^(?:tab|shift\+tab|escape|left|right|up|down|home|end|pageup|pagedown|primary\+[lfta=\-1-9]|ctrl\+(?:shift\+)?tab)$/i;

/**
 * @description Checks whether a step requires screen review before continuing.
 * @summary Clicks always need review; other actions need it for record,
 * copy_region, type and non-safe key presses.
 * @param {OpenSkyStep} step - step to classify.
 * @returns {boolean} `true` when review is required.
 * @function needsReview
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function needsReview(step: OpenSkyStep): boolean {
  if (step.action.includes("click")) return true;
  if (step.action === "press") return !SAFE_KEY.test(step.text ?? "");
  return ["record", "copy_region", "type"].includes(step.action);
}
