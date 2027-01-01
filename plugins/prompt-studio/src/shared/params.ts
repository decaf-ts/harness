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

/**
 * @description Highest temperature a protocol adapter takes
 * @summary `anthropic-messages` takes up to 1 (its SDK clamps anything above);
 * every other protocol takes up to 2.
 * @param {string | undefined} protocol - protocol of the provider adapter.
 * @return {number} the highest temperature that is sent unchanged.
 */
export function maxTemperatureFor(protocol: string | undefined): number {
  return protocol === "anthropic-messages" ? 1 : 2;
}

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

function sameValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length &&
      left.every((entry, index) => sameValue(entry, right[index]))
    );
  }
  if (
    left !== null &&
    right !== null &&
    typeof left === "object" &&
    typeof right === "object" &&
    !Array.isArray(left) &&
    !Array.isArray(right)
  ) {
    const leftRecord = left as Record<string, unknown>;
    const rightRecord = right as Record<string, unknown>;
    const keys = Object.keys(leftRecord);
    return (
      keys.length === Object.keys(rightRecord).length &&
      keys.every(
        (key) =>
          Object.prototype.hasOwnProperty.call(rightRecord, key) &&
          sameValue(leftRecord[key], rightRecord[key])
      )
    );
  }
  return false;
}

/**
 * @description Validate a parameter object for a chosen model
 * @summary Range checks always run. When `supported` is given (the adapter
 * answered for the chosen model), the protocol-limited parameters it leaves
 * out are refused naming the parameter, unless `stored` holds the same value
 * unchanged: that stored value is accepted and kept. A protocol that clamps
 * temperature above 1 is named by `maxTemperature`; a stored temperature above
 * it is kept when unchanged. When `efforts` is given (the levels the model
 * offers), a reasoning effort outside it is refused unless it is the stored
 * value unchanged.
 * @param {unknown} input - the parameter object.
 * @param {Object} [context] - model context; `supported` is the adapter answer,
 * `efforts` the levels the model offers, `maxTemperature` its top temperature,
 * `stored` the parameters already saved on the prompt.
 * @return {PromptStudioParams} the normalized parameter object.
 * @throws {PromptStudioUnprocessableError} naming the parameter.
 */
export function validateParams(
  input: unknown,
  context: {
    supported?: readonly string[];
    efforts?: readonly string[];
    maxTemperature?: number;
    stored?: PromptStudioParams;
  } = {}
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
      const stored = context.stored as Record<string, unknown> | undefined;
      if (
        stored &&
        Object.prototype.hasOwnProperty.call(stored, key) &&
        sameValue(stored[key], value)
      ) {
        out[key] = stored[key];
        continue;
      }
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
          if (
            context.stored &&
            sameValue(context.stored.temperature, number)
          ) {
            out[key] = number;
            break;
          }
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
        const effort = value.trim();
        if (
          context.efforts !== undefined &&
          !context.efforts.includes(effort)
        ) {
          if (
            context.stored &&
            sameValue(context.stored.reasoningEffort, effort)
          ) {
            out[key] = effort;
            break;
          }
          fail(key, "is not taken by the chosen model");
        }
        out[key] = effort;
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
