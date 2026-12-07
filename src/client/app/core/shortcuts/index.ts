export {
  bindingKey,
  isWebBindingAllowed,
  normalizeBinding,
  presentBinding,
  type NormalizedBinding,
  type ShortcutBinding,
  type ShortcutCommandId,
  type ShortcutModifier,
  type ShortcutPlatform,
  type ShortcutProfile,
  type ShortcutRuntime,
} from "./binding";
export {
  bindingIssue,
  editShortcutDocument,
  effectiveShortcuts,
  overlappingBindings,
  parseBinding,
  parseShortcutDefinitions,
  parseShortcutDocument,
  parseShortcutEdit,
  resolveShortcutDefault,
  type BindingIssue,
  type EffectiveShortcut,
  type ShortcutDefinition,
  type ShortcutDocument,
  type ShortcutEdit,
} from "./configuration";
export {
  initialShortcutConfig,
  randomShortcutId,
  ShortcutPersistence,
  type DesktopShortcutsApi,
  type ShortcutConfigSnapshot,
  type ShortcutRevision,
  type ShortcutSaveResult,
  type ShortcutStorage,
} from "./persistence";
export { ShortcutRegistry } from "./registry";
export { detectEnvironment, installKeyboard } from "./dom";
export {
  SHORTCUT_STORAGE_KEY,
  desktopShortcutStorage,
  webShortcutStorage,
} from "./storage";
export type {
  DesktopKeyboardApi,
  DesktopShortcutInput,
} from "./native";
export type {
  ShortcutCatalogEntry,
  ShortcutCommand,
  ShortcutContext,
  ShortcutFixedCatalogEntry,
  ShortcutFixedCommand,
  ShortcutFixedInput,
  ShortcutGesture,
  ShortcutRegion,
  ShortcutResolution,
  Shortcuts,
} from "./types";
