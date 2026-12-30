/**
 * @module harness-workspaces/ui/helpers/settings-section
 * @description The Workspace group of the settings page: load and save of {@link WorkspaceSettings}.
 */
import type { HarnessReads } from "@decaf-ts/harness/shared";
import { providerModelOptions } from "@decaf-ts/harness-plugin-sdk/utils";
import { OpenInAppClient } from "@decaf-ts/harness-open-in-app/ui/shell";
import {
  decodeProviderModel,
  encodeProviderModel,
  setEditorOptionsFromApps,
  setProviderModelOptions,
  WorkspaceSettings,
} from "../../shared/models/WorkspaceSettings";
import type { WorkspaceSettingsValues } from "../../shared/settings";

/** Fields drawn in the Workspace group, and the only ones it saves: the value of another screen may be newer than the form. */
export const WORKSPACE_GROUP_FIELDS = [
  "defaultModel",
  "defaultEditor",
  "sidebarCollapse",
  "sidebarActions",
  "workFolder",
  "turnRailThreshold",
] as const satisfies readonly (keyof WorkspaceSettingsValues | "defaultModel")[];

/** Fields drawn in Settings > Archived conversations. */
export const ARCHIVED_SETTINGS_FIELDS = ["deleteConversations", "autoArchive", "archiveRetention"] as const satisfies readonly (keyof WorkspaceSettingsValues)[];

/** What the group reads from the server. */
export interface WorkspaceSettingsApi {
  workspaceSettings(): Promise<WorkspaceSettingsValues>;
  aiProviders(): Promise<{ readonly id: string; readonly label?: string; readonly models?: readonly string[] }[]>;
  providerDefault(): Promise<{ provider: string; model: string } | null>;
  /** Address of the harness server that serves the editors of this computer. */
  baseUrl: string;
  /** Bearer token of the application, when there is one. */
  token?: string;
  /** In-memory read cache of the page; the applications read goes through it when given. */
  reads?: HarnessReads;
}

/** Store of the application that saves the group and updates every open screen. */
export interface WorkspaceSettingsStore {
  saveWorkspace(values: Partial<WorkspaceSettingsValues>): Promise<unknown>;
  saveDefaultProvider(provider: string, model: string): Promise<void>;
}

async function load(api: WorkspaceSettingsApi): Promise<Record<string, unknown>> {
  // Independent reads: all start before any answer, so no one waits for another.
  const apps = new OpenInAppClient(api.baseUrl, {
    token: api.token,
    ...(api.reads ? { reads: api.reads } : {}),
  })
    .apps()
    .catch(() => undefined);
  const [values, providers, selected, found] = await Promise.all([
    api.workspaceSettings(),
    api.aiProviders().catch(() => []),
    api.providerDefault().catch(() => null),
    apps,
  ]);
  const defaultModel = selected ? encodeProviderModel(selected.provider, selected.model) : "";
  setProviderModelOptions(
    providerModelOptions(providers, encodeProviderModel, {
      // A stored pick the catalogue no longer lists stays visible.
      stored: selected && { value: defaultModel, text: `${selected.provider} / ${selected.model}` },
    })
  );
  setEditorOptionsFromApps(Array.isArray(found) ? found : []);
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
      // The default model is kept by the providers, below.
      WORKSPACE_GROUP_FIELDS.filter((field) => field !== "defaultModel").map((field) => [field, values[field]])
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
  fields: WORKSPACE_GROUP_FIELDS,
  autosave: true,
  load,
  save,
} as const;
