/**
 * @module harness-prompt-studio/backend/install/installer
 * @description The part of `ctx.installer` of the host this plugin uses, as types only
 * @summary A built plugin cannot import the core by value: it receives the installer.
 */

/** State of an install plan, as the host installer answers it. */
export interface PromptStudioInstallState {
  id: string;
  state: "absent" | "downloading" | "verifying" | "extracting" | "authorizing" | "installing" | "ready" | "failed";
  progress?: number;
  code?: string;
}

/** A plan of the core installer: downloads into `externals`. */
export interface PromptStudioInstallPlan {
  id: string;
  destination: string;
  downloads: Array<{
    url: string;
    hash: { sha256: string } | { sha512: string };
    bytes?: number;
    maxBytes: number;
    archive?: "tgz" | "tar.xz" | "zip";
    strip?: number;
    into?: string;
    keep?: string[];
  }>;
  verify?(folder: string): Promise<void>;
}

/** The installer of the host. */
export interface PromptStudioInstaller {
  register(plan: PromptStudioInstallPlan): () => void;
  start(id: string): PromptStudioInstallState;
  cancel(id: string): Promise<PromptStudioInstallState>;
  state(id: string): Promise<PromptStudioInstallState>;
  path(...segments: string[]): string;
}
