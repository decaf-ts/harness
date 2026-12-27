/**
 * @module harness-workspaces/ui/helpers/workspace-pane
 * @description What one conversation asks of its pane.
 * @summary The conversation never reads or writes the address: it gives its pane a workspace and
 * a session, and the pane of {@link DcfHarnessPanesService} decides where they go and keeps the
 * composer's draft scope in step with the first pane.
 */
import { InjectionToken } from "@angular/core";

/** The operations a conversation asks of its own pane. */
export interface DcfHarnessPane {
  /**
   * @description Takes the conversation to a workspace and a session
   * @param {string | null} workspaceId - workspace of the address, or `null` when none.
   * @param {string | null} sessionId - session of the address, or `null` for an unstarted conversation.
   * @return {Promise<void>} resolves once the navigation settled.
   */
  goTo(workspaceId: string | null, sessionId: string | null): Promise<void>;
  /**
   * @description Tells the pane which workspace the conversation now shows
   * @summary The first pane writes it to the composer's draft scope; another pane keeps only its own.
   * @param {string | null} workspaceId - workspace of the conversation, or `null`.
   * @return {void}
   */
  workspaceChanged(workspaceId: string | null): void;
  /**
   * Whether this pane may hold the unstarted draft of a workspace; only the first pane may.
   * @return {boolean} `true` for the first pane, `false` for another one.
   */
  mayHoldDraft?(): boolean;
  /**
   * Reports that a conversation of this pane was archived or deleted.
   * @param {string} sessionId - conversation that is gone.
   * @return {boolean} `true` when another pane closed this one.
   */
  sessionGone?(sessionId: string): boolean;
  /**
   * Reports that a workspace was removed.
   * @param {string} workspaceId - workspace that is gone.
   * @return {boolean} `true` when another pane stays and the page is kept.
   */
  workspaceGone?(workspaceId: string): boolean;
}

/** The pane of one conversation, provided in the injector of the pane. */
export const HARNESS_PANE = new InjectionToken<DcfHarnessPane>("HARNESS_PANE");
