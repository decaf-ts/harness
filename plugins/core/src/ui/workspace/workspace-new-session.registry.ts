/**
 * @module harness-core/ui/workspace/workspace-new-session.registry
 * @description Isolation provider asked when the first message of a new conversation starts.
 * @summary The git plugin registers a provider here to create a fresh managed worktree for a new
 * session. The page service asks it whether the choice applies to a workspace, its default from
 * `autoIsolate`, and to create the worktree when the first message is sent with the choice on.
 */

import { signal } from '@angular/core';
import type { HarnessSession } from './workspace-api';

/** What the worktree choice of a new conversation looks like for a workspace. */
export interface NewSessionIsolationInfo {
  /** Whether a worktree choice applies to the workspace (git is available and the plugin is on). */
  readonly available: boolean;
  /** Starting value of the choice from the `autoIsolate` setting. */
  readonly defaultEnabled: boolean;
}

/** Provider that inspects and creates the worktree of a new session. */
export interface NewSessionIsolationProvider {
  /** Reads whether the choice applies to a workspace and its starting value. */
  inspect(workspaceId: string): Promise<NewSessionIsolationInfo>;
  /**
   * Creates a fresh managed worktree for the workspace, registers it as a workspace and answers
   * the new workspace id. Rejects with the reason when it cannot be created.
   */
  isolate(workspaceId: string): Promise<string>;
  /**
   * Removes the worktree and workspace registration that {@link isolate} just created for this
   * workspace id when the new conversation is left before its session starts. Does nothing for a
   * workspace id it did not create, and never removes a worktree that has changes.
   */
  discard?(workspaceId: string): Promise<void> | void;
}

const provider = signal<NewSessionIsolationProvider | null>(null);

/** Reactive registration of the isolation provider, so the open conversation reloads its choice. */
export const newSessionIsolationProvider = provider.asReadonly();

/**
 * @description Registers the provider asked to isolate a new conversation in a worktree
 * @param {NewSessionIsolationProvider} next - provider inspecting and creating the worktree.
 * @returns {() => void} disposer that restores the previous provider.
 * @function registerNewSessionIsolation
 */
export function registerNewSessionIsolation(
  next: NewSessionIsolationProvider
): () => void {
  const previous = provider();
  provider.set(next);
  return () => {
    if (provider() === next) provider.set(previous);
  };
}

/**
 * @description Current new-session isolation provider, if one is registered
 * @returns {NewSessionIsolationProvider | null} the registered provider, or `null`.
 * @function currentNewSessionIsolation
 */
export function currentNewSessionIsolation(): NewSessionIsolationProvider | null {
  return provider();
}

/** What a page gives to create the conversation of its first message, instead of an ordinary one. */
export type NewSessionCreator = (input: {
  sessionId: string;
  title?: string;
  workspaceId?: string;
}) => Promise<HarnessSession>;

const creator = signal<NewSessionCreator | null>(null);

/**
 * @description Registers the page creator that replaces the ordinary creation of a first conversation
 * @param {NewSessionCreator} next - function creating the conversation of a first message.
 * @returns {() => void} disposer that restores the previous creator.
 * @function registerNewSessionCreator
 */
export function registerNewSessionCreator(next: NewSessionCreator): () => void {
  const previous = creator();
  creator.set(next);
  return () => {
    if (creator() === next) creator.set(previous);
  };
}

/**
 * @description Current creator of the first conversation of a page, if one is registered
 * @returns {NewSessionCreator | null} the registered creator, or `null`.
 * @function currentNewSessionCreator
 */
export function currentNewSessionCreator(): NewSessionCreator | null {
  return creator();
}
