/**
 * @module harness-workspaces/ui/helpers/settings-section
 * @description The Workspace group of the settings page: load and save of {@link WorkspaceSettings}.
 */
import {
  decodeProviderModel,
  encodeProviderModel,
  setEditorOptionsFromApps,
  setProviderModelOptions,
  type OpenWithAppRow,
  type ProviderModelOption,
} from "../../shared/models/WorkspaceSettings";
import { WORKSPACE_SETTINGS_FIELDS, type WorkspaceSettingsValues } from "../../shared/settings";

/** What the group reads from the server. */
export interface WorkspaceSettingsApi {
  workspaceSettings(): Promise<WorkspaceSettingsValues>;
  aiProviders(): Promise<{ readonly id: string; readonly label?: string; readonly models?: readonly string[] }[]>;
  providerDefault(): Promise<{ provider: string; model: string } | null>;
  openWithApps(options?: { quiet?: boolean }): Promise<{ readonly apps: readonly OpenWithAppRow[] }>;
}

/** Store of the application that saves the group and updates every open screen. */
export interface WorkspaceSettingsStore {
  saveWorkspace(values: Partial<WorkspaceSettingsValues>): Promise<unknown>;
  saveDefaultProvider(provider: string, model: string): Promise<void>;
}

async function load(api: WorkspaceSettingsApi): Promise<Record<string, unknown>> {
  const values = await api.workspaceSettings();
  const providers = await api.aiProviders().catch(() => []);
  const selected = await api.providerDefault().catch(() => null);
  const options: ProviderModelOption[] = [];
  for (const provider of Array.isArray(providers) ? providers : []) {
    for (const model of provider.models ?? []) {
      options.push({
        value: encodeProviderModel(provider.id, model),
        text: `${provider.label ?? provider.id} / ${model}`,
      });
    }
  }
  const defaultModel = selected ? encodeProviderModel(selected.provider, selected.model) : "";
  // A stored pick the catalogue no longer lists stays visible.
  if (selected && !options.some((option) => option.value === defaultModel)) {
    options.push({ value: defaultModel, text: `${selected.provider} / ${selected.model}` });
  }
  setProviderModelOptions(options);
  const openWith = await api.openWithApps({ quiet: true }).catch(() => undefined);
  setEditorOptionsFromApps(Array.isArray(openWith?.apps) ? openWith.apps : []);
  return { ...values, defaultModel, defaultEditor: values.defaultEditor ?? "" };
}

async function save(
  _api: unknown,
  values: Record<string, unknown>,
  store: WorkspaceSettingsStore
): Promise<void> {
  // The server validates the values, so that its message shows in the row of the field.
  await store.saveWorkspace(
    Object.fromEntries(WORKSPACE_SETTINGS_FIELDS.map((field) => [field, values[field]]))
  );
  const selected = decodeProviderModel(values["defaultModel"]);
  if (selected) await store.saveDefaultProvider(selected.provider, selected.model);
}

/** The Workspace group, drawn under the general settings. */
export const WORKSPACE_SECTION = {
  key: "workspace",
  label: "settings.general.sections.workspace",
  load,
  save,
} as const;
