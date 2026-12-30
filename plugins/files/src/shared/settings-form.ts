/**
 * @module harness-files/shared/settings-form
 * @description Values of the settings form drawn from {@link FilesSettings}.
 * @summary The form edits the list fields of the model as text; the row and the routes keep lists.
 */
import type { AtFileSettings, AtFileSettingsUpdate } from "./contracts";
import { normalizeIgnoreFiles, normalizeWorkspaceIgnoreFiles } from "./defaults";
import { DEFAULT_EXCLUDED_PATTERNS } from "./excluded-patterns";
import {
  idsToText,
  parseIdsText,
  parseIgnoreRulesText,
  parsePatternsText,
  parseWorkspaceIgnoreRulesText,
  patternsToText,
  rulesToText,
  workspaceRulesToText,
} from "./ignore-rules";

/** Form values of the settings: an absent field shows its default. */
export function filesFormValues(settings: AtFileSettings) {
  return {
    id: "files",
    enabled: settings.enabled,
    ignoreFiles: rulesToText(settings.ignoreFiles),
    ignoreFilesConfigured: settings.ignoreFilesConfigured === true,
    workspaceIgnoreFiles: workspaceRulesToText(settings.workspaceIgnoreFiles),
    ignorePastedMentions: settings.ignorePastedMentions !== false,
    excludedPatterns: patternsToText(settings.excludedPatterns ?? DEFAULT_EXCLUDED_PATTERNS),
    compactFolders: settings.compactFolders === true,
    gitGutter: settings.gitGutter !== false,
    pinnedApps: idsToText(settings.pinnedApps),
    openInPlace: settings.openInPlace === true,
    splitView: settings.splitView !== false,
    askUnsaved: settings.askUnsaved === true,
  };
}

/**
 * Updates that turn the stored settings into the submitted form values; unchanged fields give none.
 * `enabled` is not among them: the switch of the form turns the plugin itself on and off.
 * @throws {FilesValidationError} when the text of a list field is invalid.
 */
export function filesSettingsUpdates(
  values: Record<string, unknown>,
  current: AtFileSettings
): AtFileSettingsUpdate[] {
  const ignoreFiles = parseIgnoreRulesText(values["ignoreFiles"]);
  const workspaceIgnoreFiles = parseWorkspaceIgnoreRulesText(values["workspaceIgnoreFiles"]);
  const changes: [AtFileSettingsUpdate, unknown, unknown][] = [
    [
      { field: "ignoreFiles", value: ignoreFiles },
      normalizeIgnoreFiles(ignoreFiles),
      normalizeIgnoreFiles(current.ignoreFiles ?? []),
    ],
    [
      { field: "workspaceIgnoreFiles", value: workspaceIgnoreFiles },
      normalizeWorkspaceIgnoreFiles(workspaceIgnoreFiles),
      normalizeWorkspaceIgnoreFiles(current.workspaceIgnoreFiles ?? []),
    ],
  ];
  const add = (update: AtFileSettingsUpdate, stored: unknown): void => {
    changes.push([update, update.value, stored]);
  };
  add(
    { field: "ignorePastedMentions", value: values["ignorePastedMentions"] === true },
    current.ignorePastedMentions !== false
  );
  add(
    { field: "excludedPatterns", value: parsePatternsText(values["excludedPatterns"]) },
    current.excludedPatterns ?? DEFAULT_EXCLUDED_PATTERNS
  );
  add(
    { field: "compactFolders", value: values["compactFolders"] === true },
    current.compactFolders === true
  );
  add({ field: "gitGutter", value: values["gitGutter"] !== false }, current.gitGutter !== false);
  add({ field: "pinnedApps", value: parseIdsText(values["pinnedApps"]) }, current.pinnedApps ?? []);
  add({ field: "openInPlace", value: values["openInPlace"] === true }, current.openInPlace === true);
  add({ field: "splitView", value: values["splitView"] !== false }, current.splitView !== false);
  add({ field: "askUnsaved", value: values["askUnsaved"] === true }, current.askUnsaved === true);
  return changes
    .filter(([, next, stored]) => JSON.stringify(next) !== JSON.stringify(stored))
    .map(([update]) => update);
}
