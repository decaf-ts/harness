import type { ShortcutPlatform } from "./binding";
import type { ShortcutDefinition } from "./configuration";
import {
  ShortcutPersistence,
  type DesktopShortcutsApi,
  type ShortcutConfigSnapshot,
} from "./persistence";

export const SHORTCUT_STORAGE_KEY = "harness.keybindings.v1";

export function webShortcutStorage(
  windowRef: Window,
  platform: ShortcutPlatform,
  publish: (snapshot: ShortcutConfigSnapshot) => void,
): DesktopShortcutsApi & { dispose(): void } {
  const persistence = new ShortcutPersistence(
    {
      read: () => windowRef.localStorage.getItem(SHORTCUT_STORAGE_KEY),
      write: (raw) => {
        windowRef.localStorage.setItem(SHORTCUT_STORAGE_KEY, raw);
      },
    },
    "web",
    platform,
    true,
    publish,
  );
  const changed = (event: StorageEvent): void => {
    if (event.key === null || event.key === SHORTCUT_STORAGE_KEY) {
      void persistence.readCurrent();
    }
  };
  windowRef.addEventListener("storage", changed);
  return {
    get: (definitions: readonly ShortcutDefinition[]) => {
      persistence.setDefinitions(definitions);
      return persistence.readCurrent();
    },
    edit: (edit, revision) => persistence.edit(edit, revision),
    subscribe: () => () => {},
    recording: async () => {},
    dispose: () => {
      windowRef.removeEventListener("storage", changed);
      persistence.dispose();
    },
  };
}

export function desktopShortcutStorage(
  windowRef: Window,
): DesktopShortcutsApi | undefined {
  return (
    windowRef as Window & {
      dshDesktop?: { shortcuts?: DesktopShortcutsApi };
    }
  ).dshDesktop?.shortcuts;
}
