/**
 * @module harness-core/ui/workspace/workspace-page
 * @description The Workspace page, as the plugins that are drawn in it read it.
 */
import { InjectionToken } from "@angular/core";
import type { Signal } from "@angular/core";
import type { HarnessSession, WorkspaceSummary } from "./workspace-api";

/** What a plugin may ask the open page; the page service of the workspaces plugin answers. */
export interface HarnessWorkspacePage {
  readonly workspaces: Signal<WorkspaceSummary[]>;
  /** The conversations this page opened. */
  readonly sessions: Signal<HarnessSession[]>;
  readonly activeWorkspaceId: Signal<string | null>;
  readonly activeSessionId: Signal<string | null>;
  /** Id the conversation not started yet will get. */
  readonly draftSessionId: Signal<string | null>;
  /** The choice of a worktree for the next conversation. */
  readonly newSessionIsolationAvailable: Signal<boolean>;
  readonly newSessionIsolate: Signal<boolean>;
  readonly newSessionIsolating: Signal<boolean>;
  setNewSessionIsolate(enabled: boolean): void;
  /** Reads the workspaces and the conversations this page opened again. */
  refresh(): Promise<void>;
  selectWorkspace(workspaceId: string, moveDraft?: boolean): Promise<void>;
  newSession(): Promise<void>;
  /**
   * Opens a new conversation of the workspace beside the current one, with the focus.
   * Absent on a page that cannot show two conversations.
   * @returns {Promise<void>} resolves once the new conversation is on screen.
   */
  openSideConversation?(): Promise<void>;
}

/** Binds {@link HarnessWorkspacePage}; the application binds it to the service of the page. */
export const HARNESS_WORKSPACE_PAGE = new InjectionToken<HarnessWorkspacePage>("HARNESS_WORKSPACE_PAGE");
