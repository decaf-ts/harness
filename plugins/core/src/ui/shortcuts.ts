/**
 * @module harness-core/ui/shortcuts
 * @description Contract of the keyboard shortcuts between the application and the plugins.
 * @summary Each plugin declares its own shortcuts in `HarnessPlugin.shortcuts`. The application gives
 * the registry of what is in force through {@link HARNESS_SHORTCUTS}: the settings screen lists its
 * rows and changes keys there, and a handler that must stay where it is asks it for its key.
 */
import { InjectionToken, type Signal } from "@angular/core";

/** Platform whose symbols the keys use. */
export type HarnessShortcutPlatform = "macos" | "windows" | "linux";

/** Modifier of a shortcut; `primary` is Cmd on macOS and Ctrl elsewhere. */
export type HarnessShortcutModifier = "primary" | "control" | "alt" | "shift" | "meta";

/** One key combination. */
export interface HarnessShortcutBinding {
  readonly code: string;
  readonly secondCode?: string;
  readonly modifiers: readonly HarnessShortcutModifier[];
}

/** Profiles of the default binding, keyed `web:linux`, `desktop:macos`, ... */
export type HarnessShortcutDefaults = Readonly<Record<string, HarnessShortcutBinding>>;

/** A shortcut declared by the plugin that owns it. */
export interface HarnessShortcutDefinition {
  /** Unique id, `owner.action` (for example `files.open`). */
  readonly id: string;
  /** Translation key of the action. */
  readonly title: string;
  /** Translation key of the group card that lists it (General, Workspace, Files, ...). */
  readonly group: string;
  /** Default binding by profile; absent for a fixed shortcut. */
  readonly defaults?: HarnessShortcutDefaults;
  /** What the shortcut does when it is pressed; absent when its handler stays elsewhere. */
  readonly run?: () => void;
  /** Fixed bindings: shown, never changed. */
  readonly fixed?: readonly HarnessShortcutBinding[];
  /** Keys shown for a fixed shortcut, when they differ from the bindings (two-step keys). */
  readonly keys?: readonly string[];
}

/** One row of the shortcuts screen. */
export interface HarnessShortcutRow {
  readonly id: string;
  readonly title: string;
  readonly group: string;
  readonly keys: readonly string[];
  readonly fixed: boolean;
  readonly modified: boolean;
  readonly conflicts: readonly string[];
  readonly conflictNames: readonly string[];
  readonly issue: string | null;
}

/** Outcome of a change of one key. */
export interface HarnessShortcutEditResult {
  readonly ok: boolean;
  /** Ids of the actions that use the key, when it was refused. */
  readonly conflicts?: readonly string[];
  /** Why the key cannot be used, when the refusal is not another action. */
  readonly issue?: string;
  /** Why nothing was saved, for refusals that are not about another action or a reserved combination. */
  readonly status?: "stale" | "write-failed" | "unreadable" | "not-ready" | "conflict";
}

/** The registry of what is in force, given to the plugins by the application. */
export interface HarnessShortcuts {
  /** Rows of the screen: changeable commands first, then fixed keys. */
  readonly rows: Signal<readonly HarnessShortcutRow[]>;
  /** Platform of the keys on screen. */
  readonly platform: Signal<HarnessShortcutPlatform>;
  /** Whether changes are kept in this browser only. */
  readonly browserOnly: boolean;
  /** Registers the shortcuts of a plugin; the returned disposer takes them back (plugin off). */
  register(entry: HarnessShortcutDefinition): () => void;
  /** Changes one key; a conflict is refused with the other action. */
  change(id: string, binding: HarnessShortcutBinding | null): Promise<HarnessShortcutEditResult>;
  /** Restores one row to its default. */
  reset(id: string): Promise<HarnessShortcutEditResult>;
  /** Restores every row. */
  resetAll(): Promise<HarnessShortcutEditResult>;
  /** Bound keys of an action, for a row of a menu that shows them. */
  keysOf(id: string): readonly string[];
  /** Whether a keyboard event is the current binding of an action (for handlers that stay); a row with an issue or a conflict never matches. */
  matches(id: string, event: KeyboardEvent): boolean;
  /** Id of the action whose current binding a keyboard event is, for the search by keys. */
  rowFor(event: KeyboardEvent): string | null;
  /** Tells the desktop storage that the screen is recording keys; no-op in the browser. */
  recording(active: boolean): Promise<void>;
}

/** Default binding on every profile. */
export function shortcutDefaults(
  code: string,
  modifiers: readonly HarnessShortcutModifier[] = ["primary"]
): HarnessShortcutDefaults {
  const binding: HarnessShortcutBinding = { code, modifiers };
  return {
    "web:macos": binding,
    "web:windows": binding,
    "web:linux": binding,
    "desktop:macos": binding,
    "desktop:windows": binding,
    "desktop:linux": binding,
  };
}

/** Token of the registry of shortcuts, provided by the application. */
export const HARNESS_SHORTCUTS = new InjectionToken<HarnessShortcuts>("HARNESS_SHORTCUTS");
