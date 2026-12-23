/**
 * @module harness-voice/backend/install/installer
 * @description The part of `ctx.installer` of the host this plugin uses, as types only
 * @summary A built plugin cannot import the core by value: it receives the installer.
 */
import type { VoiceInstallState } from "../../shared/health.js";

/** A download plan of the core installer. */
export interface VoiceInstallPlan {
  id: string;
  destination: string;
  downloads: Array<{
    url: string;
    hash: { checksumsUrl: string; asset: string };
    maxBytes: number;
    archive: "tar.xz" | "zip";
    strip: number;
    keep: string[];
  }>;
  verify(folder: string): Promise<void>;
}

/** The installer of the host. */
export interface VoiceInstaller {
  register(plan: VoiceInstallPlan): () => void;
  start(id: string): VoiceInstallState;
  cancel(id: string): Promise<VoiceInstallState>;
  state(id: string): Promise<VoiceInstallState>;
  path(...segments: string[]): string;
}
