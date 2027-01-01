import {
  OPEN_SKY_MAX_STEPS,
  validateSteps,
  type OpenSkyStep,
} from "./actions.js";
import { cleanTranscript, local } from "./commands.js";
import { withoutCommandPrefix, withoutTrailingPunctuation } from "./language.js";
import {
  findLabel,
  hit,
  type ControlMapItem,
} from "./controls.js";

/**
 * @description Control-state condition used by a workflow step.
 * @interface OpenSkyStateCondition
 * @property {string[]} roles - control roles the condition applies to.
 * @property {boolean} value - expected boolean control state.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface OpenSkyStateCondition {
  roles: string[];
  value: boolean;
}

/**
 * @description Named workflow state conditions.
 * @summary Maps spoken condition words (`selected`, `unselected`, `checked`,
 * `unchecked`, `expanded`, `collapsed`) to their control roles and state.
 * @constant
 * @type {Readonly<Record<string, OpenSkyStateCondition>>}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_WORKFLOW_CONDITIONS: Readonly<
  Record<string, OpenSkyStateCondition>
> = {
  selected: { roles: ["tab", "radio"], value: true },
  unselected: { roles: ["tab", "radio"], value: false },
  checked: { roles: ["checkbox", "switch"], value: true },
  unchecked: { roles: ["checkbox", "switch"], value: false },
  expanded: { roles: ["menuitem"], value: true },
  collapsed: { roles: ["menuitem"], value: false },
};

/**
 * @description Workflow step extended with state condition and input field.
 * @interface OpenSkyWorkflowStep
 * @property {OpenSkyStateCondition} [condition] - required control state.
 * @property {string} [field] - input placeholder name bound at replay.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface OpenSkyWorkflowStep extends OpenSkyStep {
  condition?: OpenSkyStateCondition;
  field?: string;
}

/**
 * @description Compiled workflow template.
 * @interface CompiledWorkflow
 * @property {OpenSkyWorkflowStep[]} steps - compiled steps.
 * @property {string[]} fields - input placeholder names.
 * @property {boolean} usesStates - true when any step has a state condition.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface CompiledWorkflow {
  steps: OpenSkyWorkflowStep[];
  fields: string[];
  usesStates: boolean;
}

/**
 * @description Compiles workflow command lines into a reusable template.
 * @summary Parses up to 8 local commands, optionally recognizes state
 * condition words, extracts `{{field}}` placeholders and validates each step.
 * @param {unknown} lines - array of command strings.
 * @param {boolean} [allowStates=true] - whether state condition words are
 * enabled.
 * @returns {CompiledWorkflow} compiled template with fields and state flag.
 * @throws {Error} when lines are not 1–8 valid commands or placeholders are
 * misused.
 * @function compileWorkflow
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function compileWorkflow(
  lines: unknown,
  allowStates = true
): CompiledWorkflow {
  if (!Array.isArray(lines) || !lines.length || lines.length > OPEN_SKY_MAX_STEPS) {
    throw new Error(`Expected 1–${OPEN_SKY_MAX_STEPS} workflow steps.`);
  }
  const fields = new Set<string>();
  let usesStates = false;
  const steps = lines.map((line): OpenSkyWorkflowStep => {
    if (typeof line !== "string" || line.length > 5000) {
      throw new Error("Expected a local command.");
    }
    const command = line.trim();
    if (/^wait$/i.test(command)) return { action: "wait" };
    const target = /^(click|wait for|expect) (.+)$/i.exec(command);
    const parsed = target
      ? ({ action: target[1].toLowerCase() as OpenSkyStep["action"], text: target[2].trim() } as OpenSkyWorkflowStep)
      : (local(command, "auto") as OpenSkyWorkflowStep | undefined);
    if (!parsed?.action) throw new Error("Unknown workflow step.");
    const step: OpenSkyWorkflowStep = parsed;
    if (allowStates && target && step.action !== "click") {
      const word = (step.text ?? "").split(/\s/, 1)[0].toLowerCase();
      if (
        Object.prototype.hasOwnProperty.call(
          OPEN_SKY_WORKFLOW_CONDITIONS,
          word
        ) ||
        word === "named"
      ) {
        usesStates = true;
        step.text = (step.text ?? "").slice(word.length).trim();
        if (word !== "named") {
          step.condition = OPEN_SKY_WORKFLOW_CONDITIONS[word];
        }
      }
    }
    if (target && (!step.text || step.text.length > 96)) {
      throw new Error("Expected a control name up to 96 characters.");
    }
    const field = /^\{\{([a-z][a-z0-9_]{0,31})\}\}$/i.exec(step.text ?? "");
    if (
      field &&
      (target || step.action === "type")
    ) {
      fields.add(field[1]);
      step.field = field[1];
    } else if (step.action === "type" || /[{}]/.test(line)) {
      throw new Error("Use a separate input such as type {{query}}.");
    }
    if (!target) validateSteps([step]);
    return step;
  });
  return { steps, fields: [...fields], usesStates };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Check the workflow JSON.");
  }
}

/**
 * @description Binds workflow inputs into a compiled template's steps.
 * @summary Accepts either a single string for a one-field workflow or a JSON
 * object of string inputs matching every field, replacing placeholders and
 * validating resulting control names.
 * @param {CompiledWorkflow} template - compiled workflow.
 * @param {string} [argument] - JSON object argument text.
 * @param {string} [single] - single-field input value.
 * @returns {OpenSkyWorkflowStep[]} steps with `text` bound and `field` removed.
 * @throws {Error} when inputs are missing, extra or invalid.
 * @function bindWorkflowInputs
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function bindWorkflowInputs(
  template: CompiledWorkflow,
  argument?: string,
  single?: string
): OpenSkyWorkflowStep[] {
  const { steps, fields } = template;
  const inputs: unknown = single
    ? fields.length === 1
      ? { [fields[0]]: single }
      : null
    : argument
      ? parseJson(argument)
      : {};
  if (
    !inputs ||
    Array.isArray(inputs) ||
    typeof inputs !== "object" ||
    Object.keys(inputs as Record<string, unknown>).length !== fields.length ||
    fields.some((key) => {
      const value = (inputs as Record<string, unknown>)[key];
      return (
        !Object.prototype.hasOwnProperty.call(inputs, key) ||
        typeof value !== "string" ||
        !value.trim() ||
        value.length > 5000
      );
    })
  ) {
    throw new Error(
      fields.length
        ? "Expected inputs · " + fields.join(", ")
        : "This workflow takes no inputs."
    );
  }
  return steps.map(({ field, ...step }) => {
    const bound: OpenSkyWorkflowStep = { ...step };
    if (field) {
      bound.text = (inputs as Record<string, string>)[field];
    }
    if (
      ["click", "wait for", "expect"].includes(bound.action) &&
      bound.text != null &&
      (!bound.text.trim() || bound.text.length > 96)
    ) {
      throw new Error("Expected a control name up to 96 characters.");
    }
    return bound;
  });
}

/**
 * @description Converts spoken workflow words into a slug name.
 * @param {string} words - spoken workflow name.
 * @returns {string} lowercase hyphenated name.
 * @function workflowNameFrom
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function workflowNameFrom(words: string): string {
  return words.trim().toLowerCase().replace(/\s+/g, "-");
}

/**
 * @description Validates a workflow name.
 * @param {string} name - candidate name.
 * @returns {boolean} `true` for lowercase letter-leading names with letters,
 * digits or hyphens up to 48 characters.
 * @function isValidWorkflowName
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function isValidWorkflowName(name: string): boolean {
  return /^[a-z][a-z0-9-]{0,47}$/.test(name);
}

/**
 * @description Parses a workflow learning command.
 * @summary Recognizes `learn workflow <name>`, `review workflow` and
 * `cancel workflow`, returning `invalid` for malformed learn names.
 * @param {string} text - raw command text.
 * @returns {object|undefined} parsed learning command, or `undefined` when not
 * a learning command.
 * @function learningCommand
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function learningCommand(
  text: string
):
  | { action: "cancel" }
  | { action: "review" }
  | { action: "learn"; name: string }
  | { action: "invalid" }
  | undefined {
  const line = withoutCommandPrefix(text.trim());
  const match = /^(learn|review|cancel)\s+workflows?\b/i.exec(line);
  if (!match) return undefined;
  const command = withoutTrailingPunctuation(line).replace(
    /\s*,\s*please$/i,
    ""
  );
  if (/^cancel\s+workflow(?:\s+please)?$/i.test(command)) {
    return { action: "cancel" };
  }
  if (/^review\s+workflow(?:\s+please)?$/i.test(command)) {
    return { action: "review" };
  }
  const learn = /^learn\s+workflow\s+([a-z](?:[a-z0-9 -]*[a-z0-9-])?)$/i.exec(
    command
  );
  const name = learn?.[1].toLowerCase().replace(/ +/g, "-");
  if (!name || name.length > 48) return { action: "invalid" };
  return { action: "learn", name };
}

/**
 * @description Checks whether text is a workflow management command.
 * @summary Matches learning commands and save/delete/list workflow commands.
 * @param {string} text - raw command text.
 * @returns {boolean} `true` for workflow management commands.
 * @function managesWorkflows
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function managesWorkflows(text: string): boolean {
  const request = withoutCommandPrefix(text.trim());
  return (
    Boolean(learningCommand(text)) ||
    /^(?:(?:save|delete)\s+workflow|list\s+workflows)\b/i.test(request)
  );
}

/**
 * @description Checks whether text addresses any workflow command.
 * @summary True for management commands and `run workflow` replay commands.
 * @param {string} text - raw command text.
 * @returns {boolean} `true` when the text is a workflow command.
 * @function isWorkflow
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function isWorkflow(text: string): boolean {
  return (
    managesWorkflows(text) ||
    /^run\s+workflow\b/i.test(withoutCommandPrefix(text.trim()))
  );
}

/**
 * @description Parsed save/delete/run workflow command.
 * @interface ParsedWorkflowCommand
 * @property {"save"|"delete"|"run"} operation - requested operation.
 * @property {string} name - normalized workflow name.
 * @property {string} words - original name words.
 * @property {string} [single] - single text input.
 * @property {string} [argument] - JSON object arguments.
 * @property {boolean} voice - true when spoken.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface ParsedWorkflowCommand {
  operation: "save" | "delete" | "run";
  name: string;
  words: string;
  single?: string;
  argument?: string;
  voice: boolean;
}

/**
 * @description Parses a workflow save, delete or run command.
 * @summary Enforces bar-only editing for voice input and drafts, validates the
 * workflow name and extracts optional single or JSON arguments.
 * @param {string} text - raw command text.
 * @param {object} [options] - parsing options.
 * @param {boolean} [options.voice] - true for spoken input.
 * @param {boolean} [options.draft] - true when only save commands are allowed.
 * @returns {ParsedWorkflowCommand} parsed command.
 * @throws {Error} when the command form, name or arguments are invalid.
 * @function parseWorkflowCommand
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function parseWorkflowCommand(
  text: string,
  options: { voice?: boolean; draft?: boolean } = {}
): ParsedWorkflowCommand {
  const voice = options.voice === true;
  if (learningCommand(text)) {
    throw new Error("Type workflow learning commands in the bar.");
  }
  const raw = withoutCommandPrefix(text.trim());
  const line = voice ? cleanTranscript(raw) : raw;
  const command = withoutTrailingPunctuation(line).trimEnd();
  if (options.draft && !/^save\s+workflow\s+/i.test(line)) {
    throw new Error("Check the workflow name and arguments.");
  }
  if (/^list\s+workflows(?:,?\s+please)?$/i.test(command)) {
    throw new Error("Workflow listing is not a replay command.");
  }
  const match =
    /^(save|delete|run)\s+workflow\s+([a-z][a-z0-9 -]*?)(?: (?:with (.+)|([{].*)))?$/i.exec(
      line
    ) ||
    (!/\swith(?:\s|$)/i.test(command) &&
      /^(run|delete)\s+workflow\s+([a-z][a-z0-9 -]*?)(?:\s*,\s*please)?$/i.exec(
        command
      ));
  if (!match) throw new Error("Check the workflow name and arguments.");
  const [, operation, words, single, argument] = match;
  const verb = operation.toLowerCase() as "save" | "delete" | "run";
  if (voice && verb !== "run") {
    throw new Error("Type changes to saved workflows in the bar.");
  }
  let name = workflowNameFrom(words);
  if (verb === "run") {
    name = workflowNameFrom(words.replace(/\s+please\s*$/i, ""));
  }
  if (!isValidWorkflowName(name)) {
    throw new Error("Use a short workflow name with letters, numbers or hyphens.");
  }
  return {
    operation: verb,
    name,
    words,
    ...(single !== undefined ? { single } : {}),
    ...(argument !== undefined ? { argument } : {}),
    voice,
  };
}

/**
 * @description Checks whether a control satisfies a state condition.
 * @param {ControlMapItem} item - mapped control.
 * @param {OpenSkyStateCondition} condition - expected role set and value.
 * @returns {boolean} `true` when the item's role is allowed and its state
 * matches.
 * @function conditionSatisfied
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function conditionSatisfied(
  item: ControlMapItem,
  condition: OpenSkyStateCondition
): boolean {
  return (
    condition.roles.includes(item.role) &&
    (item.target.control.state as boolean | undefined) === condition.value
  );
}

/**
 * @description Resolves the workflow control matching a step.
 * @summary Finds the label in the control map, checks any state condition and
 * confirms the control is the topmost hit at its own coordinates.
 * @param {ControlMapItem[]} items - mapped controls.
 * @param {OpenSkyWorkflowStep} step - workflow step with label text.
 * @returns {ControlMapItem|null} matching control, or `null` when absent,
 * mismatched or covered.
 * @function resolveWorkflowControl
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function resolveWorkflowControl(
  items: ControlMapItem[],
  step: OpenSkyWorkflowStep
): ControlMapItem | null {
  if (!step.text) return null;
  const item = findLabel(items, { label: step.text });
  if (!item) return null;
  if (step.condition && !conditionSatisfied(item, step.condition)) return null;
  if (hit(items, item.x, item.y) !== item) return null;
  return item;
}

const LESSON_PHRASES = [
  "find on page",
  "new tab",
  "next tab",
  "previous tab",
  "last tab",
  "address bar",
  "go back",
  "go forward",
  "zoom in",
  "zoom out",
  "reset zoom",
  "page up",
  "page down",
  "select all",
  "scroll to the top",
  "scroll to the bottom",
  "press tab",
  "press shift+tab",
  "press enter",
  "press escape",
  "press up",
  "press down",
  "press left",
  "press right",
];

const LESSON_SHORTCUTS = new Map<string, string>(
  LESSON_PHRASES.flatMap((phrase) => {
    const step = local(phrase, "auto");
    return step?.action === "press" && typeof step.text === "string"
      ? [[step.text, phrase] as [string, string]]
      : [];
  })
);

/**
 * @description Builds a workflow draft while observing user actions.
 * @summary Converts observed steps into command lines with `{{field}}`
 * placeholders for typed text and clicked controls, dropping the lesson when a
 * step cannot be represented or exceeds the step limit.
 * @class WorkflowLesson
 * @example
 * import { WorkflowLesson } from "@decaf-ts/harness-opensky";
 *
 * const lesson = new WorkflowLesson("open-reports");
 * lesson.add([{ action: "wait" }]);
 * const draft = lesson.draft();
 * @category OpenSky
 */
