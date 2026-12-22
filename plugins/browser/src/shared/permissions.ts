/**
 * @module harness-browser/shared/permissions
 * @description Site permission contracts shared by the browser backend and panel.
 */

/** Stored decision for one permission row. */
export type BrowserPermissionSetting = "granted" | "denied" | "prompt";

/** One row of the 13-row site permission table. */
export interface IBrowserPermissionDescriptor {
  readonly id: string;
  /** CDP descriptor names tried by the backend. */
  readonly descriptors: readonly string[];
  /** Whether a page entry point can trigger an ask for this row. */
  readonly askable: boolean;
}

/**
 * The 13-row site permission table, in the order the panel lists it
 * (`screencast-permissions.ts:41-55`).
 */
export const BROWSER_PERMISSIONS: readonly IBrowserPermissionDescriptor[] = [
  { id: "camera-microphone", descriptors: ["videoCapture", "audioCapture"], askable: true },
  { id: "clipboard", descriptors: ["clipboardReadWrite"], askable: true },
  { id: "location", descriptors: ["geolocation"], askable: true },
  { id: "notifications", descriptors: ["notifications"], askable: true },
  { id: "midi", descriptors: ["midi"], askable: true },
  { id: "midi-sysex", descriptors: ["midiSysex"], askable: true },
  { id: "idle-detection", descriptors: ["idleDetection"], askable: false },
  { id: "speaker-selection", descriptors: ["speakerSelection"], askable: false },
  { id: "window-management", descriptors: ["windowManagement"], askable: false },
  { id: "storage-access", descriptors: ["storageAccess"], askable: false },
  { id: "top-level-storage-access", descriptors: ["topLevelStorageAccess"], askable: false },
  { id: "keyboard-lock", descriptors: ["keyboardLock"], askable: false },
  { id: "file-system", descriptors: ["fileSystem"], askable: false },
] as const;
