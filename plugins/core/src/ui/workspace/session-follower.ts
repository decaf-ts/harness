/**
 * @module harness-core/ui/workspace/session-follower
 * @description Narrow follower contract consumed by the Workspace page.
 * @summary The application binds {@link HARNESS_SESSION_FOLLOWER} to its follower, so `src/ui`
 * never imports the application: the Workspace page follows a turn of a drawn action through the
 * same reader the chat uses.
 */
import { InjectionToken } from "@angular/core";
import type { HarnessSessionEvent } from "./workspace-api";

/** What the Workspace page does with the followed conversation. */
export interface WorkspaceSessionFollowerHandlers {
  /** Each durable session event once, in ascending order (also after a cut). */
  onDurable?(event: HarnessSessionEvent): void;
  /** Called when each read of the history ended. */
  onRead?(): void;
  /** A refusal or an end that will not retry. */
  onError?(error: unknown): void;
}

/** What the follower opens with. */
export interface WorkspaceSessionFollowerOptions {
  /** Last durable order the page has: the read starts after it. Omitted: from the first event. */
  readonly after?: number;
}

/** One followed conversation. */
export interface WorkspaceSessionFollowerHandle {
  /** Ends when the first read ended; rejects when refused or closed before. */
  readonly ready: Promise<void>;
  /** Last durable order handed on. */
  readonly cursor: number | undefined;
  /**
   * Reads the history once more, when the application's follower offers it.
   * @return {Promise<boolean>} resolves `true` after a read that started after the call, `false` when closed or ended.
   */
  read?(): Promise<boolean>;
  close(): void;
}

/** Follows one conversation through the updates entry. */
export interface WorkspaceSessionFollower {
  /**
   * @param {string} sessionId - conversation to follow.
   * @param {WorkspaceSessionFollowerHandlers} handlers - callbacks for durable events and reads.
   * @param {WorkspaceSessionFollowerOptions} [options] - initial cursor.
   * @return {WorkspaceSessionFollowerHandle} closes the follower.
   */
  follow(
    sessionId: string,
    handlers: WorkspaceSessionFollowerHandlers,
    options?: WorkspaceSessionFollowerOptions
  ): WorkspaceSessionFollowerHandle;
}

/** Injection token of the conversation follower of the Workspace page. */
export const HARNESS_SESSION_FOLLOWER = new InjectionToken<WorkspaceSessionFollower>(
  "HARNESS_SESSION_FOLLOWER"
);
