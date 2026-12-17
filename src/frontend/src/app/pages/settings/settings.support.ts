import {
  DEFAULT_MODEL_FOR,
  LLM_MODEL_CATALOG,
  findCatalogModel,
  type LlmProviderDescriptor,
  type LlmProviderSettingField,
} from "@decaf-ts/harness/shared";

export const SECRET_MASK = "••••••••";

export interface HarnessModelOption {
  id: string;
  name: string;
  provider: string;
  providerLabel: string;
  description?: string;
}

export interface HarnessSecretEntry {
  path: string;
}

export interface RedactedSettings {
  values: Record<string, unknown>;
  secrets: HarnessSecretEntry[];
}

const SECRET_KEY =
  /(secret|token|password|passwd|passphrase|api[_-]?key|credential|private[_-]?key|access[_-]?key|authorization|cookie|bearer|session[_-]?key)/i;

const SECRET_KEY_SEGMENTS = new Set(["key", "pin", "seed"]);

function keySegments(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((segment) => segment.toLowerCase());
}

const FALLBACK_PROVIDER: LlmProviderDescriptor = {
  id: "deepseek",
  label: "DeepSeek",
  models: LLM_MODEL_CATALOG.map((model) => model.id),
  defaultModel: DEFAULT_MODEL_FOR["deepseek"],
  order: 0,
};

/**
 * @description Checks whether a settings key holds a secret value
 * @summary Case-insensitively matches secret-like key names including
 * `secret`, `token`, `password`/`passwd`/`passphrase`, `api_key`/`apiKey`,
 * `credential`, `private_key`, `access_key`, `authorization`, `cookie`,
 * `bearer`, and `session_key`, plus `key`, `pin`, or `seed` as lowercase
 * segments split on camelCase/acronym boundaries and non-alphanumeric
 * delimiters such as `.`, `_`, and `-` (for example `sshKey`, `pinCode`, and
 * `seedPhrase`). Used by settings redaction and the session panel to keep
 * secret values out of displayed and persisted projections.
 * @param {string} key - the settings key to test.
 * @returns {boolean} `true` when the key name indicates a secret value.
 * @function isSecretKey
 * @category Client
 */
export function isSecretKey(key: string): boolean {
  return (
    SECRET_KEY.test(key) ||
    keySegments(key).some((segment) => SECRET_KEY_SEGMENTS.has(segment))
  );
}

export function providerList(
  providers: readonly LlmProviderDescriptor[] | undefined,
): LlmProviderDescriptor[] {
  const list = (providers ?? []).filter(
    (provider) => provider && provider.id && provider.models?.length,
  );
  const catalogModels = new Set(LLM_MODEL_CATALOG.map((model) => model.id));
  const hasDeepSeek = list.some(
    (provider) =>
      provider.id === FALLBACK_PROVIDER.id ||
      (provider.models ?? []).some((model) => catalogModels.has(model)),
  );
  const combined = hasDeepSeek ? list : [FALLBACK_PROVIDER, ...list];
  return [...combined].sort((left, right) => {
    const leftOrder = left.order ?? Number.MAX_SAFE_INTEGER;
    const rightOrder = right.order ?? Number.MAX_SAFE_INTEGER;
    if (leftOrder !== rightOrder) return leftOrder - rightOrder;
    return (left.label ?? left.id).localeCompare(right.label ?? right.id);
  });
}

export function collectModelOptions(
  providers: readonly LlmProviderDescriptor[] | undefined,
  currentModel?: string | null,
): HarnessModelOption[] {
  const options: HarnessModelOption[] = [];
  const seen = new Set<string>();
  for (const provider of providerList(providers)) {
    const providerLabel = provider.label ?? provider.id;
    for (const model of provider.models ?? []) {
      if (seen.has(model)) continue;
      seen.add(model);
      options.push({
        id: model,
        name: findCatalogModel(model)?.name ?? model,
        provider: provider.id,
        providerLabel,
      });
    }
  }
  if (typeof currentModel === "string" && currentModel.length && !seen.has(currentModel)) {
    seen.add(currentModel);
    options.push({
      id: currentModel,
      name: currentModel,
      provider: "custom",
      providerLabel: "Custom",
    });
  }
  return options;
}

export function findModelOption(
  providers: readonly LlmProviderDescriptor[] | undefined,
  model: string | null | undefined,
): HarnessModelOption | undefined {
  if (!model) return undefined;
  return collectModelOptions(providers, model).find((option) => option.id === model);
}

export function providerSecretFields(
  provider: LlmProviderDescriptor | null | undefined,
): LlmProviderSettingField[] {
  const fields = provider?.settings?.fields ?? [];
  return fields.filter((field) => field.type === "secret");
}

/**
 * @description Builds a secret-free copy of a settings document
 * @summary Recursively walks objects and arrays and omits every entry whose key
 * matches {@link isSecretKey} at any depth. Non-secret values are copied
 * unchanged; each omitted entry is recorded in `secrets` as a path only (dotted
 * object path, with `[]` marking array traversal), never its value. Nullish
 * input yields empty `values` and `secrets`.
 * @param {Record<string, unknown>|null|undefined} values - settings document to redact.
 * @returns {RedactedSettings} the safe copy plus secret paths.
 * @function redactSettings
 * @category Client
 */
export function redactSettings(values: Record<string, unknown> | null | undefined): RedactedSettings {
  const secrets: HarnessSecretEntry[] = [];
  const redactValue = (value: unknown, path: string): unknown => {
    if (Array.isArray(value)) {
      return value.map((entry) => redactValue(entry, `${path}[]`));
    }
    if (value && typeof value === "object") {
      const safe: Record<string, unknown> = {};
      for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
        const childPath = path ? `${path}.${key}` : key;
        if (isSecretKey(key)) {
          secrets.push({ path: childPath });
          continue;
        }
        safe[key] = redactValue(entry, childPath);
      }
      return safe;
    }
    return value;
  };
  return {
    values: redactValue(values ?? {}, "") as Record<string, unknown>,
    secrets,
  };
}

export function readString(
  values: Record<string, unknown>,
  key: string,
  fallback: string,
): string {
  const value = values[key];
  return typeof value === "string" && value.length ? value : fallback;
}

export function readNestedString(
  values: Record<string, unknown>,
  path: readonly string[],
  fallback: string,
): string {
  let current: unknown = values;
  for (const key of path) {
    if (!current || typeof current !== "object") return fallback;
    current = (current as Record<string, unknown>)[key];
  }
  return typeof current === "string" && current.length ? current : fallback;
}

export function readBoolean(
  values: Record<string, unknown>,
  key: string,
  fallback: boolean,
): boolean {
  const value = values[key];
  return typeof value === "boolean" ? value : fallback;
}

export function buildAccountSummary(
  providers: readonly LlmProviderDescriptor[] | undefined,
  model: string | null | undefined,
): { providerId: string; providerLabel: string; baseUrl: string } {
  const option = findModelOption(providers, model);
  const list = providerList(providers);
  const provider =
    list.find((entry) => entry.id === option?.provider) ??
    (!option && list.length ? list[0] : undefined);
  return {
    providerId: option?.provider ?? provider?.id ?? "custom",
    providerLabel: option?.providerLabel ?? provider?.label ?? provider?.id ?? "Custom",
    baseUrl: provider?.baseUrl ?? "",
  };
}
