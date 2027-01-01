import type { PromptStudioParams } from "./contracts.js";
import { PromptStudioUnprocessableError } from "./errors.js";

/** Parameter names a protocol adapter may or may not take. */
export const PROTOCOL_PARAMETERS = [
  "responseFormat",
  "webSearch",
  "seed",
  "frequencyPenalty",
  "presencePenalty",
] as const;

/** The stored parameter that maps to each protocol-limited request parameter. */
export const PARAMETER_BY_REQUEST: Record<string, keyof PromptStudioParams> = {
  responseFormat: "jsonMode",
  webSearch: "webSearch",
  seed: "seed",
  frequencyPenalty: "frequencyPenalty",
  presencePenalty: "presencePenalty",
};

/** Parameters every model takes. */
export const UNIVERSAL_PARAMETERS: readonly (keyof PromptStudioParams)[] = [
  "maxTokens",
  "temperature",
  "topP",
  "reasoningEffort",
  "stop",
];

const ALLOWED_KEYS = new Set<string>([
  ...UNIVERSAL_PARAMETERS,
  ...Object.values(PARAMETER_BY_REQUEST),
]);

function fail(parameter: string, reason: string): never {
  throw new PromptStudioUnprocessableError(
    `Parameter "${parameter}" ${reason}`
  );
}

function finiteNumber(value: unknown, parameter: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    fail(parameter, "must be a finite number");
  }
  return value;
}

/**
 * @description Validate a parameter object for a chosen model
 * @summary Range checks always run. When `supported` is given (the adapter
 * answered for the chosen model), the protocol-limited parameters it leaves
 * out are refused naming the parameter. A protocol that clamps temperature
 * above 1 is named by `maxTemperature`.
 * @param {unknown} input - the parameter object.
 * @param {Object} [context] - model context; `supported` is the adapter answer.
 * @param {Object} [context] - optional supported list and temperature ceiling.
 * @return {PromptStudioParams} the normalized parameter object.
 * @throws {PromptStudioUnprocessableError} naming the parameter.
 */
export function validateParams(
  input: unknown,
  context: { supported?: readonly string[]; maxTemperature?: number } = {}
): PromptStudioParams {
  if (input === undefined || input === null) return {};
  if (typeof input !== "object" || Array.isArray(input)) {
    throw new PromptStudioUnprocessableError("params must be an object");
  }
  const source = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const supported = context.supported ? new Set(context.supported) : undefined;
  for (const key of Object.keys(source)) {
    if (!ALLOWED_KEYS.has(key)) fail(key, "is not a known parameter");
    const value = source[key];
    if (value === undefined) continue;
    const requestName = Object.keys(PARAMETER_BY_REQUEST).find(
      (request) => PARAMETER_BY_REQUEST[request] === key
    );
    if (supported && requestName && !supported.has(requestName)) {
      fail(key, "is not taken by the chosen model");
    }
    switch (key) {
      case "maxTokens": {
        if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
          fail(key, "must be a positive integer");
        }
        out[key] = value;
        break;
      }
      case "temperature": {
        const number = finiteNumber(value, key);
        const max = context.maxTemperature ?? 2;
        if (number < 0 || number > max) {
          fail(key, `must be between 0 and ${max}`);
        }
        out[key] = number;
        break;
      }
      case "topP": {
        const number = finiteNumber(value, key);
        if (number < 0 || number > 1) fail(key, "must be between 0 and 1");
        out[key] = number;
        break;
      }
      case "frequencyPenalty":
      case "presencePenalty": {
        const number = finiteNumber(value, key);
        if (number < -2 || number > 2) fail(key, "must be between -2 and 2");
        out[key] = number;
        break;
      }
      case "seed": {
        if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
          fail(key, "must be a non-negative integer");
        }
        out[key] = value;
        break;
      }
      case "reasoningEffort": {
        if (typeof value !== "string" || !value.trim().length) {
          fail(key, "must be a non-empty string");
        }
        out[key] = value.trim();
        break;
      }
      case "webSearch": {
        if (typeof value !== "object" || Array.isArray(value) || value === null) {
          fail(key, "must be an object with an optional contextSize");
        }
        const search = value as Record<string, unknown>;
        for (const extra of Object.keys(search)) {
          if (extra !== "contextSize") fail(key, `does not take "${extra}"`);
        }
        const size = search["contextSize"];
        if (
          size !== undefined &&
          size !== "low" &&
          size !== "medium" &&
          size !== "high"
        ) {
          fail(key, "must have contextSize low, medium or high");
        }
        out[key] = {
          ...(size !== undefined ? { contextSize: size } : {}),
        };
        break;
      }
      case "jsonMode": {
        if (typeof value !== "boolean") fail(key, "must be a boolean");
        out[key] = value;
        break;
      }
      case "stop": {
        if (
          !Array.isArray(value) ||
          value.length > 4 ||
          value.some((entry) => typeof entry !== "string")
        ) {
          fail(key, "must be an array of up to 4 strings");
        }
        out[key] = [...(value as string[])];
        break;
      }
    }
  }
  return out as PromptStudioParams;
}
