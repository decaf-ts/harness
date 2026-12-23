/**
 * @module harness-terminal/ui/helpers/settings-section
 * @description Load and save of the Terminal section of the settings page.
 * @summary The values travel through `GET` and `PUT /terminal/settings`.
 */
import type { TerminalSettingsData } from "../../shared/live";
import { TerminalPtyClient, terminalSettingsFromValues } from "../transport/terminal-pty.client";

/** What the section asks of the application. */
export interface TerminalSettingsApi {
  readonly baseUrl: string;
  /** Bearer token, when configured. */
  readonly token?: string;
}

/** Settings the form was filled with; a save sends only what differs. */
let loaded: TerminalSettingsData | undefined;

const clientOf = ({ baseUrl, token }: TerminalSettingsApi): TerminalPtyClient =>
  new TerminalPtyClient(baseUrl, { token });

/**
 * @description Reads the values of the form
 * @param {TerminalSettingsApi} api - address and token of the application.
 * @returns {Promise<Record<string, unknown>>} the values given to the settings model.
 * @function loadTerminalSettings
 */
export async function loadTerminalSettings(api: TerminalSettingsApi): Promise<Record<string, unknown>> {
  loaded = await clientOf(api).getSettings();
  return { ...loaded };
}

/**
 * @description Saves the submitted values that differ from the loaded ones
 * @param {TerminalSettingsApi} api - address and token of the application.
 * @param {Record<string, unknown>} values - submitted form values.
 * @returns {Promise<void>} rejects with the text of the server when it refuses.
 * @function saveTerminalSettings
 */
export async function saveTerminalSettings(
  api: TerminalSettingsApi,
  values: Record<string, unknown>
): Promise<void> {
  loaded = await clientOf(api).saveSettings(terminalSettingsFromValues(values, loaded));
}
