/**
 * @module harness-git/ui/transport/git-host
 * @description What the git screens ask of the application that mounts them.
 * @summary The plugin cannot reach the right panel or the workspace service; the application
 * provides {@link GIT_HOST}. Without it the controls that need it are not drawn.
 */
import { InjectionToken } from "@angular/core";
import type { HarnessWorkspacePage } from "@decaf-ts/harness-core/ui/common";

/** One change that can be shown as a diff; plain data, kept with a tab. */
export type GitDiffRef =
  | {
      readonly kind: "worktree";
      /** Repository-relative path. */
      readonly path: string;
      readonly staged: boolean;
      readonly untracked?: boolean;
      readonly repo?: string;
      readonly worktree?: string;
      /** Directory the path is relative to, for copying and opening. */
      readonly root?: string;
    }
  | {
      readonly kind: "commit";
      readonly hash: string;
      readonly hashFull: string;
      readonly subject: string;
      readonly repo?: string;
      readonly worktree?: string;
    };

/** Actions of the application the git screens call. */
export interface IGitHost {
  /**
   * The host can show workspace files; present when the files plugin is active, so the Changes
   * panel draws its Open file control (the panel itself opens the file in its large modal).
   */
  openFile?(path: string): void;
  /** Opens a change in a diff tab of the lower pane. */
  openDiff?(workspaceId: string, ref: GitDiffRef): void;
  /** Registers a worktree as a workspace and starts a session there; `page` is the pane that asked. */
  openSessionAt?(path: string, page?: HarnessWorkspacePage): Promise<void>;
  /** Removes the workspace registration of a folder. */
  forgetWorkspace?(path: string): Promise<void>;
}

/** Provided by the application. */
export const GIT_HOST = new InjectionToken<IGitHost>("GIT_HOST");
