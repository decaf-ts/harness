/**
 * @module shared/settings/validation
 * @description Formatting helpers for server validation failures shown in the settings forms.
 * @summary Unwraps the client request error text to the server's validation detail and maps
 * field-prefixed validation messages to the settings model property whose row should show the
 * error.
 */

/** Maps a server validation message prefix to its settings model property. */
const VALIDATION_FIELD_PREFIXES: ReadonlyArray<readonly [string, string]> = [
  ["workFolder", "Work folder"],
  ["turnRailThreshold", "Turn rail threshold"],
  ["heroHeadline", "Hero headline"],
  ["heroBadge", "Hero badge"],
  ["harnessName", "Harness name"],
  ["appTitle", "Application title"],
  ["sidebarCollapse", "sidebarCollapse"],
  ["sidebarActions", "sidebarActions"],
  ["defaultEditor", "defaultEditor"],
  ["catalogDescriptionMaxLength", "catalogDescriptionMaxLength"],
  ["excludedSkills", "excludedSkills"],
  ["customRoots", "customRoots"],
  ["watch", "watch"],
  ["sessionPermission", "sessionPermission"],
  ["language", "language"],
  ["fontSize", "fontSize"],
  ["wideFontSize", "wideFontSize"],
  ["workDetail", "workDetail"],
  ["busySend", "busySend"],
  ["sideMenu", "sideMenu"],
  ["connection", "connection"],
  ["commandEnvFilter", "commandEnvFilter"],
  ["onboarding", "onboarding"],
  ["closeToTray", "closeToTray"],
  ["startWithComputer", "startWithComputer"],
  ["videoAcceleration", "videoAcceleration"],
  ["sessionDays", "sessionDays"],
];

/**
 * @description Extract the server validation detail from an unknown error
 * @summary Removes the `Harness REST <METHOD> <path> failed:` wrapper, the
 * trailing `(HTTP <status>)` suffix and the decaf `[Name][status]` prefix.
 * @param {unknown} error - thrown error or message.
 * @return {string} the user-facing validation message.
 * @function formatValidationError
 */
export function formatValidationError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const unwrapped = raw.replace(/^\[[^\]]+\]\[\d+\]\s*/, "");
  const match = /^Harness REST \w+ .+ failed: ([\s\S]*) \(HTTP \d+\)$/.exec(
    unwrapped
  );
  const detail = match ? match[1] : unwrapped;
  return detail.replace(/^\[[^\]]+\]\[\d+\]\s*/, "").trim() || raw;
}

/**
 * @description Resolve which settings row a server validation message belongs to
 * @param {string} message - formatted validation message.
 * @return {string | null} the model property name, or `null` when it is not field-scoped.
 * @function validationFieldForMessage
 */
export function validationFieldForMessage(message: string): string | null {
  const normalized = message.trim().toLowerCase();
  for (const [field, prefix] of VALIDATION_FIELD_PREFIXES) {
    if (normalized.startsWith(prefix.toLowerCase())) return field;
  }
  return null;
}
