import "reflect-metadata";
import {
  Model,
  type ModelArg,
  list,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { OperationKeys } from "@decaf-ts/db-decorators";
import { hideOn, uielement, uimodel } from "@decaf-ts/ui-decorators";
import { ProviderValidationError } from "../errors";

/**
 * @description Values of a model nobody has filled
 * @summary Read by the constructor of {@link CustomProviderModel}; a record stored without
 * `enabled` is an enabled model.
 * @const DEFAULT_CUSTOM_PROVIDER_MODEL
 */
export const DEFAULT_CUSTOM_PROVIDER_MODEL = { enabled: true } as const;

/**
 * @description One model of a provider
 * @summary Kept inside the row of its {@link CustomProvider}; it has no table.
 * Only an enabled model is offered; the order of the list is the order of preference.
 * `contextWindow` drives the pressure and the compaction of the sessions that run
 * it on that provider, `maxTokens` is sent as `max_tokens`, `reasoningEfforts` and
 * `reasoningParameters` shape the reasoning of a request, `vision` is only published
 * and `name` is only kept and shown.
 * The edit window draws it twice: the basic fields as a `create` form and, under "Advanced
 * settings", the advanced ones as an `update` form; each `@hideOn` leaves a field to the other.
 * @class CustomProviderModel
 * @extends Model
 * @category Providers
 */
@uimodel("ngx-decaf-crud-form")
@model()
export class CustomProviderModel extends Model {
  constructor(data?: ModelArg<CustomProviderModel>) {
    super(data);
    // As in `CustomProvider`: `@model()` writes the given `data` over the defaults afterwards.
    Object.assign(this, DEFAULT_CUSTOM_PROVIDER_MODEL);
  }

  /** Model id sent to the provider. */
  @required()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.ai.providers.modelId",
    type: "text",
  })
  @hideOn(OperationKeys.UPDATE)
  id!: string;

  /** Name shown to people. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.ai.providers.modelName",
    type: "text",
  })
  @hideOn(OperationKeys.UPDATE)
  name?: string;

  /** Size of the context window, in tokens. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.ai.providers.modelContextWindow",
    type: "number",
  })
  @hideOn(OperationKeys.UPDATE)
  contextWindow?: number;

  /** Longest answer, in tokens. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.ai.providers.modelMaxTokens",
    type: "number",
  })
  @hideOn(OperationKeys.UPDATE)
  maxTokens?: number;

  /**
   * Price of 1M input tokens. Optional, and only together with {@link outputPerMillion}: absent
   * means unknown, `0` is a free model.
   */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.ai.providers.modelInputPrice",
    type: "number",
  })
  @hideOn(OperationKeys.UPDATE)
  inputPerMillion?: number;

  /** Price of 1M output tokens; see {@link inputPerMillion}. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.ai.providers.modelOutputPrice",
    type: "number",
  })
  @hideOn(OperationKeys.UPDATE)
  outputPerMillion?: number;

  /** ISO 4217 code of the two prices; `USD` when none is given. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.ai.providers.modelCurrency",
    placeholder: "USD",
    type: "text",
    translatable: false,
  })
  @hideOn(OperationKeys.UPDATE)
  currency?: string;

  /** Whether the model is offered. */
  @required()
  @prop()
  enabled!: boolean;

  /** Whether the model takes images; absent means unknown. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.ai.providers.modelVision",
    // Without it the library shows a field hidden on CREATE as read-only text elsewhere.
    readonly: false,
    type: "checkbox",
  })
  @hideOn(OperationKeys.CREATE)
  vision?: boolean;

  /** Reasoning levels of the model, free text, low to high. */
  @prop()
  @list(() => String)
  @uielement("ngx-decaf-crud-field", {
    label: "harness.ai.providers.modelReasoningEfforts",
    // Without it the library shows a field hidden on CREATE as read-only text elsewhere.
    readonly: false,
    type: "textarea",
  })
  @hideOn(OperationKeys.CREATE)
  reasoningEfforts?: string[];

  /** Body parameters a level sends instead of `reasoning_effort`, by level. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.ai.providers.modelReasoningParameters",
    // Without it the library shows a field hidden on CREATE as read-only text elsewhere.
    readonly: false,
    type: "textarea",
  })
  @hideOn(OperationKeys.CREATE)
  reasoningParameters?: Record<string, Record<string, unknown>>;
}

/** The plain fields of a {@link CustomProviderModel}, as they travel in JSON. */
export type ProviderModelRecord = Pick<
  CustomProviderModel,
  | "id"
  | "name"
  | "contextWindow"
  | "maxTokens"
  | "inputPerMillion"
  | "outputPerMillion"
  | "currency"
  | "vision"
  | "reasoningEfforts"
  | "reasoningParameters"
> & {
  /** Left out of a record that is on. */
  enabled?: boolean;
};

/**
 * @description Model records of a stored or submitted list
 * @summary A row saved before the records existed holds plain ids: each reads as
 * `{ id }`. Empty fields are left out, `enabled` stays only when it is `false`, and the
 * instances become plain records.
 * @param {unknown} value - the list, or anything else.
 * @return {ProviderModelRecord[]} the records, in order; unusable entries are left out.
 * @function providerModelRecords
 * @category Providers
 */
