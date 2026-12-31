import { WorkflowRunError } from "./errors";
export { hasAnswerForm } from "../../../shared/workflowForm";

/**
 * @description The form an answer of a model block must have
 * @summary A small subset of JSON schema: only the words the executor holds
 * are accepted, so no rule is trusted that is not checked.
 * @interface AnswerForm
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export interface AnswerForm {
  type: "object" | "array" | "string" | "number" | "integer" | "boolean";
  properties?: Record<string, AnswerForm>;
  required?: string[];
  items?: AnswerForm;
  enum?: (string | number)[];
  minimum?: number;
  maximum?: number;
  description?: string;
}

/** Longest text of a form accepted by {@link readForm}, in characters. */
const FORM_MAX_CHARS = 8_000;
/** Most levels of a form accepted by {@link readForm}, the first level included. */
const FORM_MAX_DEPTH = 5;
/** Most fields of a form accepted by {@link readForm}. */
const FORM_MAX_FIELDS = 100;

const FORM_TYPES: readonly AnswerForm["type"][] = [
  "object",
  "array",
  "string",
  "number",
  "integer",
  "boolean",
];

const FORM_KEYWORDS = new Set([
  "type",
  "properties",
  "required",
  "items",
  "enum",
  "minimum",
  "maximum",
  "description",
]);

const FIELD_NAME = /^[A-Za-z][A-Za-z0-9_]{0,40}$/;
const FORBIDDEN_NAMES = new Set(["constructor", "prototype", "__proto__"]);

interface FormState {
  fields: number;
}

function plainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function at(path: string): string {
  return path ? path : "the form";
}

function readNode(
  raw: unknown,
  path: string,
  depth: number,
  state: FormState
): AnswerForm {
  if (depth > FORM_MAX_DEPTH) {
    throw new WorkflowRunError(
      `The answer form is deeper than ${FORM_MAX_DEPTH} levels at ${at(path)}`
    );
  }
  if (!plainObject(raw)) {
    throw new WorkflowRunError(`${at(path)} must be an object`);
  }
  for (const key of Object.keys(raw)) {
    if (!FORM_KEYWORDS.has(key)) {
      throw new WorkflowRunError(
        `${at(path)} uses "${key}", which is not held`
      );
    }
  }
  const type = raw.type;
  if (
    typeof type !== "string" ||
    !(FORM_TYPES as readonly string[]).includes(type)
  ) {
    throw new WorkflowRunError(
      `${at(path)} has the type "${String(type)}", which is not held`
    );
  }
  const node: AnswerForm = { type: type as AnswerForm["type"] };

  if (raw.description !== undefined) {
    if (typeof raw.description !== "string") {
      throw new WorkflowRunError(`${at(path)} description must be text`);
    }
    node.description = raw.description;
  }

  if (raw.enum !== undefined) {
    if (
      !Array.isArray(raw.enum) ||
      !raw.enum.length ||
      raw.enum.some(
        (entry) =>
          (typeof entry !== "string" && typeof entry !== "number") ||
          (typeof entry === "number" && !Number.isFinite(entry))
      )
    ) {
      throw new WorkflowRunError(
        `${at(path)} enum must be a list of texts or numbers`
      );
    }
    node.enum = raw.enum.map((entry) => entry as string | number);
  }

  for (const bound of ["minimum", "maximum"] as const) {
    if (raw[bound] === undefined) continue;
    if (type !== "number" && type !== "integer") {
      throw new WorkflowRunError(
        `${at(path)} ${bound} only applies to a number`
      );
    }
    const value = raw[bound];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new WorkflowRunError(`${at(path)} ${bound} must be a number`);
    }
    node[bound] = value;
  }

  if (raw.properties !== undefined || raw.required !== undefined) {
    if (type !== "object") {
      throw new WorkflowRunError(
        `${at(path)} is a ${type}, so it has no properties`
      );
    }
    let properties: Record<string, AnswerForm> | undefined;
    if (raw.properties !== undefined) {
      if (!plainObject(raw.properties)) {
        throw new WorkflowRunError(
          `${at(path)} properties must be an object`
        );
      }
      properties = {};
      for (const [name, child] of Object.entries(raw.properties)) {
        if (!FIELD_NAME.test(name) || FORBIDDEN_NAMES.has(name)) {
          throw new WorkflowRunError(
            `${at(path)} has the field name "${name}", which is not allowed`
          );
        }
        state.fields += 1;
        if (state.fields > FORM_MAX_FIELDS) {
          throw new WorkflowRunError(
            `The answer form has more than ${FORM_MAX_FIELDS} fields`
          );
        }
        properties[name] = readNode(
          child,
          path ? `${path}.${name}` : name,
          depth + 1,
          state
        );
      }
      node.properties = properties;
    }
    if (raw.required !== undefined) {
      if (
        !Array.isArray(raw.required) ||
        raw.required.some((entry) => typeof entry !== "string")
      ) {
        throw new WorkflowRunError(
          `${at(path)} required must be a list of field names`
        );
      }
      for (const name of raw.required as string[]) {
        if (!properties || !Object.prototype.hasOwnProperty.call(properties, name)) {
          throw new WorkflowRunError(
            `${at(path)} requires the field "${name}", which it does not name`
          );
        }
      }
      node.required = [...new Set(raw.required as string[])];
    }
  }

  if (raw.items !== undefined) {
    if (type !== "array") {
      throw new WorkflowRunError(
        `${at(path)} is a ${type}, so it has no items`
      );
    }
    node.items = readNode(
      raw.items,
      path ? `${path}[]` : "items",
      depth + 1,
      state
    );
  }

  return node;
}

