/**
 * @module harness-workspaces/ui/helpers/settings-section
 * @description The Workspace group of the settings page: load and save of {@link WorkspaceSettings}.
 */
import { providerModelOptions } from "@decaf-ts/harness-plugin-sdk/utils";
import {
  decodeProviderModel,
  encodeProviderModel,
  setEditorOptionsFromApps,
  setProviderModelOptions,
  WorkspaceSettings,
  type OpenWithAppRow,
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
  const defaultModel = selected ? encodeProviderModel(selected.provider, selected.model) : "";
  setProviderModelOptions(
    providerModelOptions(providers, encodeProviderModel, {
      // A stored pick the catalogue no longer lists stays visible.
      stored: selected && { value: defaultModel, text: `${selected.provider} / ${selected.model}` },
    })
  );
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
    Object.fromEntries(
      // The PIN length is saved by its own row: the value of the form is the one of when it was opened.
      WORKSPACE_SETTINGS_FIELDS.filter((field) => field !== "approvalPinLength").map((field) => [field, values[field]])
    )
  );
  const selected = decodeProviderModel(values["defaultModel"]);
  if (selected) await store.saveDefaultProvider(selected.provider, selected.model);
}

/**
 * The Workspace group, a card under the general settings. It has no `settings` on the plugin class: that would give it
 * a section of its own too.
 */
export const WORKSPACE_SECTION = {
  key: "workspace",
  label: "settings.general.sections.workspace",
  heading: "settings.general.sections.workspace",
  model: WorkspaceSettings,
  autosave: true,
  load,
  save,
} as const;
