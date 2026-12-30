/**
 * @module harness-voice/shared/health
 * @description The health list of the voice plugin: what it needs, what is missing, how to repair it
 */
/**
 * @description State of an install, the shape of the core's `InstallState`
 * @summary Declared here because the plugin builds without the types of the host; the voice
 * unit tests hand the real installer to the plugin, so a difference fails them.
 * @interface VoiceInstallState
 */
export interface VoiceInstallState {
  id: string;
  state: "absent" | "downloading" | "verifying" | "extracting" | "authorizing" | "ready" | "failed";
  progress?: number;
  code?:
    | "network"
    | "integrity"
    | "too-large"
    | "extract"
    | "verify"
    | "unsupported"
    | "declined"
    | "unavailable"
    | "cancelled"
    | "failed";
  manualCommand?: string;
}

/**
 * @description One thing the voice plugin needs
 * @interface VoiceHealthRow
 * @category Plugins
 */
export interface VoiceHealthRow {
  /** Row id, named by the fix and cancel routes. */
  id: string;
  ok: boolean;
  level: "error" | "warn";
  /** Translation key of what was found; the path itself for a program that was found. */
  detail: string;
  /** How to repair it: by the harness, with the system password, or by hand. */
  fix?: { kind: "install" | "admin" | "manual"; command?: string };
  /** State of the install that repairs it. */
  install?: VoiceInstallState;
}

/** Answer of `GET /voice/health`. */
export interface VoiceHealthView {
  /** Platform of the server. */
  os: string;
  items: VoiceHealthRow[];
}
