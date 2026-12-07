import type {
  LlmProviderDescriptor,
  LlmProviderSettingField,
} from "../../../../core/llm/decorators";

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

const SECRET_KEY = /(secret|token|password|passwd|api[_-]?key|credential|private[_-]?key|access[_-]?key)/i;

const FALLBACK_PROVIDER: LlmProviderDescriptor = {
  id: "deepseek",
  label: "DeepSeek",
  models: ["deepseek-chat", "deepseek-reasoner"],
  defaultModel: "deepseek-chat",
  order: 0,
};

export function isSecretKey(key: string): boolean {
  return SECRET_KEY.test(key);
}

export function providerList(
  providers: readonly LlmProviderDescriptor[] | undefined,
): LlmProviderDescriptor[] {
  const list = (providers ?? []).filter(
    (provider) => provider && provider.id && provider.models?.length,
  );
  const hasDeepSeek = list.some(
    (provider) =>
      provider.id === FALLBACK_PROVIDER.id ||
      (provider.models ?? []).includes("deepseek-chat"),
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
        name: model,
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
