/**
 * @module harness/core/externals/types
 * @description Install plans: what to download, or which system packages to install, and where
 * @summary A plan is written in code and started by its id. Nothing a screen, a request or a
 * model sends becomes part of it.
 */
import type { InstallState } from "../../../shared/externals";

/** One file of a download plan. */
export type InstallDownload = {
  /** `https` address. */
  url: string;
  /** Expected hash; `checksumsUrl` is for a release that moves, `asset` naming the line. */
  hash: { sha256: string } | { sha512: string } | { checksumsUrl: string; asset: string };
  /** Exact size, when it is known. */
  bytes?: number;
  /** The download stops past this size. */
  maxBytes: number;
  /** How the file is unpacked; absent keeps the file under its own name. */
  archive?: "tgz" | "tar.xz" | "zip";
  /** Leading folders of the archive to drop. */
  strip?: number;
  /** Folder inside the destination. */
  into?: string;
  /** Files of the archive that stay, as paths after `strip`; absent keeps all. */
  keep?: string[];
};

/** A plan: downloads into `externals`, or system packages, which need root. */
export type InstallPlan =
  | {
      id: string;
      /** Folder inside `externals`. */
      destination: string;
      downloads: InstallDownload[];
      /** Checks the unpacked folder before it becomes the destination. */
      verify?(folder: string): Promise<void>;
    }
  | {
      id: string;
      packages: { apt?: string[]; dnf?: string[]; pacman?: string[] };
      /** Checks the installed packages. */
      verify?(): Promise<void>;
    };

/**
 * @description The installer a plugin receives as `ctx.installer`
 * @interface ExternalInstaller
 */
export interface ExternalInstaller {
  /** Adds a plan; the disposer stops its job and removes it. */
  register(plan: InstallPlan): () => void;
  /** Starts the plan of an id, or answers the state of the job already running. */
  start(id: string): InstallState;
  /** Stops the job of a plan and answers what is left. */
  cancel(id: string): Promise<InstallState>;
  /** The state of a plan now. */
  state(id: string): Promise<InstallState>;
  /** Path inside `externals`. */
  path(...segments: string[]): string;
}
