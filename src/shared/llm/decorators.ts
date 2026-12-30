import "reflect-metadata";
import { Metadata, type Constructor } from "@decaf-ts/decoration";
import { LlmServiceError } from "../errors";

export const LLM_PROVIDER_CONTRIBUTION_KIND = "llm-provider";

const LLM_PROVIDER_KEY = Metadata.key("harness", "llm-provider");

/**
 * @description Constructor of an LLM provider service contributed by decoration
 * @summary Kept structural with an untyped return
 * (`new (...args: any[]) => any`) because this module lives in `src/shared/`,
 * which must not import the core `LlmService` type or the Node runtime; the
 * core `LlmSelector` narrows the constructed instance to `BaseLlmService`.
 * @typedef LlmProviderServiceConstructor
 * @category LLM
 */
export type LlmProviderServiceConstructor = new (...args: any[]) => any;

export type LlmProviderSettingFieldType =
  | "string"
  | "number"
  | "boolean"
  | "select"
  | "secret";

export interface LlmProviderSettingOption {
  value: string;
  label?: string;
}

export interface LlmProviderSettingField {
  key: string;
  label: string;
  type?: LlmProviderSettingFieldType;
  required?: boolean;
  default?: unknown;
  options?: LlmProviderSettingOption[];
  envVar?: string;
  placeholder?: string;
  description?: string;
}

export interface LlmProviderSettings {
  fields: LlmProviderSettingField[];
}

/**
 * @description What a provider declares for one of its models
 * @summary Carried by a contribution and by the request configuration, keyed by model id.
 * @interface LlmModelSettings
 * @category Llm
 */
export interface LlmModelSettings {
  /** Reasoning levels of the model, low to high. */
  efforts?: string[];
  /** Body parameters a level sends instead of `reasoning_effort`, by level. */
  reasoningParameters?: Record<string, Record<string, unknown>>;
  /** Longest answer of the model; the request sends it as `max_tokens`. */
  maxTokens?: number;
  /** Context window of the model, when the provider states it. */
  contextWindow?: number;
  /** Whether the model takes images; absent when unknown. */
  vision?: boolean;
}

export interface LlmProviderDescriptor {
  id: string;
  models: string[];
  /** Model ids that advertise a faster service tier; the Fast mode row shows only for these. */
  fastModels?: string[];
  /**
   * Reasoning efforts every model of the provider accepts; absent when it takes none, or when
   * its models declare their own in {@link modelCapabilities}.
   */
  efforts?: string[];
  /** Reasoning efforts, vision and context window of the models that declare them, by model id. */
  modelCapabilities?: Record<
    string,
    Pick<LlmModelSettings, "efforts" | "vision"> & { contextWindow?: number }
  >;
  label?: string;
  description?: string;
  defaultModel?: string;
  baseUrl?: string;
  order?: number;
  pluginId?: string;
  /**
   * True when the provider is a program of this computer that runs its own
   * tools, so the tool schemas and the tool list of a turn do not reach it.
   */
  ownTools?: boolean;
  /**
   * True when the provider is a program of this computer that can call tools of the harness in
   * the same process (the `task_*` tools of a team and `skill`).
   */
  hostTools?: boolean;
  /**
   * Set on the `GET /ai/providers` list for the active provider so clients can
   * default to its model; omitted on every other descriptor.
   */
  active?: boolean;
  settings?: LlmProviderSettings;
}

export interface LlmProviderContribution extends LlmProviderDescriptor {
  kind: typeof LLM_PROVIDER_CONTRIBUTION_KIND;
  service?: LlmProviderServiceConstructor;
  /** Context window in tokens of the models that declare one, by model id. */
  contextWindows?: Record<string, number>;
  /** Levels, parameters, output limit and vision of the models that declare them, by model id. */
  modelSettings?: Record<string, LlmModelSettings>;
}

export type LlmProviderOptions = Omit<LlmProviderDescriptor, "pluginId" | "active">;

const SETTING_TYPES: readonly LlmProviderSettingFieldType[] = [
  "string",
  "number",
  "boolean",
  "select",
  "secret",
];

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim().length) {
    throw new LlmServiceError(
      `@llmProvider requires "${field}" to be a non-empty string`
    );
  }
  return value;
}

function optionalString(value: unknown, field: string): string | undefined {
  if (typeof value === "undefined") return undefined;
  return requiredString(value, field);
}

function normalizeModels(value: unknown, defaultModel?: string): string[] {
  if (!Array.isArray(value) || !value.length) {
    throw new LlmServiceError(
      '@llmProvider requires "models" to be a non-empty array of strings'
    );
  }
  const seen = new Set<string>();
  const models = value.map((entry, index) => {
    const model = requiredString(entry, `models[${index}]`);
    if (seen.has(model)) {
      throw new LlmServiceError(
        `@llmProvider model "${model}" is declared more than once`
      );
    }
    seen.add(model);
    return model;
  });
  if (defaultModel && !seen.has(defaultModel)) {
    throw new LlmServiceError(
      `@llmProvider defaultModel "${defaultModel}" must be one of the declared models`
    );
  }
  return models;
}