export function providerModelRecords(value: unknown): ProviderModelRecord[] {
  return (Array.isArray(value) ? value : []).flatMap((entry) => {
    const {
      id,
      name,
      contextWindow,
      maxTokens,
      inputPerMillion,
      outputPerMillion,
      currency,
      enabled,
      vision,
      reasoningEfforts,
      reasoningParameters,
    } = (
      typeof entry === "string" ? { id: entry } : (entry ?? {})
    ) as Partial<ProviderModelRecord>;
    if (typeof id !== "string") return [];
    return [
      {
        id,
        ...(name ? { name } : {}),
        ...(contextWindow ? { contextWindow } : {}),
        ...(maxTokens ? { maxTokens } : {}),
        // `0` is a price: only an absent one is left out.
        ...(typeof inputPerMillion === "number" ? { inputPerMillion } : {}),
        ...(typeof outputPerMillion === "number" ? { outputPerMillion } : {}),
        ...(currency ? { currency } : {}),
        ...(enabled === false ? { enabled } : {}),
        ...(typeof vision === "boolean" ? { vision } : {}),
        ...(reasoningEfforts?.length
          ? { reasoningEfforts: [...reasoningEfforts] }
          : {}),
        ...(reasoningParameters && Object.keys(reasoningParameters).length
          ? { reasoningParameters }
          : {}),
      },
    ];
  });
}

/**
 * @description Keeps the stored model records and adds the listed ones that are unknown, off
 * @summary The rule of Settings and of the onboarding step for a provider that exists: a known
 * record keeps its name, context window, limits and switch; a new listed model is added off.
 * @param {unknown} stored - the model records of the provider.
 * @param {unknown} listed - the model records the provider listed.
 * @return {{ models: ProviderModelRecord[]; added: number }} the merged records and how many were added.
 * @function mergeProviderModels
 * @category Providers
 */
export function mergeProviderModels(
  stored: unknown,
  listed: unknown
): { models: ProviderModelRecord[]; added: number } {
  const base = providerModelRecords(stored).map((model) => {
    const original = (Array.isArray(stored) ? stored : []).find(
      (entry) => !!entry && typeof entry === "object" && (entry as { id?: unknown }).id === model.id
    ) as { enabled?: unknown } | undefined;
    return typeof original?.enabled === "boolean" ? { ...model, enabled: original.enabled } : model;
  });
  const known = new Set(base.map((model) => model.id));
  const added = providerModelRecords(listed)
    .filter((model) => !known.has(model.id))
    .map((model) => ({ ...model, enabled: false }));
  return { models: [...base, ...added], added: added.length };
}

/**
 * @description Marks the chosen model as on, adding it when no record has it yet
 * @summary Every other record keeps its switch as it was; the chosen one is the model the step
 * turns on and sets as the default.
 * @param {readonly ProviderModelRecord[]} models - the model records to keep.
 * @param {string} chosen - the chosen model id.
 * @return {ProviderModelRecord[]} the records with the chosen one enabled.
 * @function withChosenModel
 * @category Providers
 */
export function withChosenModel(
  models: readonly ProviderModelRecord[],
  chosen: string
): ProviderModelRecord[] {
  if (!chosen) return [...models];
  if (models.some((model) => model.id === chosen)) {
    return models.map((model) => (model.id === chosen ? { ...model, enabled: true } : { ...model }));
  }
  return [...models.map((model) => ({ ...model })), { id: chosen, enabled: true }];
}

/**
 * @description Reasoning levels typed as text
 * @summary One level per line or separated by commas, low to high.
 * @param {string} text - the typed text.
 * @return {string[] | undefined} the levels; `undefined` for a blank text.
 * @throws {ProviderValidationError} when a level repeats.
 * @function reasoningEffortsFromText
 * @category Providers
 */
export function reasoningEffortsFromText(text: unknown): string[] | undefined {
  const levels = String(text ?? "")
    .split(/[\n,]/)
    .map((level) => level.trim())
    .filter(Boolean);
  if (new Set(levels).size !== levels.length) {
    throw new ProviderValidationError("Each reasoning level can be listed only once");
  }
  return levels.length ? levels : undefined;
}

/**
 * @description Reasoning parameter mapping typed as text
 * @summary A JSON object with one object of body parameters per level.
 * @param {string} text - the typed text.
 * @return {Record<string, Record<string, unknown>> | undefined} the mapping; `undefined` for a blank text.
 * @throws {ProviderValidationError} when the text is not such an object.
 * @example
 * reasoningParametersFromText('{"high": {"thinking": true}}');
 * @function reasoningParametersFromText
 * @category Providers
 */
export function reasoningParametersFromText(
  text: unknown
): Record<string, Record<string, unknown>> | undefined {
  const typed = String(text ?? "").trim();
  if (!typed) return undefined;
  const plain = (value: unknown): boolean =>
    !!value && typeof value === "object" && !Array.isArray(value);
  let parsed: unknown;
  try {
    parsed = JSON.parse(typed);
  } catch {
    parsed = undefined;
  }
  if (!plain(parsed) || !Object.values(parsed as object).every(plain)) {
    throw new ProviderValidationError(
      'Write a JSON object with the parameters of each level, such as {"high": {"thinking": true}}'
    );
  }
  return parsed as Record<string, Record<string, unknown>>;
}
