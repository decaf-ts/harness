/**
 * @module harness-voice/backend/install/installer
 * @description The part of `ctx.installer` of the host this plugin uses, as types only
 * @summary A built plugin cannot import the core by value: it receives the installer.
 */
import type { VoiceInstallState } from "../../shared/health.js";

/** A plan of the core installer: downloads into `externals`, or system packages. */
export type VoiceInstallPlan =
  | {
      id: string;
      destination: string;
      downloads: Array<{
        url: string;
        hash: { sha256: string } | { sha512: string } | { checksumsUrl: string; asset: string };
        bytes?: number;
        maxBytes: number;
        archive?: "tgz" | "tar.xz" | "zip";
        strip?: number;
        into?: string;
        keep?: string[];
      }>;
      verify?(folder: string): Promise<void>;
    }
  | { id: string; packages: { apt?: string[] }; verify?(): Promise<void> };

/** The installer of the host. */
export interface VoiceInstaller {
  register(plan: VoiceInstallPlan): () => void;
  start(id: string): VoiceInstallState;
  cancel(id: string): Promise<VoiceInstallState>;
  state(id: string): Promise<VoiceInstallState>;
  path(...segments: string[]): string;
}