function normalizeFastModels(value: unknown): string[] | undefined {
  if (typeof value === "undefined") return undefined;
  if (!Array.isArray(value)) {
    throw new LlmServiceError('@llmProvider requires "fastModels" to be an array of strings');
  }
  return value.map((entry, index) => requiredString(entry, `fastModels[${index}]`));
}

function normalizeSettings(value: unknown): LlmProviderSettings | undefined {
  if (typeof value === "undefined") return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new LlmServiceError('@llmProvider requires "settings" to be an object');
  }
  const fields = (value as LlmProviderSettings).fields;
  if (!Array.isArray(fields) || !fields.length) {
    throw new LlmServiceError(
      '@llmProvider requires "settings.fields" to be a non-empty array'
    );
  }
  const seen = new Set<string>();
  return {
    fields: fields.map((field, index) => {
      if (!field || typeof field !== "object" || Array.isArray(field)) {
        throw new LlmServiceError(
          `@llmProvider settings.fields[${index}] must be an object`
        );
      }
      const key = requiredString(field.key, `settings.fields[${index}].key`);
      if (seen.has(key)) {
        throw new LlmServiceError(
          `@llmProvider settings field "${key}" is declared more than once`
        );
      }
      seen.add(key);
      const type = field.type ?? "string";
      if (!SETTING_TYPES.includes(type)) {
        throw new LlmServiceError(
          `@llmProvider settings field "${key}" has unknown type "${String(type)}"`
        );
      }
      const isSecret = type === "secret";
      if (isSecret && typeof field.default !== "undefined") {
        throw new LlmServiceError(
          `@llmProvider settings field "${key}" is type "secret" and must not declare a default`
        );
      }
      return {
        key,
        label: requiredString(
          field.label,
          `settings.fields[${index}].label`
        ),
        type,
        ...(typeof field.required === "boolean"
          ? { required: field.required }
          : {}),
        ...(!isSecret && typeof field.default !== "undefined"
          ? { default: field.default }
          : {}),
        ...(Array.isArray(field.options)
          ? {
              options: field.options.map((option, optionIndex) => ({
                value: requiredString(
                  option?.value,
                  `settings.fields[${index}].options[${optionIndex}].value`
                ),
                ...(typeof option?.label === "string"
                  ? { label: option.label }
                  : {}),
              })),
            }
          : {}),
        ...(optionalString(field.envVar, `settings.fields[${index}].envVar`)
          ? { envVar: field.envVar }
          : {}),
        ...(!isSecret &&
        optionalString(
          field.placeholder,
          `settings.fields[${index}].placeholder`
        )
          ? { placeholder: field.placeholder }
          : {}),
        ...(optionalString(
          field.description,
          `settings.fields[${index}].description`
        )
          ? { description: field.description }
          : {}),
      };
    }),
  };
}

export function llmProvider(options: LlmProviderOptions): ClassDecorator {
  const id = requiredString(options.id, "id");
  const defaultModel = optionalString(options.defaultModel, "defaultModel");
  const models = normalizeModels(options.models, defaultModel);
  const fastModels = normalizeFastModels(options.fastModels);
  const contribution: Omit<LlmProviderContribution, "service"> = {
    kind: LLM_PROVIDER_CONTRIBUTION_KIND,
    id,
    models,
    ...(fastModels ? { fastModels } : {}),
    ...(options.label ? { label: options.label } : {}),
    ...(options.description ? { description: options.description } : {}),
    ...(defaultModel ? { defaultModel } : {}),
    ...(options.baseUrl ? { baseUrl: options.baseUrl } : {}),
    ...(typeof options.order === "number" ? { order: options.order } : {}),
    ...(options.ownTools === true ? { ownTools: true } : {}),
    ...(options.hostTools === true ? { hostTools: true } : {}),
    ...(options.settings ? { settings: normalizeSettings(options.settings) } : {}),
  };

  return function llmProviderDecorator(target) {
    const stored: LlmProviderContribution = {
      ...contribution,
      service: target as unknown as LlmProviderServiceConstructor,
    };
    Metadata.set(target as never, LLM_PROVIDER_KEY, stored);
    return target;
  };
}

export function collectLlmProviderContributions(
  target: object | Constructor
): LlmProviderContribution[] {
  if (typeof target !== "function") {
    if (!target || typeof target !== "object") return [];
    return collectLlmProviderContributions(
      (target as { constructor: Constructor }).constructor
    );
  }
  const value = Metadata.get(target as never, LLM_PROVIDER_KEY);
  return value && typeof value === "object"
    ? [{ ...(value as LlmProviderContribution) }]
    : [];
}

export function isLlmProviderDecorated(target: object | Constructor): boolean {
  return collectLlmProviderContributions(target).length > 0;
}