export class WorkflowLesson {
  readonly name: string;
  readonly lines: string[] = [];
  private readonly fields = { text: 0, control: 0 };
  private failed = false;

  constructor(name: string) {
    this.name = name;
  }

  private field(kind: "text" | "control"): string {
    const count = ++this.fields[kind];
    return "{{" + kind + (count === 1 ? "" : count) + "}}";
  }

  /**
   * @description Converts one observed step into a workflow command line.
   * @summary Supports type, click, known key presses, allowlisted opens,
   * scrolls and waits; returns `undefined` for unrepresentable steps.
   * @param {OpenSkyStep} step - observed step.
   * @returns {string|undefined} command line, or `undefined`.
   */
  template(step: OpenSkyStep): string | undefined {
    switch (step.action) {
      case "type":
        return "type " + this.field("text");
      case "click":
        return "click " + this.field("control");
      case "press":
        return LESSON_SHORTCUTS.get(step.text ?? "");
      case "open": {
        const command = "open " + step.text;
        const parsed = local(command, "auto");
        if (parsed?.action === "open" && parsed.text === step.text) {
          return command;
        }
        break;
      }
      case "scroll":
        if (
          step.x == null &&
          step.y == null &&
          typeof step.dy === "number" &&
          Number.isInteger(step.dy) &&
          step.dy &&
          Math.abs(step.dy) <= 3000
        ) {
          return (
            (step.dy < 0 ? "scroll up " : "scroll down ") + Math.abs(step.dy)
          );
        }
        break;
      case "wait":
        return "wait";
    }
    return undefined;
  }

  /**
   * @description Appends observed steps to the lesson draft.
   * @summary Marks the lesson failed and clears lines when a step cannot be
   * templated or the maximum step count is reached.
   * @param {OpenSkyStep[]} steps - observed steps.
   * @returns {void}
   */
  add(steps: OpenSkyStep[]): void {
    if (this.failed) return;
    for (const step of steps) {
      const line = this.template(step);
      if (!line || this.lines.length === OPEN_SKY_MAX_STEPS) {
        this.lines.length = 0;
        this.failed = true;
        return;
      }
      this.lines.push(line);
    }
  }

  /**
   * @description Produces the save command for the learned workflow.
   * @returns {string|undefined} `save workflow ...` command, or `undefined`
   * when the lesson failed or contains only waits.
   */
  draft(): string | undefined {
    if (this.failed || !this.lines.some((line) => line !== "wait")) {
      return undefined;
    }
    return "save workflow " + this.name + " " + JSON.stringify(this.lines);
  }
}
