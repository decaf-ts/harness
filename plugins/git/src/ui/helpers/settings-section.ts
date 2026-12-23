/**
 * @module harness-git/ui/helpers/settings-section
 * @description Load and save of the Git section of the settings page.
 * @summary The values travel through the plugin configuration (`GET /plugins`, `POST /plugins/git/config`).
 */
import { HarnessError } from "@decaf-ts/harness/shared";
import { failureReason, providerModelOptions } from "@decaf-ts/harness-plugin-sdk/utils";
import { setGitCommitModelOptions } from "../../shared/models/GitSettings";
import { normalizeGitSettings } from "../../shared/settings";

/** One plugin of `GET /plugins`, as far as the section reads it. */
interface PluginStatusRow {
  readonly id?: string;
  readonly name?: string;
  readonly enabled?: boolean;
  readonly config?: { readonly current?: Record<string, unknown> };
}

/** What the section asks of the application. */
export interface GitSettingsApi {
  readonly baseUrl: string;
  /** Bearer token, when configured. */
  readonly token?: string;
  pluginStatuses(): Promise<readonly PluginStatusRow[]>;
  aiProviders(): Promise<unknown>;
}

/**
 * @description Reads the values of the form and the models its select offers
 * @param {GitSettingsApi} api - requests of the application.
 * @returns {Promise<Record<string, unknown>>} the values given to the settings model.
 * @function loadGitSettings
 */
export async function loadGitSettings(api: GitSettingsApi): Promise<Record<string, unknown>> {
  const statuses = await api.pluginStatuses().catch(() => []);
  const status = statuses.find((row) => row.id === "git" || row.name === "@decaf-ts/harness-git");
  const providers = await api.aiProviders().catch(() => []);
  const settings = normalizeGitSettings(status?.config?.current);
  setGitCommitModelOptions(
    providerModelOptions(providers, (provider, model) => `${provider}/${model}`, {
      defaultText: "harness.git.settings.commitModel.options.default",
      // A stored pick the catalogue no longer lists stays visible and selectable.
      stored: settings.commitModel,
    })
  );
  return {
    id: "git",
    enabled: status?.enabled !== false,
    ...settings,
  };
}

/**
 * @description Saves the submitted values as the plugin configuration
 * @summary Only the fields of the configuration are sent: the server refuses any other.
 * @param {GitSettingsApi} api - address and token of the application.
 * @param {Record<string, unknown>} values - submitted form values.
 * @returns {Promise<void>} rejects with the text of the server when it refuses.
 * @function saveGitSettings
 */
export async function saveGitSettings(
  { baseUrl, token }: Pick<GitSettingsApi, "baseUrl" | "token">,
  values: Record<string, unknown>
): Promise<void> {
  const config = normalizeGitSettings(values);
  // Normalizing would replace a refused folder by the default and report success: the server
  // gets the typed text and refuses it.
  if (typeof values["worktreesPath"] === "string") config.worktreesPath = values["worktreesPath"];
  const response = await fetch(`${baseUrl}/plugins/git/config`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ config, merge: true }),
  });
  if (response.ok) return;
  let message = `Could not save the Git settings (${response.status})`;
  try {
    message = failureReason(await response.json()) ?? message;
  } catch {
    // Keep the status message when the body is not JSON.
  }
  throw new HarnessError(message, "ValidationError", response.status);
}
