/**
 * @module harness-terminal/shared/settings
 * @description Default values and reading of the terminal plugin settings.
 * @summary Pure helpers shared by the model, the server environment, the settings service and the client.
 */
import { valueOrDefault } from "@decaf-ts/harness-plugin-sdk/utils";
import type { TerminalSettingsData } from "./live";

/**
 * @description Default value of every field of the `TerminalSettings` row, with the fixed id of the only one
 * @summary The only place of these values: the model starts from them and the server environment
 * (`TERMINAL__*`) may replace them in the first row it creates, never later. An empty `shell`,
 * `shellArgs` or `fontFamily` means the default of the platform or of the application.
 * @const DEFAULT_TERMINAL_SETTINGS
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export const DEFAULT_TERMINAL_SETTINGS: Readonly<TerminalSettingsData> = {
  id: "terminal",
  enabled: true,
  questionsEnabled: true,
  questionTimeoutMs: 300_000,
  approvalEnabled: true,
  approvalTimeoutMs: 300_000,
  surfaceEnabled: true,
  agentTools: false,
  shell: "",
  shellArgs: "",
  fontFamily: "",
  fontSize: 12,
};

/**
 * @description Reads a stored row, giving the default to each field it does not hold
 * @param {Partial<TerminalSettingsData>} row - stored row; an older one may lack fields.
 * @return {TerminalSettingsData} the settings, with every field.
 * @function terminalSettingsOf
 * @memberOf module:harness-terminal
 */
export function terminalSettingsOf(row: Partial<TerminalSettingsData>): TerminalSettingsData {
  return Object.fromEntries(
    Object.entries(DEFAULT_TERMINAL_SETTINGS).map(([field, fallback]) => [
      field,
      valueOrDefault(row[field as keyof TerminalSettingsData], fallback),
    ])
  ) as unknown as TerminalSettingsData;
}
