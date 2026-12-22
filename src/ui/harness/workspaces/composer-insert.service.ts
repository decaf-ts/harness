/**
 * @module harness-ui/workspaces/composer-insert
 * @description Root bridge that inserts text into the Workspace chat composer.
 * @summary Consumers outside the chat component (for example the files tab `Add to chat`
 * action) publish one insertion request through {@link DcfHarnessComposerInsertService}; the
 * Workspace chat watches the signal and calls `insertAtCursor` once per request. The service
 * also implements the `WORKSPACE_FILES_CHAT` shape (`addReference(path)`) so the application
 * can provide that token with `useExisting`.
 */
import { Injectable, signal } from "@angular/core";

/**
 * One text insertion request published to the Workspace chat composer.
 * @interface ComposerInsertRequest
 * @memberOf module:harness-ui/workspaces/composer-insert
 */
export interface ComposerInsertRequest {
  /** Monotonic request id, so repeated identical texts still insert once each. */
  readonly id: number;
  /** Literal text to insert at the composer caret. */
  readonly text: string;
}

/**
 * @description Root signal store of composer insertions.
 * @summary `insert(text)` publishes a new request; the chat component applies each request
 * once. `addReference(path)` wraps a workspace-relative path as `@path ` for the files tab
 * `Add to chat` action.
 * @class DcfHarnessComposerInsertService
 * @memberOf module:harness-ui/workspaces/composer-insert
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessComposerInsertService {
  private sequence = 0;

  /** Last insertion request, or `null` before the first one. */
  readonly request = signal<ComposerInsertRequest | null>(null);

  /**
   * Publishes text to insert at the composer caret.
   * @param {string} text - Literal text, including any mention prefix and trailing space.
   * @returns {void}
   */
  insert(text: string): void {
    this.sequence += 1;
    this.request.set({ id: this.sequence, text });
  }

  /**
   * Inserts one workspace-relative path reference into the chat draft.
   * @param {string} path - Workspace-relative path without `@` or trailing space.
   * @returns {void}
   */
  addReference(path: string): void {
    this.insert(`@${path} `);
  }
}