/**
 * @description Read the text of the answer form field
 * @summary Refuses text that is not JSON, a word the executor does not hold,
 * a first level that is not an object, more than 5 levels, more than 100
 * fields or more than 8,000 characters.
 * @param {string} text - the text of the field.
 * @return {AnswerForm} the form, with no word outside the held set.
 * @throws {WorkflowRunError} naming what is wrong with the text.
 * @function readForm
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function readForm(text: string): AnswerForm {
  if (typeof text !== "string") {
    throw new WorkflowRunError("The answer form must be text");
  }
  if (text.length > FORM_MAX_CHARS) {
    throw new WorkflowRunError(
      `The answer form is longer than ${FORM_MAX_CHARS} characters`
    );
  }
  const trimmed = text.trim();
  if (!trimmed.length) {
    throw new WorkflowRunError("The answer form is empty");
  }
  let raw: unknown;
  try {
    raw = JSON.parse(trimmed);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw new WorkflowRunError(`The answer form is not JSON: ${message}`);
  }
  const form = readNode(raw, "", 1, { fields: 0 });
  if (form.type !== "object") {
    throw new WorkflowRunError(
      `The answer form must be an object at its first level, not "${form.type}"`
    );
  }
  return form;
}

type ParsedAnswer = { ok: true; value: unknown } | { ok: false };

function tryParse(text: string): ParsedAnswer {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

function parseAnswerText(answer: string): ParsedAnswer {
  const text = typeof answer === "string" ? answer.trim() : "";
  if (!text.length) return { ok: false };
  const whole = tryParse(text);
  if (whole.ok) return whole;
  const fence = text.match(/```[^\n`]*\n?([\s\S]*?)```/);
  if (fence) {
    const inner = tryParse(fence[1].trim());
    if (inner.ok) return inner;
  }
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) {
    const sliced = tryParse(text.slice(start, end + 1));
    if (sliced.ok) return sliced;
  }
  return { ok: false };
}

type CheckOutcome = { value: unknown } | { why: string };

function fieldPath(path: string, name: string): string {
  return `${path}.${name}`;
}

function expected(form: AnswerForm): string {
  if (form.enum) {
    return `one of ${form.enum.map((entry) => JSON.stringify(entry)).join(", ")}`;
  }
  return form.type;
}

function checkNode(form: AnswerForm, value: unknown, path: string): CheckOutcome {
  switch (form.type) {
    case "object": {
      if (!plainObject(value)) {
        return { why: `${path}: expected ${expected(form)}` };
      }
      const properties = form.properties ?? {};
      const required = form.required ?? Object.keys(properties);
      for (const name of required) {
        if (!Object.prototype.hasOwnProperty.call(value, name)) {
          return { why: `${fieldPath(path, name)}: is required` };
        }
      }
      const cleaned: Record<string, unknown> = {};
      for (const [name, child] of Object.entries(properties)) {
        if (!Object.prototype.hasOwnProperty.call(value, name)) continue;
        const outcome = checkNode(child, value[name], fieldPath(path, name));
        if ("why" in outcome) return outcome;
        cleaned[name] = outcome.value;
      }
      return { value: cleaned };
    }
    case "array": {
      if (!Array.isArray(value)) {
        return { why: `${path}: expected ${expected(form)}` };
      }
      if (!form.items) return { value: [...value] };
      const cleaned: unknown[] = [];
      for (let index = 0; index < value.length; index += 1) {
        const outcome = checkNode(form.items, value[index], `${path}[${index}]`);
        if ("why" in outcome) return outcome;
        cleaned.push(outcome.value);
      }
      return { value: cleaned };
    }
    case "string":
      if (typeof value !== "string") {
        return { why: `${path}: expected ${expected(form)}` };
      }
      break;
    case "number":
      if (typeof value !== "number" || !Number.isFinite(value)) {
        return { why: `${path}: expected ${expected(form)}` };
      }
      break;
    case "integer":
      if (typeof value !== "number" || !Number.isInteger(value)) {
        return { why: `${path}: expected ${expected(form)}` };
      }
      break;
    case "boolean":
      if (typeof value !== "boolean") {
        return { why: `${path}: expected ${expected(form)}` };
      }
      break;
  }
  if (form.enum && !form.enum.some((entry) => entry === value)) {
    return { why: `${path}: expected ${expected(form)}` };
  }
  if (
    (form.type === "number" || form.type === "integer") &&
    typeof value === "number"
  ) {
    if (form.minimum !== undefined && value < form.minimum) {
      return { why: `${path}: expected at least ${form.minimum}` };
    }
    if (form.maximum !== undefined && value > form.maximum) {
      return { why: `${path}: expected at most ${form.maximum}` };
    }
  }
  return { value };
}

/**
 * @description Check the answer of a model block against its form
 * @summary Reads the JSON of the answer whole, else inside the first block
 * between three backticks, else from the first `{` to the last `}`. Fields
 * the form does not name are left out of the value returned.
 * @param {AnswerForm} form - the form read by {@link readForm}.
 * @param {string} answer - the text the model answered.
 * @return {{ value: unknown } | { why: string }} the value of the answer, or
 * why it does not have the form, as `<path>: <what was expected>`.
 * @function checkAnswer
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function checkAnswer(
  form: AnswerForm,
  answer: string
): { value: unknown } | { why: string } {
  const parsed = parseAnswerText(answer);
  if (!parsed.ok) return { why: "$: expected JSON" };
  return checkNode(form, parsed.value, "$");
}
